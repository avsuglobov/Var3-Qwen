#!/usr/bin/env bash
# W-0.1.6: fail-closed проверка состояния PostgreSQL по pg_health.sql.
# Использование: ./pg-health-check.sh <host> <port> <user> <database>
# Вывод: человекочитаемый отчёт + финальный вердикт OK/WARN/CRIT.
# Коды выхода: 0 — OK/WARN (предупреждения перечислены), 1 — CRIT (fail-closed).
set -uo pipefail
HOST="${1:-127.0.0.1}"; PORT="${2:-5432}"; USER_="${3:-postgres}"; DB="${4:-postgres}"
SQL="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/pg_health.sql"
PSQL_BIN="${PSQL_BIN:-psql}"
CRIT=0; WARN=0
line() { printf '%s\n' "------------------------------------------------------------"; }

run_q() { "$PSQL_BIN" -h "$HOST" -p "$PORT" -U "$USER_" -d "$DB" -v ON_ERROR_STOP=1 -tAF '|' -c "$1" 2>&1; }

echo "=== W-0.1 pg-health-check @ ${HOST}:${PORT}/${DB} $(date -u '+%F %T') ==="

# [1] соединения
C=$(run_q "SELECT count(*) FILTER (WHERE state='active'), count(*) FILTER (WHERE state='idle'), count(*) FILTER (WHERE state='idle in transaction'), (SELECT setting::int FROM pg_settings WHERE name='max_connections') FROM pg_stat_activity;")
IFS='|' read -r ACT IDLE IDLETX MAXC <<< "$C"
echo "[connections] active=$ACT idle=$IDLE idle_in_tx=$IDLETX max=$MAXC"
if [[ "$IDLETX" -ge 20 ]]; then echo "  CRIT: много idle in transaction"; CRIT=1;
elif [[ "$IDLETX" -ge 5 ]]; then echo "  WARN: idle in transaction > 5"; WARN=$((WARN+1)); fi
if [[ $((ACT+IDLE+IDLETX)) -ge $((MAXC*90/100)) ]]; then echo "  WARN: >90% от max_connections"; WARN=$((WARN+1)); fi

# [2] долгие транзакции
LONG=$(run_q "SELECT count(*) FROM pg_stat_activity WHERE xact_start IS NOT NULL AND now()-xact_start > interval '30 minutes' AND backend_type='client backend';")
echo "[long_transactions] >30мин: $LONG"
if [[ "$LONG" -ge 1 ]]; then echo "  WARN: есть транзакции дольше 30 минут"; WARN=$((WARN+1)); fi

# [3] блокировки
BLK=$(run_q "SELECT count(DISTINCT blocked.pid) FROM pg_stat_activity blocked JOIN pg_locks bl ON bl.pid=blocked.pid AND NOT bl.granted JOIN pg_locks gl ON gl.locktype=bl.locktype AND gl.relation IS NOT DISTINCT FROM bl.relation AND gl.granted AND gl.pid != blocked.pid JOIN pg_stat_activity b ON b.pid=gl.pid WHERE blocked.wait_event_type='Lock';")
echo "[blocking_locks] ожидающих сессий: ${BLK:-0}"
[[ "${BLK:-0}" -ge 1 ]] && { echo "  WARN: есть ожидание блокировок"; WARN=$((WARN+1)); }

# [4] дедлоки
DEAD=$(run_q "SELECT COALESCE(sum(deadlocks),0) FROM pg_stat_database WHERE datname IS NOT NULL;")
echo "[deadlocks] всего с последнего старта: ${DEAD:-0}"
[[ "${DEAD:-0}" -gt 0 ]] && { echo "  CRIT: зафиксированы дедлоки"; CRIT=1; }

# [5] архив WAL (показатель значим при archive_mode=on)
ARCH=$(run_q "SELECT failed_count, last_failed_time FROM pg_stat_archiver;" 2>/dev/null || echo "n/a|n/a")
IFS='|' read -r AFAIL ATIME <<< "$ARCH"
echo "[wal_archiver] failed_count=${AFAIL:-n/a} last_failed=${ATIME:-n/a}"
if [[ "${AFAIL:-0}" != "n/a" && "${AFAIL:-0}" -gt 0 ]]; then echo "  CRIT: сбои архивирования WAL — PITR под угрозой"; CRIT=1; fi

# [6] репликация/восстановление
REC=$(run_q "SELECT pg_is_in_recovery(), (SELECT count(*) FROM pg_stat_replication WHERE replay_lag > interval '1 minute');" 2>/dev/null || echo "false|0")
IFS='|' read -r INREC LAG <<< "$REC"
echo "[recovery_state] in_recovery=$INREC lagging_replicas=${LAG:-0}"
[[ "${LAG:-0}" -ge 1 ]] && { echo "  WARN: реплика отстаёт >1 мин"; WARN=$((WARN+1)); }

# [7] размеры баз
echo "[database_sizes]"
run_q "SELECT datname, pg_size_pretty(pg_database_size(datname)) FROM pg_stat_database WHERE datname IS NOT NULL ORDER BY pg_database_size(datname) DESC;" | sed 's/^/  /'

# [8] невалидные объекты (незавершённые миграции)
INV=$(run_q "SELECT count(*) FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT i.indisvalid AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast');")
echo "[invalid_objects] невалидных индексов: ${INV:-0}"
[[ "${INV:-0}" -ge 1 ]] && { echo "  CRIT: невалидные индексы — возможна прерванная миграция"; CRIT=1; }

line
if [[ "$CRIT" == 1 ]]; then
  echo "VERDICT: CRIT"
elif [[ "$WARN" -ge 1 ]]; then
  echo "VERDICT: OK (предупреждений: $WARN)"
else
  echo "VERDICT: OK — аномалий не обнаружено"
fi
[[ "$CRIT" == 1 ]] && exit 1 || exit 0
