#!/usr/bin/env bash
# W-0.1.4 + W-0.1.5: staging-only валидация WAL/PITR и Restore Drill.
#
# Fail-closed v3 (исправления по замечаниям независимого аудита PR #61):
#   - проверяется код возврата КАЖДОЙ обязательной операции: pg_amcheck,
#     запуск и остановка каждого PostgreSQL-инстанса, критические SQL-операции
#     и команды восстановления (initdb, pg_basebackup, pg_verifybackup,
#     pg_dump, pg_restore, CREATE DATABASE, контрольные запросы);
#   - любая ошибка обязательной операции => ненулевой код возврата скрипта и
#     маркер DRILL_RESULT: FAIL в логе; DRILL_RESULT: ALL PASS печатается
#     ТОЛЬКО при успешном выполнении всех проверок;
#   - RTO измеряются монотонными часами (time.monotonic_ns(), CLOCK_MONOTONIC —
#     не зависят от корректировок системного времени; разность неотрицательна
#     по построению и дополнительно проверяется assert'ом);
#   - server_encoding каждого инстанса (primary, A, B, business_restored)
#     обязана быть UTF8 — явная проверка SHOW server_encoding;
#   - PITR_GIT_SHA (SHA коммита, в контексте которого выполняется прогон) и
#     версия PostgreSQL фиксируются в логе как доказательный контекст.
#   НОВОЕ (замечание №2 — корректный парсер WAL):
#   - непрерывность архива проверяет wal_continuity.py: имя WAL-файла
#     TTTTTTTTLLLLLLLLSSSSSSSS разбирается по полям Timeline/Log/Segment,
#     номер сегмента = log*256 + segment (16 MiB); перенос FF->00 — это +1
#     номера сегмента; непрерывность проверяется ВНУТРИ каждого timeline,
#     переключения timeline подтверждаются файлами .history (формат
#     PostgreSQL: parentTLI switchpoint-LSN); архив обязан покрывать все
#     сегменты от START WAL до конца; незаконные имена файлов, разрывы и
#     неподтверждённые переключения => FAIL. Словарная сортировка не
#     считается доказательством непрерывности;
#   НОВОЕ (замечание №3 — безопасная очистка staging):
#   - PITR_WORKDIR и PITR_SOCK валидируются ДО любых mkdir/rm/pg_ctl
#     (pitr-safety.sh): канонический путь без симлинков, не '/', не $HOME,
#     не системный/проектный/production каталог, не пустое значение;
#   - удаление разрешено ТОЛЬКО строго внутри staging root;
#     каталог данных PostgreSQL удаляется ТОЛЬКО после ПОДТВЕРЖДЁННОЙ
#     остановки (pg_ctl stop с проверкой rc + повторная проверка status);
#     не удалось подтвердить остановку => немедленный отказ (exit != 0),
#     rm -rf не выполняется; '|| true' на остановке/удалении запрещён;
#   - cleanup-ловушка никогда не удаляет данные: только останавливает
#     кластеры с проверкой rc.
#
# Использование: ./pitr-staging.sh
# Переменные окружения:
#   PITR_PG_BIN        каталог с бинарниками PostgreSQL
#                      (default: /usr/lib/postgresql/16/bin; требуется contrib amcheck)
#   PITR_WORKDIR       рабочий каталог (default: /tmp/w01-pitr) — обязан быть
#                      каноническим путём вне системных/домашних/production каталогов
#   PITR_PORT_PRIMARY  порт primary (default 54318)
#   PITR_PORT_A        порт restore-инстанса A — PITR по времени (default 54319)
#   PITR_PORT_B        порт restore-инстанса B — до конца архива (default 54320)
#   PITR_SOCK          каталог unix-сокетов (default /tmp/w01-pitr-run)
#   PITR_GIT_SHA       SHA коммита прогона (в CI подставляется github.sha)
#
# Сценарий (fail-closed, код возврата 0 только при ALL PASS):
#   [0/9] контекст прогона: версия PG, PITR_PG_BIN, git SHA, контракт fail-closed
#   [1/9] primary: initdb --encoding=UTF8 --data-checksums, archive_mode=on
#   [2/9] synthetic-схема business (orders ↔ order_items FK) + контрольная партия #1
#   [3/9] физический base backup: pg_basebackup -Fp -X none + pg_verifybackup (manifest SHA256)
#   [4/9] партии #2 (WAL-only после backup) и #3 (после цели PITR), md5-контрольные суммы
#   [5/9] непрерывность WAL-архива (wal_continuity.py: поля Timeline/Log/Segment,
#         segno=log*256+segment, .history-переключения, покрытие START WAL->конец)
#   [6/9] сценарий A: PITR на recovery_target_time на ОТДЕЛЬНОМ экземпляре @A (партия #3 исключена)
#   [7/9] сценарий B: восстановление до конца архива @B — RPO=0 (checksum == primary)
#   [8/9] логический drill: pg_dump -Fc с primary -> pg_restore в отдельную БД @B
#   [9/9] целостность: amcheck (--heapallindexed --parent-check), convalidated FK, md5
# Restore-инстансы получают archive_mode=off — их новые таймлайны не попадают в общий архив.
set -uo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PG_BIN="${PITR_PG_BIN:-/usr/lib/postgresql/16/bin}"
ROOT=""
P="${PITR_PORT_PRIMARY:-54318}"
RAP="${PITR_PORT_A:-54319}"
RBP="${PITR_PORT_B:-54320}"
SOCK=""
ARCHIVE=""
BASE=""
LOG=""
ROOT_VALID=0
RESULT_PRINTED=0

