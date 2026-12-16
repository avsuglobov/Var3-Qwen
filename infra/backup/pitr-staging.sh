#!/usr/bin/env bash
# W-0.1.4 + W-0.1.5: staging-only валидация WAL/PITR и Restore Drill.
# Параметризованная версия прогона W-0.1 (выполнен в песочнице на PG 17.12,
# конфигурация версия-агностична; в CI исполняется на PG 16 и PG 17).
#
# Использование: ./pitr-staging.sh
# Переменные окружения:
#   PITR_PG_BIN        каталог с бинарниками PostgreSQL
#                      (default: /usr/lib/postgresql/16/bin; требуется contrib amcheck)
#   PITR_WORKDIR       рабочий каталог (default: /tmp/w01-pitr)
#   PITR_PORT_PRIMARY  порт primary (default 54318)
#   PITR_PORT_A        порт restore-инстанса A — PITR по времени (default 54319)
#   PITR_PORT_B        порт restore-инстанса B — до конца архива (default 54320)
#   PITR_SOCK          каталог unix-сокетов (default /tmp/w01-pitr-run)
#
# Сценарий (fail-closed, код возврата 0 только при ALL PASS):
#   [1/9] primary: initdb с data-checksums, archive_mode=on, archive_command=cp в $ARCHIVE
#   [2/9] synthetic-схема business (orders ↔ order_items FK) + контрольная партия #1
#   [3/9] физический base backup: pg_basebackup -Fp -X none + pg_verifybackup (manifest SHA256)
#   [4/9] партии #2 (WAL-only после backup) и #3 (после цели PITR), md5-контрольные суммы
#   [5/9] непрерывность WAL-архива (без разрывов от START WAL до last_archived)
#   [6/9] сценарий A: PITR на recovery_target_time на ОТДЕЛЬНОМ экземпляре @A (партия #3 исключена)
#   [7/9] сценарий B: восстановление до конца архива @B — RPO=0 (checksum == primary)
#   [8/9] логический drill: pg_dump -Fc с primary -> pg_restore в отдельную БД @B
#   [9/9] целостность: amcheck (--heapallindexed --parent-check), convalidated FK, md5
# Restore-инстансы получают archive_mode=off — их новые таймлайны не попадают в общий архив.
set -uo pipefail
PG_BIN="${PITR_PG_BIN:-/usr/lib/postgresql/16/bin}"
ROOT="${PITR_WORKDIR:-/tmp/w01-pitr}"
P="${PITR_PORT_PRIMARY:-54318}"
RAP="${PITR_PORT_A:-54319}"
RBP="${PITR_PORT_B:-54320}"
SOCK="${PITR_SOCK:-/tmp/w01-pitr-run}"
ARCHIVE="$ROOT/wal-archive"
BASE="$ROOT/base-backup"
LOG="$ROOT/drill-log.txt"

[[ -x "$PG_BIN/postgres" ]] || { echo "PITR_PG_BIN=$PG_BIN: postgres не найден" >&2; exit 2; }
for tool in pg_ctl pg_basebackup pg_verifybackup pg_amcheck pg_dump pg_restore initdb psql; do
  [[ -x "$PG_BIN/$tool" ]] || { echo "не найден $PG_BIN/$tool (нужен postgresql-contrib для amcheck)" >&2; exit 2; }
done

PSQL() { "$PG_BIN/psql" -h "$SOCK" -p "$1" -U postgres -v ON_ERROR_STOP=1 -tA -d "${3:-postgres}" -c "$2"; }
now_ms() { date +%s%3N; }

mkdir -p "$ROOT" "$SOCK"
for dd in "$ROOT/data-primary" "$ROOT/data-restore-a" "$ROOT/data-restore-b"; do
  "$PG_BIN/pg_ctl" -D "$dd" stop -m immediate -w >/dev/null 2>&1
done
rm -rf "$ROOT/data-primary" "$ROOT/data-restore-a" "$ROOT/data-restore-b" "$ROOT/db-dump" "$BASE" "$ARCHIVE"
mkdir -p "$ARCHIVE" "$ROOT/db-dump"
: > "$LOG"
say() { echo "[$(date -u '+%F %T')] $*" | tee -a "$LOG"; }
CONT_OK=0; A_OK=0; B_OK=0; L_OK=0

stop_verified() {
  "$PG_BIN/pg_ctl" -D "$1" stop -m fast -w >>"$LOG" 2>&1
  for _ in $(seq 1 20); do
    "$PG_BIN/pg_ctl" -D "$1" status >/dev/null 2>&1 || return 0
    sleep 0.5
  done
  return 1
}

