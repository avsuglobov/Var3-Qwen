#!/usr/bin/env bash
# W-2.1.1b driver. Reuses the reviewed W-2.1.1a ephemeral-cluster creator;
# this wrapper never starts, reuses, or deletes a PostgreSQL datadir itself.
set -euo pipefail
umask 077
export PYTHONUTF8=1 PYTHONIOENCODING=utf-8
HERE="$(cd "$(dirname "$0")" && pwd)"
BASE="$HERE/run-provision-matrix.sh"
OUTDIR="provision-tool-out"
ONLY=""
SELFTEST=0
usage() { echo "usage: run-provision-tool-matrix.sh [--only 16|17] [--selftest-guard] [outdir]"; }
while [ "$#" -gt 0 ]; do
  case "$1" in
    --only) ONLY="${2:-}"; shift 2 ;;
    --selftest-guard) SELFTEST=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) OUTDIR="$1"; shift ;;
  esac
done
case "$ONLY" in ""|16|17) ;; *) echo "--only must be 16 or 17" >&2; exit 2 ;; esac
command -v python3 >/dev/null || { echo "python3 not found" >&2; exit 2; }
python3 -c "import psycopg" 2>/dev/null || { echo "psycopg not installed: pip install 'psycopg[binary]'" >&2; exit 2; }
mkdir -p "$OUTDIR"
if [ "$SELFTEST" = 1 ]; then
  bash "$BASE" --selftest-guard "$OUTDIR/base-guard-out"
  python3 -B -c 'from pathlib import Path; root=Path("'"$HERE"'"); [compile((root/name).read_text(encoding="utf-8"), str(root/name), "exec") for name in ("provision_tac_tool.py", "provision_tac_tool_tests.py", "tac09_artifact_audit.py", "tac09_artifact_audit_tests.py", "tac_rotation.py", "tac_rotation_tests.py", "ofq1_corrective_wave.py", "ofq1_bootstrap_tests.py")]'
  python3 -B "$HERE/provision_tac_tool_tests.py" --selftest-guard
  python3 -B "$HERE/ofq1_bootstrap_tests.py" --selftest-guard
  python3 -B "$HERE/tac09_artifact_audit.py" --selftest
  python3 -B "$HERE/tac09_artifact_audit_tests.py"
  exit $?
fi
ARGS=(--hold)
[ -n "$ONLY" ] && ARGS+=(--only "$ONLY")
coproc HOLDPROC { bash "$BASE" "${ARGS[@]}"; }
HOLD_IN="${HOLDPROC[1]}"
HOLD_OUT="${HOLDPROC[0]}"
HOLD_PID="$HOLDPROC_PID"
RUN_ID="" RUN_ROOT="" REQ="" DSN16="" DSN17=""
READY=0
cleanup_hold() {
  if [ -n "${HOLD_IN:-}" ] && kill -0 "$HOLD_PID" 2>/dev/null; then
    printf 'quit\n' >&"$HOLD_IN" 2>/dev/null || true
    wait "$HOLD_PID" 2>/dev/null || true
  fi
}
trap cleanup_hold EXIT INT TERM
while IFS= read -r line <&"$HOLD_OUT"; do
  # Migration runner emits SHA-256 file checksums; redact 64-hex values in
  # retained logs so the artifact scanner can reserve that pattern for secrets.
  printf '%s\n' "$line" | sed -E 's/\b[0-9a-fA-F]{64}\b/[sha256-redacted]/g' | tee -a "$OUTDIR/driver.log"
  case "$line" in
    RUN_ID=*) RUN_ID="${line#RUN_ID=}" ;;
    RUN_ROOT=*) RUN_ROOT="${line#RUN_ROOT=}" ;;
    REQ=*) REQ="${line#REQ=}" ;;
    DSN16=*) DSN16="${line#DSN16=}" ;;
    DSN17=*) DSN17="${line#DSN17=}" ;;
    READY) READY=1; break ;;
  esac
done
if [ "$READY" != 1 ] || [ -z "$RUN_ID" ] || [ -z "$RUN_ROOT" ] || [ -z "$REQ" ]; then
  echo "FAIL: reviewed ephemeral-cluster driver did not reach READY" >&2
  exit 1
fi
CMD=(python3 -B "$HERE/provision_tac_tool_tests.py" --run-id "$RUN_ID" --expected-data-root "$RUN_ROOT" --evidence-dir "$OUTDIR" --required "$REQ")
[ -n "$DSN16" ] && CMD+=(--pg16-dsn "$DSN16")
[ -n "$DSN17" ] && CMD+=(--pg17-dsn "$DSN17")
RC=0
"${CMD[@]}" 2>&1 | tee "$OUTDIR/provision-tool-suite-$RUN_ID.log" || RC=$?
if [ -n "$DSN16" ]; then
  OFQ1_TEST_ALLOW_RESET=1 python3 "$HERE/tac_rotation_tests.py" --dsn "$DSN16" --label PG16 --run-id "$RUN_ID" --expected-data-root "$RUN_ROOT" --evidence-dir "$OUTDIR" 2>&1 | tee "$OUTDIR/rotation-pg16-$RUN_ID.log" || RC=1
  python3 "$HERE/ofq1_bootstrap_tests.py" --dsn "$DSN16" --label PG16 --run-id "$RUN_ID" --expected-data-root "$RUN_ROOT" 2>&1 | tee "$OUTDIR/ofq1-bootstrap-pg16-$RUN_ID.log" || RC=1
fi
if [ -n "$DSN17" ]; then
  python3 "$HERE/tac_rotation_tests.py" --dsn "$DSN17" --label PG17 --run-id "$RUN_ID" --expected-data-root "$RUN_ROOT" --evidence-dir "$OUTDIR" 2>&1 | tee "$OUTDIR/rotation-pg17-$RUN_ID.log" || RC=1
  python3 "$HERE/ofq1_bootstrap_tests.py" --dsn "$DSN17" --label PG17 --run-id "$RUN_ID" --expected-data-root "$RUN_ROOT" 2>&1 | tee "$OUTDIR/ofq1-bootstrap-pg17-$RUN_ID.log" || RC=1
fi
if grep -R -Eiq '(^|[^0-9a-fA-F])[0-9a-fA-F]{64}([^0-9a-fA-F]|$)' "$OUTDIR"; then
  echo "FAIL: HYG scan found a 64-hex token in test artifacts" >&2
  RC=1
fi
printf 'quit\n' >&"$HOLD_IN"
wait "$HOLD_PID" || RC=1
HOLD_IN=""
if [ "$RC" = 0 ]; then
  echo "ALL W-2.1.1b PROVISIONING TOOL MATRIX TESTS PASSED"
else
  echo "W-2.1.1b PROVISIONING TOOL MATRIX FAILED (exit=$RC)" >&2
fi
exit "$RC"
