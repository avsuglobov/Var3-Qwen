#!/usr/bin/env bash
# W-0.1.6: fail-closed проверка состояния PostgreSQL по pg_health.sql (спецификация v2).
#
# Исправление замечания №1 независимого аудита PR #61 (fail-open -> fail-closed):
#   * код возврата КАЖДОГО вызова psql проверяется; ошибка соединения, ошибка SQL,
#     отсутствие обязательной группы проверок или нечисловое обязательное поле —
#     это CRIT (класс «ошибка выполнения проверки»), а не безопасное значение;
#   * запрещено превращать ошибку в n/a|n/a, false|0 и т.п. — путь, при котором
#     прежняя версия могла напечатать VERDICT: OK при недоступном PostgreSQL;
#   * runner выполняет СПЕЦИФИКАЦИЮ (pg_health.sql) и требует все 9 групп;
#     runner и SQL пере-специфицированы совместно — пороги в шапке pg_health.sql;
#   * различаются три класса результата:
#       CHECK-ERROR  — ошибка выполнения проверки (CRIT, fail-closed);
#       порог CRIT   — корректный результат проверки, требующий CRIT;
#       порог WARN   — корректный результат проверки, требующий WARNING.
#   * VERDICT: OK допустим ТОЛЬКО когда все 9 обязательных групп выполнены
#     успешно и ни одна не требует WARN/CRIT.
#
# Использование: ./pg-health-check.sh <host> <port> <user> <database>
# Переменные окружения:
#   PSQL_BIN           путь к psql (default: psql из PATH)
#   PG_HEALTH_SQL      путь к SQL-спецификации (default: pg_health.sql рядом со скриптом)
#   PGCONNECT_TIMEOUT  таймаут TCP-соединения, сек (default: 10)
#   PG_HEALTH_TIMEOUT  таймаут каждого вызова psql, сек (default: 60)
# Коды выхода: 0 — OK или WARN (предупреждения перечислены), 1 — CRIT (fail-closed).
set -uo pipefail
HOST="${1:-127.0.0.1}"; PORT="${2:-5432}"; USER_="${3:-postgres}"; DB="${4:-postgres}"
SQL="${PG_HEALTH_SQL:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/pg_health.sql}"
PSQL_BIN="${PSQL_BIN:-psql}"
CRIT=0; WARN=0; EXECFAIL=0
line() { printf '%s\n' "------------------------------------------------------------"; }

# Обязательные группы спецификации v2 (порядок = [1]..[9] в pg_health.sql).
REQUIRED_GROUPS=(connections long_transactions blocking_locks deadlocks wal_archiver recovery_state database_sizes bloat_dead_tuples invalid_objects)

is_int() { [[ "$1" =~ ^[0-9]+$ ]]; }

if [[ ! -r "$SQL" ]]; then
  echo "CHECK-ERROR: [spec] SQL-спецификация недоступна: $SQL" >&2
  echo "VERDICT: CRIT"
  exit 1
fi
command -v "$PSQL_BIN" >/dev/null 2>&1 || { echo "CHECK-ERROR: [psql] бинарник psql не найден: $PSQL_BIN" >&2; echo "VERDICT: CRIT"; exit 1; }
command -v timeout >/dev/null 2>&1 || { echo "CHECK-ERROR: [env] утилита timeout недоступна" >&2; echo "VERDICT: CRIT"; exit 1; }
export PGCONNECT_TIMEOUT="${PGCONNECT_TIMEOUT:-10}"
PG_HEALTH_TIMEOUT="${PG_HEALTH_TIMEOUT:-60}"

OUTFILE="$(mktemp)"; ERRFILE="$(mktemp)"
trap 'rm -f "$OUTFILE" "$ERRFILE"' EXIT

psql_common=( -h "$HOST" -p "$PORT" -U "$USER_" -d "$DB" -v ON_ERROR_STOP=1 -tAF '|' )

echo "=== W-0.1 pg-health-check (fail-closed v2) @ ${HOST}:${PORT}/${DB} $(date -u '+%F %T') ==="
echo "SQL-спецификация: $SQL (9 обязательных групп)"

# --- [preflight] соединение обязано работать; недоступный PG — это CRIT -----
PREF_ERR=$(timeout "$PG_HEALTH_TIMEOUT" "$PSQL_BIN" "${psql_common[@]}" -c "SELECT 1" 2>&1 >/dev/null)
PREF_RC=$?
if (( PREF_RC != 0 )); then
  echo "CHECK-ERROR: [preflight] подключение к ${HOST}:${PORT}/${DB} не выполнено: psql exit=${PREF_RC}: $(printf '%s' "$PREF_ERR" | head -2 | tr '\n' ' ')"
  echo "VERDICT: CRIT"
  exit 1
