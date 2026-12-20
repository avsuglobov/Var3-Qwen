#!/usr/bin/env bash
# W-2.1.1b preflight unit-test driver. This increment validates CLI/D-02
# guards and local delivery-directory primitives; no DB provisioning occurs.
set -euo pipefail
umask 077
export PYTHONUTF8=1
export PYTHONIOENCODING=utf-8

HERE="$(cd "$(dirname "$0")" && pwd)"
ONLY=""
OUTDIR="w2-1-1b-out"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --only)
      ONLY="${2:-}"
      shift 2
      ;;
    -h|--help)
      echo "usage: run-provision-tool-matrix.sh [--only 16|17] [outdir]"
      exit 0
      ;;
    *)
      OUTDIR="$1"
      shift
      ;;
  esac
done

case "$ONLY" in
  ""|16|17) ;;
  *) echo "--only must be 16 or 17" >&2; exit 2 ;;
esac

command -v python3 >/dev/null || { echo "python3 not found" >&2; exit 2; }
mkdir -p "$OUTDIR"
OUTDIR="$(cd "$OUTDIR" && pwd)"
LOG="$OUTDIR/preflight-unit-${ONLY:-all}.txt"

(
  cd "$HERE"
  python3 -m py_compile provision_tac_tool.py provision_tac_tool_tests.py
  python3 -m unittest -v provision_tac_tool_tests
) 2>&1 | tee "$LOG"

echo "SCOPE=cli-d02-and-delivery-directory-preflight-unit-tests-only"
echo "PB-01..PB-49=NOT_RUN"
echo "DATABASE_PROVISIONING=NOT_IMPLEMENTED"
