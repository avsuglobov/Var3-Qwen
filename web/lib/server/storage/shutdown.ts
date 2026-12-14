import { createPostgresDriverSingleton } from "./postgres";

/**
 * Этап 2 (надёжность записи): корректное завершение приложения при SIGTERM/SIGINT.
 * До завершения процесса дожидаемся очереди персистентности PostgreSQL (write-behind)
 * в пределах ограниченного таймаута (по умолчанию 8 с, AIWS_PG_SHUTDOWN_FLUSH_MS):
 *  - очередь сохранилась → процесс завершается с кодом 0;
 *  - часть записей не сохранилась (flush бросает) → честный лог и код 1 — НИКАКОГО
 *    ложного сообщения об успешном сохранении;
 *  - таймаут → принудительный выход (код 1), несохранённые операции остаются видимыми
 *    в логах и writeHealth (/api/health).
 * Устанавливается один раз из instrumentation.register; вне PostgreSQL-драйвера — no-op
 * (file/sqlite пишут синхронно, дожидаться нечего). Повторный сигнал во время ожидания
 * не прерывает flush (защита от двойного Ctrl+C, теряющего последние операции).
 */
export function installStorageFlushOnShutdown(): void {
  if (process.env.AIWS_DB_DRIVER !== "postgres") return;
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return;

  const driver = createPostgresDriverSingleton(url); // тот же синглтон, что у store.ts (globalThis-кэш)
  let shuttingDown = false;

  const handler = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    const timeoutMs = Math.max(1000, Number(process.env.AIWS_PG_SHUTDOWN_FLUSH_MS ?? 8000));
    console.log(`[storage:pg] ${signal}: ожидание очереди персистентности (до ${timeoutMs} мс) перед завершением…`);
    const timer = setTimeout(() => {
      console.error(`[storage:pg] таймаут ${timeoutMs} мс ожидания очереди — принудительный выход; несохранённые операции отражены в логах`);
      process.exit(1);
    }, timeoutMs);
    timer.unref();
    driver
      .flush()
      .then(() => {
        clearTimeout(timer);
        console.log("[storage:pg] очередь персистентности сохранена — процесс завершается");
        process.exit(0);
      })
      .catch((e: unknown) => {
        clearTimeout(timer);
        // Честный отказ: не сообщаем об успешном сохранении, если flush зафиксировал потери.
        console.error(`[storage:pg] при завершении НЕ сохранено: ${e instanceof Error ? e.message : String(e)}`);
        process.exit(1);
      });
  };

  process.once("SIGTERM", () => handler("SIGTERM"));
  process.once("SIGINT", () => handler("SIGINT"));
}
