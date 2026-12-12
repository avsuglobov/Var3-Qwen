import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import type { CsatRequest } from "@/lib/integrations/types";
import { readMessengerBlock, readCsatBlock, readTelegramBlock, writeCsatBlock } from "@/lib/server/secrets";
import { registerPublicRoute, currentWorkspaceOrDefault } from "@/lib/server/workspaces";
import { isMessengerChannel, messengerConversationOf, sendMessengerMessage } from "@/lib/server/messenger";
import { tgAnswerCallbackQuery, tgEditMessageReplyMarkup, tgSendMessage, type TgCallbackQuery, type TgFetch } from "@/lib/server/telegram/api";
import { readVkBlock, readAvitoBlock } from "@/lib/server/secrets";
import { vkConversationOf, vkCsatKeyboard, vkSendMessage } from "@/lib/server/vk/api";
import { avitoConversationOf, avitoSendMessage } from "@/lib/server/avito/api";
import type { VkBlock } from "@/lib/integrations/types";
import { getServerStore } from "@/lib/server/store";
import type { Conversation } from "@/lib/schemas";

/**
 * Оценка качества обслуживания — CSAT (Волна 3, Шаг 9). Единая серверная логика:
 *  — при закрытии диалога (статус «Обработано») создаётся ровно одна заявка на оценку
 *    (дедуп по conversationId / tgMessageId — повторное закрытие не спамит клиента);
 *  — заявка хранится в блоке csat секретов воркспейса (изоляция по workspaceId), её токен
 *    регистрируется в реестре публичных маршрутов (kind "rate") и открывает страницу
 *    /rate/<token> — публичную короткую ссылку оценки;
 *  — Telegram: клиенту отправляется сообщение с inline-кнопками 👍/👎 (url-кнопки Bot API,
 *    ведут на /rate/<token>?score=5 / ?score=1); мессенджеры: короткая ссылка текстом
 *    (агрегаторы кнопок не гарантируют); веб-виджет: интерактивный блок звёзд в самом чате
 *    (компонент WidgetChat, состояние — rating в ответе GET /api/widget/<token>/messages);
 *  — оценка ставится один раз: повторная отправка — честный 409 (защита от накрутки);
 *  — итоги считает чистая функция csatStats (lib/selectors/csat.ts) по заявкам воркспейса.
 */

/** Новый токен публичной оценки: префикс + случайная часть (ID_RE-совместимый). */
export function newRateToken(): string {
  return `rt-${randomUUID().replaceAll("-", "").slice(0, 24)}`;
}

/** Заявки на оценку воркспейса (новые в конце; блок csat секретов). */
export function listCsatRequests(): CsatRequest[] {
  return readCsatBlock()?.requests ?? [];
}

function saveRequests(requests: CsatRequest[]): void {
  writeCsatBlock({ requests: requests.slice(-2000) });
}

/** Заявка по токену страницы /rate/<token>; null — токен неизвестен. */
export function csatRequestByToken(token: string): CsatRequest | null {
  return listCsatRequests().find((r) => r.token === token) ?? null;
}

/** Заявка закрытого диалога (для состояния блока оценки в виджете и дедупа); null — заявки нет. */
export function csatRequestForConversation(conversationId: string): CsatRequest | null {
  return listCsatRequests().find((r) => r.conversationId === conversationId) ?? null;
}

/** Состояние блока оценки в веб-виджете: заявка есть и оценка ещё не поставлена. */
export function ratingStateForConversation(conversationId: string | undefined): { asked: boolean; score: number | null; comment: string | null } {
  const request = conversationId ? csatRequestForConversation(conversationId) : null;
  if (!request) return { asked: false, score: null, comment: null };
  return { asked: request.score === undefined, score: request.score ?? null, comment: request.comment ?? null };
}

/** Публичный адрес приложения из заголовков запроса (или AIWS_PUBLIC_URL) — для ссылок /rate/<token>. */
export function publicOriginOf(req: Request): string {
  const env = (process.env.AIWS_PUBLIC_URL ?? "").trim();
  if (env) return env.replace(/\/+$/, "");
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000").trim();
  const proto = (req.headers.get("x-forwarded-proto") ?? "http").split(",")[0]?.trim() || "http";
  return `${proto}://${host}`;
}

