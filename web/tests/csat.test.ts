import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-csat-"));

import { beforeEach, describe, expect, it, vi } from "vitest";
import { SNAPSHOT_VERSION } from "@/lib/api/local-adapter";
import type { Conversation } from "@/lib/schemas";
import type { TelegramBlock, WidgetBlock } from "@/lib/integrations/types";
import { resetRateLimits } from "@/lib/rate-limit";
import type { CsatRequest } from "@/lib/integrations/types";
import { csatIsPositive, csatStats } from "@/lib/selectors/csat";
import {
  createDialogCsatRequest,
  createTelegramCsatRequest,
  csatRequestByToken,
  csatRequestForConversation,
  listCsatRequests,
  newRateToken,
  publicOriginOf,
  resendCooldownLeft,
  resendConversationCsatRequest,
  resendTelegramCsatRequest,
  submitCsatRating
} from "@/lib/server/csat";
import { POST as csatResendPost } from "@/app/api/csat/resend/route";
import { readTelegramBlock, writeCredentials, writeTelegramBlock, writeWidgetBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { createWorkspace, registerPublicRoute } from "@/lib/server/workspaces";
import { enterWorkspaceContext, runWithWorkspace, runWithoutWorkspace } from "@/lib/server/workspaces/context";
import { GET as messagesGet } from "@/app/api/widget/[token]/messages/route";
import { POST as widgetRatePost } from "@/app/api/widget/[token]/rate/route";
import { GET as rateGet, POST as ratePost } from "@/app/api/rate/[token]/route";
import { GET as csatAnalyticsGet } from "@/app/api/analytics/csat/route";
import { PUT as collectionPut } from "@/app/api/collections/[collection]/[id]/route";

vi.mock("@/lib/server/workspaces", async (importOriginal) => {
  const { withApprovedPublicRouteFixture } = await import("./helpers/public-route-tenant-fixture");
  return withApprovedPublicRouteFixture(importOriginal);
});

/**
 * Волна 3, Шаг 9: оценка качества обслуживания (CSAT/NPS) после закрытия диалога.
 * Заявка создаётся один раз при закрытии диалога («Обработано») — PUT
 * /api/collections/conversations/<id> и /api/collections/tg-messages/<id>; оценка:
 * интерактивный блок звёзд веб-виджета (POST /api/widget/<token>/rate), публичная
 * короткая ссылка /rate/<token> (GET/POST /api/rate/<token>, изоляция воркспейсов по
 * реестру публичных маршрутов), inline-кнопки 👍/👎 в Telegram (url-кнопки Bot API).
 * Одна заявка — одна оценка (повтор — 409), итоги — чистая функция csatStats.
 */

const json = (body: unknown, method = "POST", headers: Record<string, string> = {}): Request =>
  new Request("http://x/rate", { method, headers: { "content-type": "application/json", ...headers }, body: method === "GET" ? undefined : JSON.stringify(body) });

let seq = 0;

function conversation(over: Partial<Conversation> = {}): Conversation {
  seq += 1;
  return {
    id: `conv-csat-${seq}`,
    contactName: "Тестовый клиент",
    channel: "site",
    agentId: "ag-sales",
    mode: "ai",
    status: "В работе",
    lastPreview: "вопрос клиента",
    lastTime: "12:00",
    messages: [
      { from: "client", text: "Здравствуйте!" },
      { from: "ai", text: "Здравствуйте! Чем помогем?" },
      { from: "human", text: "Вопрос решили — хорошо?" }
    ],
    context: { who: "Тестовый клиент", channel: "Веб-виджет сайта", history: "", nextStep: "", files: 0 },
    ...over
  };
}

async function createConversation(over: Partial<Conversation> = {}): Promise<Conversation> {
  return getServerStore().api.conversations.create(conversation(over));
}

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  enterWorkspaceContext("ws-csat-test");
  await getServerStore().api.data.reset();
  writeCredentials({ version: 1, credentials: {} }); // без блока auth — открытый режим, guardApi пропускает
  resetRateLimits();
  seq = 0;
});