SAFETY_LIB="$SCRIPT_DIR/pitr-safety.sh"
WALC_LIB="$SCRIPT_DIR/wal_continuity.py"
[[ -r "$SAFETY_LIB" ]] || { echo "не найдена библиотека безопасности: $SAFETY_LIB" >&2; exit 2; }
[[ -r "$WALC_LIB" ]] || { echo "не найден проверщик непрерывности WAL: $WALC_LIB" >&2; exit 2; }
command -v python3 >/dev/null 2>&1 || { echo "python3 недоступен (нужен для wal_continuity.py и монотонных часов)" >&2; exit 2; }
# shellcheck source=pitr-safety.sh
source "$SAFETY_LIB"

# --- [0] валидация рабочих каталогов ДО любых mkdir/rm/pg_ctl (замечание №3) --
ROOT_CANON=$(pitr_safety_validate_workdir "${PITR_WORKDIR:-/tmp/w01-pitr}") || exit 2
ROOT="$ROOT_CANON"
SOCK_CANON=$(pitr_safety_validate_workdir "${PITR_SOCK:-/tmp/w01-pitr-run}") || exit 2
SOCK="$SOCK_CANON"
ARCHIVE="$ROOT/wal-archive"
BASE="$ROOT/base-backup"
LOG="$ROOT/drill-log.txt"

[[ -x "$PG_BIN/postgres" ]] || { echo "PITR_PG_BIN=$PG_BIN: postgres не найден" >&2; exit 2; }
for tool in pg_ctl pg_basebackup pg_verifybackup pg_amcheck pg_dump pg_restore initdb psql; do
  [[ -x "$PG_BIN/$tool" ]] || { echo "не найден $PG_BIN/$tool (нужен postgresql-contrib для amcheck)" >&2; exit 2; }
done

mkdir -p "$ROOT" "$SOCK"

# Предочистка прошлого прогона: только внутри staging root и только после
# подтверждённой остановки кластеров (pitr_safety_rm_staging; rc обязателен).
PRECLEAN_LOG="$ROOT/pre-clean.log"
: > "$PRECLEAN_LOG"
for dd in "$ROOT/data-primary" "$ROOT/data-restore-a" "$ROOT/data-restore-b" "$ROOT/db-dump" "$BASE" "$ARCHIVE"; do
  pitr_safety_rm_staging "$dd" "$ROOT" "$PG_BIN/pg_ctl" "$PRECLEAN_LOG" 30 \
    || { echo "SAFETY: предочистка '$dd' отклонена (см. $PRECLEAN_LOG) — drill остановлен без изменений данных" >&2; exit 1; }
done
mkdir -p "$ARCHIVE" "$ROOT/db-dump"
: > "$LOG"
ROOT_VALID=1

say() { echo "[$(date -u '+%F %T')] $*" | tee -a "$LOG"; }
fail() { say "FAIL: $*"; exit 1; }
PSQL() { "$PG_BIN/psql" -h "$SOCK" -p "$1" -U postgres -v ON_ERROR_STOP=1 -tA -d "${3:-postgres}" -c "$2"; }

