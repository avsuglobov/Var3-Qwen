import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-widget-"));

import { beforeEach, describe, expect, it, vi } from "vitest";
import { SNAPSHOT_VERSION } from "@/lib/api/local-adapter";
import { SEED_DATA } from "@/lib/mock-data/seed";
import type { RoutingRule, WidgetBlock } from "@/lib/integrations/types";
import { resetRateLimits } from "@/lib/rate-limit";
import { resolveRouting } from "@/lib/server/routing";
import { readWidgetBlock, writeCredentials, writeRoutingBlock, writeWidgetBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { registerPublicRoute } from "@/lib/server/workspaces";
import { enterWorkspaceContext, runWithWorkspace, runWithoutWorkspace } from "@/lib/server/workspaces/context";
import { newWidgetToken, widgetOriginAllowed } from "@/lib/server/widget";
import { PUT as configPut } from "@/app/api/widget/config/route";
import { GET as publicConfigGet } from "@/app/api/widget/[token]/config/route";
import { GET as messagesGet, POST as messagesPost } from "@/app/api/widget/[token]/messages/route";
import { aiReply } from "@/lib/server/ai/reply";

vi.mock("@/lib/server/workspaces", async (importOriginal) => {
  const { withApprovedPublicRouteFixture } = await import("./helpers/public-route-tenant-fixture");
  return withApprovedPublicRouteFixture(importOriginal);
});

/**
 * Волна 2, Шаг 5: публичный встраиваемый веб-виджет чата. Конфигурация (блок widget в
 * секретах воркспейса, токен + реестр публичных маршрутов), проверка Origin против
 * разрешённых доменов, лимиты частоты по IP и сессии, пайплайн сообщения (диалог CONVERSATIONS
 * + автолид CRM + resolveRouting + aiReply с честным handoff при сбое), изоляция арендаторов.
 * aiReply подменяется по умолчанию на реальную реализацию — отдельные сценарии задают
 * успех/сбой провайдера (mockResolvedValueOnce/mockRejectedValueOnce).
 */

vi.mock("@/lib/server/ai/reply", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/server/ai/reply")>();
  return { ...mod, aiReply: vi.fn(mod.aiReply) };
});

const json = (body: unknown, headers: Record<string, string> = {}, method = "POST"): Request =>
  new Request("http://x/widget", { method, headers: { "content-type": "application/json", ...headers }, body: method === "GET" ? undefined : JSON.stringify(body) });

const post = (token: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> =>
  messagesPost(json(body, { "idempotency-key": "test-widget-operation-0001", ...headers }), { params: Promise.resolve({ token }) });

const SESS = "sess-12345678";

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  enterWorkspaceContext("ws-widget-test");
  await getServerStore().api.data.reset();
  await getServerStore().api.data.importJSON(JSON.stringify({ version: SNAPSHOT_VERSION, ...SEED_DATA }));
  writeCredentials({ version: 1, credentials: {} });
  writeRoutingBlock({ rules: [] });
  resetRateLimits();
  vi.mocked(aiReply).mockClear();
  vi.mocked(aiReply).mockImplementation(async (...args: Parameters<typeof aiReply>) => {
    const mod = (await vi.importActual<typeof import("@/lib/server/ai/reply")>("@/lib/server/ai/reply"));
    return mod.aiReply(...args);
  });
});

async function registerWidgetFixture(token: string, workspaceId = "ws-widget-test"): Promise<void> {
  await registerPublicRoute("widget", token, workspaceId);
}

function widgetBlock(over: Partial<WidgetBlock> = {}): WidgetBlock {
  return {
    token: newWidgetToken(),
    title: "Чат поддержки",
    greeting: "Здравствуйте! Задайте вопрос — ответим и при необходимости передадим менеджеру.",
    domains: [],
    createdAt: Date.now(),
    ...over
  };
}

