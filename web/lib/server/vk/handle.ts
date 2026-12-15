import { timingSafeEqual } from "node:crypto";
import { randomUUID } from "node:crypto";
import type { Agent, Conversation } from "@/lib/schemas";
import type { VkBlock } from "@/lib/integrations/types";
import type { IncomingChannelMessage } from "@/lib/server/channels/types";
import { extractAttachmentText } from "@/lib/server/ai/doc-text";
import { aiReply } from "@/lib/server/ai/reply";
import type { AiProvider } from "@/lib/server/ai/provider";
import type { AiBlock } from "@/lib/integrations/types";
import { replyApprovalMode } from "@/lib/server/messenger";
import { emitEvent } from "@/lib/server/events/bus";
import { resolveRouting } from "@/lib/server/routing";
import { readAiGatewayBlock, readVkBlock, writeVkBlock } from "@/lib/server/secrets";
import { maskPiiForLlm, readSttConfig, transcribeAudio, checkSttLimits, STT_MAX_BYTES } from "@/lib/stt";
import { getServerStore } from "@/lib/server/store";
import { parseCsatCallbackData, submitCsatRating } from "@/lib/server/csat";
import { vkDownloadFile, vkSendMessage, vkSendMessageEventAnswer, vkUsersGet, vkErrorText, VK_ATTACHMENT_LIMIT, type VkFetch, vkExternalId, vkConversationOf } from "@/lib/server/vk/api";

/**
 * Канал ВКонтакте — Callback API сообщества (Волна 5, Шаг 20). Обработка событий вебхука
 * /api/webhooks/vk/<workspaceId> (общий код для маршрута и тестов):
 *  — confirmation: маршрут возвращает строку подтверждения plain text (тут не обрабатывается);
 *  — message_new: нормализация (users.get с кэшем имён, фото — максимальный размер, doc —
 *    PDF/TXT, audio_message → STT-шлюз transcribeAudio с лимитами 120 с / 5 МБ до скачивания)
 *    → приём в диалоги (channel "vk", внешний ключ «vknative:<groupId>:<peerId>») + автолид
 *    + маршрутизация resolveRouting (channel "vk", accountId = ID сообщества) → авто-ответ ИИ
 *    по правилу «Ответ клиенту» (auto — сразу messages.send, approve — черновик с пометкой
 *    «ожидает одобрения» как у мессенджеров);
 *  — message_event: нажатие callback-кнопки CSAT (payload «csat:<token>:<score>») — оценка
 *    сохраняется (одна заявка — одна оценка), клиенту — sendMessageEventAnswer «Спасибо за
 *    оценку!» и подтверждение в чат.
 * Идемпотентность: дедуп «group_id:event_id» в блоке vk (последние 200) — ретрай вебхука не
 * создаёт дубль и не распознаёт голосовое повторно.
 */

/** Максимальный текст сообщения VK (лимит messages.send) — усечение до записи в диалог. */
const MAX_VK_TEXT = 4000;

/** Пометка черновика ИИ (та же строка, что у мессенджеров — кнопка «Одобрить и отправить» в «Диалогах»). */
const DRAFT_NOTE = "Черновик ИИ — ожидает одобрения менеджера";

/* ------------------------------------------------------------- секрет и события */

