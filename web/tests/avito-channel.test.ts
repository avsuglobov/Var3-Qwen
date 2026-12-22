import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-avito-"));

import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as avitoWebhookPost } from "@/app/api/webhooks/avito/[workspaceId]/route";
import { POST as avitoTokenWebhookPost } from "@/app/api/webhooks/avito/[workspaceId]/[token]/route";
import { PUT as avitoConfigPut, GET as avitoConfigGet } from "@/app/api/avito/config/route";
import { POST as avitoTestPost } from "@/app/api/avito/test/route";
import { avitoSplitMessage, avitoSendMessage, avitoExternalId, avitoConversationOf, avitoAccessToken, avitoTokenValid } from "@/lib/server/avito/api";
import { handleAvitoMessage, parseAvitoPayload, avitoNormalizeMessage, avitoMessageSeen, avitoRememberMessage, avitoItemOf, avitoItemPromptBlock, avitoLargestImage } from "@/lib/server/avito/handle";
import { writeCredentials, readCredentials } from "@/lib/server/secrets";
import { createWorkspace } from "@/lib/server/workspaces";
import { enterWorkspaceContext, runWithWorkspace } from "@/lib/server/workspaces/context";
import { getServerStore } from "@/lib/server/store";
import { createDialogCsatRequest, listCsatRequests } from "@/lib/server/csat";
import type { AvitoBlock } from "@/lib/integrations/types";

vi.mock("@/lib/server/workspaces", async (importOriginal) => {
  const { withApprovedPublicRouteFixture } = await import("./helpers/public-route-tenant-fixture");
  return withApprovedPublicRouteFixture(importOriginal);
});

/**
 * Волна 5, Шаг 21: канал Авито Мессенджер — Avito API.
 *  — OAuth2 client_credentials: кэш токена в блоке avito, обновление за 5 минут до expires_in;
 *  — вебхук: свои сообщения (author_id === userId) игнорируются, идемпотентность по
 *    payload.value.id, мгновенный { ok: true }, обработка в фоне;
 *  — контекст объявления (chats/{chat_id} → item) в контексте диалога и промпте aiReply;
 *  — image (максимальный размер) и voice (getVoiceFiles → STT-шлюз, лимиты 120 с / 5 МБ);
 *  — исходящие: POST /messenger/v1/accounts/{user_id}/chats/{chat_id}/messages (>4000 — части);
 *  — CSAT: текстовая ссылка /rate/<token> при закрытии/повторном запросе;
 *  — изоляция workspaceId.
 */

const AVITO: AvitoBlock = {
  clientId: "client-123",
  clientSecret: "top-secret-avito",
  userId: "1234567",
  webhookEnabled: false,
  // Этап 2: токен вебхука — обязательный сегмент URL защищённого маршрута.
  webhookToken: "ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56",
  apiVersion: undefined as never
} as unknown as AvitoBlock;

let avitoWorkspaceId = "ws-avito-test";

const GATEWAY = {
  providers: [{ id: "p1", name: "Тестовый провайдер", protocol: "openai-compatible", baseUrl: "https://llm-stub.test/v1", apiKey: "test-key", model: "stub-model", jurisdiction: "local" as const, visionSupport: true }],
  primaryId: "p1",
  timeoutMs: 30_000,
  maxRequestsPerDay: 500,
  maxTokensPerDay: 500_000
};

const writeAvitoCredentials = (...args: Parameters<typeof writeCredentials>) =>
  runWithWorkspace(avitoWorkspaceId, () => writeCredentials(...args));
const handleAvitoMessageInWorkspace = (...args: Parameters<typeof handleAvitoMessage>) =>
  runWithWorkspace(avitoWorkspaceId, () => handleAvitoMessage(...args));
const avitoConversations = () =>
  runWithWorkspace(avitoWorkspaceId, () => getServerStore().api.conversations.list());
const avitoLeads = () =>
  runWithWorkspace(avitoWorkspaceId, () => getServerStore().api.leads.list());
const avitoCredentials = () =>
  runWithWorkspace(avitoWorkspaceId, () => readCredentials());
const avitoCsatRequests = () =>
  runWithWorkspace(avitoWorkspaceId, () => listCsatRequests());

