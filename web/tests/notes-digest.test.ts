import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-notes-digest-"));

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, SESSION_COOKIE } from "@/lib/server/auth";
import { parseMentions } from "@/lib/server/notes";
import { POST as notesPost } from "@/app/api/conversations/[id]/notes/route";
import { notificationVisibleTo } from "@/lib/server/events/bus";
import { resetAuditLogForTests, readAuditEntries } from "@/lib/server/audit-log";
import { writeAuthBlock, readAuthBlock, writeCredentials, writeNotificationsBlock, writeCsatBlock, readNotificationsBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { enterWorkspaceContext } from "@/lib/server/workspaces/context";
import { csatAverageSince, digestDue, buildDigestLines, collectDigestInput, sendDigest } from "@/lib/server/notify/digest";
import { POST as digestPost } from "@/app/api/notifications/digest/route";
import type { SmtpSendConfig } from "@/lib/server/notify/smtp";
import type { CsatRequest } from "@/lib/integrations/types";
import type { Conversation, Lead } from "@/lib/schemas";

/**
 * Волна 4, Шаг 17: командные уведомления и полировка журнала аудита.
 *  — внутренние заметки диалога с @упоминаниями коллег: разбор, адресные уведомления
 *    колокольчика (member.mentioned, users — id пользователей), честные skipped, аудит;
 *  — видимость адресных записей только упомянутым пользователям;
 *  — SMTP-дайджест для администраторов: данные сводки из хранилища, строки письма,
 *    расписание (digestDue) и отправка через SMTP-транспорт (фейковый сокет, без сети).
 */

vi.mock("@/lib/server/tenant-context-store", () => ({
  resolveRuntimeTenantRequestContext: vi.fn(async (userId: string, workspaceId: string) => {
    if (workspaceId !== "ws-notes-test") return null;
    return {
      userId,
      tenantId: "",
      workspaceId,
      tenantRole: userId === "u-admin" ? "tenant_admin" : "member",
      workspaceRole: userId === "u-manager" ? "manager" : "admin"
    };
  }),
  hasRuntimePlatformOperatorGrant: vi.fn(async () => false)
}));

const json = (body: unknown, method = "POST", headers: Record<string, string> = {}): Request =>
  new Request("http://x/api", { method, headers: { "content-type": "application/json", ...headers }, body: method === "GET" ? undefined : JSON.stringify(body) });

/** Запрос с сессией менеджера (упоминания и заметки — маршруты с guardApi). */
function authedJson(body: unknown, userId = "u-manager"): Request {
  const auth = readAuthBlock()!;
  const token = createSession(auth, userId, "ws-notes-test");
  return json(body, "POST", { cookie: `${SESSION_COOKIE}=${token}` });
}

const seqConv = (): Conversation => {
  const n = Math.floor(Math.random() * 1_000_000);
  return {
    id: `conv-notes-${n}`,
    contactName: "Тестовый клиент",
    channel: "site",
    agentId: "ag-1",
    mode: "ai",
    status: "В работе",
    messages: [{ from: "client", text: "Здравствуйте!" }],
    context: { who: "Тестовый клиент", channel: "Веб-виджет", history: "", nextStep: "", files: 0 }
  };
};

const adminUser = {
  id: "u-admin",
  login: "admin",
  passHash: "h".repeat(16),
  passSalt: "s".repeat(8),
  role: "admin" as const,
  createdAt: Date.now(),
  email: "boss@test"
};
const managerUser = {
  id: "u-manager",
  login: "manager",
  passHash: "h".repeat(16),
  passSalt: "s".repeat(8),
  role: "manager" as const,
  createdAt: Date.now()
};

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  enterWorkspaceContext("ws-notes-test", {
    userId: "u-manager",
    role: "manager",
    tenantId: "00000000-0000-4000-8000-000000000004",
    tenantRole: "tenant_admin"
  });
  await getServerStore().api.data.reset();
  writeCredentials({ version: 1, credentials: {} }); // открытый режим: guardApi пропускает
  writeAuthBlock({ users: [] } as never);
  resetAuditLogForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  enterWorkspaceContext("default", { userId: null, role: null });
});

