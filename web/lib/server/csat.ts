import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import type { CsatRequest } from "@/lib/integrations/types";
import { readMessengerBlock, readCsatBlock, readTelegramBlock, writeCsatBlock } from "@/lib/server/secrets";
import { registerPublicRoute, currentWorkspaceOrDefault } from "@/lib/server/workspaces";
import { isMessengerChannel, messengerConversationOf, sendMessengerMessage } from "@/lib/server/messenger";
import { tgSendMessage } from "@/lib/server/telegram/api";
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

async function baseRequest(conversation: Conversation, channel: "widget" | "messenger"): Promise<CsatRequest> {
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
  const channel = conversation.channel === "site" ? ("widget" as const) : isMessengerChannel(conversation.channel) ? ("messenger" as const) : null;
  if (!channel) return null;
  if (csatRequestForConversation(conversation.id)) return null;
  const request = await baseRequest(conversation, channel);
  saveRequests([...listCsatRequests(), request]);
  await registerPublicRoute("rate", request.token, currentWorkspaceOrDefault());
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
 * Заявка на оценку закрытого сообщения Telegram + inline-кнопки 👍/👎 (url-кнопки Bot API
 * на /rate/<token>?score=…). Бот не найден — заявка всё равно создаётся (ссылка из
 * аналитики/диалогов работает), кнопки не отправляются — причина в lastError бота.
 */
export async function createTelegramCsatRequest(tgItem: { id: string; botId: string; chatId: string; from: string; agentId?: string | null }, origin: string, deps: { fetchImpl?: typeof fetch } = {}): Promise<CsatRequest | null> {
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
        {
          buttons: [
            [
              { text: "👍 Понравилось", url: `${origin}/rate/${request.token}?score=5` },
              { text: "👎 Не понравилось", url: `${origin}/rate/${request.token}?score=1` }
            ]
          ]
        }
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
