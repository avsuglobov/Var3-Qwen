#!/usr/bin/env bash
# W-0.1.6 — тесты fail-closed контура мониторинга (замечание №1 аудита PR #61).
#
# Проверяет РЕАЛЬНОЕ поведение pg-health-check.sh (exit code + строку VERDICT),
# а не наличие текста в скрипте:
#   негативные (обязан: VERDICT: CRIT + exit != 0 + явное сообщение CHECK-ERROR):
#     1. PostgreSQL недоступен (порт никто не слушает);
#     2. неверные параметры подключения (несуществующая БД);
#     3. ошибка SQL (спецификация с битым запросом);
#     4. недостаточно прав (роль без CONNECT к базе);
#     5. одна из девяти обязательных групп не выполнена (усечённая спецификация);
#     6. psql-бинарник отсутствует;
#   позитивные:
#     7. здоровый инстанс => VERDICT: OK + exit 0 + все 9 групп;
#     8. корректный результат, требующий WARNING (5 idle in transaction)
#        => VERDICT: WARN + exit 0;
#     9. корректный результат, требующий CRIT (невалидный индекс после
#        неудачного CREATE UNIQUE INDEX CONCURRENTLY) => VERDICT: CRIT + exit 1.
# Любое нарушение ожиданий => тест-сьют падает (exit 1).
#
# Переменные окружения:
#   MON_TEST_PGBIN   каталог с РЕАЛЬНЫМИ бинарниками PostgreSQL (required)
#   MON_TEST_WORKDIR рабочий каталог теста (default: /tmp/w01-mon-test)
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
RUNNER="$HERE/../monitoring/pg-health-check.sh"
SPEC="$HERE/../monitoring/pg_health.sql"
REAL_BIN="${MON_TEST_PGBIN:?MON_TEST_PGBIN должен указывать на каталог с бинарниками PostgreSQL}"
WORK="${MON_TEST_WORKDIR:-/tmp/w01-mon-test}"
LOG="$WORK/monitoring-test-log.txt"

# Runner в CI запускается как `bash $RUNNER` (exec-бит не обязателен).
[[ -r "$RUNNER" && -r "$SPEC" ]] || { echo "не найден runner или спецификация: $RUNNER / $SPEC" >&2; exit 2; }
[[ -x "$REAL_BIN/psql" && -x "$REAL_BIN/initdb" && -x "$REAL_BIN/pg_ctl" ]] \
  || { echo "MON_TEST_PGBIN=$REAL_BIN: нет psql/initdb/pg_ctl" >&2; exit 2; }
command -v timeout >/dev/null 2>&1 || { echo "утилита timeout недоступна" >&2; exit 2; }

rm -rf "$WORK"; mkdir -p "$WORK" "$WORK/sock"
: > "$LOG"
say() { echo "[$(date -u '+%F %T')] $*" | tee -a "$LOG"; }
TOTAL=0; PASSED=0

PSQL="$REAL_BIN/psql"
PORT1=54333; PORT2=54334
HOST=127.0.0.1
D1="$WORK/data-main"
D2="$WORK/data-perm"

start_instance() { # $1 datadir, $2 порт, $3 лог
  "$REAL_BIN/initdb" -D "$1" -U postgres --auth=trust --no-locale --encoding=UTF8 >>"$LOG" 2>&1 || return 1
  cat >> "$1/postgresql.conf" <<CONF
listen_addresses = '127.0.0.1'
port = $2
unix_socket_directories = '$WORK/sock'
CONF
  "$REAL_BIN/pg_ctl" -D "$1" -l "$3" start >>"$LOG" 2>&1 || return 1
  local i
  for i in $(seq 1 60); do
    "$PSQL" -h $HOST -p "$2" -U postgres -d postgres -v ON_ERROR_STOP=1 -tA -c "SELECT 1" >/dev/null 2>&1 && return 0
    sleep 0.5
  done
  return 1
}
stop_instance() { "$REAL_BIN/pg_ctl" -D "$1" stop -m fast -w >>"$LOG" 2>&1; }

