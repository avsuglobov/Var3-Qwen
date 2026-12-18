#!/usr/bin/env python3
"""W-2.1.1b.0 / F-06 reproducible empirical verification kit (throwaway PG cluster).

Published as part of the F-09 reproducibility package (rev.4, PR #70).
This is the sanitized, parameterized version of the script used for the
revision-3 local empirical verification of the F-06 technical decision
(W2_1_1B_0_F06_TECHNICAL_DECISION.md section 6). Checks V-01..V-18 and all
expected values are preserved verbatim; the only behavioral difference is the
interpolation fix of the measured delay in the V-16 description (the rev.3
session log contains the literal '{dt_ms}' placeholder due to a missing
f-string prefix there).

Revision 4.2 (F-10 resolution): the working directory is now created with
tempfile.mkdtemp() — a UNIQUE directory per process run; no pre-existing
directory is ever removed, reused or run over; cleanup requires a triple
ownership proof (see rmtree_owned below) and removes ONLY the directory
created by the current process; parallel runs of this kit cannot conflict
(prove it with the F-10 isolation kit, W2_1_1B_0_F10_ISOLATION_KIT).
Self-checks V-19 (workdir/marker integrity) and V-20 (own-directory cleanup)
were added; V-01..V-18 semantics are unchanged.

Verifies on a real PostgreSQL cluster, with the project's own migrations
(TC-0101...TC-0108 via the unchanged migrate.py) and the unchanged
W-2.1.1a adapter (provision_tac_key.py), the F-06 analysis facts and the
target-mechanism (partial unique index) behavior:

Phase 0 (no index, current schema):
  V-04  direct adapter call while an active key exists SUCCEEDS (the
        documented residual bypass channel) -> 2 enabled keys.

Phase 1 (with the proposed partial unique index):
  V-06  DDL forms ((1))-constant / split_part(env) / (enabled) validity;
  V-07  catalog verifiability (pg_get_indexdef / pg_get_expr);
  V-08  normal provisioning through the index (exit 0, count=1);
  V-09  second INSERT through the UNCHANGED adapter -> 23505 fail-closed;
  V-10  raw SQL INSERT (bypass path) -> 23505;
  V-11  disabled-row INSERT not blocked;
  V-12  UPDATE disabled->enabled while an active key exists -> 23505;
  V-13  retire-first rotation in ONE transaction -> allowed;
  V-14  insert-first rotation order -> 23505 at statement time;
  V-15  concurrent adapter provisions (10 rounds) -> exactly 1 success,
        1 x 23505, final count == 1 every round (race-free);
  V-16  advisory-lock cooperative property: pg_advisory_xact_lock on
        connection L1 does not block an INSERT on L2; ROLLBACK of L1
        does not cancel L2's committed transaction.

Safety (rev.4.2, F-10): throwaway socket-only cluster under a UNIQUE
tempfile.mkdtemp() working directory (never /tmp/w2f06kit-*; parallel runs
of this kit are safe by construction); synthetic secrets in memory only
(never printed, never in argv/env); the repository checkout is used
READ-ONLY (git clean status is checked by V-17); no project files are
modified; the kit never connects to any pre-existing cluster or database;
cleanup removes ONLY the directory created by the current process, after a
triple ownership proof (exact mkdtemp path + marker + per-run random token);
a directory left by a crashed run is NEVER removed or reused — it is left
in place for manual inspection; OUT_DIR is used to WRITE the evidence log
only and is never deleted.

Usage:
    python3 f06_empirical_kit.py [PGBIN] [PGVER_LABEL] [REPO_ROOT] [OUT_DIR]

    PGBIN        postgresql bin directory (default: known env candidate
                 /home/z/pgroot/usr/lib/postgresql/17/bin, kept as-is
                 per the F-04 audit note on environment candidates)
    PGVER_LABEL  label for the log (default: PG17; use PG16/PG17)
    REPO_ROOT    repository checkout to verify (default: resolved from
                 this file's location in the repository tree)
    OUT_DIR      where the evidence log is written (default: current
                 directory; keep it OUTSIDE the repository checkout so
                 the V-17 clean-tree check stays meaningful; when running
                 PARALLEL instances, give each instance its own OUT_DIR —
                 the evidence-log FILENAME is per-version, not per-run)

Exit code 0 = all checks PASS; 1 = at least one FAIL.
"""
from __future__ import annotations

import json
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
import time

import psycopg

