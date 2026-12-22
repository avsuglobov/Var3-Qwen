import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-vk-"));

import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as vkWebhookPost } from "@/app/api/webhooks/vk/[workspaceId]/route";
import { PUT as vkConfigPut, GET as vkConfigGet } from "@/app/api/vk/config/route";
import { POST as vkTestPost } from "@/app/api/vk/test/route";
import { vkSplitMessage, vkSendMessage, vkExternalId } from "@/lib/server/vk/api";
import { handleVkCallback, vkSecretMatches, parseVkCallback, vkEventSeen, vkRememberEvent, vkEventDedupKey, vkLargestPhotoSize } from "@/lib/server/vk/handle";
import { writeCredentials, readCredentials } from "@/lib/server/secrets";
import { createWorkspace } from "@/lib/server/workspaces";
import { enterWorkspaceContext, runWithWorkspace } from "@/lib/server/workspaces/context";
import { getServerStore } from "@/lib/server/store";
import { createDialogCsatRequest, listCsatRequests, resendConversationCsatRequest } from "@/lib/server/csat";
import type { VkBlock } from "@/lib/integrations/types";

// Direct handler/service tests must execute in the same named Workspace as their fixtures.
const writeVkCredentialsInWorkspace = (...args: Parameters<typeof writeCredentials>) =>
  runWithWorkspace(webhookWorkspaceId, () => writeCredentials(...args));
const listCsatRequestsInWorkspace = () => runWithWorkspace(webhookWorkspaceId, () => listCsatRequests());
const handleVkCallbackInWorkspace = (...args: Parameters<typeof handleVkCallback>) =>
  runWithWorkspace(webhookWorkspaceId, () => handleVkCallback(...args));
const createDialogCsatRequestInWorkspace = (...args: Parameters<typeof createDialogCsatRequest>) =>
  runWithWorkspace(webhookWorkspaceId, () => createDialogCsatRequest(...args));
const resendConversationCsatRequestInWorkspace = (...args: Parameters<typeof resendConversationCsatRequest>) =>
  runWithWorkspace(webhookWorkspaceId, () => resendConversationCsatRequest(...args));

vi.mock("@/lib/server/workspaces", async (importOriginal) => {
  const { withApprovedPublicRouteFixture } = await import("./helpers/public-route-tenant-fixture");
  return withApprovedPublicRouteFixture(importOriginal);
});

/**
 * Волна 5, Шаг 20: канал ВКонтакте — Callback API сообщества.
 *  — confirmation: строка подтверждения сервера plain text 200 OK; неверный секрет — 401;
 *  — secretKey: timing-safe сравнение поля secret тела; без секрета — 401;
 *  — мгновенный «ok» на message_new/message_event, дедуп «group_id:event_id» (ретрай не дублирует);
 *  — message_new: users.get с кэшем имён, фото (максимальный размер), doc (PDF/TXT),
 *    audio_message → STT-шлюз transcribeAudio (лимиты 120 с / 5 МБ до скачивания);
 *  — message_event: CSAT inline-клавиатуры (payload «csat:<token>:<score>») → оценка,
 *    sendMessageEventAnswer «Спасибо за оценку!» и подтверждение в чат;
 *  — исходящие: messages.send с разбиением > 4000 символов;
 *  — изоляция workspaceId: секреты и диалоги строго своего воркспейса.
 */

let webhookWorkspaceId = "ws-vk-test";

const VK: VkBlock = {
  groupId: "210345678",
  accessToken: "vk1.a.token",
  confirmationCode: "e1f2a3b4c5d6",
  secretKey: "super-secret-key",
  apiVersion: "5.199"
};