runner() { # $1 порт, $2 база, $3 пользователь; stdout+stderr возвращаются
  local port="$1" db="$2" user="$3"; shift 3
  PSQL_BIN="$PSQL" bash "$RUNNER" "$HOST" "$port" "$user" "$db" "$@"
}
runner_sql() { # $1 SQL-файл, $2 порт, $3 база, $4 пользователь — с подменой спецификации
  local sql="$1"; shift
  PG_HEALTH_SQL="$sql" runner "$@"
}

# expect <имя> <ожидаемый rc: 0|nonzero> <обязательная подстрока вывода>
#        <флаг: with-check-error|-> <команда...>
# with-check-error: в выводе обязано быть сообщение CHECK-ERROR (класс
# «ошибка выполнения проверки»); для корректного порогового CRIT флаг '-'.
expect() {
  local name="$1" want_rc="$2" needle="$3" flag="$4"; shift 4
  local out rc ok=1
  out=$("$@" 2>&1); rc=$?
  TOTAL=$((TOTAL+1))
  if [[ "$want_rc" == "0" ]]; then
    [[ $rc -eq 0 ]] || { ok=0; say "  провал: rc=$rc, ожидался 0"; }
  else
    [[ $rc -ne 0 ]] || { ok=0; say "  провал: rc=0, ожидался ненулевой (fail-closed обойдён)"; }
  fi
  [[ "$out" == *"$needle"* ]] || { ok=0; say "  провал: в выводе нет '$needle'"; }
  if [[ "$want_rc" != "0" ]]; then
    [[ "$out" == *"VERDICT: OK"* ]] && { ok=0; say "  провал: напечатан VERDICT: OK"; }
    if [[ "$flag" == "with-check-error" ]]; then
      [[ "$out" == *"CHECK-ERROR"* ]] || { ok=0; say "  провал: нет явного сообщения CHECK-ERROR"; }
      [[ "$out" == *"VERDICT: WARN"* ]] && { ok=0; say "  провал: ошибка выполнения классифицирована как WARN"; }
    fi
  fi
  if (( ok == 1 )); then PASSED=$((PASSED+1)); say "PASS: $name"; else say "FAIL: $name (вывод: $(printf '%s' "$out" | tail -4 | tr '\n' ';'))"; fi
  return 0
}

say "== Тесты fail-closed pg-health-check (реальный PostgreSQL: $("$REAL_BIN/postgres" --version)) =="

say "-- инстансы теста --"
start_instance "$D1" "$PORT1" "$WORK/pg-main.log" \
  || { say "FAIL: не удалось поднять основной тест-инстанс"; stop_instance "$D1" 2>/dev/null; exit 1; }
say "инстанс 1 поднят на порту $PORT1"
start_instance "$D2" "$PORT2" "$WORK/pg-perm.log" \
  || { say "FAIL: не удалось поднять инстанс для теста прав"; stop_instance "$D1" 2>/dev/null; stop_instance "$D2" 2>/dev/null; exit 1; }
say "инстанс 2 поднят на порту $PORT2"

# --- [7] позитивный: здоровый инстанс => OK ----------------------------------
say "-- позитивный: здоровый инстанс обязана дать VERDICT: OK --"
OUT_HEALTH=$(runner "$PORT1" postgres postgres); RC_HEALTH=$?
TOTAL=$((TOTAL+1))
if [[ $RC_HEALTH -eq 0 && "$OUT_HEALTH" == *"VERDICT: OK"* && "$OUT_HEALTH" != *"CHECK-ERROR"* ]]; then
  GROUPS_OK=1
  for g in connections long_transactions blocking_locks deadlocks wal_archiver recovery_state database_sizes bloat_dead_tuples invalid_objects; do
    [[ "$OUT_HEALTH" == *"[$g]"* ]] || { GROUPS_OK=0; say "  провал: группа [$g] отсутствует в выводе"; }
  done
  [[ "$OUT_HEALTH" == *"VERDICT: WARN"* ]] && { GROUPS_OK=0; say "  провал: здоровый инстанс классифицирован как WARN: $(printf '%s' "$OUT_HEALTH" | grep WARN | head -2 | tr '\n' ';')"; }
  if (( GROUPS_OK == 1 )); then PASSED=$((PASSED+1)); say "PASS: здоровый инстанс => VERDICT: OK, 9 групп"; else say "FAIL: здоровый инстанс"; fi
