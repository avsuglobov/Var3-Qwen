import { randomUUID, timingSafeEqual } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import type { MessengerChannel, MessengerProvider } from "@/lib/integrations/types";
import { MESSENGER_CHANNELS, type Conversation, type MessengerLeadChannel } from "@/lib/schemas";
import { resolveRouting } from "@/lib/server/routing";
import { maskSecret, readMessengerBlock, writeMessengerBlock } from "@/lib/server/secrets";
import { checkSttLimits, readSttConfig, transcribeAudio, STT_MAX_BYTES } from "@/lib/stt";
import { emitEvent } from "@/lib/server/events/bus";
import { getServerStore } from "@/lib/server/store";

/**
 * Универсальный адаптер агрегаторов мессенджеров (Волна 2, Шаг 6): Wazzup24 / Green-API /
 * Salebot — каналы WhatsApp / VK / Max. Три зоны ответственности:
 *  — нормализация входящего вебхука провайдера в общий формат (parseMessengerUpdate):
 *    провайдеры шлют разные JSON-структуры, адаптер сводит их к { chatKey, from, text, messageId };
 *  — исходящая отправка (sendMessengerMessage): у каждого провайдера свой endpoint и тело,
 *    fetchImpl инъекцируется в тестах (сеть не используется);
 *  — приём сообщения в CRM (handleMessengerUpdate): диалог CONVERSATIONS (канал whatsapp/vk/max,
 *    внешний ключ — chatKey агрегатора), автолид и маршрутизация resolveRouting (канал messenger).
 *
 * Честность: неизвестный формат события пропускается (не «угадывается»), ошибка отправки —
 * ApiError с причиной провайдера, дедуп по message-id агрегатора защищает от повторной доставки.
 */

/** Каналы CRM, в которые попадают диалоги мессенджеров (общий список со схемами клиента). */
export const MESSENGER_LEAD_CHANNELS = MESSENGER_CHANNELS;

export function isMessengerChannel(channel: string): channel is MessengerLeadChannel {
  return (MESSENGER_CHANNELS as readonly string[]).includes(channel);
}

/** Режим согласования исходящих ответов ИИ: правило «Ответ клиенту» или дефолт approve (пилот ИИ). */
export function replyApprovalMode(agent: { approvals: ReadonlyArray<{ action: string; mode: "auto" | "approve"; note?: string }> } | undefined | null): "auto" | "approve" {
  return agent?.approvals.find((r) => r.action === "Ответ клиенту")?.mode ?? "approve";
}

/** Новый секрет вебхука канала (показывается один раз при создании). */
export function newMessengerWebhookSecret(): string {
  return `whk-${randomUUID().replaceAll("-", "").slice(0, 24)}`;
}

/** Браузерное представление канала: ключи и ID каналов — маски (полные значения не покидают сервер). */
export function channelView(c: MessengerChannel): Record<string, unknown> {
  return {
    id: c.id,
    name: c.name,
    provider: c.provider,
    apiKeyMask: maskSecret(c.apiKey),
    channelIdMask: maskSecret(c.channelId),
    enabled: c.enabled !== false,
    lastError: c.lastError ?? null,
    lastOkAt: c.lastOkAt ?? null
  };
}

