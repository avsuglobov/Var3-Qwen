#!/usr/bin/env bash
# W-0.1.5 — отрицательный (негативный) тест fail-closed контура Restore Drill.
#
# Что проверяет: подмена pg_amcheck бинарником-заглушкой, который при каждом
# вызове возвращает ненулевой exit code (имитация обнаруженного повреждения
# индексов/куча). pitr-staging.sh ОБЯЗАН при этом:
#   1) завершиться с ненулевым кодом возврата;
#   2) зафиксировать в логе FAIL по pg_amcheck и маркер DRILL_RESULT: FAIL;
#   3) НЕ печатать DRILL_RESULT: ALL PASS.
# Если drill "прошёл" (exit 0) или не зафиксировал FAIL — сам негативный тест
# считается проваленным (exit 1): это означало бы, что fail-closed обойдён.
#
# Переменные окружения:
#   PITR_PG_BIN      каталог с РЕАЛЬНЫМИ бинарниками PostgreSQL (required)
#   NEG_TEST_WORKDIR рабочий каталог теста (default: /tmp/w01-neg-test)
set -uo pipefail

REAL_BIN="${PITR_PG_BIN:?PITR_PG_BIN должен указывать на каталог с бинарниками PostgreSQL}"
WORK="${NEG_TEST_WORKDIR:-/tmp/w01-neg-test}"
FAKE_BIN="$WORK/fake-bin"
LOG="$WORK/negative-test-log.txt"
DRILL_DIR="$WORK/drill"
DRILL_LOG="$DRILL_DIR/drill-log.txt"
DRILL_STDOUT="$WORK/drill-stdout.txt"

[[ -x "$REAL_BIN/postgres" && -x "$REAL_BIN/pg_amcheck" ]] \
  || { echo "PITR_PG_BIN=$REAL_BIN: нет postgres/pg_amcheck" >&2; exit 2; }
for tool in pg_ctl pg_basebackup pg_verifybackup pg_dump pg_restore initdb psql; do
  [[ -x "$REAL_BIN/$tool" ]] || { echo "не найден $REAL_BIN/$tool" >&2; exit 2; }
done

rm -rf "$WORK" "$DRILL_DIR"; mkdir -p "$FAKE_BIN" "$WORK"
: > "$LOG"
say() { echo "[$(date -u '+%F %T')] $*" | tee -a "$LOG"; }

say "== Негативный тест: подменённый pg_amcheck (ненулевой exit code на любой вызов) =="
say "реальные бинарники: $REAL_BIN ($("$REAL_BIN/postgres" --version))"
for b in "$REAL_BIN"/*; do ln -sf "$b" "$FAKE_BIN/$(basename "$b")"; done
# Сначала remove-симлинк: `cat >` через симлинк записал бы В РЕАЛЬНЫЙ бинарник
# (на runner он принадлежит root — Permission denied, и подмена молча не ставится).
rm -f "$FAKE_BIN/pg_amcheck"
cat > "$FAKE_BIN/pg_amcheck" <<'FAKE'
#!/bin/sh
# Подмена для негативного теста: имитирует pg_amcheck, обнаруживший повреждение.
echo "simulated integrity failure: fake pg_amcheck exits non-zero (negative test)" >&2
exit 3
FAKE
chmod +x "$FAKE_BIN/pg_amcheck"
# Страховки валидности теста: подмена — обычный файл (не ссылка), реальный
# pg_amcheck не повреждён, заглушка действительно возвращает именно exit 3.
[[ -f "$FAKE_BIN/pg_amcheck" && ! -L "$FAKE_BIN/pg_amcheck" ]] \
  || { say "FAIL: $FAKE_BIN/pg_amcheck не является обычным файлом — подмена не установлена"; exit 1; }
"$REAL_BIN/pg_amcheck" --version >/dev/null 2>&1 \
  || { say "FAIL: реальный pg_amcheck в $REAL_BIN не отвечает — тест невалиден"; exit 1; }
say "подмена установлена: $FAKE_BIN/pg_amcheck — всегда exit 3"
"$FAKE_BIN/pg_amcheck" >/dev/null 2>&1; RC_FAKE=$?
[[ $RC_FAKE -eq 3 ]] || { say "FAIL: контроль заглушки вернул exit=$RC_FAKE, ожидался 3 — подмена не работает, тест невалиден"; exit 1; }
say "контроль заглушки: exit=3 — корректно"

say "запуск pitr-staging.sh с PITR_PG_BIN=$FAKE_BIN (ожидание: FAIL всего drill)..."
PITR_PG_BIN="$FAKE_BIN" PITR_WORKDIR="$DRILL_DIR" bash "$(dirname "$0")/pitr-staging.sh" \
  > "$DRILL_STDOUT" 2>&1
DRILL_RC=$?

say "drill завершился с кодом $DRILL_RC"
[[ $DRILL_RC -ne 0 ]] || { say "NEGATIVE_TEST: FAIL — drill завершился с кодом 0 при падающем pg_amcheck: fail-closed НЕ работает"; exit 1; }

grep -q "simulated integrity failure" "$DRILL_LOG" "$DRILL_STDOUT" 2>/dev/null \
  || { say "NEGATIVE_TEST: FAIL — в логах drill нет следа подменённого pg_amcheck (drill упал по другой причине)"; exit 1; }
grep -q "pg_amcheck(A)" "$DRILL_LOG" \
  || { say "NEGATIVE_TEST: FAIL — в drill-логе нет строки проверки pg_amcheck(A)"; exit 1; }

if grep -q "DRILL_RESULT: ALL PASS" "$DRILL_LOG" "$DRILL_STDOUT" 2>/dev/null; then
  say "NEGATIVE_TEST: FAIL — drill напечатал DRILL_RESULT: ALL PASS, несмотря на падение pg_amcheck"
  exit 1
fi
grep -q "DRILL_RESULT: FAIL" "$DRILL_LOG" \
  || { say "NEGATIVE_TEST: FAIL — drill вернул ненулевой код, но не зафиксировал DRILL_RESULT: FAIL"; exit 1; }

say "все критерии выполнены: exit=$DRILL_RC (≠0), FAIL по pg_amcheck(A) зафиксирован, DRILL_RESULT: FAIL, ALL PASS отсутствует"
say "NEGATIVE_TEST: PASS — fail-closed контур drill подтверждён"
exit 0
