#!/usr/bin/env python3
"""Var3-Qwen Transactional Core — W-2.1.1a TAC provisioning adapter test suite.

Corrected per the W-2.1.1a corrective assignment §3 (R-02): the suite no
longer trusts its caller. It runs ONLY on an ephemeral cluster that it can
PROVE was provisioned for THIS run, and it drops ONLY the objects it can
PROVE it created itself.

Ownership model (fail-closed, verified BEFORE any destructive operation):
  * --run-id          REQUIRED unique marker of the test run (uuid issued by
                      run-provision-matrix.sh for this exact invocation);
  * --expected-data-root REQUIRED path of the driver's mktemp run root;
                      the suite verifies the run manifest
                      `<root>/w2prov-run.json` (same run_id) AND that the
                      server's data_directory is exactly
                      `<root>/pgdata-<major>` — i.e. the connected server is
                      the throwaway cluster of THIS run;
  * environment checks before anything else: server major version matches
    the label (PG16/PG17), the principal is a superuser, the cluster is
    unix-socket-only and not read-only;
  * the suite database name embeds the run id (w2prov_<runid12>_t) and MUST
    NOT exist at start — an existing name is refused (cannot be proven to be
    ours);
  * contract roles (app_login…aiws_migrator) pre-existing on the cluster
    REFUSE the whole run (they are not owned by this run; the name check
    alone is explicitly NOT trusted);
  * before any migration runs, the suite records its claim + the
    pre-existing database/role snapshot into w2prov_meta.* INSIDE its own
    database; teardown re-reads THAT record (not memory) and drops only
      - the suite database whose w2prov_meta.run_ownership row matches
        run_id, and
      - contract roles absent from the recorded pre-snapshot;
    unexpected new roles are reported and left in place; any refusal leaves
    objects untouched (fail-closed) even on exceptions;
  * PT-16 proves the run footprint (pre-existing objects intact, only the
    expected objects added); PT-17 proves the teardown decisions (every
    destructive statement had ownership proof, pre-existing objects intact
    after teardown).

A cluster that is not provided, not reachable, or whose ownership cannot be
proven is reported UNAVAILABLE / GUARD-REFUSED and its checks are NOT counted
PASS (fail-closed reporting, per the W-2.1.1a assignment §6). No bypass modes.

Checks (map to the W-2.1.1a assignment §6 and the W-2.1.0 matrix):
  PT-01  PS-01        provision success on this PG version (synthetic key,
                      stdin pipe) → exit 0, SUCCESS protocol line
  PT-02  PS-01        row confirmed by key_id WITHOUT reading the secret
                      column; octet_length(secret) == 32 (CHECK satisfied)
  PT-03  DESIGN §4.1  enabled-keys counter == 1 (normal state)
  PT-04  DESIGN §4.1  duplicate key_id → refusal (sqlstate 23505), no partial
                      state (still exactly one row, metadata unchanged)
  PT-05  PS-21        database unavailable → fail-closed (exit 1, nothing
                      written anywhere)
  PT-06  DESIGN §4.1  invalid key_id format → refusal BEFORE any DB access
  PT-07  DESIGN §4.1  invalid secret length (31 B and 513 B) → refusal,
                      database untouched
  PT-08  PS-19        SQL text carries placeholders only; the secret leaves
                      the process as a SEPARATE bind parameter (intercepted
                      psycopg cursor); confirm SQL never selects `secret`
  PT-09  PS-18/TH-01  secret value absent from stdout/stderr (and no Python
                      traceback leaks) of every adapter run in this suite
  PT-10  T-04-02/PS-08  runtime roles denied on app.actor_context_keys:
                      app_login and aiws_app → 42501 on SELECT secret / UPDATE;
                      aiws_app → 42501 on INSERT (no provisioning from runtime)
  PT-11  TAC-02/PS-13/PS-14  op_login (blanket SELECT by design v1.5.1 §6)
                      sees 0 rows through FORCE RLS — the value is not exposed
  PT-12  PS-16/AU-02  migration.schema_migrations snapshot identical before
                      and after provisioning (8 phase rows only)
  PT-13  PS-15        registry unchanged: no TC-0301-*.sql in migrations/;
                      runner registry is exactly TC-0101…TC-0108;
                      `migrate.py --list` on the provisioned DB sees no
                      pending/foreign migrations
  PT-14  PS-15        infra/txcore/migrate.py byte-for-byte unmodified
                      (sha256 pinned to the base main commit)
  PT-15  DESIGN §4.1  after every provisioning attempt the table holds exactly
                      the provisioned keys (no row left by a failed attempt)
  PT-16  R-02 §3.4    run footprint integrity: every pre-existing database and
                      role of the cluster still exists; the only additions are
                      the suite database and the contract roles
  PT-17  R-02 §3.5    teardown ownership integrity: teardown completed with
                      proof (suite DB + only run-created contract roles
                      dropped), pre-existing objects still intact afterwards

Only SYNTHETIC secrets are used (secrets.token_hex(32), in-memory only); they
are never written to disk, logs or artifacts, and never passed via argv/env.

Exit codes: 0 — every check PASS on every provided cluster; 1 — any FAIL, any
UNAVAILABLE cluster, any GUARD-REFUSED cluster; 2 — usage.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import secrets
import subprocess
import sys
import time

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import provision_tac_key as adapter            # noqa: E402
import migrate as runner                       # noqa: E402

ADAPTER = os.path.join(HERE, "provision_tac_key.py")
RUNNER = os.path.join(HERE, "migrate.py")
MIGRATIONS_DIR = os.path.join(HERE, "migrations")

# infra/txcore/migrate.py as of the base commit of the W-2.1.1a assignment:
# main @ 083ea2156c8c471203fb444644dd2baa01823dee. The adapter contract
# requires the runner to stay byte-for-byte unchanged (PS-15); a checksum
# mismatch is a hard FAIL.
EXPECTED_RUNNER_SHA256 = (
    "e8ee56dfb833666b7eda27850b0addacc46a801fccfaebfad78779fbc2185430")

KEY_MAIN = "tac-202612-test-1"       # provisioned by PT-01
KEY_API = "tac-202612-test-2"        # provisioned in-process by PT-08

LOGIN_ROLES = ["app_login", "op_login", "op2_login", "op3_login", "ro_login",
               "bi_login", "ga_login", "ga2_login"]
FUNCTIONAL_ROLES = ["aiws_grant_admin", "aiws_operator", "aiws_readonly",
                    "aiws_app", "aiws_rls_helper", "aiws_migrator"]
CONTRACT_ROLES = LOGIN_ROLES + FUNCTIONAL_ROLES

# stdout/stderr of every adapter subprocess run, kept in memory only and
# scanned for secret leakage by PT-09 (never written to disk).
ADAPTER_OUTPUTS = []

# Teardown decision log: every destructive statement is recorded here with
# its ownership proof; PT-17 audits this record (in memory only).
TEARDOWN_LOG: list[dict] = []


class GuardRefusal(Exception):
    """Fail-closed refusal BEFORE any destructive operation.

    Raised when the run marker, cluster ownership or expected test
    environment cannot be proven. The refusal happens BEFORE the suite
    creates or drops anything.
    """

    def __init__(self, stage: str, message: str):
        super().__init__(message)
        self.stage = stage


class T:
    """Strict expected==actual check registry (same style as w1_suite.py)."""

    def __init__(self):
        self.rows, self.log = [], []
        self._prev = time.time()

    def add(self, tid, desc, expected, actual):
        strict = str(expected) == str(actual)
        now = time.time()
        self.rows.append(dict(id=tid, desc=desc, pass_=strict,
                              expected=str(expected), actual=str(actual),
                              duration_seconds=round(now - self._prev, 3)))
        self._prev = now
        self.log.append(f"[{'PASS' if strict else 'FAIL'}] {tid}: {desc} | "
                        f"expected={expected} | actual={actual}")
        return strict

    @property
    def passed(self):
        return sum(1 for r in self.rows if r["pass_"])

    @property
    def failed(self):
        return sum(1 for r in self.rows if not r["pass_"])


def db_dsn(admin_dsn: str, dbname: str) -> str:
    return make_conninfo(admin_dsn, dbname=dbname)


def derive_test_db(run_id: str) -> str:
    """Suite database name embedding the run marker (unique per run)."""
    rid = re.sub(r"[^0-9a-f]", "", run_id.lower())[:12]
    if len(rid) < 8:
        raise GuardRefusal(
            "run-id-validate",
            "run marker does not carry enough hex characters to derive a "
            "unique suite database name")
    return f"w2prov_{rid}_t"


def read_run_manifest(expected_root: str, run_id: str) -> dict:
    """Verify the driver's run manifest belongs to THIS run (fail-closed)."""
    if not os.path.isabs(expected_root):
        raise GuardRefusal(
            "marker-validate", "--expected-data-root must be an absolute path")
    root_real = os.path.realpath(expected_root)
    if not os.path.isdir(root_real):
        raise GuardRefusal(
            "marker-validate",
            f"expected data root does not exist: {expected_root}")
    mpath = os.path.join(root_real, "w2prov-run.json")
    if not os.path.isfile(mpath):
        raise GuardRefusal(
            "marker-validate",
            f"run manifest missing: {mpath} — this server was not provisioned "
            "for this run (fail-closed)")
    try:
        with open(mpath, encoding="utf-8") as f:
            man = json.load(f)
    except (OSError, ValueError) as e:
        raise GuardRefusal("marker-validate",
                           f"run manifest unreadable: {type(e).__name__}")
    if man.get("kind") != "w2prov-test-run":
        raise GuardRefusal("marker-validate", "run manifest kind mismatch")
    if man.get("run_id") != run_id:
        raise GuardRefusal(
            "marker-mismatch",
            f"run manifest belongs to run {man.get('run_id')!r}, not to this "
            f"run {run_id!r} — refusing (fail-closed)")
    if os.path.realpath(str(man.get("run_root", ""))) != root_real:
        raise GuardRefusal("marker-validate",
                           "run manifest run_root does not match the expected "
                           "data root")
    return man