/** Новый id канала мессенджера. */
export function newMessengerChannelId(): string {
  return `ms-${randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

/* ------------------------------------------------------------ нормализация вебхуков */

export interface MessengerUpdate {
  /** Ключ чата агрегатора — внешний ключ диалога (Wazzup24 «whatsapp/7999…/…», Green-API «7999…@c.us», Salebot chat_id). */
  chatKey: string;
  /** Имя отправителя (или null — показывается chatKey). */
  fromName: string | null;
  /** Текст сообщения; null — событие без текста (статусы, медиа без подписи). Голосовое после STT получает текст «🎤 [Голосовое]: …». */
  text: string | null;
  /** Message-id агрегатора для дедупа; null — дедуп по тексту невозможен, сообщение принимается. */
  messageId: string | null;
  /** Канал CRM: wazzup24 читает префикс chatId, остальные — фиксированный маппинг. */
  leadChannel: MessengerLeadChannel;
  /** Волна 5 (Шаг 18): URL аудио/голосового (voice/audio) — скачивается и распознаётся STT-шлюзом. */
  audioUrl?: string;
  /** MIME аудио (если провайдер его передал). */
  audioMime?: string | null;
  /** Длительность аудио в секундах (если провайдер её передал) — проверка лимита 120 с до скачивания. */
  audioDurationSec?: number | null;
}

/**
 * Нормализация тела вебхука провайдера. Форматы (по документации провайдеров, 2024):
 *  — Wazzup24: POST с массивом сообщений или { messages: [...] }, элементы
 *    { messageId, chatId: "whatsapp/7999…", senderName?, text? };
 *  — Green-API: { typeWebhook: "incomingMessageReceived", idMessage, senderData: { chatId, senderName },
 *    messageData: { textMessageData: { text } | extendedTextMessageData: { text } } };
 *  — Salebot: { message_id?, chat_id, message?: { text } | text?, client?: { name? } }.
 * Возвращает список апдейтов (Wazzup24 может прислать пачку); событие без текста — не сообщение.
 */
export function parseMessengerUpdates(provider: MessengerProvider, payload: unknown): MessengerUpdate[] {
  const entries: Record<string, unknown>[] = [];
  if (provider === "wazzup24") {
    const list = Array.isArray(payload) ? payload : payload !== null && typeof payload === "object" && Array.isArray((payload as { messages?: unknown }).messages) ? ((payload as { messages: unknown[] }).messages) : [payload];
    for (const e of list) {
      if (e !== null && typeof e === "object") entries.push(e as Record<string, unknown>);
    }
    return entries.map((e) => normalizeWazzup(e)).filter((u): u is MessengerUpdate => u !== null);
  }
  const obj = payload !== null && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  if (provider === "green-api") {
    const u = normalizeGreenApi(obj);
    return u ? [u] : [];
  }
  const u = normalizeSalebot(obj);
  return u ? [u] : [];
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Аудио-ссылка для STT: URL с аудио-расширением (ogg/opus/mp3/m4a/wav) — по документациям провайдеров медиа приходит URI. */
const AUDIO_URL_RE = /^https?:\/\/\S+\.(ogg|oga|opus|mp3|m4a|wav)(\?\S*)?$/i;

function normalizeWazzup(e: Record<string, unknown>): MessengerUpdate | null {
  const chatId = str(e["chatId"]);
  if (!chatId) return null;
  // chatId «whatsapp/79991234567» / «vk/123» / «max/…» — канал CRM из префикса; неизвестный — whatsapp.
  const [prefix, ...rest] = chatId.split("/");
  const known = (MESSENGER_LEAD_CHANNELS as readonly string[]).includes(prefix ?? "");
  const chatKey = rest.length > 0 ? rest.join("/") : chatId;
  const rawContent = str(e["content"]);
  const text = str(e["text"]) ?? rawContent;
  // Волна 5 (Шаг 18): медиа Wazzup24 приходит содержимым-URI — ссылка на аудиофайл (ogg/opus/mp3/m4a/wav)
  // трактуется как голосовое для STT (текстом её показывать бессмысленно).
  const audioUrl = !str(e["text"]) && rawContent && AUDIO_URL_RE.test(rawContent) ? rawContent : undefined;
  return {
    chatKey: `${prefix}/${chatKey}`,
    fromName: str(e["senderName"]),
    text,
    messageId: str(e["messageId"]),
    leadChannel: (known ? prefix : "whatsapp") as MessengerLeadChannel,
    ...(audioUrl ? { audioUrl, audioMime: null, audioDurationSec: null } : {})
  };
}

function normalizeGreenApi(obj: Record<string, unknown>): MessengerUpdate | null {
  if (str(obj["typeWebhook"]) !== "incomingMessageReceived") return null;
  const sender = (obj["senderData"] ?? {}) as Record<string, unknown>;
  const messageData = (obj["messageData"] ?? {}) as Record<string, unknown>;
  const textMsg = (messageData["textMessageData"] ?? {}) as Record<string, unknown>;
  const extMsg = (messageData["extendedTextMessageData"] ?? {}) as Record<string, unknown>;
  const chatId = str(sender["chatId"]);
  if (!chatId) return null;
  // Волна 5 (Шаг 18): голосовое (voiceMessage) и аудио (audioMessage) Green-API — URL медиа
  // из messageData; распознаётся STT-шлюзом (скачивание с таймаутом 10 с, лимиты до сети).
  const type = str(messageData["typeMessage"]);
  if (type === "voiceMessage" || type === "audioMessage") {
    const url = str(messageData["url"]) ?? str(messageData["fileUrl"]);
    if (url) {
      return {
        chatKey: chatId,
        fromName: str(sender["senderName"]),
        text: str(textMsg["text"]) ?? str(extMsg["text"]),
        messageId: str(obj["idMessage"]),
        leadChannel: "whatsapp",
        audioUrl: url,
        audioMime: str(messageData["mimeType"]),
        audioDurationSec: typeof messageData["durationSeconds"] === "number" ? (messageData["durationSeconds"] as number) : null
      };
    }
  }
  return {
    chatKey: chatId,
    fromName: str(sender["senderName"]),
    text: str(textMsg["text"]) ?? str(extMsg["text"]),
    messageId: str(obj["idMessage"]),
    leadChannel: "whatsapp"
  };
}

function normalizeSalebot(obj: Record<string, unknown>): MessengerUpdate | null {
  const chatId = str(obj["chat_id"]);
  if (!chatId) return null;
  const message = obj["message"];
  const msgObj = message !== null && typeof message === "object" ? (message as Record<string, unknown>) : {};
  const text = typeof message === "string" ? str(message) : message !== null && typeof message === "object" ? str(msgObj["text"]) : null;
  const client = (obj["client"] ?? {}) as Record<string, unknown>;
  // Волна 5 (Шаг 18): голосовое Salebot — ссылка на аудио в объекте message (media/file url);
  // если текста нет, а аудио есть — сообщение не пропускается, а распознаётся STT-шлюзом.
  const audioUrl = str(msgObj["media_url"]) ?? str(msgObj["file_url"]) ?? str(msgObj["url"]);
  return {
    chatKey: chatId,
    fromName: str(client["name"]),
    text,
    messageId: str(obj["message_id"]),
    leadChannel: "max",
    ...(audioUrl && AUDIO_URL_RE.test(audioUrl) ? { audioUrl, audioMime: null, audioDurationSec: null } : {})
  };
}

/* ------------------------------------------------------------ исходящая отправка */

export interface MessengerSendOutcome {
  ok: boolean;
  /** HTTP-статус провайдера; null — до ответа не дошло (сеть, таймаут). */
  status: number | null;
  detail: string;
}

/** Один запрос к провайдеру с таймаутом 15 с и честным разбором ошибки. */
async function providerFetch(url: string, init: RequestInit, fetchImpl?: typeof fetch): Promise<{ status: number | null; body: string }> {
  const doFetch = fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await doFetch(url, { ...init, signal: controller.signal });
    const body = await res.text().catch(() => "");
    return { status: res.status, body };
  } catch (e) {
    throw new ApiError("unavailable", `Агрегатор мессенджеров недоступен: ${e instanceof Error ? e.message.slice(0, 160) : "ошибка сети"}`);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Исходящая отправка через провайдера канала. chatKey — внешний ключ диалога (как пришёл во
 * входящем вебхуке). Форматы запроса — по документации провайдеров; факт доставки не
 * выдумывается: ответ провайдера с 2xx — ok, иначе честная ошибка с телом ответа.
 */
export async function sendMessengerMessage(channel: MessengerChannel, chatKey: string, text: string, fetchImpl?: typeof fetch): Promise<MessengerSendOutcome> {
  const textSend = text.slice(0, 4000);
  try {
    if (channel.provider === "wazzup24") {
      // chatKey «whatsapp/7999…» → chatType + chatId (по формату Wazzup24).
      const [type, ...rest] = chatKey.split("/");
      const body = JSON.stringify({ chatType: type || "whatsapp", chatId: rest.join("/") || chatKey, text: textSend });
      const r = await providerFetch(
        "https://api.wazzup24.com/v3/messages",
        { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${channel.apiKey}` }, body },
        fetchImpl
      );
      return { ok: r.status !== null && r.status >= 200 && r.status < 300, status: r.status, detail: r.status !== null && r.status < 300 ? "Отправлено через Wazzup24" : `Wazzup24 ответил ${r.status}: ${r.body.slice(0, 200)}` };
    }
    if (channel.provider === "green-api") {
      const body = JSON.stringify({ chatId: chatKey, message: textSend });
      const r = await providerFetch(
        `https://api.green-api.com/waInstance${encodeURIComponent(channel.channelId)}/sendMessage/${encodeURIComponent(channel.apiKey)}`,
        { method: "POST", headers: { "content-type": "application/json" }, body },
        fetchImpl
      );
      return { ok: r.status !== null && r.status >= 200 && r.status < 300, status: r.status, detail: r.status !== null && r.status < 300 ? "Отправлено через Green-API" : `Green-API ответил ${r.status}: ${r.body.slice(0, 200)}` };
    }
    const body = JSON.stringify({ access_token: channel.apiKey, project_id: channel.channelId, chat_id: chatKey, message: textSend });
    const r = await providerFetch("https://salebot.pro/api/message_add", { method: "POST", headers: { "content-type": "application/json" }, body }, fetchImpl);
    return { ok: r.status !== null && r.status >= 200 && r.status < 300, status: r.status, detail: r.status !== null && r.status < 300 ? "Отправлено через Salebot" : `Salebot ответил ${r.status}: ${r.body.slice(0, 200)}` };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, status: null, detail: e.message };
    return { ok: false, status: null, detail: e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка отправки" };
  }
}