fi
echo "[preflight] соединение установлено: OK"

# --- основная спецификация: один вызов psql -f, код возврата обязателен -----
SQL_ERR=$(timeout "$PG_HEALTH_TIMEOUT" "$PSQL_BIN" "${psql_common[@]}" -f "$SQL" 2>"$ERRFILE" >"$OUTFILE")
SQL_RC=$?
if (( SQL_RC != 0 )); then
  echo "CHECK-ERROR: [spec] pg_health.sql не выполнен: psql exit=${SQL_RC}: $(head -2 "$ERRFILE" | tr '\n' ' ')"
  echo "VERDICT: CRIT"
  exit 1
fi

# --- разбор групп: каждая обязана встретиться ровно один раз ----------------
declare -A SEEN=()
while IFS= read -r row; do
  [[ -z "$row" ]] && continue
  label="${row%%|*}"
  if [[ -z "$label" ]]; then
    echo "CHECK-ERROR: [parse] строка без имени группы: $row"
    EXECFAIL=1
    continue
  fi
  if [[ -n "${SEEN[$label]:-}" ]]; then
    echo "CHECK-ERROR: [parse] группа '$label' встречена более одного раза"
    EXECFAIL=1
  fi
  SEEN[$label]="$row"
done < "$OUTFILE"

MISSING=()
for g in "${REQUIRED_GROUPS[@]}"; do
  if [[ -z "${SEEN[$g]:-}" ]]; then
    MISSING+=("$g")
    echo "CHECK-ERROR: [spec] обязательная группа '$g' не выполнена (нет в результате)"
  fi