describe("волна 2, шаг 5: конфигурация виджета (PUT/GET /api/widget/config)", () => {
  it("первый PUT без токена отклоняется; generateToken создаёт блок с дефолтами и токен wgt-…", async () => {
    const denied = await configPut(json({ title: "Чат" }));
    expect(denied.status).toBe(400);
    expect(readWidgetBlock()).toBeNull();

    const created = await configPut(json({ generateToken: true }));
    expect(created.status).toBe(200);
    const body = (await created.json()) as { token: string; title: string; greeting: string };
    expect(body.token).toMatch(/^wgt-[0-9a-f]{24}$/);
    const block = readWidgetBlock();
    expect(block?.token).toBe(body.token);
    expect(block?.title.length).toBeGreaterThan(0);
    expect(block?.greeting.length).toBeGreaterThan(0);
  });

  it("повторный generateToken — 409 (токен не пересоздаётся), настройки сохраняются валидированными", async () => {
    await configPut(json({ generateToken: true }));
    const again = await configPut(json({ generateToken: true }));
    expect(again.status).toBe(409);
    const first = readWidgetBlock()?.token;

    const saved = await configPut(json({ enabled: false, title: "Поддержка 24/7", accent: "#b8431a", position: "bottom-left", domains: [" example.com ", "", "*.site.org"] }));
    expect(saved.status).toBe(200);
    const block = readWidgetBlock();
    expect(block?.token).toBe(first);
    expect(block?.enabled).toBe(false);
    expect(block?.accent).toBe("#B8431A");
    expect(block?.position).toBe("bottom-left");
    expect(block?.domains).toEqual(["example.com", "*.site.org"]);
  });

  it("некорректный акцент и переполнение доменов — 400 validation", async () => {
    await configPut(json({ generateToken: true }));
    const bad = await configPut(json({ accent: "red" }));
    expect(bad.status).toBe(400);
    const many = await configPut(json({ domains: Array.from({ length: 21 }, () => "a.com") }));
    expect(many.status).toBe(400);
  });
});

describe("волна 2, шаг 5: проверка Origin против разрешённых доменов", () => {
  const cases: Array<[string | null, readonly string[], string | null, boolean]> = [
    [null, [], "site.ru", true], // не браузер — лимит по IP
    ["https://site.ru", [], "site.ru", true], // свой хост
    ["https://site.ru", [], "other.ru", false], // чужой домен, список пуст
    ["https://partner.com", ["partner.com"], "site.ru", true],
    ["https://sub.partner.com", ["*.partner.com"], "site.ru", true],
    ["https://partner.com", ["*.partner.com"], "site.ru", true],
    ["https://notpartner.com", ["*.partner.com"], "site.ru", false],
    ["not an url", ["partner.com"], "site.ru", false]
  ];
  it.each(cases)("origin=%j domains=%j own=%j → %j", (origin, domains, own, expected) => {
    expect(widgetOriginAllowed(origin, domains, own)).toBe(expected);
  });
});

