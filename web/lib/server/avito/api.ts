import { ApiError } from "@/lib/api/types";
import type { AvitoBlock } from "@/lib/integrations/types";
import { readAvitoBlock, writeAvitoBlock } from "@/lib/server/secrets";
import type { Conversation } from "@/lib/schemas";

/**
 * Avito API клиент (Волна 5, Шаг 21): OAuth2 client_credentials с кэшем токена
 * (POST https://api.avito.ru/token, обновление с запасом за 5 минут до expires_in),
 * вызовы Messenger API v3/v2/v1 с Bearer-токеном. Исходящие — POST
 * /messenger/v1/accounts/{user_id}/chats/{chat_id}/messages (разбиение длинных сообщений
 * > 4000 символов), регистрация вебхука — POST /messenger/v3/webhook, профиль —
 * GET /core/v1/accounts/self, контекст объявления — GET /messenger/v2/accounts/{user_id}/
 * chats/{chat_id}, голосовое — GET /messenger/v1/accounts/{user_id}/getVoiceFiles.
 * Токен кэшируется в блоке avito (secrets-ws) — переживает перезапуск процесса.
 * fetchImpl инъекцируется в тестах (сеть не используется).
 */

export const AVITO_API_BASE = "https://api.avito.ru";
/** Таймаут одного запроса, мс. */
export const AVITO_TIMEOUT_MS = 10_000;
/** Лимит одного сообщения Авито, символов. */
export const AVITO_MAX_MESSAGE = 4000;
/** Запас до истечения токена: обновление за 5 минут (экспоненциальный сдвиг expires_in). */
export const AVITO_TOKEN_REFRESH_MARGIN_MS = 5 * 60_000;
/** Лимит вложения сообщения (изображение в диалоге ≤ 1 МБ, как у вложений виджета). */
export const AVITO_ATTACHMENT_LIMIT = 1_048_576;

export type AvitoFetch = typeof fetch;

/** Ошибка Avito API без утечки client_secret (в сообщениях ошибок секрет не фигурирует). */
export function avitoErrorText(e: unknown): string {
  if (e instanceof ApiError) return e.message.slice(0, 200);
  return e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка Avito API";
}

/**
 * OAuth2 client_credentials: POST https://api.avito.ru/token (form-urlencoded:
 * grant_type=client_credentials, client_id, client_secret) → { access_token, expires_in }.
 */