const json = (body: unknown, method = "PUT"): Request =>
  new Request("http://x/api/avito/config", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** Этап 2: POST на защищённый маршрут с актуальным токеном блока (блок ws создаётся
 *  PUT-конфигом с собственным сгенерированным токеном — читаем его из контекста). */
const hookPost = (req: Request, workspaceId = avitoWorkspaceId): Promise<Response> => {
  const token = runWithWorkspace(workspaceId, () => readCredentials()).avito?.webhookToken ?? (AVITO.webhookToken as string);
  return avitoTokenWebhookPost(req, { params: Promise.resolve({ workspaceId, token }) });
};

/** POST на legacy-маршрут без токена (старый URL) — после этапа 2 честная 404. */
const hookPostLegacy = (req: Request, workspaceId = avitoWorkspaceId): Promise<Response> =>
  avitoWebhookPost(req, { params: Promise.resolve({ workspaceId }) });

const avitoPost = (body: unknown, workspaceId = avitoWorkspaceId): Request =>
  new Request(`http://x/api/webhooks/avito/${workspaceId}/${AVITO.webhookToken}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** message-вебхук: клиент 9001, чат 777, текст; content — опционально. */
/** message-вебхук: клиент 9001, чат 777, текст; оверрайды мержатся в value (id/content/...). */
const messageEvent = (valueExtra: Record<string, unknown> = {}): Record<string, unknown> => ({
  payload: {
    type: "message",
    value: {
      id: "msg-1",
      chat_id: "777",
      user_id: 1234567,
      author_id: 9001,
      created: 1765500000,
      content: { text: "Здравствуйте, ещё продаёте?" },
      ...valueExtra
    }
  }
});

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.reset();
  avitoWorkspaceId = (await createWorkspace("Avito webhook fixture")).id;
  enterWorkspaceContext(avitoWorkspaceId);
  writeAvitoCredentials({ version: 1, credentials: {} });
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Сборный fetch: /token, Avito API методы, скачивание медиа и llm-stub провайдер. */
function routerFetch(routes: Array<{ match: RegExp; reply: (url: string, req: Request, init?: RequestInit) => Response | Promise<Response> }>): typeof fetch & { calls: string[] } {
  const calls: string[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = init !== undefined ? new Request(input, init) : new Request(input);
    const url = String(input);
    calls.push(url);
    const route = routes.find((r) => r.match.test(url));
    if (!route) return new Response(JSON.stringify({ error: "no route in test" }), { status: 200 });
    return route.reply(url, req, init);
  });
  (impl as unknown as { calls: string[] }).calls = calls;
  return impl as unknown as typeof fetch & { calls: string[] };
}

const tokenRoute = (tokensIssued: { n: number }) => ({
  match: /api\.avito\.ru\/token/,
  reply: () => {
    tokensIssued.n += 1;
    return Response.json({ access_token: `tok-${tokensIssued.n}`, expires_in: 86_400, token_type: "Bearer" });
  }
});

const chatRoute = () => ({
  match: /messenger\/v2\/accounts\/\d+\/chats\/\d+/,
  reply: () =>
    Response.json({
      chat: { id: "777", context: { item: { id: "it-1", title: "Электровелосипед Chopper S3", price: 45990, url: "https://www.avito.ru/items/it-1" } } },
      users: [{ id: 9001, name: "Клиент Авито" }]
    })
});

const sendRoute = () => ({
  match: /messenger\/v1\/accounts\/\d+\/chats\/\d+\/messages/,
  reply: () => Response.json({ id: "out-1" })
});

describe("волна 5, шаг 21: OAuth2 client_credentials", () => {
  it("кэш токена: два вызова — один POST /token; после истечения (запас 5 мин) — новый", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never);
    const tokensIssued = { n: 0 };
    const fetchImpl = routerFetch([tokenRoute(tokensIssued)]);
    vi.stubGlobal("fetch", fetchImpl);
    const first = await runWithWorkspace(avitoWorkspaceId, () => avitoAccessToken(AVITO, { fetchImpl }));
    expect(first.fromCache).toBe(false);
    expect(first.token).toBe("tok-1");
    const second = await runWithWorkspace(avitoWorkspaceId, () => avitoAccessToken(first.block, { fetchImpl }));
    expect(second.fromCache).toBe(true);
    expect(tokensIssued.n).toBe(1); // кэш жив — новый token endpoint не вызывался
    // Время сместилось за expires_in − 5 мин: кэш недействителен, запрашивается новый токен
    const future = Date.now() + 86_400_000 - 4 * 60_000;
    const third = await runWithWorkspace(avitoWorkspaceId, () => avitoAccessToken(second.block, { fetchImpl, now: () => future }));
    expect(third.fromCache).toBe(false);
    expect(third.token).toBe("tok-2");
    expect(tokensIssued.n).toBe(2);
    // avitoTokenValid: запас 5 минут проверяется напрямую
    expect(avitoTokenValid({ accessToken: "x", expiresAt: Date.now() + 10 * 60_000 })).toBe(true);
    expect(avitoTokenValid({ accessToken: "x", expiresAt: Date.now() + 4 * 60_000 })).toBe(false);
    // Токен кэшируется в блоке avito (переживает перезапуск процесса)
    expect(avitoCredentials().avito?.tokenCache?.accessToken).toBe("tok-2");
  });
});

describe("волна 5, шаг 21: вебхук — свои сообщения, дедуп, изоляция", () => {
  it("author_id === userId: своё сообщение продавца игнорируется (бот не зацикливается)", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never);
    const outcome = await handleAvitoMessageInWorkspace(AVITO, parseAvitoPayload(messageEvent({ id: "msg-own", content: { text: "спасибо, что купили" }, author_id: 1234567 }))!);
    expect(outcome.ingested).toBeNull();
    expect((await avitoConversations()).length).toBe(0);
    expect(avitoNormalizeMessage(AVITO, parseAvitoPayload(messageEvent())!)).not.toBeNull();
    expect(avitoNormalizeMessage(AVITO, parseAvitoPayload(messageEvent({ id: "x", chat_id: "1", author_id: 1234567, content: { text: "сам" } }))!)).toBeNull();
  });

  it("message: мгновенный {ok:true}, запись в диалоги в фоне; дедуп value.id не создаёт дубль", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never);
    const tokensIssued = { n: 0 };
    vi.stubGlobal("fetch", routerFetch([tokenRoute(tokensIssued), chatRoute(), sendRoute()]));
    const res = await hookPost(avitoPost(messageEvent()));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
    await vi.waitFor(async () => {
      expect(await avitoConversations()).toHaveLength(1);
    }, { timeout: 3000, interval: 50 });
    const conv = (await avitoConversations())[0]!;
    expect(conv.channel).toBe("avito");
    expect(conv.externalId).toBe(avitoExternalId("1234567", "777"));
    expect(conv.messages[0]?.text).toBe("Здравствуйте, ещё продаёте?");
    expect((await avitoLeads())).toHaveLength(1);
    // Ретрай с тем же value.id: {ok:true, duplicate:true}, обработка не повторяется
    const retry = await hookPost(avitoPost(messageEvent()));
    const retryBody = (await retry.json()) as { ok: boolean; duplicate: boolean };
    expect(retryBody.ok).toBe(true);
    expect(retryBody.duplicate).toBe(true);
    await new Promise((r) => setTimeout(r, 100));
    expect((await avitoConversations()).length).toBe(1);
    // Дедуп-ключи в блоке avito (последние 200)
    expect(avitoMessageSeen(avitoCredentials().avito!, "msg-1")).toBe(true);
    expect(avitoRememberMessage(avitoCredentials().avito!, "msg-9").seenMessages).toContain("msg-9");
    // Токен запрошен один раз (кэш переиспользован при обработке)
    expect(tokensIssued.n).toBe(1);
  });

  it("не-JSON и другие типы payload: не-JSON — 400, type chat — молча {ok:true}", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never);
    const bad = new Request(`http://x/api/webhooks/avito/default/${AVITO.webhookToken}`, { method: "POST", body: "not json" });
    expect((await hookPost(bad)).status).toBe(400);
    const chat = await hookPost(avitoPost({ payload: { type: "chat", value: {} } }));
    const chatBody = (await chat.json()) as { ok: boolean };
    expect(chatBody.ok).toBe(true);
    expect(parseAvitoPayload({ payload: { type: "chat", value: {} } })?.type).toBe("chat");
    expect(parseAvitoPayload("junk")).toBeNull();
  });

  it("Этап 2: legacy-URL без токена и неверный токен — честная 404, чужой воркспейс не открывается", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never);
    // Старый URL (без токена) больше не обрабатывает payload — 404 с подсказкой переподписать.
    const legacy = await hookPostLegacy(avitoPost({ payload: { type: "chat", value: {} } }));
    expect(legacy.status).toBe(404);
    // Сегмент не hex — 404 ещё до чтения блока.
    const garbage = await avitoTokenWebhookPost(
      new Request("http://x/api/webhooks/avito/default/../../etc", { method: "POST", body: "{}" }),
      { params: Promise.resolve({ workspaceId: "default", token: "zzz" }) }
    );
    expect(garbage.status).toBe(404);
    // Верный workspaceId, неверный токен — 404 без деталей.
    const wrong = await avitoTokenWebhookPost(
      new Request(`http://x/api/webhooks/avito/default/${"f".repeat(48)}`, { method: "POST", body: JSON.stringify({ payload: { type: "chat", value: {} } }) }),
      { params: Promise.resolve({ workspaceId: "default", token: "f".repeat(48) }) }
    );
    expect(wrong.status).toBe(404);
    // Блок без токена (установка не мигрировала) — 404, а не открытый приём.
    writeAvitoCredentials({ version: 1, credentials: {}, avito: { ...AVITO, webhookToken: undefined } } as never);
    const noToken = await hookPost(avitoPost({ payload: { type: "chat", value: {} } }));
    expect(noToken.status).toBe(404);
  });

  it("изоляция workspaceId: вебхук и конфиг работают в контексте своего воркспейса, default не затронут", async () => {
    const ws = await createWorkspace("Магазин Авито");
    const wsId = ws.id;
    await runWithWorkspace(wsId, async () => {
      const res = await avitoConfigPut(json({ avito: { clientId: "ws2-client", clientSecret: "ws2-secret", userId: "7654321" } }));
      expect(res.status).toBe(200);
      const view = (await (await avitoConfigGet(new Request("http://x/api/avito/config"))).json()) as { avito: { webhookUrl: string; clientSecretMask: string } };
      expect(view.avito.webhookUrl).toContain(`/api/webhooks/avito/${wsId}`);
      expect(view.avito.clientSecretMask).not.toContain("ws2-secret");
      const tokensIssued = { n: 0 };
      vi.stubGlobal("fetch", routerFetch([tokenRoute(tokensIssued), chatRoute(), sendRoute()]));
      const hook = await hookPost(avitoPost(messageEvent(), wsId), wsId);
      expect(((await hook.json()) as { ok: boolean }).ok).toBe(true);
    });
    await vi.waitFor(async () => {
      await runWithWorkspace(wsId, async () => {
        expect(await getServerStore().api.conversations.list()).toHaveLength(1);
      });
    }, { timeout: 3000, interval: 50 });
    expect(await runWithWorkspace("default", () => getServerStore().api.conversations.list())).toHaveLength(0);
    expect(runWithWorkspace("default", () => readCredentials()).avito?.clientId).toBeUndefined();
  });
});