const json = (body: unknown, method = "PUT"): Request =>
  new Request("http://x/api/vk/config", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const vkPost = (body: unknown, workspaceId = webhookWorkspaceId): Request =>
  new Request(`http://x/api/webhooks/vk/${workspaceId}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** POST маршрута вебхука с подстановкой params (как вызывает Next.js). */
const hookPost = (req: Request, workspaceId = webhookWorkspaceId): Promise<Response> => vkWebhookPost(req, { params: Promise.resolve({ workspaceId }) });

/** Сборный fetch: api.vk.com методы + скачивание медиа + STT-провайдер; calls — список URL. */
function routerFetch(routes: Array<{ match: RegExp; reply: (url: string, req: Request) => Response | Promise<Response> }>): typeof fetch & { calls: string[] } {
  const calls: string[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = init !== undefined ? new Request(input, init) : new Request(input);
    const url = String(input);
    calls.push(url);
    const route = routes.find((r) => r.match.test(url));
    if (!route) return new Response(JSON.stringify({ error: { error_code: 15, error_msg: "no route in test" } }), { status: 200 });
    return route.reply(url, req);
  });
  (impl as unknown as { calls: string[] }).calls = calls;
  return impl as unknown as typeof fetch & { calls: string[] };
}

/** message_new: пользователь 100, peer 200000001, текст; опциональные вложения. */
const messageNew = (extra: Record<string, unknown> = {}, secret = VK.secretKey): Record<string, unknown> => ({
  type: "message_new",
  group_id: 210345678,
  event_id: "evt-1",
  secret,
  object: {
    message: { id: 101, conversation_message_id: 55, date: 1765500000, peer_id: 200000001, from_id: 100, text: "Здравствуйте, хочу записаться", attachments: [] },
    client_info: {},
    ...extra
  }
});

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.reset();
  writeCredentials({ version: 1, credentials: {} });
  webhookWorkspaceId = (await createWorkspace("VK webhook fixture")).id;
  enterWorkspaceContext(webhookWorkspaceId, { userId: "vk-test-owner", role: "admin", tenantId: "00000000-0000-4000-8000-000000000020", tenantRole: "tenant_admin" });
  await runWithWorkspace(webhookWorkspaceId, () => writeCredentials({ version: 1, credentials: {}, vk: VK } as never));
  vi.unstubAllGlobals();
});

describe("волна 5, шаг 20: протокол вебхука (confirmation / secret / дедуп)", () => {
  it("confirmation: строка подтверждения воркспейса — plain text 200 OK", async () => {
    runWithWorkspace(webhookWorkspaceId, () => writeCredentials({ version: 1, credentials: {}, vk: VK } as never));
    const res = await hookPost(vkPost({ type: "confirmation", group_id: 210345678, secret: VK.secretKey }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(await res.text()).toBe(VK.confirmationCode);
  });

  it("secretKey: неверный или отсутствующий секрет — 401 (timing-safe сравнение)", async () => {
    runWithWorkspace(webhookWorkspaceId, () => writeCredentials({ version: 1, credentials: {}, vk: VK } as never));
    expect(vkSecretMatches(VK.secretKey, VK.secretKey)).toBe(true);
    expect(vkSecretMatches("not-the-secret", VK.secretKey)).toBe(false);
    expect(vkSecretMatches(null, VK.secretKey)).toBe(false);
    const wrong = await hookPost(vkPost(messageNew({}, "wrong-secret")));
    expect(wrong.status).toBe(401);
    const missing = await hookPost(vkPost({ ...messageNew({}), secret: undefined }));
    expect(missing.status).toBe(401);
  });

  it("message_new: мгновенный «ok», сообщение уходит в диалоги в фоне; дедуп event_id не создаёт дубль", async () => {
    runWithWorkspace(webhookWorkspaceId, () => writeCredentials({ version: 1, credentials: {}, vk: VK } as never));
    const fetchImpl = routerFetch([
      { match: /users\.get/, reply: () => Response.json({ response: [{ id: 100, first_name: "Анна", last_name: "Петрова" }] }) }
    ]);
    vi.stubGlobal("fetch", fetchImpl);
    const res = await hookPost(vkPost(messageNew()));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ok");
    await vi.waitFor(async () => {
      const conversations = await runWithWorkspace(webhookWorkspaceId, () => getServerStore().api.conversations.list());
      expect(conversations).toHaveLength(1);
    }, { timeout: 3000, interval: 50 });
    const conv = (await runWithWorkspace(webhookWorkspaceId, () => getServerStore().api.conversations.list()))[0]!;
    expect(conv.channel).toBe("vk");
    expect(conv.externalId).toBe(vkExternalId("210345678", "200000001"));
    expect(conv.contactName).toBe("Анна Петрова");
    // Повторная доставка того же event_id: «ok», но обработки нет (дубль не создаётся)
    const retry = await hookPost(vkPost(messageNew()));
    expect(await retry.text()).toBe("ok");
    await new Promise((r) => setTimeout(r, 120));
    expect((await runWithWorkspace(webhookWorkspaceId, () => getServerStore().api.conversations.list())).length).toBe(1);
    expect((await runWithWorkspace(webhookWorkspaceId, () => getServerStore().api.leads.list()))).toHaveLength(1);
    // Ключ дедупа зафиксирован в блоке vk (последние 200)
    const block = runWithWorkspace(webhookWorkspaceId, () => readCredentials()).vk!;
    expect(vkEventSeen(block, vkEventDedupKey(parseVkCallback(messageNew())!))).toBe(true);
    expect(block.seenEvents).toContain("210345678:evt-1");
    expect(vkRememberEvent(block, "210345678:evt-x").seenEvents).toContain("210345678:evt-x");
  });

  it("не-JSON и другие типы событий: не-JSON — 400, wall_post — молча «ok»", async () => {
    runWithWorkspace(webhookWorkspaceId, () => writeCredentials({ version: 1, credentials: {}, vk: VK } as never));
    const bad = new Request("http://x/api/webhooks/vk/" + webhookWorkspaceId, { method: "POST", body: "not json" });
    expect((await hookPost(bad)).status).toBe(400);
    const wall = await hookPost(vkPost({ type: "wall_post", group_id: 210345678, event_id: "evt-9", secret: VK.secretKey, object: {} }));
    expect(await wall.text()).toBe("ok");
  });
});

describe("волна 5, шаг 20: message_new — мультимодальность и STT", () => {
  it("фото: выбирается максимальный размер из sizes и передаётся в диалог (вложение с данными)", async () => {
    runWithWorkspace(webhookWorkspaceId, () => writeCredentials({ version: 1, credentials: {}, vk: VK } as never));
    const bytes = Buffer.from("fake-jpeg-bytes");
    const fetchImpl = routerFetch([
      { match: /users\.get/, reply: () => Response.json({ response: [{ id: 100, first_name: "Анна", last_name: "Петрова" }] }) },
      { match: /photo-big/, reply: () => new Response(new Uint8Array(bytes), { headers: { "content-type": "image/jpeg" } }) },
      { match: /photo-small/, reply: () => new Response(new Uint8Array(Buffer.from("tiny")), { status: 200 }) }
    ]);
    vi.stubGlobal("fetch", fetchImpl);
    const outcome = await handleVkCallbackInWorkspace(
      parseVkCallback(
        messageNew({
          message: {
            id: 102,
            conversation_message_id: 56,
            date: 1765500000,
            peer_id: 200000001,
            from_id: 100,
            text: "",
            attachments: [
              {
                type: "photo",
                photo: {
                  sizes: [
                    { url: "https://vk.com/photo-small", width: 130, height: 87, type: "s" },
                    { url: "https://vk.com/photo-big", width: 2560, height: 1707, type: "w" },
                    { url: "https://vk.com/photo-small", width: 807, height: 538, type: "x" }
                  ]
                }
              }
            ]
          }
        })
      )!
    );
    expect(outcome.ingested).not.toBeNull();
    expect(vkLargestPhotoSize([{ width: 1, height: 1 }, { width: 2560, height: 1707 }])?.width).toBe(2560);
    const conv = (await runWithWorkspace(webhookWorkspaceId, () => getServerStore().api.conversations.list()))[0]!;
    expect(conv.messages[0]?.text).toBe("📷 [Фото без текста]");
    const attachment = conv.messages[0]?.attachments?.[0];
    expect(attachment?.mime).toBe("image/jpeg");
    expect(attachment?.size).toBe(bytes.length);
    // Маленький размер не скачивался — только URL максимального
    expect(fetchImpl.calls.some((u) => u.includes("photo-big"))).toBe(true);
    expect(fetchImpl.calls.filter((u) => u.includes("photo-small"))).toHaveLength(0);
  });

  it("audio_message: ссылка link_ogg → STT-шлюз (лимиты соблюдены), текст «🎤 [Голосовое]: …» в диалоге", async () => {
    writeVkCredentialsInWorkspace({ version: 1, credentials: {}, vk: VK, stt: { provider: "whisper", apiKey: "sk-test", baseUrl: "https://stt.example" } } as never);
    const audioBytes = Buffer.from("fake-ogg");
    const fetchImpl = routerFetch([
      { match: /users\.get/, reply: () => Response.json({ response: [{ id: 100, first_name: "Анна", last_name: "Петрова" }] }) },
      { match: /voice-download/, reply: () => new Response(new Uint8Array(audioBytes), { headers: { "content-type": "audio/ogg" } }) },
      { match: /stt\.example/, reply: () => Response.json({ text: "  Подскажите график работы  " }) }
    ]);
    vi.stubGlobal("fetch", fetchImpl);
    const outcome = await handleVkCallbackInWorkspace(
      parseVkCallback(
        messageNew({
          message: {
            id: 103,
            conversation_message_id: 57,
            date: 1765500000,
            peer_id: 200000001,
            from_id: 100,
            text: "",
            attachments: [{ type: "audio_message", audio_message: { link_ogg: "https://vk.com/voice-download", link_mp3: "https://vk.com/voice-mp3", duration: 14, file_size: audioBytes.length } }]
          }
        })
      )!
    );
    expect(outcome.ingested).not.toBeNull();
    const conv = (await runWithWorkspace(webhookWorkspaceId, () => getServerStore().api.conversations.list()))[0]!;
    expect(conv.messages[0]?.text).toBe("🎤 [Голосовое]: Подскажите график работы");
    expect(fetchImpl.calls.some((u) => u.includes("stt.example/v1/audio/transcriptions"))).toBe(true);
    expect(fetchImpl.calls.some((u) => u.includes("voice-download"))).toBe(true);
  });

  it("audio_message сверх лимитов STT: файл не скачивается, клиенту вежливый отказ", async () => {
    writeCredentials({ version: 1, credentials: {}, vk: VK, stt: { provider: "whisper", apiKey: "sk-test", baseUrl: "https://stt.example" } } as never);
    const fetchImpl = routerFetch([
      { match: /users\.get/, reply: () => Response.json({ response: [{ id: 100, first_name: "Анна" }] }) }
    ]);
    vi.stubGlobal("fetch", fetchImpl);
    const outcome = await handleVkCallbackInWorkspace(
      parseVkCallback(
        messageNew({
          message: {
            id: 104,
            conversation_message_id: 58,
            date: 1765500000,
            peer_id: 200000001,
            from_id: 100,
            text: "",
            attachments: [{ type: "audio_message", audio_message: { link_ogg: "https://vk.com/voice-download", duration: 300, file_size: 4_000_000 } }]
          }
        })
      )!
    );
    expect(outcome.ingested).not.toBeNull();
    const conv = (await runWithWorkspace(webhookWorkspaceId, () => getServerStore().api.conversations.list()))[0]!;
    expect(conv.messages[0]?.text).toContain("🎤 [Голосовое]: не распознано");
    expect(fetchImpl.calls.some((u) => u.includes("voice-download"))).toBe(false);
    expect(fetchImpl.calls.some((u) => u.includes("stt.example"))).toBe(false);
  });

  it("users.get кэшируется в метаданных блока vk: два сообщения — один вызов API имён", async () => {
    runWithWorkspace(webhookWorkspaceId, () => writeCredentials({ version: 1, credentials: {}, vk: VK } as never));
    const fetchImpl = routerFetch([
      { match: /users\.get/, reply: () => Response.json({ response: [{ id: 100, first_name: "Анна", last_name: "Петрова" }] }) }
    ]);
    vi.stubGlobal("fetch", fetchImpl);
    await handleVkCallbackInWorkspace(parseVkCallback(messageNew({ object: { message: { id: 105, conversation_message_id: 59, date: 1765500000, peer_id: 200000001, from_id: 100, text: "первое", attachments: [] } } }))!);
    await handleVkCallbackInWorkspace(parseVkCallback(messageNew({ event_id: "evt-2", object: { message: { id: 106, conversation_message_id: 60, date: 1765500001, peer_id: 200000001, from_id: 100, text: "второе", attachments: [] } } }))!);
    await vi.waitFor(async () => {
      expect((await runWithWorkspace(webhookWorkspaceId, () => getServerStore().api.conversations.list()))[0]?.messages.length).toBeGreaterThanOrEqual(2);
    }, { timeout: 3000, interval: 50 });
    expect(fetchImpl.calls.filter((u) => u.includes("users.get"))).toHaveLength(1);
    expect(runWithWorkspace(webhookWorkspaceId, () => readCredentials()).vk?.userCache?.["100"]).toBe("Анна Петрова");
  });
});

describe("волна 5, шаг 20: исходящие и CSAT", () => {
  it("vkSendMessage: разбиение длинного сообщения (> 4000 символов) на части с одной клавиатурой в конце", async () => {
    const fetchImpl = routerFetch([{ match: /messages\.send/, reply: () => Response.json({ response: 1 }) }]);
    const long = "строка\n".repeat(1200); // > 4000 символов
    expect(vkSplitMessage("короткий текст")).toHaveLength(1);
    const parts = vkSplitMessage(long);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 4000)).toBe(true);
    const result = await vkSendMessage(VK, "200000001", long, { fetchImpl, keyboard: { inline: true, buttons: [[{ action: { type: "callback", label: "5 ★", payload: "csat:t:5" } }]] } });
    expect(result.sent).toBe(parts.length);
    expect(fetchImpl.calls.filter((u) => u.includes("messages.send"))).toHaveLength(parts.length);
  });

  it("закрытие VK-диалога → CSAT-заявка с inline-клавиатурой (callback 1–5); message_event фиксирует оценку", async () => {
    runWithWorkspace(webhookWorkspaceId, () => writeCredentials({ version: 1, credentials: {}, vk: VK } as never));
    const lead = await runWithWorkspace(webhookWorkspaceId, () => getServerStore().api.leads.create({ id: "LD-VK-1", name: "Анна Петрова", channel: "vk", stageId: "new", funnelId: "fn-sales", agentId: "ag-sales", value: null, lastActivity: "12:00", note: "", events: [] }));
    const conversation = await runWithWorkspace(webhookWorkspaceId, () => getServerStore().api.conversations.create({
      id: "conv-vk-1",
      contactName: "Анна Петрова",
      channel: "vk",
      agentId: "ag-sales",
      mode: "ai",
      status: "Обработано",
      lastPreview: "спасибо",
      lastTime: "12:00",
      messages: [{ from: "client", text: "спасибо, всё устроило", date: "2026-12-12" }],
      context: { who: "Анна Петрова", channel: "ВКонтакте", history: "", nextStep: "", files: 0 },
      externalId: vkExternalId("210345678", "200000001"),
      leadId: lead.id
    }));
    const fetchImpl = routerFetch([{ match: /messages\.send/, reply: () => Response.json({ response: 1 }) }]);
    const request = await createDialogCsatRequestInWorkspace(conversation, "https://aiws.example", { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(request).not.toBeNull();
    expect(request?.channel).toBe("vk");
    expect(fetchImpl.calls.some((u) => u.includes("messages.send"))).toBe(true);
    // message_event: нажатие callback-кнопки «4 ★»
    const outcome = await handleVkCallbackInWorkspace({
      type: "message_event",
      group_id: 210345678,
      event_id: "evt-csat-1",
      object: { user_id: 100, peer_id: 200000001, event_id: "btn-1", payload: `csat:${request!.token}:4` }
    }, { fetchImpl });
    expect(outcome.csatScore).toBe(4);
    expect(listCsatRequestsInWorkspace().find((r) => r.token === request!.token)?.score).toBe(4);
    // sendMessageEventAnswer «Спасибо за оценку!» + подтверждение в чат
    expect(fetchImpl.calls.some((u) => u.includes("sendMessageEventAnswer"))).toBe(true);
    const sendCount = fetchImpl.calls.filter((u) => u.includes("messages.send")).length;
    expect(sendCount).toBeGreaterThanOrEqual(2);
  });

  it("повторный запрос оценки VK-диалога: клавиатура отправляется заново, кулдаун и 409 работают", async () => {
    runWithWorkspace(webhookWorkspaceId, () => writeCredentials({ version: 1, credentials: {}, vk: VK } as never));
    const conversation = await runWithWorkspace(webhookWorkspaceId, () => getServerStore().api.conversations.create({
      id: "conv-vk-2",
      contactName: "Анна Петрова",
      channel: "vk",
      agentId: "ag-sales",
      mode: "ai",
      status: "Обработано",
      lastPreview: "x",
      lastTime: "12:00",
      messages: [{ from: "client", text: "вопрос", date: "2026-12-12" }],
      context: { who: "Анна Петрова", channel: "ВКонтакте", history: "", nextStep: "", files: 0 },
      externalId: vkExternalId("210345678", "200000002")
    }));
    const fetchImpl = routerFetch([{ match: /messages\.send/, reply: () => Response.json({ response: 1 }) }]);
    await createDialogCsatRequestInWorkspace(conversation, "https://aiws.example", { fetchImpl: fetchImpl as unknown as typeof fetch });
    const sendCountAfterCreate = fetchImpl.calls.filter((u) => u.includes("messages.send")).length;
    expect(sendCountAfterCreate).toBe(1);
    // Кулдаун: повтор сразу после создания — честный rate_limit (не чаще раза в час)
    await expect(resendConversationCsatRequestInWorkspace(conversation, "https://aiws.example")).rejects.toMatchObject({ code: "rate_limit" });
    // Час спустя: клавиатура отправляется заново (сообщение «Напоминаем…» + кнопки)
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 61 * 60_000);
    try {
      const resend = await resendConversationCsatRequestInWorkspace(conversation, "https://aiws.example", { fetchImpl: fetchImpl as unknown as typeof fetch });
      expect(resend.resent).toBe(true);
      expect(fetchImpl.calls.filter((u) => u.includes("messages.send")).length).toBe(2);
    } finally {
      vi.useRealTimers();
    }
    // Оценка ставится через message_event (реальный путь) → повторный запрос — 409
    const request = listCsatRequestsInWorkspace().find((r) => r.channel === "vk" && r.conversationId === conversation.id);
    expect(request).toBeTruthy();
    const rated = await handleVkCallbackInWorkspace({ type: "message_event", group_id: 210345678, event_id: "evt-csat-2", object: { user_id: 100, peer_id: 200000002, event_id: "btn-2", payload: `csat:${request!.token}:5` } }, { fetchImpl });
    expect(rated.csatScore).toBe(5);
    await expect(resendConversationCsatRequestInWorkspace(conversation, "https://aiws.example")).rejects.toMatchObject({ code: "duplicate" });
  });
});

describe("волна 5, шаг 20: конфиг, проверка подключения и изоляция workspaceId", () => {
  it("GET/PUT /api/vk/config: маски вместо токена/секрета, URL вебхука воркспейса, аудит", async () => {
    writeCredentials({ version: 1, credentials: {} });
    const missing = await runWithWorkspace(webhookWorkspaceId, () => vkConfigPut(json({ vk: { groupId: "210345678" } })));
    expect(missing.status).toBe(400);
    const put = await runWithWorkspace(webhookWorkspaceId, () => vkConfigPut(json({ vk: { groupId: "210345678", accessToken: "vk1.a.very-secret", confirmationCode: "confirm-code", secretKey: "top-secret", apiVersion: "5.199" } })));
    expect(put.status).toBe(200);
    const body = (await put.json()) as { vk: { accessTokenMask: string; secretKeyMask: string; webhookUrl: string } };
    expect(body.vk.accessTokenMask).not.toContain("very-secret");
    expect(body.vk.secretKeyMask).not.toContain("top-secret");
    expect(body.vk.webhookUrl).toContain("/api/webhooks/vk/");
    const get = await runWithWorkspace(webhookWorkspaceId, () => vkConfigGet(new Request("http://x/api/vk/config")));
    const view = (await get.json()) as { vk: { accessTokenMask: string } };
    expect(view.vk.accessTokenMask).not.toContain("vk1.a.very-secret");
  });

  it("POST /api/vk/test: groups.getById — успех и ошибка; lastError/lastOkAt блока честно", async () => {
    writeVkCredentialsInWorkspace({ version: 1, credentials: {}, vk: VK } as never);
    const ok = routerFetch([{ match: /groups\.getById/, reply: () => Response.json({ response: { groups: [{ id: 210345678, name: "Тестовое сообщество", screen_name: "testclub" }] } }) }]);
    vi.stubGlobal("fetch", ok);
    const good = await runWithWorkspace(webhookWorkspaceId, () => vkTestPost(new Request("http://x/api/vk/test", { method: "POST" })));
    const goodBody = (await good.json()) as { ok: boolean; detail: string };
    expect(goodBody.ok).toBe(true);
    expect(goodBody.detail).toContain("Тестовое сообщество");
    const bad = routerFetch([{ match: /groups\.getById/, reply: () => Response.json({ error: { error_code: 15, error_msg: "Access denied" } }) }]);
    vi.stubGlobal("fetch", bad);
    const fail = await runWithWorkspace(webhookWorkspaceId, () => vkTestPost(new Request("http://x/api/vk/test", { method: "POST" })));
    const failBody = (await fail.json()) as { ok: boolean; detail: string };
    expect(failBody.ok).toBe(false);
    expect(failBody.detail).toContain("Access denied");
    expect(runWithWorkspace(webhookWorkspaceId, () => readCredentials()).vk?.lastError).toContain("Access denied");
  });

  it("изоляция workspaceId: вебхук и конфиг работают в контексте своего воркспейса, default не затронут", async () => {
    const ws = await createWorkspace("Компания ВК");
    const wsId = ws.id;
    await runWithWorkspace(wsId, async () => {
      const res = await vkConfigPut(json({ vk: { groupId: "999000111", accessToken: "ws2-token", confirmationCode: "ws2-confirm", secretKey: "ws2-secret" } }));
      expect(res.status).toBe(200);
      const view = (await (await vkConfigGet(new Request("http://x/api/vk/config"))).json()) as { vk: { webhookUrl: string } };
      expect(view.vk.webhookUrl).toContain(`/api/webhooks/vk/${wsId}`);
      // Вебхук воркспейса: сообщение попадает в диалоги этого workspace
      vi.stubGlobal("fetch", routerFetch([{ match: /users\.get/, reply: () => Response.json({ response: [{ id: 100, first_name: "Игорь" }] }) }]));
      const hook = await hookPost(vkPost(messageNew({}, "ws2-secret"), wsId), wsId);
      expect(await hook.text()).toBe("ok");
    });
    await vi.waitFor(async () => {
      await runWithWorkspace(wsId, async () => {
        expect(await getServerStore().api.conversations.list()).toHaveLength(1);
      });
    }, { timeout: 3000, interval: 50 });
    // В default-воркспейсе от этого сообщения ничего нет, и блока vk нет вне контекста ws
    expect(await runWithWorkspace("default", () => getServerStore().api.conversations.list())).toHaveLength(0);
    expect(runWithWorkspace("default", () => readCredentials()).vk?.accessToken).toBeUndefined();
    // confirmation ws2 возвращает строку подтверждения ws2
    await runWithWorkspace(wsId, async () => {
      const res = await hookPost(vkPost({ type: "confirmation", group_id: 999000111, secret: "ws2-secret" }, wsId), wsId);
      expect(await res.text()).toBe("ws2-confirm");
    });
  });
});