def snapshot_databases(conn) -> list[str]:
    return sorted(r[0] for r in
                  conn.execute("SELECT datname FROM pg_database").fetchall())


def snapshot_roles(conn) -> list[str]:
    return sorted(r[0] for r in conn.execute(
        "SELECT rolname FROM pg_roles WHERE rolname NOT LIKE 'pg\\\\_%' "
        "ORDER BY 1").fetchall())


def verify_cluster_identity(conn, label: str, run_id: str,
                            expected_root: str) -> None:
    """Prove the connected server is THIS run's ephemeral test cluster.

    Raises GuardRefusal BEFORE anything is created or dropped when:
      * the server major version does not match the requested label;
      * the principal is not a superuser (the suite must be able to run the
        unchanged W-1 runner and SET SESSION AUTHORIZATION);
      * data_directory is not exactly <expected_root>/pgdata-<major> (i.e.
        the server is NOT the throwaway cluster of this run);
      * the cluster is read-only or TCP-listening (expected environment:
        unix-socket-only throwaway).
    """
    try:
        ver = int(label.replace("PG", ""))
    except ValueError:
        raise GuardRefusal("label-validate", f"bad cluster label {label!r}")
    num = conn.execute(
        "SELECT current_setting('server_version_num')::int").fetchone()[0]
    if num // 10000 != ver:
        raise GuardRefusal(
            "environment-mismatch",
            f"{label} requested but server major version is {num // 10000}")
    su = conn.execute(
        "SELECT rolsuper FROM pg_roles WHERE rolname = current_user"
    ).fetchone()
    if not su or not su[0]:
        raise GuardRefusal(
            "principal-check",
            f"principal {conn.execute('SELECT current_user').fetchone()[0]!r} "
            "is not a superuser — the suite only runs on the throwaway "
            "cluster of its own run (fail-closed)")
    datadir = conn.execute("SHOW data_directory").fetchone()[0]
    expected_datadir = os.path.join(os.path.realpath(expected_root),
                                    f"pgdata-{ver}")
    if os.path.realpath(datadir) != expected_datadir:
        raise GuardRefusal(
            "cluster-ownership",
            f"data_directory {datadir!r} is not this run's ephemeral datadir "
            f"({expected_datadir!r}) — refusing to touch this cluster")
    if conn.execute("SHOW transaction_read_only").fetchone()[0] != "off":
        raise GuardRefusal("environment-mismatch",
                           "cluster is read_only — not the expected test "
                           "environment")
    if not conn.execute("SELECT inet_server_addr() IS NULL").fetchone()[0]:
        raise GuardRefusal(
            "environment-mismatch",
            "cluster accepts TCP connections — the expected throwaway "
            "environment is unix-socket-only (listen_addresses='')")