# --- монотонное измерение длительностей (аудит PR #61: замена date +%s%3N) ---
mono_ns() { python3 -c 'import time; print(time.monotonic_ns())'; }
ms_between() {
  python3 -c '
import sys
d = (int(sys.argv[2]) - int(sys.argv[1])) / 1e6
assert d >= 0, "отрицательная длительность: %s" % d
print("%.1f" % d)' "$1" "$2"
}

# --- обязательные fail-closed проверки ---------------------------------------
wait_ready() { # $1 порт, $2 лимит секунд — инстанс обязан принять соединение
  local deadline=$(( $(date +%s) + $2 ))
  while (( $(date +%s) < deadline )); do
    PSQL "$1" "SELECT 1" >/dev/null 2>&1 && return 0
    sleep 0.5
  done
  return 1
}
require_utf8() { # $1 порт, $2 база, $3 метка — server_encoding обязана быть UTF8
  local enc
  enc=$(PSQL "$1" "SHOW server_encoding" "$2") || fail "$3: SHOW server_encoding не выполнен"
  [[ "$enc" == "UTF8" ]] || fail "$3: server_encoding=$enc, ожидался UTF8"
  say "server_encoding($3): $enc"
  return 0
}
stop_verified() { # stop -m fast + подтверждение фактического завершения процесса
  "$PG_BIN/pg_ctl" -D "$1" stop -m fast -w >>"$LOG" 2>&1 || return 1
  for _ in $(seq 1 20); do
    "$PG_BIN/pg_ctl" -D "$1" status >/dev/null 2>&1 || return 0
    sleep 0.5
  done
  return 1
}
run_amcheck() { # $1 порт, $2 база, $3 файл вывода, $4 метка — exit code обязателен
  "$PG_BIN/pg_amcheck" -h "$SOCK" -p "$1" -U postgres -d "$2" --heapallindexed --parent-check > "$3" 2>&1
  local rc=$?
  local bytes
  bytes=$(wc -c < "$3" | tr -d ' ')
  if (( rc != 0 )); then
    fail "pg_amcheck($4): exit=$rc (вывод: $(tail -3 "$3" | tr '\n' ';'))"
  fi
  say "amcheck($4): OK — exit 0, вывод пуст при отсутствии повреждений (${bytes} байт)"
}

cleanup() { # безопасный cleanup: останавливает, НИКОГДА не удаляет
  pitr_safety_cleanup_trap "$ROOT" "$PG_BIN/pg_ctl" "$LOG"
}
on_exit() { # единый источник маркера DRILL_RESULT: FAIL при любом ненулевом коде
  local rc=$?
  if (( rc != 0 )) && (( RESULT_PRINTED == 0 )) && [[ -n "$LOG" && -f "$LOG" ]]; then
    say "DRILL_RESULT: FAIL (exit=$rc — см. FAIL выше; ALL PASS возможен только при успехе всех проверок)"
  fi
  (( ROOT_VALID == 1 )) && cleanup
  exit "$rc"
}
trap on_exit EXIT

CONT_OK=0; A_OK=0; B_OK=0; L_OK=0

say "== [0/9] контекст прогона =="
say "postgres: $("$PG_BIN/postgres" --version)"
say "PITR_PG_BIN=$PG_BIN, порты primary=$P A=$RAP B=$RBP"
say "staging root (валидирован, канонический): $ROOT; сокеты: $SOCK"
say "git commit (контекст прогона): ${PITR_GIT_SHA:-не задан (локальный прогон)}"
say "fail-closed: любая ошибка обязательной операции => exit != 0 и DRILL_RESULT: FAIL"
say "безопасность: удаление только внутри $ROOT и только после подтверждённой остановки кластеров"

say "== [1/9] initdb primary (encoding=UTF8, checksums on, archive_mode=on) =="
"$PG_BIN/initdb" -D "$ROOT/data-primary" -U postgres --auth=trust --no-locale \
  --encoding=UTF8 --data-checksums >>"$LOG" 2>&1 || fail "initdb primary"
cat >> "$ROOT/data-primary/postgresql.conf" <<CONF
listen_addresses = '127.0.0.1'
port = $P
unix_socket_directories = '$SOCK'
archive_mode = on
archive_command = 'test ! -f $ARCHIVE/%f && cp %p $ARCHIVE/%f'
archive_timeout = 30
wal_level = replica
wal_compression = on
CONF
"$PG_BIN/pg_ctl" -D "$ROOT/data-primary" -l "$ROOT/primary.log" start >>"$LOG" 2>&1 \
  || fail "primary не стартовал (pg_ctl; хвост primary.log: $(tail -3 "$ROOT/primary.log" | tr '\n' ';'))"
