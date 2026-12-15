import { ApiError } from "@/lib/api/types";

/**
 * Минимальный клиент Telegram Bot API (этап 22) — тот же подход, что у SMTP этапа 20 и IMAP
 * этапа 21: ноль новых зависимостей, fetch инъекцируется (unit-тесты без сети). Методы,
 * нужные каналу: getMe (проверка токена), getUpdates (long polling, offset-курсор),
 * sendMessage (исходящие, лимиты проверяет outbound.ts), getFile + скачивание файла
 * (медиа ≤10 МБ). Ошибки API — честные ApiError с описанием от Telegram; токен в тексте
 * ошибки никогда не попадает.
 */

const API_BASE = "https://api.telegram.org";
const CALL_TIMEOUT_MS = 20_000;
const FILE_TIMEOUT_MS = 30_000;

export interface TgUser {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  is_bot?: boolean;
}

export interface TgPhotoSize {
  file_id: string;
  file_size?: number;
  width?: number;
  height?: number;
}

export interface TgMessage {
  message_id: number;
  date: number;
  text?: string;
  caption?: string;
  from?: TgUser;
  chat: { id: number; type: string; title?: string; username?: string };
  /** Медиа-поля (по одному на сообщение; альбом приходит отдельными апдейтами). */
  photo?: TgPhotoSize[];
  document?: { file_id: string; file_name?: string; file_size?: number; mime_type?: string };
  voice?: { file_id: string; file_size?: number; mime_type?: string; duration?: number };
  audio?: { file_id: string; file_name?: string; file_size?: number; mime_type?: string; duration?: number };
  video?: { file_id: string; file_name?: string; file_size?: number; mime_type?: string };
  /** Сообщение с контактом: phone_number для третьей ступени сопоставления с лидами. */
  contact?: { phone_number?: string; first_name?: string };
}

export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  edited_message?: TgMessage;
  channel_post?: TgMessage;
  /** Волна 4 (Шаг 14): нажатие inline-кнопки с callback_data (мгновенный CSAT). */
  callback_query?: TgCallbackQuery;
}

/** Callback-запрос Bot API (Волна 4, Шаг 14): нажатие inline-кнопки с callback_data. */
export interface TgCallbackQuery {
  id: string;
  from?: TgUser;
  /** Данные кнопки; у url-кнопок поля нет. */
  data?: string;
  /** Сообщение, к которому была прикреплена кнопка (для снятия клавиатуры). */
  message?: { message_id: number; chat?: { id: number } };
}

export interface TgFile {
  file_id: string;
  file_path?: string;
  file_size?: number;
}

export type TgFetch = typeof fetch;

interface TgResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