def sql_err(conn, sqltext, params=None):
    """Execute; return ('err', SQLSTATE) or ('ok', rows)."""
    try:
        with conn.cursor() as cur:
            cur.execute(sqltext, params)
            return ("ok", cur.fetchall())
    except psycopg.Error as e:
        conn.rollback()
        return ("err", e.sqlstate or type(e).__name__)


def run_adapter(dsn: str, key_id: str, stdin_hex=None, extra=()):
    """Run the adapter as a real subprocess; argv NEVER carries the secret."""
    cmd = [sys.executable, ADAPTER, "--dsn", dsn, "--key-id", key_id, *extra]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=120,
                       input=stdin_hex, cwd=HERE)
    ADAPTER_OUTPUTS.append((key_id, p.stdout, p.stderr))
    return p


def journal_snapshot(conn):
    return conn.execute(
        "SELECT id, name, checksum, applied_at::text, applied_by, duration_ms "
        "FROM migration.schema_migrations ORDER BY id").fetchall()


def teardown_owned(adm, admin_dsn: str, label: str, run_id: str,
                   expected_root: str, test_db: str) -> bool:
    """Drop ONLY the objects proven to be created by THIS run (fail-closed).

    Proof chain, re-verified at teardown time from persistent records (not
    from memory): run manifest → cluster identity → w2prov_meta.run_ownership
    row inside the suite database → recorded pre-existing snapshot. Any
    unproven step REFUSES the corresponding drop and leaves objects in place.
    Every decision is appended to TEARDOWN_LOG.
    """
    try:
        verify_cluster_identity(adm, label, run_id, expected_root)
    except GuardRefusal as e:
        TEARDOWN_LOG.append(dict(action="teardown", target=test_db,
                                 proven=False, note=f"{e.stage}: {e}"))
        print(f"[{label}] teardown REFUSED (cluster identity unproven): "
              f"{e.stage}: {e}", file=sys.stderr)
        return False

    # ownership record + recorded pre-existing snapshot, from the DB itself
    try:
        with psycopg.connect(db_dsn(admin_dsn, test_db), autocommit=True,
                             connect_timeout=10) as own:
            owners = [r[0] for r in own.execute(
                "SELECT run_id FROM w2prov_meta.run_ownership").fetchall()]
            if owners != [run_id]:
                raise GuardRefusal(
                    "ownership-mismatch",
                    f"w2prov_meta.run_ownership holds {owners!r}, expected "
                    f"[{run_id!r}] — refusing to drop anything")
            pre_dbs = [r[0] for r in own.execute(
                "SELECT name FROM w2prov_meta.preexisting "
                "WHERE kind = 'database' ORDER BY 1").fetchall()]
            pre_roles = [r[0] for r in own.execute(
                "SELECT name FROM w2prov_meta.preexisting "
                "WHERE kind = 'role' ORDER BY 1").fetchall()]
    except GuardRefusal as e:
        TEARDOWN_LOG.append(dict(action="teardown", target=test_db,
                                 proven=False, note=str(e)))
        print(f"[{label}] teardown REFUSED (ownership record mismatch): {e}",
              file=sys.stderr)
        return False
    except psycopg.Error as e:
        TEARDOWN_LOG.append(dict(action="teardown", target=test_db,
                                 proven=False,
                                 note=f"ownership record unreadable "
                                      f"({type(e).__name__})"))
        print(f"[{label}] teardown REFUSED (ownership record unreadable: "
              f"{type(e).__name__}) — objects left in place", file=sys.stderr)
        return False

    # 1) the suite database — only after the ownership proof above
    try:
        adm.execute(sql.SQL("DROP DATABASE {} WITH (FORCE)")
                    .format(sql.Identifier(test_db)))
    except psycopg.Error as e:
        TEARDOWN_LOG.append(dict(action="drop-database", target=test_db,
                                 proven=False,
                                 note=f"DROP failed: {type(e).__name__} "
                                      f"{getattr(e, 'sqlstate', None)}"))
        print(f"[{label}] teardown STOPPED: DROP DATABASE {test_db} failed "
              f"({type(e).__name__}) — roles left untouched", file=sys.stderr)
        return False
    TEARDOWN_LOG.append(dict(action="drop-database", target=test_db,
                             proven=True, note="ownership record verified"))

    # 2) roles: ONLY those absent from the RECORDED pre-existing snapshot and
    #    inside the known contract set; anything else is left in place
    pre_roles_set = set(pre_roles)
    roles_now = snapshot_roles(adm)
    new_roles = [r for r in roles_now if r not in pre_roles_set]
    for r in (r for r in new_roles if r not in CONTRACT_ROLES):
        TEARDOWN_LOG.append(dict(action="drop-role", target=r, proven=False,
                                 note="unexpected NEW role outside the "
                                      "contract set — NOT dropped "
                                      "(fail-closed)"))
        print(f"[{label}] teardown WARNING: unexpected new role {r!r} left "
              f"in place (outside the contract set)", file=sys.stderr)
    for r in (r for r in new_roles if r in CONTRACT_ROLES):
        try:
            adm.execute(sql.SQL("DROP ROLE {}").format(sql.Identifier(r)))
        except psycopg.Error as e:
            TEARDOWN_LOG.append(dict(action="drop-role", target=r,
                                     proven=False,
                                     note=f"DROP failed: "
                                          f"{type(e).__name__} "
                                          f"{getattr(e, 'sqlstate', None)}"))
            print(f"[{label}] teardown STOPPED: DROP ROLE {r} failed — "
                  f"remaining roles left untouched", file=sys.stderr)
            return False
        TEARDOWN_LOG.append(dict(action="drop-role", target=r, proven=True,
                                 note="absent from the recorded pre-existing "
                                      "snapshot"))
    return True


