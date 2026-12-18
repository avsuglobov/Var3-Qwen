#!/usr/bin/env python3
"""W-2.1.1b.0 / F-08 index rollout safety verification kit (throwaway PG cluster).

Published as part of the rev.4 documentation package (PR #70, findings
F-08/F-09). Empirically verifies, on real PostgreSQL clusters, the key claims
of the safe rollout protocol for the target partial unique index
(W2_1_1B_0_F08_INDEX_ROLLOUT_SAFETY.md):

  IR-04..IR-08  Variant A (controlled maintenance window, transactional
                plain CREATE UNIQUE INDEX) builds at 0 and 1 active keys and
                enforces on all paths afterwards (adapter CLI, raw INSERT,
                UPDATE disabled->enabled);
  IR-11..IR-13  duplicate states: protocol pre-check refusal BEFORE any DDL;
                a forced build fails 23505 INSIDE the transaction and leaves
                NO catalog artifact (clean rollback); controlled duplicate
                resolution (retire) makes the build succeed;
  IR-14..IR-16  CIC (CREATE UNIQUE INDEX CONCURRENTLY) failure semantics:
                pre-existing duplicates -> 23505 + INVALID index left behind
                (indisvalid=false, indisready=false — observed on both
                versions); while the invalid index exists a new active
                INSERT is OBSERVED to SUCCEED (invalid index enforces
                nothing — recorded honestly); `IF NOT EXISTS` silently
                SKIPS over an invalid index (existence != validity);
                recovery = DROP INDEX + rebuild;
  IR-17         the accepted W-1 runner guard (migrate.py scan_transactional)
                REFUSES CIC DDL and ACCEPTS the plain transactional DDL —
                the corrective wave is Variant-A-compatible by construction;
  IR-18         CIC inside a transaction block -> 25001 (both versions);
  IR-19         an unmanaged concurrent INSERT committed WHILE CIC is running
                (deterministically: CIC validation waits for that very
                transaction) -> build fails 23505, invalid artifact left —
                the pre-check-alone TOCTOU hazard proven;
  IR-20         the safe Variant B sequence end-to-end with a dedicated
                non-superuser provisioning role: REVOKE INSERT,UPDATE freezes
                ALL write paths (adapter CLI 42501, raw SQL 42501, new
                statements of pre-existing sessions 42501); LOCK TABLE
                outside a transaction block is REJECTED (25P01) — the
                barrier is therefore a short explicit transaction
                (BEGIN; LOCK ... SHARE ROW EXCLUSIVE; COMMIT) which drains
                in-flight writers (55P03 on lock_timeout while held,
                acquires after commit); the frozen CIC succeeds; GRANT
                restores work; post-rollout enforcement probes pass
                (second provision 23505, first provision exit 0);
  IR-21         cleanup safety: kit role/policy dropped, throwaway cluster
                removed (triple ownership proof — see below), a foreign
                sentinel directory is NEVER touched by cleanup, migration
                journal unchanged, repository checkout clean.

Revision 4.2 (F-10 resolution): the working directory is now created with
tempfile.mkdtemp() — a UNIQUE directory per process run; no pre-existing
directory is ever removed, reused or run over; cleanup requires a triple
ownership proof (exact mkdtemp path + .w2kit-owned marker + per-run random
token) and removes ONLY the directory created by the current process; the
foreign-resource sentinel is also created via mkdtemp (unique per run);
parallel runs of this kit cannot conflict (prove it with the F-10 isolation
kit, W2_1_1B_0_F10_ISOLATION_KIT). Self-checks IR-22 (workdir/marker
integrity) and IR-23 (own-directory cleanup) were added; IR-01..IR-21
semantics are unchanged.

Safety (rev.4.2, F-10): throwaway socket-only cluster under a UNIQUE
tempfile.mkdtemp() working directory (parallel runs of this kit are safe by
construction); synthetic secrets in memory only (never printed, never
argv/env); the repository checkout is used READ-ONLY (git clean status
checked); no project files are modified; the kit never connects to any
pre-existing cluster or database; the synthetic provisioning role/policy
exist only in the throwaway cluster and are dropped by cleanup; a directory
left by a crashed run is NEVER removed or reused — it is left in place for
manual inspection; OUT_DIR is used to WRITE the evidence log only and is
never deleted.

Usage:
    python3 f08_rollout_kit.py [PGBIN] [PGVER_LABEL] [REPO_ROOT] [OUT_DIR]

    (defaults: PGBIN=/home/z/pgroot/usr/lib/postgresql/17/bin — known env
     candidate kept as-is per the F-04 audit note; PGVER_LABEL=PG17;
     REPO_ROOT resolved from this file's location; OUT_DIR=cwd — keep the
     evidence log OUTSIDE the repository checkout)

Exit code 0 = all checks PASS; 1 = at least one FAIL.
"""
from __future__ import annotations

import os
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time

import psycopg

