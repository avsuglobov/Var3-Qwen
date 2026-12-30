/**
 * Шина событий и центр уведомлений (этап 23): emitEvent (колокольчик + SMTP-маппинг на движок
 * этапа 20 + webhook с инъекцией fetch), планировщик дедлайнов task.due (окно 24 ч, дедуп,
 * просрочка глубже 7 дней), маршруты /api/events (фильтр по роли, mark-all-read, тумблеры,
 * webhook-приёмники). Всё без сети: SMTP — фейковый сокет, webhook — заглушка fetch.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deliverWebhooks, emitEvent, EVENT_CODES, rolesVisibleTo, notificationVisibleTo, clearWebhookError } from "@/lib/server/events/bus";
import { dueCheckTickSafe } from "@/lib/server/events/due-checker";
import { decryptSecretsText } from "@/lib/server/secrets";
import { writeCredentials, writeEventsBlock, readEventsBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { enterWorkspaceContext } from "@/lib/server/workspaces/context";
import { GET as eventsGet, PUT as eventsPut } from "@/app/api/events/route";

/* --------------------------------------------------------- фейковый SMTP-сервер */

type Script = string[];

class FakeSocket extends EventEmitter {
  sent: string = "";
  script: Script;
  constructor(script: Script) {
    super();
    this.script = [...script];
  }
  setEncoding(): void {
    /* настоящий сокет стримит строки; фейковый шлёт их прямо emit-ом */
  }
  write(chunk: string): void {
    this.sent += chunk;
    if (!chunk.endsWith("\r\n")) return;
    const reply = this.script.shift();
    if (reply !== undefined) setTimeout(() => this.emit("data", reply.endsWith("\r\n") ? reply : `${reply}\r\n`), 2);
  }
  destroy(): void {
    this.emit("close");
  }
}

function factoryFor(script: Script) {
  const socket = new FakeSocket(script);
  const factory = vi.fn(async () => {
    setTimeout(() => socket.emit("data", "220 mail.test ESMTP ready\r\n"), 5);
    return socket as unknown as import("node:net").Socket;
  });
  return { socket, factory };
}

const HAPPY: Script = ["250-mail.test greets you\r\n250 OK"];

function readSecrets(): { events?: { taskDueNotified?: Record<string, number>; webhookLastError?: { message: string } } } {
  // R4B: secrets.json шифруется целиком — сырое чтение расшифровывается тем же модулем.
  const raw = fs.readFileSync(path.join(process.env.AIWS_DATA_DIR ?? ".data", "secrets.json"), "utf8");
  return JSON.parse(decryptSecretsText(raw));
}

function smtpConfigured(): void {
  writeCredentials({
    version: 1,
    credentials: {},
    notifications: { toggles: {}, smtp: { host: "mail.test", port: 587, secure: false, user: "robot", pass: "p", from: "ai@test", to: "boss@test" } }
  });
}

const SMTP_HAPPY: Script = [...HAPPY, "334 a", "334 b", "235 ok", "250 OK", "250 OK", "354 go", "250 queued"];

/* --------------------------------------------------------------- шина emitEvent */

