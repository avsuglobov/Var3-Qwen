import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-messenger-"));

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { SNAPSHOT_VERSION } from "@/lib/api/local-adapter";
import { SEED_DATA } from "@/lib/mock-data/seed";
import type { MessengerBlock, MessengerChannel } from "@/lib/integrations/types";
import { parseMessengerUpdates, sendMessengerMessage, messengerSecretMatches, replyApprovalMode } from "@/lib/server/messenger";
import { writeCredentials, writeMessengerBlock, readMessengerBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { createWorkspace } from "@/lib/server/workspaces";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { POST as messengerHookPost } from "@/app/api/hook/messenger/[workspaceId]/[channelId]/route";
import { GET as messengerConfigGet, PUT as messengerConfigPut } from "@/app/api/messenger/config/route";
import { POST as messengerReplyPost } from "@/app/api/messenger/conversations/[id]/reply/route";

vi.mock("@/lib/server/workspaces", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/workspaces")>();
  return {
    ...actual,
    // Explicit named-workspace fixture for handler tests; production uses the PostgreSQL resolver.
    resolveMappedTenantWorkspace: async (workspaceId: string) =>
      workspaceId !== "default" && /^[A-Za-z0-9-]{1,64}$/.test(workspaceId) ? workspaceId : null,
    resolveMappedTenantIdentity: async (workspaceId: string) =>
      workspaceId !== "default" && /^[A-Za-z0-9-]{1,64}$/.test(workspaceId) ? { workspaceId, tenantId: "" } : null
  };
});

/**
 * Волна 2, Шаг 6: адаптер агрегаторов мессенджеров (Wazzup24 / Green-API / Salebot) для
 * WhatsApp/VK/Max. Нормализация вебхуков провайдеров, секрет вебхука (timing-safe), дедуп
 * message-id, приём сообщения в CRM (диалог + автолид + resolveRouting канала messenger),
 * исходящая отправка через провайдера и правила одобрения ответов ИИ из «Диалогов».
 * Сеть не используется: fetch-заглушки, как в тестах telegram/mail.
 */

const SECRET = "whk-testsecret123456";
let hookWorkspaceId = "";

function channel(over: Partial<MessengerChannel> = {}): MessengerChannel {
  return { id: "ms1", name: "WhatsApp продажи", provider: "wazzup24", apiKey: "apitoken123", channelId: "12345", webhookSecret: SECRET, createdAt: Date.now(), ...over };
}

function block(channels: MessengerChannel[], dedup: MessengerBlock["dedup"] = {}): MessengerBlock {
  return { channels, ...(Object.keys(dedup).length ? { dedup } : {}) };
}

