/**
 * Биллинг-заглушка (этап 31): реквизиты карты (Луна, маска, только админ), счета (нумерация
 * INV-NNNN, статусы sent → claimed → paid/cancelled), QR-маршрут (SVG со ссылкой /pay/<id>),
 * публичный claim («Я оплатил», без входа в приложение, идемпотентен). Номер карты хранится
 * в secrets.json и в ответах не возвращается — только маска.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";
import { SESSION_COOKIE, createSession, sessionRole } from "@/lib/server/auth";
import { digitsOnly, formatCard, luhnOk, maskCard, nextInvoiceNumber, readBillingBlock } from "@/lib/server/billing";
import { GET as billingGet, PUT as billingPut } from "@/app/api/billing/settings/route";
import { GET as invoicesGet, POST as invoicesPost } from "@/app/api/billing/invoices/route";
import { PATCH as invoicePatch } from "@/app/api/billing/invoices/[id]/route";
import { GET as invoiceQr } from "@/app/api/billing/invoices/[id]/qr/route";
import { POST as claimPost } from "@/app/api/billing/claim/route";
import { getServerStore } from "@/lib/server/store";
import { enterWorkspaceContext } from "@/lib/server/workspaces/context";

vi.mock("@/lib/server/workspaces", async (importOriginal) => {
  const { withApprovedPublicRouteFixture } = await import("./helpers/public-route-tenant-fixture");
  return withApprovedPublicRouteFixture(importOriginal);
});

const BILLING_TEST_WORKSPACE = "ws-billing-test";
const BILLING_TEST_TENANT = "";

// Explicit isolated Tenant fixture for legacy billing route behavior tests.
vi.mock("@/lib/server/tenant-context-store", () => ({
  resolveRuntimeTenantRequestContext: vi.fn(async (userId: string, workspaceId: string) => {
    if (workspaceId !== "ws-billing-test") return null;
    return {
      userId,
      tenantId: BILLING_TEST_TENANT,
      workspaceId,
      tenantRole: userId === "u-admin" ? "tenant_admin" : "member",
      workspaceRole: userId === "u-viewer" ? "viewer" : userId === "u-manager" ? "manager" : "admin"
    };
  }),
  hasRuntimePlatformOperatorGrant: vi.fn(async () => false)
}));

let dir = "";

const post = (url: string, body: unknown, headers: Record<string, string> = {}): Request =>
  new Request("http://localhost" + url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const get = (url: string, headers: Record<string, string> = {}): Request => new Request("http://localhost" + url, { headers });
const put = (url: string, body: unknown, headers: Record<string, string> = {}): Request =>
  new Request("http://localhost" + url, { method: "PUT", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const patchReq = (url: string, body: unknown, headers: Record<string, string> = {}): Request =>
  new Request("http://localhost" + url, { method: "PATCH", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
/** Контекст [id]-маршрутов: параметры приходят промисом. */
const ctxOf = (id: string): { params: Promise<{ id: string }> } => ({ params: Promise.resolve({ id }) });

function seedUsers(): void {
  writeAuthBlock({
    users: [
      { id: "u-admin", login: "admin", passHash: "h".repeat(16), passSalt: "s".repeat(8), role: "admin", createdAt: 1 },
      { id: "u-manager", login: "manager", passHash: "h".repeat(16), passSalt: "s".repeat(8), role: "manager", createdAt: 1 },
      { id: "u-viewer", login: "observer", passHash: "h".repeat(16), passSalt: "s".repeat(8), role: "viewer", createdAt: 1 }
    ],
    sessions: [],
    fails: [],
    apiKeys: [],
    audit: []
  });
}

let adminCookie = "";
let viewerCookie = "";

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-billing-")) + "/data";
  process.env.AIWS_DATA_DIR = dir;
  process.env.AIWS_DB_DRIVER = "file";
  delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  enterWorkspaceContext(BILLING_TEST_WORKSPACE, {
    userId: "u-admin",
    role: "admin",
    tenantId: BILLING_TEST_TENANT,
    tenantRole: "tenant_admin"
  });
  await getServerStore().api.data.reset();
  seedUsers();
  adminCookie = `${SESSION_COOKIE}=${createSession(readAuthBlock()!, "u-admin", BILLING_TEST_WORKSPACE)}`;
  viewerCookie = `${SESSION_COOKIE}=${createSession(readAuthBlock()!, "u-viewer", BILLING_TEST_WORKSPACE)}`;
  expect(sessionRole(get("/", { cookie: adminCookie }))).toBe("admin");
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.AIWS_DATA_DIR;
  enterWorkspaceContext("default", { userId: null, role: null });
});