/** Снимок диалога для заявки: контакт, сотрудник, отвечал ли человек. */
async function dialogSnapshot(conversation: Conversation): Promise<{ contactName: string; agentId: string | null; agentName: string | null; handledByHuman: boolean }> {
  const agent = conversation.agentId ? await getServerStore().api.agents.get(conversation.agentId) : undefined;
  return {
    contactName: conversation.contactName.slice(0, 300),
    agentId: conversation.agentId ?? null,
    agentName: agent?.name ?? null,
    handledByHuman: conversation.messages.some((m) => m.from === "human")
  };
}

async function baseRequest(conversation: Conversation, channel: "widget" | "messenger" | "vk" | "avito"): Promise<CsatRequest> {
  const snapshot = await dialogSnapshot(conversation);
  return {
    token: newRateToken(),
    channel,
    conversationId: conversation.id,
    contactName: snapshot.contactName,
    agentId: snapshot.agentId ?? undefined,
    agentName: snapshot.agentName ?? undefined,
    handledByHuman: snapshot.handledByHuman,
    createdAt: Date.now()
  };
}

/**
 * Создание заявки на оценку закрытого диалога (widget/messenger). Диалог не из этих
 * каналов (email и пр.) — null: короткая ссылка всё равно не доставится. Заявка уже есть
 * (повторное закрытие) — null без дублей. Токен регистрируется в реестре публичных
 * маршрутов; для мессенджеров ссылка отправляется текстом (честный сбой доставки не
 * роняет закрытие диалога — заявка и ссылка уже существуют).
 */
export async function createDialogCsatRequest(conversation: Conversation, origin: string, deps: { fetchImpl?: typeof fetch } = {}): Promise<CsatRequest | null> {
  // Волна 5 (Шаг 20/21): нативные каналы ВКонтакте (inline-клавиатура callback-кнопок) и
  // Авито (текстовая ссылка /rate/<token> — inline-кнопок у Авито нет). Проверка нативных
  // каналов ПЕРЕД isMessengerChannel: "vk"/"avito" входят и в список мессенджеров, но
  // нативные ключи («vknative:…» / «avitonative:…») отличаются от каналов агрегатора.
  const vkPeer = conversation.channel === "vk" ? vkConversationOf(conversation) : null;
  const vkBlock = vkPeer ? readVkBlock() : null;
  const avitoChat = conversation.channel === "avito" ? avitoConversationOf(conversation) : null;
  const avitoBlock = avitoChat ? readAvitoBlock() : null;
  const channel = vkPeer && vkBlock ? ("vk" as const) : avitoChat && avitoBlock ? ("avito" as const) : conversation.channel === "site" ? ("widget" as const) : isMessengerChannel(conversation.channel) ? ("messenger" as const) : null;
  if (!channel) return null;
  if (csatRequestForConversation(conversation.id)) return null;
  const request = await baseRequest(conversation, channel);
  if (channel === "vk" && vkPeer) {
    (request as CsatRequest & { chatId?: string }).chatId = vkPeer.peerId.slice(0, 60);
  }
  saveRequests([...listCsatRequests(), request]);
  await registerPublicRoute("rate", request.token, currentWorkspaceOrDefault());
  if (channel === "avito" && avitoBlock && avitoChat) {
    // Авито: inline-кнопок нет — короткая ссылка на страницу оценки текстом (как у мессенджеров).
    try {
      await avitoSendMessage(avitoBlock as never, avitoChat.chatId, `Спасибо за обращение! Оцените, пожалуйста, качество поддержки: ${origin.replace(/\/+$/, "")}/rate/${request.token}`, { fetchImpl: deps.fetchImpl as never });
    } catch {
      /* ошибка доставки видна в lastError блока avito — повторно не спамим */
    }
  }
  if (channel === "vk" && vkBlock && vkPeer) {
    // Inline-клавиатура в ВК — best effort: сбой доставки не роняет закрытие диалога.
    try {
      await vkSendMessage(vkBlock as VkBlock, vkPeer.peerId, "Спасибо за обращение! Оцените, пожалуйста, качество поддержки:", { fetchImpl: deps.fetchImpl as never, keyboard: vkCsatKeyboard(request.token) });
    } catch {
      /* ошибка доставки видна в lastError блока vk — повторно не спамим */
    }
  }
  if (channel === "messenger") {
    // Ссылка оценки в мессенджер — best effort: сбой доставки не должен ломать закрытие диалога.
    const link = messengerConversationOf(conversation);
    const block = readMessengerBlock();
    if (link && block) {
      try {
        await sendMessengerMessage(link.channel, link.chatKey, `Спасибо за обращение! Оцените, пожалуйста, качество обслуживания: ${origin}/rate/${request.token}`, deps.fetchImpl);
      } catch {
        /* ошибка доставки видна в lastError канала — повторно не спамим */
      }
    }
  }
  return request;
}

