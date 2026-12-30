/**
 * Этап 13: точка старта серверных планировщиков — авто-синхронизации (этапы 13–14), фонового
 * опроса почты (этап 21), Telegram (этап 22), дедлайнов задач (этап 23), календарного
 * канала CalDAV (этап 24), периодических отчётов на email (этап 25) и schedule-правил
 * автоматизаций (этап 27). register() Next.js вызывает один раз при поднятии сервера
 * (`next start` и dev); в edge-рантайме, на сборке и в unit-тестах планировщики не стартуют.
 * Повторный вызов и dev-HMR безопасны: таймеры идемпотентны в startAutoSync, startMailPoller,
 * startTelegramPoller, startDueChecker, startCalendarPoller/startRemindersChecker/
 * startReportsChecker, startWorkflowScheduler (этап 27) и расписания резервных копий
 * startBackupTicker (этап 29; globalThis).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // W-2.1.1c: load TAC signing keys before any application services start.
    // Missing, unsafe or cross-environment keyrings block the server (no fallback).
    const { loadTacKeyringFromEnvironment } = await import("@/lib/server/tac/keys");
    try {
      loadTacKeyringFromEnvironment();
    } catch (error) {
      // Next.js may keep its HTTP listener alive after a rejected instrumentation hook.
      // Exit synchronously so an invalid/missing keyring can never leave a "Ready" server.
      console.error(
        "[TAC] startup rejected; terminating server (fail-closed):",
        error instanceof Error ? error.message : "unknown keyring error",
      );
      process.exit(1);
    }
    // R4A: код установки первой администраторской учётной записи — на свежей установке в
    // production генерируется, печатается в консоль и пишется в .data/setup-token (0600).
    const { ensureSetupCode } = await import("@/lib/server/setup-token");
    ensureSetupCode();
    // Этап 2 (fail-closed): проверка обязательной production-конфигурации ДО миграции секретов —
    // production без DATABASE_URL или с общеизвестным паролем БД не стартует (значения не выводятся).
    const { assertProductionConfig } = await import("@/lib/server/production-config");
    assertProductionConfig();
    // Промпт 1.1 (Шаг 2/3) + этап 2 (fail-closed): политика мастер-ключа — production без
    // AIWS_MASTER_KEY и без существующего master.key блокирует старт; существующий файловый
    // ключ продолжает работать (совместимость, однократное предупреждение); AIWS_REQUIRE_MASTER_KEY=1
    // блокирует старт в любом окружении; затем автомиграция открытых/legacy файлов секретов
    // (secrets.json и secrets-ws/*) в конверт {encrypted:true,v:1}, если ключ задан
    // (работающая установка переводится при старте).
    const { ensureMasterKeyPolicy } = await import("@/lib/server/crypto");
    ensureMasterKeyPolicy();
    try {
      const { migrateSecretsFiles } = await import("@/lib/server/secrets");
      const migrated = migrateSecretsFiles();
      if (migrated.length > 0) console.log(`[secrets] автомиграция на шифрование: ${migrated.length} файл(ов)`);
    } catch (e) {
      console.warn("[secrets] автомиграция файлов секретов не выполнена:", e instanceof Error ? e.message : e);
    }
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
    // Этап 34: выгрузка лидов наружу по расписанию (intervalHours 0 — только вручную)
    const { startOutboundChecker } = await import("@/lib/server/outbound");
    startOutboundChecker();
    // Durable PostgreSQL outbox polling recovers pending/expired-lease deliveries after process restart.
    const { startOutboxWorker } = await import("@/lib/server/outbox");
    startOutboxWorker();
    const { startWorkflowScheduler } = await import("@/lib/server/workflows/scheduler");
    startWorkflowScheduler();
    const { startBackupTicker } = await import("@/lib/server/backups");
    startBackupTicker();
    // Волна 4 (Шаг 17): SMTP-дайджест сводки для администраторов (off/daily/weekly, тик раз в полчаса)
    const { startDigestScheduler } = await import("@/lib/server/notify/digest");
    startDigestScheduler();
    // Этап 2 (надёжность записи): SIGTERM/SIGINT дожидают очереди персистентности
    // (PostgreSQL write-behind) до завершения процесса — ограниченный таймаут, без зависаний.
    const { installStorageFlushOnShutdown } = await import("@/lib/server/storage/shutdown");
    installStorageFlushOnShutdown();
  }
}