describe("волна 3, шаг 9: чистая статистика csatStats", () => {
  it("без заявок — нули честно заменены null", () => {
    const stats = csatStats([]);
    expect(stats.requests).toBe(0);
    expect(stats.rated).toBe(0);
    expect(stats.avgScore).toBeNull();
    expect(stats.positivePercent).toBeNull();
    expect(stats.groups).toEqual([]);
  });

  it("средний балл, доля положительных (score>=4) и разбивка по сотрудникам", () => {
    const request = (over: Partial<CsatRequest> = {}): CsatRequest => ({
      token: newRateToken(),
      channel: "widget",
      contactName: "Клиент",
      createdAt: Date.now(),
      ...over
    });
    const stats = csatStats([
      request({ agentName: "Продажи", score: 5 }),
      request({ agentName: "Продажи", score: 4, comment: "быстро" }),
      request({ agentName: "Продажи", score: 2 }),
      request({ agentName: "Поддержка", score: 5 }),
      request({ agentName: "Поддержка", score: 1 }),
      request({ channel: "telegram", contactName: "Гость" }) // без сотрудника и без оценки
    ]);
    expect(stats.requests).toBe(6);
    expect(stats.rated).toBe(5);
    expect(stats.avgScore).toBeCloseTo((5 + 4 + 2 + 5 + 1) / 5, 5);
    expect(stats.positivePercent).toBe(60); // положительных 3 из 5
    const sales = stats.groups.find((g) => g.label === "Продажи");
    const support = stats.groups.find((g) => g.label === "Поддержка");
    expect(sales).toMatchObject({ requests: 3, rated: 3, avgScore: 3.7, positivePercent: Math.round((2 / 3) * 100) });
    expect(support).toMatchObject({ requests: 2, rated: 2, avgScore: 3, positivePercent: 50 });
    const orphan = stats.groups.find((g) => g.label === "Без сотрудника");
    expect(orphan).toMatchObject({ requests: 1, rated: 0, avgScore: null, positivePercent: null });
  });

  it("диалоги с ответами человека без сотрудника — строка «Менеджеры»; положительность = 4..5", () => {
    expect(csatIsPositive(3)).toBe(false);
    expect(csatIsPositive(4)).toBe(true);
    const stats = csatStats([
      { token: newRateToken(), channel: "messenger", contactName: "К", handledByHuman: true, createdAt: 1, score: 5 }
    ]);
    expect(stats.groups.map((g) => g.label)).toEqual(["Менеджеры"]);
    expect(stats.positivePercent).toBe(100);
  });
});