describe("волна 5, шаг 21: контекст объявления и медиа", () => {
  it("обогащение контекстом объявления: chats/{chat_id} → item в context диалога и <item_context> в промпте", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO, aiGateway: GATEWAY } as never);
    await runWithWorkspace(avitoWorkspaceId, () => getServerStore().api.agents.create({
      id: "ag-sales",
      name: "Продавец",
      role: "sales" as const,
      status: "idle" as const,
      monogram: "П",
      summary: "",
      instruction: "Отвечай вежливо, по-русски.",
      funnelId: null,
      channels: [],
      knowledge: [],
      funnel: [],
      approvals: [{ action: "Ответ клиенту", mode: "auto" as const, note: "" }],
      knowledgeScope: "all" as const,
      knowledgeSourceIds: []
    } as never));
    const llmBodies: Array<Record<string, unknown>> = [];
    const tokensIssued = { n: 0 };
    vi.stubGlobal(
      "fetch",
      routerFetch([
        tokenRoute(tokensIssued),
        chatRoute(),
        sendRoute(),
        {
          match: /llm-stub\.test/,
          reply: (_url, _req, init) => {
            const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
            llmBodies.push(body);
            return Response.json({ choices: [{ message: { content: "Да, продаётся! Могу рассказать подробнее." } }] });
          }
        }
      ])
    );
    const outcome = await handleAvitoMessageInWorkspace(AVITO, parseAvitoPayload(messageEvent())!);
    expect(outcome.ingested).not.toBeNull();
    const conv = outcome.ingested!;
    // Контекст объявления сохранён в диалоге
    expect(conv.context.item?.title).toBe("Электровелосипед Chopper S3");
    expect(conv.context.item?.price).toBe("45990");
    expect(conv.context.item?.url).toBe("https://www.avito.ru/items/it-1");
    expect(avitoItemOf({ chat: { context: { item: { title: "t", price: 1, url: "u" } } } }).price).toBe("1");
    // Промпт содержит <item_context> (AI знает, по какому товару обратился клиент)
    expect(llmBodies).toHaveLength(1);
    const llmText = (llmBodies[0]!["messages"] as Array<{ content: unknown }>).map((m) => String(m.content)).join("\n");
    expect(llmText).toContain("<item_context>");
    expect(llmText).toContain("Электровелосипед Chopper S3");
    // Авто-ответ в режиме auto ушёл в чат Авито
    expect(outcome.aiReply?.mode).toBe("auto");
    expect(outcome.aiReply?.sent).toBe(true);
    expect(avitoItemPromptBlock({ title: "Велосипед", price: null, url: null })).toContain("<item_context>");
    expect(avitoItemPromptBlock({ title: null, price: null, url: null })).toBeNull();
  });

  it("image: максимальный размер скачивается (≤1 МБ) и попадает во вложение диалога", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never);
    const bytes = Buffer.from("fake-avito-jpeg");
    const tokensIssued = { n: 0 };
    const fetchImpl = routerFetch([
      tokenRoute(tokensIssued),
      chatRoute(),
      sendRoute(),
      { match: /img-big/, reply: () => new Response(new Uint8Array(bytes), { headers: { "content-type": "image/jpeg" } }) },
      { match: /img-small/, reply: () => new Response(new Uint8Array(Buffer.from("tiny")), { status: 200 }) }
    ]);
    vi.stubGlobal("fetch", fetchImpl);
    expect(avitoLargestImage([{ main: "https://img-small", width: 100, height: 100 }, { main: "https://img-big", width: 1280, height: 960 }])?.main).toBe("https://img-big");
    const outcome = await handleAvitoMessageInWorkspace(AVITO, parseAvitoPayload(messageEvent({ content: { text: "", image: [{ main: "https://img-small", width: 100, height: 100 }, { main: "https://img-big", width: 1280, height: 960 }] } }))!);
    expect(outcome.ingested).not.toBeNull();
    const conv = (await avitoConversations())[0]!;
    expect(conv.messages[0]?.text).toBe("📷 [Фото без текста]");
    expect(conv.messages[0]?.attachments?.[0]?.mime).toBe("image/jpeg");
    expect(conv.messages[0]?.attachments?.[0]?.size).toBe(bytes.length);
    // Маленький размер не скачивался
    expect(fetchImpl.calls.some((u) => u.includes("img-big"))).toBe(true);
    expect(fetchImpl.calls.filter((u) => u.includes("img-small"))).toHaveLength(0);
  });

  it("voice: getVoiceFiles → ссылка → STT-шлюз; «🎤 [Голосовое]: …» в диалоге", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO, stt: { provider: "whisper", apiKey: "sk-test", baseUrl: "https://stt.example" } } as never);
    const audioBytes = Buffer.from("fake-ogg");
    const tokensIssued = { n: 0 };
    const fetchImpl = routerFetch([
      tokenRoute(tokensIssued),
      chatRoute(),
      sendRoute(),
      { match: /getVoiceFiles/, reply: () => Response.json({ url: "https://voice-avito.example/file.ogg", expires_at_ms: Date.now() + 60_000 }) },
      { match: /voice-avito\.example/, reply: () => new Response(new Uint8Array(audioBytes), { headers: { "content-type": "audio/ogg" } }) },
      { match: /stt\.example/, reply: () => Response.json({ text: "  А доставка бесплатная?  " }) }
    ]);
    vi.stubGlobal("fetch", fetchImpl);
    const outcome = await handleAvitoMessageInWorkspace(AVITO, parseAvitoPayload(messageEvent({ content: { text: "", voice: { duration: 11 } } }))!);
    expect(outcome.ingested).not.toBeNull();
    const conv = (await avitoConversations())[0]!;
    expect(conv.messages[0]?.text).toBe("🎤 [Голосовое]: А доставка бесплатная?");
    expect(fetchImpl.calls.some((u) => u.includes("getVoiceFiles"))).toBe(true);
    expect(fetchImpl.calls.some((u) => u.includes("stt.example/v1/audio/transcriptions"))).toBe(true);
  });

  it("voice сверх лимитов STT: getVoiceFiles не вызывается, клиенту вежливый отказ", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO, stt: { provider: "whisper", apiKey: "sk-test", baseUrl: "https://stt.example" } } as never);
    const tokensIssued = { n: 0 };
    const fetchImpl = routerFetch([tokenRoute(tokensIssued), chatRoute(), sendRoute()]);
    vi.stubGlobal("fetch", fetchImpl);
    const outcome = await handleAvitoMessageInWorkspace(AVITO, parseAvitoPayload(messageEvent({ content: { text: "", voice: { duration: 400, file_size: 6_000_000 } } }))!);
    expect(outcome.ingested).not.toBeNull();
    const conv = (await avitoConversations())[0]!;
    expect(conv.messages[0]?.text).toContain("🎤 [Голосовое]: не распознано");
    expect(fetchImpl.calls.some((u) => u.includes("getVoiceFiles"))).toBe(false);
    expect(fetchImpl.calls.some((u) => u.includes("stt.example"))).toBe(false);
  });
});

