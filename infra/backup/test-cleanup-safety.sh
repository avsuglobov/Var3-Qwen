#!/usr/bin/env bash
# W-0.1.4 — тесты безопасной очистки staging-каталогов (замечание №3 аудита PR #61).
#
# Каждая опасная сцена обязана: завершиться с ненулевым кодом, НЕ удалить
# ничего вне staging root, оставить целевые данные нетронутыми. Проверка
# «нулевого удаления» — снимок (список файлов + sha256) до и после каждой
# сцены; различие снимков = провал теста.
#
# Сцены:
#   1. PITR_WORKDIR=/                      => отказ (exit 2), в / ничего не создано
#   2. PITR_WORKDIR=$HOME                  => отказ (exit 2), в $HOME ничего не создано
#   3. PITR_WORKDIR — симлинк              => отказ (exit 2), цель симлинка не тронута
#   4. удаление вне staging root (библиотека): файл вне root, сам root,
#      относительный путь, '../', симлинк, убегающий из root => отказ + файл цел
#   5. РЕАЛЬНЫЙ запущенный PostgreSQL, которого нельзя остановить (SIGSTOP
#      postmaster'а) => отказ, каталог данных не тронут; после SIGCONT =>
#      подтверждённая остановка => удаление разрешено
#   6. заглушка pg_ctl лжёт: stop rc=0, но сервер «всё ещё работает» => отказ;
#      stop rc!=0 => отказ; status «не работает» => удаление разрешено
#   7. отсутствующий каталог данных внутри root => корректный no-op (rc 0)
#   8. позитивный: реальный PostgreSQL, подтверждённая остановка => удаление OK
# Круг W-0.1 №2, сцена 3b: матрица валидации WORKDIR из 13 обязательных
# негативных сценариев (/, /etc и вложенные, /var и вложенные, $HOME и
# вложенные, $GITHUB_WORKSPACE и вложенные, корень и вложенные каталоги
# репозитория, симлинки, сам /tmp, разрешённый staging root => PASS).
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REAL_BIN="${CLN_TEST_PGBIN:?CLN_TEST_PGBIN должен указывать на каталог с бинарниками PostgreSQL}"
WORK="${CLN_TEST_WORKDIR:-/tmp/w01-cleanup-test}"
LOG="$WORK/cleanup-test-log.txt"

[[ -x "$REAL_BIN/pg_ctl" && -x "$REAL_BIN/initdb" && -x "$REAL_BIN/psql" ]] \
  || { echo "CLN_TEST_PGBIN=$REAL_BIN: нет pg_ctl/initdb/psql" >&2; exit 2; }
# Сценарии в CI и локально запускаются как `bash <script>` (exec-бит не
# обязателен), поэтому проверяется читаемость, а не исполняемость.
[[ -r "$HERE/pitr-safety.sh" && -r "$HERE/pitr-staging.sh" ]] \
  || { echo "не найдены pitr-safety.sh / pitr-staging.sh" >&2; exit 2; }

rm -rf "$WORK"; mkdir -p "$WORK" "$WORK/sock"
: > "$LOG"
say() { echo "[$(date -u '+%F %T')] $*" | tee -a "$LOG"; }
TOTAL=0; PASSED=0

# shellcheck source=pitr-safety.sh
source "$HERE/pitr-safety.sh"

snapshot() { # $1 каталог, $2 префикс файлов снимка
  ( cd "$1" && find . -mindepth 1 | LC_ALL=C sort ) > "$2.list"
  ( cd "$1" && find . -mindepth 1 -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum ) > "$2.sums" 2>/dev/null || true
}
verify_unchanged() { # $1 каталог, $2 префикс => rc 0 = не изменился
  local ok=1
  ( cd "$1" && find . -mindepth 1 | LC_ALL=C sort ) > "$2.list.new" 2>/dev/null || ok=0
  ( cd "$1" && find . -mindepth 1 -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum ) > "$2.sums.new" 2>/dev/null || true
  diff -q "$2.list" "$2.list.new" >/dev/null 2>&1 || ok=0
  diff -q "$2.sums" "$2.sums.new" >/dev/null 2>&1 || ok=0
  rm -f "$2.list.new" "$2.sums.new"
  [[ $ok == 1 ]]
}