wait_ready "$P" 30 || fail "primary не принял соединения за 30 с (хвост primary.log: $(tail -3 "$ROOT/primary.log" | tr '\n' ';'))"
V_P=$(PSQL $P 'select version()') || fail "primary: SELECT version()"
say "primary: $V_P"
require_utf8 "$P" postgres primary
PSQL $P "CREATE EXTENSION IF NOT EXISTS amcheck" >/dev/null || fail "CREATE EXTENSION amcheck на primary"
say "amcheck: расширение установлено на primary"

say "== [2/9] synthetic schema + контрольная партия #1 (до base backup) =="
PSQL $P "
CREATE SCHEMA business;
CREATE TABLE business.orders (id serial primary key, tenant text not null, amount numeric(10,2) not null, note text, created_at timestamptz not null default now());
CREATE TABLE business.order_items (id serial primary key, order_id int not null references business.orders(id) on delete cascade, qty int not null);
CREATE INDEX orders_tenant_idx ON business.orders (tenant);
INSERT INTO business.orders (tenant, amount, note) SELECT 'tenant-alpha', 100 + g, 'batch1-row' || g FROM generate_series(1,10) g;
INSERT INTO business.order_items (order_id, qty) SELECT id, 1 FROM business.orders WHERE tenant='tenant-alpha';" >/dev/null \
  || fail "создание схемы business / вставка партии #1"
sleep 1.2
CKSUM1=$(PSQL $P "SELECT md5(string_agg(id::text || ':' || amount::text, ',' ORDER BY id)) FROM business.orders") || fail "контрольная сумма партии #1"
B1ROWS=$(PSQL $P 'select count(*) from business.orders') || fail "подсчёт строк партии #1"
say "batch1: rows=$B1ROWS checksum=$CKSUM1"

say "== [3/9] физический base backup (pg_basebackup -Fp -X none) + pg_verifybackup =="
T_BK0=$(mono_ns)
"$PG_BIN/pg_basebackup" -h 127.0.0.1 -p "$P" -U postgres -D "$BASE" -Fp -X none -c fast \
  --manifest-checksums=SHA256 --label=w01-staging-base >>"$LOG" 2>&1 || fail "pg_basebackup"
VERIFY_RC=0
"$PG_BIN/pg_verifybackup" -n "$BASE" > "$ROOT/verifybackup.txt" 2>&1 || VERIFY_RC=$?
T_BK1=$(mono_ns)
VERIFY=$(tail -1 "$ROOT/verifybackup.txt")
RTO_BK=$(ms_between "$T_BK0" "$T_BK1") || fail "отрицательное измерение длительности base backup"
[[ $VERIFY_RC -eq 0 && "$VERIFY" == *"backup successfully verified"* ]] \
  || fail "pg_verifybackup (rc=$VERIFY_RC): $VERIFY"
say "base backup: $(du -sh "$BASE" | cut -f1), pg_verifybackup(-n): OK ($VERIFY), $RTO_BK мс"
START_LSN=$(sed -n 's/.*START WAL LOCATION: [0-9A-F/]* (file \([0-9A-F]\{24\}\)).*/\1/p' "$BASE/backup_label")
[[ -n "$START_LSN" ]] || fail "не извлечён START WAL LOCATION из backup_label"
say "backup START WAL: $START_LSN"

say "== [4/9] партии #2 (WAL-only) и #3 (после цели PITR) =="
PSQL $P "INSERT INTO business.orders (tenant, amount, note) SELECT 'tenant-beta', 200 + g, 'batch2-wal-only' || g FROM generate_series(1,7) g;" >/dev/null \
  || fail "вставка партии #2 (WAL-only)"
sleep 1.2
TARGET_TIME=$(date -u '+%F %T.%N')
B2ROWS=$(PSQL $P "SELECT count(*) FROM business.orders") || fail "подсчёт строк на target_time"
CKSUM_T=$(PSQL $P "SELECT md5(string_agg(id::text || ':' || amount::text, ',' ORDER BY id)) FROM business.orders") || fail "контрольная сумма на target_time"
sleep 1.5
PSQL $P "INSERT INTO business.orders (tenant, amount, note) SELECT 'tenant-gamma', 300 + g, 'batch3-after-target' || g FROM generate_series(1,5) g;" >/dev/null \
  || fail "вставка партии #3 (после цели PITR)"
