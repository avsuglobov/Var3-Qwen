/**
 * Telegram (этап 22): клиент Bot API поверх подставного fetch (без сети), лимиты исходящих
 * (60/час на бота, 1 сообщение / 3 с на чат), загрузчик telegramPollTick (первый тик —
 * только курсор, дедуп, цепочка сопоставления chat_id → username → phone, автолиды,
 * сообщения ботов пропускаются), AI-функции (scripted-fallback, провайдер-заглушка,
 * фиче-флаги), маршруты /api/telegram/* (маски токенов, максимум 3 бота, роли).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tgGetMe, tgGetUpdates, tgSendMessage } from "@/lib/server/telegram/api";
import { tgFetchIncoming, tgSendOutbound } from "@/lib/server/telegram/channel";
import { tgOutboundCheck, tgOutboundRecord, tgOutboundReset, tgOutboundUsage } from "@/lib/server/telegram/outbound";
import { telegramPollTick } from "@/lib/server/telegram/ingest";
import { tgAi, tgAiFlagOrThrow, scriptedCategoryTg } from "@/lib/server/telegram/ai";
import { writeCredentials, readTelegramBlock } from "@/lib/server/secrets";
import type { TelegramBlock } from "@/lib/integrations/types";
import { getServerStore } from "@/lib/server/store";
import { GET as botsGet, POST as botsPost } from "@/app/api/telegram/bots/route";
import { PUT as settingsPut } from "@/app/api/telegram/settings/route";
import { POST as tgAiRoute } from "@/app/api/telegram/[id]/ai/route";
import { POST as tgReplyRoute } from "@/app/api/telegram/[id]/reply/route";
import { POST as tgPollRoute } from "@/app/api/telegram/poll/route";

/* --------------------------------------------------------- клиент Bot API */

