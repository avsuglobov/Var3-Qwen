import { randomInt } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import type { VkBlock } from "@/lib/integrations/types";
import type { Conversation } from "@/lib/schemas";

/**
 * VK API клиент (Волна 5, Шаг 20): один вызов vkApiCall (POST https://api.vk.com/method/<method>,
 * access_token + v из блока vk) с таймаутом 10 с и честным разбором { response, error }.
 * Исходящая отправка — messages.send (peer_id, random_id, message; разбиение длинных сообщений
 * > 4000 символов на части — лимит VK), CSAT-клавиатура — inline keyboard с callback-кнопками,
 * уведомление о нажатии — messages.sendMessageEventAnswer. Скачивание вложений — по URL из
 * объекта апдейта с таймаутом 10 с и лимитом STT/вложений до чтения тела.
 * fetchImpl инъекцируется в тестах (сеть не используется).
 */

/** Таймаут одного запроса к VK API, мс. */
export const VK_TIMEOUT_MS = 10_000;

/** Лимит одного сообщения VK, символов (messages.send). */
export const VK_MAX_MESSAGE = 4000;

export type VkFetch = typeof fetch;

/** Ошибка VK API без утечки токена (в сообщениях ошибок токен не фигурирует). */
export function vkErrorText(e: unknown): string {
  if (e instanceof ApiError) return e.message.slice(0, 200);
  return e instanceof Error ? e.message.slice(0, 200) : "неизвестная ошибка VK API";
}

/** Ответ метода VK API: response или честная ошибка error_code/error_description. */
type VkResponse<T> = { response?: T; error?: { error_code?: number; error_msg?: string } };

