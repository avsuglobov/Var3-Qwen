-- W-0.1.6: проверки состояния PostgreSQL (staging/production-agnostic).
-- Спецификация v2 (исправление замечания №1 независимого аудита PR #61).
--
-- КОНТРАКТ СПЕЦИФИКАЦИИ (единый для pg_health.sql и runner'а pg-health-check.sh):
--   * девять обязательных групп проверок [1]..[9];
--   * каждая группа — ОДИН запрос, возвращающий РОВНО одну строку;
--   * первый столбец каждой строки — имя группы ('label');
--   * runner выполняет файл через psql -v ON_ERROR_STOP=1 и ОБЯЗАН получить
--     все 9 групп ровно по одному разу. Ошибка любой обязательной проверки —
--     это CRIT (класс «ошибка выполнения»), а НЕ «здоровый» результат:
--       - psql завершился с ненулевым кодом;
--       - отсутствует группа (запрос не выполнен / файл усечён);
--       - группа встречается более одного раза;
--       - обязательное числовое поле не является числом.
--     Подмена ошибки «безопасным» значением (n/a, false, 0) ЗАПРЕЩЕНА.
--
-- ПОРОГИ ВЕРДИКТОВ (интерпретирует runner; зафиксированы здесь для
-- пере-спецификации обеих сторон — runner и SQL обязаны совпадать):
--   [1] connections:        idle_in_tx >= 5 => WARN; >= 20 => CRIT;
--                           (active+idle+idle_in_tx) >= 90% max_connections => WARN
--   [2] long_transactions:  long_tx >= 1 => WARN (транзакции дольше 5 минут)
--   [3] blocking_locks:     waiting_sessions >= 1 => WARN
--   [4] deadlocks:          deadlocks_total > 0 => CRIT; conflicts_total > 0 => WARN
--   [5] wal_archiver:       failed_count > 0 => CRIT (PITR под угрозой)
--   [6] recovery_state:     lagging_replicas >= 1 => WARN
--   [7] database_sizes:     информационная группа (порогов нет)
--   [8] bloat_dead_tuples:  информационная группа (порогов нет)
--   [9] invalid_objects:    invalid_indexes >= 1 => CRIT
--
-- Классификация результатов runner'а:
--   VERDICT: CRIT + exit 1 — ошибка выполнения ЛЮБОЙ обязательной группы
--                            ИЛИ порог CRIT хотя бы одной группы;
--   VERDICT: WARN + exit 0 — все группы выполнены, есть предупреждения;
--   VERDICT: OK   + exit 0 — все 9 групп выполнены, аномалий не обнаружено.

-- [1] Соединения: активные/ожидающие/idle/idle in transaction, лимит
SELECT 'connections' AS check,
       count(*) FILTER (WHERE state = 'active')  AS active,
       count(*) FILTER (WHERE state = 'idle') AS idle,
       count(*) FILTER (WHERE state = 'idle in transaction') AS idle_in_tx,
       count(*) FILTER (WHERE wait_event IS NOT NULL AND state = 'active') AS waiting,
       (SELECT setting::int FROM pg_settings WHERE name = 'max_connections') AS max_connections
FROM pg_stat_activity;

-- [2] Долгие транзакции: число клиентских транзакций старше 5 минут
--     (порог согласован с runner'ом: >= 1 => WARN)
SELECT 'long_transactions' AS check,
       count(*) AS long_tx,
       COALESCE(max(now() - xact_start)::text, '') AS max_xact_age
FROM pg_stat_activity
WHERE xact_start IS NOT NULL
  AND now() - xact_start > interval '5 minutes'
  AND backend_type = 'client backend';

-- [3] Блокировки: число сессий, ожидающих захвата блокировки
SELECT 'blocking_locks' AS check,
       count(DISTINCT blocked.pid) AS waiting_sessions
FROM pg_stat_activity blocked
JOIN pg_locks bl ON bl.pid = blocked.pid AND NOT bl.granted
JOIN pg_locks gl ON gl.locktype = bl.locktype
                AND gl.relation IS NOT DISTINCT FROM bl.relation
                AND gl.granted
JOIN pg_stat_activity blocking ON blocking.pid = gl.pid
WHERE blocked.wait_event_type = 'Lock'
  AND blocking.pid != blocked.pid;

-- [4] Дедлоки и конфликты (кумулятивно с последнего старта инстанса)
SELECT 'deadlocks' AS check,
       COALESCE(sum(deadlocks), 0)::bigint AS deadlocks_total,
       COALESCE(sum(conflicts), 0)::bigint AS conflicts_total
FROM pg_stat_database
WHERE datname IS NOT NULL;

-- [5] WAL-архивирование: сбои (archive_mode=on; показатель PITR-контура)
SELECT 'wal_archiver' AS check,
       archived_count,
       failed_count,
       last_archived_wal::text,
       last_archived_time::text,
       last_failed_wal::text,
       last_failed_time::text
FROM pg_stat_archiver;

-- [6] Репликация/восстановление
SELECT 'recovery_state' AS check,
       pg_is_in_recovery()::text AS in_recovery,
       pg_current_wal_lsn()::text AS current_wal_lsn,
       (SELECT count(*) FROM pg_stat_replication) AS wal_senders,
       (SELECT count(*) FROM pg_stat_replication
          WHERE replay_lag > interval '1 minute') AS lagging_replicas;

-- [7] Объём баз (контроль свободного места на томе данных) — информационная
SELECT 'database_sizes' AS check,
       count(*) AS databases,
       pg_size_pretty(COALESCE(sum(pg_database_size(datname)), 0)::bigint) AS total_size
FROM pg_stat_database
WHERE datname IS NOT NULL;

-- [8] Вакуум: перепухшие таблицы (dead tuples) — информационная
SELECT 'bloat_dead_tuples' AS check,
       count(*) FILTER (WHERE n_dead_tup > 0) AS tables_with_dead_tuples,
       COALESCE(max(n_dead_tup), 0)::bigint AS max_dead_tuples
FROM pg_stat_user_tables;

-- [9] Ошибки миграций: невалидные индексы (признак прерванной миграции)
SELECT 'invalid_objects' AS check,
       count(*) AS invalid_indexes
FROM pg_index i
JOIN pg_class c ON c.oid = i.indexrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE NOT i.indisvalid
  AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast');