say "== [1/9] initdb primary (checksums on, archive_mode=on) =="
"$PG_BIN/initdb" -D "$ROOT/data-primary" -U postgres --auth=trust --no-locale \
  --encoding=UTF8 --data-checksums >>"$LOG" 2>&1 || { say "FAIL initdb"; exit 1; }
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
"$PG_BIN/pg_ctl" -D "$ROOT/data-primary" -l "$ROOT/primary.log" start >>"$LOG" 2>&1 || { say "FAIL: primary не стартовал"; tail -5 "$ROOT/primary.log" >>"$LOG"; exit 1; }
sleep 1
say "primary: $(PSQL $P 'select version()' || echo FAILED)"
PSQL $P "CREATE EXTENSION IF NOT EXISTS amcheck" >/dev/null && say "amcheck: installed on primary"

say "== [2/9] synthetic schema + контрольная партия #1 (до base backup) =="
PSQL $P "
CREATE SCHEMA business;
CREATE TABLE business.orders (id serial primary key, tenant text not null, amount numeric(10,2) not null, note text, created_at timestamptz not null default now());
CREATE TABLE business.order_items (id serial primary key, order_id int not null references business.orders(id) on delete cascade, qty int not null);
CREATE INDEX orders_tenant_idx ON business.orders (tenant);
INSERT INTO business.orders (tenant, amount, note) SELECT 'tenant-alpha', 100 + g, 'batch1-row' || g FROM generate_series(1,10) g;
INSERT INTO business.order_items (order_id, qty) SELECT id, 1 FROM business.orders WHERE tenant='tenant-alpha';" >/dev/null
sleep 1.2
CKSUM1=$(PSQL $P "SELECT md5(string_agg(id::text || ':' || amount::text, ',' ORDER BY id)) FROM business.orders")
say "batch1: rows=$(PSQL $P 'select count(*) from business.orders') checksum=$CKSUM1"

say "== [3/9] физический base backup (pg_basebackup -Fp -X none) + pg_verifybackup =="
T_MS0=$(now_ms)
"$PG_BIN/pg_basebackup" -h 127.0.0.1 -p "$P" -U postgres -D "$BASE" -Fp -X none -c fast \
  --manifest-checksums=SHA256 --label=w01-staging-base >>"$LOG" 2>&1 || { say "FAIL pg_basebackup"; exit 1; }
VERIFY=$("$PG_BIN/pg_verifybackup" -n "$BASE" 2>&1 | tail -1)
T_MS1=$(now_ms)
say "base backup: $(du -sh "$BASE" | cut -f1), pg_verifybackup(-n): $VERIFY, $((T_MS1-T_MS0))мс"
[[ "$VERIFY" == *"backup successfully verified"* ]] || { say "FAIL pg_verifybackup"; exit 1; }
START_LSN=$(sed -n 's/.*START WAL LOCATION: [0-9A-F/]* (file \([0-9A-F]\{24\}\)).*/\1/p' "$BASE/backup_label")
say "backup START WAL: $START_LSN"

say "== [4/9] партии #2 (WAL-only) и #3 (после цели PITR) =="
PSQL $P "INSERT INTO business.orders (tenant, amount, note) SELECT 'tenant-beta', 200 + g, 'batch2-wal-only' || g FROM generate_series(1,7) g;" >/dev/null
sleep 1.2
TARGET_TIME=$(date -u '+%F %T.%N')
CKSUM_T=$(PSQL $P "SELECT md5(string_agg(id::text || ':' || amount::text, ',' ORDER BY id)) FROM business.orders")
sleep 1.5
PSQL $P "INSERT INTO business.orders (tenant, amount, note) SELECT 'tenant-gamma', 300 + g, 'batch3-after-target' || g FROM generate_series(1,5) g;" >/dev/null
PSQL $P "INSERT INTO business.order_items (order_id, qty) SELECT id, 2 FROM business.orders WHERE tenant='tenant-gamma';" >/dev/null
ROWS_P=$(PSQL $P "SELECT count(*) FROM business.orders")
CKSUM_P=$(PSQL $P "SELECT md5(string_agg(id::text || ':' || amount::text, ',' ORDER BY id)) FROM business.orders")
say "target_time=$TARGET_TIME (17 строк, checksum=$CKSUM_T); после batch3: rows=$ROWS_P checksum=$CKSUM_P"
"$PG_BIN/psql" -h "$SOCK" -p "$P" -U postgres -c "SELECT pg_switch_wal()" >/dev/null
sleep 3
say "archive: last_archived=$(PSQL $P "SELECT last_archived_wal FROM pg_stat_archiver") failed=$(PSQL $P "SELECT failed_count FROM pg_stat_archiver")"