describe("волна 2, шаг 5: публичный API сообщений", () => {
  it("неизвестный токен — 404; выключенный виджет — 403", async () => {
    expect((await messagesGet(new Request("http://x/api/widget/wgt-nope/messages?sessionId=aaaaaaaa"), { params: Promise.resolve({ token: "wgt-nope" }) })).status).toBe(404);
    const token = newWidgetToken();
    writeWidgetBlock(widgetBlock({ token, enabled: false }));
    await registerWidgetFixture(token);
    expect((await post(token, { sessionId: SESS, text: "привет" })).status).toBe(403);
    expect((await publicConfigGet(new Request("http://x"), { params: Promise.resolve({ token }) })).status).toBe(403);
  });

  it("некорректная сессия — 400; чужой Origin — 403", async () => {
    const token = newWidgetToken();
    writeWidgetBlock(widgetBlock({ token }));
    await registerWidgetFixture(token);
    expect((await post(token, { sessionId: "короткий", text: "привет" })).status).toBe(400);
    expect((await post(token, { sessionId: SESS, text: "привет" }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post(token, { sessionId: SESS, text: "привет" }, { origin: "not-a-valid-origin" })).status).toBe(403);
  });

  it("первое сообщение: диалог + автолид (канал site) + приветствие + ответ ИИ; повторное — тот же диалог", async () => {
    // Демо-сид тоже содержит лиды канала site — считаем их до запроса.
    const siteLeadsBefore = (await getServerStore().api.leads.list()).filter((l) => l.channel === "site").length;
    const token = newWidgetToken();
    writeWidgetBlock(widgetBlock({ token, greeting: "Здравствуйте! Чем помочь?" }));
    await registerWidgetFixture(token);
    vi.mocked(aiReply).mockResolvedValueOnce({ text: "Ответ по тарифам: 3 тарифа.", source: "llm", provider: "p", model: "m", note: "модель: m" });

    const res = await post(token, { sessionId: SESS, text: "Какие тарифы?", visitorName: "Иван" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { messages: Array<{ from: string; text: string }>; conversationId: string };
    expect(body.messages.map((m) => m.from)).toEqual(["ai", "client", "ai"]);
    expect(body.messages[0]?.text).toBe("Здравствуйте! Чем помочь?");
    expect(body.messages[2]?.text).toBe("Ответ по тарифам: 3 тарифа.");

    const store = getServerStore().api;
    const conv = (await store.conversations.list()).find((c) => c.id === body.conversationId);
    expect(conv?.channel).toBe("site");
    expect(conv?.externalId).toBe(SESS);
    expect(conv?.mode).toBe("ai");
    expect(conv?.contactName).toBe("Иван");
    const lead = (await store.leads.list()).find((l) => l.id === conv?.leadId);
    expect(lead?.channel).toBe("site");
    expect(lead?.name).toBe("Иван");
    expect((lead?.note ?? "").includes("веб-виджета")).toBe(true);

    // Повторное сообщение той же сессии — диалог продолжается, новых лидов нет.
    vi.mocked(aiReply).mockResolvedValueOnce({ text: "Уточните объём.", source: "llm", provider: "p", model: "m", note: "" });
    const res2 = await post(token, { sessionId: SESS, text: "Ещё вопрос" });
    const body2 = (await res2.json()) as { messages: Array<{ from: string }>; conversationId: string };
    expect(body2.conversationId).toBe(body.conversationId);
    expect(body2.messages).toHaveLength(5);
    expect((await store.leads.list()).filter((l) => l.channel === "site")).toHaveLength(siteLeadsBefore + 1);
  });

  it("маршрутизация: правило канала widget по ключевым словам назначает сотрудника (диалог и лид)", async () => {
    const token = newWidgetToken();
    writeWidgetBlock(widgetBlock({ token }));
    await registerWidgetFixture(token);
    const rule: RoutingRule = { id: "rr-w", channel: "widget", keywords: ["возврат"], agentId: "ag-support" };
    writeRoutingBlock({ rules: [rule] });
    vi.mocked(aiReply).mockResolvedValueOnce({ text: "Заявку принял поддержкник.", source: "llm", provider: null, model: null, note: "" });

    const res = await post(token, { sessionId: SESS, text: "Хочу оформить возврат" });
    expect(res.status).toBe(200);
    const conv = (await getServerStore().api.conversations.list()).find((c) => (c.externalId ?? "") === SESS);
    expect(conv?.agentId).toBe("ag-support");
    expect(conv?.leadId).toBeTruthy();
    expect((await getServerStore().api.leads.get(conv?.leadId ?? ""))?.agentId).toBe("ag-support");
    // resolveRouting с каналом widget доступен и напрямую (маршрутизатор общий)
    expect(resolveRouting({ channel: "widget", text: "возврат денег", meta: {} }, [{ id: "ag-support" }]).agentId).toBe("ag-support");
  });

  it("сбой провайдера — честная реплика и handoff (mode human), ответ не выдумывается", async () => {
    const token = newWidgetToken();
    writeWidgetBlock(widgetBlock({ token }));
    await registerWidgetFixture(token);
    vi.mocked(aiReply).mockRejectedValueOnce(new Error("LLM-провайдер не настроен"));

    const res = await post(token, { sessionId: SESS, text: "Сложный вопрос" });
    const body = (await res.json()) as { messages: Array<{ from: string; text: string }> };
    const last = body.messages.at(-1);
    expect(last?.from).toBe("ai");
    expect(last?.text).toContain("передан менеджеру");
    expect(last?.text).toContain("LLM-провайдер не настроен");
    const conv = (await getServerStore().api.conversations.list()).find((c) => (c.externalId ?? "") === SESS);
    expect(conv?.mode).toBe("human");
  });

  it("GET возвращает реплики сессии; неизвестная сессия — пустой список", async () => {
    const token = newWidgetToken();
    writeWidgetBlock(widgetBlock({ token, greeting: "Привет!" }));
    await registerWidgetFixture(token);
    vi.mocked(aiReply).mockResolvedValueOnce({ text: "Ок", source: "llm", provider: null, model: null, note: "" });
    await post(token, { sessionId: SESS, text: "привет" });

    const res = await messagesGet(new Request(`http://x/api/widget/${token}/messages?sessionId=${SESS}`), { params: Promise.resolve({ token }) });
    const body = (await res.json()) as { messages: Array<{ from: string; text: string }> };
    expect(body.messages.map((m) => m.text)).toEqual(["Привет!", "привет", "Ок"]);

    const empty = await messagesGet(new Request(`http://x/api/widget/${token}/messages?sessionId=other-123456`), { params: Promise.resolve({ token }) });
    expect(((await empty.json()) as { messages: unknown[] }).messages).toEqual([]);
    expect((await messagesGet(new Request(`http://x/api/widget/${token}/messages?sessionId=bad`), { params: Promise.resolve({ token }) })).status).toBe(400);
  });

  it("лимит частоты: 12 сообщений сессии в минуту — 13-е даёт 429 с Retry-After", async () => {
    const token = newWidgetToken();
    writeWidgetBlock(widgetBlock({ token }));
    await registerWidgetFixture(token);
    vi.mocked(aiReply).mockResolvedValue({ text: "ок", source: "llm", provider: null, model: null, note: "" });
    for (let i = 0; i < 12; i++) {
      expect((await post(token, { sessionId: SESS, text: `сообщение ${i}` })).status).toBe(200);
    }
    const last = await post(token, { sessionId: SESS, text: "сообщение 13" });
    expect(last.status).toBe(429);
    expect(last.headers.get("Retry-After")).toBeTruthy();
    resetRateLimits();
    expect((await post(token, { sessionId: SESS, text: "после сброса" })).status).toBe(200);
  });
});

describe("волна 2, шаг 5: изоляция арендаторов и артефакты", () => {
  it("виджет именованного workspace пишет диалоги и лиды в его данные, а не в default", async () => {
    const ws = "ws-widget-x";
    const token = newWidgetToken();
    await registerPublicRoute("widget", token, ws);
    runWithWorkspace(ws, () => writeWidgetBlock(widgetBlock({ token, greeting: "Привет арендатору!" })));
    vi.mocked(aiReply).mockResolvedValueOnce({ text: "Ответ арендатора", source: "llm", provider: null, model: null, note: "" });

    // Демо-сид default-воркспейса тоже содержит лиды — считаем их до запроса.
    const defaultSiteLeads = (await runWithoutWorkspace(() => getServerStore().api.leads.list())).filter((l) => l.channel === "site").length;
    const res = await post(token, { sessionId: SESS, text: "вопрос" });
    expect(res.status).toBe(200);
    const wsConv = await runWithWorkspace(ws, async () => (await getServerStore().api.conversations.list()).find((c) => (c.externalId ?? "") === SESS));
    expect(wsConv?.contactName).toBe("Посетитель сайта");
    expect(wsConv?.messages[0]?.text).toBe("Привет арендатору!");
    // В default-пространстве тот же запрос ничего не оставил.
    expect((await runWithoutWorkspace(() => getServerStore().api.conversations.list())).some((c) => (c.externalId ?? "") === SESS)).toBe(false);
    expect((await runWithoutWorkspace(() => getServerStore().api.leads.list())).filter((l) => l.channel === "site")).toHaveLength(defaultSiteLeads);
  });

  it("публичная страница и embed-скрипт существуют и ссылаются на токен", () => {
    const root = path.resolve(__dirname, "..");
    expect(fs.existsSync(path.join(root, "app", "widget", "[token]", "page.tsx"))).toBe(true);
    const js = fs.readFileSync(path.join(root, "public", "widget.js"), "utf8");
    expect(js).toContain("data-token");
    expect(js).toContain("/widget/");
  });
});
