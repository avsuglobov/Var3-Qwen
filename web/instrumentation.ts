/**
 * Этап 13: точка старта серверных планировщиков — авто-синхронизации (этапы 13–14), фонового
 * опроса почты (этап 21), Telegram (этап 22), дедлайнов задач (этап 23), календарного
 * канала CalDAV (этап 24) и периодических отчётов на email (этап 25). register() Next.js
 * вызывает один раз при поднятии сервера (`next start` и dev); в edge-рантайме, на сборке
 * и в unit-тестах планировщики не стартуют. Повторный вызов и dev-HMR безопасны: таймеры
 * идемпотентны в startAutoSync, startMailPoller, startTelegramPoller, startDueChecker и
 * startCalendarPoller/startRemindersChecker/startReportsChecker (globalThis).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startAutoSync } = await import("@/lib/server/auto-sync");
    startAutoSync();
    const { startMailPoller } = await import("@/lib/server/mail/poller");
    startMailPoller();
    const { startTelegramPoller } = await import("@/lib/server/telegram/poller");
    startTelegramPoller();
    const { startDueChecker } = await import("@/lib/server/events/due-checker");
    startDueChecker();
    const { startCalendarPoller } = await import("@/lib/server/calendar/poller");
    startCalendarPoller();
    const { startRemindersChecker } = await import("@/lib/server/calendar/reminders");
    startRemindersChecker();
    const { startReportsChecker } = await import("@/lib/server/reports/report");
    startReportsChecker();
  }
}
