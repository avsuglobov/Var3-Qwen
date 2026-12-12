import { timingSafeEqual } from "node:crypto";
import { randomUUID } from "node:crypto";
import type { Agent, Conversation } from "@/lib/schemas";
import type { AvitoBlock } from "@/lib/integrations/types";
import { aiReply } from "@/lib/server/ai/reply";
import type { AiProvider } from "@/lib/server/ai/provider";
import type { AiBlock } from "@/lib/integrations/types";
import { replyApprovalMode } from "@/lib/server/messenger";
import { emitEvent } from "@/lib/server/events/bus";
import { resolveRouting } from "@/lib/server/routing";
import { readAiGatewayBlock } from "@/lib/server/secrets";
import { maskPiiForLlm, readSttConfig, transcribeAudio, checkSttLimits, STT_MAX_BYTES } from "@/lib/stt";
import { getServerStore } from "@/lib/server/store";
import { avitoConversationOf, avitoDownloadFile, avitoExternalId, avitoGetChat, avitoGetVoiceUrl, avitoSendMessage, avitoErrorText, AVITO_ATTACHMENT_LIMIT, type AvitoFetch } from "@/lib/server/avito/api";

/**
 * Канал Авито Мессенджер — Messenger API v3 (Волна 5, Шаг 21). Обработка вебхука
 * /api/webhooks/avito/<workspaceId> (общий код для маршрута и тестов):
 *  — payload.type === "message": исходящие продавца игнорируются (author_id === userId —
 *    не зацикливаем бота); синхронная идемпотентность по payload.value.id (дедуп последних
 *    200 в блоке avito) — ретрай вебхука не создаёт дубль и не вызывает STT повторно;
 *  — контекст объявления: при первом сообщении чата подтягивается GET /messenger/v2/accounts/
 *    {user_id}/chats/{chat_id} — заголовок, цена и URL объявления сохраняются в контексте
 *    диалога (context.item) и передаются в промпт aiReply блоком <item_context>;
 *  — типы контента: text — текст; image — URL максимального размера (≤1 МБ) в мультимодальный
 *    пайплайн aiReply; voice — ссылка через GET /messenger/v1/accounts/{user_id}/getVoiceFiles
 *    → STT-шлюз transcribeAudio (лимиты 120 с / 5 МБ; превышение — вежливый отказ, сбой —
 *    handoff.requested, текст «🎤 [Голосовое]: …», ПДн маскируются перед LLM по 152-ФЗ);
 *  — приём в диалоги CONVERSATIONS (channel "avito", внешний ключ «avitonative:<userId>:
 *    <chatId>» — не пересекается с агрегатором) + автолид + маршрутизация resolveRouting
 *    (channel "avito", accountId = user_id профиля);
 *  — авто-ответ ИИ по правилу «Ответ клиенту»: auto — сразу POST /messenger/v1/accounts/
 *    {user_id}/chats/{chat_id}/messages (разбиение > 4000), approve — черновик с пометкой
 *    «ожидает одобрения менеджера» (кнопка «Одобрить и отправить» в «Диалогах»).
 */

/** Максимальный текст сообщения Авито (лимит messages) — усечение до записи в диалог. */
const MAX_AVITO_TEXT = 4000;

/** Пометка черновика ИИ (та же строка, что у мессенджеров — кнопка «Одобрить и отправить» в «Диалогах»). */
const DRAFT_NOTE = "Черновик ИИ — ожидает одобрения менеджера";

/* ------------------------------------------------------------------- события вебхука */

export interface AvitoWebhookPayload {
  /** payload.type: "message" — новое сообщение; прочие типы не обрабатываются. */
  type?: string;
  value?: {
    id?: string | number;
    chat_id?: string | number;
    user_id?: string | number;
    author_id?: string | number;
    created?: number;
    content?: {
      text?: string;
      /** Изображения: массив размеров, первый (main) — максимальный. */
      image?: Array<{ main?: string; size?: number; width?: number; height?: number }>;
      /** Голосовое: метаданные (ссылка выдаётся отдельным вызовом getVoiceFiles). */
      voice?: { duration?: number; file_size?: number };
      location?: Record<string, unknown>;
    };
  };
}