/* ------------------------------------------------------------ приём сообщений */

/** Секрет вебхука совпадает (timing-safe); заголовок X-Messenger-Secret или ?secret=. */
export function messengerSecretMatches(provided: string | null, secret: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Дедуп: id уже видели в этом канале? (последние 100 id на канал, запись блока). */
function isDuplicate(block: { dedup?: Record<string, string[]> }, channelId: string, messageId: string | null): boolean {
  if (!messageId) return false;
  return (block.dedup?.[channelId] ?? []).includes(messageId);
}

function rememberId<T extends { dedup?: Record<string, string[]> }>(block: T, channelId: string, messageId: string | null): T {
  if (!messageId) return block;
  const list = [...(block.dedup?.[channelId] ?? []), messageId].slice(-100);
  return { ...block, dedup: { ...block.dedup, [channelId]: list } };
}

const clock = (): string => new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

export interface MessengerIngestResult {
  /** Принято сообщений (после дедупа и фильтра «без текста»). */
  accepted: number;
  /** Пропущено: дубликаты доставки и события без текста. */
  skipped: number;
  /** Ошибки по сообщениям (не прерывают партию). */
  errors: string[];
}

/**
 * Обработка нормализованных апдейтов канала: дедуп → диалог (внешний ключ chatKey) →
 * автолид (канал мессенджера) → маршрутизация resolveRouting (channel "messenger",
 * accountId = id канала — правило настраивается на вкладке «Каналы»). Реплика клиента
 * дописывается в диалог; перевод диалога ИИ-сотруднику происходит при ответе из «Диалогов».
 */
/** Скачивание аудио по URL провайдера с таймаутом 10 с (Волна 5, Шаг 18); >5 МБ — null до чтения тела. */
async function downloadMessengerAudio(url: string, fetchImpl?: typeof fetch): Promise<{ bytes: Buffer; mime: string | null } | { overLimit: true } | null> {
  const doFetch = fetchImpl ?? fetch;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    let res: Response;
    try {
      res = await doFetch(url, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) return null;
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > STT_MAX_BYTES) return { overLimit: true };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > STT_MAX_BYTES) return { overLimit: true };
    return { bytes: buf, mime: res.headers.get("content-type") };
  } catch {
    return null; // недоступный файл — честная пометка, сообщение не роняется
  }
}