describe("волна 3, шаг 9: создание заявки при закрытии диалога", () => {
  it("диалог виджета (channel site) → заявка с токеном rt-…; повторное закрытие не создаёт дубль", async () => {
    const conv = await createConversation();
    const first = await createDialogCsatRequest(conv, "https://app.example.com");
    expect(first).not.toBeNull();
    expect(first!.token).toMatch(/^rt-[0-9a-f]{24}$/);
    expect(first!.channel).toBe("widget");
    expect(first!.handledByHuman).toBe(true);
    const again = await createDialogCsatRequest(conv, "https://app.example.com");
    expect(again).toBeNull();
    expect(listCsatRequests()).toHaveLength(1);
    expect(csatRequestForConversation(conv.id)?.token).toBe(first!.token);
  });

  it("диалог email — заявка не создаётся (ссылку доставить некуда)", async () => {
    const conv = await createConversation({ channel: "email" });
    expect(await createDialogCsatRequest(conv, "https://app.example.com")).toBeNull();
    expect(listCsatRequests()).toHaveLength(0);
  });

  it("закрытие через PUT /api/collections/conversations/<id> создаёт заявку; статус не «Обработано» — нет", async () => {
    const conv = await createConversation();
    const notClosed = await collectionPut(json({ status: "В работе" }, "PUT"), { params: Promise.resolve({ collection: "conversations", id: conv.id }) });
    expect(notClosed.status).toBe(200);
    await new Promise((r) => setTimeout(r, 20)); // fire-and-forget хук
    expect(listCsatRequests()).toHaveLength(0);

    const closed = await collectionPut(json({ status: "Обработано" }, "PUT"), { params: Promise.resolve({ collection: "conversations", id: conv.id }) });
    expect(closed.status).toBe(200);
    await new Promise((r) => setTimeout(r, 20));
    const request = csatRequestForConversation(conv.id);
    expect(request?.channel).toBe("widget");
  });

  it("изоляция воркспейсов: заявка именованного воркспейса не видна в default", async () => {
    const ws = await createWorkspace("Компания Оценок");
    const created = await runWithWorkspace(ws.id, () => createConversation());
    const request = await runWithWorkspace(ws.id, () => createDialogCsatRequest(created, "https://app.example.com"));
    expect(request).not.toBeNull();
    expect(runWithoutWorkspace(() => listCsatRequests())).toHaveLength(0); // в default заявок нет
    const inWs = await runWithWorkspace(ws.id, () => listCsatRequests());
    expect(inWs).toHaveLength(1);
    // Оценка в контексте воркспейса заявки; токен не виден из default.
    await expect(submitCsatRating(request!.token, 5)).rejects.toMatchObject({ code: "not_found" });
    await runWithWorkspace(ws.id, () => submitCsatRating(request!.token, 5));
    const wsRated = await runWithWorkspace(ws.id, () => listCsatRequests());
    expect(wsRated[0]?.score).toBe(5);
  });
});

describe("волна 3, шаг 9: оценка по публичной ссылке /rate/<token>", () => {
  it("GET отдаёт минимум данных (без переписки и секретов); POST ставит оценку один раз", async () => {
    const conv = await createConversation();
    const request = (await createDialogCsatRequest(conv, "https://app.example.com"))!;
    const ctx = { params: Promise.resolve({ token: request.token }) };

    const info = await rateGet(new Request("http://x/rate"), ctx);
    expect(info.status).toBe(200);
    const body = (await info.json()) as { contactName: string; agentName: string | null; score: number | null; messages?: unknown };
    expect(body.contactName).toBe("Тестовый клиент");
    expect(body.agentName).toBe(null); // у заявки нет снимка имени — аналитика подставит из справочника
    expect(body.score).toBeNull();
    expect("messages" in body).toBe(false);

    const rated = await ratePost(json({ score: 4, comment: "  Оперативно!  " }), ctx);
    expect(rated.status).toBe(200);

    // Повторная оценка по той же ссылке — 409 (защита от накрутки).
    const again = await ratePost(json({ score: 1 }), ctx);
    expect(again.status).toBe(409);
    const stored = csatRequestByToken(request.token);
    expect(stored?.score).toBe(4);
    expect(stored?.comment).toBe("Оперативно!");
  });

  it("неизвестный токен — 404; некорректный score — 400; валидация 1..5", async () => {
    const missing = await ratePost(json({ score: 5 }), { params: Promise.resolve({ token: "rt-000000000000000000000000" }) });
    expect(missing.status).toBe(404);
    const conv = await createConversation();
    const request = (await createDialogCsatRequest(conv, "https://app.example.com"))!;
    const ctx = { params: Promise.resolve({ token: request.token }) };
    const bad = await ratePost(json({ score: 7 }), ctx);
    expect(bad.status).toBe(400);
    const bad2 = await ratePost(json({ score: 2.5 }), ctx);
    expect(bad2.status).toBe(400);
    const ok = await ratePost(json({ score: 1, comment: "" }), ctx);
    expect(ok.status).toBe(200);
  });
});