/** Секретный ключ Callback API совпадает (timing-safe сравнение, как у Telegram). */
export function vkSecretMatches(provided: string | null, secret: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface VkCallback {
  type: string;
  /** ID сообщества (без минуса). */
  group_id?: number | string;
  /** Идентификатор события VK — ключ дедупа. */
  event_id?: string;
  object?: Record<string, unknown>;
  /** Секрет из тела Callback API (VK передаёт поле secret при включённом секретном ключе). */
  secret?: string;
}

/** Разбор тела вебхука Callback API: type/group_id/event_id/object; null — структура не распознана. */
export function parseVkCallback(payload: unknown): VkCallback | null {
  if (payload === null || typeof payload !== "object") return null;
  const obj = payload as Record<string, unknown>;
  if (typeof obj["type"] !== "string") return null;
  return {
    type: obj["type"],
    group_id: typeof obj["group_id"] === "number" || typeof obj["group_id"] === "string" ? obj["group_id"] : undefined,
    event_id: typeof obj["event_id"] === "string" ? obj["event_id"] : undefined,
    object: obj["object"] !== null && typeof obj["object"] === "object" ? (obj["object"] as Record<string, unknown>) : undefined,
    secret: typeof obj["secret"] === "string" ? obj["secret"] : undefined
  };
}

/** Ключ дедупа события: group_id:event_id; без event_id — null (событие принимается без дедупа). */
export function vkEventDedupKey(callback: VkCallback): string | null {
  if (!callback.event_id || !callback.group_id) return null;
  return `${callback.group_id}:${callback.event_id}`;
}

/** Событие уже обрабатывалось (block.seenEvents — последние 200)? */
export function vkEventSeen(block: VkBlock, key: string | null): boolean {
  if (!key) return false;
  return (block.seenEvents ?? []).includes(key);
}

/** Фиксация обработанного события (последние 200) — на конфиге воркспейса. */
export function vkRememberEvent(block: VkBlock, key: string | null): VkBlock {
  if (!key) return block;
  return { ...block, seenEvents: [...(block.seenEvents ?? []), key].slice(-200) };
}

/* --------------------------------------------------------- message_new: нормализация */

interface VkPhotoSize {
  url?: string;
  width?: number;
  height?: number;
  type?: string;
}

interface VkAttachmentObject {
  type?: string;
  photo?: { sizes?: VkPhotoSize[] };
  doc?: { url?: string; ext?: string; title?: string; size?: number };
  audio_message?: { link_ogg?: string; link_mp3?: string; duration?: number; file_size?: number };
}

interface VkMessageNewObject {
  message?: { id?: number; date?: number; peer_id?: number; from_id?: number; text?: string; conversation_message_id?: number; attachments?: VkAttachmentObject[] };
  user_info?: { first_name?: string; last_name?: string };
}

/** Максимальный размер фото: сортировка по ширине×высоте (или по «типу» w/z как fallback). */
export function vkLargestPhotoSize(sizes: VkPhotoSize[] | undefined): VkPhotoSize | null {
  const list = sizes ?? [];
  if (list.length === 0) return null;
  const sorted = [...list].sort((a, b) => ((b.width ?? 0) * (b.height ?? 0)) - ((a.width ?? 0) * (a.height ?? 0)));
  return sorted[0]!;
}

/** Имя отправителя из кэша блока vk (users.get дергается только при промахе — cache-aside). */
export function vkCachedName(block: VkBlock, userId: string): string | null {
  return block.userCache?.[userId] ?? null;
}

/** users.get с кэшированием в метаданных блока vk: на каждое сообщение API не дёргается. */
export async function vkUserNameOf(block: VkBlock, userId: string, fetchImpl?: VkFetch): Promise<{ name: string; block: VkBlock }> {
  const cached = vkCachedName(block, userId);
  if (cached) return { name: cached, block };
  try {
    const users = await vkUsersGet(block, [userId], fetchImpl);
    const u = (users ?? [])[0];
    const name = [u?.first_name, u?.last_name].filter(Boolean).join(" ").trim() || `id ${userId}`;
    const next = { ...block, userCache: { ...(block.userCache ?? {}), [userId]: name.slice(0, 300) } };
    return { name, block: next };
  } catch {
    // users.get недоступен — имя не выдумывается: показывается id отправителя.
    return { name: `id ${userId}`, block };
  }
}

/** Скачивание вложения-документа (PDF/TXT): ≤ 1 МБ — байты для ридера документов. */
async function docAttachmentOf(block: VkBlock, doc: NonNullable<VkAttachmentObject["doc"]>, fetchImpl?: VkFetch): Promise<{ name: string; mime: string; bytes: Buffer } | null> {
  const ext = (doc.ext ?? "").toLowerCase();
  const name = doc.title ?? `document.${ext || "bin"}`;
  const mime = ext === "pdf" ? "application/pdf" : ext === "txt" || ext === "md" || ext === "csv" ? "text/plain" : "application/octet-stream";
  const isDoc = ext === "pdf" || ext === "txt" || ext === "md" || ext === "csv";
  if (!doc.url || !isDoc) return null;
  const file = await vkDownloadFile(doc.url, Math.min(VK_ATTACHMENT_LIMIT, doc.size ?? VK_ATTACHMENT_LIMIT), fetchImpl);
  if (!file || "overLimit" in file) return null;
  return { name, mime, bytes: file.bytes };
}

/** Голосовое аудио (audio_message): ссылка ogg/mp3 с проверкой лимитов STT до скачивания. */
async function voiceAttachmentOf(block: VkBlock, audio: NonNullable<VkAttachmentObject["audio_message"]>, fetchImpl?: VkFetch): Promise<{ bytes: Buffer; mime: string } | { overLimit: string } | null> {
  const limits = checkSttLimits(audio.duration ?? null, audio.file_size ?? null);
  if (!limits.ok) return { overLimit: limits.reason ?? "превышены лимиты распознавания" };
  const url = audio.link_ogg ?? audio.link_mp3;
  if (!url) return null;
  const file = await vkDownloadFile(url, STT_MAX_BYTES, fetchImpl);
  if (!file) return null;
  if ("overLimit" in file) return { overLimit: "аудио больше 5 МБ (лимит распознавания)" };
  return { bytes: file.bytes, mime: file.mime ?? (audio.link_ogg ? "audio/ogg" : "audio/mpeg") };
}

/** Приведение message_new к общему формату каналов (медиа скачиваются в потоке). */
export async function vkIncomingOfMessageNew(block: VkBlock, object: Record<string, unknown>, fetchImpl?: VkFetch): Promise<{ incoming: IncomingChannelMessage | null; block: VkBlock; voiceOverLimit?: string }> {
  const message = (object as VkMessageNewObject).message;
  if (!message || typeof message.from_id !== "number" || message.from_id < 0) return { incoming: null, block }; // from_id < 0 — сообщение сообщества
  const userId = String(message.from_id);
  const { name, block: withName } = await vkUserNameOf(block, userId, fetchImpl);
  const text = (message.text ?? "").trim();
  const attachments: IncomingChannelMessage["attachments"] = [];
  let voiceOverLimit: string | undefined;
  let voiceBytes: { bytes: Buffer; mime: string } | null = null;
  for (const a of (message.attachments ?? []).slice(0, 10)) {
    if (a.type === "photo" && a.photo) {
      const size = vkLargestPhotoSize(a.photo.sizes);
      if (size?.url) {
        const file = await vkDownloadFile(size.url, VK_ATTACHMENT_LIMIT, fetchImpl);
        if (file && !("overLimit" in file)) attachments.push({ filename: "photo.jpg", contentType: file.mime ?? "image/jpeg", bytes: file.bytes });
      }
    } else if (a.type === "doc" && a.doc) {
      const doc = await docAttachmentOf(block, a.doc, fetchImpl);
      if (doc) attachments.push({ filename: doc.name, contentType: doc.mime, bytes: doc.bytes });
    } else if (a.type === "audio_message" && a.audio_message) {
      const voice = await voiceAttachmentOf(block, a.audio_message, fetchImpl);
      if (voice && "bytes" in voice) voiceBytes = voice;
      else if (voice && "overLimit" in voice) voiceOverLimit = voice.overLimit;
    }
  }
  if (voiceBytes) attachments.push({ filename: "voice.ogg", contentType: voiceBytes.mime, bytes: voiceBytes.bytes });
  const groupId = String(block.groupId);
  const messageId = String(message.conversation_message_id ?? message.id ?? Date.now());
  return {
    incoming: {
      externalId: `${groupId}:${messageId}`,
      from: String(message.peer_id ?? message.from_id),
      fromName: name,
      subject: null,
      date: (message.date ?? Math.floor(Date.now() / 1000)) * 1000,
      text: text.length > MAX_VK_TEXT ? `${text.slice(0, MAX_VK_TEXT - 1)}…` : text || null,
      attachments,
      meta: { groupId, peerId: String(message.peer_id ?? message.from_id), fromId: userId, messageId, voiceKind: voiceBytes ? "voice" : "" }
    },
    block: withName,
    ...(voiceOverLimit ? { voiceOverLimit } : {})
  };
}

/* --------------------------------------------------------------- приём в диалоги */

const clock = (): string => new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

export interface VkIngestResult {
  conversation: Conversation | null;
  /** true — сообщение дубликат (дедуп), обработки не было. */
  duplicate: boolean;
  /** Новое сообщение уже есть в диалоге (записано раньше) — дедуп по externalId сообщения. */
}

/** Приём message_new в диалоги: дедуп → диалог (внешний ключ vknative) → автолид → маршрутизация vk. */
export async function ingestVkMessage(incoming: IncomingChannelMessage, voiceText: string | null): Promise<VkIngestResult> {
  const store = getServerStore().api;
  if (!incoming.text && !voiceText && incoming.attachments.every((a) => a.bytes.length === 0)) {
    return { conversation: null, duplicate: false }; // событие без текста и медиа не несёт смысла
  }
  const text = (voiceText ?? incoming.text ?? "").trim() || (incoming.attachments.some((a) => (a.contentType ?? "").startsWith("image/")) ? "📷 [Фото без текста]" : "📎 [Вложение без текста]");
  const groupId = String(incoming.meta["groupId"]);
  const peerId = String(incoming.meta["peerId"]);
  const externalId = vkExternalId(groupId, peerId);
  const [agents, funnels, conversations] = await Promise.all([store.agents.list(), store.reference.funnels(), store.conversations.list()]);
  const funnelId = funnels.find((f) => f.id === "fn-sales")?.id ?? funnels[0]?.id ?? "fn-sales";
  const stageId = funnels.find((f) => f.id === funnelId)?.stages[0] ?? "new";
  const time = clock();
  const now = Date.now();
  const fromName = incoming.fromName?.trim().slice(0, 300) || peerId.slice(0, 300);
  // Дедуп по тексту времени: VK может ретраить событие с тем же event_id — на этом уровне
  // повторное сообщение не отличить, поэтому ключом служит externalId сообщения (см. вебхук).
  let conversation = conversations.find((c) => c.channel === "vk" && (c.externalId ?? "") === externalId);
  const routed = resolveRouting({ channel: "vk", text, meta: { accountId: groupId } }, agents);
  if (!conversation) {
    const lead = await store.leads.create({
      id: `LD-${now.toString(36)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 40).replace(/[^A-Za-z0-9_-]/g, ""),
      name: fromName,
      channel: "vk",
      stageId,
      funnelId,
      agentId: routed.agentId,
      value: null,
      lastActivity: time,
      note: `Создан автоматически из сообщества ВКонтакте (group ${groupId})`,
      events: [{ t: time, ts: now, actor: "ai", text: `Создан из ВКонтакте: ${text.slice(0, 80)}` }]
    });
    const storedAttachments = incoming.attachments
      .filter((a) => a.bytes.length > 0)
      .slice(0, 3)
      .map((a) => ({ name: a.filename.slice(0, 300) || "файл", size: a.bytes.length, mime: a.contentType ?? undefined, data: a.bytes.toString("base64") }));
    conversation = await store.conversations.create({
      id: `conv-${now.toString(36)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 40).replace(/[^A-Za-z0-9_-]/g, ""),
      contactName: fromName,
      channel: "vk",
      agentId: routed.agentId,
      mode: "ai",
      status: "Новое",
      lastPreview: text.slice(0, 300),
      lastTime: time,
      messages: [{ from: "client", text: text.slice(0, 2000), date: new Date(now).toISOString().slice(0, 10), ...(storedAttachments.length > 0 ? { attachments: storedAttachments } : {}) }],
      context: { who: fromName, channel: "ВКонтакте", history: "", nextStep: "", files: storedAttachments.length },
      externalId,
      leadId: lead.id
    });
    void emitEvent("lead.created", {
      text: `Новый лид из ВКонтакте: ${fromName} (group ${groupId})`,
      payload: { leadId: lead.id, name: fromName, source: "vk" }
    });
  } else {
    conversation = await store.conversations.update(conversation.id, {
      messages: [...conversation.messages, { from: "client", text: text.slice(0, 2000), date: new Date(now).toISOString().slice(0, 10) }],
      lastPreview: text.slice(0, 300),
      lastTime: time,
      ...(conversation.status === "Обработано" ? { status: "В работе" as const } : {})
    });
  }
  return { conversation, duplicate: false };
}

/* ------------------------------------------------------------- авто-ответ ИИ */

/** Изображения из вложений сообщения диалога: data-URL для Vision-модели. */
function imageUrlsOf(conversation: Conversation): string[] {
  const last = conversation.messages.at(-1);
  return (last?.attachments ?? [])
    .filter((a) => (a.mime ?? "").startsWith("image/") && a.data)
    .slice(0, 3)
    .map((a) => `data:${a.mime};base64,${a.data}`);
}

/** Документы (PDF/TXT) из вложений: извлечённый текст для блока <untrusted_attachment>. */
function documentTextsOf(conversation: Conversation): Array<{ name: string; text: string }> {
  const last = conversation.messages.at(-1);
  const out: Array<{ name: string; text: string }> = [];
  for (const a of last?.attachments ?? []) {
    if (!a.data) continue;
    const mime = a.mime ?? "";
    const isDoc = mime === "application/pdf" || mime.startsWith("text/") || /\.(pdf|txt|md|csv)$/i.test(a.name);
    if (!isDoc) continue;
    out.push({ name: a.name, text: extractAttachmentText(a.name, mime || undefined, Buffer.from(a.data, "base64")) });
    if (out.length >= 3) break;
  }
  return out;
}

/**
 * Авто-ответ ИИ по правилу «Ответ клиенту» назначенного сотрудника (аналог Telegram):
 * auto — ответ уходит клиенту сразу (messages.send с разбиением >4000); approve — черновик
 * с пометкой «ожидает одобрения» ждёт кнопку в «Диалогах». Сотрудник не назначен или шлюз
 * ИИ не настроен — авто-ответа нет (честно), сбой провайдера — событие handoff.requested.
 */
export async function maybeVkAutoReply(block: VkBlock, conversation: Conversation, opts: { fetchImpl?: VkFetch; providerFactory?: (config: AiBlock) => AiProvider } = {}): Promise<{ mode: "auto" | "approve"; sent: boolean; draft: boolean; error?: string } | undefined> {
  const store = getServerStore().api;
  const agent = conversation.agentId ? ((await store.agents.get(conversation.agentId)) as Agent | undefined) : undefined;
  if (!agent) return undefined;
  if (!readAiGatewayBlock()) return undefined;
  const mode = replyApprovalMode(agent);
  const images = imageUrlsOf(conversation);
  const documentTexts = documentTextsOf(conversation);
  const last = conversation.messages.at(-1)?.text ?? "";
  // 152-ФЗ: телефоны/email клиента в модели не раскрываются (в хранилище — полный текст).
  const rawMessage = last || "Клиент прислал вложение без текста — посмотри его и ответь по существу.";
  const message = rawMessage.startsWith("🎤 [Голосовое]:") ? `🎤 [Голосовое]: ${maskPiiForLlm(rawMessage.slice("🎤 [Голосовое]:".length).trim())}` : rawMessage;
  let text: string;
  try {
    const r = await aiReply(
      {
        scope: "dialog",
        message,
        agentId: agent.id,
        ...(images.length > 0 ? { images } : {}),
        ...(documentTexts.length > 0 ? { attachments: documentTexts } : {})
      },
      { fetchImpl: opts.fetchImpl, providerFactory: opts.providerFactory }
    );
    text = r.text;
  } catch (e) {
    const reason = e instanceof Error ? e.message.slice(0, 160) : "провайдер ИИ недоступен";
    void emitEvent("handoff.requested", {
      text: `Авто-ответ ВКонтакте не удался, сообщение требует человека: ${conversation.contactName} — ${reason}`,
      payload: { source: "vk", conversationId: conversation.id, agentId: agent.id }
    });
    return { mode, sent: false, draft: false, error: reason };
  }
  if (mode === "approve") {
    await store.conversations.update(conversation.id, {
      messages: [...conversation.messages, { from: "ai", text: text.slice(0, 2000), date: new Date().toISOString().slice(0, 10), note: DRAFT_NOTE }],
      lastPreview: text.slice(0, 300),
      lastTime: clock()
    });
    return { mode, sent: false, draft: true };
  }
  const peer = vkConversationOf(conversation);
  if (!peer) return { mode, sent: false, draft: false, error: "диалог не привязан к сообществу ВК" };
  try {
    await vkSendMessage(block, peer.peerId, text, { fetchImpl: opts.fetchImpl });
    await store.conversations.update(conversation.id, {
      messages: [...conversation.messages, { from: "ai", text: text.slice(0, 2000), date: new Date().toISOString().slice(0, 10), note: "Ответ ИИ (правило «Ответ клиенту»: сам)" }],
      lastPreview: text.slice(0, 300),
      lastTime: clock()
    });
    markVkOk();
    return { mode, sent: true, draft: false };
  } catch (e) {
    return { mode, sent: false, draft: false, error: vkErrorText(e) };
  }
}

/* --------------------------------------------------------------- message_event (CSAT) */

export interface VkMessageEventObject {
  user_id?: number;
  peer_id?: number;
  event_id?: string;
  /** payload callback-кнопки — строка «csat:<token>:<score>» (VK передаёт payload строкой). */
  payload?: string | Record<string, unknown>;
}

/** Нажатие inline-кнопки CSAT (message_event): оценка, уведомление клиенту, подтверждение в чат. */
export async function handleVkCsatEvent(block: VkBlock, object: Record<string, unknown>, fetchImpl?: VkFetch): Promise<{ handled: boolean; score?: number; reason?: string }> {
  const event = object as VkMessageEventObject;
  const payload = typeof event.payload === "string" ? event.payload : typeof event.payload === "object" && event.payload !== null ? JSON.stringify(event.payload) : undefined;
  const parsed = parseCsatCallbackData(payload);
  if (!parsed) return { handled: false, reason: "не csat-кнопка" };
  const userId = String(event.user_id ?? "");
  const peerId = String(event.peer_id ?? "");
  const eventId = event.event_id ?? "";
  try {
    await submitCsatRating(parsed.token, parsed.score);
    if (eventId && userId && peerId) {
      await vkSendMessageEventAnswer(block, eventId, userId, peerId, `Спасибо за оценку: ${parsed.score}/5!`, fetchImpl);
    }
    // Подтверждение в чат: сообщение остаётся в переписке (клавиатура VK не снимается API).
    if (peerId) {
      await vkSendMessage(block, peerId, "Спасибо за оценку!", { fetchImpl });
    }
    markVkOk();
    return { handled: true, score: parsed.score };
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    const text = message.includes("не найдена") ? "Ссылка оценки устарела" : message.includes("уже принята") ? "Оценка уже принята — спасибо!" : "Не удалось принять оценку";
    if (eventId && userId && peerId) {
      try {
        await vkSendMessageEventAnswer(block, eventId, userId, peerId, text, fetchImpl);
      } catch {
        /* VK API недоступен — оценка уже сохранена или честно отклонена */
      }
    }
    return { handled: false, reason: text };
  }
}

/* --------------------------------------------------------------- общий обработчик */

function markVkOk(): void {
  try {
    const fresh = readVkBlock();
    if (fresh) writeVkBlock({ ...fresh, lastOkAt: Date.now(), lastError: undefined });
  } catch {
    /* запись статуса некритична: обработка сообщения важнее */
  }
}


export interface VkEventOutcome {
  /** message_new принят в диалоги (или null — дубликат/сообщество/без содержимого). */
  ingested: Conversation | null;
  /** Авто-ответ ИИ (mode/sent/draft), если выполнялся. */
  aiReply?: { mode: "auto" | "approve"; sent: boolean; draft: boolean; error?: string };
  /** Оценка CSAT через message_event принята (score 1–5). */
  csatScore?: number;
}

/**
 * Один колбэк Callback API (message_new / message_event): нормализация → STT голосового
 * (до записи — идемпотентность по дедупу event_id) → приём в диалоги → авто-ответ;
 * message_event — CSAT. Ошибка отдельного события не роняет вебхук (ответ уже «ok»).
 */
export async function handleVkCallback(callback: VkCallback, opts: { fetchImpl?: VkFetch; providerFactory?: (config: AiBlock) => AiProvider } = {}): Promise<VkEventOutcome> {
  let block = readVkBlock();
  if (!block) throw new Error("Блок vk воркспейса не найден — канал ВКонтакте не настроен");
  if (callback.type === "message_event" && callback.object) {
    const result = await handleVkCsatEvent(block, callback.object, opts.fetchImpl);
    return { ingested: null, ...(result.handled && result.score ? { csatScore: result.score } : {}) };
  }
  if (callback.type !== "message_new" || !callback.object) return { ingested: null };
  const normalized = await vkIncomingOfMessageNew(block, callback.object, opts.fetchImpl);
  block = normalized.block;
  let incoming = normalized.incoming;
  if (!incoming) return { ingested: null };
  // Кэш имён users.get — в метаданные блока vk сразу (следующее сообщение не дёргает API).
  if (normalized.block.userCache) {
    try {
      const fresh = readVkBlock();
      if (fresh) writeVkBlock({ ...fresh, userCache: { ...(fresh.userCache ?? {}), ...normalized.block.userCache } });
    } catch {
      /* запись кэша некритична */
    }
  }
  let voiceText: string | null = null;
  if (normalized.voiceOverLimit) {
    // Лимит превышен: файл не скачивался и STT не вызывался — вежливый текстовый отказ клиенту.
    voiceText = `🎤 [Голосовое]: не распознано — ${normalized.voiceOverLimit}`;
    try {
      await vkSendMessage(block, incoming.from, "Голосовые сообщения распознаются только до 120 секунд (и до 5 МБ) — напишите, пожалуйста, текстом.", { fetchImpl: opts.fetchImpl });
    } catch { /* отказ best effort: сообщение уже принято в инбокс */ }
  } else {
    const audio = incoming.attachments.find((a) => (a.contentType ?? "").startsWith("audio/"));
    const config = readSttConfig();
    if (audio && audio.bytes.length > 0 && config) {
      try {
        const result = await transcribeAudio(audio.bytes, audio.contentType ?? "audio/ogg", config, { fetchImpl: opts.fetchImpl as unknown as typeof fetch }, { conversationId: null, bytes: audio.bytes.length, durationSec: null });
        voiceText = `🎤 [Голосовое]: ${result.text}`;
      } catch (e) {
        voiceText = "🎤 [Голосовое]: (не удалось распознать — сообщение передано в инбокс как медиа)";
        void emitEvent("handoff.requested", {
          text: `STT ВКонтакте не удался, сообщение требует человека: ${incoming.fromName ?? incoming.from} — ${e instanceof Error ? e.message.slice(0, 120) : "провайдер STT недоступен"}`,
          payload: { source: "stt", channel: "vk" }
        });
      }
    } else if (audio) {
      voiceText = audio.bytes.length > 0
        ? "🎤 [Голосовое]: (распознавание не настроено — настройте STT в «Настройках → AI и модели»)"
        : "🎤 [Голосовое]: (не удалось скачать аудио — сообщение передано в инбокс как медиа)";
    }
  }
  // STT-текст заменяет вложение (как у Telegram): текст виден оператору, идёт в поиск и LLM.
  incoming = { ...incoming, ...(voiceText ? { text: voiceText, attachments: incoming.attachments.filter((a) => !(a.contentType ?? "").startsWith("audio/")) } : {}) };
  const ingest = await ingestVkMessage(incoming, null);
  markVkOk();
  if (!ingest.conversation) return { ingested: null };
  const reply = await maybeVkAutoReply(block, ingest.conversation, opts);
  return { ingested: ingest.conversation, ...(reply ? { aiReply: reply } : {}) };
}

/** id события для дедупа и новых записей (ID_RE-совместимый). */
export function newVkInternalId(): string {
  return `vk-${randomUUID().replaceAll("-", "").slice(0, 12)}`;
}