say "== [5/9] непрерывность WAL-архива =="
ls "$ARCHIVE" | grep -E '^[0-9A-F]{24}$' | sort > "$ROOT/archive-list.txt"
python3 - "$START_LSN" "$ROOT/archive-list.txt" >>"$LOG" 2>&1 <<'PY' && CONT_OK=1 || CONT_OK=0
import sys
start, listfile = sys.argv[1], sys.argv[2]
def seg_num(s): return int(s[:8], 16) * 256 + int(s[9:24], 16)
start_n = seg_num(start)
segs = sorted(seg_num(l.strip()) for l in open(listfile))
assert segs and segs[0] <= start_n, "archive не содержит сегменты backup-старта"
missing = [hex(i) for i in range(start_n, max(segs) + 1) if i not in set(segs)]
assert not missing, f"разрывы архива: {missing}"
PY
N_SEGS=$(grep -cE '^[0-9A-F]{24}$' "$ROOT/archive-list.txt")
[[ "$CONT_OK" == 1 ]] && say "archive continuity: OK — сегменты с $START_LSN непрерывны ($N_SEGS сегментов)" || say "archive continuity: FAIL"

say "== [6/9] сценарий A: PITR на recovery_target_time @$RAP =="
RA="$ROOT/data-restore-a"
T_A0=$(now_ms)
cp -a "$BASE/." "$RA/"
cat >> "$RA/postgresql.auto.conf" <<CONF
archive_mode = off
restore_command = 'cp $ARCHIVE/%f %p'
recovery_target_time = '$TARGET_TIME'
recovery_target_action = 'promote'
CONF
touch "$RA/recovery.signal"
"$PG_BIN/pg_ctl" -D "$RA" -l "$ROOT/restore-a.log" -o "-p $RAP -c unix_socket_directories='$SOCK'" start >>"$LOG" 2>&1
ST=waiting
for _ in $(seq 1 90); do
  ST=$(PSQL $RAP "SELECT CASE WHEN pg_is_in_recovery() THEN 'recovery' ELSE 'promoted' END" 2>/dev/null || echo waiting)
  [[ "$ST" == "promoted" ]] && break
  sleep 0.5
done
ROWS_A=$(PSQL $RAP "SELECT count(*) FROM business.orders" 2>/dev/null || echo 0)
B3_A=$(PSQL $RAP "SELECT count(*) FROM business.orders WHERE note LIKE 'batch3%'" 2>/dev/null || echo -1)
CKSUM_A=$(PSQL $RAP "SELECT md5(string_agg(id::text || ':' || amount::text, ',' ORDER BY id)) FROM business.orders" 2>/dev/null || echo x)
TLI_A=$(PSQL $RAP "SELECT timeline_id FROM pg_control_checkpoint()" 2>/dev/null || echo '?')
T_A1=$(now_ms)
say "scenario A: rows=$ROWS_A batch3=$B3_A timeline=$TLI_A checksum=$CKSUM_A"
[[ "$ROWS_A" == "17" && "$B3_A" == "0" && "$CKSUM_A" == "$CKSUM_T" ]] && { say "scenario A: PASS — точный PITR на $TARGET_TIME"; A_OK=1; } || say "scenario A: FAIL"
say "RTO(A) = $((T_A1-T_A0)) мс (copy + restore + promote + verify)"
"$PG_BIN/pg_amcheck" -h "$SOCK" -p "$RAP" -U postgres -d postgres --heapallindexed --parent-check > "$ROOT/amcheck-a.txt" 2>&1
say "amcheck(A): $(tail -2 "$ROOT/amcheck-a.txt"; [[ -s "$ROOT/amcheck-a.txt" ]] || echo "clean (пустой вывод — проблем нет)")"
stop_verified "$RA" && say "instance A stopped: OK" || say "instance A stop: FAIL"

say "== [7/9] сценарий B: восстановление до конца архива @$RBP — RPO = 0 =="
RB="$ROOT/data-restore-b"
T_B0=$(now_ms)
cp -a "$BASE/." "$RB/"
cat >> "$RB/postgresql.auto.conf" <<CONF
archive_mode = off
restore_command = 'cp $ARCHIVE/%f %p'
CONF
touch "$RB/recovery.signal"
"$PG_BIN/pg_ctl" -D "$RB" -l "$ROOT/restore-b.log" -o "-p $RBP -c unix_socket_directories='$SOCK'" start >>"$LOG" 2>&1
STB=waiting
for _ in $(seq 1 90); do
  STB=$(PSQL $RBP "SELECT CASE WHEN pg_is_in_recovery() THEN 'recovery' ELSE 'done' END" 2>/dev/null || echo waiting)
  [[ "$STB" == "done" ]] && break
  sleep 0.5