PSQL $P "INSERT INTO business.order_items (order_id, qty) SELECT id, 2 FROM business.orders WHERE tenant='tenant-gamma';" >/dev/null \
  || fail "вставка order_items партии #3"
ROWS_P=$(PSQL $P "SELECT count(*) FROM business.orders") || fail "подсчёт строк primary"
CKSUM_P=$(PSQL $P "SELECT md5(string_agg(id::text || ':' || amount::text, ',' ORDER BY id)) FROM business.orders") || fail "контрольная сумма primary"
say "target_time=$TARGET_TIME ($B2ROWS строк, checksum=$CKSUM_T); после batch3: rows=$ROWS_P checksum=$CKSUM_P"
PSQL $P "SELECT pg_switch_wal()" >/dev/null || fail "pg_switch_wal"
sleep 3
LAST_ARCH=$(PSQL $P "SELECT last_archived_wal FROM pg_stat_archiver") || fail "pg_stat_archiver: last_archived_wal"
ARCH_FAILS=$(PSQL $P "SELECT failed_count FROM pg_stat_archiver") || fail "pg_stat_archiver: failed_count"
[[ -n "$LAST_ARCH" ]] || fail "last_archived_wal пуст — WAL-архив не работает"
[[ "$ARCH_FAILS" == "0" ]] || fail "WAL-архив: failed_count=$ARCH_FAILS (обязан быть 0)"
say "archive: last_archived=$LAST_ARCH failed_count=$ARCH_FAILS"

say "== [5/9] непрерывность WAL-архива (wal_continuity.py) =="
N_SEGS=$(python3 - "$ARCHIVE" <<'PY'
import os, re, sys
print(sum(1 for n in os.listdir(sys.argv[1]) if re.fullmatch(r"[0-9A-F]{24}", n)))
PY
) || fail "не удалось перечислить архив WAL"
WALC_RC=0
WALC_OUT=$(python3 "$WALC_LIB" --start "$START_LSN" --archive "$ARCHIVE" 2>&1) || WALC_RC=$?
printf '%s\n' "$WALC_OUT" | while IFS= read -r wl; do say "  wal_continuity: $wl"; done
if (( WALC_RC != 0 )); then
  fail "непрерывность WAL-архива нарушена (старт=$START_LSN; сегментов=$N_SEGS; детали wal_continuity выше)"
fi
say "archive continuity: OK — от START WAL $START_LSN разрывов нет, timeline-переключения подтверждены ($N_SEGS сегментов)"
CONT_OK=1

say "== [6/9] сценарий A: PITR на recovery_target_time @$RAP =="
RA="$ROOT/data-restore-a"
T_A0=$(mono_ns)
cp -a "$BASE/." "$RA/" || fail "копирование base backup для экземпляра A"
cat >> "$RA/postgresql.auto.conf" <<CONF
archive_mode = off
restore_command = 'cp $ARCHIVE/%f %p'
recovery_target_time = '$TARGET_TIME'
recovery_target_action = 'promote'
CONF
touch "$RA/recovery.signal"
"$PG_BIN/pg_ctl" -D "$RA" -l "$ROOT/restore-a.log" -o "-p $RAP -c unix_socket_directories='$SOCK'" start >>"$LOG" 2>&1 \
  || fail "экземпляр A не стартовал (pg_ctl; хвост restore-a.log: $(tail -3 "$ROOT/restore-a.log" | tr '\n' ';'))"
ST=waiting
for _ in $(seq 1 90); do
  ST=$(PSQL $RAP "SELECT CASE WHEN pg_is_in_recovery() THEN 'recovery' ELSE 'promoted' END" 2>/dev/null || echo waiting)
  [[ "$ST" == "promoted" ]] && break
  sleep 0.5