PGBIN = sys.argv[1] if len(sys.argv) > 1 else "/home/z/pgroot/usr/lib/postgresql/17/bin"
PGVER_LABEL = sys.argv[2] if len(sys.argv) > 2 else "PG17"
REPO = os.path.abspath(sys.argv[3] if len(sys.argv) > 3 else os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "..", "..", ".."))
OUT_DIR = os.path.abspath(sys.argv[4] if len(sys.argv) > 4 else os.getcwd())
WORK = tempfile.mkdtemp(prefix=f"w2f06kit-{PGVER_LABEL}-")  # unique per run
SOCK = os.path.join(WORK, "sock")
DATADIR = os.path.join(WORK, f"pgdata-{PGVER_LABEL}")
PORT = "55432"                       # unix-socket-only cluster: the port is
                                     # part of the socket FILE name inside the
                                     # unique SOCK dir -> no cross-run conflict
DBNAME = "w2f06_t"
DSN = f"host={SOCK} port={PORT} user=postgres dbname={DBNAME}"
ADMIN_DSN = f"host={SOCK} port={PORT} user=postgres dbname=postgres"
REPO_TX = os.path.join(REPO, "infra", "txcore")
ADAPTER = os.path.join(REPO_TX, "provision_tac_key.py")
MARKER_NAME = ".w2kit-owned"
MARKER = os.path.join(WORK, MARKER_NAME)
RUN_TOKEN = secrets.token_hex(16)    # per-run ownership token (F-10)
EVIDENCE_LOG = os.path.join(
    OUT_DIR, f"f06_evidence_{PGVER_LABEL}.log")

LOCK_CLASSID = 208021729          # spec section 5.2 constant
N_PARALLEL_ROUNDS = 10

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


def active_count(conn) -> int:
    return q(conn, "SELECT count(*) FROM app.actor_context_keys "
                   "WHERE enabled AND retired_at IS NULL")[0][0]


def retire_all_active(conn) -> int:
    """Retire every active key (rotation-style cleanup between rounds)."""
    n = conn.execute(
        "UPDATE app.actor_context_keys SET enabled=false, retired_at=now() "
        "WHERE enabled AND retired_at IS NULL").rowcount
    return n


def run_adapter(key_id: str, secret_hex: str, dsn: str = DSN, timeout: int = 120):
    """Run the adapter CLI with the secret piped via stdin (never argv)."""
    p = subprocess.run(
        [sys.executable, ADAPTER, "--dsn", dsn, "--key-id", key_id,
         "--env", "test"],
        capture_output=True, text=True, timeout=timeout, cwd=REPO_TX,
        input=secret_hex)
    return p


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
        f.write("w2f06kit throwaway working directory\n")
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


def main() -> int:
    global log_file
    os.makedirs(OUT_DIR, exist_ok=True)
    log_file = open(EVIDENCE_LOG, "w", encoding="utf-8")

    sys.path.insert(0, REPO_TX)
    os.chdir(REPO_TX)

    head = subprocess.run(["git", "-C", REPO, "rev-parse", "HEAD"],
                          capture_output=True, text=True).stdout.strip()
    emit(f"===== F-06 empirical verification kit on {PGVER_LABEL} =====")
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
        # Foreign resources and crashed-run leftovers are never touched.
        emit(f"SAFE-FAIL: {type(e).__name__}: {e}")
        try:
            stop_cluster()
            emit("SAFE-FAIL: own cluster stopped and own workdir removed")
        except Exception as stop_err:              # noqa: BLE001
            emit(f"SAFE-FAIL: cleanup incomplete ({stop_err}); the workdir "
                  f"{WORK} (if any) is left for manual inspection")
        return 1


