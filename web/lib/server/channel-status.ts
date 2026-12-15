import type { IntegrationStatus } from "@/lib/integrations/types";
import { STATUS_FRESH_MS, getIntegrationStatus } from "@/lib/server/integrations";
import { readAiBlock, readMailBlock, readTelegramBlock } from "@/lib/server/secrets";

/**
 * Честные состояния четырёх каналов для пилюль «Состояния» в сайдбаре (R6, блок A):
 * ИИ, Telegram, Почта, CRM. Каждое состояние считается из данных, ничего не выдумывается:
 *  - CRM (int-amocrm) и ИИ-провайдер (int-ai) — через getIntegrationStatus по журналу прогонов
 *    (.data/integration-runs.json): CRM пишут адаптеры check/sync (этап 8), ИИ-провайдер —
 *    «Проверить связь» на экране «ИИ-провайдера» (R6: /api/ai/check теперь пишет прогон int-ai);
 *  - Telegram и Почта — из их блоков secrets.json: планировщики опроса (этапы 21/22) честно
 *    хранят lastError по аккаунту/боту (гасят при успехе) и с R6 — lastOkAt (момент последнего
 *    успешного тика). Опрос и есть «проверка связи» этих каналов: непрерывный трафик, писать
 *    каждый тик в журнал прогонов — спам.
 *
 * Состояния (как у getIntegrationStatus): ok — последний контакт успешный; error — последний
 * контакт с ошибкой (текст ошибки сохраняется); idle — «Не настроено» (нет ключей/аккаунтов/ботов)
 * или «Ключи введены, связь не проверялась» (keys есть, контактов не было); неизвестное состояние
 * клиент помечает сам (журнал не загружен). stale для опрашиваемых каналов нет: опрос идёт
 * непрерывно, состояние определяет последний тик; ИИ-провайдер и CRM — по журналу (stale возможен,
 * клиент отображает его как idle с честной причиной «Давно не запускалась»).
 */

/** Стабильные id каналов: CRM и ИИ-провайдер — записи журнала прогонов (adapterId), Telegram и Почта — расчёт из блоков опроса. */
export const CHANNEL_STATUS_IDS = {
  ai: "int-ai",
  telegram: "int-tg",
  mail: "int-mail",
  crm: "int-amocrm"
} as const;

export type ChannelStatusKey = keyof typeof CHANNEL_STATUS_IDS;

export type ChannelStatuses = Record<ChannelStatusKey, IntegrationStatus>;

/** Данные опросчика канала, по которым считается состояние (блоки telegram/mail secrets.json). */
interface PollBlockState {
  items: readonly { id: string }[];
  lastError?: Record<string, { message: string; at: number }>;
  lastOkAt?: Record<string, number>;
}

function newestAt(record: Record<string, number> | undefined): number | null {
  const values = Object.values(record ?? {});
  return values.length === 0 ? null : Math.max(...values);
}

function newestError(record: Record<string, { message: string; at: number }> | undefined): { message: string; at: number } | null {
  let found: { message: string; at: number } | null = null;
  for (const e of Object.values(record ?? {})) {
    if (!found || e.at > found.at) found = e;
  }
  return found;
}

/**
 * Состояние опрашиваемого канала из его блока:
 *  - нет блока или нет ни одного аккаунта/бота — idle без ключей («Не настроено»);
 *  - есть свежая ошибка тика — error (момент и текст ошибки; lastOkAt — последняя удачная связь);
 *  - был хотя бы один успешный тик — ok («Связь OK», момент = последний успешный тик);
 *  - записи есть, но ни успешных тиков, ни ошибок — idle с ключами («Ключи введены, связь не проверялась»).
 */
function pollChannelStatus(block: PollBlockState | null): IntegrationStatus {
  const hasKeys = block !== null && block.items.length > 0;
  if (!hasKeys) return { state: "idle", lastRunAt: null, lastOkAt: null, lastError: null, freshMs: STATUS_FRESH_MS, hasKeys: false };
  const error = newestError(block.lastError);
  const lastOkAt = newestAt(block.lastOkAt);
  const status: IntegrationStatus = { state: "idle", lastRunAt: null, lastOkAt, lastError: null, freshMs: STATUS_FRESH_MS, hasKeys: true };
  if (error) {
    status.state = "error";
    status.lastRunAt = error.at;
    status.lastError = { at: error.at, message: error.message };
    return status;
  }
  if (lastOkAt !== null) {
    status.state = "ok";
    status.lastRunAt = lastOkAt;
  }
  return status;
}

/** ИИ-провайдер: журнал прогонов int-ai (маршрут /api/ai/check пишет проверку связи); hasKeys — блок ai secrets.json. */
function aiChannelStatus(): IntegrationStatus {
  return getIntegrationStatus(CHANNEL_STATUS_IDS.ai, { hasKeys: readAiBlock() !== null });
}

/** Telegram-канал: состояние из результатов фонового опроса ботов (lastError / lastOkAt блока telegram). */
function telegramChannelStatus(): IntegrationStatus {
  const block = readTelegramBlock();
  return pollChannelStatus({ items: block?.bots ?? [], lastError: block?.lastError, lastOkAt: block?.lastOkAt });
}

/** Почтовый канал: состояние из результатов фонового опроса IMAP (lastError / lastOkAt блока mail). */
function mailChannelStatus(): IntegrationStatus {
  const block = readMailBlock();
  return pollChannelStatus({ items: block?.accounts ?? [], lastError: block?.lastError, lastOkAt: block?.lastOkAt });
}

/** CRM (amoCRM): журнал прогонов адаптера int-amocrm — как у карточки интеграции. */
function crmChannelStatus(): IntegrationStatus {
  return getIntegrationStatus(CHANNEL_STATUS_IDS.crm);
}

/** Состояния всех четырёх каналов разом — один расчёт на ответ маршрута журнала прогонов. */
export function getChannelStatuses(): ChannelStatuses {
  return {
    ai: aiChannelStatus(),
    telegram: telegramChannelStatus(),
    mail: mailChannelStatus(),
    crm: crmChannelStatus()
  };
}