done
[[ "$ST" == "promoted" ]] || fail "scenario A: recovery_target_time не достигнут за 45 с (хвост restore-a.log: $(tail -3 "$ROOT/restore-a.log" | tr '\n' ';'))"
require_utf8 "$RAP" postgres scenarioA
ROWS_A=$(PSQL $RAP "SELECT count(*) FROM business.orders") || fail "scenario A: подсчёт строк"
B3_A=$(PSQL $RAP "SELECT count(*) FROM business.orders WHERE note LIKE 'batch3%'") || fail "scenario A: подсчёт batch3"
CKSUM_A=$(PSQL $RAP "SELECT md5(string_agg(id::text || ':' || amount::text, ',' ORDER BY id)) FROM business.orders") || fail "scenario A: контрольная сумма"
TLI_A=$(PSQL $RAP "SELECT timeline_id FROM pg_control_checkpoint()") || fail "scenario A: timeline_id"
FK_A=$(PSQL $RAP "SELECT count(*) FROM pg_constraint WHERE connamespace='business'::regnamespace AND convalidated") || fail "scenario A: подсчёт validated FK"
T_A1=$(mono_ns)
RTO_A=$(ms_between "$T_A0" "$T_A1") || fail "отрицательное измерение RTO(A)"
if [[ "$ROWS_A" == "17" && "$B3_A" == "0" && "$CKSUM_A" == "$CKSUM_T" && "$FK_A" == "3" \
      && "$TLI_A" =~ ^[0-9]+$ && "$TLI_A" -ge 2 ]]; then
  say "scenario A: PASS — точный PITR на $TARGET_TIME (rows=$ROWS_A, batch3=$B3_A, checksum совпал, FK=$FK_A validated, timeline=$TLI_A)"
  A_OK=1
else
  say "scenario A: FAIL — rows=$ROWS_A batch3=$B3_A checksum=$CKSUM_A FK=$FK_A timeline=$TLI_A (ожидалось: rows=17 batch3=0 checksum=$CKSUM_T FK=3 timeline>=2)"
fi
say "RTO(A) = $RTO_A мс (copy + restore + promote + verify)"
run_amcheck "$RAP" postgres "$ROOT/amcheck-a.txt" "A"
stop_verified "$RA" || fail "экземпляр A не остановился чисто"
say "instance A stopped: OK"

say "== [7/9] сценарий B: восстановление до конца архива @$RBP — RPO = 0 =="
RB="$ROOT/data-restore-b"
T_B0=$(mono_ns)
cp -a "$BASE/." "$RB/" || fail "копирование base backup для экземпляра B"
cat >> "$RB/postgresql.auto.conf" <<CONF
archive_mode = off
restore_command = 'cp $ARCHIVE/%f %p'
CONF
touch "$RB/recovery.signal"
"$PG_BIN/pg_ctl" -D "$RB" -l "$ROOT/restore-b.log" -o "-p $RBP -c unix_socket_directories='$SOCK'" start >>"$LOG" 2>&1 \
  || fail "экземпляр B не стартовал (pg_ctl; хвост restore-b.log: $(tail -3 "$ROOT/restore-b.log" | tr '\n' ';'))"
STB=waiting
for _ in $(seq 1 120); do
  STB=$(PSQL $RBP "SELECT CASE WHEN pg_is_in_recovery() THEN 'recovery' ELSE 'done' END" 2>/dev/null || echo waiting)
  [[ "$STB" == "done" ]] && break
  sleep 0.5
done
[[ "$STB" == "done" ]] || fail "scenario B: восстановление до конца архива не завершилось за 60 с (хвост restore-b.log: $(tail -3 "$ROOT/restore-b.log" | tr '\n' ';'))"
require_utf8 "$RBP" postgres scenarioB
ROWS_B=$(PSQL $RBP "SELECT count(*) FROM business.orders") || fail "scenario B: подсчёт строк"
B3_B=$(PSQL $RBP "SELECT count(*) FROM business.orders WHERE note LIKE 'batch3%'") || fail "scenario B: подсчёт batch3"
CKSUM_B=$(PSQL $RBP "SELECT md5(string_agg(id::text || ':' || amount::text, ',' ORDER BY id)) FROM business.orders") || fail "scenario B: контрольная сумма"
T_B1=$(mono_ns)
RTO_B=$(ms_between "$T_B0" "$T_B1") || fail "отрицательное измерение RTO(B)"
if [[ "$ROWS_B" == "$ROWS_P" && "$B3_B" == "5" && "$CKSUM_B" == "$CKSUM_P" ]]; then
  say "scenario B: PASS — RPO = 0 (rows=$ROWS_B batch3=$B3_B, checksum идентичен primary)"
  B_OK=1