done
if (( ${#MISSING[@]} > 0 )); then
  EXECFAIL=1
fi

# --- доступ к полям строки группы: field <label> <индекс с 1> ---------------
field() { printf '%s' "${SEEN[$1]:-}" | cut -d'|' -f"$2"; }
# exec_fail <текст> — отметить ошибку выполнения группы (CRIT-класс)
exec_fail() { echo "CHECK-ERROR: $1"; EXECFAIL=1; }

# --- [1] connections ---------------------------------------------------------
if [[ -n "${SEEN[connections]:-}" ]]; then
  ACT=$(field connections 2); IDLE=$(field connections 3); IDLETX=$(field connections 4); MAXC=$(field connections 6)
  if is_int "$ACT" && is_int "$IDLE" && is_int "$IDLETX" && is_int "$MAXC"; then
    echo "[connections] active=$ACT idle=$IDLE idle_in_tx=$IDLETX waiting=$(field connections 5) max=$MAXC"
    if (( IDLETX >= 20 )); then echo "  CRIT: много idle in transaction (>=20)"; CRIT=1;
    elif (( IDLETX >= 5 )); then echo "  WARN: idle in transaction >= 5"; WARN=$((WARN+1)); fi
    if (( (ACT+IDLE+IDLETX) >= (MAXC*90/100) )); then echo "  WARN: >90% от max_connections"; WARN=$((WARN+1)); fi
  else
    exec_fail "[connections] обязательные поля нечисловые: '$(printf '%s' "${SEEN[connections]}")'"
  fi
fi

# --- [2] long_transactions ---------------------------------------------------
if [[ -n "${SEEN[long_transactions]:-}" ]]; then
  LONG=$(field long_transactions 2)
  if is_int "$LONG"; then
    echo "[long_transactions] >5мин: $LONG (максимальный возраст: $(field long_transactions 3))"
    (( LONG >= 1 )) && { echo "  WARN: есть транзакции дольше 5 минут"; WARN=$((WARN+1)); }
  else
    exec_fail "[long_transactions] поле long_tx нечисловое: '$LONG'"
  fi
fi

# --- [3] blocking_locks ------------------------------------------------------
if [[ -n "${SEEN[blocking_locks]:-}" ]]; then
  BLK=$(field blocking_locks 2)
  if is_int "$BLK"; then
    echo "[blocking_locks] ожидающих сессий: $BLK"
    (( BLK >= 1 )) && { echo "  WARN: есть ожидание блокировок"; WARN=$((WARN+1)); }
  else
    exec_fail "[blocking_locks] поле waiting_sessions нечисловое: '$BLK'"
  fi
fi

# --- [4] deadlocks -----------------------------------------------------------
if [[ -n "${SEEN[deadlocks]:-}" ]]; then
  DEAD=$(field deadlocks 2); CONF=$(field deadlocks 3)
  if is_int "$DEAD" && is_int "$CONF"; then
    echo "[deadlocks] всего с последнего старта: deadlocks=$DEAD conflicts=$CONF"
    (( DEAD > 0 )) && { echo "  CRIT: зафиксированы дедлоки"; CRIT=1; }
    (( CONF > 0 )) && { echo "  WARN: зафиксированы конфликты recovery/lock"; WARN=$((WARN+1)); }
  else
    exec_fail "[deadlocks] поля нечисловые: '$(printf '%s' "${SEEN[deadlocks]}")'"
  fi
fi

# --- [5] wal_archiver (ошибка чтения pg_stat_archiver — CRIT, не n/a) --------
if [[ -n "${SEEN[wal_archiver]:-}" ]]; then
  AFAIL=$(field wal_archiver 3)
  if is_int "$AFAIL"; then
    echo "[wal_archiver] failed_count=$AFAIL last_archived=$(field wal_archiver 4) last_failed=$(field wal_archiver 7)"
    (( AFAIL > 0 )) && { echo "  CRIT: сбои архивирования WAL — PITR под угрозой"; CRIT=1; }
  else
    exec_fail "[wal_archiver] поле failed_count нечисловое: '$AFAIL'"
  fi
fi

# --- [6] recovery_state ------------------------------------------------------
if [[ -n "${SEEN[recovery_state]:-}" ]]; then
  INREC=$(field recovery_state 2); LAG=$(field recovery_state 5)
  if is_int "$LAG"; then
    echo "[recovery_state] in_recovery=$INREC wal_senders=$(field recovery_state 4) lagging_replicas=$LAG"
    (( LAG >= 1 )) && { echo "  WARN: реплика отстаёт >1 мин"; WARN=$((WARN+1)); }
  else
    exec_fail "[recovery_state] поле lagging_replicas нечисловое: '$LAG'"
  fi
fi

# --- [7] database_sizes (информационная; ошибка выполнения = CRIT) -----------
if [[ -n "${SEEN[database_sizes]:-}" ]]; then
  DBN=$(field database_sizes 2)
  if is_int "$DBN"; then
    echo "[database_sizes] баз: $DBN, суммарный объём: $(field database_sizes 3)"
  else
    exec_fail "[database_sizes] поле databases нечисловое: '$DBN'"
  fi
fi

# --- [8] bloat_dead_tuples (информационная; ошибка выполнения = CRIT) --------
if [[ -n "${SEEN[bloat_dead_tuples]:-}" ]]; then
  BMAX=$(field bloat_dead_tuples 3)
  if is_int "$BMAX"; then
    echo "[bloat_dead_tuples] таблиц с dead tuples: $(field bloat_dead_tuples 2), максимум dead: $BMAX"
  else
    exec_fail "[bloat_dead_tuples] поле max_dead_tuples нечисловое: '$BMAX'"
  fi
fi

# --- [9] invalid_objects -----------------------------------------------------
if [[ -n "${SEEN[invalid_objects]:-}" ]]; then
  INV=$(field invalid_objects 2)
  if is_int "$INV"; then
    echo "[invalid_objects] невалидных индексов: $INV"
    (( INV >= 1 )) && { echo "  CRIT: невалидные индексы — возможна прерванная миграция"; CRIT=1; }
  else
    exec_fail "[invalid_objects] поле invalid_indexes нечисловое: '$INV'"
  fi
fi

# --- вердикт ------------------------------------------------------------------
line
if (( EXECFAIL == 1 )); then
  echo "итог: ошибка выполнения обязательных проверок — fail-closed (CRIT), группы выполнены: $(( ${#REQUIRED_GROUPS[@]} - ${#MISSING[@]} ))/9"
  echo "VERDICT: CRIT"
  exit 1
fi
if (( CRIT == 1 )); then
  echo "итог: порог CRIT по результатам проверок"
  echo "VERDICT: CRIT"
  exit 1
fi
if (( WARN >= 1 )); then
  echo "итог: все 9 групп выполнены, предупреждений: $WARN"
  echo "VERDICT: WARN (предупреждений: $WARN)"
  exit 0
fi
echo "итог: все 9 обязательных групп выполнены успешно, аномалий не обнаружено"
echo "VERDICT: OK — все обязательные проверки выполнены"
exit 0