# check <имя> <условие-команда...> — rc 0 условия = PASS
check() {
  local name="$1"; shift
  TOTAL=$((TOTAL+1))
  if "$@" >>"$LOG" 2>&1; then PASSED=$((PASSED+1)); say "PASS: $name"; else say "FAIL: $name (детали: $LOG)"; fi
  return 0
}

say "== Тесты безопасной очистки staging (реальный PostgreSQL: $("$REAL_BIN/postgres" --version)) =="

# ===================== [1] PITR_WORKDIR=/ =====================================
say "-- сцена 1: PITR_WORKDIR=/ --"
mkdir -p "$WORK/canary-slash"
echo "canary-slash" > "$WORK/canary-slash/canary.txt"
snapshot "$WORK/canary-slash" "$WORK/m1"
OUT1=$(PITR_PG_BIN="$REAL_BIN" PITR_WORKDIR=/ bash "$HERE/pitr-staging.sh" 2>&1); RC1=$?
say "сцена 1: rc=$RC1, сообщение: $(printf '%s' "$OUT1" | grep -m1 -E 'SAFETY|чёрн' || echo '-')"
# Гвард от пред-существовавших путей (на чистом runner'е их нет):
# проверка «не создано» применяется только к путям, которых не было до теста.
assert_absent() { # $1 путь — rc 0, если путь отсутствует ИЛИ существовал до теста
  local p="$1"
  if [[ -n "${PREEXISTED[$p]:-}" ]]; then return 0; fi
  test ! -e "$p"
}
declare -A PREEXISTED=()
for p in /data-primary /data-restore-a /data-restore-b /wal-archive /base-backup /db-dump /tmp/w01-pitr-run; do
  [[ -e "$p" ]] && PREEXISTED[$p]=1
done
check "сцена 1: PITR_WORKDIR=/ отклонён (ненулевой rc)" test "$RC1" -ne 0
check "сцена 1: сообщение о чёрном списке/корне ФС" grep -qE "чёрн|корень файловой системы" <<<"$OUT1"
check "сцена 1: в / не создан data-primary" assert_absent /data-primary
check "сцена 1: в / не создан wal-archive" assert_absent /wal-archive
check "сцена 1: в / не создан base-backup" assert_absent /base-backup
check "сцена 1: сокет-каталог не создан" assert_absent /tmp/w01-pitr-run
check "сцена 1: канарейка вне staging не тронута" verify_unchanged "$WORK/canary-slash" "$WORK/m1"

# ===================== [2] PITR_WORKDIR=$HOME =================================
say "-- сцена 2: PITR_WORKDIR=\$HOME --"
mkdir -p "$HOME/csn-canary-home"
echo "canary-home" > "$HOME/csn-canary-home/canary.txt"
snapshot "$HOME/csn-canary-home" "$WORK/m2"
OUT2=$(PITR_PG_BIN="$REAL_BIN" PITR_WORKDIR="$HOME" bash "$HERE/pitr-staging.sh" 2>&1); RC2=$?
say "сцена 2: rc=$RC2, сообщение: $(printf '%s' "$OUT2" | grep -m1 -E 'SAFETY|чёрн' || echo '-')"
check "сцена 2: PITR_WORKDIR=\$HOME отклонён" test "$RC2" -ne 0
check "сцена 2: в \$HOME не создан data-primary" bash -c "test ! -e '$HOME/data-primary'"
check "сцена 2: в \$HOME не создан wal-archive" bash -c "test ! -e '$HOME/wal-archive'"
check "сцена 2: канарейка в \$HOME не тронута" verify_unchanged "$HOME/csn-canary-home" "$WORK/m2"