done
ROWS_B=$(PSQL $RBP "SELECT count(*) FROM business.orders" 2>/dev/null || echo 0)
B3_B=$(PSQL $RBP "SELECT count(*) FROM business.orders WHERE note LIKE 'batch3%'" 2>/dev/null || echo -1)
CKSUM_B=$(PSQL $RBP "SELECT md5(string_agg(id::text || ':' || amount::text, ',' ORDER BY id)) FROM business.orders" 2>/dev/null || echo x)
T_B1=$(now_ms)
say "scenario B: rows=$ROWS_B batch3=$B3_B checksum=$CKSUM_B (primary: rows=$ROWS_P checksum=$CKSUM_P)"
[[ "$ROWS_B" == "$ROWS_P" && "$CKSUM_B" == "$CKSUM_P" ]] && { say "scenario B: PASS — RPO = 0 (состояние идентично primary)"; B_OK=1; } || say "scenario B: FAIL"
say "RTO(B) = $((T_B1-T_B0)) мс"

say "== [8/9] логический drill: pg_dump -Fc (primary) -> pg_restore в отдельную БД @B =="
T_L0=$(now_ms)
"$PG_BIN/pg_dump" -h "$SOCK" -p "$P" -U postgres -Fc -f "$ROOT/db-dump/business.dump" postgres >>"$LOG" 2>&1 || { say "FAIL pg_dump"; exit 1; }
head -c 5 "$ROOT/db-dump/business.dump" | grep -q "PGDMP" && say "pg_dump signature: OK ($(du -h "$ROOT/db-dump/business.dump" | cut -f1))"
PSQL $RBP "CREATE DATABASE business_restored" >/dev/null
"$PG_BIN/pg_restore" -h "$SOCK" -p "$RBP" -U postgres -d business_restored --no-owner --exit-on-error "$ROOT/db-dump/business.dump" >>"$LOG" 2>&1 || { say "FAIL pg_restore"; exit 1; }
ROWS_L=$(PSQL $RBP "SELECT count(*) FROM business.orders" business_restored 2>/dev/null || echo 0)
FK_L=$(PSQL $RBP "SELECT count(*) FROM pg_constraint WHERE connamespace='business'::regnamespace AND convalidated" business_restored 2>/dev/null || echo 0)
"$PG_BIN/pg_amcheck" -h "$SOCK" -p "$RBP" -U postgres -d business_restored --heapallindexed --parent-check > "$ROOT/amcheck-logical.txt" 2>&1
T_L1=$(now_ms)
AMCH_L="$(tail -2 "$ROOT/amcheck-logical.txt")"
say "logical restore: rows=$ROWS_L, validated FK=$FK_L, amcheck: ${AMCH_L:-clean}"
[[ "$ROWS_L" == "$ROWS_P" && "$FK_L" == "3" ]] && { say "logical drill: PASS"; L_OK=1; } || say "logical drill: FAIL"
say "RTO(logical) = $((T_L1-T_L0)) мс (dump + restore + amcheck)"
stop_verified "$RB" && say "instance B stopped: OK" || say "instance B stop: FAIL"
stop_verified "$ROOT/data-primary" && say "primary stopped: OK" || say "primary stop: FAIL"

say "== SUMMARY (фактические проверки) =="
say "archive continuity:     $([[ "$CONT_OK" == 1 ]] && echo PASS || echo FAIL)"
say "PITR target-time (A):   $([[ "$A_OK" == 1 ]] && echo PASS || echo FAIL) — RTO $((T_A1-T_A0)) мс"
say "PITR latest-WAL (B):    $([[ "$B_OK" == 1 ]] && echo PASS || echo FAIL) — RTO $((T_B1-T_B0)) мс, RPO = 0"
say "logical drill:          $([[ "$L_OK" == 1 ]] && echo PASS || echo FAIL) — RTO $((T_L1-T_L0)) мс"
[[ "$CONT_OK" == 1 && "$A_OK" == 1 && "$B_OK" == 1 && "$L_OK" == 1 ]] && { say "DRILL_RESULT: ALL PASS"; exit 0; } || { say "DRILL_RESULT: FAIL"; exit 1; }