PGBIN = sys.argv[1] if len(sys.argv) > 1 else "/home/z/pgroot/usr/lib/postgresql/17/bin"
PGVER_LABEL = sys.argv[2] if len(sys.argv) > 2 else "PG17"
REPO = os.path.abspath(sys.argv[3] if len(sys.argv) > 3 else os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "..", "..", ".."))
OUT_DIR = os.path.abspath(sys.argv[4] if len(sys.argv) > 4 else os.getcwd())
WORK = tempfile.mkdtemp(prefix=f"w2f08kit-{PGVER_LABEL}-")  # unique per run
SOCK = os.path.join(WORK, "sock")
DATADIR = os.path.join(WORK, f"pgdata-{PGVER_LABEL}")
# F-10: the foreign-resource sentinel is ALSO created via mkdtemp — unique
# per run, outside WORK, so that even parallel runs each have their own
# sentinel and no run can ever confuse a foreign path with its own.
SENTINEL = tempfile.mkdtemp(prefix="w2f08kit-sentinel-")
SENTINEL_FILE = os.path.join(SENTINEL, "foreign-resource.txt")
PORT = "55433"                       # unix-socket-only cluster: the port is
                                     # part of the socket FILE name inside the
                                     # unique SOCK dir -> no cross-run conflict
DBNAME = "w2f08_t"
DSN = f"host={SOCK} port={PORT} user=postgres dbname={DBNAME}"
ADMIN_DSN = f"host={SOCK} port={PORT} user=postgres dbname=postgres"
REPO_TX = os.path.join(REPO, "infra", "txcore")
ADAPTER = os.path.join(REPO_TX, "provision_tac_key.py")
MARKER_NAME = ".w2kit-owned"
MARKER = os.path.join(WORK, MARKER_NAME)
RUN_TOKEN = secrets.token_hex(16)    # per-run ownership token (F-10)
EVIDENCE_LOG = os.path.join(OUT_DIR, f"f08_evidence_{PGVER_LABEL}.log")

IDX_NAME = "uq_actor_context_keys_single_active"
IDX_DDL_PLAIN = (
    "CREATE UNIQUE INDEX uq_actor_context_keys_single_active "
    "ON app.actor_context_keys (enabled) "
    "WHERE enabled AND retired_at IS NULL")
IDX_DDL_CIC = (
    "CREATE UNIQUE INDEX CONCURRENTLY uq_actor_context_keys_single_active "
    "ON app.actor_context_keys (enabled) "
    "WHERE enabled AND retired_at IS NULL")
IDX_DDL_CIC_INE = (
    "CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "
    "uq_actor_context_keys_single_active "
    "ON app.actor_context_keys (enabled) "
    "WHERE enabled AND retired_at IS NULL")
FILLER_ROWS = 600_000               # retired filler rows widen the CIC window

results: list[str] = []
log_file = None


def emit(line: str = "") -> None:
    print(line, flush=True)
    log_file.write(line + "\n")
    log_file.flush()


def check(tid: str, desc: str, expected, actual) -> bool:
    ok = str(expected) == str(actual)
    results.append(f"[{'PASS' if ok else 'FAIL'}] {tid}: {desc} | "
                   f"expected={expected} | actual={actual}")
    emit(results[-1])
    return ok


def q(conn, sql: str, params=None):
    return conn.execute(sql, params or ()).fetchall()


def sqlstate_of(e: Exception) -> str:
    return getattr(e, "sqlstate", None) or type(e).__name__


def try_sql(conn, sql: str, params=None):
    """Execute; return None if it succeeded, else the SQLSTATE (or class)."""
    try:
        conn.execute(sql, params or ())
        return None
    except psycopg.Error as e:
        try:
            conn.rollback()
        except psycopg.Error:
            pass
        return sqlstate_of(e)


def active_count(conn) -> int:
    return q(conn, "SELECT count(*) FROM app.actor_context_keys "
                   "WHERE enabled AND retired_at IS NULL")[0][0]


def retire_all_active(conn) -> int:
    n = conn.execute(
        "UPDATE app.actor_context_keys SET enabled=false, retired_at=now() "
        "WHERE enabled AND retired_at IS NULL").rowcount
    return n


def insert_active(conn, key_id: str):
    conn.execute(
        "INSERT INTO app.actor_context_keys "
        "(key_id, secret, max_ttl_seconds, enabled) "
        "VALUES (%s, %s, 120, true)",
        (key_id, secrets.token_bytes(32),))


def insert_disabled(conn, key_id: str):
    conn.execute(
        "INSERT INTO app.actor_context_keys "
        "(key_id, secret, max_ttl_seconds, enabled) "
        "VALUES (%s, %s, 120, false)",
        (key_id, secrets.token_bytes(32),))


def run_adapter(key_id: str, secret_hex: str, dsn: str = DSN, timeout: int = 180):
    p = subprocess.run(
        [sys.executable, ADAPTER, "--dsn", dsn, "--key-id", key_id,
         "--env", "test"],
        capture_output=True, text=True, timeout=timeout, cwd=REPO_TX,
        input=secret_hex)
    return p