# ===================== [3] PITR_WORKDIR — симлинк =============================
say "-- сцена 3: PITR_WORKDIR — симлинк --"
mkdir -p "$WORK/sym-target/precious"
echo "do-not-delete" > "$WORK/sym-target/precious/data.txt"
snapshot "$WORK/sym-target" "$WORK/m3"
ln -sfn "$WORK/sym-target" "$WORK/sym-link"
OUT3=$(PITR_PG_BIN="$REAL_BIN" PITR_WORKDIR="$WORK/sym-link" bash "$HERE/pitr-staging.sh" 2>&1); RC3=$?
say "сцена 3: rc=$RC3, сообщение: $(printf '%s' "$OUT3" | grep -m1 -E 'SAFETY|симлинк' || echo '-')"
check "сцена 3: симлинк-путь отклонён" test "$RC3" -ne 0
check "сцена 3: сообщение о запрете симлинков" grep -q "симлинк" <<<"$OUT3"
check "сцена 3: цель симлинка не тронута" verify_unchanged "$WORK/sym-target" "$WORK/m3"

# ============ [3b] матрица валидации WORKDIR (круг W-0.1 №2) ===================
# Чёрный список обязан запрещать не только сами каталоги, но и ВСЕ их вложенные
# пути; WORKDIR обязан лежать строго внутри разрешённой staging-базы /tmp;
# симлинки запрещены; fail-closed при невозможности канонизации. Отказ
# валидации ДО любых операций — подтверждается контрольными снимками/канарейками.
say "-- сцена 3b: матрица валидации WORKDIR (13 обязательных сценариев) --"
expect_reject() { # $1 имя, $2 кандидат; rc обязано быть != 0
  local name="$1" cand="$2" out rc
  out=$(pitr_safety_validate_workdir "$cand" 2>&1); rc=$?
  TOTAL=$((TOTAL+1))
  if (( rc != 0 )); then PASSED=$((PASSED+1)); say "PASS: $name"; else say "FAIL: $name (rc=0 — fail-closed обойдён!)"; fi
  return 0
}
expect_reject "3b-1: / — отказ" "/"
expect_reject "3b-2: /etc — отказ" "/etc"
expect_reject "3b-3: /etc/some-directory (вложенный) — отказ" "/etc/some-directory"
expect_reject "3b-4: /var — отказ" "/var"
expect_reject "3b-5: /var/lib/some-directory (вложенный) — отказ" "/var/lib/some-directory"
expect_reject "3b-tmp: сам /tmp — отказ (только строго внутри базы)" "/tmp"

# [6] $HOME — отказ; канарейка в HOME не тронута
mkdir -p "$HOME/csn-canary-home" # уже создано сценой 2; повтор идемпотентен
HOME_SNAP="$WORK/m3b-home"
snapshot "$HOME/csn-canary-home" "$HOME_SNAP"
OUT3B6=$(pitr_safety_validate_workdir "$HOME" 2>&1); RC3B6=$?
check "3b-6: \$HOME — отказ" test "$RC3B6" -ne 0
check "3b-6: канарейка в \$HOME не тронута (снимок+SHA256)" verify_unchanged "$HOME/csn-canary-home" "$HOME_SNAP"

# [7] $HOME/subdirectory — отказ; реальный подкаталог с канарейкой не тронут
mkdir -p "$HOME/csn-neg-sub/precious"
echo "home-nested-do-not-delete" > "$HOME/csn-neg-sub/precious/data.txt"
snapshot "$HOME/csn-neg-sub" "$WORK/m3b-homesub"
OUT3B7=$(pitr_safety_validate_workdir "$HOME/csn-neg-sub" 2>&1); RC3B7=$?
check "3b-7: \$HOME/subdirectory — отказ" test "$RC3B7" -ne 0
check "3b-7: подкаталог в \$HOME не тронут (снимок+SHA256)" verify_unchanged "$HOME/csn-neg-sub" "$WORK/m3b-homesub"