/**
 * Inline-кнопки мгновенной оценки (Волна 4, Шаг 14): callback_data «csat:<token>:<score>» —
 * оценка ставится в 1 клик прямо в Telegram (без перехода на /rate/<token>). Короткая ссылка
 * /rate/<token> остаётся рабочим запасным способом (веб-виджет, мессенджеры).
 */
export function telegramCsatButtons(token: string): Array<Array<{ text: string; callback_data: string }>> {
  return [
    [1, 2, 3, 4, 5].map((score) => ({ text: `${score} ★`, callback_data: `csat:${token}:${score}` }))
  ];
}

/** Разбор callback_data кнопки оценки: «csat:<token>:<score>»; null — формат не совпал. */
export function parseCsatCallbackData(data: string | undefined): { token: string; score: number } | null {
  if (!data) return null;
  const parts = data.split(":");
  if (parts.length !== 3 || parts[0] !== "csat") return null;
  const token = parts[1] ?? "";
  const score = Number(parts[2]);
  if (!token || !Number.isInteger(score) || score < 1 || score > 5) return null;
  return { token, score };
}

/**
 * Обработка callback_query (Волна 4, Шаг 14): нажатие inline-кнопки оценки. Данные кнопки
 * не формата csat — null (не наш callback, обработка не выполняется). Оценка сохраняется
 * напрямую через submitCsatRating (одна заявка — одна оценка: повтор — «уже принята» без
 * ошибки), клиент получает мгновенный ответ «Спасибо за оценку!» (answerCallbackQuery),
 * кнопки снимаются с сообщения (editMessageReplyMarkup) — сообщение обновляется в чате.
 * Ошибка Bot API не роняет оценку: она уже сохранена в блоке csat секретов.
 */
export async function handleCsatCallbackQuery(bot: { id: string; name: string; token: string }, callback: TgCallbackQuery, deps: { fetchImpl?: TgFetch } = {}): Promise<{ handled: boolean; score?: number; reason?: string }> {
  const parsed = parseCsatCallbackData(callback.data);
  if (!parsed) return { handled: false, reason: "не csat-кнопка" };
  const chatId = callback.message?.chat?.id ?? null;
  const messageId = callback.message?.message_id ?? null;
  try {
    await submitCsatRating(parsed.token, parsed.score);
    await tgAnswerCallbackQuery(bot.token, callback.id, `Спасибо за оценку: ${parsed.score}/5!`, { fetchImpl: deps.fetchImpl });
    if (chatId && messageId) await tgEditMessageReplyMarkup(bot.token, String(chatId), messageId, { fetchImpl: deps.fetchImpl });
    return { handled: true, score: parsed.score };
  } catch (e) {
    // Честные ответы клиенту: неизвестный токен / уже оценено; остальное — общая формулировка.
    const message = e instanceof Error ? e.message : "";
    const text = message.includes("не найдена") ? "Ссылка оценки устарела" : message.includes("уже принята") ? "Оценка уже принята — спасибо!" : "Не удалось принять оценку";
    try {
      await tgAnswerCallbackQuery(bot.token, callback.id, text, { fetchImpl: deps.fetchImpl });
    } catch {
      /* Bot API недоступен — оценка уже сохранена или честно отклонена, повтор не требуется */
    }
    return { handled: false, reason: text };
  }
}

/**
 * Заявка на оценку закрытого сообщения Telegram + inline-кнопки мгновенной оценки
 * (callback_data, Волна 4, Шаг 14 — оценка в 1 клик без выхода из чата). Бот не найден —
 * заявка всё равно создаётся (ссылка из аналитики/диалогов работает), кнопки не
 * отправляются — причина в lastError бота.
 */