class RecordingCursor(psycopg.Cursor):
    """Captures (query, params) pairs in memory for the PS-19 check.

    Only the SUITE uses this; the adapter itself is unchanged. Recorded
    params stay in memory and are never printed or persisted.
    """
    recorded = []

    def execute(self, query, params=None, *, prepare=None):
        try:
            q = query if isinstance(query, str) else query.as_string(self)
        except Exception:
            q = str(query)
        RecordingCursor.recorded.append((q, params))
        return super().execute(query, params, prepare=prepare)


def preflight(label: str, admin_dsn: str, run_id: str,
              expected_root: str):
    """Prove the cluster is this run's throwaway BEFORE creating anything.

    Returns (adm, pg_version, pre_dbs, pre_roles, test_db, tgt_dsn).
    Raises GuardRefusal — nothing has been created at that point.
    """
    print(f"===== W-2.1.1a adapter suite on {label} =====", flush=True)
    read_run_manifest(expected_root, run_id)     # marker check: BEFORE connect
    adm = psycopg.connect(admin_dsn, autocommit=True, connect_timeout=10)
    pg_version = adm.execute("SELECT version()").fetchone()[0]
    print(f"cluster: {pg_version.split(',')[0]}", flush=True)

    verify_cluster_identity(adm, label, run_id, expected_root)

    pre_dbs = snapshot_databases(adm)
    pre_roles = snapshot_roles(adm)
    test_db = derive_test_db(run_id)

    if test_db in pre_dbs:
        raise GuardRefusal(
            "database-collision",
            f"database {test_db!r} already exists and cannot be proven to "
            "belong to this run — refusing (fail-closed)")
    foreign = [r for r in pre_roles if r in CONTRACT_ROLES]
    if foreign:
        raise GuardRefusal(
            "preexisting-roles",
            f"contract roles already exist and are NOT owned by this run: "
            f"{foreign} — refusing (a shared/foreign cluster is never "
            "touched by this suite)")

    adm.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(test_db)))
    with psycopg.connect(db_dsn(admin_dsn, test_db), autocommit=True) as own:
        with own.cursor() as cur:
            cur.execute("CREATE SCHEMA w2prov_meta")
            cur.execute(
                "CREATE TABLE w2prov_meta.run_ownership ("
                "run_id text PRIMARY KEY, suite text NOT NULL, "
                "created_at timestamptz NOT NULL DEFAULT now())")
            cur.execute(
                "CREATE TABLE w2prov_meta.preexisting ("
                "kind text NOT NULL, name text NOT NULL, "
                "PRIMARY KEY (kind, name))")
            cur.execute("INSERT INTO w2prov_meta.run_ownership (run_id, "
                        "suite) VALUES (%s, %s)",
                        (run_id, "provision_tac_key_tests"))
            cur.executemany(
                "INSERT INTO w2prov_meta.preexisting (kind, name) "
                "VALUES (%s, %s)",
                [("database", d) for d in pre_dbs]
                + [("role", r) for r in pre_roles])
            # read-back proof: the PERSISTENT record of pre-existing objects
            # must match the live snapshot, otherwise nothing is trustworthy
            # and the run stops BEFORE any migration (fail-closed).
            rec_dbs = sorted(r[0] for r in cur.execute(
                "SELECT name FROM w2prov_meta.preexisting "
                "WHERE kind = 'database' ORDER BY 1").fetchall())
            rec_roles = sorted(r[0] for r in cur.execute(
                "SELECT name FROM w2prov_meta.preexisting "
                "WHERE kind = 'role' ORDER BY 1").fetchall())
    if rec_dbs != sorted(pre_dbs) or rec_roles != sorted(pre_roles):
        raise GuardRefusal(
            "ownership-record",
            "recorded pre-existing snapshot does not match the live "
            "snapshot — refusing (fail-closed)")
    print(f"run claim recorded: db={test_db} run_id={run_id} "
          f"pre-existing databases={len(pre_dbs)} roles={len(pre_roles)}",
          flush=True)
    return adm, pg_version, pre_dbs, pre_roles, test_db, \
        db_dsn(admin_dsn, test_db)