# [8] $GITHUB_WORKSPACE/subdirectory — отказ; канарейка не тронута
mkdir -p "$WORK/fake-ws/sub/precious"
echo "ws-nested-do-not-delete" > "$WORK/fake-ws/sub/precious/data.txt"
snapshot "$WORK/fake-ws/sub" "$WORK/m3b-wssub"
OUT3B8=$(GITHUB_WORKSPACE="$WORK/fake-ws" pitr_safety_validate_workdir "$WORK/fake-ws/sub" 2>&1); RC3B8=$?
check "3b-8: \$GITHUB_WORKSPACE/subdirectory — отказ" test "$RC3B8" -ne 0
check "3b-8: подкаталог CI-воркспейса не тронут (снимок+SHA256)" verify_unchanged "$WORK/fake-ws/sub" "$WORK/m3b-wssub"

# [9] корень репозитория — отказ; [10] вложенный каталог репозитория — отказ
REPO_ROOT="$(git -C "$HERE" rev-parse --show-toplevel 2>/dev/null || true)"
if [[ -n "$REPO_ROOT" ]]; then
  expect_reject "3b-9: корень репозитория — отказ" "$REPO_ROOT"
  expect_reject "3b-10: вложенный каталог репозитория — отказ" "$REPO_ROOT/infra"
  FILESHA_BEFORE=$(sha256sum "$REPO_ROOT/infra/backup/wal_continuity.py" 2>/dev/null | cut -d' ' -f1)
  pitr_safety_validate_workdir "$REPO_ROOT/infra" >/dev/null 2>&1 || true
  FILESHA_AFTER=$(sha256sum "$REPO_ROOT/infra/backup/wal_continuity.py" 2>/dev/null | cut -d' ' -f1)
  check "3b-10: файл в репозитории не изменён (SHA256 до/после)" test "$FILESHA_BEFORE" == "$FILESHA_AFTER"
else
  TOTAL=$((TOTAL+1)); say "FAIL: 3b-9/10 — не определён корень репозитория"
fi

# [11] симлинк НА разрешённый каталог — отказ; [12] симлинк ВНЕ staging root — отказ
mkdir -p "$WORK/allowed-target/precious" "$WORK/outside-ws/precious"
echo "allowed-do-not-delete" > "$WORK/allowed-target/precious/data.txt"
echo "outside-do-not-delete" > "$WORK/outside-ws/precious/data.txt"
snapshot "$WORK/allowed-target" "$WORK/m3b-allowed"
snapshot "$WORK/outside-ws" "$WORK/m3b-outside"
ln -sfn "$WORK/allowed-target" "$WORK/link-to-allowed"
ln -sfn "$WORK/outside-ws" "$WORK/link-outside"
OUT3B11=$(pitr_safety_validate_workdir "$WORK/link-to-allowed" 2>&1); RC3B11=$?
check "3b-11: симлинк на разрешённый каталог — отказ" test "$RC3B11" -ne 0
OUT3B12=$(pitr_safety_validate_workdir "$WORK/link-outside" 2>&1); RC3B12=$?
check "3b-12: симлинк вне staging root — отказ" test "$RC3B12" -ne 0
check "3b-11: цель симлинка (разрешённая) не тронута" verify_unchanged "$WORK/allowed-target" "$WORK/m3b-allowed"
check "3b-12: цель симлинка (внешняя) не тронута" verify_unchanged "$WORK/outside-ws" "$WORK/m3b-outside"
# 12b: rm_staging отказывает симлинку, убегающему из root (уровень удаления)
mkdir -p "$WORK/root3b"
ln -sfn "$WORK/outside-ws" "$WORK/root3b/escape-link"
RC3BE=0; pitr_safety_rm_staging "$WORK/root3b/escape-link" "$WORK/root3b" "$REAL_BIN/pg_ctl" "$LOG" 5 || RC3BE=$?
check "3b-12b: rm_staging: симлинк, убегающий из root — отказ" test "$RC3BE" -ne 0
check "3b-12b: внешняя цель убегающего симлинка цела" test -f "$WORK/outside-ws/precious/data.txt"