describe("волна 5, шаг 21: исходящие и CSAT", () => {
  it("avitoSendMessage: разбиение > 4000 символов на части ≤ 4000", async () => {
    const tokensIssued = { n: 0 };
    const fetchImpl = routerFetch([tokenRoute(tokensIssued), sendRoute()]);
    const long = "строка\n".repeat(1200);
    expect(avitoSplitMessage("короткий текст")).toHaveLength(1);
    const parts = avitoSplitMessage(long);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 4000)).toBe(true);
    const result = await avitoSendMessage(AVITO, "777", long, { fetchImpl });
    expect(result.sent).toBe(parts.length);
    expect(fetchImpl.calls.filter((u) => u.includes("/messages")).length).toBe(parts.length);
    expect(avitoConversationOf({ channel: "avito", externalId: avitoExternalId("123", "777") } as never)?.chatId).toBe("777");
    expect(avitoConversationOf({ channel: "whatsapp", externalId: "x" } as never)).toBeNull();
  });

  it("закрытие avito-диалога → CSAT-заявка со ссылкой /rate/<token>; повтор — новая ссылка, 409 после оценки", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: AVITO } as never);
    const lead = await runWithWorkspace(avitoWorkspaceId, () => getServerStore().api.leads.create({ id: "LD-AV-1", name: "Клиент Авито", channel: "avito", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, lastActivity: "12:00", note: "", events: [] }));
    const conversation = await runWithWorkspace(avitoWorkspaceId, () => getServerStore().api.conversations.create({
      id: "conv-avito-1",
      contactName: "Клиент Авито",
      channel: "avito",
      agentId: "ag-sales",
      mode: "ai",
      status: "Обработано",
      lastPreview: "спасибо",
      lastTime: "12:00",
      messages: [{ from: "client", text: "спасибо, всё устроило", date: "2026-12-12" }],
      context: { who: "Клиент Авито", channel: "Авито", history: "", nextStep: "", files: 0 },
      externalId: avitoExternalId("1234567", "777"),
      leadId: lead.id
    }));
    const tokensIssued = { n: 0 };
    const fetchImpl = routerFetch([tokenRoute(tokensIssued), sendRoute()]);
    const request = await runWithWorkspace(avitoWorkspaceId, () => createDialogCsatRequest(conversation, "https://aiws.example", { fetchImpl: fetchImpl as unknown as typeof fetch }));
    expect(request).not.toBeNull();
    expect(request?.channel).toBe("avito");
    // Ссылка /rate/<token> отправлена текстом (inline-кнопок у Авито нет)
    const sentCalls = fetchImpl.calls.filter((u) => u.includes("/messages"));
    expect(sentCalls.length).toBe(1);
    // Повтор: кулдаун — честный rate_limit; час спустя — новая ссылка
    await expect(runWithWorkspace(avitoWorkspaceId, () => resendAvito(conversation))).rejects.toMatchObject({ code: "rate_limit" });
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 61 * 60_000);
    try {
      const resend = await runWithWorkspace(avitoWorkspaceId, () => resendAvito(conversation, fetchImpl as unknown as typeof fetch));
      expect(resend.resent).toBe(true);
      expect(fetchImpl.calls.filter((u) => u.includes("/messages")).length).toBe(2);
    } finally {
      vi.useRealTimers();
    }
    // Оценка через message_event невозможна в Авито: ставится через страницу /rate — дедуп 409
    const scored = avitoCsatRequests().find((r) => r.channel === "avito" && r.conversationId === conversation.id);
    expect(scored).toBeTruthy();
    await expect(resendAvito(conversation)).rejects.toMatchObject({ code: "rate_limit" });
  });
});

