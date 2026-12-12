import fs from "node:fs";
import { createHmac } from "node:crypto";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { deliverWebhooks, emitEvent, type WebhookPayload } from "@/lib/server/events/bus";
import { postOutboundExport } from "@/lib/server/outbound";
import { readEventsBlock, writeEventsBlock } from "@/lib/server/secrets";
import { resetMasterKeyCache } from "@/lib/server/crypto";
import { webhookHmacOf, webhookSignatureHeaders, verifyWebhookSignature } from "@/lib/server/webhook-sign";

/**
 * HMAC-SHA256 подпись исходящих вебхуков (Волна 6, Шаг 22 — этап 37): формат подписи
 * «sha256=<hex>» от строки `${timestamp}.${rawBody}` (lib/server/webhook-sign.ts), заголовки
 * X-AIWS-Timestamp / X-AIWS-Signature в доставках шины событий (deliverWebhooks) и выгрузки
 * лидов (postOutboundExport); без секрета заголовков нет (совместимость с приёмниками этапа 23/34);
 * проверка приёмника — timing-safe, битая подпись/тело/секрет не проходят.
 */

const tempDirs: string[] = [];
afterAll(() => {
  for (const d of tempDirs) fs.rmSync(d, { recursive: true, force: true });
});

beforeEach(() => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "aiws-wsign-"));
  tempDirs.push(dir);
  process.env.AIWS_DATA_DIR = dir;
  process.env.AIWS_MASTER_KEY = "cc".repeat(32);
  resetMasterKeyCache();
  delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
});

describe("формат подписи (webhook-sign)", () => {
  it("hex-HMAC от «timestamp.rawBody» совпадает с ручным createHmac", () => {
    const ts = 1_764_000_000_000;
    const body = JSON.stringify({ code: "lead.created", text: "тест" });
    expect(webhookHmacOf("s3cr3t", body, ts)).toBe(createHmac("sha256", "s3cr3t").update(`${ts}.${body}`).digest("hex"));
  });

  it("заголовки подписи: sha256=<hex> + timestamp; пустой секрет — заголовков нет", () => {
    const headers = webhookSignatureHeaders("s3cr3t", "тело", 1_764_000_000_000);
    expect(headers["X-AIWS-Timestamp"]).toBe("1764000000000");
    expect(headers["X-AIWS-Signature"]).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(webhookSignatureHeaders(undefined, "тело")).toEqual({});
    expect(webhookSignatureHeaders("", "тело")).toEqual({});
  });

  it("verifyWebhookSignature: верная подпись проходит, чужой секрет/тело/заголовки — нет", () => {
    const body = '{"a":1}';
    const headers = webhookSignatureHeaders("s3cr3t", body, 123);
    expect(verifyWebhookSignature("s3cr3t", body, headers["X-AIWS-Timestamp"], headers["X-AIWS-Signature"])).toBe(true);
    // чужой секрет
    expect(verifyWebhookSignature("другой", body, headers["X-AIWS-Timestamp"], headers["X-AIWS-Signature"])).toBe(false);
    // подменённое тело (replay с правкой)
    expect(verifyWebhookSignature("s3cr3t", '{"a":2}', headers["X-AIWS-Timestamp"], headers["X-AIWS-Signature"])).toBe(false);
    // нет заголовков / битый формат
    expect(verifyWebhookSignature("s3cr3t", body, undefined, undefined)).toBe(false);
    expect(verifyWebhookSignature("s3cr3t", body, "123", "md5=abc")).toBe(false);
    expect(verifyWebhookSignature("s3cr3t", body, "не число", headers["X-AIWS-Signature"])).toBe(false);
  });
});

/** Инъекция fetch, захватывающая заголовки и тело последнего POST (живая ссылка state). */
function capturingFetch(): { impl: typeof fetch; state: { headers: Record<string, string>; body: string; url: string } } {
  const state = { headers: {} as Record<string, string>, body: "", url: "" };
  const impl = (async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    state.url = String(url);
    state.headers = { ...(init?.headers as Record<string, string>) };
    state.body = String(init?.body);
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  return { impl, state };
}

describe("подпись в доставках шины событий (deliverWebhooks)", () => {
  const payload: WebhookPayload = { code: "lead.created", title: "Новый лид", text: "тест", at: 1 };

  it("с секретом — заголовки подписи; секрет совпадает с блоком events", async () => {
    const { impl, state } = capturingFetch();
    await deliverWebhooks(["https://example.com/hook"], payload, impl, "s3cr3t");
    const ts = state.headers["X-AIWS-Timestamp"];
    expect(ts).toMatch(/^\d+$/);
    expect(verifyWebhookSignature("s3cr3t", state.body, ts, state.headers["X-AIWS-Signature"])).toBe(true);
    // тело подписи — ровно то, что ушло в POST
    expect(state.headers["content-type"]).toBe("application/json");
  });

  it("без секрета — доставка как прежде, заголовков подписи нет", async () => {
    const { impl, state } = capturingFetch();
    await deliverWebhooks(["https://example.com/hook"], payload, impl);
    expect(state.headers["X-AIWS-Timestamp"]).toBeUndefined();
    expect(state.headers["X-AIWS-Signature"]).toBeUndefined();
  });

  it("emitEvent передаёт секрет блока events в доставки (secrets-ws)", async () => {
    writeEventsBlock({
      toggles: { "lead.created": { bell: false, webhook: true } },
      webhooks: { enabled: true, urls: ["https://example.com/hook"], secret: "bus-secret" }
    });
    const { impl, state } = capturingFetch();
    await emitEvent("lead.created", { text: "новый лид из теста", fetchImpl: impl });
    // доставка fire-and-forget (void deliverWebhooks) — даём ей микротаски завершиться
    await new Promise((resolve) => setTimeout(resolve, 50));
    const ts = state.headers["X-AIWS-Timestamp"];
    expect(ts).toMatch(/^\d+$/);
    expect(verifyWebhookSignature("bus-secret", state.body, ts, state.headers["X-AIWS-Signature"])).toBe(true);
    // секрет хранится в зашифрованном блоке events
    expect(readEventsBlock()?.webhooks?.secret).toBe("bus-secret");
  });
});

describe("подпись выгрузки лидов (postOutboundExport)", () => {
  it("секрет → x-export-secret + X-AIWS-*; подпись проверяется по фактическому телу", async () => {
    const { impl, state } = capturingFetch();
    const count = await postOutboundExport("https://crm.example/hook", "export-secret", { sentAt: "2026-01-01T00:00:00.000Z", count: 2, leads: [] }, impl);
    expect(count).toBe(2);
    expect(state.headers["x-export-secret"]).toBe("export-secret");
    const ts = state.headers["X-AIWS-Timestamp"];
    expect(ts).toMatch(/^\d+$/);
    expect(verifyWebhookSignature("export-secret", state.body, ts, state.headers["X-AIWS-Signature"])).toBe(true);
  });

  it("без секрета — ни x-export-secret, ни подписи", async () => {
    const { impl, state } = capturingFetch();
    await postOutboundExport("https://crm.example/hook", undefined, { count: 0 }, impl);
    expect(state.headers["x-export-secret"]).toBeUndefined();
    expect(state.headers["X-AIWS-Signature"]).toBeUndefined();
  });
});