/** Выставление счёта от админа; возвращает запись (R4B: в ответе есть payToken публичной ссылки). */
async function createInvoice(amountRub: number, purpose: string): Promise<{ id: string; number: string; status: string; amountRub: number; payToken?: string }> {
  const res = await invoicesPost(post("/api/billing/invoices", { amountRub, purpose }, { cookie: adminCookie }));
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string; number: string; status: string; amountRub: number };
}

describe("Реквизиты карты (этап 31)", () => {
  it("Луна: валидные и невалидные номера; digitsOnly убирает разделители", () => {
    expect(luhnOk("4242424242424242")).toBe(true); // классический тестовый номер Visa
    expect(luhnOk("5555555555554444")).toBe(true);
    expect(luhnOk("4242424242424241")).toBe(false); // битая контрольная цифра
    expect(luhnOk("1234567890123")).toBe(false);
    expect(luhnOk("abcd")).toBe(false);
    expect(digitsOnly(" 4242-4242 4242 4242 ")).toBe("4242424242424242");
    expect(maskCard("4242424242424242")).toBe("•••• 4242");
    expect(formatCard("4242424242424242")).toBe("4242 4242 4242 4242");
  });

  it("PUT сохраняет корректную карту, GET отдаёт только маску; невалидная — 400", async () => {
    const bad = await billingPut(put("/api/billing/settings", { cardNumber: "4242424242424241" }, { cookie: adminCookie }));
    expect(bad.status).toBe(400);
    const ok = await billingPut(put("/api/billing/settings", { cardNumber: "4242 4242 4242 4242", cardHolder: "ООО Ромашка" }, { cookie: adminCookie }));
    expect(ok.status).toBe(200);
    const state = (await (await billingGet(get("/api/billing/settings", { cookie: adminCookie }))).json()) as { configured: boolean; cardMask: string; cardHolder: string };
    expect(state.configured).toBe(true);
    expect(state.cardMask).toBe("•••• 4242");
    expect(state.cardHolder).toBe("ООО Ромашка");
    // полный номер не возвращается ни в каком поле
    expect(JSON.stringify(state)).not.toContain("4242424242424242");
    // в secrets.json номер есть (нужен для страницы оплаты), в браузер — только маска
    expect(readBillingBlock()?.cardNumber).toBe("4242424242424242");
    // пустой публичный адрес не сохраняется; корректный — сохраняется
    const badBase = await billingPut(put("/api/billing/settings", { cardNumber: "4242424242424242", publicBaseUrl: "ftp://x" }, { cookie: adminCookie }));
    expect(badBase.status).toBe(400);
  });

  it("PUT — только админ: manager и viewer получают 403, без входа — 401", async () => {
    const managerCookie = `${SESSION_COOKIE}=${createSession(readAuthBlock()!, "u-manager")}`;
    expect((await billingPut(put("/api/billing/settings", { cardNumber: "4242424242424242" }, { cookie: managerCookie }))).status).toBe(403);
    expect((await billingPut(put("/api/billing/settings", { cardNumber: "4242424242424242" }, { cookie: viewerCookie }))).status).toBe(403);
    expect((await billingPut(put("/api/billing/settings", { cardNumber: "4242424242424242" }))).status).toBe(401);
  });
});

describe("Счета (этап 31)", () => {
  it("POST создаёт счёт со сквозным номером INV-0001 → INV-0002, статус sent, история; viewer — 403", async () => {
    const first = await createInvoice(12500, "Абонентская плата за ноябрь");
    expect(first.number).toBe("INV-0001");
    expect(first.status).toBe("sent");
    const second = await createInvoice(3000, "Консультация");
    expect(second.number).toBe("INV-0002");
    const list = (await (await invoicesGet(get("/api/billing/invoices", { cookie: adminCookie }))).json()) as { items: Array<{ number: string; history: Array<{ actor: string }> }> };
    expect(list.items[0].number).toBe("INV-0002"); // новые сверху
    expect(list.items[1].history[0].actor).toBe("owner");
    const denied = await invoicesPost(post("/api/billing/invoices", { amountRub: 100, purpose: "x" }, { cookie: viewerCookie }));
    expect(denied.status).toBe(403);
  });

  it("POST с нулевой суммой и пустым назначением — 400", async () => {
    expect((await invoicesPost(post("/api/billing/invoices", { amountRub: 0, purpose: "x" }, { cookie: adminCookie }))).status).toBe(400);
    expect((await invoicesPost(post("/api/billing/invoices", { amountRub: 100, purpose: "" }, { cookie: adminCookie }))).status).toBe(400);
  });

  it("PATCH paid/cancelled по правилам переходов; финальные статусы не меняются", async () => {
    const inv = await createInvoice(5000, "Ремонт");
    // paid из sent — подтверждение без отметки клиента (деньги пришли раньше QR)
    const paid = await invoicePatch(patchReq(`/api/billing/invoices/${inv.id}`, { status: "paid" }, { cookie: adminCookie }), ctxOf(inv.id));
    expect(paid.status).toBe(200);
    const paidBody = (await paid.json()) as { status: string; history: Array<{ text: string }> };
    expect(paidBody.status).toBe("paid");
    expect(paidBody.history[paidBody.history.length - 1].text).toContain("подтверждена");
    // финальный статус не меняется
    expect((await invoicePatch(patchReq(`/api/billing/invoices/${inv.id}`, { status: "cancelled" }, { cookie: adminCookie }), ctxOf(inv.id))).status).toBe(400);
    // новый счёт: отмена из sent работает
    const inv2 = await createInvoice(500, "Штраф");
    expect((await invoicePatch(patchReq(`/api/billing/invoices/${inv2.id}`, { status: "cancelled" }, { cookie: adminCookie }), ctxOf(inv2.id))).status).toBe(200);
    // некорректный статус — 400
    const inv3 = await createInvoice(500, "Ещё");
    expect((await invoicePatch(patchReq(`/api/billing/invoices/${inv3.id}`, { status: "sent" }, { cookie: adminCookie }), ctxOf(inv3.id))).status).toBe(400);
  });
});