async function avitoRequestToken(block: Pick<AvitoBlock, "clientId" | "clientSecret">, fetchImpl?: AvitoFetch): Promise<{ accessToken: string; expiresAt: number }> {
  const body = new URLSearchParams({ grant_type: "client_credentials", client_id: block.clientId, client_secret: block.clientSecret });
  let res: Response;
  try {
    res = await (fetchImpl ?? fetch)(`${AVITO_API_BASE}/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(AVITO_TIMEOUT_MS)
    });
  } catch (e) {
    throw new ApiError("unavailable", `Avito token endpoint недоступен: ${e instanceof Error ? e.message.slice(0, 120) : "ошибка сети"}`);
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    throw new ApiError("unavailable", `Avito token: HTTP ${res.status}${detail ? ` — ${detail}` : ""}`);
  }
  const parsed = (await res.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null;
  const accessToken = typeof parsed?.access_token === "string" ? parsed.access_token : "";
  const expiresIn = typeof parsed?.expires_in === "number" ? parsed.expires_in : 0;
  if (!accessToken || expiresIn <= 0) throw new ApiError("unavailable", "Avito token: пустой или некорректный ответ (access_token/expires_in)");
  return { accessToken, expiresAt: Date.now() + expiresIn * 1000 };
}

/** Кэш действителен? (запас 5 минут до истечения). */
export function avitoTokenValid(cache: { accessToken: string; expiresAt: number } | undefined, now = Date.now()): boolean {
  return !!cache && cache.expiresAt - AVITO_TOKEN_REFRESH_MARGIN_MS > now;
}

/**
 * Действующий access_token: из кэша блока (если живой), иначе новый client_credentials с
 * сохранением в блок avito (перезапись lastOkAt/lastError как побочный эффект успеха).
 */
export async function avitoAccessToken(block: AvitoBlock, deps: { fetchImpl?: AvitoFetch; now?: () => number } = {}): Promise<{ token: string; block: AvitoBlock; fromCache: boolean }> {
  const now = deps.now ?? Date.now;
  if (avitoTokenValid(block.tokenCache, now())) {
    return { token: block.tokenCache!.accessToken, block, fromCache: true };
  }
  const fresh = await avitoRequestToken(block, deps.fetchImpl);
  const next = { ...block, tokenCache: fresh, lastOkAt: now(), lastError: undefined };
  persistAvito(next);
  return { token: fresh.accessToken, block: next, fromCache: false };
}

/**
 * Сохранение блока (кэш токена) — мерж с актуальным блоком воркспейса: маршруты пишут в
 * блок дедуп seenMessages синхронно, а фоновая обработка обновляет токен позже — тупая
 * перезапись потеряла бы дедуп (ретрай создал бы дубль). Токен/статус — из входного блока,
 * дедуп и прочие поля — из свежего. Сбой записи не ломает вызов API.
 */
function persistAvito(block: AvitoBlock): void {
  try {
    const fresh = readAvitoBlock();
    writeAvitoBlock(fresh ? { ...fresh, tokenCache: block.tokenCache, lastOkAt: block.lastOkAt, lastError: block.lastError } : block);
  } catch {
    /* запись кэша некритична */
  }
}

/** Вызов метода Avito API (GET/POST JSON) с Bearer-токеном; клиент авторизуется автоматически. */
async function avitoApiCall<T>(block: AvitoBlock, method: string, path: string, init: { method?: "GET" | "POST"; body?: unknown } = {}, deps: { fetchImpl?: AvitoFetch } = {}): Promise<T> {
  const { token } = await avitoAccessToken(block, { fetchImpl: deps.fetchImpl });
  let res: Response;
  try {
    res = await (deps.fetchImpl ?? fetch)(`${AVITO_API_BASE}${path}`, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, ...(init.body !== undefined ? { "content-type": "application/json" } : {}) },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(AVITO_TIMEOUT_MS)
    });
  } catch (e) {
    throw new ApiError("unavailable", `Avito API ${method} недоступен: ${e instanceof Error ? e.message.slice(0, 120) : "ошибка сети"}`);
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    throw new ApiError("unavailable", `Avito API ${method}: HTTP ${res.status}${detail ? ` — ${detail}` : ""}`);
  }
  const parsed = (await res.json().catch(() => null)) as T | null;
  if (parsed === null) throw new ApiError("unavailable", `Avito API ${method}: пустой или некорректный ответ`);
  return parsed;
}

/** GET /core/v1/accounts/self → { id } (userId профиля продавца). */
export async function avitoGetSelf(block: AvitoBlock, deps: { fetchImpl?: AvitoFetch } = {}): Promise<{ id: number }> {
  return avitoApiCall(block, "accounts/self", "/core/v1/accounts/self", {}, deps);
}

/** POST /messenger/v3/webhook → регистрация URL вебхука (подписка на сообщения). */
export async function avitoRegisterWebhook(block: AvitoBlock, url: string, deps: { fetchImpl?: AvitoFetch } = {}): Promise<void> {
  await avitoApiCall(block, "webhook", "/messenger/v3/webhook", { method: "POST", body: { url } }, deps);
}

/** Разбиение длинного сообщения на части ≤ AVITO_MAX_MESSAGE (по строкам, если возможно). */
export function avitoSplitMessage(text: string): string[] {
  const clean = text.trim();
  if (clean.length <= AVITO_MAX_MESSAGE) return [clean];
  const parts: string[] = [];
  let rest = clean;
  while (rest.length > AVITO_MAX_MESSAGE) {
    let cut = rest.lastIndexOf("\n", AVITO_MAX_MESSAGE);
    if (cut < AVITO_MAX_MESSAGE * 0.5) cut = AVITO_MAX_MESSAGE;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** POST /messenger/v1/accounts/{user_id}/chats/{chat_id}/messages: отправка (части ≤ 4000). */
export async function avitoSendMessage(block: AvitoBlock, chatId: string, text: string, deps: { fetchImpl?: AvitoFetch } = {}): Promise<{ sent: number; chatId: string }> {
  const parts = avitoSplitMessage(text);
  for (const part of parts) {
    await avitoApiCall(block, "sendMessage", `/messenger/v1/accounts/${encodeURIComponent(block.userId)}/chats/${encodeURIComponent(chatId)}/messages`, { method: "POST", body: { text: part } }, deps);
  }
  return { sent: parts.length, chatId };
}

export interface AvitoItem {
  id?: string | number;
  title?: string;
  price?: string | number;
  url?: string;
}

export interface AvitoChatInfo {
  chat: { id?: string; context?: { item?: AvitoItem } };
  users?: Array<{ id: number; name?: string; url?: string }>;
}

/** GET /messenger/v2/accounts/{user_id}/chats/{chat_id}: чат + контекст объявления (item). */
export async function avitoGetChat(block: AvitoBlock, chatId: string, deps: { fetchImpl?: AvitoFetch } = {}): Promise<AvitoChatInfo> {
  return avitoApiCall(block, "getChat", `/messenger/v2/accounts/${encodeURIComponent(block.userId)}/chats/${encodeURIComponent(chatId)}`, {}, deps);
}

/** GET /messenger/v1/accounts/{user_id}/getVoiceFiles?message_id=…: ссылка на голосовое (OGG). */
export async function avitoGetVoiceUrl(block: AvitoBlock, messageId: string, deps: { fetchImpl?: AvitoFetch } = {}): Promise<string | null> {
  const parsed = await avitoApiCall<{ url?: string }>(block, "getVoiceFiles", `/messenger/v1/accounts/${encodeURIComponent(block.userId)}/getVoiceFiles?message_id=${encodeURIComponent(messageId)}`, {}, deps);
  return typeof parsed?.url === "string" && parsed.url ? parsed.url : null;
}

/** Скачивание файла по URL с таймаутом 10 с; > limit байт (по content-length и по факту) — overLimit/null. */
export async function avitoDownloadFile(url: string, limitBytes: number, fetchImpl?: AvitoFetch): Promise<{ bytes: Buffer; mime: string | null } | { overLimit: true } | null> {
  try {
    const res = await (fetchImpl ?? fetch)(url, { signal: AbortSignal.timeout(AVITO_TIMEOUT_MS) });
    if (!res.ok) return null;
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > limitBytes) return { overLimit: true };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > limitBytes) return { overLimit: true };
    return { bytes: buf, mime: res.headers.get("content-type") };
  } catch {
    return null; // недоступный файл — честная пометка, сообщение не роняется
  }
}

/* -------------------------------- привязка диалогов (нативный Авито, вне агрегатора) */

/** Внешний ключ диалога нативного Авито: «avitonative:<userId>:<chatId>» (агрегатор — «provider:channelId:chatKey»). */
export function avitoExternalId(userId: string, chatId: string): string {
  return `avitonative:${userId}:${chatId}`.slice(0, 2000);
}

/** Привязка нативного Avito-диалога: канал avito + ключ avitonative; null — диалог другого канала. */
export function avitoConversationOf(conversation: Conversation): { chatId: string } | null {
  if (conversation.channel !== "avito") return null;
  const parts = (conversation.externalId ?? "").split(":");
  if (parts[0] !== "avitonative" || parts.length < 3) return null;
  return { chatId: parts.slice(2).join(":") };
}