else
  say "FAIL: здоровый инстанс => rc=$RC_HEALTH (ожидался 0) $(printf '%s' "$OUT_HEALTH" | tail -3 | tr '\n' ';')"
fi

# --- [8] корректный WARNING: 5 idle in transaction -----------------------------
say "-- позитивный: 5 idle in transaction => VERDICT: WARN (exit 0) --"
FDS=()
for i in 1 2 3 4 5; do
  mkfifo "$WORK/fifo-$i"
  exec {FD}<> "$WORK/fifo-$i"
  FDS+=("$FD")
  "$PSQL" -h $HOST -p "$PORT1" -U postgres -d postgres -v ON_ERROR_STOP=1 < "$WORK/fifo-$i" > "$WORK/sess-$i.log" 2>&1 &
  printf 'BEGIN;\nSELECT 1;\n' >&"$FD"
done
IDLETX=0
for _ in $(seq 1 20); do
  IDLETX=$("$PSQL" -h $HOST -p "$PORT1" -U postgres -d postgres -tA -c "SELECT count(*) FROM pg_stat_activity WHERE state='idle in transaction'" 2>/dev/null || echo 0)
  [[ "$IDLETX" == "5" ]] && break
  sleep 0.5
done
say "предусловие: idle in transaction = $IDLETX (ожидалось 5)"
expect "корректный WARNING: idle_in_tx>=5 => VERDICT: WARN, exit 0" 0 "VERDICT: WARN" - \
  runner "$PORT1" postgres postgres
for idx in "${!FDS[@]}"; do
  i=$((idx+1))
  printf 'ROLLBACK;\n\\q\n' >&"${FDS[$idx]}" 2>/dev/null || true
  eval "exec ${FDS[$idx]}<&-" 2>/dev/null || true
  eval "exec ${FDS[$idx]}>&-" 2>/dev/null || true
  rm -f "$WORK/fifo-$i"
done
sleep 1

# --- [9] корректный CRIT: невалидный индекс (неудачный CIC) --------------------
say "-- позитивный: невалидный индекс => VERDICT: CRIT (exit 1) --"
"$PSQL" -h $HOST -p "$PORT1" -U postgres -d postgres -v ON_ERROR_STOP=1 -c "
CREATE TABLE ci_probe(a int);
INSERT INTO ci_probe VALUES (1),(1);" >>"$LOG" 2>&1 \
  || say "  (не критично: подготовка ci_probe)"
"$PSQL" -h $HOST -p "$PORT1" -U postgres -d postgres -c "CREATE UNIQUE INDEX CONCURRENTLY ci_probe_bad ON ci_probe(a);" >>"$LOG" 2>&1 \
  && say "  провал подготовки: CIC неожиданно удался — тест 9 невалиден" \
  || true
INV=$("$PSQL" -h $HOST -p "$PORT1" -U postgres -d postgres -tA -c "SELECT count(*) FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT i.indisvalid AND n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')" 2>/dev/null || echo 0)
say "предусловие: невалидных индексов = $INV (ожидалось >= 1)"
if [[ "$INV" -ge 1 ]]; then
  expect "корректный CRIT: невалидный индекс => VERDICT: CRIT, exit 1" nonzero "CRIT: невалидные индексы" - \
    runner "$PORT1" postgres postgres
else
  TOTAL=$((TOTAL+1)); say "FAIL: корректный CRIT — предусловие не выполнено (нет невалидного индекса)"
fi