/** fetchImpl по сценарию: маршрут → ответ (JSON или бросок сети). */
function fetchOf(script: Record<string, unknown | (() => unknown)>) {
  return vi.fn(async (url: string | URL | Request): Promise<Response> => {
    const path = String(url).replace(/^.*\/bot[^/]+\//, "");
    const entry = script[path];
    if (typeof entry === "function") return entry() as Response;
    if (entry === undefined) return new Response(JSON.stringify({ ok: false, error_code: 404, description: `Not Found: ${path}` }), { status: 200, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify({ ok: true, result: entry }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
}

const TOKEN = "123456:TEST-TOKEN";

describe("клиент Bot API (этап 22)", () => {
  it("telegramCall: POST JSON, ответ { ok, result }", async () => {
    const fetchImpl = fetchOf({ getMe: { id: 42, username: "sales_bot", first_name: "Бот продаж" } });
    const me = await tgGetMe(TOKEN, { fetchImpl });
    expect(me.username).toBe("sales_bot");
    const call = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(String(call[0])).toContain(`bot${TOKEN}/getMe`);
  });

  it("ошибка API: ok=false — честная ошибка с описанием Telegram, токен не утекает", async () => {
    const fetchImpl = fetchOf({});
    await expect(tgGetMe("SECRET-TOKEN", { fetchImpl })).rejects.toThrow("404");
    try {
      await tgGetMe("SECRET-TOKEN", { fetchImpl });
    } catch (e) {
      expect((e as Error).message).not.toContain("SECRET-TOKEN");
    }
  });

  it("сеть недоступна (fetch бросает) — честная ошибка unavailable", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("connect ECONNREFUSED");
    }) as unknown as typeof fetch;
    await expect(tgGetMe(TOKEN, { fetchImpl })).rejects.toThrow("недоступен");
  });

  it("getUpdates: offset передаётся, результат — массив апдейтов", async () => {
    const fetchImpl = fetchOf({ getUpdates: [{ update_id: 7, message: { message_id: 1, date: 1, chat: { id: 5, type: "private" }, text: "привет" } }] });
    const updates = await tgGetUpdates(TOKEN, 8, 0, { fetchImpl });
    expect(updates).toHaveLength(1);
    expect(updates[0].update_id).toBe(7);
    const body = JSON.parse((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body) as Record<string, unknown>;
    expect(body["offset"]).toBe(8);
    expect(body["allowed_updates"]).toContain("message");
  });

  it("sendMessage: пустой текст — validation до сети", async () => {
    const fetchImpl = fetchOf({});
    await expect(tgSendMessage(TOKEN, "555", "  ", { fetchImpl })).rejects.toThrow("пуст");
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
  });
});

/* --------------------------------------------------------- лимиты исходящих */

describe("лимиты исходящих (этап 22, решения пользователя)", () => {
  beforeEach(() => tgOutboundReset());
  afterEach(() => tgOutboundReset());

  it("часовой лимит 60 на бота по всем чатам; 61-е сообщение — честная ошибка с ожиданием", () => {
    for (let i = 0; i < 60; i += 1) {
      tgOutboundCheck("bot1", `chat-${i % 10}`, 1_000_000 + i * 1_000);
      tgOutboundRecord("bot1", `chat-${i % 10}`, 1_000_000 + i * 1_000);
    }
    expect(tgOutboundUsage("bot1", 1_100_000).lastHour).toBe(60);
    try {
      tgOutboundCheck("bot1", "chat-1", 1_100_000);
      expect.unreachable("должен быть брошен лимит");
    } catch (e) {
      expect((e as Error).message).toContain("60 сообщений в час");
    }
    // Чат-2 через час после первой отправки — окно освобождается (скользящее).
    expect(() => tgOutboundCheck("bot1", "chat-2", 1_000_000 + 3_600_000 + 1)).not.toThrow();
  });

  it("защита от флуда: не чаще 1 сообщения в 3 секунды в один чат; другие чаты не трогаются", () => {
    tgOutboundRecord("bot1", "chat-a", 1_000_000);
    try {
      tgOutboundCheck("bot1", "chat-a", 1_000_000 + 1_000);
      expect.unreachable("должна быть защита от флуда");
    } catch (e) {
      expect((e as Error).message).toContain("3 секунды");
    }
    expect(() => tgOutboundCheck("bot1", "chat-b", 1_000_000 + 1_000)).not.toThrow();
    expect(() => tgOutboundCheck("bot1", "chat-a", 1_000_000 + 3_001)).not.toThrow();
  });

  it("лимиты — на бота: другой бот со своим окном", () => {
    for (let i = 0; i < 60; i += 1) {
      tgOutboundRecord("bot1", "chat-a", 2_000_000 + i);
    }
    expect(() => tgOutboundCheck("bot2", "chat-a", 2_000_100)).not.toThrow();
  });
});

/* --------------------------------------------------------- загрузчик telegramPollTick */

function tgBlock(overrides: Partial<TelegramBlock> = {}): TelegramBlock {
  return {
    bots: [{ id: "bot1", name: "Бот продаж", token: TOKEN }],
    pollIntervalSec: 10,
    transport: "long-polling",
    ...overrides
  };
}

function updateOf(updateId: number, opts: { chatId?: number; text?: string; username?: string; firstName?: string; isBot?: boolean; messageId?: number; phone?: string; edited?: boolean } = {}) {
  const messageId = opts.messageId ?? updateId;
  const msg = {
    message_id: messageId,
    date: 1_766_000_000 + updateId,
    chat: { id: opts.chatId ?? 555, type: "private" },
    from: { id: opts.chatId ?? 555, is_bot: opts.isBot === true, first_name: opts.firstName ?? "Иван", username: opts.username },
    ...(opts.text !== undefined ? { text: opts.text } : {}),
    ...(opts.phone ? { contact: { phone_number: opts.phone, first_name: "Иван" } } : {})
  };
  return { update_id: updateId, ...(opts.edited ? { edited_message: msg } : { message: msg }) };
}

let dir = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-tg-"));
let seq = 0;

async function freshState(tg?: TelegramBlock): Promise<void> {
  seq += 1;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), `aiws-tg-${seq}-`));
  process.env.AIWS_DATA_DIR = dir;
  writeCredentials({ version: 1, credentials: {}, ...(tg ? { telegram: tg } : {}) });
  tgOutboundReset();
  if (tg) await getServerStore().api.data.reset();
}

describe("telegramPollTick (этап 22)", () => {
  beforeEach(async () => {
    await freshState(tgBlock());
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("первый тик ставит offset-курсор без заливки истории; edited_message пропускается", async () => {
    const fetchImpl = fetchOf({ getUpdates: [updateOf(10), updateOf(11, { edited: true })] });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const result = await telegramPollTick({ fetchImpl });
    expect(result.fetched).toBe(0);
    expect(result.leadsCreated).toBe(0);
    expect(readTelegramBlock()?.cursors?.["bot1"]?.offset).toBe(12); // update_id последнего апдейта + 1
    expect(warn).not.toHaveBeenCalled();
  });

  it("новые сообщения записываются со статусом «Новое», лид создаётся автоматически с chat_id и username", async () => {
    await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [updateOf(10)] }) });
    const fetchImpl = fetchOf({ getUpdates: [updateOf(11, { text: "Здравствуйте, нужны цены и сроки" }), updateOf(12, { chatId: 777, username: "anna", firstName: "Анна", text: "Ошибка в сервисе, нужна помощь" })] });
    const result = await telegramPollTick({ fetchImpl });
    expect(result.fetched).toBe(2);
    expect(result.leadsCreated).toBe(2);

    const messages = await getServerStore().api.tgMessages.list();
    expect(messages).toHaveLength(2);
    expect(messages.every((m) => m.status === "Нове".slice(0, 0) + "Новое")).toBe(true);
    expect(messages.every((m) => m.botId === "bot1" && m.chatType === "private")).toBe(true);
    expect(messages.find((m) => m.messageId === "555:11")?.text).toBe("Здравствуйте, нужны цены и сроки");
    const leads = await getServerStore().api.leads.list();
    const anna = leads.find((l) => l.telegramUsername === "anna");
    expect(anna?.channel).toBe("telegram");
    expect(anna?.telegramChatId).toBe("777");
    expect(messages.find((m) => m.messageId === "777:12")?.leadId).toBe(anna?.id);
  });

  it("цепочка сопоставления: chat_id сильнее username, username сильнее phone", async () => {
    const store = getServerStore().api;
    // Лид с одним username и другим chat_id; сообщение придёт с chat_id совпадающим.
    await store.leads.create({ id: "LD-u1", name: "По username", channel: "telegram", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, lastActivity: null, note: null, telegramUsername: "ivan", telegramChatId: "111", events: [] });
    // Лид с phone.
    await store.leads.create({ id: "LD-p1", name: "По телефону", channel: "telegram", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, lastActivity: null, note: null, phone: "+79991234567", events: [] });
    await freshState(tgBlock()); // сброс данных, лиды пересоздаются ниже после сброса
    const s2 = getServerStore().api;
    await s2.leads.create({ id: "LD-u1", name: "По username", channel: "telegram", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, lastActivity: null, note: null, telegramUsername: "ivan", telegramChatId: "111", events: [] });
    await s2.leads.create({ id: "LD-p1", name: "По телефону", channel: "telegram", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, lastActivity: null, note: null, phone: "+79991234567", events: [] });

    // Первый тик — курсор.
    await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [] }) });
    // chat_id 111 → LD-u1 (даже при известном username ivan другого лида не будет — chat_id приоритетнее).
    const r1 = await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [updateOf(20, { chatId: 111, username: "ivan", text: "привет" })] }) });
    expect(r1.fetched).toBe(1);
    expect(r1.leadsCreated).toBe(0);
    const msgs = await s2.tgMessages.list();
    expect(msgs[0]?.leadId).toBe("LD-u1");
    // phone из contact-сообщения → LD-p1.
    const r2 = await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [updateOf(21, { chatId: 999, phone: "+7 (999) 123-45-67", text: "вот мой номер" })] }) });
    expect(r2.fetched).toBe(1);
    expect(r2.leadsCreated).toBe(0);
    const msgs2 = await s2.tgMessages.list();
    expect(msgs2.find((m) => m.messageId === "999:21")?.leadId).toBe("LD-p1");
  });

  it("username-сопоставление без учёта регистра; полное отсутствие совпадений — автолид", async () => {
    const store = getServerStore().api;
    await store.leads.create({ id: "LD-u2", name: "Anna", channel: "telegram", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, lastActivity: null, note: null, telegramUsername: "ANNA", events: [] });
    await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [] }) });
    const r = await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [updateOf(30, { chatId: 888, username: "Anna", text: "есть вопрос" })] }) });
    expect(r.fetched).toBe(1);
    expect(r.leadsCreated).toBe(0);
    expect((await store.tgMessages.list())[0]?.leadId).toBe("LD-u2");

    const r2 = await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [updateOf(31, { chatId: 31337, username: undefined, firstName: "Пётр", text: "другой человек" })] }) });
    expect(r2.leadsCreated).toBe(1);
    const lead = (await store.leads.list()).find((l) => l.telegramChatId === "31337");
    expect(lead?.name).toContain("Пётр");
    expect(lead?.channel).toBe("telegram");
  });

  it("повторный тик: offset-курсор и дедуп по chatId:messageId не дают записать то же самое", async () => {
    await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [updateOf(10)] }) });
    await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [updateOf(11)] }) });
    // Сервер снова отдаёт update 11 (симуляция сброса курсора) — дедуп не пускает.
    const result = await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [updateOf(11)] }) });
    expect(result.fetched).toBe(0);
    expect(await getServerStore().api.tgMessages.list()).toHaveLength(1);
  });

  it("сообщения ботов (from.is_bot) не записываются и лидами не становятся", async () => {
    await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [updateOf(10)] }) });
    const result = await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [updateOf(12, { isBot: true, text: "сам бот не лид" })] }) });
    expect(result.fetched).toBe(0);
    expect(result.leadsCreated).toBe(0);
    expect((await getServerStore().api.tgMessages.list())).toHaveLength(0);
  });

  it("сбой бота не роняет тик: ошибка в результате и lastError блока; успех гасит", async () => {
    const fetchImpl = fetchOf({});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const result = await telegramPollTick({ fetchImpl });
    expect(result.errors["Бот продаж"]).toContain("getUpdates");
    expect(readTelegramBlock()?.lastError?.["bot1"]?.message).toContain("404");
    expect(warn).toHaveBeenCalled();
    // Успешный тик гасит прошлую ошибку.
    await telegramPollTick({ fetchImpl: fetchOf({ getUpdates: [] }) });
    expect(readTelegramBlock()?.lastError?.["bot1"]).toBeUndefined();
  });

  it("Волна 4, Шаг 14: бот с активным вебхуком (webhookUrl) опросником пропускается — getUpdates не вызывается", async () => {
    const fetchImpl = fetchOf({ getUpdates: [] });
    await freshState(tgBlock({ bots: [{ id: "bot1", name: "Бот продаж", token: TOKEN, webhookUrl: "https://app.example.com/api/hook/telegram/default/bot1", webhookSecret: "tgwh-secret", webhookSetAt: 1 }] }));
    const result = await telegramPollTick({ fetchImpl });
    expect(result.fetched).toBe(0);
    expect(Object.keys(result.errors)).toHaveLength(0);
    // getUpdates не вызван ни разу (опрос отключён при активном вебхуке: 409 Conflict).
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
    // Курсор webhook-бота не пишется, lastOkAt не трогается — состояние видно по карточке бота.
    expect(readTelegramBlock()?.cursors?.["bot1"]).toBeUndefined();
  });
});