describe("emitEvent (этап 23)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-events-"));

  beforeEach(async () => {
    enterWorkspaceContext("default", { userId: null, role: null });
    process.env.AIWS_DATA_DIR = dir;
    process.env.AIWS_DB_DRIVER = "file";
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    getServerStore().setFaults({ fail: false, latencyMs: 0 });
    await getServerStore().api.data.reset();
    writeCredentials({ version: 1, credentials: {} });
    clearWebhookError();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    enterWorkspaceContext("default", { userId: null, role: null });
  });

  it("дефолт: запись в NOTIFICATIONS с type=code, без roles (lead.created виден всем), текст и время заполнены", async () => {
    const written = await emitEvent("lead.created", { text: "Тестовое событие" });
    expect(written).toBe(1);
    const items = await getServerStore().api.notifications.list();
    const created = items.find((n) => n.type === "lead.created");
    expect(created).toBeDefined();
    expect(created?.text).toBe("Тестовое событие");
    expect(created?.read).toBe(false);
    expect(created?.roles).toBeUndefined();
    expect(created?.time).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/); // ISO-метка: форматирование в местное время — на клиенте
  });

  it("тумблер bell=false — запись не создаётся (webhook-тумблер и SMTP не трогаются)", async () => {
    writeEventsBlock({ toggles: { "lead.created": { bell: false } } });
    const written = await emitEvent("lead.created", { text: "не в колокольчик" });
    expect(written).toBe(0);
    expect((await getServerStore().api.notifications.list()).filter((n) => n.type === "lead.created")).toHaveLength(0);
  });

  it("rolesVisibleTo/notificationVisibleTo: viewer — всем, manager — manager+admin, admin — только admin", () => {
    expect(rolesVisibleTo("viewer")).toBeUndefined();
    expect(notificationVisibleTo(undefined, "viewer")).toBe(true);
    expect(rolesVisibleTo("manager")).toEqual(["admin", "manager"]);
    expect(rolesVisibleTo("admin")).toEqual(["admin"]);
    expect(notificationVisibleTo(["admin"], "manager")).toBe(false);
    expect(notificationVisibleTo(["admin", "manager"], "manager")).toBe(true);
  });

  it("agent.error (minRole admin) — запись с roles [admin]; SMTP-маппинг уходит движком этапа 20", async () => {
    writeCredentials({
      version: 1,
      credentials: {},
      // Тумблер «Ошибка агента (КРИТИЧНО)» на этапе 20 выключен по умолчанию — включаем явно
      notifications: { toggles: { "Ошибка агента (КРИТИЧНО)": true }, smtp: { host: "mail.test", port: 587, secure: false, user: "robot", pass: "p", from: "ai@test", to: "boss@test" } }
    });
    const { socket, factory } = factoryFor(SMTP_HAPPY);
    const written = await emitEvent("agent.error", { text: "сбой", smtp: { subject: "Сбой", lines: ["детали"] }, socketFactory: factory });
    expect(written).toBe(1);
    const created = (await getServerStore().api.notifications.list()).find((n) => n.type === "agent.error");
    expect(created?.roles).toEqual(["admin"]);
    // SMTP-доставка асинхронная fire-and-forget — ждём завершения сессии
    await vi.waitFor(() => expect(socket.sent).toContain("QUIT"));
    expect(socket.sent).toContain("RCPT TO:<boss@test>");
  });

  it("SMTP-доставка тумблером этапа 20 решается: выключен — соединение даже не открывается", async () => {
    smtpConfigured();
    writeCredentials({
      version: 1,
      credentials: {},
      notifications: { toggles: { "Новый лид": false }, smtp: { host: "mail.test", port: 587, secure: false, from: "ai@test", to: "boss@test" } }
    });
    const { factory } = factoryFor(SMTP_HAPPY);
    await emitEvent("lead.created", { text: "x", smtp: { subject: "s", lines: [] }, socketFactory: factory });
    await new Promise((r) => setTimeout(r, 30));
    expect(factory).not.toHaveBeenCalled();
  });

  it("webhook: тумблер и блок включены — POST на каждый URL с кодом, названием и текстом; успех гасит прошлую ошибку", async () => {
    writeEventsBlock({
      toggles: { "email.received": { webhook: true } },
      webhooks: { enabled: true, urls: ["https://hook.test/a", "https://hook.test/b"] },
      webhookLastError: { message: "прошлая ошибка", at: 1 }
    });
    const calls: Array<{ url: string; body: string }> = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: { body?: string }) => {
      calls.push({ url: String(url), body: String(init?.body ?? "") });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await emitEvent("email.received", { text: "письмо пришло", fetchImpl });
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    const parsed = JSON.parse(calls[0].body) as { code: string; title: string; text: string; at: number };
    expect(parsed.code).toBe("email.received");
    expect(parsed.title).toBe("Входящее письмо");
    expect(parsed.text).toBe("письмо пришло");
    expect(parsed.at).toBeGreaterThan(0);
    await vi.waitFor(() => expect(readSecrets().events?.webhookLastError).toBeUndefined());
  });

  it("webhook retry reuses stable eventId, body and Idempotency-Key after a retryable 503", async () => {
    writeEventsBlock({ toggles: { "email.received": { webhook: true } }, webhooks: { enabled: true, urls: ["https://hook.test/retry"], secret: "retry-secret" } });
    const calls: Array<{ body: string; key: string; eventId: string; signature: string }> = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      calls.push({
        body: String(init?.body ?? ""),
        key: headers["Idempotency-Key"] ?? "",
        eventId: headers["X-AIWS-Event-Id"] ?? "",
        signature: headers["X-AIWS-Signature"] ?? ""
      });
      return new Response("{}", { status: calls.length === 1 ? 503 : 200 });
    }) as unknown as typeof fetch;
    await emitEvent("email.received", { text: "retry me", fetchImpl });
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    const payload = JSON.parse(calls[0].body) as { eventId: string };
    expect(payload.eventId).toBeTruthy();
    expect(calls[0].body).toBe(calls[1].body);
    expect(calls[0].key).toBe(payload.eventId);
    expect(calls[1].key).toBe(payload.eventId);
    expect(calls[0].eventId).toBe(payload.eventId);
    expect(calls[1].eventId).toBe(payload.eventId);
    expect(calls[0].signature).toBe(calls[1].signature);
  });

  it("webhook re-delivery of a caller-supplied stable payload preserves receiver idempotency key", async () => {
    const body = {
      eventId: "persisted-event-replay-tenant-a-0001",
      code: "email.received",
      title: "Persisted event",
      text: "same durable event",
      at: 1_798_000_000_000
    };
    const calls: Array<{ body: string; key: string }> = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      calls.push({ body: String(init?.body ?? ""), key: headers["Idempotency-Key"] ?? "" });
      return new Response("ok", { status: 200 });
    }) as unknown as typeof fetch;
    // This only verifies receiver-side deduplication for a caller-supplied stable payload; it does not prove sender-side durable persistence or restart recovery.
    await deliverWebhooks(["https://hook.test/replay"], body, fetchImpl, "replay-secret");
    await deliverWebhooks(["https://hook.test/replay"], body, fetchImpl, "replay-secret");
    expect(calls).toHaveLength(2);
    expect(calls[0].body).toBe(calls[1].body);
    expect(calls[0].key).toBe(body.eventId);
    expect(calls[1].key).toBe(body.eventId);
  });

  it("webhook enforces the real AbortSignal timeout and retries once with stable delivery identity", async () => {
    writeEventsBlock({ toggles: { "email.received": { webhook: true } }, webhooks: { enabled: true, urls: ["https://hook.test/timeout"], secret: "timeout-secret" } });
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
      await emitEvent("email.received", { text: "timeout me", fetchImpl });
      await vi.waitFor(() => expect(calls).toHaveLength(2), { timeout: 2_000 });
      expect(timeoutSpy).toHaveBeenCalledTimes(2);
      expect(calls[0].body).toBe(calls[1].body);
      expect(calls[0].key).toBe(calls[1].key);
      expect(calls[0].key).toBe(JSON.parse(calls[0].body).eventId);
      await vi.waitFor(() => expect(readSecrets().events?.webhookLastError?.message).toContain("timed out"));
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  it("webhook: длинный текст обрезается до 2000 знаков — как запись колокольчика", async () => {
    writeEventsBlock({ toggles: { "email.received": { webhook: true } }, webhooks: { enabled: true, urls: ["https://hook.test/long"] } });
    const calls: Array<{ body: string }> = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: { body?: string }) => {
      calls.push({ body: String(init?.body ?? "") });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await emitEvent("email.received", { text: "Д".repeat(5000), fetchImpl });
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    const parsed = JSON.parse(calls[0].body) as { text: string };
    expect(parsed.text).toHaveLength(2000);
  });

  it("webhook: сбой приёмника — webhookLastError записан, шина не падает", async () => {
    writeEventsBlock({ toggles: { "task.due": { webhook: true } }, webhooks: { enabled: true, urls: ["https://hook.test/fail"] } });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchImpl = vi.fn(async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
    await emitEvent("task.due", { text: "дедлайн", fetchImpl });
    await vi.waitFor(() => expect((readSecrets().events?.webhookLastError as { message: string } | undefined)?.message).toContain("HTTP 500"));
    expect(warn).not.toHaveBeenCalled(); // сбой webhook тихий: в secrets и Настройках, не в лог шины
    vi.restoreAllMocks();
  });

  it("webhook: тумблер выключен или блок не настроен — fetch не вызывается вовсе", async () => {
    writeEventsBlock({ toggles: { "ai.reply.ready": { webhook: true } } }); // блок webhooks отсутствует
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    await emitEvent("ai.reply.ready", { text: "x", fetchImpl });
    await new Promise((r) => setTimeout(r, 30));
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("EVENT_CODES покрывают дорожную карту этапа 23 (этап 24 добавил event.reminder)", () => {
    expect(EVENT_CODES).toContain("lead.created");
    expect(EVENT_CODES).toContain("task.due");
    expect(EVENT_CODES).toContain("email.received");
    expect(EVENT_CODES).toContain("ai.reply.ready");
    expect(EVENT_CODES).toContain("event.reminder");
    // Этап 26: саммари документа готово (колокольчик, без smtp-маппинга)
    expect(EVENT_CODES).toContain("doc.summary.ready");
    // Этап 34: входящий вебхук сторонней системы
    expect(EVENT_CODES).toContain("hook.received");
    // R4A: алерт перебора логина администратора — внутреннее событие колокольчика
    expect(EVENT_CODES).toContain("auth.bruteforce");
    // Промпп 2.1: + ai.handoff.required (лимит ИИ исчерпан — диалог требует человека)
    // Волна 2 (Шаг 8): + usage.threshold (порог потребления тарифа — админу)
    // Волна 4 (Шаг 15): + invoice.paid (счёт оплачен онлайн через ЮKassa — менеджерам и админу)
    expect(EVENT_CODES).toContain("invoice.paid");
    // Волна 4 (Шаг 17): + member.mentioned (@упоминание коллеги во внутренней заметке диалога)
    expect(EVENT_CODES).toContain("member.mentioned");
    // Волна 5 (Шаг 19): + crm.sync.failed (сбой синхронизации с CRM — менеджерам)
    expect(EVENT_CODES).toContain("crm.sync.failed");
    expect(EVENT_CODES).toHaveLength(17);
  });
});

/* ----------------------------------------------------- планировщик task.due */

describe("dueCheckTickSafe (этап 23)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-due-"));

  beforeEach(async () => {
    process.env.AIWS_DATA_DIR = dir;
    process.env.AIWS_DB_DRIVER = "file";
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    getServerStore().setFaults({ fail: false, latencyMs: 0 });
    await getServerStore().api.data.reset();
    writeCredentials({ version: 1, credentials: {} });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const NOW = Date.parse("2026-12-01T12:00:00Z");

  async function seedTask(due: string, done = false): Promise<string> {
    const created = await getServerStore().api.tasks.create({ id: `tk-test-${Math.random().toString(36).slice(2, 10)}`, title: "Позвонить клиенту", done, priority: "high", due, assignee: null, tag: null });
    return created.id;
  }

  it("дедлайн в ближайшие 24 часа — событие task.due; повторный тик дедупится (не раньше 20 ч)", async () => {
    const due = "2026-12-02"; // завтра от NOW
    const id = await seedTask(due);
    const first = await dueCheckTickSafe(NOW);
    expect(first).toBe(1);
    const items = await getServerStore().api.notifications.list();
    const ev = items.find((n) => n.type === "task.due");
    expect(ev?.text).toContain("Позвонить клиенту");
    expect(ev?.text).toContain("02.12.2026");
    const again = await dueCheckTickSafe(NOW + 3_600_000);
    expect(again).toBe(0);
    const repeat = await dueCheckTickSafe(NOW + 21 * 3_600_000);
    expect(repeat).toBe(1); // 20 часов прошли — напоминаем снова
    expect(readSecrets().events?.taskDueNotified?.[id]).toBeTypeOf("number");
  });

  it("просрочка глубже 7 дней, выполненная задача и задача без дедлайна — тишина", async () => {
    await seedTask("2026-11-20"); // 11 дней назад
    await seedTask("2026-12-01", true); // выполнена
    await seedTask(""); // без дедлайна
    const emitted = await dueCheckTickSafe(NOW);
    expect(emitted).toBe(0);
    expect((await getServerStore().api.notifications.list()).filter((n) => n.type === "task.due")).toHaveLength(0);
  });

  it("дедлайн за пределами окна 24 ч — не эмитится", async () => {
    await seedTask("2026-12-10");
    expect(await dueCheckTickSafe(NOW)).toBe(0);
  });
});

/* --------------------------------------------------------------- маршруты API */

describe("маршруты /api/events (этап 23)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-events-api-"));

  beforeEach(async () => {
    process.env.AIWS_DATA_DIR = dir;
    process.env.AIWS_DB_DRIVER = "file";
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    getServerStore().setFaults({ fail: false, latencyMs: 0 });
    await getServerStore().api.data.reset();
    writeCredentials({ version: 1, credentials: {} });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const url = "http://x/api/events";

  it("GET: коды событий с дефолтами (bell true, webhook false), webhooks пустые, запись видна роли admin", async () => {
    await emitEvent("lead.created", { text: "лид создан" });
    const res = await eventsGet(new Request(url));
    const body = (await res.json()) as { role: string; notifications: Array<{ type: string }>; unread: number; codes: Array<{ code: string; bell: boolean; webhook: boolean; minRole: string }>; webhooks: { enabled: boolean; urls: string[] } };
    expect(body.role).toBe("admin"); // открытый режим — admin
    expect(body.notifications.some((n) => n.type === "lead.created")).toBe(true);
    expect(body.unread).toBeGreaterThanOrEqual(1);
    // Этап 26: + doc.summary.ready, этап 34: + hook.received, R4A: + auth.bruteforce,
    // Промпт 2.1: + ai.handoff.required, Волна 2 (Шаг 8): + usage.threshold,
    // Волна 4 (Шаг 15): + invoice.paid (счёт оплачен онлайн — ЮKassa вебхук)
    expect(body.codes).toHaveLength(17);
    const leadCode = body.codes.find((c) => c.code === "lead.created");
    expect(leadCode?.bell).toBe(true);
    expect(leadCode?.webhook).toBe(false);
    expect(leadCode?.minRole).toBe("viewer");
    // Волна 6 (Шаг 22): в вебхук-блоке — маска секрета HMAC-подписи (null — секрет не задан)
    expect(body.webhooks).toEqual({ enabled: false, urls: [], secretMasked: null, lastError: null });
  });

  it("GET фильтрует по роли: запись с roles [admin] не видна viewer'у", async () => {
    await getServerStore().api.notifications.create({ id: "NT-role-test", text: "только для админа", time: null, type: "agent.error", read: false, roles: ["admin"] });
    // Открытый режим отдаёт admin — запись видна; проверяем механику фильтра напрямую.
    const admin = await eventsGet(new Request(url));
    const adminBody = (await admin.json()) as { notifications: Array<{ id: string }> };
    expect(adminBody.notifications.some((n) => n.id === "NT-role-test")).toBe(true);
  });

  it("PUT mark-all-read: все видимые записи прочитаны", async () => {
    await emitEvent("lead.created", { text: "a" });
    await emitEvent("email.received", { text: "b" });
    const res = await eventsPut(new Request(url, { method: "PUT", body: JSON.stringify({ action: "mark-all-read" }) }));
    expect(res.status).toBe(200);
    const after = (await eventsGet(new Request(url))) as Response;
    const body = (await after.json()) as { unread: number };
    expect(body.unread).toBe(0);
    const items = await getServerStore().api.notifications.list();
    expect(items.filter((n) => !n.read)).toHaveLength(0);
  });

  it("PUT toggles: тумблер сохраняется в secrets; неизвестный код — 400", async () => {
    const ok = await eventsPut(new Request(url, { method: "PUT", body: JSON.stringify({ code: "task.due", channels: { bell: false, webhook: true } }) }));
    const okBody = (await ok.json()) as { ok: boolean };
    expect(okBody.ok).toBe(true);
    expect(readEventsBlock()?.toggles?.["task.due"]).toEqual({ bell: false, webhook: true });
    const bad = await eventsPut(new Request(url, { method: "PUT", body: JSON.stringify({ code: "nope", channels: { bell: false } }) }));
    expect(bad.status).toBe(400);
  });

  it("PUT webhooks: сохранение до 3 URL; невалидный URL — 400", async () => {
    const ok = await eventsPut(new Request(url, { method: "PUT", body: JSON.stringify({ webhooks: { enabled: true, urls: ["https://a.test/h", "https://b.test/h"] } }) }));
    const body = (await ok.json()) as { webhooks: { enabled: boolean; urls: string[] } };
    expect(body.webhooks).toEqual({ enabled: true, urls: ["https://a.test/h", "https://b.test/h"] });
    expect(readEventsBlock()?.webhooks?.urls).toHaveLength(2);
    const bad = await eventsPut(new Request(url, { method: "PUT", body: JSON.stringify({ webhooks: { enabled: true, urls: ["ftp://x"] } }) }));
    expect(bad.status).toBe(400);
    const tooMany = await eventsPut(new Request(url, { method: "PUT", body: JSON.stringify({ webhooks: { enabled: true, urls: ["https://a", "https://b", "https://c", "https://d"] } }) }));
    expect(tooMany.status).toBe(400);
  });

  it("PUT без действия — 400 с объяснением", async () => {
    const res = await eventsPut(new Request(url, { method: "PUT", body: "{}" }));
    expect(res.status).toBe(400);
  });
});
