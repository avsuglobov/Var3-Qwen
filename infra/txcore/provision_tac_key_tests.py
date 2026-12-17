#!/usr/bin/env python3
"""Var3-Qwen Transactional Core — W-2.1.1a TAC provisioning adapter test suite.

Runs on ONE or TWO pinned ephemeral clusters (PG16/PG17) given by
--pg16-dsn / --pg17-dsn (admin DSN of the `postgres` database on a throwaway
trust-auth cluster provisioned by run-provision-matrix.sh). All databases and
roles the suite creates are created AND dropped by the suite; production and
shared environments are never touched. A cluster that is not provided or not
reachable is reported UNAVAILABLE and its checks are NOT counted PASS
(fail-closed reporting, per the W-2.1.1a assignment §6).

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

Only SYNTHETIC secrets are used (secrets.token_hex(32), in-memory only); they
are never written to disk, logs or artifacts, and never passed via argv/env.

Exit code: 0 — every check PASS on every provided cluster; 1 — any FAIL or
any UNAVAILABLE cluster; 2 — usage.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import re
import secrets
import subprocess
import sys
import time

import psycopg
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

TEST_DB = "w2prov_t"
KEY_MAIN = "tac-202612-test-1"       # provisioned by PT-01
KEY_API = "tac-202612-test-2"        # provisioned in-process by PT-08

LOGIN_ROLES = ["app_login", "op_login", "op2_login", "op3_login", "ro_login",
               "bi_login", "ga_login", "ga2_login"]
FUNCTIONAL_ROLES = ["aiws_grant_admin", "aiws_operator", "aiws_readonly",
                    "aiws_app", "aiws_rls_helper", "aiws_migrator"]

# stdout/stderr of every adapter subprocess run, kept in memory only and
# scanned for secret leakage by PT-09 (never written to disk).
ADAPTER_OUTPUTS = []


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


def db_dsn(admin_dsn: str, dbname: str = TEST_DB) -> str:
    return make_conninfo(admin_dsn, dbname=dbname)


def sql_err(conn, sql, params=None):
    """Execute; return ('err', SQLSTATE) or ('ok', rows)."""
    try:
        with conn.cursor() as cur:
            cur.execute(sql, params)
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


def cleanup_cluster(adm):
    """Drop the suite's DB and the TC-0108 role footprint (reversible)."""
    adm.execute(f"DROP DATABASE IF EXISTS {TEST_DB} WITH (FORCE)")
    for role in LOGIN_ROLES + FUNCTIONAL_ROLES:
        adm.execute(f"DROP ROLE IF EXISTS {role}")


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


def run_cluster(t: T, label: str, admin_dsn: str) -> None:
    print(f"===== W-2.1.1a adapter suite on {label} =====", flush=True)
    adm = psycopg.connect(admin_dsn, autocommit=True)
    pg_version = adm.execute("SELECT version()").fetchone()[0]
    print(f"cluster: {pg_version.split(',')[0]}", flush=True)

    cleanup_cluster(adm)
    adm.execute(f"CREATE DATABASE {TEST_DB}")
    tgt_dsn = db_dsn(admin_dsn)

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
    cleanup_cluster(adm)
    adm.close()
    print(f"W-2.1.1a adapter suite on {label} "
          f"({pg_version.split(',')[0]}): "
          f"{t.passed} PASS / {t.failed} FAIL so far", flush=True)


def mark_unavailable(t: T, label: str, reason: str) -> None:
    """Every check of an unreachable cluster is NOT PASS (fail-closed)."""
    for tid, desc in (
            ("PT-01", "PS-01 provision success"),
            ("PT-02", "PS-01 confirm row without reading secret"),
            ("PT-03", "enabled counter == 1"),
            ("PT-04", "duplicate key_id refusal"),
            ("PT-05", "PS-21 db unavailable fail-closed"),
            ("PT-06", "invalid key_id refusal"),
            ("PT-07", "invalid secret length refusal"),
            ("PT-08", "PS-19 placeholder + bind parameter"),
            ("PT-09", "PS-18/TH-01 secret absent from logs"),
            ("PT-10", "T-04-02/PS-08 runtime roles denied"),
            ("PT-11", "TAC-02/PS-13/PS-14 op_login 0 rows"),
            ("PT-12", "PS-16/AU-02 journal unchanged"),
            ("PT-13", "PS-15 registry unchanged / no TC-0301"),
            ("PT-14", "PS-15 migrate.py unmodified"),
            ("PT-15", "no rows left by failed attempts / enabled intact")):
        t.add(f"{tid}[{label}]", f"{desc} — CLUSTER UNAVAILABLE: {reason}",
              "PASS", "UNAVAILABLE")


def main() -> int:
    ap = argparse.ArgumentParser(
        description="W-2.1.1a TAC provisioning adapter test suite "
                    "(ephemeral PG16/PG17)")
    ap.add_argument("--pg16-dsn", default=os.environ.get("TX_PROVISION_PG16_DSN"),
                    help="admin DSN of the ephemeral PG16 cluster")
    ap.add_argument("--pg17-dsn", default=os.environ.get("TX_PROVISION_PG17_DSN"),
                    help="admin DSN of the ephemeral PG17 cluster")
    args = ap.parse_args()

    clusters = [("PG16", args.pg16_dsn), ("PG17", args.pg17_dsn)]
    if not any(d for _, d in clusters):
        print("usage: provide --pg16-dsn and/or --pg17-dsn (admin DSNs of "
              "ephemeral trust-auth clusters; see run-provision-matrix.sh)",
              file=sys.stderr)
        return 2

    t = T()
    for label, dsn in clusters:
        if not dsn:
            mark_unavailable(t, label, "no DSN provided (PG version absent)")
            continue
        try:
            run_cluster(t, label, dsn)
        except Exception as e:                       # noqa: BLE001
            mark_unavailable(t, label, f"{type(e).__name__}")
            print(f"[{label}] cluster run aborted: {type(e).__name__}",
                  file=sys.stderr)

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