/* --------------------------------------------------------- AI-функции с флагами */

const TG_MSG = {
  id: "tg-1",
  botId: "bot1",
  chatId: "555",
  chatType: "private",
  messageId: "555:1",
  from: "Иван (@ivan)",
  username: "ivan",
  date: Date.parse("2026-11-25T10:00:00Z"),
  text: "Здравствуйте, нужны цены и сроки. Ошибка в личном кабинете тоже есть.",
  status: "Новое" as const,
  leadId: null,
  category: null,
  categorySource: null,
  attachments: []
};

describe("tgAi (этап 22)", () => {
  beforeEach(async () => {
    await freshState();
  });

  it("без блока ai — честный scripted-fallback с пометкой «не LLM»", async () => {
    const cls = await tgAi("classify", TG_MSG, null);
    expect(cls.source).toBe("scripted");
    expect(cls.text).toBe("продажи");
    expect(cls.note).toContain("не LLM");
    expect(scriptedCategoryTg({ text: "Ошибка, не работает" })).toBe("поддержка");
    const draft = await tgAi("draft", TG_MSG, "деловой");
    expect(draft.text).toContain("не LLM");
  });

  it("фиче-флаги: выключенная функция — честная ошибка, включённая работает", async () => {
    tgAiFlagOrThrow("summary"); // дефолт — всё включено
    await freshState(tgBlock({ aiFlags: { summary: false, classify: true, draft: false } }));
    try {
      tgAiFlagOrThrow("summary");
      expect.unreachable("должен быть брошен флаг");
    } catch (e) {
      expect((e as Error).message).toContain("отключена фиче-флагом");
    }
    const cls = await tgAi("classify", TG_MSG, null);
    expect(cls.text).toBe("продажи");
  });

  it("с провайдером-заглушкой: классификация по слову ответа, draft как есть", async () => {
    writeCredentials({ version: 1, credentials: {}, ai: { provider: "zai" } });
    const provider = () => ({
      name: "stub",
      model: "stub-1",
      complete: async (messages: Array<{ role: string; content: string }>) => {
        const system = messages.find((m) => m.role === "system")?.content ?? "";
        return system.includes("Классифицируй") ? "  Поддержка " : "Черновик ответа в чат.";
      }
    });
    const cls = await tgAi("classify", TG_MSG, null, { providerFactory: provider as never });
    expect(cls.source).toBe("llm");
    expect(cls.text).toBe("поддержка");
    const draft = await tgAi("draft", TG_MSG, "деловой", { providerFactory: provider as never });
    expect(draft.text).toBe("Черновик ответа в чат.");
    expect(draft.note).toBe("модель: stub-1");
  });
});