/**
 * STT голосового мессенджера (Волна 5, Шаг 18): лимиты → скачивание по URL (10 с) →
 * transcribeAudio. Возвращает текст «🎤 [Голосовое]: …» или честную пометку, почему текста нет.
 */
async function messengerAudioText(channel: MessengerChannel, update: MessengerUpdate, fetchImpl?: typeof fetch): Promise<string | null> {
  const duration = update.audioDurationSec ?? null;
  const limits = checkSttLimits(duration, null);
  if (!limits.ok) {
    try {
      await sendMessengerMessage(channel, update.chatKey, "Голосовые сообщения распознаются только до 120 секунд — напишите, пожалуйста, текстом.");
    } catch { /* отказ best effort: канал мог стать недоступен */ }
    return `🎤 [Голосовое]: не распознано — ${limits.reason}`;
  }
  const config = readSttConfig();
  const file = await downloadMessengerAudio(update.audioUrl!, fetchImpl);
  if (!file) return "🎤 [Голосовое]: (не удалось скачать аудио — сообщение передано в инбокс без текста)";
  if ("overLimit" in file) return "🎤 [Голосовое]: не распознано — аудио больше 5 МБ (лимит распознавания)";
  if (!config) return "🎤 [Голосовое]: (распознавание не настроено — настройте STT в «Настройках → AI и модели»)";
  try {
    const result = await transcribeAudio(file.bytes, file.mime ?? update.audioMime ?? "audio/ogg", config, { fetchImpl }, { bytes: file.bytes.length, durationSec: duration });
    // Полный текст — в диалог (оператор читает как есть); обезличивание ПДн — перед LLM (replyApprovalMode).
    return `🎤 [Голосовое]: ${result.text}`;
  } catch (e) {
    const reason = e instanceof Error ? e.message.slice(0, 120) : "провайдер STT недоступен";
    void emitEvent("handoff.requested", {
      text: `STT мессенджеров не удался, сообщение требует человека: ${update.fromName ?? update.chatKey} — ${reason}`,
      payload: { source: "stt", channel: channel.provider }
    });
    return "🎤 [Голосовое]: (не удалось распознать — сообщение передано в инбокс без текста)";
  }
}