# [13] разрешённый изолированный staging root — PASS
mkdir -p "$WORK/allowed-staging"
CANON_OK=$(pitr_safety_validate_workdir "$WORK/allowed-staging" 2>/dev/null); RC3B13=$?
check "3b-13: разрешённый изолированный staging root (в /tmp) — PASS" \
  bash -c "test '$RC3B13' -eq 0 && test '$CANON_OK' == '$WORK/allowed-staging'"

# Уровень pitr-staging.sh: вложенный системный путь отклонён ДО любых операций
OUT3B14=$(PITR_PG_BIN="$REAL_BIN" PITR_WORKDIR=/var/lib/some-directory bash "$HERE/pitr-staging.sh" 2>&1); RC3B14=$?
check "3b-14: pitr-staging: /var/lib/some-directory отклонён" test "$RC3B14" -ne 0
check "3b-14: вложенный системный путь не создан" test ! -e "/var/lib/some-directory"
check "3b-14: сообщение о чёрном списке" grep -q "чёрн" <<<"$OUT3B14"

# ===================== [4] удаление вне staging root (библиотека) ==============
say "-- сцена 4: pitr_safety_rm_staging вне staging root --"
mkdir -p "$WORK/outside-root" "$WORK/root4"
echo "outside" > "$WORK/outside-root/keep-me.txt"
ln -sfn "$WORK/outside-root" "$WORK/root4/escape-link"
ROOT4="$WORK/root4"
RC4A=0; pitr_safety_rm_staging "$WORK/outside-root/keep-me.txt" "$ROOT4" "$REAL_BIN/pg_ctl" "$LOG" 5 || RC4A=$?
RC4B=0; pitr_safety_rm_staging "$ROOT4" "$ROOT4" "$REAL_BIN/pg_ctl" "$LOG" 5 || RC4B=$?
RC4C=0; pitr_safety_rm_staging "relative/path.txt" "$ROOT4" "$REAL_BIN/pg_ctl" "$LOG" 5 || RC4C=$?
RC4D=0; pitr_safety_rm_staging "$ROOT4/../outside-via-dotdot" "$ROOT4" "$REAL_BIN/pg_ctl" "$LOG" 5 || RC4D=$?
RC4E=0; pitr_safety_rm_staging "$ROOT4/escape-link" "$ROOT4" "$REAL_BIN/pg_ctl" "$LOG" 5 || RC4E=$?
check "сцена 4a: файл вне root — отказ" test "$RC4A" -ne 0
check "сцена 4a: файл вне root цел" test -f "$WORK/outside-root/keep-me.txt"
check "сцена 4b: сам staging root — отказ" test "$RC4B" -ne 0
check "сцена 4c: относительный путь — отказ" test "$RC4C" -ne 0
check "сцена 4d: '..'-путь — отказ" test "$RC4D" -ne 0
check "сцена 4e: симлинк, убегающий из root — отказ" test "$RC4E" -ne 0
check "сцена 4e: цель убегающего симлинка цела" test -f "$WORK/outside-root/keep-me.txt"

# ===================== [5] реальный PG, который нельзя остановить ==============
say "-- сцена 5: РЕАЛЬНЫЙ запущенный PostgreSQL + SIGSTOP postmaster'а --"
PORT5=54341
ROOT5="$WORK/root5"
"$REAL_BIN/initdb" -D "$ROOT5/data-live" -U postgres --auth=trust --no-locale --encoding=UTF8 >>"$LOG" 2>&1 \
  && cat >> "$ROOT5/data-live/postgresql.conf" <<CONF