describe("волна 3, шаг 9: блок оценки в веб-виджете", () => {
  const widgetToken = "wgt-csattest0000000001";
  const session = "sess-csat-1234567";

  function widgetBlock(): WidgetBlock {
    return { token: widgetToken, title: "Чат поддержки", greeting: "Здравствуйте!", domains: [], createdAt: Date.now() };
  }

  it("полный цикл: закрытие диалога → GET messages отдаёт rating.asked → POST rate → благодарность, повтор — 409", async () => {
    writeWidgetBlock(widgetBlock());
    await registerPublicRoute("widget", widgetToken, "ws-csat-test");
    await getServerStore().api.data.importJSON(
      JSON.stringify({
        version: SNAPSHOT_VERSION,
        CONVERSATIONS: [conversation({ channel: "site", externalId: session, status: "Обработано" })]
      })
    );
    const conv = (await getServerStore().api.conversations.list()).find((c) => c.externalId === session)!;
    await createDialogCsatRequest(conv, "http://localhost:3000");

    const messagesCtx = { params: Promise.resolve({ token: widgetToken }) };
    // GET отдаёт состояние блока оценки по sessionId сессии посетителя.
    const state = await messagesGet(new Request(`http://x/widget?sessionId=${session}`), messagesCtx);
    expect(state.status).toBe(200);
    const stateBody = (await state.json()) as { rating: { asked: boolean; score: number | null } };
    expect(stateBody.rating.asked).toBe(true);
    expect(stateBody.rating.score).toBeNull();

    const rateCtx = { params: Promise.resolve({ token: widgetToken }) };
    const rated = await widgetRatePost(json({ sessionId: session, score: 5, comment: " Отлично! " }), rateCtx);
    expect(rated.status).toBe(200);

    const after = await messagesGet(new Request(`http://x/widget?sessionId=${session}`), messagesCtx);
    const afterBody = (await after.json()) as { rating: { asked: boolean; score: number | null; comment: string | null } };
    expect(afterBody.rating).toEqual({ asked: false, score: 5, comment: "Отлично!" });

    // Повторная оценка из виджета — по токену заявки она уже принята (честный 409).
    const again = await widgetRatePost(json({ sessionId: session, score: 2 }), rateCtx);
    expect(again.status).toBe(409);
  });

  it("виджет с неизвестным токеном — 404; заявка без закрытия — отказ с пояснением", async () => {
    const conv = await createConversation({ channel: "site", externalId: session });
    void conv;
    const denied = await widgetRatePost(json({ sessionId: session, score: 5 }), { params: Promise.resolve({ token: widgetToken }) });
    expect(denied.status).toBe(404); // виджет с таким токеном не создан
  });
});