export async function createTelegramCsatRequest(tgItem: { id: string; botId: string; chatId: string; from: string; agentId?: string | null }, origin: string, deps: { fetchImpl?: TgFetch } = {}): Promise<CsatRequest | null> {
  const existing = listCsatRequests().find((r) => r.tgMessageId === tgItem.id);
  if (existing) return null;
  const agent = tgItem.agentId ? await getServerStore().api.agents.get(tgItem.agentId) : undefined;
  const request: CsatRequest = {
    token: newRateToken(),
    channel: "telegram",
    tgMessageId: tgItem.id,
    botId: tgItem.botId,
    chatId: tgItem.chatId,
    contactName: tgItem.from.slice(0, 300),
    agentId: tgItem.agentId ?? undefined,
    agentName: agent?.name ?? undefined,
    createdAt: Date.now()
  };
  saveRequests([...listCsatRequests(), request]);
  await registerPublicRoute("rate", request.token, currentWorkspaceOrDefault());
  const bot = readTelegramBlock()?.bots.find((b) => b.id === tgItem.botId);
  if (bot) {
    try {
      await tgSendMessage(
        bot.token,
        tgItem.chatId,
        "Спасибо за обращение! Оцените, пожалуйста, качество поддержки:",
        { fetchImpl: deps.fetchImpl },
        { buttons: telegramCsatButtons(request.token) }
      );
    } catch {
      /* ошибка отправки видна в lastError бота при следующем опросе — заявку не откатываем */
    }
  }
  return request;
}

export interface CsatSubmitResult {
  ok: true;
  score: number;
}

/**
 * Оценка по токену: токен неизвестен — 404; уже оценено — 409 (повторная накрутка
 * невозможна: одна заявка — одна оценка). Комментарий опционален (≤500 знаков).
 */
export async function submitCsatRating(token: string, score: number, comment?: string): Promise<CsatSubmitResult> {
  const requests = listCsatRequests();
  const request = requests.find((r) => r.token === token);
  if (!request) throw new ApiError("not_found", "Страница оценки не найдена или ссылка устарела");
  if (request.score !== undefined) {
    throw new ApiError("duplicate", "Оценка по этой ссылке уже принята — повторно проголосовать нельзя");
  }
  const cleanComment = (comment ?? "").trim().slice(0, 500);
  const updated = requests.map((r) =>
    r.token === token ? { ...r, score, ...(cleanComment ? { comment: cleanComment } : {}), ratedAt: Date.now() } : r
  );
  saveRequests(updated);
  return { ok: true, score };
}

/* ------------------------------------------------ Повторный запрос оценки (Волна 4, Шаг 17) */

/** Кулдаун повторного запроса оценки: не чаще раза в час (защита клиента от спама). */
export const CSAT_RESEND_COOLDOWN_MS = 60 * 60 * 1000;

/** Честный текст кулдауна: сколько минут осталось до следующего запроса. */
export function resendCooldownLeft(request: { resentAt?: number; createdAt: number }, now = Date.now()): number {
  const lastSent = request.resentAt ?? request.createdAt;
  return Math.max(0, Math.ceil((lastSent + CSAT_RESEND_COOLDOWN_MS - now) / 60_000));
}

/**
 * Повторный запрос оценки закрытого диалога (Волна 4, Шаг 17) — кнопка в карточке диалога.
 * Заявки нет — создаётся и доставляется как при закрытии; оценка уже стоит — честный 409;
 * кулдаун (не чаще раза в час) — 429. Виджет: блок звёзд и так показывается в чате при
 * открытии — повторная доставка не требуется; мессенджеры: короткая ссылка отправляется
 * текстом (best effort, как при создании).
 */