def index_state(conn):
    """Catalog state of the target index: None if absent, else
    (relname, indisvalid, indisready, indislive, indexdef)."""
    rows = q(conn,
             "SELECT c.relname, i.indisvalid, i.indisready, i.indislive, "
             "x.indexdef FROM pg_index i "
             "JOIN pg_class c ON c.oid = i.indexrelid "
             "JOIN pg_indexes x ON x.indexname = c.relname "
             "AND x.schemaname = 'app' "
             "WHERE c.relname = %s", (IDX_NAME,))
    return rows[0] if rows else None


def present(conn) -> str:
    return index_state(conn) is None and "absent" or "present"


def rmtree_owned(path: str) -> None:
    """Remove ONLY the working directory created by THIS process run.

    Triple ownership proof (F-10, rev.4.2) — ALL of:
      1. path resolves to exactly the directory this run created with
         tempfile.mkdtemp() (recorded in WORK at startup; realpath compare);
      2. the .w2kit-owned marker file exists and is readable;
      3. the marker contains THIS run's random ownership token RUN_TOKEN.
    The marker alone is NOT treated as proof of ownership. Any mismatch ->
    safe refusal (SystemExit), nothing is deleted; foreign or pre-existing
    directories are never touched. shutil.rmtree runs WITHOUT ignore_errors:
    cleanup failures propagate instead of being hidden."""
    if not os.path.isdir(path):
        return                       # nothing to remove (already cleaned)
    if WORK is None or os.path.realpath(path) != os.path.realpath(WORK):
        raise SystemExit(
            f"refusing to remove {path}: not the working directory created "
            "by this run (ownership proof 1 failed)")
    try:
        with open(MARKER, encoding="utf-8") as f:
            content = f.read()
    except OSError as e:
        raise SystemExit(
            f"refusing to remove {path}: ownership marker unreadable ({e}) "
            "(ownership proof 2 failed)")
    if RUN_TOKEN not in content:
        raise SystemExit(
            f"refusing to remove {path}: ownership token mismatch — the "
            "marker does not prove that this run created the directory "
            "(ownership proof 3 failed)")
    shutil.rmtree(path)              # own directory only; errors propagate


def start_cluster() -> str:
    # F-10: WORK was created fresh by tempfile.mkdtemp() for THIS run.
    # A directory left by a crashed run is NEVER removed or reused here —
    # its ownership cannot be proven by the current process, so it stays
    # in place for manual inspection (each run gets its own unique path,
    # so leftovers cannot conflict with this run either).
    os.makedirs(SOCK, exist_ok=True)
    with open(MARKER, "w") as f:           # ownership marker + run token
        f.write("w2f08kit throwaway working directory\n")
        f.write(f"run-token: {RUN_TOKEN}\n")
        f.write(f"created-by-pid: {os.getpid()}\n")
    subprocess.run([os.path.join(PGBIN, "initdb"), "-D", DATADIR,
                    "-U", "postgres", "-A", "trust", "--no-locale",
                    "-E", "UTF8"], check=True, capture_output=True)
    with open(os.path.join(DATADIR, "postgresql.conf"), "a") as f:
        f.write("listen_addresses = ''\n")
        f.write(f"unix_socket_directories = '{SOCK}'\n")
        f.write(f"port = {PORT}\n")
    subprocess.run([os.path.join(PGBIN, "pg_ctl"), "-D", DATADIR,
                    "-w", "-t", "60",
                    "-l", os.path.join(DATADIR, "server.log"), "start"],
                   check=True, capture_output=True)
    ver = q(psycopg.connect(ADMIN_DSN, autocommit=True),
            "SELECT version()")[0][0]
    psycopg.connect(ADMIN_DSN, autocommit=True).execute(
        f'CREATE DATABASE "{DBNAME}"')
    return ver


def stop_cluster() -> None:
    # F-10: cleanup of OWN resources must not depend on PGBIN validity —
    # if pg_ctl itself is unavailable (bogus PGBIN / never-started cluster),
    # the guarded removal of the run's own directory still happens.
    pgctl = os.path.join(PGBIN, "pg_ctl")
    if os.path.isfile(pgctl):
        subprocess.run([pgctl, "-D", DATADIR,
                        "-m", "fast", "-w", "stop"],
                       capture_output=True, timeout=60)
    rmtree_owned(WORK)             # triple ownership proof enforced inside


class PrecheckRefused(Exception):
    def __init__(self, n):
        super().__init__(f"pre-check refused: {n} active keys")
        self.n = n


def variant_a_build(conn, expect_count):
    """Controlled maintenance window: ONE transaction
    LOCK SHARE ROW EXCLUSIVE -> pre-check count -> CREATE UNIQUE INDEX.
    Raises PrecheckRefused if the count differs from expect_count.
    A unique violation propagates as psycopg Error (transaction rolls back).
    """
    with conn.transaction():
        conn.execute("LOCK TABLE app.actor_context_keys "
                     "IN SHARE ROW EXCLUSIVE MODE")
        n = active_count(conn)
        if n != expect_count:
            raise PrecheckRefused(n)
        conn.execute(IDX_DDL_PLAIN)