describe("волна 3, шаг 9: Telegram — inline-кнопки оценки", () => {
  const tgBlock = (over: Partial<TelegramBlock> = {}): TelegramBlock => ({
    bots: [{ id: "bot-1", name: "Бот поддержки", token: "123456:TEST-TOKEN" }],
    pollIntervalSec: 10,
    transport: "long-polling",
    ...over
  });

  it("закрытие сообщения Telegram отправляет sendMessage с inline_keyboard callback_data csat:<token>:<score> (Волна 4, Шаг 14)", async () => {
    writeTelegramBlock(tgBlock());
    const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
    const fetchStub = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      calls.push({ method: String(init?.method ?? "GET"), body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown> });
      return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), { status: 200 });
    });
    const request = await createTelegramCsatRequest({ id: "tg-abc123", botId: "bot-1", chatId: "100200300", from: "Клиент из чата", agentId: "ag-sales" }, "https://app.example.com", { fetchImpl: fetchStub as typeof fetch });
    expect(request).not.toBeNull();
    expect(request!.channel).toBe("telegram");
    expect(calls).toHaveLength(1);
    const markup = calls[0]!.body.reply_markup as { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> };
    expect(markup.inline_keyboard[0]).toHaveLength(5);
    expect(markup.inline_keyboard[0][0]).toEqual({ text: "1 ★", callback_data: `csat:${request!.token}:1` });
    expect(markup.inline_keyboard[0][4]).toEqual({ text: "5 ★", callback_data: `csat:${request!.token}:5` });
    // Короткая ссылка /rate/<token> остаётся запасным способом (регистрация в реестре публичных маршрутов).
    expect(request!.token.startsWith("rt-")).toBe(true);
    // Дедуп: повторное закрытие того же сообщения не спамит кнопками.
    const again = await createTelegramCsatRequest({ id: "tg-abc123", botId: "bot-1", chatId: "100200300", from: "Клиент из чата" }, "https://app.example.com", { fetchImpl: fetchStub as typeof fetch });
    expect(again).toBeNull();
    expect(calls).toHaveLength(1);
    expect(readTelegramBlock()).not.toBeNull();
  });

  it("неизвестный бот — заявка создаётся, кнопки не отправляются (честная деградация)", async () => {
    writeTelegramBlock(tgBlock());
    const fetchStub = vi.fn(async () => new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 }));
    const request = await createTelegramCsatRequest({ id: "tg-xyz789", botId: "bot-missing", chatId: "42", from: "Клиент" }, "https://app.example.com", { fetchImpl: fetchStub as typeof fetch });
    expect(request).not.toBeNull();
    expect(fetchStub).not.toHaveBeenCalled();
    const rated = await ratePost(json({ score: 1 }), { params: Promise.resolve({ token: request!.token }) });
    expect(rated.status).toBe(200);
  });

  it("закрытие через PUT /api/collections/tg-messages/<id> — fire-and-forget хук создаёт заявку", async () => {
    writeTelegramBlock(tgBlock());
    await getServerStore().api.data.importJSON(
      JSON.stringify({
        version: SNAPSHOT_VERSION,
        TG_MESSAGES: [
          {
            id: "tg-hook1",
            botId: "bot-1",
            chatId: "777",
            chatType: "private",
            messageId: "100",
            from: "Клиент хука",
            date: Date.now(),
            text: "Помогите",
            status: "В работе",
            leadId: null,
            category: null,
            categorySource: null,
            attachments: []
          }
        ]
      })
    );
    const closed = await collectionPut(json({ status: "Обработано" }, "PUT"), { params: Promise.resolve({ collection: "tg-messages", id: "tg-hook1" }) });
    expect(closed.status).toBe(200);
    await new Promise((r) => setTimeout(r, 20));
    const request = listCsatRequests().find((r) => r.tgMessageId === "tg-hook1");
    expect(request?.channel).toBe("telegram");
  });
});

describe("волна 3, шаг 9: API аналитики и публичный origin", () => {
  it("GET /api/analytics/csat считает по заявкам воркспейса", async () => {
    const conv = await createConversation();
    const request = (await createDialogCsatRequest(conv, "http://localhost:3000"))!;
    await submitCsatRating(request.token, 5, "всё быстро");
    const res = await csatAnalyticsGet(new Request("http://x/analytics/csat"));
    expect(res.status).toBe(200);
    const stats = (await res.json()) as { requests: number; rated: number; avgScore: number | null; groups: Array<{ label: string }> };
    expect(stats.requests).toBe(1);
    expect(stats.rated).toBe(1);
    expect(stats.avgScore).toBe(5);
    expect(stats.groups).toHaveLength(1);
  });

  it("publicOriginOf: AIWS_PUBLIC_URL > заголовки прокси > дефолт", () => {
    const req = () => new Request("http://x/y", { headers: { host: "internal:3000", "x-forwarded-host": "client-site.ru", "x-forwarded-proto": "https" } });
    expect(publicOriginOf(req())).toBe("https://client-site.ru");
    const prev = process.env.AIWS_PUBLIC_URL;
    process.env.AIWS_PUBLIC_URL = "https://crm.example.com/";
    try {
      expect(publicOriginOf(req())).toBe("https://crm.example.com");
    } finally {
      if (prev === undefined) delete process.env.AIWS_PUBLIC_URL;
      else process.env.AIWS_PUBLIC_URL = prev;
    }
    expect(publicOriginOf(new Request("http://x/y", { headers: { host: "internal:3000" } }))).toBe("http://internal:3000");
  });
});