/* ----------------------------------------------------------- Заметки и упоминания */

describe("волна 4, шаг 17: разбор упоминаний", () => {
  it("parseMentions: логины без дублей, максимум 10, не-логины игнорируются", () => {
    expect(parseMentions("передай @boss и @boss, а также @Manager.2-fine")).toEqual(["boss", "manager.2-fine"]);
    expect(parseMentions("без упоминаний")).toEqual([]);
    expect(parseMentions("@aa @bb @cc @dd @ee @ff @gg @hh @ii @jj @kk")).toHaveLength(10);
    expect(parseMentions("email test@user.example не логин")).toEqual(["user.example"]); // по регламенту — @ перед словом
  });
});

describe("волна 4, шаг 17: заметки к диалогу", () => {
  it("сохраняет заметку, шлёт адресные уведомления упомянутым и пишет аудит; неизвестные — в skipped", async () => {
    writeAuthBlock({ users: [adminUser, managerUser] } as never);
    const conv = await getServerStore().api.conversations.create(seqConv());
    const res = await notesPost(authedJson({ text: "Посмотри, пожалуйста, @Manager и @ghost — @admin тоже" }), { params: Promise.resolve({ id: conv.id }) });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { note: { text: string; authorLogin: string; mentions: string[] }; mentioned: string[]; skipped: string[] };
    expect(body.note.text).toContain("@Manager");
    expect(body.mentioned).toEqual(["admin", "manager"]); // ghost не существует; упоминания хранятся логинами
    expect(body.skipped).toEqual(["ghost"]);
    // Заметка в записи диалога
    const updated = (await getServerStore().api.conversations.get(conv.id)) as Conversation;
    expect(updated.notes).toHaveLength(1);
    expect(updated.notes?.[0]?.mentions).toEqual(["admin", "manager"]);
    // Адресное уведомление в колокольчик: users — id пользователей, текст с контактом
    const notifications = await getServerStore().api.notifications.list();
    const mention = notifications.find((n) => n.type === "member.mentioned");
    expect(mention).toBeDefined();
    expect((mention as { users?: string[] }).users).toEqual(["u-admin", "u-manager"]);
    expect(mention?.text).toContain("Тестовый клиент");
    // Событие аудита
    expect(readAuditEntries().some((e) => e.action === "conversation.note" && e.summary.includes("упоминания: admin, manager"))).toBe(true);
  });

  it("без упоминаний уведомления нет; пустой текст — 400; неизвестный диалог — 404", async () => {
    writeAuthBlock({ users: [adminUser] } as never);
    const conv = await getServerStore().api.conversations.create(seqConv());
    await notesPost(authedJson({ text: "просто заметка" }, "u-admin"), { params: Promise.resolve({ id: conv.id }) });
    expect((await getServerStore().api.notifications.list()).some((n) => n.type === "member.mentioned")).toBe(false);

    const bad = await notesPost(authedJson({ text: "   " }, "u-admin"), { params: Promise.resolve({ id: conv.id }) });
    expect(bad.status).toBe(400);

    const missing = await notesPost(authedJson({ text: "заметка" }, "u-admin"), { params: Promise.resolve({ id: "conv-none" }) });
    expect(missing.status).toBe(404);
  });

  it("адресная запись колокольчика видна только упомянутым пользователям", () => {
    const users = ["u-admin"];
    expect(notificationVisibleTo(undefined, "viewer", users, "u-admin")).toBe(true);
    expect(notificationVisibleTo(undefined, "admin", users, "u-manager")).toBe(false);
    expect(notificationVisibleTo(undefined, "admin", users, null)).toBe(false);
    // Без users — обычная роль-логика
    expect(notificationVisibleTo(["admin"], "admin")).toBe(true);
    expect(notificationVisibleTo(["admin"], "viewer")).toBe(false);
  });
});

/* ---------------------------------------------------------------- SMTP-дайджест */

const SMTP: SmtpSendConfig = { host: "mail.test", port: 587, secure: false, user: "robot", pass: "s3cret", from: "ai@test", to: "boss@test" };
const HAPPY: string[] = ["250-mail.test greets you\r\n250-SIZE 35882577\r\n250 OK"];