export async function resendConversationCsatRequest(
  conversation: Conversation,
  origin: string,
  deps: { fetchImpl?: typeof fetch } = {}
): Promise<{ ok: true; token: string; resent: boolean; message: string }> {
  const existing = csatRequestForConversation(conversation.id);
  if (existing && existing.score !== undefined) {
    throw new ApiError("duplicate", "Оценка уже принята — повторный запрос не нужен");
  }
  if (existing) {
    const minutes = resendCooldownLeft(existing);
    if (minutes > 0) throw new ApiError("rate_limit", `Повторный запрос уже отправлялся — следующий можно через ${minutes} мин`);
  }
  const request = existing ?? (await createDialogCsatRequest(conversation, origin, deps));
  if (!request) {
    throw new ApiError("validation", "Для этого канала запрос оценки недоступен — работает для виджета, мессенджеров, ВКонтакте и Авито");
  }
  // Волна 5 (Шаг 21): повторная отправка ссылки оценки в Авито (кулдаун проверён выше).
  if (existing && request.channel === "avito") {
    const avitoBlock = readAvitoBlock();
    const chat = avitoConversationOf(conversation);
    if (avitoBlock && chat) {
      try {
        await avitoSendMessage(avitoBlock as never, chat.chatId, `Напоминаем: оцените, пожалуйста, качество поддержки: ${origin.replace(/\/+$/, "")}/rate/${request.token}`, { fetchImpl: deps.fetchImpl as never });
      } catch {
        /* ошибка доставки видна в lastError блока avito — заявку не откатываем */
      }
    }
  }
  // Волна 5 (Шаг 20): повторная отправка inline-клавиатуры ВКонтакте (кулдаун проверён выше).
  if (existing && request.channel === "vk") {
    const vkBlock = readVkBlock();
    const peer = vkConversationOf(conversation);
    if (vkBlock && peer) {
      try {
        await vkSendMessage(vkBlock as VkBlock, peer.peerId, "Напоминаем: оцените, пожалуйста, качество поддержки:", { fetchImpl: deps.fetchImpl as never, keyboard: vkCsatKeyboard(request.token) });
      } catch {
        /* ошибка доставки видна в lastError блока vk — заявку не откатываем */
      }
    }
  }
  if (existing && request.channel === "messenger") {
    const link = messengerConversationOf(conversation);
    const block = readMessengerBlock();
    if (link && block) {
      try {
        await sendMessengerMessage(link.channel, link.chatKey, `Напоминаем: оцените, пожалуйста, качество обслуживания: ${origin}/rate/${request.token}`, deps.fetchImpl);
      } catch {
        /* ошибка доставки видна в lastError канала — заявку не откатываем */
      }
    }
  }
  if (existing) {
    saveRequests(listCsatRequests().map((r) => (r.token === request.token ? { ...r, resentAt: Date.now() } : r)));
    return { ok: true, token: request.token, resent: true, message: "Запрос оценки отправлен клиенту повторно" };
  }
  return { ok: true, token: request.token, resent: false, message: "Запрос оценки создан и отправлен клиенту" };
}

/**
 * Повторный запрос оценки по закрытому сообщению Telegram (Волна 4, Шаг 17): inline-кнопки
 * отправляются в чат заново. Заявки нет — 404 (создание оценки привязано к закрытию
 * сообщения, повторное «закрытие» не выполняется кнопкой), оценка уже стоит — 409,
 * кулдаун — 429; бот не настроен — честная ошибка, заявка не изменяется.
 */
export async function resendTelegramCsatRequest(tgMessageId: string, deps: { fetchImpl?: TgFetch } = {}): Promise<{ ok: true; token: string; message: string }> {
  const request = listCsatRequests().find((r) => r.tgMessageId === tgMessageId);
  if (!request) throw new ApiError("not_found", "Заявка на оценку для этого сообщения не найдена");
  if (request.score !== undefined) throw new ApiError("duplicate", "Оценка уже принята — повторный запрос не нужен");
  const bot = readTelegramBlock()?.bots.find((b) => b.id === request.botId);
  if (!bot || !request.chatId) throw new ApiError("unavailable", "Бот для этого диалога не настроен — отправить кнопки не удалось");
  const minutes = resendCooldownLeft(request);
  if (minutes > 0) throw new ApiError("rate_limit", `Повторный запрос уже отправлялся — следующий можно через ${minutes} мин`);
  await tgSendMessage(
    bot.token,
    request.chatId,
    "Напоминаем: оцените, пожалуйста, качество поддержки:",
    { fetchImpl: deps.fetchImpl },
    { buttons: telegramCsatButtons(request.token) }
  );
  saveRequests(listCsatRequests().map((r) => (r.token === request.token ? { ...r, resentAt: Date.now() } : r)));
  return { ok: true, token: request.token, message: "Кнопки оценки отправлены в Telegram повторно" };
}
