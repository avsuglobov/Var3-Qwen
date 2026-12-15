import { prepareTelegramIngestCtx, ingestTelegramMessage, type TelegramPollResult } from "@/lib/server/telegram/handle";
import { tgErrorText, tgFetchIncoming } from "@/lib/server/telegram/channel";
import { handleCsatCallbackQuery } from "@/lib/server/csat";
import { readTelegramBlock, writeTelegramBlock } from "@/lib/server/secrets";

/**
 * Загрузка входящих сообщений Telegram в хранилище (этап 22; актуализация Волны 4, Шаг 14).
 * Транспорт long polling: каждый бот читается инкрементально по offset-курсору getUpdates
 * (блок telegram в secrets.json); первый запуск бота курсор только ставит — накопившаяся
 * очередь апдейтов в CRM не заливается (без спама лидами старой перепиской; тот же принцип,
 * что у почты этапа 21). Боты с установленным webhook (webhookUrl бота) опросником
 * пропускаются: getUpdates при активном вебхуке запрещён Telegram (409 Conflict) — апдейты
 * приходят на /api/hook/telegram/<workspaceId>/<botId>. Обработка сообщения — общий код с
 * вебхуком (lib/server/telegram/handle.ts): дедуп по message_id, статусы «Новое», медиа
 * ≤10 МБ в blob (этап 17), привязка к лиду цепочкой chat_id → username → phone (решение
 * этапа 22) или автосоздание лида (канал «telegram») с уведомлением «Новый лид»,
 * маршрутизация на AI-сотрудника (Волна 1, Шаг 2) и авто-ответ по правилу согласования
 * «Ответ клиенту» (Волна 4, Шаг 14). callback_query (нажатие inline-кнопки CSAT) обрабатывается
 * тем же кодом, что и в вебхуке: оценка сохраняется напрямую, answerCallbackQuery, снятие
 * кнопок. Сообщения ботов и edited_message в инбокс не попадают. Ошибка бота не останавливает
 * остальные — причина в lastError блока telegram и логе сервера.
 */

export type { TelegramPollResult } from "@/lib/server/telegram/handle";

/**
 * Один тик загрузки Telegram. deps.fetchImpl инъекцируется в unit-тестах (без сети).
 * Никогда не роняет вызвавший поток: ошибки ботов собираются в результат и lastError.
 */
export async function telegramPollTick(deps: { fetchImpl?: Parameters<typeof tgFetchIncoming>[2] } = {}): Promise<TelegramPollResult> {
  const block = readTelegramBlock();
  const result: TelegramPollResult = { bots: block?.bots.length ?? 0, fetched: 0, leadsCreated: 0, errors: {} };
  if (!block || block.bots.length === 0) return result;

  const ctx = await prepareTelegramIngestCtx();
  const now = Date.now();
  let nextBlock = block;

  for (const bot of block.bots) {
    // Волна 4 (Шаг 14): бот с активным вебхуком принимает апдейты на /api/hook/telegram/…
    // — опрос отключается (getUpdates при активном вебхуке запрещён Telegram: 409 Conflict).
    if (bot.webhookUrl) continue;
    const cursor = block.cursors?.[bot.id]?.offset ?? null;
    const leadsBefore = ctx.leads.length;
    try {
      const incoming = await tgFetchIncoming(bot, cursor, deps.fetchImpl);
      // Первый запуск бота (курсора нет): offset ставится на конец непустой очереди (или 0,
      // если очередь пуста) — накопившаяся история в CRM не заливается, тот же принцип, что
      // у почты этапа 21. Offset 0 после первого тика означает «пропуска не было».
      const firstRun = cursor === null;
      for (const msg of firstRun ? [] : incoming.messages) {
        const item = await ingestTelegramMessage(bot, msg, ctx);
        if (item) result.fetched += 1;
      }
      // Волна 4 (Шаг 14): callback_query (нажатия inline-кнопок CSAT) — тот же обработчик,
      // что у вебхука: оценка сохраняется напрямую, answerCallbackQuery, снятие кнопок.
      for (const callback of incoming.callbacks) {
        await handleCsatCallbackQuery(bot, callback, { fetchImpl: deps.fetchImpl });
      }
      const newOffset = incoming.cursor ?? (firstRun ? 0 : (cursor ?? 0));
      nextBlock = { ...nextBlock, cursors: { ...nextBlock.cursors, [bot.id]: { offset: newOffset } } };
    } catch (e) {
      const message = tgErrorText(e);
      result.errors[bot.name] = message;
      console.warn(`[telegram] бот ${bot.name}: загрузка не выполнена: ${message}`);
    }
    result.leadsCreated += ctx.leads.length - leadsBefore;
  }

  // Ошибки фиксируются в блоке (Настройки → Telegram); успешные боты прошлую ошибку гасят.
  const lastError = { ...block.lastError };
  // R6 (блок A): моменты успешных опросов по боту — источник честного состояния Telegram-канала
  // для пилюли «Состояния» в сайдбаре. Успешный тик перезаписывает момент; при ошибке прежний
  // момент успеха сохраняется (последняя удачная связь), ошибка — в lastError.
  const lastOkAt = { ...block.lastOkAt };
  for (const bot of block.bots) {
    if (bot.webhookUrl) continue; // состояние webhook-бота видно по карточке бота и lastOkAt вебхука
    const err = result.errors[bot.name];
    if (err) lastError[bot.id] = { message: err, at: now };
    else {
      delete lastError[bot.id];
      lastOkAt[bot.id] = now;
    }
  }
  writeTelegramBlock({ ...nextBlock, lastError, lastOkAt });
  return result;
}