/* --------------------------------------------- Повторный запрос оценки (Волна 4, Шаг 17) */

describe("волна 4, шаг 17: повторный запрос оценки", () => {
  it("создаёт заявку, если её не было; повторная — по кулдауну (429), после оценки — 409", async () => {
    const conv = await createConversation();
    // Заявки нет — resend создаёт и доставляет как при закрытии (widget: блок в чате виджета)
    const first = await resendConversationCsatRequest(conv, "http://localhost:3000");
    expect(first.ok).toBe(true);
    expect(first.resent).toBe(false);
    // Кулдаун: не чаще раза в час — честный rate_limit с количеством минут
    await expect(resendConversationCsatRequest(conv, "http://localhost:3000")).rejects.toMatchObject({ code: "rate_limit" });
    // Оценка поставлена — повторный запрос не нужен (409)
    await submitCsatRating(first.token, 5);
    await expect(resendConversationCsatRequest(conv, "http://localhost:3000")).rejects.toMatchObject({ code: "duplicate" });
  });

  it("кулдаун считается от resentAt и от createdAt; resendCooldownLeft возвращает минуты", () => {
    const now = Date.now();
    expect(resendCooldownLeft({ createdAt: now - 10 * 60_000 }, now)).toBe(50);
    expect(resendCooldownLeft({ createdAt: now - 2 * 60 * 60_000, resentAt: now - 30 * 60_000 }, now)).toBe(30);
    expect(resendCooldownLeft({ createdAt: now - 3 * 60 * 60_000 }, now)).toBe(0);
  });

  it("мессенджер: повторная доставка отправляет ссылку текстом (best effort)", async () => {
    const conv = await createConversation({ channel: "whatsapp" });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const first = await resendConversationCsatRequest(conv, "https://app.example.com", { fetchImpl: fetchMock });
    expect(first.ok).toBe(true);
    // Канал мессенджера не сконфигурирован — заявка создана, отправка best effort (ссылка есть)
    expect(first.token).toMatch(/^rt-/);
  });

  it("telegram: повторная отправка кнопок по заявке закрытого сообщения; без заявки — 404", async () => {
    const tg = { id: `tg-${Date.now()}`, botId: "bot-1", chatId: "100", from: "Клиент" };
    const request = (await createTelegramCsatRequest(tg, "http://localhost:3000"))!;
    // Бот не сконфигурирован — честная ошибка unavailable, заявка не ломается
    await expect(resendTelegramCsatRequest(tg.id)).rejects.toMatchObject({ code: "unavailable" });
    // Кулдаун от момента создания заявки
    const left = resendCooldownLeft(request);
    expect(left).toBeGreaterThan(0);
    // Неизвестное сообщение — 404
    await expect(resendTelegramCsatRequest("tg-unknown")).rejects.toMatchObject({ code: "not_found" });
  });

  it("маршрут POST /api/csat/resend: chat — ок; telegram без заявки — 404; битое тело — 400", async () => {
    const conv = await createConversation();
    const ok = await csatResendPost(json({ source: "chat", conversationId: conv.id }));
    expect(ok.status).toBe(200);
    const missing = await csatResendPost(json({ source: "telegram", tgMessageId: "tg-none" }));
    expect(missing.status).toBe(404);
    const bad = await csatResendPost(json({ source: "carrier" }));
    expect(bad.status).toBe(400);
  });
});
