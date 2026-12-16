-- W-0.1.6: проверки состояния PostgreSQL (staging/production-agnostic).
-- Каждый блок — отдельный показатель: pool/соединения, долгие транзакции,
-- блокировки/дедлоки, ошибки архивирования WAL, состояние репликации/восстановления,
-- объёмы баз. Запускается через psql -f или pg-health-check.sh (fail-closed по порогам).

-- [1] Соединения: активные/ожидающие/idle, лимит
SELECT 'connections' AS check,
       count(*) FILTER (WHERE state = 'active')  AS active,
       count(*) FILTER (WHERE state = 'idle') AS idle,
       count(*) FILTER (WHERE state = 'idle in transaction') AS idle_in_tx,
       count(*) FILTER (WHERE wait_event IS NOT NULL AND state = 'active') AS waiting,
       (SELECT setting::int FROM pg_settings WHERE name = 'max_connections') AS max_connections
FROM pg_stat_activity;

-- [2] Долгие транзакции (>= 5 мин, кроме autovacuum)
SELECT 'long_transactions' AS check,
       pid, usename, datname,
       state,
       now() - xact_start AS xact_age,
       left(query, 120) AS query_head
FROM pg_stat_activity
WHERE xact_start IS NOT NULL
  AND now() - xact_start > interval '5 minutes'
  AND backend_type = 'client backend'
ORDER BY xact_age DESC;

-- [3] Блокировки: кто кого блокирует (ожидающие захваты)
SELECT 'blocking_locks' AS check,
       blocked.pid     AS blocked_pid,
       blocked.usename AS blocked_user,
       blocking.pid    AS blocking_pid,
       blocking.usename AS blocking_user,
       blocked.query   AS blocked_query_head
FROM pg_stat_activity blocked
JOIN pg_locks bl ON bl.pid = blocked.pid AND NOT bl.granted
JOIN pg_locks gl ON gl.locktype = bl.locktype
                AND gl.relation IS NOT DISTINCT FROM bl.relation
                AND gl.granted
JOIN pg_stat_activity blocking ON blocking.pid = gl.pid
WHERE blocked.wait_event_type = 'Lock'
  AND blocking.pid != blocked.pid;

-- [4] Дедлоки и ошибки по базам (с последнего старта)
SELECT 'deadlocks' AS check,
       datname, deadlocks, conflicts, temp_files, blk_read_time, blk_write_time
FROM pg_stat_database
WHERE datname IS NOT NULL AND (deadlocks > 0 OR conflicts > 0);

-- [5] WAL-архивирование: сбои и лаг (archive_mode=on)
SELECT 'wal_archiver' AS check,
       archived_count, failed_count,
       last_archived_wal, last_archived_time,
       last_failed_wal, last_failed_time
FROM pg_stat_archiver;

-- [6] Репликация/восстановление
SELECT 'recovery_state' AS check,
       pg_is_in_recovery() AS in_recovery,
       pg_current_wal_lsn() AS current_wal_lsn,
       (SELECT count(*) FROM pg_stat_replication) AS wal_senders,
       (SELECT count(*) FROM pg_stat_replication
          WHERE replay_lag > interval '1 minute') AS lagging_replicas;

-- [7] Объём баз (контроль свободного места на томе данных)
SELECT 'database_sizes' AS check,
       datname,
       pg_size_pretty(pg_database_size(datname)) AS size,
       pg_database_size(datname) AS size_bytes
FROM pg_stat_database
WHERE datname IS NOT NULL
ORDER BY pg_database_size(datname) DESC;

-- [8] Вакуум: заброшенные/перепухшие таблицы верхнего уровня (топ-10 по dead tuples)
SELECT 'bloat_dead_tuples' AS check,
       schemaname || '.' || relname AS table,
       n_dead_tup, n_live_tup,
       last_autovacuum, last_vacuum
FROM pg_stat_user_tables
ORDER BY n_dead_tup DESC
LIMIT 10;

-- [9] Ошибки миграций: повреждённые/незавершённые объекты DDL не остаются после
-- транзакционных миграций приложения; proxy-показатель — невалидные constraints
-- и индексы (признак прерванной миграции вне транзакции)
SELECT 'invalid_objects' AS check,
       n.nspname, c.relname, c.relkind
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relispartition = false
  AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')
  AND EXISTS (SELECT 1 FROM pg_index i
              WHERE i.indexrelid = c.oid AND NOT i.indisvalid);