class FakeSocket extends EventEmitter {
  sent = "";
  script: string[];
  constructor(script: string[]) {
    super();
    this.script = [...script];
  }
  setEncoding(): void { /* фейковый сокет стримит строки прямо emit-ом */ }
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

describe("волна 4, шаг 17: расчёт дайджеста", () => {
  it("csatAverageSince: среднее по оценкам периода, без оценок — null", () => {
    const now = Date.now();
    const req = (score: number, ratedAt: number): CsatRequest =>
      ({ token: `rt-${score}-${ratedAt}`, channel: "widget", conversationId: "c", contactName: "x", createdAt: ratedAt, score, ratedAt }) as CsatRequest;
    const avg = csatAverageSince([req(5, now - 1000), req(4, now - 2000), req(5, now - 10 * 86_400_000)], now - 86_400_000, now);
    expect(avg.count).toBe(2);
    expect(avg.avg).toBe(4.5);
    expect(csatAverageSince([req(5, now - 10 * 86_400_000)], now - 86_400_000).avg).toBeNull();
  });

  it("digestDue: off — никогда; daily — раз в день после 9:00; weekly — раз в 7 дней", () => {
    const morning = new Date(2026, 5, 10, 10, 0);
    const night = new Date(2026, 5, 10, 3, 0);
    expect(digestDue(undefined, morning)).toBe(false);
    expect(digestDue({ mode: "off" }, morning)).toBe(false);
    expect(digestDue({ mode: "daily" }, morning)).toBe(true);
    expect(digestDue({ mode: "daily" }, night)).toBe(false);
    const today = new Date(2026, 5, 10, 10, 0).getTime();
    expect(digestDue({ mode: "daily", lastSentAt: today }, morning)).toBe(false);
    const yesterday = new Date(2026, 5, 9, 10, 0).getTime();
    expect(digestDue({ mode: "daily", lastSentAt: yesterday }, morning)).toBe(true);
    expect(digestDue({ mode: "weekly", lastSentAt: yesterday }, morning)).toBe(false);
    const weekAgo = new Date(2026, 5, 3, 10, 0).getTime();
    expect(digestDue({ mode: "weekly", lastSentAt: weekAgo }, morning)).toBe(true);
  });

  it("buildDigestLines: строки с реальными числами; пустые оценки — честная строка", () => {
    const lines = buildDigestLines({ newLeads: 3, closedDialogs: 1, escalations: 2, telegramMessages: 5, csatAvg: 4.5, csatCount: 2 }, "daily");
    expect(lines.join("\n")).toContain("Новые лиды CRM: 3");
    expect(lines.join("\n")).toContain("Средняя оценка CSAT: 4.50 из 5");
    const empty = buildDigestLines({ newLeads: 0, closedDialogs: 0, escalations: 0, telegramMessages: 0, csatAvg: null, csatCount: 0 }, "weekly");
    expect(empty.join("\n")).toContain("Оценок CSAT за период нет");
    expect(empty.join("\n")).toContain("за неделю");
  });

  it("collectDigestInput считает из хранилища: лиды по ts, диалоги по датам, эскалации и CSAT", async () => {
    const now = Date.now();
    const freshLead: Lead = { id: "l-1", name: "Свежий", channel: "site", stageId: "s", funnelId: "f", agentId: "a", value: null, events: [{ t: "12:00", ts: now - 1000, actor: "ai", text: "Создан" }] };
    const oldLead: Lead = { ...freshLead, id: "l-2", name: "Старый", events: [{ t: "12:00", ts: now - 30 * 86_400_000, actor: "ai", text: "Создан" }] };
    const demoLead: Lead = { ...freshLead, id: "l-3", name: "Демо", events: [{ t: "12:00", actor: "ai", text: "Создан" }] };
    await getServerStore().api.leads.create(oldLead);
    await getServerStore().api.leads.create(demoLead);
    await getServerStore().api.leads.create(freshLead);
    const today = new Date().toISOString().slice(0, 10);
    await getServerStore().api.conversations.create({ ...seqConv(), id: "conv-closed", status: "Обработано", messages: [{ from: "client", text: "привет", date: today }] });
    await getServerStore().api.conversations.create({ ...seqConv(), id: "conv-open", status: "В работе", messages: [{ from: "client", text: "привет", date: today }] });
    await getServerStore().api.notifications.create({ id: "NT-esc", text: "эскалация", time: new Date(now - 1000).toISOString().slice(0, 19) + "Z", type: "handoff.requested", read: false });
    await getServerStore().api.notifications.create({ id: "NT-old", text: "старая", time: new Date(now - 30 * 86_400_000).toISOString().slice(0, 19) + "Z", type: "handoff.requested", read: false });
    await getServerStore().api.tgMessages.create({
      id: "tg-1", botId: "b", chatId: "1", chatType: "private", messageId: "m1", from: "Клиент", date: now - 1000,
      text: "привет", status: "Новое", attachments: [], category: null, categorySource: null, responder: "ai", agentId: null, linkedLeadId: null, lastError: null
    } as never);
    writeCsatBlock({ requests: [{ token: "rt-abcdef012345", channel: "widget", conversationId: "conv-closed", contactName: "x", createdAt: now - 1000, score: 5, ratedAt: now - 1000 }] });
    const input = await collectDigestInput("daily", now);
    expect(input.newLeads).toBe(1);
    expect(input.closedDialogs).toBe(1);
    expect(input.escalations).toBe(1);
    expect(input.telegramMessages).toBe(1);
    expect(input.csatAvg).toBe(5);
    expect(input.csatCount).toBe(1);
  });
});

describe("волна 4, шаг 17: отправка дайджеста", () => {
  it("без SMTP и без email админов — честный отказ без сети", async () => {
    writeNotificationsBlock({ smtp: undefined });
    const noSmtp = await sendDigest("daily");
    expect(noSmtp.ok).toBe(false);
    expect(noSmtp.message).toContain("SMTP не настроен");
    writeNotificationsBlock({ smtp: SMTP });
    writeAuthBlock({ users: [{ ...adminUser, email: undefined }, managerUser] } as never);
    const noEmail = await sendDigest("daily");
    expect(noEmail.ok).toBe(false);
    expect(noEmail.message).toContain("email");
    expect(readNotificationsBlock()?.digest?.lastResult).toContain("email");
  });

  it("отправка админам с email: письмо через SMTP-транспорт, lastSentAt и lastResult записаны", async () => {
    writeAuthBlock({ users: [adminUser, managerUser] } as never); // email только у adminUser
    writeNotificationsBlock({ smtp: SMTP });
    const socket = new FakeSocket([...HAPPY, "334 VXNlcm5hbWU6", "334 UGFzc3dvcmQ6", "235 2.7.0 accepted", "250 2.1.0 OK", "250 2.1.5 OK", "354 End data with <CR><LF>.<CR><LF>", "250 2.0.0 OK: queued", "221 bye"]);
    // greeting — макротаймером: к моменту срабатывания lineReader уже подписан на data (как в notifications.test.ts)
    const factory = vi.fn(async () => {
      setTimeout(() => socket.emit("data", "220 mail.test ESMTP ready\r\n"), 5);
      return socket as never;
    });
    const result = await sendDigest("daily", factory);
    expect(result.ok).toBe(true);
    expect(socket.sent).toContain("RCPT TO:<boss@test>");
    expect(socket.sent).toContain("Дайджест ai-workspace за сутки");
    const digest = readNotificationsBlock()?.digest;
    expect(digest?.lastSentAt).toBeGreaterThan(0);
    expect(digest?.lastResult).toContain("boss@test");
  });

  it("маршрут POST /api/notifications/digest: без SMTP — 503, битый period — 400", async () => {
    writeAuthBlock({ users: [adminUser, managerUser] } as never);
    const token = createSession(readAuthBlock()!, "u-admin", "ws-notes-test");
    const cookie = `${SESSION_COOKIE}=${token}`;
    writeNotificationsBlock({ smtp: undefined });
    const res = await digestPost(json({ period: "daily" }, "POST", { cookie }));
    expect(res.status).toBe(503);
    const bad = await digestPost(json({ period: "monthly" }, "POST", { cookie }));
    expect(bad.status).toBe(400);
  });
});