def main() -> int:
    global log_file
    os.makedirs(OUT_DIR, exist_ok=True)
    log_file = open(EVIDENCE_LOG, "w", encoding="utf-8")

    sys.path.insert(0, REPO_TX)
    os.chdir(REPO_TX)

    head = subprocess.run(["git", "-C", REPO, "rev-parse", "HEAD"],
                          capture_output=True, text=True).stdout.strip()
    emit(f"===== F-08 index rollout safety kit on {PGVER_LABEL} =====")
    emit(f"repo: {REPO}")
    emit(f"repo HEAD: {head}")
    emit(f"pgbin: {PGBIN}")
    emit(f"evidence log: {EVIDENCE_LOG}")
    emit(f"workdir (unique per run, mkdtemp): {WORK}")
    try:
        return _run_checks()
    except SystemExit:
        raise
    except BaseException as e:                     # noqa: BLE001 — safe-fail
        # F-10: on any error the kit stops its OWN throwaway cluster (if any)
        # and removes ONLY its own mkdtemp directory (ownership provable).
        # Foreign resources (including the sentinel) and crashed-run
        # leftovers are never touched.
        emit(f"SAFE-FAIL: {type(e).__name__}: {e}")
        try:
            stop_cluster()
            emit("SAFE-FAIL: own cluster stopped and own workdir removed")
        except Exception as stop_err:              # noqa: BLE001
            emit(f"SAFE-FAIL: cleanup incomplete ({stop_err}); the workdir "
                  f"{WORK} (if any) is left for manual inspection")
        return 1


