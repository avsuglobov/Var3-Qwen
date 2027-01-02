import { ApiError } from "@/lib/api/types";
import { MAX_TG_ATTACHMENT_BYTES, MAX_TG_ATTACHMENTS } from "@/lib/schemas";
import { STT_MAX_BYTES, STT_MAX_DURATION_SEC } from "@/lib/stt";
import type { TelegramBot } from "@/lib/integrations/types";
import type { ChannelAttachment, ChannelIncoming, IncomingChannelMessage } from "@/lib/server/channels/types";
import { tgDownloadFile, tgGetFile, tgGetUpdates, tgSendMessage, type TgCallbackQuery, type TgFetch, type TgMessage, type TgUpdate } from "@/lib/server/telegram/api";
import { tgOutboundCheck, tgOutboundRecord } from "@/lib/server/telegram/outbound";

/**
 * Telegram-канал (этап 22): приводит апдейты Bot API к единой модели IncomingChannelMessage
 * (интерфейс каналов этапа 21) и отправляет исходящие через sendMessage с лимитами
 * outbound.ts. Медиа: фото (крупнейший размер), документы, голос, аудио, видео — до 10
 * файлов на сообщение, каждое ≤10 МБ через getFile + скачивание (крупнее — только
 * метаданные, честная пометка). Транспорт входящих — getUpdates (long polling); webhook
 * заявлен в конфигурации как задел, но в этапе 22 не реализован.
 */

const MAX_TG_TEXT = 4096;

/** Имя отправителя: «Имя Фамилия», «Имя (@user)», «@user» или «id 123». */
function senderName(msg: TgMessage): { name: string; username: string | null } {
  const u = msg.from;
  const username = u?.username ?? null;
  if (u && (u.first_name || u.last_name)) {
    const base = [u.first_name, u.last_name].filter(Boolean).join(" ");
    return { name: username ? `${base} (@${username})` : base, username };
  }
  if (username) return { name: `@${username}`, username };
  return { name: `id ${msg.chat.id}`, username };
}

/** Загрузка одного медиа-файла: ≤10 МБ — байты, крупнее или без file_path — только метаданные. */
async function attachmentOf(bot: TelegramBot, fileId: string, filename: string, contentType: string | null, declaredSize: number | undefined, fetchImpl?: TgFetch): Promise<ChannelAttachment> {
  const meta: ChannelAttachment = { filename, contentType, ...(declaredSize !== undefined ? { size: declaredSize } : {}), bytes: Buffer.alloc(0) };
  if (declaredSize !== undefined && declaredSize > MAX_TG_ATTACHMENT_BYTES) return meta;
  try {
    const file = await tgGetFile(bot.token, fileId, { fetchImpl });
    if (!file.file_path) return meta;
    if (file.file_size !== undefined && file.file_size > MAX_TG_ATTACHMENT_BYTES) return meta;
    const bytes = await tgDownloadFile(bot.token, file.file_path, { fetchImpl });
    if (bytes.length > MAX_TG_ATTACHMENT_BYTES) return meta;
    return { ...meta, size: bytes.length, bytes };
  } catch {
    return meta; // недоступный файл не роняет сообщение: придёт без содержимого, честно
  }
}

/** Медиа-вложения апдейта (до MAX_TG_ATTACHMENTS). Волна 5 (Шаг 18): голосовое/аудио
 *  скачивается только в пределах лимитов STT (120 с / 5 МБ, проверка по метаданным
 *  duration/file_size ДО скачивания — file не запрашивается и байты не передаются),
 *  превышение — только метаданные + флаг sttOverLimit (вежливый отказ клиенту в handle.ts). */
async function attachmentsOf(bot: TelegramBot, msg: TgMessage, fetchImpl?: TgFetch): Promise<ChannelAttachment[]> {
  const out: ChannelAttachment[] = [];
  if (msg.photo && msg.photo.length > 0) {
    const biggest = [...msg.photo].sort((a, b) => (b.file_size ?? 0) - (a.file_size ?? 0))[0];
    out.push(await attachmentOf(bot, biggest.file_id, "photo.jpg", "image/jpeg", biggest.file_size, fetchImpl));
  }
  const isVoice = Boolean(msg.voice);
  const audio = msg.voice ?? msg.audio;
  if (audio) {
    const filename = isVoice ? "voice.ogg" : (msg.audio?.file_name ?? "audio.mp3");
    const duration = audio.duration ?? null;
    const limits = { ok: true, reason: "" };
    if (duration !== null && duration > STT_MAX_DURATION_SEC) {
      limits.ok = false;
      limits.reason = `голосовое длиннее ${STT_MAX_DURATION_SEC} секунд (${duration})`;
    } else if (audio.file_size !== undefined && audio.file_size > STT_MAX_BYTES) {
      limits.ok = false;
      limits.reason = `аудио больше ${Math.round(STT_MAX_BYTES / (1024 * 1024))} МБ`;
    }
    if (!limits.ok) {
      // Лимит превышен: файл не скачивается и STT не вызывается — только метаданные вложения.
      out.push({ filename, contentType: audio.mime_type ?? "audio/ogg", bytes: Buffer.alloc(0) });
    } else {
      out.push(await attachmentOf(bot, audio.file_id, filename, audio.mime_type ?? "audio/ogg", audio.file_size, fetchImpl));
    }
  }
  const docs = [msg.document, msg.video].filter((d): d is NonNullable<typeof msg.document> => Boolean(d));
  for (const doc of docs) {
    if (out.length >= MAX_TG_ATTACHMENTS) break;
    out.push(await attachmentOf(bot, doc.file_id, doc.file_name ?? "file", doc.mime_type ?? null, doc.file_size, fetchImpl));
  }
  return out.slice(0, MAX_TG_ATTACHMENTS);
}