/** Разбор тела вебхука Avito Messenger v3: payload.type/value; null — структура не распознана. */
export function parseAvitoPayload(payload: unknown): AvitoWebhookPayload | null {
  if (payload === null || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  const inner = root["payload"] !== null && typeof root["payload"] === "object" ? (root["payload"] as Record<string, unknown>) : root;
  if (typeof inner["type"] !== "string") return null;
  const value = inner["value"] !== null && typeof inner["value"] === "object" ? (inner["value"] as AvitoWebhookPayload["value"]) : undefined;
  return { type: inner["type"], ...(value ? { value } : {}) };
}

/** Дедуп: сообщение уже обрабатывалось (block.seenMessages — последние 200 ID)? */
export function avitoMessageSeen(block: AvitoBlock, messageId: string | null): boolean {
  if (!messageId) return false;
  return (block.seenMessages ?? []).includes(messageId);
}

/** Фиксация обработанного сообщения (последние 200). */
export function avitoRememberMessage(block: AvitoBlock, messageId: string | null): AvitoBlock {
  if (!messageId) return block;
  return { ...block, seenMessages: [...(block.seenMessages ?? []), messageId].slice(-200) };
}

/* ------------------------------------------------------- нормализация message и медиа */

/** Максимальное изображение: первое с площадью (Avito кладёт main первым, fallback — по ширине). */
export function avitoLargestImage(images: Array<{ main?: string; size?: number; width?: number; height?: number }> | undefined): { main?: string } | null {
  const list = images ?? [];
  if (list.length === 0) return null;
  const sorted = [...list].sort((a, b) => (b.width ?? b.size ?? 0) * (b.height ?? 1) - (a.width ?? a.size ?? 0) * (a.height ?? 1));
  return sorted[0]!.main ? sorted[0] : null;
}

export interface AvitoIncoming {
  /** ID сообщения Авито (ключ дедупа). */
  messageId: string;
  chatId: string;
  fromId: string;
  text: string | null;
  /** Изображение: скачанные байты (≤1 МБ) или честная пометка. */
  image: { filename: string; mime: string; bytes: Buffer } | null;
  imageOverLimit: boolean;
  /** Голосовое: параметры для getVoiceFiles + STT. */
  voice: { messageId: string; duration: number | null; fileSize: number | null } | null;
}

/** Нормализация payload.value: свои сообщения (author_id === userId) отбрасываются. */
export function avitoNormalizeMessage(block: AvitoBlock, payload: AvitoWebhookPayload): AvitoIncoming | null {
  const value = payload.value;
  if (!value?.id || !value.chat_id) return null;
  const userId = String(block.userId);
  const authorId = value.author_id !== undefined ? String(value.author_id) : "";
  // Свои исходящие сообщения продавца: игнор (иначе бот отвечает сам себе).
  if (userId && authorId === userId) return null;
  const content = value.content ?? {};
  const voice = content.voice ? { messageId: String(value.id), duration: typeof content.voice.duration === "number" ? content.voice.duration : null, fileSize: typeof content.voice.file_size === "number" ? content.voice.file_size : null } : null;
  return {
    messageId: String(value.id),
    chatId: String(value.chat_id),
    fromId: authorId,
    text: (content.text ?? "").trim().slice(0, MAX_AVITO_TEXT) || null,
    image: null,
    imageOverLimit: false,
    voice
  };
}

/** Скачивание изображения: ≤1 МБ — байты для вложения диалога и vision-модели. */
async function downloadAvitoImage(url: string, fetchImpl?: AvitoFetch): Promise<{ bytes: Buffer; mime: string } | { overLimit: true } | null> {
  const file = await avitoDownloadFile(url, AVITO_ATTACHMENT_LIMIT, fetchImpl);
  if (!file) return null;
  if ("overLimit" in file) return { overLimit: true };
  return { bytes: file.bytes, mime: file.mime ?? "image/jpeg" };
}

/* ------------------------------------------------------------------- приём в диалоги */

const clock = (): string => new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

/** Заголовок/цена/URL объявления — для промпта и контекста диалога. */
export function avitoItemOf(chat: { chat?: { context?: { item?: { title?: string; price?: string | number; url?: string } } } }): { title: string | null; price: string | null; url: string | null } {
  const item = chat.chat?.context?.item ?? {};
  return {
    title: typeof item.title === "string" && item.title.trim() ? item.title.trim().slice(0, 300) : null,
    price: item.price !== undefined && item.price !== null ? String(item.price).slice(0, 60) : null,
    url: typeof item.url === "string" && item.url.trim() ? item.url.trim().slice(0, 500) : null
  };
}

export interface AvitoIngestResult {
  conversation: Conversation | null;
}

/**
 * Приём сообщения в диалоги: дедуп → диалог (внешний ключ avitonative) → автолид →
 * маршрутизация channel "avito". При первом сообщении чата контекст объявления
 * сохраняется в context.item и попадает в системный промпт aiReply.
 */
export async function ingestAvitoMessage(incoming: AvitoIncoming, voiceText: string | null, item: { title: string | null; price: string | null; url: string | null }, userId: string): Promise<AvitoIngestResult> {
  const store = getServerStore().api;
  const text = (voiceText ?? incoming.text ?? "").trim() || (incoming.image ? "📷 [Фото без текста]" : "📎 [Вложение без текста]");
  const [agents, funnels, conversations] = await Promise.all([store.agents.list(), store.reference.funnels(), store.conversations.list()]);
  const funnelId = funnels.find((f) => f.id === "fn-sales")?.id ?? funnels[0]?.id ?? "fn-sales";
  const stageId = funnels.find((f) => f.id === funnelId)?.stages[0] ?? "new";
  const time = clock();
  const now = Date.now();
  const fromName = `avito-${incoming.fromId || incoming.chatId}`.slice(0, 300);
  let conversation = conversations.find((c) => c.channel === "avito" && (c.externalId ?? "") === avitoExternalId(userId, incoming.chatId));
  const routed = resolveRouting({ channel: "avito", text, meta: { userId } }, agents);
  if (!conversation) {
    const lead = await store.leads.create({
      id: `LD-${now.toString(36)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 40).replace(/[^A-Za-z0-9_-]/g, ""),
      name: fromName,
      channel: "avito",
      stageId,
      funnelId,
      agentId: routed.agentId,
      value: null,
      lastActivity: time,
      note: `Создан автоматически из Авито Мессенджера (объявление: ${item.title ?? "не указано"})`,
      events: [{ t: time, ts: now, actor: "ai", text: `Создан из Авито: ${text.slice(0, 80)}` }]
    });
    const storedAttachments = incoming.image ? [{ name: incoming.image.filename, size: incoming.image.bytes.length, mime: incoming.image.mime, data: incoming.image.bytes.toString("base64") }] : [];
    conversation = await store.conversations.create({
      id: `conv-${now.toString(36)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 40).replace(/[^A-Za-z0-9_-]/g, ""),
      contactName: fromName,
      channel: "avito",
      agentId: routed.agentId,
      mode: "ai",
      status: "Новое",
      lastPreview: text.slice(0, 300),
      lastTime: time,
      messages: [{ from: "client", text: text.slice(0, 2000), date: new Date(now).toISOString().slice(0, 10), ...(storedAttachments.length > 0 ? { attachments: storedAttachments } : {}) }],
      context: {
        who: fromName,
        channel: "Авито",
        history: "",
        nextStep: "",
        files: storedAttachments.length,
        ...(item.title || item.price || item.url ? { item: { title: item.title ?? undefined, price: item.price ?? undefined, url: item.url ?? undefined } } : {})
      },
      externalId: avitoExternalId(userId, incoming.chatId),
      leadId: lead.id
    });
    void emitEvent("lead.created", {
      text: `Новый лид из Авито: ${fromName} (объявление: ${item.title ?? "не указано"})`,
      payload: { leadId: lead.id, name: fromName, source: "avito" }
    });
  } else {
    conversation = await store.conversations.update(conversation.id, {
      messages: [...conversation.messages, { from: "client", text: text.slice(0, 2000), date: new Date(now).toISOString().slice(0, 10) }],
      lastPreview: text.slice(0, 300),
      lastTime: time,
      ...(conversation.status === "Обработано" ? { status: "В работе" as const } : {}),
      // item мог подтянуться при первом сообщении: контекст объявления сохраняется и при повторных
      ...(item.title || item.price || item.url ? { context: { ...conversation.context, item: { title: item.title ?? undefined, price: item.price ?? undefined, url: item.url ?? undefined } } } : {})
    });
  }
  return { conversation };
}

/* ----------------------------------------------------------------- авто-ответ ИИ */

/** Блок контекста объявления для промпта: AI знает, по какому товару/услуге обратился клиент. */
export function avitoItemPromptBlock(item: { title: string | null; price: string | null; url: string | null }): string | null {
  const parts = [item.title ? `Объявление: «${item.title}»` : null, item.price ? `Цена: ${item.price}` : null, item.url ? `Ссылка: ${item.url}` : null].filter(Boolean);
  if (parts.length === 0) return null;
  return `<item_context>Клиент пишет по объявлению Авито. ${parts.join(", ")}.</item_context>`;
}

/**
 * Авто-ответ ИИ по правилу «Ответ клиенту» (аналог Telegram/VK): auto — сразу
 * POST /messenger/v1/accounts/{user_id}/chats/{chat_id}/messages; approve — черновик.
 */
export async function maybeAvitoAutoReply(block: AvitoBlock, conversation: Conversation, opts: { fetchImpl?: AvitoFetch; providerFactory?: (config: AiBlock) => AiProvider } = {}): Promise<{ mode: "auto" | "approve"; sent: boolean; draft: boolean; error?: string } | undefined> {
  const store = getServerStore().api;
  const agent = conversation.agentId ? ((await store.agents.get(conversation.agentId)) as Agent | undefined) : undefined;
  if (!agent) return undefined;
  if (!readAiGatewayBlock()) return undefined;
  const mode = replyApprovalMode(agent);
  const last = conversation.messages.at(-1);
  const images = (last?.attachments ?? [])
    .filter((a) => (a.mime ?? "").startsWith("image/") && a.data)
    .slice(0, 3)
    .map((a) => `data:${a.mime};base64,${a.data}`);
  const item = conversation.context.item ?? null;
  const itemBlock = item ? avitoItemPromptBlock({ title: item.title ?? null, price: item.price ?? null, url: item.url ?? null }) : null;
  const rawMessage = last?.text || "Клиент прислал вложение без текста — посмотри его и ответь по существу.";
  // 152-ФЗ: телефоны/email клиента в модели не раскрываются (в хранилище — полный текст).
  const message = rawMessage.startsWith("🎤 [Голосовое]:") ? `🎤 [Голосовое]: ${maskPiiForLlm(rawMessage.slice("🎤 [Голосовое]:".length).trim())}` : rawMessage;
  let text: string;
  try {
    const r = await aiReply(
      {
        scope: "dialog",
        message: itemBlock ? `${itemBlock}\n\n${message}` : message,
        agentId: agent.id,
        ...(images.length > 0 ? { images } : {})
      },
      { fetchImpl: opts.fetchImpl as unknown as typeof fetch, providerFactory: opts.providerFactory }
    );
    text = r.text;
  } catch (e) {
    const reason = e instanceof Error ? e.message.slice(0, 160) : "провайдер ИИ недоступен";
    void emitEvent("handoff.requested", {
      text: `Авто-ответ Авито не удался, сообщение требует человека: ${conversation.contactName} — ${reason}`,
      payload: { source: "avito", conversationId: conversation.id, agentId: agent.id }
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
  const chat = avitoConversationOf(conversation);
  if (!chat) return { mode, sent: false, draft: false, error: "диалог не привязан к чату Авито" };
  try {
    await avitoSendMessage(block, chat.chatId, text, { fetchImpl: opts.fetchImpl });
    await store.conversations.update(conversation.id, {
      messages: [...conversation.messages, { from: "ai", text: text.slice(0, 2000), date: new Date().toISOString().slice(0, 10), note: "Ответ ИИ (правило «Ответ клиенту»: сам)" }],
      lastPreview: text.slice(0, 300),
      lastTime: clock()
    });
    return { mode, sent: true, draft: false };
  } catch (e) {
    return { mode, sent: false, draft: false, error: avitoErrorText(e) };
  }
}

/* ------------------------------------------------------------------- обработчик */

/**
 * Полная обработка message-вебхука Авито: нормализация (свои сообщения отбрасываются)
 * → контекст объявления (при первом сообщении чата) → изображение/голосовое → приём
 * в диалоги → авто-ответ. Ошибка отдельного сообщения не роняет вебхук (ответ уже «ok»).
 */
export async function handleAvitoMessage(block: AvitoBlock, payload: AvitoWebhookPayload, opts: { fetchImpl?: AvitoFetch; providerFactory?: (config: AiBlock) => AiProvider } = {}): Promise<{ ingested: Conversation | null; aiReply?: { mode: "auto" | "approve"; sent: boolean; draft: boolean; error?: string }; voiceText?: string | null }> {
  const incoming = avitoNormalizeMessage(block, payload);
  if (!incoming) return { ingested: null };
  // Контекст объявления: при первом сообщении чата (и при повторных — обновление).
  let item: { title: string | null; price: string | null; url: string | null } = { title: null, price: null, url: null };
  try {
    const chatInfo = await avitoGetChat(block, incoming.chatId, { fetchImpl: opts.fetchImpl });
    item = avitoItemOf(chatInfo);
  } catch {
    /* чат недоступен — обработка продолжается без контекста объявления (честно) */
  }
  // Изображение: URL максимального размера скачивается (≤1 МБ) для вложения и vision-модели.
  const imageUrl = avitoLargestImage(payload.value?.content?.image)?.main;
  if (imageUrl) {
    const file = await downloadAvitoImage(imageUrl, opts.fetchImpl);
    if (file && "bytes" in file) incoming.image = { filename: "photo.jpg", mime: file.mime, bytes: file.bytes };
    else if (file && "overLimit" in file) incoming.imageOverLimit = true;
  }
  // Голосовое: ссылка через getVoiceFiles → STT (лимиты 120 с / 5 МБ проверяются по метаданным).
  let voiceText: string | null = null;
  if (incoming.voice) {
    const limits = checkSttLimits(incoming.voice.duration, incoming.voice.fileSize);
    if (!limits.ok) {
      voiceText = `🎤 [Голосовое]: не распознано — ${limits.reason}`;
      try {
        await avitoSendMessage(block, incoming.chatId, "Голосовые сообщения распознаются только до 120 секунд (и до 5 МБ) — напишите, пожалуйста, текстом.", { fetchImpl: opts.fetchImpl });
      } catch { /* отказ best effort */ }
    } else {
      const config = readSttConfig();
      const url = config ? await avitoGetVoiceUrl(block, incoming.voice.messageId, { fetchImpl: opts.fetchImpl }).catch(() => null) : null;
      if (config && url) {
        const audio = await avitoDownloadFile(url, STT_MAX_BYTES, opts.fetchImpl);
        if (audio && "bytes" in audio) {
          try {
            const result = await transcribeAudio(audio.bytes, audio.mime ?? "audio/ogg", config, { fetchImpl: opts.fetchImpl as unknown as typeof fetch }, { conversationId: null, bytes: audio.bytes.length, durationSec: incoming.voice.duration });
            voiceText = `🎤 [Голосовое]: ${result.text}`;
          } catch (e) {
            voiceText = "🎤 [Голосовое]: (не удалось распознать — сообщение передано в инбокс как медиа)";
            void emitEvent("handoff.requested", {
              text: `STT Авито не удался, сообщение требует человека: чат ${incoming.chatId} — ${e instanceof Error ? e.message.slice(0, 120) : "провайдер STT недоступен"}`,
              payload: { source: "stt", channel: "avito" }
            });
          }
        } else {
          voiceText = "🎤 [Голосовое]: (не удалось скачать аудио — сообщение передано в инбокс как медиа)";
        }
      } else if (!config) {
        voiceText = "🎤 [Голосовое]: (распознавание не настроено — настройте STT в «Настройках → AI и модели»)";
      } else {
        voiceText = "🎤 [Голосовое]: (ссылка на аудио недоступна — сообщение передано в инбокс как медиа)";
      }
    }
  }
  const ingest = await ingestAvitoMessage(incoming, voiceText, item, String(block.userId));
  if (!ingest.conversation) return { ingested: null, voiceText };
  const reply = await maybeAvitoAutoReply(block, ingest.conversation, opts);
  return { ingested: ingest.conversation, ...(reply ? { aiReply: reply } : {}), voiceText };
}

/** id новых записей (ID_RE-совместимый). */
export function newAvitoInternalId(): string {
  return `av-${randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

/** Секретная подпись вебхука не предусмотрена Avito Messenger v3 — заглушка для единообразия тестов. */
export function avitoSecretMatches(provided: string | null, secret: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