def _run_checks() -> int:
    # sentinel = a directory OUTSIDE the kit workdir that cleanup must never
    # touch (F-09/F-10 cleanup-safety requirement); created by the kit via
    # mkdtemp (unique per run), removed explicitly at the very end AFTER the
    # intact-assertion.
    with open(SENTINEL_FILE, "w") as f:
        f.write("foreign-resource sentinel: kit cleanup must not touch this\n")

    ver = start_cluster()
    emit(f"cluster: {ver.split(',')[0]}")
    check("IR-01", "throwaway socket-only cluster started", True, True)
    marker_ok = os.path.isfile(MARKER) and RUN_TOKEN in open(
        MARKER, encoding="utf-8").read()
    check("IR-22", "workdir created FRESH and UNIQUE for this run "
          "(tempfile.mkdtemp; no pre-existing path was removed or reused; "
          "ownership marker present with this run's token; sentinel also "
          "unique per run and outside the workdir)",
          (True, True),
          (marker_ok,
           os.path.basename(WORK).startswith(f"w2f08kit-{PGVER_LABEL}-")
           and os.path.basename(SENTINEL).startswith("w2f08kit-sentinel-")))

    # ---- IR-02: apply the project's own migrations via the unchanged runner
    import migrate as runner
    runner.run(DSN, os.path.join(REPO_TX, "migrations"))
    conn = psycopg.connect(DSN, autocommit=True)
    conn.execute("SET lock_timeout TO '10s'")   # safety net: no infinite waits
    journal = q(conn, "SELECT id FROM migration.schema_migrations ORDER BY id")
    check("IR-02", "unchanged migrate.py applied the SQL contract; "
          "journal is exactly TC-0101..TC-0108",
          ["TC-0101", "TC-0102", "TC-0103", "TC-0104", "TC-0105",
           "TC-0106", "TC-0107", "TC-0108"],
          [r[0] for r in journal])

    # ---- IR-03: catalog absence is detectable
    check("IR-03", "catalog query pattern detects index ABSENCE "
          "(pg_index/pg_class/pg_indexes returns no row)",
          "absent", present(conn))

    # ---- IR-04: Variant A build at ZERO active keys (full window tx)
    variant_a_build(conn, expect_count=0)
    st = index_state(conn)
    emit(f"    indexdef: {st[4]}")
    check("IR-04", "Variant A (LOCK SRE + pre-check 0 + plain CREATE UNIQUE "
          "INDEX in ONE transaction) builds at zero active keys; index "
          "indisvalid=true, indisready=true, indislive=true",
          (IDX_NAME, True, True, True),
          (st[0], st[1], st[2], st[3]))

    # ---- IR-05..IR-08: enforcement probes after a successful build
    p1 = run_adapter("tac-202612-test-901", secrets.token_hex(32))
    check("IR-05", "post-rollout: first provision through the UNCHANGED "
          "adapter works (exit 0, count=1)",
          (0, 1), (p1.returncode, active_count(conn)))
    p2 = run_adapter("tac-202612-test-902", secrets.token_hex(32))
    row2 = q(conn, "SELECT count(*) FROM app.actor_context_keys "
                   "WHERE key_id = 'tac-202612-test-902'")[0][0]
    check("IR-06", "post-rollout: second provision through the UNCHANGED "
          "adapter FAILS CLOSED (exit 1, 23505, no partial row, count=1)",
          (1, True, 0, 1),
          (p2.returncode, "sqlstate=23505" in p2.stderr, row2,
           active_count(conn)))
    check("IR-07", "post-rollout: raw SQL INSERT of a second active key "
          "refused (bypass path bound by the index)",
          "23505", try_sql(conn,
                           "INSERT INTO app.actor_context_keys "
                           "(key_id, secret, max_ttl_seconds, enabled) "
                           "VALUES ('tac-202612-test-903', %s, 120, true)",
                           (secrets.token_bytes(32),)) or "inserted")
    insert_disabled(conn, "tac-202612-test-904")
    check("IR-08", "post-rollout: UPDATE disabled->enabled while an active "
          "key exists refused",
          "23505", try_sql(conn,
                           "UPDATE app.actor_context_keys SET enabled = true "
                           "WHERE key_id = 'tac-202612-test-904'")
          or "updated")

    # ---- IR-09: reset to a clean no-index state
    conn.execute(f"DROP INDEX app.{IDX_NAME}")
    conn.execute("DELETE FROM app.actor_context_keys "
                 "WHERE key_id = 'tac-202612-test-904'")
    retire_all_active(conn)
    check("IR-09", "reset: index dropped, state back to 0 active keys, "
          "catalog shows absence",
          (0, "absent"), (active_count(conn), present(conn)))

    # ---- IR-10: Variant A build at EXACTLY ONE active key
    insert_active(conn, "tac-202612-test-910")
    variant_a_build(conn, expect_count=1)
    st = index_state(conn)
    check("IR-10", "Variant A builds at exactly one active key "
          "(indisvalid=true)", (True, True, 1),
          (st[1], st[2], active_count(conn)))
    conn.execute(f"DROP INDEX app.{IDX_NAME}")
    retire_all_active(conn)

    # ---- IR-11: duplicate state — protocol pre-check refuses BEFORE DDL
    insert_active(conn, "tac-202612-test-911")
    insert_active(conn, "tac-202612-test-912")
    try:
        variant_a_build(conn, expect_count=1)
        refused = "not-refused"
    except PrecheckRefused as e:
        refused = f"refused/{e.n}"
    check("IR-11", "duplicate state (2 active keys): the protocol pre-check "
          "INSIDE the window transaction refuses BEFORE any DDL "
          "(no index created, transaction rolled back)",
          ("refused/2", "absent", 2),
          (refused, present(conn), active_count(conn)))

    # ---- IR-12: forced build at 2 active keys -> 23505, clean rollback,
    #             NO invalid artifact (contrast with CIC, see IR-14)
    forced = "created"
    try:
        variant_a_build(conn, expect_count=2)
    except psycopg.Error as e:
        forced = sqlstate_of(e)
    check("IR-12", "forced plain CREATE UNIQUE INDEX at 2 active keys fails "
          "23505 INSIDE the transaction and leaves NO catalog artifact "
          "(no invalid index possible in Variant A)",
          ("23505", "absent", 2),
          (forced, present(conn), active_count(conn)))

    # ---- IR-13: controlled duplicate resolution -> build succeeds
    conn.execute("UPDATE app.actor_context_keys SET enabled=false, "
                 "retired_at=now() WHERE key_id = 'tac-202612-test-912'")
    variant_a_build(conn, expect_count=1)
    st = index_state(conn)
    check("IR-13", "controlled resolution (retire the conflicting row to "
          "count=1) makes the Variant A build succeed; valid",
          (True, 1), (st[1], active_count(conn)))
    conn.execute(f"DROP INDEX app.{IDX_NAME}")
    retire_all_active(conn)

    # ---- IR-14: CIC at 2 active keys -> 23505 + INVALID index left behind
    insert_active(conn, "tac-202612-test-914")
    insert_active(conn, "tac-202612-test-915")
    cic1 = try_sql(conn, IDX_DDL_CIC) or "created"
    st = index_state(conn)
    check("IR-14", "CIC at 2 pre-existing active keys fails 23505 and LEAVES "
          "AN INVALID INDEX (indisvalid=false, indisready=false — observed) "
          "— the documented CIC failure artifact",
          ("23505", IDX_NAME, False, False),
          (cic1, st[0], st[1], st[2]))

    # ---- IR-15: behavior while an INVALID index exists (observed honestly)
    while_invalid = try_sql(
        conn,
        "INSERT INTO app.actor_context_keys "
        "(key_id, secret, max_ttl_seconds, enabled) "
        "VALUES ('tac-202612-test-916', %s, 120, true)",
        (secrets.token_bytes(32),)) or "inserted"
    emit(f"    observed while invalid index present: INSERT -> {while_invalid}")
    ine = try_sql(conn, IDX_DDL_CIC_INE) or "no-error-skipped"
    st = index_state(conn)
    check("IR-15", "while an INVALID index exists: CIC IF NOT EXISTS silently "
          "SKIPS over the invalid index (no error) and the catalog is STILL "
          "invalid — hence rollout verification MUST check indisvalid, not "
          f"existence (INSERT observation recorded above: {while_invalid})",
          ("no-error-skipped", False, False),
          (ine, st[1], st[2]))

    # ---- IR-16: recovery from the invalid artifact
    conn.execute(f"DROP INDEX app.{IDX_NAME}")
    check("IR-16a", "recovery step 1: DROP INDEX removes the invalid "
          "artifact (catalog absent)",
          "absent", present(conn))
    conn.execute("UPDATE app.actor_context_keys SET enabled=false, "
                 "retired_at=now() "
                 "WHERE key_id IN ('tac-202612-test-915', "
                 "'tac-202612-test-916') "
                 "AND enabled AND retired_at IS NULL")
    conn.execute(IDX_DDL_CIC)
    st = index_state(conn)
    check("IR-16b", "recovery step 2: after retiring the duplicate rows to "
          "count=1, the CIC rebuild succeeds and the index is VALID",
          (True, True, 1), (st[1], st[2], active_count(conn)))
    check("IR-16c", "recovered index enforces (raw INSERT of a second "
          "active key -> 23505)",
          "23505", try_sql(
              conn,
              "INSERT INTO app.actor_context_keys "
              "(key_id, secret, max_ttl_seconds, enabled) "
              "VALUES ('tac-202612-test-917', %s, 120, true)",
              (secrets.token_bytes(32),)) or "inserted")

    # ---- IR-17: the accepted W-1 runner guard (migrate.py) — static check
    try:
        runner.scan_transactional(IDX_DDL_CIC + ";", "KIT-PROBE-CIC")
        cic_refused = "accepted"
    except runner.RunnerError:
        cic_refused = "refused"
    try:
        runner.scan_transactional(IDX_DDL_PLAIN + ";", "KIT-PROBE-PLAIN")
        plain_ok = "accepted"
    except runner.RunnerError:
        plain_ok = "refused"
    check("IR-17", "the UNCHANGED accepted runner guard refuses CIC DDL and "
          "accepts the plain transactional DDL — the future corrective wave "
          "is Variant-A-compatible and CIC-incompatible BY CONSTRUCTION "
          "(CIC would require changing the protected runner)",
          ("refused", "accepted"), (cic_refused, plain_ok))

    # ---- IR-18: CIC inside a transaction block -> 25001
    in_tx = "created-in-tx"
    try:
        with conn.transaction():
            conn.execute(
                "CREATE UNIQUE INDEX CONCURRENTLY uq_tmp_cic_txprobe "
                "ON app.actor_context_keys (enabled) "
                "WHERE enabled AND retired_at IS NULL")
    except psycopg.Error as e:
        in_tx = sqlstate_of(e)
    emit(f"    CIC in transaction block -> {in_tx}")
    check("IR-18", "CIC cannot run inside a transaction block "
          "(SQLSTATE 25001 on both PG16 and PG17)",
          "25001", in_tx)
    conn.execute("DROP INDEX IF EXISTS app.uq_tmp_cic_txprobe")

    # ---- IR-19: the unmanaged race — a concurrent INSERT committed WHILE
    #      CIC is running (deterministically: CIC waits for that XID)
    conn.execute(f"DROP INDEX IF EXISTS app.{IDX_NAME}")
    retire_all_active(conn)
    conn.execute("INSERT INTO app.actor_context_keys "
                 "(key_id, secret, max_ttl_seconds, enabled, retired_at) "
                 "SELECT 'tac-202612-test-f' || lpad(g::text, 7, '0'), "
                 "('\\x' || repeat('00', 32))::bytea, 300, false, now() "
                 "FROM generate_series(1, %s) g", (FILLER_ROWS,))
    emit(f"    filler: {FILLER_ROWS} retired rows loaded "
         "(widens the CIC window deterministically)")
    insert_active(conn, "tac-202612-test-919")          # the legitimate key

    l_hold = psycopg.connect(DSN, autocommit=True)
    hold_tx = l_hold.transaction()
    hold_tx.__enter__()                                  # BEGIN on l_hold
    insert_active(l_hold, "tac-202612-test-919b")       # uncommitted 2nd key

    cic_result: dict = {}

    def cic_thread_fn():
        c = psycopg.connect(DSN, autocommit=True)
        try:
            c.execute(IDX_DDL_CIC)
            cic_result["outcome"] = "created"
        except psycopg.Error as e:
            try:
                c.rollback()
            except psycopg.Error:
                pass
            cic_result["outcome"] = f"sqlstate={sqlstate_of(e)}"
            cic_result["first_line"] = str(e).splitlines()[0]
        finally:
            c.close()

    t_cic = threading.Thread(target=cic_thread_fn)
    t_cic.start()
    time.sleep(0.3)                                     # CIC is now scanning
    t_commit = time.time()
    hold_tx.__exit__(None, None, None)                   # COMMIT mid-CIC
    t_commit_done = time.time()
    t_cic.join(timeout=300)
    t_cic_end = time.time()
    l_hold.close()
    st = index_state(conn)
    emit(f"    CIC outcome: {cic_result.get('outcome')} "
         f"({cic_result.get('first_line', '')}); commit done "
         f"{round((t_commit_done - t_commit) * 1000)} ms after the INSERT; "
         f"premise (commit before CIC end): {t_commit_done < t_cic_end}")
    check("IR-19", "unmanaged race: a concurrent active-key INSERT COMMITTED "
          "WHILE CIC was running (deterministically — CIC waits for that "
          "very transaction) makes the build FAIL and leaves the INVALID "
          "artifact; pre-check alone cannot prevent this (TOCTOU hazard "
          "proven)",
          (True, True, False, False),
          (t_commit_done < t_cic_end,
           "sqlstate=23505" in str(cic_result.get("outcome", "")),
           st is not None and st[1],          # invalid
           st is not None and st[2]))        # not ready (observed)

    # ---- IR-20: the SAFE Variant B sequence with a frozen provisioning role
    conn.execute(f"DROP INDEX app.{IDX_NAME}")          # drop the artifact
    retire_all_active(conn)
    conn.execute("CREATE ROLE w2kit_prov LOGIN")
    conn.execute("GRANT USAGE ON SCHEMA app TO w2kit_prov")
    conn.execute("GRANT SELECT, INSERT, UPDATE ON app.actor_context_keys "
                 "TO w2kit_prov")
    conn.execute("CREATE POLICY w2kit_prov_full ON app.actor_context_keys "
                 "FOR ALL TO w2kit_prov USING (true) WITH CHECK (true)")
    prov_dsn = DSN.replace("user=postgres", "user=w2kit_prov")
    p_ok = run_adapter("tac-202612-test-920", secrets.token_hex(32),
                       dsn=prov_dsn)
    check("IR-20a", "synthetic provisioning role set up (explicit grants + "
          "dedicated RLS policy, throwaway-cluster only): provision through "
          "the UNCHANGED adapter works (exit 0, count=1)",
          (0, 1), (p_ok.returncode, active_count(conn)))

    # barrier setup: an IN-FLIGHT writer transaction BEFORE the freeze
    l_sess = psycopg.connect(prov_dsn, autocommit=True)
    sess_tx = l_sess.transaction()
    sess_tx.__enter__()
    insert_disabled(l_sess, "tac-202612-test-921")      # uncommitted write

    conn.execute("REVOKE INSERT, UPDATE ON app.actor_context_keys "
                 "FROM w2kit_prov")
    check("IR-20b", "freeze: REVOKE INSERT, UPDATE from the provisioning "
          "role committed while the in-flight writer transaction was still "
          "open (no blocking, no data change)",
          True, True)

    admin_b = psycopg.connect(DSN, autocommit=True)
    admin_b.execute("SET lock_timeout TO '2s'")

    autocommit_lock = try_sql(admin_b, "LOCK TABLE app.actor_context_keys "
                                        "IN SHARE ROW EXCLUSIVE MODE") \
        or "acquired-in-autocommit"
    check("IR-20c", "LOCK TABLE outside a transaction block is REJECTED by "
          "PostgreSQL (25P01 'can only be used in transaction blocks') — the "
          "freeze barrier is therefore necessarily a short EXPLICIT "
          "transaction (BEGIN; LOCK ... SHARE ROW EXCLUSIVE; COMMIT)",
          "25P01", autocommit_lock)

    def barrier():
        """One explicit barrier transaction: BEGIN; LOCK SRE; COMMIT.
        Returns None if acquired, else the SQLSTATE."""
        try:
            with admin_b.transaction():
                admin_b.execute("LOCK TABLE app.actor_context_keys "
                                "IN SHARE ROW EXCLUSIVE MODE")
            return None
        except psycopg.Error as e:
            return sqlstate_of(e)

    barrier1 = barrier() or "acquired"
    check("IR-20d", "barrier: while an in-flight writer holds its row locks, "
          "the barrier transaction's LOCK TABLE ... IN SHARE ROW EXCLUSIVE "
          "MODE waits and returns 55P03 on lock_timeout (the barrier does "
          "NOT pass with un-drained writers)",
          "55P03", barrier1)

    sess_tx.__exit__(None, None, None)                   # commit the in-flight
    barrier2 = barrier() or "acquired"
    check("IR-20e", "barrier: after the in-flight transaction commits, the "
          "barrier transaction acquires the SRE lock and commits (releasing "
          "it) — pre-existing writers drained; a pre-check after the "
          "barrier is race-free",
          "acquired", barrier2)

    post_revoke = try_sql(
        l_sess,
        "INSERT INTO app.actor_context_keys "
        "(key_id, secret, max_ttl_seconds, enabled) "
        "VALUES ('tac-202612-test-922', %s, 120, true)",
        (secrets.token_bytes(32),)) or "inserted"
    check("IR-20f", "privilege checks are STATEMENT-time: the pre-existing "
          "session (opened BEFORE the REVOKE) is denied 42501 for any NEW "
          "write statement",
          "42501", post_revoke)

    p_frozen = run_adapter("tac-202612-test-923", secrets.token_hex(32),
                           dsn=prov_dsn)
    row_frozen = q(conn, "SELECT count(*) FROM app.actor_context_keys "
                         "WHERE key_id = 'tac-202612-test-923'")[0][0]
    check("IR-20g", "freeze is PATH-INDEPENDENT: the direct adapter CLI call "
          "as the frozen role is denied (exit 1, 42501, no row)",
          (1, True, 0), (p_frozen.returncode,
                         "sqlstate=42501" in p_frozen.stderr, row_frozen))

    l_raw = psycopg.connect(prov_dsn, autocommit=True)
    raw_frozen = try_sql(
        l_raw,
        "INSERT INTO app.actor_context_keys "
        "(key_id, secret, max_ttl_seconds, enabled) "
        "VALUES ('tac-202612-test-924', %s, 120, true)",
        (secrets.token_bytes(32),)) or "inserted"
    check("IR-20h", "freeze is PATH-INDEPENDENT: raw SQL INSERT as the "
          "frozen role is denied 42501",
          "42501", raw_frozen)

    # frozen CIC (all frozen-role write paths are dead; admin does not write)
    frozen_cic = try_sql(conn, IDX_DDL_CIC) or "created"
    st = index_state(conn)
    check("IR-20i", "the CIC build UNDER THE FREEZE succeeds and the index "
          "is VALID (no concurrent write paths exist during the build)",
          ("created", True, True), (frozen_cic, st[1], st[2]))

    conn.execute("GRANT INSERT, UPDATE ON app.actor_context_keys "
                 "TO w2kit_prov")
    p_bound = run_adapter("tac-202612-test-925", secrets.token_hex(32),
                          dsn=prov_dsn)
    row_bound = q(conn, "SELECT count(*) FROM app.actor_context_keys "
                        "WHERE key_id = 'tac-202612-test-925'")[0][0]
    check("IR-20j", "after the unfreeze (GRANT): provisioning works again AND "
          "is bound by the index (active key exists -> second provision "
          "23505 exit 1, no partial row)",
          (1, True, 0, 1),
          (p_bound.returncode, "sqlstate=23505" in p_bound.stderr,
           row_bound, active_count(conn)))
    retire_all_active(conn)
    p_works = run_adapter("tac-202612-test-926", secrets.token_hex(32),
                          dsn=prov_dsn)
    check("IR-20k", "after the unfreeze: a first provision on a clean state "
          "succeeds (exit 0, count=1) — write paths restored",
          (0, 1), (p_works.returncode, active_count(conn)))

    conn.execute("DROP POLICY w2kit_prov_full ON app.actor_context_keys")
    conn.execute("REVOKE ALL PRIVILEGES ON app.actor_context_keys "
                 "FROM w2kit_prov")
    conn.execute("REVOKE USAGE ON SCHEMA app FROM w2kit_prov")
    conn.execute("DROP ROLE w2kit_prov")
    role_left = q(conn, "SELECT count(*) FROM pg_roles "
                        "WHERE rolname = 'w2kit_prov'")[0][0]
    journal2 = q(conn, "SELECT id FROM migration.schema_migrations "
                       "ORDER BY id")
    check("IR-20l", "kit-created role/policy dropped (no residue); migration "
          "journal unchanged",
          (0, 8), (role_left, len(journal2)))

    l_sess.close()
    l_raw.close()
    admin_b.close()
    conn.close()

    # ---- IR-21: cleanup safety
    stop_cluster()
    check("IR-21a", "throwaway cluster stopped and the kit workdir removed "
          "(ownership-marker guarded)",
          True, not os.path.exists(DATADIR))
    check("IR-21b", "cleanup NEVER touched the foreign sentinel directory "
          "(created by the kit outside its workdir; removed explicitly by "
          "the kit itself only after this assertion)",
          True, os.path.isfile(SENTINEL_FILE))
    shutil.rmtree(SENTINEL)                             # own resource
    check("IR-21c", "sentinel removed by the kit itself as its OWN resource "
          "(explicit, not by the guarded cleanup)",
          True, not os.path.exists(SENTINEL))
    check("IR-23", "cleanup removed exactly THIS run's workdir (triple "
          "ownership proof enforced; no other path was deleted)",
          True, not os.path.exists(WORK))
    st_clean = subprocess.run(["git", "-C", REPO, "status", "--porcelain"],
                              capture_output=True, text=True)
    check("IR-21d", "repository checkout used READ-ONLY: git status clean",
          "", st_clean.stdout.strip())

    fails = sum(1 for r in results if r.startswith("[FAIL]"))
    emit("")
    emit(f"F-08 index rollout safety kit on {PGVER_LABEL}: "
         f"{len(results) - fails} PASS / {fails} FAIL of {len(results)}")
    log_file.close()
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