/* --------------------------------------------------------- исходящие через лимиты */

describe("tgSendOutbound (этап 22)", () => {
  beforeEach(async () => {
    await freshState(tgBlock());
    tgOutboundReset();
  });

  it("sendMessage с фиксацией лимитов; второе сообщение в тот же чат сразу — отказ", async () => {
    const fetchImpl = fetchOf({ sendMessage: { message_id: 100 } });
    const sent = await tgSendOutbound({ id: "bot1", name: "Бот", token: TOKEN }, "555", "Ответ", fetchImpl);
    expect(sent.messageId).toBe(100);
    await expect(tgSendOutbound({ id: "bot1", name: "Бот", token: TOKEN }, "555", "Ещё", fetchImpl)).rejects.toThrow("3 секунды");
    // В другой чат можно.
    await expect(tgSendOutbound({ id: "bot1", name: "Бот", token: TOKEN }, "777", "Другому", fetchImpl)).resolves.toBeTruthy();
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(2);
  });

  it("ошибка лимита: sendMessage не вызывается (запись не делается до проверки)", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("не должен вызываться");
    }) as unknown as typeof fetch;
    const now = Date.now();
    for (let i = 0; i < 60; i += 1) tgOutboundRecord("bot1", "555", now - i * 1_000); // 60 сообщений за последнюю минуту
    await expect(tgSendOutbound({ id: "bot1", name: "Бот", token: TOKEN }, "555", "Ответ", fetchImpl)).rejects.toThrow("60 сообщений в час");
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
  });
});