/** Вызов метода Bot API: POST JSON, ответ { ok, result } или честная ошибка с описанием Telegram. */
export async function telegramCall<T>(token: string, method: string, params: Record<string, unknown> = {}, deps: { fetchImpl?: TgFetch } = {}): Promise<T> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await fetchImpl(`${API_BASE}/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS)
    });
  } catch (e) {
    throw new ApiError("unavailable", `Telegram Bot API недоступен (${method}): ${e instanceof Error ? e.message.slice(0, 150) : "ошибка сети"}`);
  }
  let parsed: TgResponse<T> | null = null;
  try {
    parsed = (await res.json()) as TgResponse<T>;
  } catch {
    throw new ApiError("unavailable", `Telegram Bot API вернул не-JSON ответ (${method}), HTTP ${res.status}`);
  }
  if (!parsed.ok) {
    throw new ApiError("unavailable", `Telegram Bot API ${method} — ошибка ${parsed.error_code ?? res.status}: ${(parsed.description ?? "без описания").slice(0, 200)}`);
  }
  return parsed.result as T;
}

/** getMe: проверка токена и @username бота («Проверить соединение» в Настройках). */
export async function tgGetMe(token: string, deps: { fetchImpl?: TgFetch } = {}): Promise<TgUser> {
  return telegramCall<TgUser>(token, "getMe", {}, deps);
}

/**
 * getUpdates: long polling. offset — update_id последнего обработанного апдейта + 1;
 * timeout — секунды держать соединение (сервер планировщика использует короткие тики,
 * поэтому дефолт 0 — мгновенный ответ). 409 «Conflict: terminated by other getUpdates
 * request» честно пробрасывается — два опросника одного токена запрещены Telegram.
 */
export async function tgGetUpdates(token: string, offset: number | null, timeoutSec = 0, deps: { fetchImpl?: TgFetch } = {}): Promise<TgUpdate[]> {
  const params: Record<string, unknown> = { timeout: timeoutSec, allowed_updates: ["message", "edited_message", "channel_post", "callback_query"] };
  if (offset !== null) params.offset = offset;
  return telegramCall<TgUpdate[]>(token, "getUpdates", params, deps);
}

/** Кнопка inline-клавиатуры Bot API с URL (запасной способ оценки, Волна 3, Шаг 9). */
export interface TgUrlButton {
  text: string;
  url: string;
}

/** Кнопка inline-клавиатуры с callback_data (мгновенный CSAT, Волна 4, Шаг 14). */
export interface TgCallbackButton {
  text: string;
  callback_data: string;
}

/** Inline-кнопка: url или callback_data. */
export type TgInlineButton = TgUrlButton | TgCallbackButton;

/** sendMessage: исходящее сообщение; возвращает message_id отправленного. Текст ≤4096 знаков (лимит Telegram).
    opts.buttons — inline-клавиатура (url- и callback-кнопки, оценка после закрытия диалога). */
export async function tgSendMessage(token: string, chatId: string, text: string, deps: { fetchImpl?: TgFetch } = {}, opts: { buttons?: TgInlineButton[][] } = {}): Promise<{ message_id: number }> {
  if (!text.trim()) throw new ApiError("validation", "Текст сообщения пуст — Telegram не принимает пустые сообщения");
  return telegramCall<{ message_id: number }>(
    token,
    "sendMessage",
    {
      chat_id: chatId,
      text: text.slice(0, 4096),
      ...(opts.buttons && opts.buttons.length > 0 ? { reply_markup: { inline_keyboard: opts.buttons } } : {})
    },
    deps
  );
}

/** getFile: путь к файлу на серверах Telegram (без содержимого). */
export async function tgGetFile(token: string, fileId: string, deps: { fetchImpl?: TgFetch } = {}): Promise<TgFile> {
  return telegramCall<TgFile>(token, "getFile", { file_id: fileId }, deps);
}

/* ------------------------------------------------- webhook и callback_query (Волна 4, Шаг 14) */

/**
 * setWebhook: переводит бота на webhook-транспорт — Telegram начнёт слать апдейты на url
 * (обязателен HTTPS). secret_token — секрет для заголовка X-Telegram-Bot-Api-Secret-Token
 * (1–256 знаков A-Z, a-z, 0-9, _ и -). allowed_updates — те же типы, что у опросника,
 * плюс callback_query. drop_pending_updates: true — накопившаяся очередь старых апдейтов
 * в CRM не заливается (тот же принцип «с новых сообщений», что у первого тика опроса).
 */
export async function tgSetWebhook(token: string, url: string, secretToken: string, deps: { fetchImpl?: TgFetch } = {}): Promise<true> {
  return telegramCall<true>(
    token,
    "setWebhook",
    {
      url,
      secret_token: secretToken,
      drop_pending_updates: true,
      allowed_updates: ["message", "edited_message", "channel_post", "callback_query"]
    },
    deps
  );
}

/** deleteWebhook: снятие вебхука — бот возвращается к long polling (drop_pending_updates — по тем же причинам). */
export async function tgDeleteWebhook(token: string, deps: { fetchImpl?: TgFetch } = {}): Promise<true> {
  return telegramCall<true>(token, "deleteWebhook", { drop_pending_updates: true }, deps);
}

/** answerCallbackQuery: мгновенный ответ на нажатие inline-кнопки (всплывающее уведомление в чате). */
export async function tgAnswerCallbackQuery(token: string, callbackQueryId: string, text: string, deps: { fetchImpl?: TgFetch } = {}): Promise<true> {
  return telegramCall<true>(token, "answerCallbackQuery", { callback_query_id: callbackQueryId, text: text.slice(0, 200) }, deps);
}

/** editMessageReplyMarkup: снятие inline-клавиатуры с сообщения (кнопка оценки — одна заявка, одна оценка). */
export async function tgEditMessageReplyMarkup(token: string, chatId: string, messageId: number, deps: { fetchImpl?: TgFetch } = {}): Promise<true> {
  return telegramCall<true>(token, "editMessageReplyMarkup", { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }, deps);
}

/** Скачивание содержимого файла: https://api.telegram.org/file/bot<token>/<file_path>. */
export async function tgDownloadFile(token: string, filePath: string, deps: { fetchImpl?: TgFetch } = {}): Promise<Buffer> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await fetchImpl(`${API_BASE}/file/bot${token}/${filePath}`, { signal: AbortSignal.timeout(FILE_TIMEOUT_MS) });
  } catch (e) {
    throw new ApiError("unavailable", `Файл Telegram недоступен: ${e instanceof Error ? e.message.slice(0, 150) : "ошибка сети"}`);
  }
  if (!res.ok) throw new ApiError("unavailable", `Скачивание файла Telegram — HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
