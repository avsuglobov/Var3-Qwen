/**
 * Токены страниц оплаты (R4B, пункт 1.4): payToken — 32 байта base64url (43 символа),
 * ленивая миграция persist-ит токен в запись счёта, /pay-поиск работает по токену
 * (invoiceByPayToken), по старому внутреннему id счёт не находится, формат проверяется.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterWorkspaceContext } from "@/lib/server/workspaces/context";
import { POST as invoicesPost } from "@/app/api/billing/invoices/route";
import { PAY_TOKEN_RE, invoiceByPayToken, payTokenOf } from "@/lib/server/billing";
import { getServerStore } from "@/lib/server/store";

vi.mock("@/lib/server/workspaces", async (importOriginal) => {
  const { withApprovedPublicRouteFixture } = await import("./helpers/public-route-tenant-fixture");
  return withApprovedPublicRouteFixture(importOriginal);
});

let dir = "";

const post = (url: string, body: unknown): Request =>
  new Request("http://localhost" + url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-paytoken-")) + "/data";
  process.env.AIWS_DATA_DIR = dir;
  process.env.AIWS_DB_DRIVER = "file";
  delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  enterWorkspaceContext("ws-pay-token-test");
  await getServerStore().api.data.reset();
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
  delete process.env.AIWS_DB_DRIVER;
});

describe("payToken счёта", () => {
  it("payTokenOf: 43 символа base64url, ленивая миграция persist-ит токен в запись счёта", async () => {
    // Счёт без токена (как до R4B): создаём напрямую через store
    const created = await getServerStore().api.invoices.create({
      id: "inv-legacy1",
      number: "INV-0001",
      amountRub: 1000,
      purpose: "Миграция",
      status: "sent",
      createdAt: "2025-01-01 10:00",
      history: []
    });
    expect(created.payToken).toBeUndefined();
    const token = await payTokenOf("inv-legacy1");
    expect(token).toMatch(PAY_TOKEN_RE);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // persist: токен сохранился в записи счёта, повторный вызов отдаёт тот же
    const stored = (await getServerStore().api.invoices.get("inv-legacy1"))!;
    expect(stored.payToken).toBe(token);
    expect(await payTokenOf("inv-legacy1")).toBe(token);
    // несуществующий счёт — null
    expect(await payTokenOf("inv-nope")).toBeNull();
  });

  it("/pay-поиск: по токену счёт находится, по старому id и мусору — нет", async () => {
    const res = await invoicesPost(post("/api/billing/invoices", { amountRub: 500, purpose: "Ремонт" }));
    expect(res.status).toBe(201);
    const inv = (await res.json()) as { id: string; payToken?: string };
    expect(inv.payToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const found = await invoiceByPayToken(inv.payToken!);
    expect(found?.id).toBe(inv.id);
    // старый внутренний id и токен неверного формата — «Счёт не найден»
    expect(await invoiceByPayToken(inv.id)).toBeNull();
    expect(await invoiceByPayToken("inv-legacy1")).toBeNull();
    expect(await invoiceByPayToken("short-id")).toBeNull();
    expect(await invoiceByPayToken("a".repeat(43))).toBeNull();
  });
});