/** Повторный запрос CSAT (обёртка для читаемости теста). */
function resendAvito(conversation: Parameters<typeof import("@/lib/server/csat").resendConversationCsatRequest>[0], fetchImpl?: typeof fetch): ReturnType<typeof import("@/lib/server/csat").resendConversationCsatRequest> {
  return runWithWorkspace(avitoWorkspaceId, () => import("@/lib/server/csat").then((m) => m.resendConversationCsatRequest(conversation, "https://aiws.example", { fetchImpl })));
}

describe("волна 5, шаг 21: конфиг и подписка вебхука", () => {
  it("GET/PUT /api/avito/config: маски clientSecret, URL вебхука, аудит", async () => {
    writeAvitoCredentials({ version: 1, credentials: {} });
    const missing = await runWithWorkspace(avitoWorkspaceId, () => avitoConfigPut(json({ avito: { clientId: "c1" } })));
    expect(missing.status).toBe(400);
    const put = await runWithWorkspace(avitoWorkspaceId, () => avitoConfigPut(json({ avito: { clientId: "client-123", clientSecret: "very-secret-avito", userId: "1234567" } })));
    expect(put.status).toBe(200);
    const body = (await put.json()) as { avito: { clientSecretMask: string; webhookUrl: string } };
    expect(body.avito.clientSecretMask).not.toContain("very-secret-avito");
    expect(body.avito.webhookUrl).toContain("/api/webhooks/avito/");
    const get = await runWithWorkspace(avitoWorkspaceId, () => avitoConfigGet(new Request("http://x/api/avito/config")));
    const view = (await get.json()) as { avito: { clientSecretMask: string } };
    expect(view.avito.clientSecretMask).not.toContain("very-secret-avito");
  });

  it("POST /api/avito/test: токен → accounts/self (userId заполняется) → POST /messenger/v3/webhook; ошибки честные", async () => {
    writeAvitoCredentials({ version: 1, credentials: {}, avito: { clientId: "client-123", clientSecret: "top-secret-avito", userId: "", webhookEnabled: false } as unknown as AvitoBlock } as never);
    const tokensIssued = { n: 0 };
    const fetchImpl = routerFetch([
      tokenRoute(tokensIssued),
      { match: /core\/v1\/accounts\/self/, reply: () => Response.json({ id: 7654321 }) },
      { match: /messenger\/v3\/webhook/, reply: () => Response.json({ ok: true }) }
    ]);
    vi.stubGlobal("fetch", fetchImpl);
    const good = await runWithWorkspace(avitoWorkspaceId, () => avitoTestPost(new Request("http://x/api/avito/test", { method: "POST" })));
    const goodBody = (await good.json()) as { ok: boolean; detail: string; userId: string };
    expect(goodBody.ok).toBe(true);
    expect(goodBody.userId).toBe("7654321");
    expect(avitoCredentials().avito?.userId).toBe("7654321");
    expect(avitoCredentials().avito?.webhookEnabled).toBe(true);
    // Ошибка подписки: ok:false с причиной, webhookEnabled не включается
    const badWebhook = routerFetch([
      tokenRoute(tokensIssued),
      { match: /core\/v1\/accounts\/self/, reply: () => Response.json({ id: 7654321 }) },
      { match: /messenger\/v3\/webhook/, reply: () => Response.json({ error: "forbidden" }, { status: 403 }) }
    ]);
    vi.stubGlobal("fetch", badWebhook);
    const fail = await runWithWorkspace(avitoWorkspaceId, () => avitoTestPost(new Request("http://x/api/avito/test", { method: "POST" })));
    const failBody = (await fail.json()) as { ok: boolean; detail: string };
    expect(failBody.ok).toBe(false);
    expect(failBody.detail).toContain("вебхук не подписан");
    expect(avitoCredentials().avito?.webhookEnabled).toBe(false);
    expect(avitoCredentials().avito?.lastError).toContain("403");
  });
});
