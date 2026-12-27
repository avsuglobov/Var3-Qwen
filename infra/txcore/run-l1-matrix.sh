#!/usr/bin/env bash
# W-0.1.3: воспроизводимый запуск эталонной L1-матрицы Transactional Core v1.5.1.
#
# Использование: ./run-l1-matrix.sh <16|17> [run-label] [outdir]
#
# Что делает (fail-closed):
#   1) забирает эталонные артефакты из ветки origin/audit/transactional-core-v1.5.1
#      (run_tests.py, txcore_schema.sql, txcore_security.sql, SHA256SUMS.txt);
#   2) проверяет ВСЕ checksums по SHA256SUMS.txt — расхождение = аварийный выход;
#   3) запускает 264 сценария: TX_ONLY=<ver> python3 run_tests.py
#      (harness v1.5.1 сам отказывается работать без одноверсионного пина).
#
# Требования к кластеру (см. ENVIRONMENT_INVENTORY.md §2):
#   PostgreSQL <ver>, trust auth, superuser postgres, unix-сокет TX_PGHOST,
#   порт TX_P16=54316 / TX_P17=54317, обязательный TCP 127.0.0.1.
#   Зависимости: python3 + psycopg (pip install psycopg).
set -euo pipefail
# GitHub runner может иметь ASCII-locale stdout: harness печатает русские
# описания с эм-дашами — без явного UTF-8 будет UnicodeEncodeError и suite
# crashed (см. CI run 49730917669). Явно включаем UTF-8 mode (PEP 540).
export PYTHONUTF8=1
export PYTHONIOENCODING=utf-8
VER="${1:-}"
RUN_LABEL="${2:-ci-$(date +%Y%m%d%H%M%S)}"
OUTDIR="${3:-l1-out}"
# The immutable source is retained as a Git tag, not as a working branch.
# Fetch the tag explicitly so branch cleanup cannot break the verification matrix.
REF_TAG="${TX_REF_TAG:-archive/audit/transactional-core-v1.5.1}"
REF_DIR="${TX_REF_DIR:-docs/audits/transactional-core-v1.5.1}"

[[ "$VER" == "16" || "$VER" == "17" ]] || { echo "использование: $0 <16|17> [run-label] [outdir]" >&2; exit 2; }
command -v python3 >/dev/null || { echo "python3 не найден" >&2; exit 2; }
python3 -c "import psycopg" 2>/dev/null || { echo "psycopg не установлен: pip install psycopg" >&2; exit 2; }

WORK="$(mktemp -d "${TMPDIR:-/tmp}/txcore-ref.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

echo "== [1/3] извлечение эталонных артефактов из tag $REF_TAG =="
git fetch --quiet origin "refs/tags/$REF_TAG:refs/tmp-txcore-ref" || {
  echo "ОШИБКА: обязательный эталонный tag refs/tags/$REF_TAG недоступен" >&2
  exit 1
}
git archive "refs/tmp-txcore-ref" -- "$REF_DIR" | tar -x -C "$WORK"
git update-ref -d refs/tmp-txcore-ref
cp "$WORK/$REF_DIR/"* "$WORK/"
ls "$WORK"

echo "== [2/3] проверка целостности (SHA256, fail-closed) =="
( cd "$WORK" && sha256sum -c SHA256SUMS.txt )

echo "== [3/3] запуск 264 сценариев на PG$VER (TX_ONLY=$VER, run=$RUN_LABEL) =="
mkdir -p "$OUTDIR"
TX_ONLY="$VER" TX_RUN="$RUN_LABEL" TX_OUTDIR="$(cd "$OUTDIR" && pwd)" \
  python3 "$WORK/run_tests.py" | tee "$OUTDIR/stdout-$VER-$RUN_LABEL.txt"

echo "== проверка результата (fail-closed: требуется '264 PASS / 0 FAIL of 264') =="
grep -E "PG$VER $RUN_LABEL: 264 PASS / 0 FAIL of 264" "$OUTDIR/stdout-$VER-$RUN_LABEL.txt" \
  || { echo "ОШИБКА: результат не 264/264 — см. $OUTDIR" >&2; exit 1; }
echo "OK: 264/264 PASS на PostgreSQL $VER (артефакты: $OUTDIR)"