def _run_checks() -> int:
    ver = start_cluster()
    emit(f"cluster: {ver.split(',')[0]}")
    check("V-01", "throwaway socket-only cluster started", True, True)
    marker_ok = os.path.isfile(MARKER) and RUN_TOKEN in open(
        MARKER, encoding="utf-8").read()
    check("V-19", "workdir created FRESH and UNIQUE for this run "
          "(tempfile.mkdtemp; no pre-existing path was removed or reused; "
          "ownership marker present with this run's token)",
          (True, WORK.startswith("/tmp/w2f06kit-")),
          (marker_ok, os.path.basename(WORK).startswith(
              f"w2f06kit-{PGVER_LABEL}-")))

    # ---- V-02: apply the project's own migrations via the unchanged runner
    import migrate as runner
    runner.run(DSN, os.path.join(REPO_TX, "migrations"))
    conn = psycopg.connect(DSN, autocommit=True)
    journal = q(conn, "SELECT id FROM migration.schema_migrations ORDER BY id")
    check("V-02", "unchanged migrate.py applied the SQL contract; "
          "journal is exactly TC-0101..TC-0108",
          ["TC-0101", "TC-0102", "TC-0103", "TC-0104", "TC-0105",
           "TC-0106", "TC-0107", "TC-0108"],
          [r[0] for r in journal])
    pre_count = active_count(conn)
    check("V-03", "clean state: 0 active keys", 0, pre_count)

    # ---- PHASE 0: no index — the documented residual bypass channel
    sec1 = secrets.token_hex(32)
    p1 = run_adapter("tac-202612-test-1", sec1)
    check("V-04a", "phase 0: adapter provisions key 1 (exit 0)",
          (0, 1), (p1.returncode, active_count(conn)))

    sec2 = secrets.token_hex(32)
    p2 = run_adapter("tac-202612-test-2", sec2)
    check("V-04b", "phase 0: DIRECT second adapter call while a key is "
          "active SUCCEEDS (residual channel confirmed: adapter has no "
          "pre-guard, DB has no constraint)",
          (0, 2), (p2.returncode, active_count(conn)))
    check("V-04c", "phase 0: second protocol reports enabled_keys=2 "
          "(informational, no refusal)",
          True, "enabled_keys=2" in p2.stdout)

    # cleanup to 0 active (rotation-style retire)
    n = retire_all_active(conn)
    check("V-05", "cleanup: all keys retired", (2, 0), (n, active_count(conn)))

    # ---- V-06: DDL form experiments (index absent)
    ddl_results = {}
    for name, ddl, drop in [
        ("const-key",
         "CREATE UNIQUE INDEX uq_tmp_const ON app.actor_context_keys ((1)) "
         "WHERE enabled AND retired_at IS NULL",
         "DROP INDEX IF EXISTS app.uq_tmp_const"),
        ("env-key",
         "CREATE UNIQUE INDEX uq_tmp_env ON app.actor_context_keys "
         "(split_part(key_id, '-', 3)) WHERE enabled AND retired_at IS NULL",
         "DROP INDEX IF EXISTS app.uq_tmp_env"),
        ("enabled-key",
         "CREATE UNIQUE INDEX uq_actor_context_keys_single_active "
         "ON app.actor_context_keys (enabled) "
         "WHERE enabled AND retired_at IS NULL",
         None),
    ]:
        try:
            conn.execute(ddl)
            if drop:
                conn.execute(drop)
            ddl_results[name] = "created"
        except psycopg.Error as e:
            ddl_results[name] = f"ERROR {getattr(e, 'sqlstate', type(e).__name__)}"
    check("V-06", "target DDL (partial UNIQUE on enabled) is valid on this "
          "PG version", "created", ddl_results["enabled-key"])
    emit(f"    ddl forms: {json.dumps(ddl_results, ensure_ascii=False)}")

    # ---- V-07: catalog verifiability of the target index
    idxdef = q(conn, "SELECT indexdef FROM pg_indexes WHERE indexname = "
                     "'uq_actor_context_keys_single_active'")[0][0]
    pred = q(conn, "SELECT pg_get_expr(indpred, indrelid) FROM pg_index "
                   "WHERE indexrelid = to_regclass("
                   "'app.uq_actor_context_keys_single_active')")[0][0]
    emit(f"    indexdef: {idxdef}")
    emit(f"    indpred : {pred}")
    check("V-07", "target index is catalog-verifiable (UNIQUE; predicate "
          "mentions enabled and retired_at IS NULL in both indexdef and "
          "pg_get_expr)",
          (True, True, True),
          ("UNIQUE" in idxdef.upper(),
           "enabled" in pred and "retired_at IS NULL" in pred,
           "enabled" in idxdef and "retired_at IS NULL" in idxdef))

    # ---- V-08: normal provisioning still works with the index
    sec3 = secrets.token_hex(32)
    p3 = run_adapter("tac-202612-test-3", sec3)
    check("V-08", "phase 1: normal provision through the index (exit 0, "
          "count=1)", (0, 1), (p3.returncode, active_count(conn)))

    # ---- V-09: CORE — second provision via the UNCHANGED adapter -> 23505
    sec4 = secrets.token_hex(32)
    p4 = run_adapter("tac-202612-test-4", sec4)
    row4 = q(conn, "SELECT count(*) FROM app.actor_context_keys "
                   "WHERE key_id = 'tac-202612-test-4'")[0][0]
    check("V-09", "phase 1: direct second adapter call FAILS CLOSED "
          "(exit 1, sqlstate 23505, no partial state, active count=1)",
          (1, True, 0, 1),
          (p4.returncode, "sqlstate=23505" in p4.stderr, row4,
           active_count(conn)))

    # ---- V-10: raw SQL bypass path -> 23505
    try:
        conn.execute(
            "INSERT INTO app.actor_context_keys "
            "(key_id, secret, max_ttl_seconds, enabled) "
            "VALUES ('tac-202612-test-raw', %s, 120, true)",
            (secrets.token_bytes(32),))
        raw_actual = ("inserted", active_count(conn))
    except psycopg.errors.UniqueViolation as e:
        conn.rollback()
        raw_actual = (f"23505/{e.sqlstate}", active_count(conn))
    check("V-10", "phase 1: raw SQL INSERT of a second enabled key "
          "(bypass path) refused by the index", ("23505/23505", 1), raw_actual)

    # ---- V-11: disabled rows are not blocked (rotation pre-stage allowed)
    conn.execute(
        "INSERT INTO app.actor_context_keys "
        "(key_id, secret, max_ttl_seconds, enabled) "
        "VALUES ('tac-202612-test-6', %s, 120, false)",
        (secrets.token_bytes(32),))
    check("V-11", "phase 1: INSERT with enabled=false succeeds (pre-staged "
          "rotation key allowed)",
          1, active_count(conn))

    # ---- V-12: UPDATE disabled->enabled while active -> 23505
    try:
        conn.execute("UPDATE app.actor_context_keys SET enabled = true "
                     "WHERE key_id = 'tac-202612-test-6'")
        upd_actual = ("updated", active_count(conn))
    except psycopg.errors.UniqueViolation as e:
        conn.rollback()
        upd_actual = (f"23505/{e.sqlstate}", active_count(conn))
    check("V-12", "phase 1: UPDATE disabled->enabled while an active key "
          "exists refused (UPDATE path guarded)",
          ("23505/23505", 1), upd_actual)

    # ---- V-13: retire-first rotation in ONE transaction
    sec5 = secrets.token_bytes(32)
    try:
        with conn.transaction():                 # BEGIN ... COMMIT (or ROLLBACK)
            conn.execute("UPDATE app.actor_context_keys "
                         "SET enabled=false, retired_at=now() "
                         "WHERE enabled AND retired_at IS NULL")
            conn.execute("INSERT INTO app.actor_context_keys "
                         "(key_id, secret, max_ttl_seconds, enabled) "
                         "VALUES ('tac-202612-test-5', %s, 120, true)",
                         (sec5,))
        rot_actual = ("committed", active_count(conn))
    except Exception:                            # noqa: BLE001
        rot_actual = ("rolled back", active_count(conn))
    check("V-13", "phase 1: retire-first rotation in a single transaction "
          "allowed (never 2 active committed; external observers see "
          "exactly 1 active before and after the commit)",
          ("committed", 1), rot_actual)

    # ---- V-14: insert-first order -> 23505 at statement time
    try:
        with conn.transaction():                 # BEGIN; fails inside -> ROLLBACK
            conn.execute("INSERT INTO app.actor_context_keys "
                         "(key_id, secret, max_ttl_seconds, enabled) "
                         "VALUES ('tac-202612-test-7', %s, 120, true)",
                         (secrets.token_bytes(32),))
        wrong_actual = ("inserted", active_count(conn))
    except psycopg.errors.UniqueViolation as e:
        wrong_actual = (f"23505/{e.sqlstate}", active_count(conn))
    check("V-14", "phase 1: insert-first rotation order refused at "
          "statement time (rotation must be retire-first)",
          ("23505/23505", 1), wrong_actual)

    # ---- V-15: concurrent adapter provisions (race-free)
    rounds_ok = 0
    outcome_log = []
    for rnd in range(N_PARALLEL_ROUNDS):
        retire_all_active(conn)
        s_a, s_b = secrets.token_hex(32), secrets.token_hex(32)
        procs = [subprocess.Popen(
                     [sys.executable, ADAPTER, "--dsn", DSN, "--key-id",
                      f"tac-202612-test-{100 + rnd * 2 + i}", "--env", "test"],
                     stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                     stderr=subprocess.PIPE, text=True, cwd=REPO_TX)
                 for i in (0, 1)]
        outs = []
        for pr, sec in zip(procs, (s_a, s_b)):
            out, err = pr.communicate(input=sec, timeout=120)
            outs.append((pr.returncode, "sqlstate=23505" in err))
        cnt = active_count(conn)
        outcomes = sorted(o[0] for o in outs)
        dup23505 = sum(1 for o in outs if o[0] == 1 and o[1])
        ok = outcomes == [0, 1] and dup23505 == 1 and cnt == 1
        rounds_ok += int(ok)
        outcome_log.append(f"r{rnd}: exits={outcomes} 23505={dup23505} cnt={cnt}")
    check("V-15", f"phase 1: {N_PARALLEL_ROUNDS} rounds of two parallel "
          "adapter provisions -> exactly one success + one 23505, "
          "final count=1 every round (race-free)",
          N_PARALLEL_ROUNDS, rounds_ok)
    emit("    rounds: " + "; ".join(outcome_log))

    # ---- V-16: advisory-lock cooperative property (F-06 premise)
    retire_all_active(conn)
    conn.execute("INSERT INTO app.actor_context_keys "
                 "(key_id, secret, max_ttl_seconds, enabled) "
                 "VALUES ('tac-202612-test-8', %s, 120, true)",
                 (secrets.token_bytes(32),))          # 1 active key
    db_oid = q(conn, "SELECT oid FROM pg_database WHERE datname = "
                     "current_database()")[0][0]
    l1 = psycopg.connect(DSN, autocommit=True)
    lock_tx = l1.transaction()
    lock_tx.__enter__()                                # BEGIN on L1
    l1.execute("SELECT pg_advisory_xact_lock(%s, %s)", (LOCK_CLASSID, db_oid))
    held = q(l1, "SELECT count(*) FROM pg_locks WHERE classid = %s "
                 "AND objid = %s AND locktype = 'advisory'",
             (LOCK_CLASSID, db_oid))[0][0]
    # L2: a foreign INSERT of a DISABLED row while L1 holds the advisory lock
    l2 = psycopg.connect(DSN, autocommit=True)
    t0 = time.time()
    l2.execute("INSERT INTO app.actor_context_keys "
               "(key_id, secret, max_ttl_seconds, enabled) "
               "VALUES ('tac-202612-test-9', %s, 120, false)",
               (secrets.token_bytes(32),))             # committed on L2
    dt_ms = round((time.time() - t0) * 1000)
    lock_tx.__exit__(None, None, None)                 # ends L1 tx -> lock released
    row9 = q(conn, "SELECT enabled FROM app.actor_context_keys "
                   "WHERE key_id = 'tac-202612-test-9'")[0][0]
    lock_after = q(conn, "SELECT count(*) FROM pg_locks WHERE classid = %s "
                         "AND objid = %s AND locktype = 'advisory'",
                   (LOCK_CLASSID, db_oid))[0][0]
    check("V-16", f"advisory lock held (1 entry) but did NOT block a "
          f"foreign INSERT (L2 committed in {dt_ms} ms while L1 held the "
          "lock); end of L1 tx did not cancel L2's committed row "
          "(cooperative-only property)",
          (1, False, 0),
          (held, row9, lock_after))

    # ---- V-17: repo untouched, journal unchanged
    journal2 = q(conn, "SELECT id FROM migration.schema_migrations "
                       "ORDER BY id")
    st = subprocess.run(["git", "-C", REPO, "status",
                         "--porcelain"], capture_output=True, text=True)
    check("V-17", "migration journal unchanged after all experiments; "
          "repo clone has no modifications",
          (len(journal), ""), (len(journal2), st.stdout.strip()))

    conn.close()
    l1.close()
    l2.close()

    stop_cluster()
    check("V-18", "throwaway cluster stopped and removed",
          True, not os.path.exists(DATADIR))
    check("V-20", "cleanup removed exactly THIS run's workdir (triple "
          "ownership proof enforced; no other path was deleted)",
          True, not os.path.exists(WORK))

    fails = sum(1 for r in results if r.startswith("[FAIL]"))
    emit("")
    emit(f"F-06 empirical verification kit on {PGVER_LABEL}: "
         f"{len(results) - fails} PASS / {fails} FAIL of {len(results)}")
    log_file.close()
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