beforeEach(async () => {
  getServerStore().setFaults({ fail: false, latencyMs: 0 });
  await getServerStore().api.data.reset();
  await getServerStore().api.data.importJSON(JSON.stringify({ version: SNAPSHOT_VERSION, ...SEED_DATA }));
  hookWorkspaceId = (await createWorkspace("Messenger webhook fixture")).id;
  // Routing fixture targets ag-support; create it in the same Workspace as the webhook.
  const supportSeed = SEED_DATA.AGENTS.find((agent) => agent.id === "ag-sales");
  if (!supportSeed) throw new Error("Messenger test seed agent ag-sales is missing");
  await runWithWorkspace(hookWorkspaceId, () => getServerStore().api.agents.create({ ...supportSeed, id: "ag-support", name: "Поддержка" }));
  writeCredentials({ version: 1, credentials: {} });
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const hookPost = (workspaceId: string, channelId: string, body: unknown, headers: Record<string, string> = {}, query = ""): Promise<Response> =>
  messengerHookPost(
    new Request(`http://x/api/hook/messenger/${workspaceId}/${channelId}${query}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }),
    { params: Promise.resolve({ workspaceId, channelId }) }
  );

describe("волна 2, шаг 6: нормализация вебхуков провайдеров", () => {
  it("Wazzup24: массив сообщений и одиночный объект; канал CRM из префикса chatId", () => {
    const arr = parseMessengerUpdates("wazzup24", [
      { messageId: "m1", chatId: "whatsapp/79991234567", senderName: "Иван", text: "Здравствуйте" },
      { messageId: "m2", chatId: "vk/4455", senderName: "Пётр", text: "Есть вопрос" }
    ]);
    expect(arr).toHaveLength(2);
    expect(arr[0]).toMatchObject({ chatKey: "whatsapp/79991234567", fromName: "Иван", text: "Здравствуйте", messageId: "m1", leadChannel: "whatsapp" });
    expect(arr[1]?.leadChannel).toBe("vk");
    const single = parseMessengerUpdates("wazzup24", { messageId: "m3", chatId: "max/999", text: "привет" });
    expect(single[0]?.leadChannel).toBe("max");
    expect(parseMessengerUpdates("wazzup24", { chatId: "unknown/1", text: "x" })[0]?.leadChannel).toBe("whatsapp");
  });

  it("Green-API: только incomingMessageReceived, текст из textMessageData/extendedTextMessageData", () => {
    const ok = parseMessengerUpdates("green-api", {
      typeWebhook: "incomingMessageReceived",
      idMessage: "g1",
      senderData: { chatId: "79991234567@c.us", senderName: "Мария" },
      messageData: { textMessageData: { text: "Добрый день" } }
    });
    expect(ok[0]).toMatchObject({ chatKey: "79991234567@c.us", fromName: "Мария", text: "Добрый день", messageId: "g1", leadChannel: "whatsapp" });
    const ext = parseMessengerUpdates("green-api", {
      typeWebhook: "incomingMessageReceived",
      idMessage: "g2",
      senderData: { chatId: "79991234567@c.us" },
      messageData: { extendedTextMessageData: { text: "ссылка" } }
    });
    expect(ext[0]?.text).toBe("ссылка");
    expect(parseMessengerUpdates("green-api", { typeWebhook: "stateInstanceChanged" })).toEqual([]);
    expect(parseMessengerUpdates("green-api", { typeWebhook: "incomingMessageReceived", senderData: {} })).toEqual([]);
  });

  it("Salebot: chat_id + message (строка или объект), client.name", () => {
    const obj = parseMessengerUpdates("salebot", { message_id: "s1", chat_id: "sb-777", message: { text: "Хочу заказать" }, client: { name: "Ольга" } });
    expect(obj[0]).toMatchObject({ chatKey: "sb-777", fromName: "Ольга", text: "Хочу заказать", messageId: "s1", leadChannel: "max" });
    const str = parseMessengerUpdates("salebot", { chat_id: "sb-778", message: "Просто текст" });
    expect(str[0]?.text).toBe("Просто текст");
    expect(parseMessengerUpdates("salebot", {})).toEqual([]);
  });

  it("секрет вебхука сравнивается timing-safe", () => {
    expect(messengerSecretMatches(SECRET, SECRET)).toBe(true);
    expect(messengerSecretMatches("whk-testsecret123457", SECRET)).toBe(false);
    expect(messengerSecretMatches(null, SECRET)).toBe(false);
    expect(messengerSecretMatches("", SECRET)).toBe(false);
  });
});

describe("волна 2, шаг 6: вебхук /api/hook/messenger/<ws>/<channel>", () => {
  it("некорректный workspace и неизвестный канал — 404; выключенный — 409", async () => {
    runWithWorkspace(hookWorkspaceId, () => writeMessengerBlock(block([channel()])));
    expect((await hookPost("bad_ws!", "ms1", {})).status).toBe(404);
    expect((await hookPost(hookWorkspaceId, "ms-none", {}, { "x-messenger-secret": SECRET })).status).toBe(404);
    runWithWorkspace(hookWorkspaceId, () => writeMessengerBlock(block([channel({ id: "ms2", enabled: false })])));
    expect((await hookPost(hookWorkspaceId, "ms2", {}, { "x-messenger-secret": SECRET })).status).toBe(409);
  });

  it("неверный/отсутствующий секрет — 401; секрет в query принимается; не-JSON — 400", async () => {
    runWithWorkspace(hookWorkspaceId, () => writeMessengerBlock(block([channel()])));
    expect((await hookPost(hookWorkspaceId, "ms1", {}, { "x-messenger-secret": "wrong" })).status).toBe(401);
    expect((await hookPost(hookWorkspaceId, "ms1", {})).status).toBe(401);
    expect((await hookPost(hookWorkspaceId, "ms1", {}, {}, "?secret=wrong")).status).toBe(401);
    const res = await messengerHookPost(
      new Request("http://x/api/hook/messenger/" + hookWorkspaceId + "/ms1?secret=" + SECRET, { method: "POST", body: "не json", headers: { "content-type": "text/plain" } }),
      { params: Promise.resolve({ workspaceId: hookWorkspaceId, channelId: "ms1" }) }
    );
    expect(res.status).toBe(400);
  });

  it("Wazzup24-сообщение: диалог (канал whatsapp) + автолид + правило маршрутизации messenger; дедуп повторной доставки", async () => {
    runWithWorkspace(hookWorkspaceId, () => writeMessengerBlock(block([channel()])));
    // Правило: канал messenger + accountId ms1 → поддержка.
    const { writeRoutingBlock } = await import("@/lib/server/secrets");
    runWithWorkspace(hookWorkspaceId, () => writeRoutingBlock({ rules: [{ id: "rr-m", channel: "messenger", accountId: "ms1", keywords: [], agentId: "ag-support" }] }));

    const res = await hookPost(hookWorkspaceId, "ms1", [{ messageId: "m1", chatId: "whatsapp/79991234567", senderName: "Иван Иванов", text: "Здравствуйте, хочу тариф" }], { "x-messenger-secret": SECRET });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; accepted: number; skipped: number };
    expect(body).toMatchObject({ ok: true, accepted: 1, skipped: 0 });

    // Resolve the API facade inside the Workspace: getServerStore().api is bound to
    // the current ALS Workspace when read, so capturing it outside would pin default.
    const conv = (await runWithWorkspace(hookWorkspaceId, () => getServerStore().api.conversations.list())).find((c) => (c.externalId ?? "").startsWith("wazzup24:ms1:"));
    expect(conv?.contactName).toBe("Иван Иванов");
    expect((conv?.externalId ?? "").startsWith("wazzup24:ms1:")).toBe(true);
    expect(conv?.agentId).toBe("ag-support");
    expect(conv?.messages).toHaveLength(1);
    const lead = (await runWithWorkspace(hookWorkspaceId, () => getServerStore().api.leads.list())).find((l) => l.id === conv?.leadId);
    expect(lead?.channel).toBe("whatsapp");
    expect(lead?.agentId).toBe("ag-support");

    // Повторная доставка того же message-id — дедуп, новых диалогов нет.
    const res2 = await hookPost(hookWorkspaceId, "ms1", [{ messageId: "m1", chatId: "whatsapp/79991234567", senderName: "Иван Иванов", text: "Здравствуйте, хочу тариф" }], { "x-messenger-secret": SECRET });
    expect(((await res2.json()) as { accepted: number; skipped: number })).toMatchObject({ accepted: 0, skipped: 1 });
    expect((await runWithWorkspace(hookWorkspaceId, () => getServerStore().api.conversations.list())).filter((c) => (c.externalId ?? "").startsWith("wazzup24:ms1:"))).toHaveLength(1);

    // Новое сообщение того же чата дописывается в тот же диалог; состояние канала фиксируется.
    await hookPost(hookWorkspaceId, "ms1", [{ messageId: "m2", chatId: "whatsapp/79991234567", senderName: "Иван Иванов", text: "И ещё вопрос" }], { "x-messenger-secret": SECRET });
    expect((await runWithWorkspace(hookWorkspaceId, () => getServerStore().api.conversations.get(conv!.id)))?.messages).toHaveLength(2);
    expect(runWithWorkspace(hookWorkspaceId, () => readMessengerBlock())?.channels[0]?.lastOkAt).toBeTruthy();
    expect(runWithWorkspace(hookWorkspaceId, () => readMessengerBlock())?.dedup?.ms1).toContain("m2");
  });

  it("Green-API → whatsapp, Salebot → max; событие без текста пропускается честно", async () => {
    runWithWorkspace(hookWorkspaceId, () => writeMessengerBlock(block([channel({ id: "ms-g", provider: "green-api", name: "WhatsApp Green" }), channel({ id: "ms-s", provider: "salebot", name: "Max Salebot" })])));
    const g = await hookPost(hookWorkspaceId, "ms-g", { typeWebhook: "incomingMessageReceived", idMessage: "g1", senderData: { chatId: "79990001122@c.us", senderName: "Мария" }, messageData: { textMessageData: { text: "Добрый день" } } }, { "x-messenger-secret": SECRET });
    expect(((await g.json()) as { accepted: number }).accepted).toBe(1);
    const s = await hookPost(hookWorkspaceId, "ms-s", { message_id: "s1", chat_id: "sb-777", message: { text: "Заявка" }, client: { name: "Ольга" } }, { "x-messenger-secret": SECRET });
    expect(((await s.json()) as { accepted: number }).accepted).toBe(1);
    const empty = await hookPost(hookWorkspaceId, "ms-g", { typeWebhook: "stateInstanceChanged" }, { "x-messenger-secret": SECRET });
    expect(((await empty.json()) as { accepted: number; skipped: number })).toMatchObject({ accepted: 0, skipped: 0 });
    const convs = await runWithWorkspace(hookWorkspaceId, () => getServerStore().api.conversations.list());
    expect(convs.find((c) => c.channel === "whatsapp")?.channel).toBe("whatsapp");
    expect(convs.find((c) => c.channel === "max")?.channel).toBe("max");
  });
});

describe("волна 2, шаг 6: исходящая отправка sendMessengerMessage", () => {
  it("Wazzup24: Bearer-ключ, chatType/chatId из chatKey; Green-API: instanceId в URL; Salebot: token+project в теле", async () => {
    const fetchMock: Mock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await sendMessengerMessage(channel(), "whatsapp/79991234567", "Привет!", fetchMock as unknown as typeof fetch);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url1, init1] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url1).toBe("https://api.wazzup24.com/v3/messages");
    expect((init1.headers as Record<string, string>).authorization).toBe("Bearer apitoken123");
    expect(JSON.parse(String(init1.body))).toEqual({ chatType: "whatsapp", chatId: "79991234567", text: "Привет!" });

    fetchMock.mockClear();
    await sendMessengerMessage(channel({ id: "ms-g", provider: "green-api", apiKey: "idtoken", channelId: "9999" }), "79991234567@c.us", "Ответ", fetchMock as unknown as typeof fetch);
    const [url2, init2] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url2).toBe("https://api.green-api.com/waInstance9999/sendMessage/idtoken");
    expect(JSON.parse(String(init2.body))).toEqual({ chatId: "79991234567@c.us", message: "Ответ" });

    fetchMock.mockClear();
    await sendMessengerMessage(channel({ id: "ms-s", provider: "salebot", apiKey: "sbtoken", channelId: "proj1" }), "sb-777", "Ответ", fetchMock as unknown as typeof fetch);
    const [url3, init3] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url3).toBe("https://salebot.pro/api/message_add");
    expect(JSON.parse(String(init3.body))).toMatchObject({ access_token: "sbtoken", project_id: "proj1", chat_id: "sb-777", message: "Ответ" });
  });

  it("ошибка провайдера и сеть — честный ok:false с причиной", async () => {
    const bad = await sendMessengerMessage(channel(), "whatsapp/7999", "текст", vi.fn(async () => new Response("denied", { status: 403 })) as unknown as typeof fetch);
    expect(bad).toMatchObject({ ok: false, status: 403 });
    expect(bad.detail).toContain("403");
    const net = await sendMessengerMessage(channel(), "whatsapp/7999", "текст", vi.fn(async () => {
      throw new Error("connect ECONNREFUSED");
    }) as unknown as typeof fetch);
    expect(net).toMatchObject({ ok: false, status: null });
    expect(net.detail).toContain("недоступен");
  });
});

describe("волна 2, шаг 6: ответы из «Диалогов» (/api/messenger/conversations/<id>/reply)", () => {
  async function boundConversation(): Promise<string> {
    return getServerStore().api.conversations.create({
      id: "conv-ms1",
      contactName: "Иван",
      channel: "whatsapp",
      agentId: "ag-sales",
      mode: "ai",
      lastPreview: "Вопрос",
      lastTime: "10:00",
      messages: [{ from: "client", text: "Вопрос клиента" }],
      context: { who: "Иван", channel: "Мессенджер wazzup24", history: "", nextStep: "", files: 0 },
      externalId: "wazzup24:ms1:whatsapp/79991234567"
    }).then((c) => c.id);
  }

  function okFetch(): typeof fetch {
    return vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })) as unknown as typeof fetch;
  }

  it("ответ менеджера отправляется провайдеру и дописывается с пометкой; состояние канала — ok", async () => {
    writeMessengerBlock(block([channel()]));
    const id = await boundConversation();
    vi.stubGlobal("fetch", okFetch());
    const res = await messengerReplyPost(
      new Request("http://x/api/messenger/conversations/conv-ms1/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "Отвечаем!", source: "human" }) }),
      { params: Promise.resolve({ id }) }
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sent: boolean; conversation: { messages: Array<{ from: string; note?: string | null }> } };
    expect(body.sent).toBe(true);
    const last = body.conversation.messages.at(-1);
    expect(last?.from).toBe("human");
    expect(last?.note).toBe("Отправлено менеджером");
    expect(readMessengerBlock()?.channels[0]?.lastOkAt).toBeTruthy();
  });

  it("сбой провайдера — 502, реплика с пометкой «Не доставлено», lastError в канале", async () => {
    writeMessengerBlock(block([channel()]));
    const id = await boundConversation();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })) as unknown as typeof fetch);
    const res = await messengerReplyPost(
      new Request("http://x/api/messenger/conversations/conv-ms1/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "Ответ", source: "human" }) }),
      { params: Promise.resolve({ id }) }
    );
    expect(res.status).toBe(502);
    const body = (await res.json()) as { conversation: { messages: Array<{ note?: string | null }> } };
    expect(body.conversation.messages.at(-1)?.note ?? "").toContain("Не доставлено");
    expect(readMessengerBlock()?.channels[0]?.lastError?.message).toContain("500");
  });

  it("ответ ИИ: правило «Ответ клиенту» auto — уходит сразу; без правила (дефолт approve) — черновик без отправки", async () => {
    writeMessengerBlock(block([channel()]));
    const id = await boundConversation();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

    await getServerStore().api.agents.update("ag-sales", { approvals: [{ action: "Ответ клиенту", mode: "auto", note: "" }] });
    const auto = await messengerReplyPost(
      new Request("http://x/api/messenger/conversations/conv-ms1/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "Автоответ", source: "ai" }) }),
      { params: Promise.resolve({ id }) }
    );
    expect(((await auto.json()) as { sent: boolean }).sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await getServerStore().api.agents.update("ag-sales", { approvals: [{ action: "Ответ клиенту", mode: "approve", note: "" }] });
    fetchMock.mockClear();
    const held = await messengerReplyPost(
      new Request("http://x/api/messenger/conversations/conv-ms1/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "Черновик ИИ", source: "ai" }) }),
      { params: Promise.resolve({ id }) }
    );
    const heldBody = (await held.json()) as { sent: boolean; heldForApproval?: boolean; conversation: { messages: Array<{ text: string; note?: string | null }> } };
    expect(heldBody.sent).toBe(false);
    expect(heldBody.heldForApproval).toBe(true);
    expect(heldBody.conversation.messages.at(-1)?.note).toBe("Черновик ИИ — ожидает одобрения менеджера");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("одобрение черновика (approve) отправляет его текст без дублей в ленте", async () => {
    writeMessengerBlock(block([channel()]));
    const id = await boundConversation();
    await getServerStore().api.conversations.update(id, {
      messages: [{ from: "client", text: "Вопрос" }, { from: "ai", text: "Черновик ИИ", note: "Черновик ИИ — ожидает одобрения менеджера" }]
    });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
    const res = await messengerReplyPost(
      new Request("http://x/api/messenger/conversations/conv-ms1/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ approve: true }) }),
      { params: Promise.resolve({ id }) }
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sent: boolean; conversation: { messages: Array<{ text: string; note?: string | null }> } };
    expect(body.sent).toBe(true);
    expect(body.conversation.messages).toHaveLength(2);
    expect(body.conversation.messages.at(-1)?.note).toBe("Одобрено менеджером — отправлено провайдеру");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Черновика больше нет — повторное одобрение честно отклоняется.
    const again = await messengerReplyPost(
      new Request("http://x/api/messenger/conversations/conv-ms1/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ approve: true }) }),
      { params: Promise.resolve({ id }) }
    );
    expect(again.status).toBe(400);
  });

  it("диалог без привязки к настроенному мессенджеру — честная 400; GET конфигурации показывает маски", async () => {
    writeMessengerBlock(block([channel()]));
    const unbound = await getServerStore().api.conversations.create({
      id: "conv-tg",
      contactName: "Из Telegram",
      channel: "telegram",
      agentId: "ag-sales",
      mode: "ai",
      lastPreview: "",
      lastTime: "",
      messages: [{ from: "client", text: "привет" }],
      context: { who: "", channel: "", history: "", nextStep: "", files: 0 }
    });
    const res = await messengerReplyPost(
      new Request("http://x/api/messenger/conversations/conv-tg/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "x", source: "human" }) }),
      { params: Promise.resolve({ id: unbound.id }) }
    );
    expect(res.status).toBe(400);

    await messengerConfigPut(new Request("http://x", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ channels: [{ name: "WhatsApp Green", provider: "green-api", apiKey: "idtoken", channelId: "9999" }] }) }));
    const cfg = await messengerConfigGet(new Request("http://x"));
    const cfgBody = (await cfg.json()) as { workspaceId: string; channels: Array<{ apiKeyMask: string; channelIdMask: string; webhookSecret?: string }> };
    expect(cfgBody.workspaceId).toBe("default");
    expect(cfgBody.channels[0]?.apiKeyMask).toBeTruthy();
    expect(cfgBody.channels[0]?.apiKeyMask).not.toBe("idtoken");
    expect(JSON.stringify(cfgBody)).not.toContain("idtoken");
  });

  it("replyApprovalMode: правило «Ответ клиенту» или дефолт approve", () => {
    expect(replyApprovalMode({ approvals: [{ action: "Ответ клиенту", mode: "auto" }] })).toBe("auto");
    expect(replyApprovalMode({ approvals: [{ action: "Другое", mode: "auto" }] })).toBe("approve");
    expect(replyApprovalMode(null)).toBe("approve");
  });
});