# --- [1] негативный: PostgreSQL недоступен -------------------------------------
say "-- негативные сценарии --"
CLOSED_PORT=54399
"$PSQL" -h $HOST -p "$CLOSED_PORT" -U postgres -d postgres -tA -c "SELECT 1" >/dev/null 2>&1 \
  && { say "FAIL: порт $CLOSED_PORT кем-то занят — тест недоступности невалиден"; TOTAL=$((TOTAL+1)); }
expect "негатив: PostgreSQL недоступен => CRIT + exit != 0" nonzero "CHECK-ERROR: [preflight]" with-check-error \
  runner "$CLOSED_PORT" postgres postgres
expect "негатив: несуществующая база => CRIT + exit != 0" nonzero "CHECK-ERROR: [preflight]" with-check-error \
  runner "$PORT1" no_such_db_xyz postgres
expect "негатив: psql отсутствует => CRIT + exit != 0" nonzero "CHECK-ERROR" with-check-error \
  env PSQL_BIN="$WORK/no-such-psql" bash "$RUNNER" "$HOST" "$PORT1" postgres postgres

# --- [3] негативный: ошибка SQL в спецификации ----------------------------------
cp "$SPEC" "$WORK/broken.sql"
printf '\nSELECT * FROM pg_catalog.no_such_table_xyz;\n' >> "$WORK/broken.sql"
expect "негатив: ошибка SQL => CRIT + exit != 0" nonzero "CHECK-ERROR: [spec]" with-check-error \
  runner_sql "$WORK/broken.sql" "$PORT2" postgres postgres

# --- [5] негативный: группа не выполнена (усечённая спецификация) ----------------
sed '/-- \[8\]/,$d' "$SPEC" > "$WORK/truncated.sql"
expect "негатив: обязательная группа не выполнена => CRIT + exit != 0" nonzero "CHECK-ERROR: [spec] обязательная группа 'bloat_dead_tuples' не выполнена" with-check-error \
  runner_sql "$WORK/truncated.sql" "$PORT2" postgres postgres

# --- [4] негативный: недостаточно прав -------------------------------------------
say "-- негативный: роль без CONNECT к базе --"
"$PSQL" -h $HOST -p "$PORT2" -U postgres -d postgres -v ON_ERROR_STOP=1 -c "CREATE ROLE mon_restricted LOGIN;" >>"$LOG" 2>&1 \
  && "$PSQL" -h $HOST -p "$PORT2" -U postgres -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE mon_locked;" >>"$LOG" 2>&1 \
  && "$PSQL" -h $HOST -p "$PORT2" -U postgres -d postgres -v ON_ERROR_STOP=1 -c "REVOKE CONNECT ON DATABASE mon_locked FROM PUBLIC;" >>"$LOG" 2>&1 \
  || say "  провал подготовки прав (тест 4 может быть невалиден)"
CONN_DENY=$("$PSQL" -h $HOST -p "$PORT2" -U mon_restricted -d mon_locked -tA -c "SELECT 1" 2>&1 || true)
say "предусловие: подключение mon_restricted к mon_locked отклонено: $(printf '%s' "$CONN_DENY" | head -1)"
expect "негатив: недостаточно прав (CONNECT denied) => CRIT + exit != 0" nonzero "CHECK-ERROR: [preflight]" with-check-error \
  runner "$PORT2" mon_locked mon_restricted

# --- уборка ----------------------------------------------------------------------
stop_instance "$D1" >>"$LOG" 2>&1 || say "  (внимание: инстанс 1 не остановился чисто)"
stop_instance "$D2" >>"$LOG" 2>&1 || say "  (внимание: инстанс 2 не остановился чисто)"

say "== Итог мониторинг-тестов =="
say "MON-TEST: $PASSED/$TOTAL PASS"
if (( PASSED == TOTAL )) && (( TOTAL >= 8 )); then
  say "MON-TEST: PASS — fail-closed контур мониторинга подтверждён"
  exit 0
fi
say "MON-TEST: FAIL"
exit 1
