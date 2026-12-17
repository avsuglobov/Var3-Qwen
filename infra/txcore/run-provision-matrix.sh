#!/usr/bin/env bash
# W-2.1.1a TAC provisioning adapter — ephemeral PG16+PG17 test driver (v2).
#
# Corrected per the W-2.1.1a corrective assignment §3 (R-01):
#   * EVERY run creates a UNIQUE root directory via `mktemp -d` (mode 0700,
#     default parent ${TX_PROV_WORKPARENT:-${TMPDIR:-/tmp}}); no predictable
#     paths are used anywhere;
#   * NO reuse of any pre-existing cluster: a datadir is created fresh by
#     THIS run; if the target path already exists the run REFUSES (an existing
#     PG_VERSION anywhere is never started, touched or deleted);
#   * a run manifest (run_id, pid, created, resource names) is written inside
#     the run root; every datadir also carries a per-datadir ownership marker;
#   * cleanup (trap on EXIT/INT/TERM) deletes ONLY resources recorded in this
#     run's manifest, only after re-verifying run-root ownership and the
#     per-datadir marker, and only for paths that resolve INSIDE the run root;
#     empty/relative/foreign/unrecorded/traversal paths are refused;
#   * `--selftest-guard` proves all refusal cases (no PG binaries needed);
#   * `--hold` keeps clusters alive and prints RUN_ID/RUN_ROOT/DSN lines so
#     provision_guard_tests.py can run its negative scenarios;
#   * `--only 16|17` runs the full flow for one version (the correction
#     assignment §6 wants separate full PG16 and PG17 runs).
#
# Reporting contract (per the W-2.1.1a assignment §6, unchanged): if a PG
# version is unavailable, its checks are NOT declared PASS — the suite marks
# them UNAVAILABLE and exits non-zero. No bypass modes exist.
#
# Binaries: TX_PROV_PGBIN16 / TX_PROV_PGBIN17 (default candidates:
# /usr/lib/postgresql/<ver>/bin, /home/z/pgroot/usr/lib/postgresql/<ver>/bin,
# /home/z/my-project/pgbin/<ver>/bin).
# Ports: TX_PROV_P16 / TX_PROV_P17 (default: OS-assigned ephemeral port each).
# The clusters listen on the run-local UNIX SOCKET ONLY (listen_addresses='',
# TCP disabled) inside the 0700 run root.
set -uo pipefail
umask 077
export PYTHONUTF8=1
export PYTHONIOENCODING=utf-8

HERE="$(cd "$(dirname "$0")" && pwd)"
ONLY=""
HOLD=0
SELFTEST_GUARD=0
OUTDIR="provision-out"

usage() {
  cat >&2 <<'USAGE'
usage: run-provision-matrix.sh [--only 16|17] [--hold] [--selftest-guard] [outdir]
  [outdir]            directory for the suite log (created if missing; NEVER
                      deleted by this script); default provision-out/
  --only 16|17        provision and test only this PG version
  --hold              start clusters, print RUN_ID/RUN_ROOT/DSNnn/READY,
                      wait for a "quit" line on stdin, then clean up
                      (used by provision_guard_tests.py)
  --selftest-guard    prove the cleanup guard refuses hostile targets
                      (empty/relative/outside/unrecorded/tampered/foreign);
                      no PG binaries needed
USAGE
}
while [ $# -gt 0 ]; do
  case "$1" in
    --only) ONLY="${2:-}"; shift 2 ;;
    --hold) HOLD=1; shift ;;
    --selftest-guard) SELFTEST_GUARD=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) OUTDIR="$1"; shift ;;
  esac
done

command -v python3 >/dev/null || { echo "python3 not found" >&2; exit 2; }
python3 -c "import psycopg" 2>/dev/null \
  || { echo "psycopg not installed: pip install psycopg" >&2; exit 2; }

case "$ONLY" in
  ""|16|17) ;;
  *) echo "--only must be 16 or 17" >&2; exit 2 ;;
esac
if [ "$HOLD" = 1 ] && [ "$SELFTEST_GUARD" = 1 ]; then
  echo "--hold and --selftest-guard are mutually exclusive" >&2; exit 2
fi

# ---------------------------------------------------------------- run identity
RUN_ID="$(cat /proc/sys/kernel/random/uuid 2>/dev/null \
  || python3 -c 'import uuid; print(uuid.uuid4())')"
