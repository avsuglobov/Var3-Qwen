import { ApiError } from "@/lib/api/types";

/**
 * Лимиты исходящих сообщений Telegram (этап 22, решения пользователя): не больше 60 в час
 * на одного бота (по всем чатам суммарно) и не чаще 1 сообщения в 3 секунды в один чат
 * (защита от флуда). Счётчики — скользящее окно в памяти процесса (globalThis): приложение
 * однопроцессное (ограничение «1 инстанс» задокументировано на этапах 13/17), перезапуск
 * сбрасывает счётчики — для антифлуда это безопасно (Telegram сам бьёт за флуд, лимит
 * лишь наша страховка).
 */

/** Максимум исходящих сообщений в час на бота (решение этапа 22). */
export const TG_HOURLY_LIMIT = 60;
/** Минимальный интервал между сообщениями в один чат, мс (решение этапа 22). */
export const TG_CHAT_GAP_MS = 3_000;
const HOUR_MS = 3_600_000;

interface BotRate {
  /** Отправки бота за последний час — по всем чатам суммарно. */
  hourStamps: number[];
  /** Отправки в конкретный чат за последние 3 секунды — ключ chatId. */
  chats: Record<string, number[]>;
}

type RateState = Record<string, BotRate>;

const globalRate = globalThis as unknown as { __aiwsTgRate?: RateState };

function state(): RateState {
  if (!globalRate.__aiwsTgRate) globalRate.__aiwsTgRate = {};
  return globalRate.__aiwsTgRate;
}

function botState(botId: string, now: number): BotRate {
  const all = state();
  const raw = all[botId] ?? { hourStamps: [], chats: {} };
  const hourStamps = raw.hourStamps.filter((t) => now - t < HOUR_MS);
  const chats: Record<string, number[]> = {};
  for (const [chatId, stamps] of Object.entries(raw.chats)) {
    const fresh = stamps.filter((t) => now - t < TG_CHAT_GAP_MS);
    if (fresh.length > 0) chats[chatId] = fresh;
  }
  const fresh = { hourStamps, chats };
  all[botId] = fresh;
  return fresh;
}

/**
 * Проверка и фиксация исходящего сообщения: сначала обе проверки, потом запись — превышение
 * лимита бросает честный ApiError("unavailable") с ожиданием, запись не делается.
 */
export function tgOutboundCheck(botId: string, chatId: string, now = Date.now()): void {
  const bot = botState(botId, now);
  if (bot.hourStamps.length >= TG_HOURLY_LIMIT) {
    const oldest = bot.hourStamps[0];
    const waitMin = Math.max(1, Math.ceil((HOUR_MS - (now - oldest)) / 60_000));
    throw new ApiError("unavailable", `Лимит исходящих бота исчерпан (60 сообщений в час) — повторите через ~${waitMin} мин`);
  }
  const chatStamps = bot.chats[chatId] ?? [];
  if (chatStamps.length > 0) {
    const last = chatStamps[chatStamps.length - 1];
    const waitSec = Math.ceil((TG_CHAT_GAP_MS - (now - last)) / 1000);
    throw new ApiError("unavailable", `Защита от флуда: в один чат не чаще 1 сообщения в 3 секунды — подождите ${Math.max(1, waitSec)} с`);
  }
}

/** Фиксирует отправленное сообщение в скользящем окне (после успешной отправки). */
export function tgOutboundRecord(botId: string, chatId: string, now = Date.now()): void {
  const bot = botState(botId, now);
  bot.hourStamps.push(now);
  bot.chats[chatId] = [...(bot.chats[chatId] ?? []), now];
}

/** Текущее состояние лимитов бота (для карточки в интерфейсе; сброс — только перезапуск). */
export function tgOutboundUsage(botId: string, now = Date.now()): { lastHour: number; limit: number } {
  return { lastHour: botState(botId, now).hourStamps.length, limit: TG_HOURLY_LIMIT };
}

/** Сброс счётчиков (unit-тесты). */
export function tgOutboundReset(): void {
  delete globalRate.__aiwsTgRate;
}