else
  say "scenario B: FAIL — rows=$ROWS_B batch3=$B3_B checksum=$CKSUM_B (primary: rows=$ROWS_P checksum=$CKSUM_P)"
fi
say "RTO(B) = $RTO_B мс"

say "== [8/9] логический drill: pg_dump -Fc (primary) -> pg_restore в отдельную БД @B =="
T_L0=$(mono_ns)
"$PG_BIN/pg_dump" -h "$SOCK" -p "$P" -U postgres -Fc -f "$ROOT/db-dump/business.dump" postgres >>"$LOG" 2>&1 || fail "pg_dump"
head -c 5 "$ROOT/db-dump/business.dump" | grep -q "PGDMP" || fail "pg_dump signature: файл не является custom-дампом (PGDMP)"
say "pg_dump signature: OK ($(du -h "$ROOT/db-dump/business.dump" | cut -f1) custom-формат)"
PSQL $RBP "CREATE DATABASE business_restored" >/dev/null || fail "CREATE DATABASE business_restored"
require_utf8 "$RBP" business_restored business_restored
"$PG_BIN/pg_restore" -h "$SOCK" -p "$RBP" -U postgres -d business_restored --no-owner --exit-on-error "$ROOT/db-dump/business.dump" >>"$LOG" 2>&1 \
  || fail "pg_restore --exit-on-error"
ROWS_L=$(PSQL $RBP "SELECT count(*) FROM business.orders" business_restored) || fail "логический drill: подсчёт строк"
FK_L=$(PSQL $RBP "SELECT count(*) FROM pg_constraint WHERE connamespace='business'::regnamespace AND convalidated" business_restored) || fail "логический drill: подсчёт validated FK"
run_amcheck "$RBP" business_restored "$ROOT/amcheck-logical.txt" logical
T_L1=$(mono_ns)
RTO_L=$(ms_between "$T_L0" "$T_L1") || fail "отрицательное измерение RTO(logical)"
if [[ "$ROWS_L" == "$ROWS_P" && "$FK_L" == "3" ]]; then
  say "logical restore: rows=$ROWS_L, validated FK=$FK_L, amcheck OK — логический drill: PASS"
  L_OK=1
else
  say "logical drill: FAIL — rows=$ROWS_L FK=$FK_L (ожидалось rows=$ROWS_P FK=3)"
fi
say "RTO(logical) = $RTO_L мс (dump + restore + amcheck)"
stop_verified "$RB" || fail "экземпляр B не остановился чисто"
say "instance B stopped: OK"
stop_verified "$ROOT/data-primary" || fail "primary не остановился чисто"
say "primary stopped: OK"

say "== SUMMARY (фактические проверки) =="
say "fail-closed обязательные операции: initdb/pg_basebackup/pg_verifybackup/pg_dump/pg_restore, старт и стоп primary+A+B, pg_amcheck (exit 0), SQL-операции, failed_count=0 — выполнены (иначе скрипт уже завершился бы с FAIL)"
say "server_encoding: UTF8 на primary, scenarioA, scenarioB, business_restored"
say "archive continuity:     $([[ "$CONT_OK" == 1 ]] && echo PASS || echo FAIL) — $N_SEGS сегментов, разбор TLI/Log/Seg (segno=log*256+segment), .history-переключения, покрытие START WAL->конец"
say "PITR target-time (A):   $([[ "$A_OK" == 1 ]] && echo PASS || echo FAIL) — RTO $RTO_A мс"
say "PITR latest-WAL (B):    $([[ "$B_OK" == 1 ]] && echo PASS || echo FAIL) — RTO $RTO_B мс, RPO = 0"
say "logical drill:          $([[ "$L_OK" == 1 ]] && echo PASS || echo FAIL) — RTO $RTO_L мс"
say "длительности измерены монотонными часами (time.monotonic_ns), все значения неотрицательные"
say "очистка: staging-каталоги не удалялись (артефакты для доказательной базы); остановки проверены (rc + status)"
if [[ "$CONT_OK" == 1 && "$A_OK" == 1 && "$B_OK" == 1 && "$L_OK" == 1 ]]; then
  say "DRILL_RESULT: ALL PASS"
  exit 0
else
  say "DRILL_RESULT: FAIL"
  RESULT_PRINTED=1
  exit 1
fi