WORKPARENT="${TX_PROV_WORKPARENT:-${TMPDIR:-/tmp}}"
mkdir -p "$WORKPARENT" || { echo "cannot create work parent '$WORKPARENT'" >&2; exit 2; }
RUN_LABEL="${RUN_LABEL:-prov-$(date +%Y%m%d%H%M%S)}"
RUN_ROOT="$(mktemp -d "$WORKPARENT/w2prov.XXXXXXXXXX")" \
  || { echo "mktemp failed under '$WORKPARENT'" >&2; exit 2; }
chmod 700 "$RUN_ROOT"
SOCK="$RUN_ROOT/sock"
OUT="$RUN_ROOT/out"
DATA16="$RUN_ROOT/pgdata-16"
DATA17="$RUN_ROOT/pgdata-17"
mkdir -p "$SOCK" "$OUT"   # datadirs are created ONLY by prepare_datadir,
                            # each with its per-datadir ownership marker
MANIFEST="$RUN_ROOT/w2prov-run.json"

# Run manifest: the authoritative record of what THIS run created. Cleanup
# consumes THIS record only; nothing outside RUN_ROOT is ever deleted.
RUN_ROOT_REAL="$(realpath -m -- "$RUN_ROOT")"
PID="$$"   # this driver process's PID, recorded in the run manifest
python3 - "$MANIFEST" "$RUN_ID" "$RUN_ROOT_REAL" "$RUN_LABEL" "$PID" <<'PY'
import json, sys, datetime
path, run_id, root, label, pid = sys.argv[1:6]
json.dump({
    "kind": "w2prov-test-run",
    "run_id": run_id,
    "run_label": label,
    "pid": int(pid),
    "created_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "run_root": root,
    "resources": ["sock", "out", "pgdata-16", "pgdata-17"],
}, open(path, "w"))
PY

manifest_field() {  # $1 = field
  python3 -c 'import json,sys
try: print(json.load(open(sys.argv[1])).get(sys.argv[2], ""))
except Exception: print("")' "$MANIFEST" "$1"
}

write_owned_marker() {  # $1 = resource name (e.g. pgdata-16)
  # Ownership markers live in $RUN_ROOT/owned/ — OUTSIDE the datadir, so the
  # datadir itself stays empty for initdb while the ownership proof persists.
  mkdir -p "$RUN_ROOT/owned"
  python3 - "$RUN_ROOT/owned/$1.json" "$RUN_ID" "$1" <<'PY'
import json, sys, datetime
path, run_id, res = sys.argv[1:4]
json.dump({"kind": "w2prov-owned-datadir", "run_id": run_id,
           "resource": res,
           "created_utc": datetime.datetime.now(datetime.timezone.utc).isoformat()},
          open(path, "w"))
PY
}

# ------------------------------------------------------- guarded destruction
# destroy_owned_path WHAT — WHAT is the literal string "RUN_ROOT" or a
# resource name recorded in THIS run's manifest. Every deletion passes this
# guard: it fails closed on empty/relative/outside/unrecorded/foreign targets.
destroy_owned_path() {
  local what="$1" target treal
  # (1) the run root itself must be provably ours, right now
  if [ -z "$RUN_ROOT" ] || [ ! -d "$RUN_ROOT" ] || [ ! -f "$MANIFEST" ] \
     || [ "$(manifest_field run_id)" != "$RUN_ID" ] \
     || [ "$(manifest_field run_root)" != "$RUN_ROOT_REAL" ]; then
    echo "GUARD: run-root ownership cannot be proven — refusing to delete anything" >&2
    return 1
  fi
  case "$what" in
    RUN_ROOT) target="$RUN_ROOT" ;;
    *"/*"|*\\*|"")
      echo "GUARD: '$what' is not a recorded resource name — refusing" >&2
      return 1 ;;
    *)
      if ! python3 -c 'import json,sys
sys.exit(0 if sys.argv[2] in json.load(open(sys.argv[1])).get("resources", []) else 1)' \
           "$MANIFEST" "$what"; then
        echo "GUARD: '$what' is not in the run manifest — refusing" >&2
        return 1
      fi
      target="$RUN_ROOT/$what" ;;
  esac
  # (2) only paths resolving strictly inside the (real) run root, never the
  # filesystem root, never a traversal escape
  treal="$(realpath -m -- "$target" 2>/dev/null)" || treal=""
  if [ -z "$treal" ] || [ "$treal" = "/" ] \
     || [ "${treal#"$RUN_ROOT_REAL"}" = "$treal" ] \
     || { [ "$target" != "$RUN_ROOT" ] && [ "$treal" = "$RUN_ROOT_REAL" ]; }; then
    echo "GUARD: '$target' does not resolve inside the run root — refusing" >&2
    return 1
  fi
  # (3) datadirs additionally require a per-datadir ownership marker of THIS
  # run, recorded in $RUN_ROOT/owned/<resource>.json
  case "$what" in
    pgdata-*)
      if [ ! -f "$RUN_ROOT/owned/$what.json" ] \
         || ! python3 -c 'import json,sys