/** Апдейт содержит обрабатываемое сообщение (message или channel_post; edited_message пропускается). */
export function tgMessageOf(update: TgUpdate): TgMessage | null {
  return update.message ?? update.channel_post ?? null;
}

/** Конвертация одного апдейта в общий формат канала (медиа скачиваются в потоке, ≤10 МБ). callback_query и edited_message — null (обрабатываются другим кодом). Волна 4 (Шаг 14): используется и опросником, и webhook-маршрутом. */
export async function tgIncomingOfUpdate(bot: TelegramBot, update: TgUpdate, fetchImpl?: TgFetch): Promise<IncomingChannelMessage | null> {
  const msg = tgMessageOf(update);
  if (!msg) return null;
  const sender = senderName(msg);
  const text = (msg.text ?? msg.caption ?? "").trim();
  // Волна 5 (Шаг 18): метаданные голосового/аудио для STT-шлюза (лимиты и провайдер).
  const voice = msg.voice ?? msg.audio;
  return {
    externalId: `${msg.chat.id}:${msg.message_id}`,
    from: String(msg.chat.id),
    fromName: sender.name,
    subject: null,
    date: msg.date * 1000,
    text: text.length > MAX_TG_TEXT ? `${text.slice(0, MAX_TG_TEXT - 1)}…` : text || null,
    attachments: await attachmentsOf(bot, msg, fetchImpl),
    meta: {
      botId: bot.id,
      chatType: msg.chat.type,
      username: sender.username ?? "",
      messageId: String(msg.message_id),
      updateId: update.update_id,
      // Телефон из contact-сообщения — третья ступень сопоставления с лидами (решение этапа 22).
      phone: msg.contact?.phone_number ?? "",
      // Сообщения самих ботов (is_bot) в инбокс не попадают (ingest.ts пропускает).
      isBot: msg.from?.is_bot === true ? 1 : 0,
      // STT (Волна 5, Шаг 18): вид аудио, длительность по метаданным Telegram (до скачивания) и флаг превышения лимитов.
      voiceKind: msg.voice ? "voice" : msg.audio ? "audio" : "",
      voiceDuration: voice?.duration ?? 0,
      voiceOverLimit: voice && ((voice.duration ?? 0) > STT_MAX_DURATION_SEC || (voice.file_size ?? 0) > STT_MAX_BYTES) ? 1 : 0
    }
  };
}

/** Загрузка новых апдейтов бота по offset-курсору (offset = update_id последнего + 1). Медиа скачиваются в потоке (≤10 МБ каждое, крупнее — метаданные). Волна 4 (Шаг 14): callback_query (нажатия inline-кнопок) возвращаются в поле callbacks — опросник передаёт их обработчику CSAT. */
export async function tgFetchIncoming(bot: TelegramBot, offset: number | null, fetchImpl?: TgFetch): Promise<ChannelIncoming & { callbacks: TgCallbackQuery[] }> {
  const updates = await tgGetUpdates(bot.token, offset, 0, { fetchImpl });
  const messages: IncomingChannelMessage[] = [];
  const callbacks: TgCallbackQuery[] = [];
  for (const update of updates) {
    const incoming = await tgIncomingOfUpdate(bot, update, fetchImpl);
    if (!incoming) {
      // Волна 4 (Шаг 14): callback_query — нажатие inline-кнопки (CSAT в 1 клик); сообщения
      // не создаётся — апдейт отдаётся обработчику callback_query целиком.
      if (update.callback_query) callbacks.push(update.callback_query);
      continue;
    }
    messages.push(incoming);
  }
  const cursor = updates.length > 0 ? updates[updates.length - 1].update_id + 1 : null;
  return { messages, cursor, callbacks };
}

/**
 * Исходящее сообщение от бота с проверкой лимитов (60/час на бота, 1 сообщение / 3 с на чат)
 * и фиксацией отправки. Ошибка лимитов — честный ApiError, sendMessage не вызывается.
 */
export async function tgSendOutbound(bot: TelegramBot, chatId: string, text: string, fetchImpl?: TgFetch): Promise<{ messageId: number }> {
  tgOutboundCheck(bot.id, chatId);
  const sent = await tgSendMessage(bot.token, chatId, text, { fetchImpl });
  tgOutboundRecord(bot.id, chatId);
  return { messageId: sent.message_id };
}

/** Ошибка канала без потери контекста токена (в сообщениях ошибок токен не фигурирует). */
export function tgErrorText(e: unknown): string {
  if (e instanceof ApiError) return e.message.slice(0, 200);
  return e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка";
}