def run_cluster(t: T, label: str, admin_dsn: str, run_id: str,
                expected_root: str) -> None:
    adm, pg_version, pre_dbs, pre_roles, test_db, tgt_dsn = \
        preflight(label, admin_dsn, run_id, expected_root)

    # TC-0101…TC-0108 through the UNCHANGED runner (the W-1 gate path).
    runner.run(tgt_dsn, MIGRATIONS_DIR)
    tgt = psycopg.connect(tgt_dsn, autocommit=True)

    journal_before = journal_snapshot(tgt)
    key_rows_before = tgt.execute(
        "SELECT count(*) FROM app.actor_context_keys").fetchone()[0]

    # Synthetic secrets: in-memory only, never on disk, never in argv/env.
    sec_main = secrets.token_hex(32)
    sec_dup = secrets.token_hex(32)
    sec_api = secrets.token_hex(32)
    sec_short = "a" * 62                 # 31 bytes → below the TC-0103 CHECK
    sec_long = "b" * 1026                # 513 bytes → above the adapter policy

    # ---- PT-01: provision success (stdin pipe, synthetic secret) ----
    p = run_adapter(tgt_dsn, KEY_MAIN, stdin_hex=sec_main,
                    extra=("--env", "test"))
    t.add(f"PT-01[{label}]", "PS-01: provision success (synthetic key via "
          "stdin) — adapter exits 0 and reports SUCCESS",
          (0, True, True),
          (p.returncode, "[provision-tac-key] result=SUCCESS" in p.stdout,
           KEY_MAIN in p.stdout))

    # ---- PT-02: row confirmed by key_id WITHOUT reading the secret ----
    row = tgt.execute(
        "SELECT key_id, max_ttl_seconds, enabled FROM app.actor_context_keys "
        "WHERE key_id = %s", (KEY_MAIN,)).fetchone()
    length = tgt.execute(
        "SELECT octet_length(secret) FROM app.actor_context_keys "
        "WHERE key_id = %s", (KEY_MAIN,)).fetchone()[0]
    t.add(f"PT-02[{label}]", "PS-01: row exists by key_id (metadata only, "
          "secret column NOT selected); octet_length(secret) == 32; "
          "max_ttl_seconds == 120 (TC-0301); enabled == true",
          ((KEY_MAIN, 120, True), 32, False),
          (row, length, "secret" in
           adapter.SQL_CONFIRM.lower().split("select")[1].split("from")[0]))

    # ---- PT-03: enabled-keys counter == 1 (normal state) ----
    cnt = tgt.execute(
        "SELECT count(*) FROM app.actor_context_keys "
        "WHERE enabled AND retired_at IS NULL").fetchone()[0]
    t.add(f"PT-03[{label}]", "DESIGN §4.1: enabled-keys counter is 1 "
          "(normal state, outside the rotation window)", 1, cnt)

    # ---- PT-04: duplicate key_id → refusal, no partial state ----
    p = run_adapter(tgt_dsn, KEY_MAIN, stdin_hex=sec_dup)
    row_cnt = tgt.execute(
        "SELECT count(*) FROM app.actor_context_keys WHERE key_id = %s",
        (KEY_MAIN,)).fetchone()[0]
    meta = tgt.execute(
        "SELECT max_ttl_seconds, enabled, octet_length(secret) "
        "FROM app.actor_context_keys WHERE key_id = %s",
        (KEY_MAIN,)).fetchone()
    t.add(f"PT-04[{label}]", "fail-closed: duplicate key_id refused "
          "(exit 1, sqlstate 23505 in diagnostics); no partial state "
          "(exactly one row, metadata unchanged)",
          (1, True, 1, (120, True, 32)),
          (p.returncode, "sqlstate=23505" in p.stderr, row_cnt, meta))

    # ---- PT-05: database unavailable → fail-closed ----
    dead_dsn = "postgresql://postgres@127.0.0.1:59999/postgres?connect_timeout=2"
    p = run_adapter(dead_dsn, "tac-202612-test-5", stdin_hex=sec_main)
    t.add(f"PT-05[{label}]", "PS-21: database unavailable → fail-closed "
          "(exit 1, no SUCCESS line, db-connect stage reported)",
          (1, False, True),
          (p.returncode, "result=SUCCESS" in p.stdout,
           "stage=db-connect" in p.stderr))

    # ---- PT-06: invalid key_id format → refusal before any DB access ----
    key_rows_pre = tgt.execute(
        "SELECT count(*) FROM app.actor_context_keys").fetchone()[0]
    p = run_adapter(tgt_dsn, "TAC-202612-TEST-9", stdin_hex=sec_main)
    key_rows_after = tgt.execute(
        "SELECT count(*) FROM app.actor_context_keys").fetchone()[0]
    t.add(f"PT-06[{label}]", "fail-closed: invalid key_id format refused "
          "(exit 1, key-id-validate stage, no DB write)",
          (1, True, key_rows_pre),
          (p.returncode, "stage=key-id-validate" in p.stderr, key_rows_after))

    # ---- PT-07: invalid secret length → refusal ----
    key_rows_pre = tgt.execute(
        "SELECT count(*) FROM app.actor_context_keys").fetchone()[0]
    p1 = run_adapter(tgt_dsn, "tac-202612-test-7", stdin_hex=sec_short)
    p2 = run_adapter(tgt_dsn, "tac-202612-test-7", stdin_hex=sec_long)
    key_rows_after = tgt.execute(
        "SELECT count(*) FROM app.actor_context_keys").fetchone()[0]
    t.add(f"PT-07[{label}]", "fail-closed: invalid secret length refused "
          "(31 B below the TC-0103 CHECK, 513 B above the adapter policy; "
          "both exit 1, nothing written)",
          (1, 1, key_rows_pre, key_rows_pre),
          (p1.returncode, p2.returncode, key_rows_after, key_rows_after))

    # ---- PT-08: PS-19 — placeholder SQL + separate bind parameter ----
    RecordingCursor.recorded = []
    orig_connect = adapter._connect
    adapter._connect = lambda d: psycopg.connect(
        d, autocommit=True, cursor_factory=RecordingCursor)
    try:
        res = adapter.provision(tgt_dsn, KEY_API,
                                bytearray.fromhex(sec_api), 120)
    finally:
        adapter._connect = orig_connect
    rows = RecordingCursor.recorded
    ins = [(q, prm) for q, prm in rows if q.startswith("INSERT INTO "
           "app.actor_context_keys")]
    conf = [(q, prm) for q, prm in rows
            if q.startswith("SELECT key_id, max_ttl_seconds, enabled")]
    insert_ok = False
    if ins:
        q, prm = ins[0]
        insert_ok = (q.count("%s") == 4 and sec_api not in q
                     and isinstance(prm, tuple) and len(prm) == 4
                     and prm[0] == KEY_API and prm[1] == bytes.fromhex(sec_api)
                     and prm[2] == 120 and prm[3] is True)
    t.add(f"PT-08[{label}]", "PS-19: SQL text carries 4 placeholders and "
          "never the secret; the secret leaves the process as a SEPARATE "
          "bind parameter (psycopg extended protocol); confirm SQL selects "
          "no secret column",
          (True, True), (insert_ok,
                         bool(conf) and "secret" not in conf[0][0].lower()))
    api_cnt = tgt.execute(
        "SELECT count(*) FROM app.actor_context_keys").fetchone()[0]
    t.add(f"PT-08b[{label}]", "PS-19 corollary: the bind-parameter path "
          "actually persisted the row (2 rows after PT-08)", 2, api_cnt)

    # ---- PT-09: secret value absent from stdout/stderr (and no traceback) --
    sec_tokens = {sec_main, sec_main[:16], sec_main[-16:],
                  sec_dup, sec_dup[:16], sec_dup[-16:]}
    leaked = [sc for sc, out, err in ADAPTER_OUTPUTS
              if any(tok.lower() in (out + err).lower() for tok in sec_tokens)]
    traced = [sc for sc, out, err in ADAPTER_OUTPUTS
              if "Traceback (most recent call last)" in err]
    t.add(f"PT-09[{label}]", "PS-18/TH-01: synthetic secret value absent "
          "from stdout/stderr of every adapter run (no traceback printed); "
          "secret never present in argv (by construction)",
          ([], []), (leaked, traced))

    # ---- PT-10/PT-11: runtime roles denied on app.actor_context_keys ----
    tgt.execute("SET SESSION AUTHORIZATION app_login")
    app_select = sql_err(tgt, "SELECT secret FROM app.actor_context_keys")
    app_update = sql_err(tgt, "UPDATE app.actor_context_keys SET enabled=false")
    tgt.execute("RESET SESSION AUTHORIZATION")
    tgt.execute("SET SESSION AUTHORIZATION aiws_app")
    role_select = sql_err(tgt, "SELECT secret FROM app.actor_context_keys")
    role_insert = sql_err(
        tgt, "INSERT INTO app.actor_context_keys (key_id, secret, "
             "max_ttl_seconds, enabled) VALUES ('probe', "
             "decode(repeat('ab',16),'hex'), 120, true)")
    tgt.execute("RESET SESSION AUTHORIZATION")
    tgt.execute("SET SESSION AUTHORIZATION op_login")
    op_select = sql_err(tgt, "SELECT count(*) FROM app.actor_context_keys")
    tgt.execute("RESET SESSION AUTHORIZATION")
    t.add(f"PT-10[{label}]", "T-04-02/PS-08: app_login and aiws_app are "
          "denied on app.actor_context_keys (42501 on SELECT secret/UPDATE; "
          "aiws_app INSERT refused — no provisioning from runtime)",
          [("err", "42501"), ("err", "42501"), ("err", "42501"),
           ("err", "42501")],
          [app_select, app_update, role_select, role_insert])
    t.add(f"PT-11[{label}]", "TAC-02/PS-13/PS-14: op_login keeps the blanket "
          "SELECT grant BY DESIGN (v1.5.1 §6) but FORCE RLS returns 0 rows — "
          "no exposure of the provisioning value",
          ("ok", [(0,)]), op_select)

    # ---- PT-12: migration journal unchanged ----
    journal_after = journal_snapshot(tgt)
    t.add(f"PT-12[{label}]", "PS-16/AU-02: migration.schema_migrations "
          "identical before and after provisioning (8 phase rows only)",
          (journal_before, 8), (journal_after, len(journal_after)))

    # ---- PT-13: registry unchanged / no TC-0301 file / runner --list ----
    tc0301_files = [f for f in os.listdir(MIGRATIONS_DIR)
                    if f.startswith("TC-0301-")]
    registry_ids = [it["id"] for it in runner.load_registry(MIGRATIONS_DIR)]
    lp = subprocess.run([sys.executable, RUNNER, "--dsn", tgt_dsn, "--list"],
                        capture_output=True, text=True, timeout=300, cwd=HERE)
    t.add(f"PT-13[{label}]", "PS-15: no TC-0301-*.sql in migrations/; runner "
          "registry is exactly TC-0101…TC-0108; `migrate.py --list` on the "
          "provisioned DB sees nothing pending and no foreign migrations",
          ([], [f"TC-01{i:02d}" for i in range(1, 9)],
           0, True, False),
          (tc0301_files, registry_ids, lp.returncode,
           "0 pending" in lp.stdout, "TC-0301" in lp.stdout))

    # ---- PT-14: migrate.py byte-for-byte unmodified ----
    with open(RUNNER, "rb") as f:
        runner_sha = hashlib.sha256(f.read()).hexdigest()
    t.add(f"PT-14[{label}]", "PS-15: infra/txcore/migrate.py unmodified "
          "(sha256 pinned to base main @ 083ea215…)",
          EXPECTED_RUNNER_SHA256, runner_sha)

    # ---- PT-15: no garbage from failed attempts; enabled state intact ----
    total_rows = tgt.execute(
        "SELECT count(*) FROM app.actor_context_keys").fetchone()[0]
    enabled_cnt = tgt.execute(
        "SELECT count(*) FROM app.actor_context_keys "
        "WHERE enabled AND retired_at IS NULL").fetchone()[0]
    t.add(f"PT-15[{label}]", "DESIGN §4.1: after every provisioning attempt "
          "(success + duplicate + invalid key_id + invalid length) the table "
          "holds exactly the 2 provisioned keys (PT-01, PT-08), both enabled "
          "— no failed attempt left a row, no partial state",
          (2, 2), (total_rows, enabled_cnt))
    tgt.close()

    # ---- PT-16: run footprint integrity (before teardown, R-02 §3.4) ----
    dbs_now = snapshot_databases(adm)
    roles_now = snapshot_roles(adm)
    t.add(f"PT-16[{label}]", "R-02: run footprint integrity — every "
          "pre-existing database and role still exists; the only additions "
          "are the suite database and the contract roles (nothing foreign "
          "was touched)",
          (sorted(pre_dbs + [test_db]),
           sorted(set(pre_roles) | set(CONTRACT_ROLES))),
          (dbs_now, roles_now))

    # ---- guarded teardown + PT-17 (R-02 §3.5) ----
    teardown_ok = teardown_owned(adm, admin_dsn, label, run_id,
                                 expected_root, test_db)
    dbs_final = snapshot_databases(adm)
    roles_final = snapshot_roles(adm)
    drop_targets_ok = all(
        e["target"] == test_db or e["target"] in CONTRACT_ROLES
        for e in TEARDOWN_LOG if e["action"] in ("drop-database", "drop-role"))
    all_proven = all(e["proven"] for e in TEARDOWN_LOG
                     if e["action"] in ("drop-database", "drop-role"))
    t.add(f"PT-17[{label}]", "R-02: teardown ownership integrity — teardown "
          "completed with proof (suite DB dropped only after its "
          "w2prov_meta.run_ownership row matched run_id; only run-created "
          "contract roles dropped), every destructive statement had "
          "ownership proof, pre-existing objects still intact afterwards",
          (True, True, True, True, True),
          (teardown_ok,
           test_db not in dbs_final,
           set(pre_dbs).issubset(set(dbs_final)),
           set(pre_roles).issubset(set(roles_final)),
           drop_targets_ok and all_proven))

    adm.close()
    print(f"W-2.1.1a adapter suite on {label} "
          f"({pg_version.split(',')[0]}): "
          f"{t.passed} PASS / {t.failed} FAIL so far", flush=True)