d = json.load(open(sys.argv[1]))
sys.exit(0 if d.get("run_id") == sys.argv[2] and d.get("resource") == sys.argv[3] else 1)' \
              "$RUN_ROOT/owned/$what.json" "$RUN_ID" "$what"; then
        echo "GUARD: '$target' is not owned by this run (missing/foreign " \
             "ownership marker) — refusing to delete" >&2
        return 1
      fi ;;
  esac
  rm -rf -- "$target" || return 1
  echo "GUARD: removed owned resource $what ($target)" >&2
  return 0
}

# --------------------------------------------------------------- pg discovery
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

pick_free_port() {
  python3 - <<'PY'
import socket
s = socket.socket()
s.bind(("127.0.0.1", 0))
print(s.getsockname()[1])
s.close()
PY
}

# ---------------------------------------------------------------- selftest
selftest_guard() {
  local fails=0
  local decoy_out="$WORKPARENT/w2prov-selftest-decoy-outside-$$"
  mkdir -p "$decoy_out/sub" && echo "sentinel" > "$decoy_out/sub/keepme"

  assert_refused() {  # $1=case description, $2..= destroy_owned_path args
    local desc="$1"; shift
    if destroy_owned_path "$@" 2>/dev/null; then
      echo "SELFTEST-GUARD FAIL [$desc]: deletion was NOT refused" >&2
      fails=$((fails + 1))
    else
      echo "SELFTEST-GUARD PASS [$desc]: deletion refused, nothing deleted"
    fi
  }

  # baseline sanity: the guard works only above a verified run root
  assert_refused "hostile: empty path" ""
  assert_refused "hostile: relative name not in manifest" "random-name"
  assert_refused "hostile: absolute path outside run root" "$decoy_out"
  assert_refused "hostile: traversal escape" "pgdata-16/../../../../../../tmp"
  [ -f "$decoy_out/sub/keepme" ] && [ "$(cat "$decoy_out/sub/keepme")" = "sentinel" ] \
    && echo "SELFTEST-GUARD PASS [decoy outside run root untouched]" \
    || { echo "SELFTEST-GUARD FAIL [decoy outside run root was modified]" >&2; fails=$((fails+1)); }

  # tampered manifest: run_id altered -> refuse
  cp "$MANIFEST" "$MANIFEST.selftest-bak"
  python3 - "$MANIFEST" <<'PY'
import json, sys
p = sys.argv[1]
d = json.load(open(p)); d["run_id"] = "00000000-0000-0000-0000-000000000000"
json.dump(d, open(p, "w"))
PY
  assert_refused "hostile: tampered manifest run_id" "out"
  cp "$MANIFEST.selftest-bak" "$MANIFEST" && rm -f "$MANIFEST.selftest-bak"

  # missing manifest -> refuse
  mv "$MANIFEST" "$MANIFEST.selftest-away"
  assert_refused "hostile: manifest missing" "out"
  mv "$MANIFEST.selftest-away" "$MANIFEST"

  # missing run root -> refuse
  mv "$RUN_ROOT" "$RUN_ROOT.selftest-away"
  assert_refused "hostile: run root absent" "RUN_ROOT"
  mv "$RUN_ROOT.selftest-away" "$RUN_ROOT"

  # foreign datadir planted inside the run root: exists, carries a FOREIGN
  # ownership record in owned/ -> must be neither started nor deleted
  mkdir -p "$RUN_ROOT/owned"
  mkdir -p "$DATA16"
  printf '16\n' > "$DATA16/PG_VERSION"
  echo "sentinel-cluster" > "$DATA16/foreign-sentinel"
  python3 - "$RUN_ROOT/owned/pgdata-16.json" <<'PY'
import json, sys
json.dump({"kind": "w2prov-owned-datadir",
           "run_id": "00000000-0000-0000-0000-000000000000",
           "resource": "pgdata-16"}, open(sys.argv[1], "w"))
PY
  assert_refused "hostile: existing datadir owned by ANOTHER run" "pgdata-16"
  [ -f "$DATA16/PG_VERSION" ] && [ "$(cat "$DATA16/foreign-sentinel")" = "sentinel-cluster" ] \
    && echo "SELFTEST-GUARD PASS [foreign datadir left intact]" \
    || { echo "SELFTEST-GUARD FAIL [foreign datadir was modified]" >&2; fails=$((fails+1)); }

  # datadir without any ownership record -> refuse
  rm -f "$RUN_ROOT/owned/pgdata-16.json"
  assert_refused "hostile: datadir without ownership record" "pgdata-16"
  [ -f "$DATA16/PG_VERSION" ] \
    || { echo "SELFTEST-GUARD FAIL [unmarked datadir was deleted]" >&2; fails=$((fails+1)); }

  # positive control: a recorded resource owned by THIS run is removable
  echo "owned-by-selftest" > "$OUT/owned.txt"
  mkdir -p "$DATA17"
  write_owned_marker "pgdata-17"
  if destroy_owned_path "pgdata-17" 2>/dev/null && [ ! -e "$DATA17" ]; then
    echo "SELFTEST-GUARD PASS [owned datadir deleted with proof]"
  else
    echo "SELFTEST-GUARD FAIL [owned datadir was not deleted]" >&2
    fails=$((fails + 1))
  fi

  # final cleanup of the selftest's own run root (guarded)
  rm -rf -- "$DATA16"   # remove the foreign plant so root-level delete is clean
  destroy_owned_path "RUN_ROOT" >/dev/null 2>&1 || fails=$((fails + 1))
  [ ! -e "$RUN_ROOT" ] \
    && echo "SELFTEST-GUARD PASS [own run root destroyed via guard]" \
    || { echo "SELFTEST-GUARD FAIL [own run root still present]" >&2; fails=$((fails+1)); }
  rm -rf -- "$decoy_out"

  if [ "$fails" = 0 ]; then
    echo "SELFTEST-GUARD: ALL CASES REFUSED/PROVEN CORRECTLY"
    return 0
  fi
  echo "SELFTEST-GUARD: $fails case(s) FAILED" >&2
  return 1
}

