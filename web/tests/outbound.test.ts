import fs from "node:fs";
import { mkdirSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getOutbound, POST as postOutbound, PUT as putOutbound } from "@/app/api/outbound/route";
import { readOutboundBlock, writeOutboundBlock } from "@/lib/server/hooks";
import { buildExportPayload, postOutboundExport, sendOutboundExport } from "@/lib/server/outbound";
import { getServerStore } from "@/lib/server/store";
import { SEED_DATA } from "@/lib/mock-data/seed";

/**
 * Выгрузка лидов наружу (этап 34): payload {sentAt, count, leads}, отправка на приёмник
 * с X-Export-Secret, честные ошибки (нет приёмника, приёмник ответил 500), статусы в блоке
 * outbound, контракт /api/outbound (400 на неверный URL/интервал, маска секрета, send).
 */

const tempDirs: string[] = [];
afterAll(() => {
  for (const d of tempDirs) fs.rmSync(d, { recursive: true, force: true });
});

const req = (method: string, body?: unknown): Request =>
  new Request("http://localhost/api/outbound", {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });

describe("выгрузка лидов наружу (этап 34)", () => {
  beforeEach(async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "aiws-outbound-"));
    tempDirs.push(dir);
    process.env.AIWS_DATA_DIR = dir;
    delete process.env.AIWS_DB_DRIVER;
    mkdirSync(dir, { recursive: true });
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    getServerStore().setFaults({ fail: false, latencyMs: 0 });
  });

  it("payload: sentAt ISO, count = числу лидов, лиды целиком", () => {
    const payload = buildExportPayload(SEED_DATA.LEADS);
    expect(payload.count).toBe(SEED_DATA.LEADS.length);
    expect(payload.sentAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(payload.leads).toEqual(SEED_DATA.LEADS);
    expect(() => buildExportPayload([])).not.toThrow();
    expect(buildExportPayload([]).count).toBe(0);
  });

  it("без приёмника — честный отказ; с приёмником — отправка и статусы (fetch инъекция)", async () => {
    expect(readOutboundBlock()).toBeNull();
    const none = await sendOutboundExport(async () => { throw new Error("сеть не нужна"); });
    expect(none.ok).toBe(false);
    expect(none.message).toContain("Приёмник не настроен");

    let calledUrl = "", calledSecret: string | null = null, calledBody = "";
    const fetchImpl = (async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      calledUrl = String(url);
      calledSecret = (init?.headers as Record<string, string>)["x-export-secret"] ?? null;
      calledBody = String(init?.body);
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;

    // приёмник сохранён маршрутом, затем выгрузка; в чистом хранилище создаём лиды сами
    const store = getServerStore();
    await store.api.leads.createMany([SEED_DATA.LEADS[0], { ...SEED_DATA.LEADS[1], id: "LD-T2", name: "Бета" }]);
    const leadCount = (await store.api.leads.list()).length;
    expect(leadCount).toBe(2);
    expect((await putOutbound(req("PUT", { url: "https://crm.example/hook", secret: "secret-1", intervalHours: 24 }))).status).toBe(200);
    const result = await sendOutboundExport(fetchImpl);
    expect(result.ok).toBe(true);
    expect(result.message).toContain(`лидов: ${leadCount}`);
    expect(calledUrl).toBe("https://crm.example/hook");
    expect(calledSecret).toBe("secret-1");
    expect(JSON.parse(calledBody).count).toBe(leadCount);
    const block = readOutboundBlock();
    expect(block?.lastSentAt).toBeGreaterThan(0);
    expect(block?.lastCount).toBe(leadCount);
    expect(block?.lastError).toBeUndefined();
  });

  it("export retry reuses exportId, body and Idempotency-Key after a retryable 503", async () => {
    const payload = buildExportPayload([SEED_DATA.LEADS[0]]);
    const calls: Array<{ body: string; key: string; eventId: string }> = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      calls.push({
        body: String(init?.body ?? ""),
        key: headers["Idempotency-Key"] ?? "",
        eventId: headers["X-AIWS-Event-Id"] ?? ""
      });
      return new Response("{}", { status: calls.length === 1 ? 503 : 200 });
    }) as unknown as typeof fetch;
    const count = await postOutboundExport("https://crm.example/export", "export-secret", payload, fetchImpl);
    expect(count).toBe(1);
    expect(calls).toHaveLength(2);
    expect(calls[0].body).toBe(calls[1].body);
    expect(calls[0].key).toBe(payload.exportId);
    expect(calls[1].key).toBe(payload.exportId);
    expect(calls[0].eventId).toBe(payload.exportId);
    expect(calls[1].eventId).toBe(payload.exportId);
    expect(JSON.parse(calls[0].body).exportId).toBe(payload.exportId);
  });

  it("export enforces the real AbortSignal timeout and retries once with the same exportId", async () => {
    const payload = buildExportPayload([SEED_DATA.LEADS[0]]);
    const nativeTimeout = AbortSignal.timeout.bind(AbortSignal);
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => nativeTimeout(10));
    const calls: Array<{ body: string; key: string }> = [];
    const fetchImpl = vi.fn((_url: string | URL | Request, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (!signal) { reject(new Error("timeout signal missing")); return; }
      const fail = () => reject(signal.reason ?? new DOMException("Timed out", "TimeoutError"));
      if (signal.aborted) fail();
      else signal.addEventListener("abort", fail, { once: true });
      const headers = init?.headers as Record<string, string>;
      calls.push({ body: String(init?.body ?? ""), key: headers["Idempotency-Key"] ?? "" });
    })) as unknown as typeof fetch;
    try {
      await expect(postOutboundExport("https://crm.example/timeout", "timeout-secret", payload, fetchImpl)).rejects.toThrow();
      expect(timeoutSpy).toHaveBeenCalledTimes(2);
      expect(calls).toHaveLength(2);
      expect(calls[0].body).toBe(calls[1].body);
      expect(calls[0].key).toBe(payload.exportId);
      expect(calls[1].key).toBe(payload.exportId);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  it("сбой приёмника (500) — честная ошибка в блоке и в ответе", async () => {
    writeOutbound({ url: "https://crm.example/hook", secret: "с", intervalHours: 0 });
    const fetchImpl = (async (): Promise<Response> => new Response("{}", { status: 500 })) as unknown as typeof fetch;
    const result = await sendOutboundExport(fetchImpl);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("500");
    expect(readOutboundBlock()?.lastError?.message).toContain("500");
  });

  it("контракт /api/outbound: 400 на неверный URL и интервал; GET маскирует секрет; send-действие", async () => {
    expect((await putOutbound(req("PUT", { url: "не-url" }))).status).toBe(400);
    expect((await putOutbound(req("PUT", { url: "https://ok.example/h", intervalHours: 12 }))).status).toBe(400);
    expect((await putOutbound(req("PUT", { url: "https://ok.example/h", secret: "secret-long", intervalHours: 168 }))).status).toBe(200);
    // секрет уходит HTTP-заголовком — только печатные ASCII; кириллица/пробелы — честный 400
    expect((await putOutbound(req("PUT", { url: "https://ok.example/h", secret: "секрет", intervalHours: 168 }))).status).toBe(400);
    expect((await putOutbound(req("PUT", { url: "https://ok.example/h", secret: "два слова", intervalHours: 168 }))).status).toBe(400);

    const state = (await (await getOutbound(req("GET"))).json()) as { configured: boolean; secret?: string; secretMasked: string | null; intervalHours: number };
    expect(state.configured).toBe(true);
    expect(state.secret).toBeUndefined();
    expect(state.secretMasked).toContain("••••");
    expect(state.intervalHours).toBe(168);

    // маска в PUT не перезаписывает секрет
    await putOutbound(req("PUT", { url: "https://ok.example/h", secret: "••••1234", intervalHours: 168 }));
    expect(readOutboundBlock()?.secret).toBe("secret-long");

    expect((await postOutbound(req("POST", { action: "nope" }))).status).toBe(400);
    // send идёт реальным POST на приёмник — стабим глобальный fetch (без сети)
    let sentCount: number | null = null;
    vi.stubGlobal("fetch", (async (_url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      sentCount = JSON.parse(String(init?.body)).count as number;
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch);
    const send = (await (await postOutbound(req("POST", { action: "send" }))).json()) as { ok: boolean; message: string };
    vi.unstubAllGlobals();
    expect(send.ok).toBe(true);
    expect(send.message).toMatch(/лидов: \d+/);
    expect(sentCount).toBe((await getServerStore().api.leads.list()).length);
  });
});

/** Прямая запись блока — для кейсов, где маршрут не участвует. */
function writeOutbound(block: { url: string; secret?: string; intervalHours: 0 | 24 | 168 }): void {
  writeOutboundBlock({ ...block, updatedAt: Date.now() });
}
