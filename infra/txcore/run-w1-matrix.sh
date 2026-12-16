#!/usr/bin/env bash
# W-1 fail-closed validation driver: full W-1 gate on ONE pinned PostgreSQL
# version (16 or 17), for CI and local reproduction.
#
# Usage: run-w1-matrix.sh <16|17> [run-label] [outdir]
#
# What it does (every step fails the job on any deviation — no SKIP):
#   1) fetch the immutable v1.5.1 reference artifacts from the audit branch
#      and verify ALL SHA256 checksums;
#   2) migration-slice verification: TC-0102…TC-0107 are byte-identical
#      slices of txcore_schema.sql and TC-0108 is a byte-exact copy of
#      txcore_security.sql (verify_reference_slices.py);
#   3) the MANDATORY physical matrix: run_tests.py v1.5.1, TX_ONLY=<ver>
#      — requires 264 PASS / 0 FAIL of 264 (the original harness and the
#      reference SQL files, unchanged, SHA256-verified);
#   4) the W-1 suite (w1_suite.py): 38 checks — runner contract (journal,
#      checksums, atomicity, concurrency, interruption, fail-closed),
#      schema equivalence to the reference, security negatives, SPEC §3.3,
#      drift determinism/detection/remediation, rollback rehearsal.
#
# Cluster requirements (same as run-l1-matrix.sh): PostgreSQL <ver>, trust
# auth, superuser postgres, unix socket dir TX_W1_PGHOST (default
# /tmp/pgrun13), port TX_W1_PORT (default 54316/54317 by version), TCP
# 127.0.0.1. Dependencies: python3 + psycopg, pg_dump/psql of the same major.
set -euo pipefail
export PYTHONUTF8=1
export PYTHONIOENCODING=utf-8
HERE="$(cd "$(dirname "$0")" && pwd)"
VER="${1:-}"
RUN_LABEL="${2:-w1-$(date +%Y%m%d%H%M%S)}"
OUTDIR="${3:-w1-out}"

[[ "$VER" == "16" || "$VER" == "17" ]] || { echo "usage: $0 <16|17> [run-label] [outdir]" >&2; exit 2; }
command -v python3 >/dev/null || { echo "python3 not found" >&2; exit 2; }
python3 -c "import psycopg" 2>/dev/null || { echo "psycopg not installed: pip install psycopg" >&2; exit 2; }
command -v pg_dump >/dev/null || { echo "pg_dump not found" >&2; exit 2; }

export TX_W1_PGHOST="${TX_W1_PGHOST:-/tmp/pgrun13}"
export TX_W1_PORT="${TX_W1_PORT:-$((54300 + VER))}"
mkdir -p "$OUTDIR"

echo "== [1/4] v1.5.1 reference integrity + migration slice verification =="
python3 "$HERE/verify_reference_slices.py" | tee "$OUTDIR/slice-verify-$VER.txt"

echo "== [2/4] L1 physical matrix: 264 tests on PG$VER (TX_ONLY, original harness) =="
REF_BRANCH="${TX_REF_BRANCH:-audit/transactional-core-v1.5.1}"
REF_DIR="${TX_REF_DIR:-docs/audits/transactional-core-v1.5.1}"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/txcore-ref-w1.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT
git fetch --quiet origin "$REF_BRANCH"
git archive "origin/$REF_BRANCH" -- "$REF_DIR" | tar -x -C "$WORK"
( cd "$WORK/$REF_DIR" && sha256sum -c SHA256SUMS.txt ) | tee "$OUTDIR/ref-checksums-$VER.txt"

TX_ONLY="$VER" TX_RUN="$RUN_LABEL" TX_OUTDIR="$(cd "$OUTDIR" && pwd)" \
TX_PGHOST="$TX_W1_PGHOST" TX_P16="${TX_P16:-54316}" TX_P17="${TX_P17:-54317}" \
  python3 "$WORK/$REF_DIR/run_tests.py" | tee "$OUTDIR/l1-stdout-$VER-$RUN_LABEL.txt"

grep -E "PG$VER $RUN_LABEL: 264 PASS / 0 FAIL of 264" "$OUTDIR/l1-stdout-$VER-$RUN_LABEL.txt" \
  || { echo "FAIL: the v1.5.1 matrix is not 264/264 — see $OUTDIR" >&2; exit 1; }
echo "OK: 264/264 PASS on PostgreSQL $VER (reference artifacts)"

# the harness leaves its txtest DB (and the LR-17 probe DB) behind; drop them
# so the W-1 suite can prove the TC-0108 cluster footprint is reversible
python3 - "$TX_W1_PGHOST" "$TX_W1_PORT" <<'PYEOF'
import psycopg, sys
c = psycopg.connect("postgresql://postgres@/postgres?host=%s&port=%s"
                    % (sys.argv[1], sys.argv[2]), autocommit=True)
for db in ("txtest", "txrole"):
    c.execute("DROP DATABASE IF EXISTS %s WITH (FORCE)" % db)
c.close()
print("harness leftovers dropped")
PYEOF

echo "== [3/4] W-1 suite: migrations + runner + security + drift + rollback rehearsal =="
TX_W1_PGHOST="$TX_W1_PGHOST" TX_W1_PORT="$TX_W1_PORT" \
  python3 "$HERE/w1_suite.py" | tee "$OUTDIR/w1-suite-$VER-$RUN_LABEL.txt"
grep -q "^ALL W-1 TESTS PASSED" "$OUTDIR/w1-suite-$VER-$RUN_LABEL.txt" \
  || { echo "FAIL: the W-1 suite is not green — see $OUTDIR" >&2; exit 1; }
grep -E "^W-1 suite: [0-9]+ PASS / 0 FAIL" "$OUTDIR/w1-suite-$VER-$RUN_LABEL.txt"

echo "== [4/4] result =="
echo "W-1 matrix on PostgreSQL $VER: L1 264/264 + W-1 suite 38/38 — ALL GREEN"
echo "artifacts: $OUTDIR"