export async function handleMessengerUpdates(channel: MessengerChannel, updates: MessengerUpdate[], fetchImpl?: typeof fetch): Promise<MessengerIngestResult> {
  const store = getServerStore().api;
  const result: MessengerIngestResult = { accepted: 0, skipped: 0, errors: [] };
  let block = readMessengerBlock() ?? { channels: [channel], dedup: {} };

  const [agents, funnels, conversations] = await Promise.all([
    store.agents.list(),
    store.reference.funnels(),
    store.conversations.list()
  ]);
  const funnelId = funnels.find((f) => f.id === "fn-sales")?.id ?? funnels[0]?.id ?? "fn-sales";
  const stageId = funnels.find((f) => f.id === funnelId)?.stages[0] ?? "new";

  for (let update of updates) {
    // Дедуп до STT (Волна 5, Шаг 18): ретрай вебхука с тем же messageId не скачивает и
    // не распознаёт голосовое повторно (идемпотентность по externalMessageId).
    if (update.messageId && isDuplicate(block, channel.id, update.messageId)) {
      result.skipped += 1;
      continue;
    }
    if (!update.text && !update.audioUrl) {
      result.skipped += 1;
      continue;
    }
    try {
      if (!update.text && update.audioUrl) {
        const audioText = await messengerAudioText(channel, update, fetchImpl);
        if (!audioText) {
          result.skipped += 1;
          continue;
        }
        update = { ...update, text: audioText };
      }
      if (!update.text) {
        result.skipped += 1;
        continue;
      }
      block = rememberId(block, channel.id, update.messageId);
      const time = clock();
      const now = Date.now();
      const externalId = `${channel.provider}:${channel.id}:${update.chatKey}`.slice(0, 2000);
      let conversation = conversations.find((c) => c.channel === update.leadChannel && (c.externalId ?? "") === externalId);
      if (!conversation) {
        // Маршрутизация при создании диалога: правило канала messenger (accountId = id канала)
        // → агент по умолчанию; назначение пишется и в диалог, и в автолид.
        const routed = resolveRouting({ channel: "messenger", text: update.text, meta: { accountId: channel.id } }, agents);
        const name = update.fromName?.trim().slice(0, 300) || update.chatKey.slice(0, 300);
        const lead = await store.leads.create({
          id: `LD-${now.toString(36)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 40).replace(/[^A-Za-z0-9_-]/g, ""),
          name,
          channel: update.leadChannel,
          stageId,
          funnelId,
          agentId: routed.agentId,
          value: null,
          lastActivity: time,
          note: `Создан автоматически из мессенджера (${channel.provider}, канал «${channel.name}»)`,
          events: [{ t: time, ts: now, actor: "ai", text: `Создан из ${update.leadChannel} (${channel.provider}): ${update.text.slice(0, 80)}` }]
        });
        conversation = await store.conversations.create({
          id: `conv-${now.toString(36)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 40).replace(/[^A-Za-z0-9_-]/g, ""),
          contactName: name,
          channel: update.leadChannel,
          agentId: routed.agentId,
          mode: "ai",
          status: "Новое",
          lastPreview: update.text.slice(0, 300),
          lastTime: time,
          messages: [{ from: "client", text: update.text.slice(0, 2000) }],
          context: { who: name, channel: `Мессенджер ${channel.provider}`, history: "", nextStep: "", files: 0 },
          externalId,
          leadId: lead.id
        });
        result.accepted += 1;
      } else {
        conversation = await store.conversations.update(conversation.id, {
          messages: [...conversation.messages, { from: "client", text: update.text.slice(0, 2000) }],
          lastPreview: update.text.slice(0, 300),
          lastTime: time,
          ...(conversation.status === "Обработано" ? { status: "В работе" as const } : {})
        });
        result.accepted += 1;
      }
    } catch (e) {
      result.errors.push(e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка обработки сообщения");
    }
  }

  // Фиксация в блоке секретов: накопленный дедуп (последние 100 id канала) и честное
  // состояние канала — последний успешный вебхук гасит прошлую ошибку, ошибка — видна в карточке.
  const fresh = readMessengerBlock() ?? { channels: [channel] };
  const at = Date.now();
  writeMessengerBlock({
    ...fresh,
    dedup: { ...fresh.dedup, ...block.dedup },
    channels: fresh.channels.map((c) =>
      c.id === channel.id
        ? result.errors.length
          ? { ...c, lastError: { message: result.errors[0]!.slice(0, 300), at } }
          : { ...c, lastOkAt: at, lastError: undefined }
        : c
    )
  });
  return result;
}

/** Канал по id или честная 404. */
export function messengerChannelById(channelId: string): MessengerChannel {
  const channel = readMessengerBlock()?.channels.find((c) => c.id === channelId);
  if (!channel) throw new ApiError("not_found", `Канал мессенджера ${channelId} не найден в блоке secrets воркспейса`);
  return channel;
}

/** Диалог мессенджера: канал CRM из набора мессенджеров и внешний ключ «provider:channelId:chatKey». */
export function messengerConversationOf(conversation: Conversation): { channel: MessengerChannel; chatKey: string } | null {
  if (!isMessengerChannel(conversation.channel)) return null;
  const external = (conversation.externalId ?? "").split(":");
  if (external.length < 3) return null;
  const channel = readMessengerBlock()?.channels.find((c) => c.id === external[1] && c.provider === external[0]);
  if (!channel || channel.enabled === false) return null;
  return { channel, chatKey: external.slice(2).join(":") };
}