def _check_ids():
    return ("PT-01", "PT-02", "PT-03", "PT-04", "PT-05", "PT-06", "PT-07",
            "PT-08", "PT-08b", "PT-09", "PT-10", "PT-11", "PT-12", "PT-13",
            "PT-14", "PT-15", "PT-16", "PT-17")


_CHECK_DESCS = {
    "PT-01": "PS-01 provision success",
    "PT-02": "PS-01 confirm row without reading secret",
    "PT-03": "enabled counter == 1",
    "PT-04": "duplicate key_id refusal",
    "PT-05": "PS-21 db unavailable fail-closed",
    "PT-06": "invalid key_id refusal",
    "PT-07": "invalid secret length refusal",
    "PT-08": "PS-19 placeholder + bind parameter",
    "PT-08b": "PS-19 corollary: row persisted",
    "PT-09": "PS-18/TH-01 secret absent from logs",
    "PT-10": "T-04-02/PS-08 runtime roles denied",
    "PT-11": "TAC-02/PS-13/PS-14 op_login 0 rows",
    "PT-12": "PS-16/AU-02 journal unchanged",
    "PT-13": "PS-15 registry unchanged / no TC-0301",
    "PT-14": "PS-15 migrate.py unmodified",
    "PT-15": "no rows left by failed attempts / enabled intact",
    "PT-16": "R-02 run footprint integrity (pre-existing intact)",
    "PT-17": "R-02 teardown ownership integrity",
}