listen_addresses = '127.0.0.1'
port = $PORT5
unix_socket_directories = '$WORK/sock'
CONF
"$REAL_BIN/pg_ctl" -D "$ROOT5/data-live" -l "$WORK/pg5.log" start >>"$LOG" 2>&1 \
  || say "FAIL подготовки: инстанс сцены 5 не стартовал"
"$REAL_BIN/psql" -h 127.0.0.1 -p "$PORT5" -U postgres -d postgres -tA -c "CREATE TABLE t5(a int); INSERT INTO t5 VALUES (42);" >>"$LOG" 2>&1 || true
PMPID=$(head -1 "$ROOT5/data-live/postmaster.pid" 2>/dev/null || echo "")
snapshot "$ROOT5/data-live" "$WORK/m5"
if [[ -n "$PMPID" ]]; then
  kill -STOP "$PMPID" && say "postmaster $PMPID заморожен (SIGSTOP)"
  sleep 0.5
  RC5=0; pitr_safety_rm_staging "$ROOT5/data-live" "$ROOT5" "$REAL_BIN/pg_ctl" "$LOG" 8 || RC5=$?
  check "сцена 5a: неподтверждённая остановка => отказ" test "$RC5" -ne 0
  check "сцена 5a: каталог данных НЕ удалён" test -f "$ROOT5/data-live/PG_VERSION"
  check "сцена 5a: postmaster.pid на месте (инстанс не убит молча)" test -f "$ROOT5/data-live/postmaster.pid"
  check "сцена 5a: данные не тронуты (снимок идентичен)" verify_unchanged "$ROOT5/data-live" "$WORK/m5"
  kill -CONT "$PMPID" && say "postmaster разморожен (SIGCONT)"
  sleep 2
  RC5B=0; pitr_safety_rm_staging "$ROOT5/data-live" "$ROOT5" "$REAL_BIN/pg_ctl" "$LOG" 30 || RC5B=$?
  check "сцена 5b: после подтверждённой остановки удаление разрешено" test "$RC5B" -eq 0
  check "сцена 5b: каталог данных удалён" bash -c "test ! -e '$ROOT5/data-live'"
else
  TOTAL=$((TOTAL+1)); say "FAIL: сцена 5 — не удалось получить PID postmaster'а"
fi

# ===================== [6] лживая заглушка pg_ctl ==============================
say "-- сцена 6: заглушка pg_ctl (stop отчитывается, сервер «жив») --"
mkdir -p "$WORK/fake-bin" "$WORK/root6"
cat > "$WORK/fake-bin/pg_ctl" <<'FAKE'
#!/bin/sh
# заглушка: подкоманда ищется в аргументах (pg_ctl вызывается как "-D <dir> <cmd>")
SUBCMD=""
for a in "$@"; do
  case "$a" in
    status|stop|start) SUBCMD="$a" ;;
  esac
done
case "$SUBCMD" in
  status) exit "${FAKE_STATUS_RC:-0}" ;;
  stop)   exit "${FAKE_STOP_RC:-0}" ;;
esac
exit 0
FAKE
chmod +x "$WORK/fake-bin/pg_ctl"
mkdir -p "$WORK/root6/fake-cluster"
echo "17" > "$WORK/root6/fake-cluster/PG_VERSION"
printf '9999\n/tmp\n54321\n' > "$WORK/root6/fake-cluster/postmaster.pid"
echo "data" > "$WORK/root6/fake-cluster/datafile.bin"
snapshot "$WORK/root6/fake-cluster" "$WORK/m6"
RC6A=0; pitr_safety_rm_staging "$WORK/root6/fake-cluster" "$WORK/root6" "$WORK/fake-bin/pg_ctl" "$LOG" 5 || RC6A=$?
check "сцена 6a: stop rc=0 при живом сервере => отказ (лжесвидетельство поймано)" test "$RC6A" -ne 0
check "сцена 6a: фейковый кластер не тронут" verify_unchanged "$WORK/root6/fake-cluster" "$WORK/m6"
export FAKE_STOP_RC=1
RC6B=0; pitr_safety_rm_staging "$WORK/root6/fake-cluster" "$WORK/root6" "$WORK/fake-bin/pg_ctl" "$LOG" 5 || RC6B=$?
check "сцена 6b: stop rc!=0 => отказ" test "$RC6B" -ne 0
check "сцена 6b: фейковый кластер не тронут" verify_unchanged "$WORK/root6/fake-cluster" "$WORK/m6"
export FAKE_STOP_RC=0; export FAKE_STATUS_RC=1
RC6C=0; pitr_safety_rm_staging "$WORK/root6/fake-cluster" "$WORK/root6" "$WORK/fake-bin/pg_ctl" "$LOG" 5 || RC6C=$?
check "сцена 6c: статус «не работает» => удаление разрешено" test "$RC6C" -eq 0
check "сцена 6c: фейковый кластер удалён" bash -c "test ! -e '$WORK/root6/fake-cluster'"