/* --------------------------------------------------------- маршруты /api/telegram/* */

function jsonRequest(body: unknown, method = "POST"): Request {
  return new Request("http://localhost/api/telegram/x", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

describe("маршруты /api/telegram/* (этап 22)", () => {
  beforeEach(async () => {
    await freshState();
    tgOutboundReset();
  });

  it("POST /api/telegram/bots: бот создаётся, токен в ответе — только маска; GET не утекает токен", async () => {
    const res = await botsPost(jsonRequest({ name: "Бот продаж", token: "1234567890:AAAAAAAAAAAAAAAAAAA" }));
    expect(res.status).toBe(201);
    const body = (await res.json()) as { bot: { tokenMask: string; token?: string } };
    expect(body.bot.token).toBeUndefined();
    expect(body.bot.tokenMask).toContain("••••");
    const res2 = await botsGet(new Request("http://localhost/api/telegram/bots"));
    expect(await res2.text()).not.toContain("AAAAAAAAAAAAAAAAAAA");
  });

  it("POST без обязательных полей — 400 validation; 4-й бот — 400 (максимум 3)", async () => {
    const bad = await botsPost(jsonRequest({ token: "x" }));
    expect(bad.status).toBe(400);
    for (let i = 1; i <= 3; i += 1) {
      const res = await botsPost(jsonRequest({ name: `Бот ${i}`, token: `1234567890:TOKEN-${i}-AAAAAA` }));
      expect(res.status).toBe(201);
    }
    const fourth = await botsPost(jsonRequest({ name: "Бот 4", token: "1234567890:TOKEN-4-AAAAAA" }));
    expect(fourth.status).toBe(400);
    const body = (await fourth.json()) as { message: string };
    expect(body.message).toContain("Максимум 3 бота");
  });

  it("PUT /api/telegram/settings: интервал 5–600, флаги AI, webhook — честный отказ", async () => {
    const badInterval = await settingsPut(jsonRequest({ pollIntervalSec: 2 }));
    expect(badInterval.status).toBe(400);
    const ok = await settingsPut(jsonRequest({ pollIntervalSec: 15, aiFlags: { summary: false, classify: true, draft: true } }));
    expect(ok.status).toBe(200);
    expect(readTelegramBlock()?.pollIntervalSec).toBe(15);
    expect(readTelegramBlock()?.aiFlags?.summary).toBe(false);
    const webhook = await settingsPut(jsonRequest({ transport: "webhook" }));
    expect(webhook.status).toBe(400);
    const body = (await webhook.json()) as { message: string };
    expect(body.message).toContain("Транспорт задаётся на боте");
  });

  it("POST /api/telegram/[id]/ai для несуществующего сообщения — 404; выключенный флаг — честная ошибка", async () => {
    const res = await tgAiRoute(jsonRequest({ action: "summary" }), { params: Promise.resolve({ id: "tg-none" }) });
    expect(res.status).toBe(404);
    await freshState(tgBlock({ aiFlags: { summary: false, classify: true, draft: true } }));
    const store = getServerStore().api;
    const msg = await store.tgMessages.create({ ...TG_MSG, id: "tg-f1" });
    const res2 = await tgAiRoute(jsonRequest({ action: "summary" }), { params: Promise.resolve({ id: msg.id }) });
    expect(res2.status).toBe(503);
    const body = (await res2.json()) as { message: string };
    expect(body.message).toContain("отключена фиче-флагом");
  });

  it("POST /api/telegram/[id]/reply: без бота — 503; с ботом и лимитами — отправка и статус «В работе»", async () => {
    const store = getServerStore().api;
    const msg = await store.tgMessages.create({ ...TG_MSG, id: "tg-r1" });
    const noBot = await tgReplyRoute(jsonRequest({ text: "Привет" }), { params: Promise.resolve({ id: msg.id }) });
    expect(noBot.status).toBe(503);

    await freshState(tgBlock());
    const s2 = getServerStore().api;
    const msg2 = await s2.tgMessages.create({ ...TG_MSG, id: "tg-r2" });
    // Маршрут зовёт глобальный fetch — в unit-тесте подменяем глобу (sendMessage успешен).
    vi.stubGlobal("fetch", fetchOf({ sendMessage: { message_id: 200 } }));
    const ok = await tgReplyRoute(jsonRequest({ text: "Ответ в чат" }), { params: Promise.resolve({ id: msg2.id }) });
    vi.unstubAllGlobals();
    expect(ok.status).toBe(200);
    const saved = (await s2.tgMessages.get("tg-r2"))?.status;
    expect(saved).toBe("В работе");
    // Пустой текст — 400.
    const empty = await tgReplyRoute(jsonRequest({ text: "" }), { params: Promise.resolve({ id: msg2.id }) });
    expect(empty.status).toBe(400);
  });

  it("POST /api/telegram/poll: тот же тик, ошибки бота честно в результате", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await freshState(tgBlock());
    const res = await tgPollRoute(new Request("http://localhost/api/telegram/poll", { method: "POST" }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { bots: number; errors: Record<string, string> };
    expect(body.bots).toBe(1);
    expect(Object.values(body.errors)[0]).toContain("getUpdates");
    expect(warn).toHaveBeenCalled();
  });
});

/* --------------------------------------------------------- блок telegram в secrets.json */

describe("блок telegram в secrets.json (этап 22)", () => {
  it("отсутствие блока — null (канал не настроен); битый файл — пустой набор", async () => {
    await freshState();
    expect(readTelegramBlock()).toBeNull();
    fs.writeFileSync(path.join(dir, "secrets.json"), "{broken", { mode: 0o600 });
    expect(readTelegramBlock()).toBeNull();
  });

  it("tgFetchIncoming: медиа-сообщение — крупнейшее фото в вложениях; телефон в meta", async () => {
    const bot = tgBlock().bots[0];
    const update = {
      update_id: 50,
      message: {
        message_id: 51,
        date: 1_766_000_000,
        chat: { id: 555, type: "private" },
        from: { id: 555, first_name: "Иван" },
        photo: [
          { file_id: "small", file_size: 1000 },
          { file_id: "big", file_size: 5000 }
        ],
        contact: { phone_number: "+79990001122" }
      }
    };
    const bytes = Buffer.from("PNGDATA");
    const fetchImpl = vi.fn(async (url: string | URL | Request): Promise<Response> => {
      const p = String(url);
      if (p.includes("/getUpdates")) return new Response(JSON.stringify({ ok: true, result: [update] }), { status: 200 });
      if (p.includes("/getFile")) {
        const fileId = p.includes("big") || !p.includes("small") ? "big" : "small";
        return new Response(JSON.stringify({ ok: true, result: { file_id: fileId, file_path: `photos/${fileId}.jpg`, file_size: fileId === "big" ? 5000 : 1000 } }), { status: 200 });
      }
      if (p.includes("/file/bot")) return new Response(bytes as unknown as BodyInit, { status: 200 });
      return new Response(JSON.stringify({ ok: false, error_code: 404, description: "nf" }), { status: 200 });
    }) as unknown as typeof fetch;
    const incoming = await tgFetchIncoming(bot, null, fetchImpl);
    expect(incoming.messages).toHaveLength(1);
    expect(incoming.cursor).toBe(51);
    expect(incoming.messages[0]?.attachments).toHaveLength(1);
    expect(incoming.messages[0]?.attachments[0]?.bytes.toString()).toBe("PNGDATA");
    expect(incoming.messages[0]?.meta["phone"]).toBe("+79990001122");
  });
});
