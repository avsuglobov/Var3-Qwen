#!/usr/bin/env bash
# W-2.1.1a TAC provisioning adapter — ephemeral PG16+PG17 test driver.
#
# Usage: bash run-provision-matrix.sh [outdir]
#
# Provisions TWO throwaway PostgreSQL clusters (16 and 17) with initdb
# (trust auth, superuser postgres, datadirs under TX_PROV_DATA_ROOT, default
# /tmp), runs provision_tac_key_tests.py against both, then destroys them.
# Nothing outside these throwaway clusters is touched; migration journaling
# stays inside the suite's own test database.
#
# Binaries: TX_PROV_PGBIN16 / TX_PROV_PGBIN17 (default candidates:
# /usr/lib/postgresql/<ver>/bin and /home/z/pgroot/usr/lib/postgresql/<ver>/bin).
# Ports: TX_PROV_P16 (default 54336) / TX_PROV_P17 (default 54337); socket
# dir TX_PROV_PGHOST (default /tmp/provrun).
#
# Reporting contract (per the W-2.1.1a assignment §6): if a PG version is
# unavailable (no binaries / cluster failed to start), its checks are NOT
# declared PASS — the suite marks them UNAVAILABLE and exits non-zero.
set -uo pipefail
export PYTHONUTF8=1
export PYTHONIOENCODING=utf-8
HERE="$(cd "$(dirname "$0")" && pwd)"
OUTDIR="${1:-provision-out}"
RUN_LABEL="${RUN_LABEL:-prov-$(date +%Y%m%d%H%M%S)}"
mkdir -p "$OUTDIR"

command -v python3 >/dev/null || { echo "python3 not found" >&2; exit 2; }
python3 -c "import psycopg" 2>/dev/null \
  || { echo "psycopg not installed: pip install psycopg" >&2; exit 2; }

DATA_ROOT="${TX_PROV_DATA_ROOT:-/tmp/w2prov-pgdata}"
PGHOST="${TX_PROV_PGHOST:-/tmp/provrun}"
P16="${TX_PROV_P16:-54336}"
P17="${TX_PROV_P17:-54337}"
mkdir -p "$PGHOST"

CLUSTER_DSN_ARGS=()

find_pgbin() {  # $1 = major version
  local ver="$1"
  local envvar="TX_PROV_PGBIN$ver"
  local cand="${!envvar:-}"
  local probe
  for probe in "$cand" \
              "/usr/lib/postgresql/$ver/bin" \
              "/home/z/pgroot/usr/lib/postgresql/$ver/bin" \
              "/home/z/my-project/pgbin/$ver/bin"; do
    [ -n "$probe" ] && [ -x "$probe/initdb" ] && { echo "$probe"; return 0; }
  done
  return 1
}

start_cluster() {  # $1 = major version, $2 = port
  local ver="$1" port="$2"
  local pgbin data
  if ! pgbin="$(find_pgbin "$ver")"; then
    echo "PG$ver: binaries not found (set TX_PROV_PGBIN$ver)" >&2
    return 1
  fi
  data="$DATA_ROOT-$ver"
  mkdir -p "$data" "$PGHOST"
  if [ ! -f "$data/PG_VERSION" ]; then
    "$pgbin/initdb" -D "$data" -U postgres --auth=trust --no-locale \
      --encoding=UTF8 --data-checksums >/dev/null
    cat >> "$data/postgresql.conf" <<CONF
listen_addresses = '127.0.0.1'
port = $port
unix_socket_directories = '$PGHOST'
max_prepared_transactions = 0
CONF
    cat > "$data/pg_hba.conf" <<HBA
local   all             all                                     trust
host    all             all             127.0.0.1/32            trust
host    all             all             ::1/128                 trust
HBA
  fi
  if ! "$pgbin/pg_ctl" -D "$data" status >/dev/null 2>&1; then
    "$pgbin/pg_ctl" -D "$data" -l "$data/postgres.log" -w start >/dev/null \
      || { echo "PG$ver: pg_ctl start failed" >&2; return 1; }
  fi
  # readiness probe via psycopg (throwaway server binaries may not ship
  # pg_isready/psql; psycopg is already a hard dependency of this driver)
  if ! python3 - "$PGHOST" "$port" <<'PROBE'
import sys
import psycopg
try:
    c = psycopg.connect("postgresql://postgres@/postgres?host=%s&port=%s"
                        % (sys.argv[1], sys.argv[2]), autocommit=True,
                        connect_timeout=10)
    c.close()
except Exception:
    sys.exit(1)
PROBE
  then
    echo "PG$ver: not ready" >&2
    return 1
  fi
  echo "PG$ver up: $pgbin (port $port, datadir $data)"
  return 0
}

stop_cluster() {  # $1 = major version
  local ver="$1"
  local pgbin data
  pgbin="$(find_pgbin "$ver")" || return 0
  data="$DATA_ROOT-$ver"
  "$pgbin/pg_ctl" -D "$data" stop -m fast >/dev/null 2>&1 || true
  rm -rf "$data"
  echo "PG$ver cluster destroyed (ephemeral)"
}

UP16=0
UP17=0
if start_cluster 16 "$P16"; then
  UP16=1
  CLUSTER_DSN_ARGS+=("--pg16-dsn"
    "postgresql://postgres@/postgres?host=$PGHOST&port=$P16&connect_timeout=10")
else
  echo "PG16 UNAVAILABLE — its checks will NOT be declared PASS" >&2
fi
if start_cluster 17 "$P17"; then
  UP17=1
  CLUSTER_DSN_ARGS+=("--pg17-dsn"
    "postgresql://postgres@/postgres?host=$PGHOST&port=$P17&connect_timeout=10")
else
  echo "PG17 UNAVAILABLE — its checks will NOT be declared PASS" >&2
fi

[ "$UP16" = 1 ] || [ "$UP17" = 1 ] \
  || { echo "FAIL: neither PG16 nor PG17 could be provisioned" >&2; exit 1; }

RC=0
python3 "$HERE/provision_tac_key_tests.py" "${CLUSTER_DSN_ARGS[@]}" \
  | tee "$OUTDIR/provision-suite-$RUN_LABEL.txt" \
  || RC=$?

if [ "$UP16" = 1 ]; then stop_cluster 16; fi
if [ "$UP17" = 1 ]; then stop_cluster 17; fi

grep -q "^ALL W-2.1.1a ADAPTER TESTS PASSED" \
  "$OUTDIR/provision-suite-$RUN_LABEL.txt" \
  || { echo "FAIL: the W-2.1.1a adapter suite is not green — see $OUTDIR" >&2;
       exit 1; }
grep -E "^W-2.1.1a adapter suite: [0-9]+ PASS / [0-9]+ FAIL" \
  "$OUTDIR/provision-suite-$RUN_LABEL.txt"
echo "W-2.1.1a adapter matrix ($RUN_LABEL): PG16=$UP16 PG17=$UP17 — ALL GREEN"
exit "$RC"