/** Один вызов метода VK API: params → form-urlencoded (VK принимает form), токен и v добавляются здесь. */
export async function vkApiCall<T = unknown>(config: Pick<VkBlock, "accessToken" | "apiVersion">, method: string, params: Record<string, string | number | undefined>, fetchImpl?: VkFetch): Promise<T> {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) body.set(k, String(v));
  }
  body.set("access_token", config.accessToken);
  body.set("v", (config.apiVersion ?? "5.199").trim() || "5.199");
  let res: Response;
  try {
    res = await (fetchImpl ?? fetch)(`https://api.vk.com/method/${method}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(VK_TIMEOUT_MS)
    });
  } catch (e) {
    throw new ApiError("unavailable", `VK API недоступен (${method}): ${e instanceof Error ? e.message.slice(0, 120) : "ошибка сети"}`);
  }
  if (!res.ok) throw new ApiError("unavailable", `VK API ${method}: HTTP ${res.status}`);
  const parsed = (await res.json().catch(() => null)) as VkResponse<T> | null;
  if (!parsed) throw new ApiError("unavailable", `VK API ${method}: пустой или некорректный ответ`);
  if (parsed.error) {
    throw new ApiError("unavailable", `VK API ${method}: ошибка ${parsed.error.error_code ?? "?"} — ${parsed.error.error_msg ?? "без описания"}`);
  }
  return parsed.response as T;
}

/** random_id для messages.send: уникальность на стороне клиента — VK не дублирует отправку при ретрае. */
export function vkRandomId(): number {
  return randomInt(1, 2_147_483_647);
}

/** Разбиение длинного сообщения на части ≤ VK_MAX_MESSAGE (по строкам, если возможно). */
export function vkSplitMessage(text: string): string[] {
  const clean = text.trim();
  if (clean.length <= VK_MAX_MESSAGE) return [clean];
  const parts: string[] = [];
  let rest = clean;
  while (rest.length > VK_MAX_MESSAGE) {
    let cut = rest.lastIndexOf("\n", VK_MAX_MESSAGE);
    if (cut < VK_MAX_MESSAGE * 0.5) cut = VK_MAX_MESSAGE;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

export interface VkKeyboardButton {
  action: { type: "callback" | "text"; label: string; payload?: string };
  color?: string;
}

export interface VkKeyboard {
  buttons: VkKeyboardButton[][];
  inline: boolean;
}

/** Отправка сообщения в чат VK: peer_id + random_id; длинный текст разбивается на части ≤ 4000. */
export async function vkSendMessage(config: VkBlock, peerId: string, text: string, deps: { fetchImpl?: VkFetch; keyboard?: VkKeyboard } = {}): Promise<{ sent: number; peerId: string }> {
  const parts = vkSplitMessage(text);
  for (const [i, part] of parts.entries()) {
    await vkApiCall(config, "messages.send", {
      peer_id: peerId,
      random_id: vkRandomId(),
      message: part,
      // Клавиатура — только на последней части (CSAT: кнопки не отрываются от текста).
      ...(deps.keyboard && i === parts.length - 1 ? { keyboard: JSON.stringify(deps.keyboard) } : {})
    }, deps.fetchImpl);
  }
  return { sent: parts.length, peerId };
}

/** users.get: имя и фамилия пользователя (photo/can_write_blocked_message не запрашиваются). */
export async function vkUsersGet(config: VkBlock, userIds: string[], fetchImpl?: VkFetch): Promise<Array<{ id: number; first_name?: string; last_name?: string }>> {
  return vkApiCall(config, "users.get", { user_ids: userIds.join(","), fields: "" }, fetchImpl);
}

/** groups.getById: проверка подключения (карточка «Проверить подключение»). */
export async function vkGroupsGetById(config: VkBlock, fetchImpl?: VkFetch): Promise<{ id?: number; name?: string; screen_name?: string }> {
  const response = await vkApiCall<{ groups?: Array<{ id: number; name?: string; screen_name?: string }> }>(config, "groups.getById", { group_id: config.groupId }, fetchImpl);
  const group = (response.groups ?? [])[0] ?? {};
  return { id: group.id, name: group.name, screen_name: group.screen_name };
}

/** messages.sendMessageEventAnswer: всплывающее уведомление при нажатии callback-кнопки. */
export async function vkSendMessageEventAnswer(config: VkBlock, eventId: string, userId: string, peerId: string, text: string, fetchImpl?: VkFetch): Promise<void> {
  await vkApiCall(config, "messages.sendMessageEventAnswer", { event_id: eventId, user_id: userId, peer_id: peerId, event_data: JSON.stringify({ type: "show_snackbar", text }) }, fetchImpl);
}

/** Скачивание вложения по URL с таймаутом 10 с; > limit байт (по content-length и по факту) — null до чтения тела. */
export async function vkDownloadFile(url: string, limitBytes: number, fetchImpl?: VkFetch): Promise<{ bytes: Buffer; mime: string | null } | { overLimit: true } | null> {
  try {
    const res = await (fetchImpl ?? fetch)(url, { signal: AbortSignal.timeout(VK_TIMEOUT_MS) });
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

/** Лимит вложения сообщения (для photo/doc — хранение в диалоге ≤ 1 МБ, как у вложений виджета). */
export const VK_ATTACHMENT_LIMIT = 1_048_576;

/* --------------------------------------------------------------- привязка диалогов и CSAT-клавиатура */

/** Внешний ключ диалога нативного ВК: «vknative:<groupId>:<peerId>» (не пересекается с агрегатором «provider:channelId:chatKey»). */
export function vkExternalId(groupId: string, peerId: string): string {
  return `vknative:${groupId}:${peerId}`.slice(0, 2000);
}

/** Привязка нативного VK-диалога: канал vk + ключ vknative; null — диалог другого канала. */
export function vkConversationOf(conversation: Conversation): { peerId: string } | null {
  if (conversation.channel !== "vk") return null;
  const parts = (conversation.externalId ?? "").split(":");
  if (parts[0] !== "vknative" || parts.length < 3) return null;
  return { peerId: parts.slice(2).join(":") };
}

/** Inline-клавиатура CSAT для VK: callback-кнопки 1–5 (payload «csat:<token>:<score>»). */
export function vkCsatKeyboard(token: string): VkKeyboard {
  const row: VkKeyboardButton[] = [1, 2, 3, 4, 5].map((score) => ({
    action: { type: "callback", label: `${score} ★`, payload: `csat:${token}:${score}` },
    color: "secondary"
  }));
  return { buttons: [row], inline: true };
}