describe("QR и публичная отметка оплаты (этап 31)", () => {
  it("QR: SVG со ссылкой /pay/<токен>; не существующий счёт — 404", async () => {
    const inv = await createInvoice(900, "Доставка");
    const res = await invoiceQr(get(`/api/billing/invoices/${inv.id}/qr`, { cookie: adminCookie, host: "demo.local:3000", "x-forwarded-proto": "https" }), ctxOf(inv.id));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/svg+xml");
    const svg = await res.text();
    expect(svg).toContain("<svg");
    // R4B: ссылка /pay/<токен> длиннее (43-символьный токен) → QR версии 5 (45 модулей с тихой зоной)
    expect(svg).toContain("viewBox=\"0 0 45 45\"");
    // содержимое QR — матрица модулей, URL в текст не попадает; проверяем базу через сохранённый publicBaseUrl
    await billingPut(put("/api/billing/settings", { cardNumber: "4242424242424242", publicBaseUrl: "https://pay.example.com" }, { cookie: adminCookie }));
    const withBase = await invoiceQr(get(`/api/billing/invoices/${inv.id}/qr`, { cookie: adminCookie, host: "other.local" }), ctxOf(inv.id));
    expect(withBase.status).toBe(200);
    const missing = await invoiceQr(get("/api/billing/invoices/inv-zzzzzz/qr", { cookie: adminCookie, host: "demo.local:3000" }), ctxOf("inv-zzzzzz"));
    expect(missing.status).toBe(404);
  });

  it("claim: sent → claimed, повтор идемпотентен, paid/cancelled — 409; не существующий — 404 (R4B: по токену, старый id — 400)", async () => {
    const inv = await createInvoice(1500, "Подписка");
    expect(inv.payToken).toMatch(/^[A-Za-z0-9_-]{43}$/); // R4B: токен выдаётся сразу
    const token = inv.payToken!;
    // без входа в приложение — маршрут публичный
    const first = await claimPost(post("/api/billing/claim", { id: token }));
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as { ok: boolean; status: string };
    expect(firstBody).toEqual({ ok: true, status: "claimed" });
    const again = await claimPost(post("/api/billing/claim", { id: token }));
    expect((await again.json()) as { status: string }).toEqual({ ok: true, status: "claimed" });
    const invoice = (await getServerStore().api.invoices.get(inv.id))!;
    expect(invoice.history[invoice.history.length - 1].actor).toBe("client");
    // владелец подтверждает — повторный claim отклоняется честно
    await invoicePatch(patchReq(`/api/billing/invoices/${inv.id}`, { status: "paid" }, { cookie: adminCookie }), ctxOf(inv.id));
    const afterPaid = await claimPost(post("/api/billing/claim", { id: token }));
    expect(afterPaid.status).toBe(409);
    expect((await claimPost(post("/api/billing/claim", { id: "a".repeat(43) }))).status).toBe(404);
    expect((await claimPost(post("/api/billing/claim", { id: "../etc/passwd" }))).status).toBe(400);
    // R4B: старый внутренний id инвойса больше не открывает claim
    expect((await claimPost(post("/api/billing/claim", { id: inv.id }))).status).toBe(400);
  });

  it("nextInvoiceNumber продолжает нумерацию после пропусков (LD-стиль)", () => {
    expect(nextInvoiceNumber([])).toBe("INV-0001");
    expect(nextInvoiceNumber([{ id: "a", number: "INV-0007", amountRub: 1, purpose: "", status: "sent", createdAt: "", history: [] } as never])).toBe("INV-0008");
  });
});