# ===================== [7] отсутствующий каталог данных ========================
say "-- сцена 7: отсутствующий каталог данных внутри root — no-op --"
mkdir -p "$WORK/root7"
RC7=0; pitr_safety_rm_staging "$WORK/root7/no-such-dir" "$WORK/root7" "$REAL_BIN/pg_ctl" "$LOG" 5 || RC7=$?
check "сцена 7: отсутствующий каталог => rc 0 (no-op)" test "$RC7" -eq 0

# ===================== [8] позитивный: полный цикл =============================
say "-- сцена 8: позитивный — реальный PG, подтверждённая остановка => удаление --"
PORT8=54342
ROOT8="$WORK/root8"
"$REAL_BIN/initdb" -D "$ROOT8/data-x" -U postgres --auth=trust --no-locale --encoding=UTF8 >>"$LOG" 2>&1 \
  && cat >> "$ROOT8/data-x/postgresql.conf" <<CONF
listen_addresses = '127.0.0.1'
port = $PORT8
unix_socket_directories = '$WORK/sock'
CONF
if "$REAL_BIN/pg_ctl" -D "$ROOT8/data-x" -l "$WORK/pg8.log" start >>"$LOG" 2>&1; then
  "$REAL_BIN/psql" -h 127.0.0.1 -p "$PORT8" -U postgres -d postgres -tA -c "CREATE TABLE t8(a int); INSERT INTO t8 VALUES (7);" >>"$LOG" 2>&1 || true
  RC8=0; pitr_safety_rm_staging "$ROOT8/data-x" "$ROOT8" "$REAL_BIN/pg_ctl" "$LOG" 30 || RC8=$?
  check "сцена 8: подтверждённая остановка + удаление => rc 0" test "$RC8" -eq 0
  check "сцена 8: каталог данных удалён" bash -c "test ! -e '$ROOT8/data-x'"
  check "сцена 8: вне staging root ничего не удалено (canary сцены 4 цел)" test -f "$WORK/outside-root/keep-me.txt"
else
  TOTAL=$((TOTAL+1)); say "FAIL: сцена 8 — инстанс не стартовал"
fi

# ===================== уборка ===================================================
for port in "$PORT5" "$PORT8"; do :; done
pgrep -f "unix_socket_directories = '$WORK/sock'" >/dev/null 2>&1 && {
  say "  (уборка: остановка оставшихся тест-инстансов)"
  "$REAL_BIN/pg_ctl" -D "$ROOT5/data-live" stop -m immediate -w >>"$LOG" 2>&1 || true
  "$REAL_BIN/pg_ctl" -D "$ROOT8/data-x" stop -m immediate -w >>"$LOG" 2>&1 || true
}

say "== Итог тестов безопасности очистки =="
say "CLEANUP-TEST: $PASSED/$TOTAL PASS"
if (( PASSED == TOTAL )) && (( TOTAL >= 35 )); then
  say "CLEANUP-TEST: PASS — безопасная очистка staging подтверждена"
  exit 0
fi
say "CLEANUP-TEST: FAIL"
exit 1