def mark_unavailable(t: T, label: str, reason: str) -> None:
    """Every check of an unreachable cluster is NOT PASS (fail-closed)."""
    for tid in _check_ids():
        t.add(f"{tid}[{label}]",
              f"{_CHECK_DESCS[tid]} — CLUSTER UNAVAILABLE: {reason}",
              "PASS", "UNAVAILABLE")


def mark_refused(t: T, label: str, reason: str) -> None:
    """Every check of a guard-refused cluster is NOT PASS (fail-closed).

    GUARD-REFUSED means: the suite stopped BEFORE any destructive operation
    because the run marker, cluster ownership or expected environment could
    not be proven. Nothing was created or dropped on that cluster.
    """
    for tid in _check_ids():
        t.add(f"{tid}[{label}]",
              f"{_CHECK_DESCS[tid]} — GUARD-REFUSED (nothing touched): "
              f"{reason}",
              "PASS", "GUARD-REFUSED")


def main() -> int:
    ap = argparse.ArgumentParser(
        description="W-2.1.1a TAC provisioning adapter test suite "
                    "(ephemeral PG16/PG17, run-marker guarded)")
    ap.add_argument("--pg16-dsn", default=os.environ.get("TX_PROVISION_PG16_DSN"),
                    help="admin DSN of the ephemeral PG16 cluster")
    ap.add_argument("--pg17-dsn", default=os.environ.get("TX_PROVISION_PG17_DSN"),
                    help="admin DSN of the ephemeral PG17 cluster")
    ap.add_argument("--run-id", required=True,
                    help="REQUIRED unique run marker (uuid issued by "
                         "run-provision-matrix.sh for this exact run)")
    ap.add_argument("--expected-data-root", required=True,
                    help="REQUIRED absolute path of the driver's mktemp run "
                         "root (must contain w2prov-run.json with the same "
                         "run-id; server data_directory must be "
                         "<root>/pgdata-<major>)")
    ap.add_argument("--required", default="16,17",
                    help="comma-separated PG versions this run must cover "
                         "(default 16,17; a missing DSN for a required "
                         "version is reported UNAVAILABLE and is NOT PASS)")
    args = ap.parse_args()

    if not re.fullmatch(r"[0-9a-fA-F][0-9a-fA-F-]{7,63}", args.run_id):
        print("usage: --run-id must be a uuid-like run marker (8..64 chars "
              "of hex and dashes)", file=sys.stderr)
        return 2
    req = [v.strip() for v in args.required.split(",") if v.strip()]
    if not req or any(v not in ("16", "17") for v in req):
        print("usage: --required must be a comma-separated list drawn from "
              "16 and 17", file=sys.stderr)
        return 2
    clusters = [("PG16", args.pg16_dsn), ("PG17", args.pg17_dsn)]
    if not any(d for _, d in clusters):
        print("usage: provide --pg16-dsn and/or --pg17-dsn (admin DSNs of "
              "ephemeral trust-auth clusters; see run-provision-matrix.sh)",
              file=sys.stderr)
        return 2

    t = T()
    for label, dsn in clusters:
        ver = label.replace("PG", "")
        if ver not in req:
            continue
        if not dsn:
            mark_unavailable(t, label, "no DSN provided (PG version absent)")
            continue
        try:
            run_cluster(t, label, dsn, args.run_id, args.expected_data_root)
        except GuardRefusal as e:
            mark_refused(t, label, f"{e.stage}: {e}")
            print(f"[{label}] GUARD-REFUSED before any destructive "
                  f"operation: {e.stage}: {e}", file=sys.stderr)
        except Exception as e:                       # noqa: BLE001
            mark_unavailable(t, label, f"{type(e).__name__}")
            print(f"[{label}] cluster run aborted: {type(e).__name__}",
                  file=sys.stderr)
            # best-effort teardown of THIS run's own objects only; the guard
            # refuses everything it cannot prove (never touches foreign
            # objects, even on exceptions)
            try:
                adm = psycopg.connect(dsn, autocommit=True,
                                      connect_timeout=5)
                ok = teardown_owned(adm, dsn, label, args.run_id,
                                    args.expected_data_root,
                                    derive_test_db(args.run_id))
                adm.close()
                outcome = ("completed" if ok
                           else "REFUSED — objects left in place for "
                                "manual review")
                print(f"[{label}] best-effort guarded teardown: {outcome}",
                      file=sys.stderr)
            except Exception as e2:                  # noqa: BLE001
                print(f"[{label}] best-effort guarded teardown skipped: "
                      f"{type(e2).__name__} (cluster unreachable; objects "
                      "left in place)", file=sys.stderr)

    print(f"\nW-2.1.1a adapter suite: {t.passed} PASS / {t.failed} FAIL "
          f"of {len(t.rows)} checks")
    for line in t.log:
        print(line)
    if t.failed:
        print("\n==== FAILURES ====")
        for r in t.rows:
            if not r["pass_"]:
                print(f"{r['id']}: {r['desc']}\n  expected={r['expected']}\n"
                      f"  actual={r['actual']}")
        print("\nNOT ALL W-2.1.1a ADAPTER TESTS PASSED")
        return 1
    print("\nALL W-2.1.1a ADAPTER TESTS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