if [ "$SELFTEST_GUARD" = 1 ]; then
  selftest_guard
  exit $?
fi

# ------------------------------------------------------------- cluster setup
STARTED=""
UP16=0
UP17=0
P16="${TX_PROV_P16:-}"
P17="${TX_PROV_P17:-}"
[ -n "$P16" ] || P16="$(pick_free_port)"
[ -n "$P17" ] || P17="$(pick_free_port)"

stop_cluster() {  # $1 = major version — guarded; only THIS run's datadir
  local ver="$1"
  local pgbin data marker
  pgbin="$(find_pgbin "$ver")" || pgbin=""
  data="$RUN_ROOT/pgdata-$ver"
  marker="$RUN_ROOT/owned/pgdata-$ver.json"
  if [ -n "$pgbin" ] && [ -f "$marker" ]; then
    "$pgbin/pg_ctl" -D "$data" stop -m fast >/dev/null 2>&1 || true
  fi
  if destroy_owned_path "pgdata-$ver"; then
    echo "PG$ver cluster destroyed (ephemeral, ownership proven)"
  else
    echo "PG$ver: owned-datadir deletion refused by guard — left in place " \
         "for manual review ($data)" >&2
    return 1
  fi
}

cleanup() {
  local rc=$?
  trap - EXIT INT TERM
  local v
  for v in $STARTED; do stop_cluster "$v" || true; done
  # the run root itself: recorded, verified, 0700, created by mktemp THIS run
  if destroy_owned_path "RUN_ROOT" 2>/dev/null; then
    echo "run root removed: $RUN_ROOT"
  else
    echo "WARNING: run root NOT removed (guard refusal) — $RUN_ROOT" >&2
  fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

prepare_datadir() {  # $1 = datadir path, $2 = major version — fresh only
  local data="$1" ver="$2"
  if [ -e "$data" ]; then
    echo "PG$ver: REFUSED — datadir target $data already exists and was not created by this run (no cluster reuse, R-01)" >&2
    return 1
  fi
  mkdir "$data" || return 1
  write_owned_marker "pgdata-$ver"
  return 0
}

start_cluster() {  # $1 = major version, $2 = port
  local ver="$1" port="$2"
  local pgbin data
  if ! pgbin="$(find_pgbin "$ver")"; then
    echo "PG$ver: binaries not found (set TX_PROV_PGBIN$ver)" >&2
    return 1
  fi
  data="$RUN_ROOT/pgdata-$ver"
  prepare_datadir "$data" "$ver" || return 1
  # fresh datadir created by THIS run → always initdb; no PG_VERSION reuse
  if ! "$pgbin/initdb" -D "$data" -U postgres --auth=trust --no-locale \
        --encoding=UTF8 --data-checksums >/dev/null; then
    echo "PG$ver: initdb failed" >&2
    return 1
  fi
  cat >> "$data/postgresql.conf" <<CONF
listen_addresses = ''
port = $port
unix_socket_directories = '$SOCK'
max_prepared_transactions = 0
CONF
  cat > "$data/pg_hba.conf" <<HBA
local   all             all                                     trust
HBA
  if ! "$pgbin/pg_ctl" -D "$data" -l "$OUT/postgres-$ver.log" -w start >/dev/null; then
    echo "PG$ver: pg_ctl start failed" >&2
    return 1
  fi
  # readiness probe via psycopg (throwaway server binaries may not ship
  # pg_isready/psql; psycopg is already a hard dependency of this driver)
  if ! python3 - "$SOCK" "$port" <<'PROBE'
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
  echo "PG$ver up: $pgbin (socket $SOCK, port $port, datadir $data)"
  return 0
}

mkdir -p "$OUTDIR" 2>/dev/null || true   # log target; NEVER deleted by us

start_one() {  # $1 = ver
  local ver="$1" port_var port
  if [ "$ver" = 16 ]; then port="$P16"; else port="$P17"; fi
  if start_cluster "$ver" "$port"; then
    if [ "$ver" = 16 ]; then UP16=1; else UP17=1; fi
    STARTED="$STARTED $ver"
    return 0
  fi
  echo "PG$ver UNAVAILABLE — its checks will NOT be declared PASS" >&2
  return 1
}

REQ="16,17"
DSN_ARGS=()
DSN16=""
DSN17=""
if [ -z "$ONLY" ] || [ "$ONLY" = 16 ]; then
  if start_one 16; then
    DSN16="postgresql://postgres@/postgres?host=$SOCK&port=$P16&connect_timeout=10"
    DSN_ARGS+=(--pg16-dsn "$DSN16")
  fi
fi
if [ -z "$ONLY" ] || [ "$ONLY" = 17 ]; then
  if start_one 17; then
    DSN17="postgresql://postgres@/postgres?host=$SOCK&port=$P17&connect_timeout=10"
    DSN_ARGS+=(--pg17-dsn "$DSN17")
  fi
fi
REQ="$(python3 -c '
import sys
only = sys.argv[1]
req = [v for v in ("16", "17") if not only or only == v]
print(",".join(req))' "$ONLY")"

echo "RUN_LABEL=$RUN_LABEL"
echo "RUN_ID=$RUN_ID"
echo "RUN_ROOT=$RUN_ROOT"
echo "REQ=$REQ"

if [ "$HOLD" = 1 ]; then
  echo "DSN16=$DSN16"
  echo "DSN17=$DSN17"
  echo "READY"
  while IFS= read -r line; do
    [ "$line" = "quit" ] && break
  done
  echo "HOLD-RELEASED"
  exit 0    # EXIT trap performs the guarded cleanup
fi

if [ "$UP16" != 1 ] && [ "$UP17" != 1 ]; then
  echo "FAIL: neither PG16 nor PG17 could be provisioned" >&2
  exit 1
fi

RC=0
python3 "$HERE/provision_tac_key_tests.py" "${DSN_ARGS[@]}" \
  --run-id "$RUN_ID" --expected-data-root "$RUN_ROOT" --required "$REQ" \
  | tee "$OUTDIR/provision-suite-$RUN_LABEL.txt" \
  || RC=$?

grep -q "^ALL W-2.1.1a ADAPTER TESTS PASSED" \
  "$OUTDIR/provision-suite-$RUN_LABEL.txt" \
  || { echo "FAIL: the W-2.1.1a adapter suite is not green — see $OUTDIR" >&2;
       exit 1; }
grep -E "^W-2.1.1a adapter suite: [0-9]+ PASS / [0-9]+ FAIL" \
  "$OUTDIR/provision-suite-$RUN_LABEL.txt"
echo "W-2.1.1a adapter matrix ($RUN_LABEL): PG16=$UP16 PG17=$UP17 — ALL GREEN"
exit "$RC"
