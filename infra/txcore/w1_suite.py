#!/usr/bin/env python3
"""Var3-Qwen Transactional Core — W-1 (Database Foundation) test suite.

Runs against ONE pinned PostgreSQL cluster (16 or 17): TX_W1_DSN, or
TX_W1_PGHOST + TX_W1_PORT (defaults: /tmp/pgrun13 + 54316). All databases are
created and dropped by the suite; production is never touched.

Test map (strict expected == actual, like the v1.5.1 harness):
  W1-01/01b  DB-T-01  TC-0101…TC-0108 via the runner on a DB with a legacy
                      public fixture; journal rows carry the file sha256s
  W1-02      DB-T-01  object counts equal the reference-built schema
  W1-03               full 13-section catalog snapshot == reference
  W1-04/04b  BASE-01  exact 59-table composition of the physical reference
  W1-05/05b/05c DB-T-06 + REPEAT: idempotent re-run skips all 8, journal and
                      snapshot stable; direct re-application of the security
                      SQL leaves the snapshot unchanged
  W1-06      checksum journal checksum tamper -> fail-closed abort
  W1-07      checksum migration FILE tamper -> checksum mismatch stop
  W1-08      DB-T-08  journal gap -> runner refuses before applying
  W1-09      fail-cls unknown journal id -> runner refuses
  W1-10/10b  interrupt SQL error mid-migration -> atomic rollback, journal
                      intact; clean re-run completes == reference
  W1-11/11b  interrupt SIGKILL mid-migration -> server rollback, orphan
                      backend terminated (runbook), no leaked locks; re-run
                      completes
  W1-12      concurrency two runners on one DB -> serialized, exactly 8
                      journal rows, final == reference
  W1-13/13b  concurrency stuck advisory lock -> bounded retries, abort,
                      nothing applied; success after release
  W1-14      security runtime DDL / SET ROLE migrator / journal read denied
  W1-15      security RLS fail-closed: no context / GUC spoof / row_security=off
  W1-16      security GROUP J deny-all for runtime roles
  W1-17      security no unwanted GRANTs on critical surfaces
  W1-18      SPEC§3.3 aiws_app timeouts exactly 5s/2s/30s
  W1-19      runner   non-transactional statement refused (pre-scan)
  W1-20      DB-T-03/04 FK / composite ownership FK / CHECK negatives
  W1-21      RLS count ENABLE+FORCE on all 59 tables
  W1-22..22d drift    snapshot deterministic; drift-check PASS on clean DB
                      (reference built on the ISOLATED reference cluster,
                      R1 security model); seeded drift detected with
                      diagnostics and NOT auto-healed (target is read-only);
                      explicit re-application repairs (REPEAT-02/03 analogue)
  W1-23..23d rollback REHEARSAL: phase-01 snapshot restore reproduces the
                      pre-TC-0108 state; DROP of app+migration leaves legacy
                      public intact; pre-migration backup restores the
                      original state; cluster role cleanup succeeds
  W1-24      hygiene  no leftover runner sessions on test databases

Exit code: 0 all PASS, 1 any FAIL.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import uuid

import psycopg

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from verify_schema import snapshot, snapshot_hash, role_settings  # noqa: E402

MIGRATIONS = os.path.join(HERE, "migrations")
RUNNER = os.path.join(HERE, "migrate.py")
DRIFT = os.path.join(HERE, "drift_check.py")

HOST = os.environ.get("TX_W1_PGHOST", "/tmp/pgrun13")
PORT = int(os.environ.get("TX_W1_PORT", "54316"))
DSN_TMPL = os.environ.get(
    "TX_W1_DSN",
    "postgresql://postgres@/DBNAME?host=%s&port=%d&connect_timeout=10"
    % (HOST, PORT))

# Immutable source of the v1.5.1 reference artifacts. CI normally supplies
# TXCORE_REF_LOCAL from run-w1-matrix.sh after verifying SHA256SUMS.txt.
REF_COMMIT = os.environ.get(
    "TX_REF_COMMIT", "7c1d93207b11e5e12555ec23d61a007701f9e8df")
REF_DIR = os.environ.get("TX_REF_DIR", "docs/audits/transactional-core-v1.5.1")

# R1 security model: drift-check builds its reference ONLY on a separate,
# isolated cluster; the target is inspected strictly read-only.
REF_ADMIN_DSN = os.environ.get("TX_W1_REF_DSN")

EXPECTED_TABLES = sorted("""users tenants tenant_memberships workspaces
workspace_memberships tenant_control workspace_control operator_accounts
support_grants analytics_grants recovery_log operations operation_receipts
transactional_inbox transactional_outbox audit_events contacts agents leads
lead_events conversations messages tasks calendar_events documents workflows
workflow_runs email_messages channel_messages knowledge_sources supply_requests
supply_offers notifications notification_recipients workspace_settings plans
plan_versions subscriptions usage_reservations ai_usage_ledger invoices
invoice_status_history payment_operations integration_catalog integration_versions
tenant_integrations secret_references public_routes integration_cursors blobs
message_attachments document_attachments workspace_snapshots snapshot_blob_refs
search_documents projection_checkpoints actor_context_keys
actor_context_nonces actor_sessions""".split())

LEGACY_FIXTURE = """
-- representative subset of the legacy `public` application schema
-- (web/lib/server/storage/pg-migrations.ts; full coverage = the vitest suites)
CREATE TABLE public.workspaces (
    id text PRIMARY KEY, name text NOT NULL, slug text NOT NULL UNIQUE,
    plan text NOT NULL DEFAULT 'free'
);
CREATE TABLE public.workspace_members (
    workspace_id text NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    user_id text NOT NULL, role text NOT NULL DEFAULT 'member',
    PRIMARY KEY (workspace_id, user_id)
);
CREATE TABLE public.leads (
    id text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    name text NOT NULL, status text NOT NULL DEFAULT 'new'
);
INSERT INTO public.workspaces (id, name, slug) VALUES ('legacy-ws-1', 'Legacy WS', 'legacy-ws-1');
INSERT INTO public.workspace_members VALUES ('legacy-ws-1', 'legacy-user-1', 'owner');
INSERT INTO public.leads (id, workspace_id, name) VALUES ('lead-1', 'legacy-ws-1', 'Legacy lead');
"""

LOGIN_ROLES = ["app_login", "op_login", "op2_login", "op3_login", "ro_login",
               "bi_login", "ga_login", "ga2_login"]
FUNCTIONAL_ROLES = ["aiws_grant_admin", "aiws_operator", "aiws_readonly",
                    "aiws_app", "aiws_rls_helper", "aiws_migrator"]


class T:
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


def dsn(dbname):
    return DSN_TMPL.replace("DBNAME", dbname)


def admin(dbname="postgres"):
    return psycopg.connect(dsn(dbname), autocommit=True)


def drop_create(dbname):
    c = admin()
    c.execute(f"DROP DATABASE IF EXISTS {dbname} WITH (FORCE)")
    c.execute(f"CREATE DATABASE {dbname}")
    c.close()


def sql_err(conn, sql):
    """Execute; return ('err', SQLSTATE) or ('ok', rows)."""
    try:
        with conn.cursor() as cur:
            cur.execute(sql)
            return ("ok", cur.fetchall())
    except psycopg.Error as e:
        conn.rollback()
        return ("err", e.sqlstate or type(e).__name__)


def migration_id(fname):
    """'TC-0104-schema-C-business.sql' -> 'TC-0104'."""
    m = re.match(r"(TC-\d{4})-", fname)
    return m.group(1) if m else None


def file_checksums(mdir=MIGRATIONS):
    """{migration id: sha256 of the file bytes} for a migrations dir."""
    out = {}
    for fname in os.listdir(mdir):
        mid = migration_id(fname)
        if mid:
            out[mid] = hashlib.sha256(
                open(os.path.join(mdir, fname), "rb").read()).hexdigest()
    return out


def run_runner(dbname, migrations_dir=MIGRATIONS, expect_ok=True, env=None):
    cmd = [sys.executable, RUNNER, "--dsn", dsn(dbname),
           "--migrations", migrations_dir]
    e = dict(os.environ)
    if env:
        e.update(env)
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=900, env=e,
                       cwd=HERE)
    if expect_ok and p.returncode != 0:
        raise AssertionError(
            f"runner failed on {dbname}: rc={p.returncode}\n{p.stdout}\n{p.stderr}")
    return p


def fetch_reference_sql():
    """Load immutable, SHA256-verified reference artifacts."""
    local = os.environ.get("TXCORE_REF_LOCAL")
    if local:
        refdir = os.path.abspath(local)
    else:
        root = subprocess.run(["git", "rev-parse", "--show-toplevel"],
                              capture_output=True, text=True, check=True,
                              cwd=HERE).stdout.strip()
        subprocess.run(["git", "fetch", "--quiet", "origin", REF_COMMIT],
                       check=True, cwd=root)
        tmp = tempfile.mkdtemp(prefix="txcore-w1-ref-")
        try:
            tarball = os.path.join(tmp, "ref.tar")
            with open(tarball, "wb") as archive:
                subprocess.run(
                    ["git", "archive", REF_COMMIT, "--", REF_DIR],
                    check=True, cwd=root, stdout=archive)
            subprocess.run(["tar", "-x", "-f", tarball, "-C", tmp],
                           check=True)
            refdir = os.path.join(tmp, REF_DIR)
            subprocess.run(["sha256sum", "-c", "SHA256SUMS.txt"],
                           cwd=refdir, check=True,
                           stdout=subprocess.DEVNULL)
            schema = open(os.path.join(refdir, "txcore_schema.sql")).read()
            security = open(os.path.join(refdir, "txcore_security.sql")).read()
            return schema, security
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    sums = os.path.join(refdir, "SHA256SUMS.txt")
    if not os.path.isfile(sums):
        raise FileNotFoundError(f"reference checksum manifest missing: {sums}")
    subprocess.run(["sha256sum", "-c", "SHA256SUMS.txt"],
                   cwd=refdir, check=True, stdout=subprocess.DEVNULL)
    return (open(os.path.join(refdir, "txcore_schema.sql")).read(),
            open(os.path.join(refdir, "txcore_security.sql")).read())


def build_reference_db(dbname, schema_sql, security_sql):
    drop_create(dbname)
    c = admin(dbname)
    c.execute(schema_sql)
    c.execute(security_sql)
    c.close()


def public_snapshot(conn):
    rows = conn.execute(
        "SELECT c.relname FROM pg_class c JOIN pg_namespace n "
        "ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' "
        "ORDER BY c.relname").fetchall()
    out = []
    for (tbl,) in rows:
        data = conn.execute(
            "SELECT * FROM public.%s ORDER BY 1" % tbl).fetchall()
        out.append((tbl, [tuple(str(v) for v in r) for r in data]))
    return out


def find_binary(name, envkey, prefer_major=None):
    """Locate a PostgreSQL client binary; prefer the one matching the
    server's major version (pg_dump/psql must match or exceed it)."""
    import glob
    hits = []
    for pat in (f"/usr/lib/postgresql/*/bin/{name}",
                f"/home/z/pgroot/usr/lib/postgresql/*/bin/{name}"):
        hits.extend(glob.glob(pat))
    if prefer_major:
        hits.sort(key=lambda p: (0 if f"/{prefer_major}/bin/" in p else 1, p))
    cands = []
    if os.environ.get(envkey):
        cands.append(os.environ.get(envkey))
    # version-matched binaries come BEFORE the bare name (a pg_dump/psql from
    # another major version in PATH would fail against this server)
    if prefer_major:
        cands.extend(h for h in hits if f"/{prefer_major}/bin/" in h)
    cands.append(name)
    cands.extend(hits)
    for cand in cands:
        found = shutil.which(cand)
        if found:
            return found
    raise AssertionError(f"{name} not found (set {envkey})")


def main():
    if not REF_ADMIN_DSN:
        print("TX_W1_REF_DSN is required: admin DSN of the ISOLATED reference "
              "cluster for the drift-check (R1 security model; provisioned "
              "automatically by run-w1-matrix.sh — see DRIFT-CHECK.md)",
              file=sys.stderr)
        return 2
    t = T()
    schema_sql, security_sql = fetch_reference_sql()

    adm = admin()
    t.pg_version = adm.execute("SELECT version()").fetchone()[0]
    print(f"===== W-1 suite on {t.pg_version.split(',')[0]} =====")
    adm.execute("DROP DATABASE IF EXISTS w1t_target WITH (FORCE)")
    adm.execute("CREATE DATABASE w1t_target")
    c = admin("w1t_target")
    c.execute(LEGACY_FIXTURE)
    legacy_before = public_snapshot(c)
    c.close()

    # ---- W1-01/01b/02/03/04: apply, journal, counts, equivalence ----
    p = run_runner("w1t_target")
    t.add("W1-01", "DB-T-01: TC-0101…TC-0108 applied via the runner on a DB "
          "with a legacy public fixture; exit 0; SPEC §3.3 deferral recorded",
          (0, True, True),
          (p.returncode,
           "done: 8/8 migrations applied and journal-verified" in p.stdout,
           "deferred from TC-0101" in p.stdout))

    build_reference_db("w1t_ref", schema_sql, security_sql)
    tgt_c = admin("w1t_target")
    ref_c = admin("w1t_ref")

    journal = tgt_c.execute(
        "SELECT id, checksum FROM migration.schema_migrations ORDER BY id"
    ).fetchall()
    fc = file_checksums()
    t.add("W1-01b", "journal has exactly 8 rows carrying the file sha256s",
          sorted(fc.items()), sorted((r[0], r[1]) for r in journal))

    counts = {}
    for label, q in (
            ("tables", "SELECT count(*) FROM pg_tables WHERE schemaname='app'"),
            ("fk", "SELECT count(*) FROM pg_constraint c JOIN pg_namespace n "
                   "ON n.oid=c.connamespace WHERE n.nspname='app' AND c.contype='f'"),
            ("checks", "SELECT count(*) FROM pg_constraint c JOIN pg_namespace n "
                       "ON n.oid=c.connamespace WHERE n.nspname='app' AND c.contype='c'"),
            ("indexes", "SELECT count(*) FROM pg_indexes WHERE schemaname='app'"),
            ("triggers", "SELECT count(*) FROM pg_trigger t JOIN pg_class c "
                         "ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace "
                         "WHERE n.nspname='app' AND NOT t.tgisinternal"),
            ("policies", "SELECT count(*) FROM pg_policy p JOIN pg_class c "
                         "ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace "
                         "WHERE n.nspname='app'"),
            ("functions", "SELECT count(*) FROM pg_proc p JOIN pg_namespace n "
                          "ON n.oid=p.pronamespace WHERE n.nspname='app'")):
        counts[label] = (tgt_c.execute(q).fetchone()[0],
                         ref_c.execute(q).fetchone()[0])
    t.add("W1-02", "DB-T-01: object counts equal the reference-built schema "
          "(tables/fk/checks/indexes/triggers/policies/functions)",
          [(k, v[1]) for k, v in counts.items()],
          [(k, v[0]) for k, v in counts.items()])

    tgt_snap = snapshot(tgt_c)
    ref_snap = snapshot(ref_c)
    t.add("W1-03", "full catalog snapshot (13 sections) equals the "
          "reference-applied schema",
          snapshot_hash(ref_snap), snapshot_hash(tgt_snap))

    tbls = sorted(r[0] for r in tgt_c.execute(
        "SELECT table_name FROM information_schema.tables "
        "WHERE table_schema='app' AND table_type='BASE TABLE'").fetchall())
    t.add("W1-04", "BASE-01 analogue: exactly 59 tables", 59, len(tbls))
    t.add("W1-04b", "table set equals the physical reference list",
          EXPECTED_TABLES, tbls)

    # ---- W1-05/05b/05c: idempotent re-run + REPEAT ----
    j1 = tgt_c.execute("SELECT id, checksum, applied_at::text FROM "
                       "migration.schema_migrations ORDER BY id").fetchall()
    snap_before = snapshot_hash(tgt_snap)
    p = run_runner("w1t_target")
    j2 = tgt_c.execute("SELECT id, checksum, applied_at::text FROM "
                       "migration.schema_migrations ORDER BY id").fetchall()
    t.add("W1-05", "DB-T-06: re-run skips all 8 (nothing to apply) and the "
          "journal rows are untouched",
          (True, j1), ("nothing to apply" in p.stdout, j2))
    tgt_c.execute(security_sql)
    t.add("W1-05b", "REPEAT analogue: direct re-application of "
          "txcore_security.sql leaves the contract snapshot unchanged",
          snap_before, snapshot_hash(snapshot(tgt_c)))
    t.add("W1-05c", "DB-T-06: idempotent re-run leaves the snapshot unchanged",
          snap_before, snapshot_hash(snapshot(tgt_c)))

    # ---- W1-06: journal checksum tamper ----
    drop_create("w1t_cksum")
    run_runner("w1t_cksum")
    cc = admin("w1t_cksum")
    cc.execute("UPDATE migration.schema_migrations SET checksum=repeat('0',64) "
               "WHERE id='TC-0105'")
    cc.close()
    p = run_runner("w1t_cksum", expect_ok=False)
    cc = admin("w1t_cksum")
    still = cc.execute("SELECT count(*) FROM migration.schema_migrations"
                       ).fetchone()[0]
    cc.close()
    t.add("W1-06", "journal checksum tamper -> runner aborts fail-closed "
          "before applying anything; journal untouched",
          (1, True, 8), (p.returncode, "checksum mismatch" in p.stderr, still))

    # ---- W1-07: migration file tamper ----
    with tempfile.TemporaryDirectory() as td:
        mdir = os.path.join(td, "m")
        shutil.copytree(MIGRATIONS, mdir)
        open(os.path.join(mdir, "TC-0106-schema-E-integrations.sql"),
             "a").write("\n-- tampered\n")
        p = run_runner("w1t_cksum", migrations_dir=mdir, expect_ok=False)
    t.add("W1-07", "tampered migration FILE (changed checksum of an applied "
          "migration) -> runner stops",
          (1, True), (p.returncode, "checksum mismatch" in p.stderr))

    # ---- W1-08: journal gap ----
    drop_create("w1t_order")
    oc = admin("w1t_order")
    oc.execute("CREATE SCHEMA migration; CREATE TABLE migration.schema_migrations "
               "(id text PRIMARY KEY, name text, checksum text, applied_at timestamptz, "
               "applied_by text, duration_ms integer)")
    for mid in ("TC-0101", "TC-0102", "TC-0104"):
        # journal rows carry the REAL checksums: the gap must be the ONLY defect
        oc.execute("INSERT INTO migration.schema_migrations VALUES (%s,'x',%s,"
                   "now(),'postgres',1)", (mid, fc[mid]))
    oc.close()
    p = run_runner("w1t_order", expect_ok=False)
    t.add("W1-08", "DB-T-08: journal gap (0101,0102,0104) -> runner refuses "
          "before applying anything",
          (1, True), (p.returncode, "not an ordered prefix" in p.stderr))

    # ---- W1-09: unknown journal id ----
    drop_create("w1t_unknown")
    uc = admin("w1t_unknown")
    uc.execute("CREATE SCHEMA migration; CREATE TABLE migration.schema_migrations "
               "(id text PRIMARY KEY, name text, checksum text, applied_at timestamptz, "
               "applied_by text, duration_ms integer)")
    uc.execute("INSERT INTO migration.schema_migrations VALUES "
               "('TC-9999','x','" + "0" * 64 + "',now(),'postgres',1)")
    uc.close()
    p = run_runner("w1t_unknown", expect_ok=False)
    t.add("W1-09", "fail-closed: unknown journal id -> runner refuses",
          (1, True), (p.returncode, "unknown migration 'TC-9999'" in p.stderr))

    # ---- W1-10: interrupted application (SQL error mid-file) ----
    drop_create("w1t_int")
    with tempfile.TemporaryDirectory() as td:
        mdir = os.path.join(td, "m")
        shutil.copytree(MIGRATIONS, mdir)
        f = os.path.join(mdir, "TC-0105-schema-D-billing-ai.sql")
        body = open(f).read()
        marker = "-- ==== VERBATIM v1.5.1 SLICE END ===="
        broken = body.replace(
            marker, "CREATE TABLE app.w1_int_probe(i int);\n"
                    "THIS IS NOT VALID SQL;\n" + marker)
        open(f, "w").write(broken)
        p = run_runner("w1t_int", migrations_dir=mdir, expect_ok=False)
        ic = admin("w1t_int")
        rows = ic.execute("SELECT count(*) FROM migration.schema_migrations"
                          ).fetchone()[0]
        probe = ic.execute("SELECT to_regclass('app.w1_int_probe')").fetchone()[0]
        plans = ic.execute("SELECT to_regclass('app.plans')").fetchone()[0]
        ic.close()
        t.add("W1-10", "interrupted (SQL error mid-file): runner fails, journal "
              "keeps 4 rows, NO object of the failed migration survived",
              (1, 4, None, None), (p.returncode, rows, probe, plans))
    run_runner("w1t_int")
    ic = admin("w1t_int")
    ok_after = (ic.execute("SELECT count(*) FROM migration.schema_migrations"
                           ).fetchone()[0],
                snapshot_hash(snapshot(ic)) == snapshot_hash(ref_snap))
    ic.close()
    t.add("W1-10b", "clean re-run after the failed attempt completes and the "
          "final state equals the reference",
          (8, True), ok_after)

    # ---- W1-11: interrupted application (SIGKILL) ----
    drop_create("w1t_kill")
    with tempfile.TemporaryDirectory() as td:
        mdir = os.path.join(td, "m")
        shutil.copytree(MIGRATIONS, mdir)
        f = os.path.join(mdir, "TC-0105-schema-D-billing-ai.sql")
        body = open(f).read()
        marker = "-- ==== VERBATIM v1.5.1 SLICE END ===="
        slow = body.replace(marker, "SELECT pg_sleep(25);\n" + marker)
        open(f, "w").write(slow)
        proc = subprocess.Popen(
            [sys.executable, RUNNER, "--dsn", dsn("w1t_kill"),
             "--migrations", mdir],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=HERE)
        time.sleep(6)                      # 0101..0104 applied, 0105 sleeping
        proc.send_signal(signal.SIGKILL)
        proc.wait()
        # runbook recovery: the runner is dead; terminate EVERY backend still
        # connected to the target DB (they are all orphans of the killed
        # runner; pg_stat_activity.query does not expose pg_sleep inside a
        # multi-statement batch, so match by database, not by query text)
        kc = admin()
        kc.execute(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
            "WHERE datname='w1t_kill' AND pid <> pg_backend_pid()")
        time.sleep(1.0)
        kc.close()
        kc = admin("w1t_kill")
        rows = kc.execute("SELECT count(*) FROM migration.schema_migrations"
                          ).fetchone()[0]
        plans = kc.execute("SELECT to_regclass('app.plans')").fetchone()[0]
        locks = kc.execute(
            "SELECT count(*) FROM pg_locks WHERE locktype='advisory'"
        ).fetchone()[0]
        kc.close()
        t.add("W1-11", "SIGKILL mid-migration: the server rolled the "
              "transaction back (4 journal rows, no TC-0105 objects), no "
              "advisory lock leaked after the orphan backend was terminated",
              (4, None, 0), (rows, plans, locks))
    run_runner("w1t_kill")
    kc = admin("w1t_kill")
    ok_after = (kc.execute("SELECT count(*) FROM migration.schema_migrations"
                           ).fetchone()[0],
                snapshot_hash(snapshot(kc)) == snapshot_hash(ref_snap),
                kc.execute("SELECT count(*) FROM pg_locks WHERE "
                           "locktype='advisory'").fetchone()[0])
    kc.close()
    t.add("W1-11b", "after SIGKILL a clean re-run completes, final == "
          "reference, no advisory locks leaked",
          (8, True, 0), ok_after)

    # ---- W1-12: two concurrent runners ----
    drop_create("w1t_conc")
    procs = [subprocess.Popen(
        [sys.executable, RUNNER, "--dsn", dsn("w1t_conc"),
         "--migrations", MIGRATIONS],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, cwd=HERE)
        for _ in range(2)]
    outs = [pr.communicate(timeout=900) for pr in procs]
    rcs = [pr.returncode for pr in procs]
    cc2 = admin("w1t_conc")
    conc_state = (cc2.execute("SELECT count(*) FROM migration.schema_migrations"
                             ).fetchone()[0],
                  snapshot_hash(snapshot(cc2)) == snapshot_hash(ref_snap),
                  cc2.execute("SELECT count(*) FROM pg_locks WHERE "
                              "locktype='advisory'").fetchone()[0])
    cc2.close()
    t.add("W1-12", "two concurrent runners: both exit 0, exactly 8 journal "
          "rows (no double-apply), final == reference, no leaked locks",
          ((0, 0), 8, True, 0), (tuple(rcs),) + conc_state)

    # ---- W1-13: stuck advisory lock ----
    drop_create("w1t_stuck")
    holder = admin("w1t_stuck")
    holder.execute("SELECT pg_advisory_lock(730517342021)")
    p = subprocess.run(
        [sys.executable, RUNNER, "--dsn", dsn("w1t_stuck"),
         "--migrations", MIGRATIONS],
        capture_output=True, text=True, timeout=300, cwd=HERE,
        env=dict(os.environ,
                 TX_MIGRATE_LOCK_ATTEMPTS="2", TX_MIGRATE_LOCK_SLEEP="1"))
    holder.execute("SELECT pg_advisory_unlock(730517342021)")
    holder.close()
    sc = admin("w1t_stuck")
    stuck_rows = sc.execute(
        "SELECT count(*) FROM information_schema.tables WHERE "
        "table_schema='migration' AND table_name='schema_migrations'"
    ).fetchone()[0]
    sc.close()
    t.add("W1-13", "stuck advisory lock: runner aborts after bounded retries "
          "with nothing applied (no journal table at all)",
          (1, 0, True), (p.returncode, stuck_rows,
                         "holds the advisory lock" in p.stderr))
    run_runner("w1t_stuck")
    sc = admin("w1t_stuck")
    t.add("W1-13b", "after the lock is released the runner completes",
          (0, 8), (0, sc.execute("SELECT count(*) FROM "
                                 "migration.schema_migrations").fetchone()[0]))
    sc.close()

    # ---- W1-14…17: runtime negatives on the migration-built DB ----
    c = tgt_c
    c.execute("SET SESSION AUTHORIZATION app_login")
    ddl = sql_err(c, "CREATE TABLE app.w1_probe(i int)")
    setrole = sql_err(c, "SET ROLE aiws_migrator")
    journal_read = sql_err(c, "SELECT count(*) FROM migration.schema_migrations")
    c.execute("RESET SESSION AUTHORIZATION")
    t.add("W1-14", "runtime DDL / SET ROLE migrator / journal read denied for "
          "app_login (MIGRATION contract)",
          [("err", "42501"), ("err", "42501"), ("err", "42501")],
          [ddl, setrole, journal_read])

    c.execute("SET SESSION AUTHORIZATION app_login")
    no_ctx = c.execute("SELECT count(*) FROM app.contacts").fetchone()[0]
    c.execute("SELECT set_config('app.tenant_id', "
              "'00000000-0000-0000-0000-000000000001', false)")
    spoof = c.execute("SELECT count(*) FROM app.contacts").fetchone()[0]
    c.execute("SET row_security = off")
    rowsec = sql_err(c, "SELECT count(*) FROM app.contacts")
    c.execute("SET row_security = on")
    c.execute("RESET SESSION AUTHORIZATION")
    t.add("W1-15", "RLS fail-closed: no context => 0 rows; GUC spoof => 0 "
          "rows; row_security=off => 42501 on the query",
          (0, 0, ("err", "42501")), (no_ctx, spoof, rowsec))

    c.execute("SET SESSION AUTHORIZATION app_login")
    keys = sql_err(c, "SELECT count(*) FROM app.actor_context_keys")
    nonces = sql_err(c, "SELECT count(*) FROM app.actor_context_nonces")
    sess_w = sql_err(c, "UPDATE app.actor_sessions SET scope='tenant'")
    c.execute("RESET SESSION AUTHORIZATION")
    c.execute("SET SESSION AUTHORIZATION op_login")
    keys_op = sql_err(c, "SELECT count(*) FROM app.actor_context_keys")
    c.execute("RESET SESSION AUTHORIZATION")
    t.add("W1-16", "GROUP J: actor_context_keys / actor_context_nonces "
          "ACL-deny-all for app_login; actor_sessions not writable; for "
          "op_login the blanket SELECT grant exists BY DESIGN (v1.5.1 §6) but "
          "FORCE RLS returns 0 rows (deny-all, fail closed)",
          [("err", "42501"), ("err", "42501"), ("err", "42501"),
           ("ok", [(0,)])],
          [keys, nonces, sess_w, keys_op])

    priv = {}
    # NOTE: aiws_operator deliberately keeps the blanket SELECT grant
    # (v1.5.1 §6) — its GROUP-J access is denied by FORCE RLS (no policies),
    # not by grants; therefore the unwanted-grant inventory checks only the
    # roles the contract keeps grant-free on these surfaces.
    for tbl in ("actor_context_keys", "actor_context_nonces"):
        priv[tbl] = c.execute(
            "SELECT count(*) FROM information_schema.role_table_grants "
            "WHERE table_schema='app' AND table_name=%s AND grantee IN "
            "('aiws_app','aiws_grant_admin')", (tbl,)).fetchone()[0]
    for tbl, col in (("audit_events", "UPDATE"), ("ai_usage_ledger", "UPDATE"),
                     ("invoice_status_history", "UPDATE"),
                     ("recovery_log", "UPDATE"),
                     ("operation_receipts", "UPDATE"), ("operations", "DELETE"),
                     ("users", "DELETE"), ("tenants", "UPDATE")):
        priv[f"{tbl}:{col}"] = c.execute(
            "SELECT count(*) FROM information_schema.role_table_grants "
            "WHERE table_schema='app' AND table_name=%s AND grantee='aiws_app' "
            "AND privilege_type=%s", (tbl, col)).fetchone()[0]
    t.add("W1-17", "no unwanted GRANTs on the critical surfaces (all 0)",
          {k: 0 for k in priv}, priv)

    settings = role_settings(tgt_c).get("aiws_app", [])
    t.add("W1-18", "SPEC §3.3: aiws_app role timeouts are exactly 5s/2s/30s",
          sorted(["statement_timeout=5s", "lock_timeout=2s",
                  "idle_in_transaction_session_timeout=30s"]),
          sorted(settings))

    # ---- W1-19: non-transactional refusal ----
    with tempfile.TemporaryDirectory() as td:
        mdir = os.path.join(td, "m")
        shutil.copytree(MIGRATIONS, mdir)
        open(os.path.join(mdir, "TC-0106-schema-E-integrations.sql"),
             "a").write("\nCREATE INDEX CONCURRENTLY w1_bad_idx "
                        "ON app.secret_references (tenant_id);\n")
        p = run_runner("w1t_cksum", migrations_dir=mdir, expect_ok=False)
    t.add("W1-19", "runner refuses a migration containing CREATE INDEX "
          "CONCURRENTLY (non-transactional)",
          (1, True), (p.returncode, "non-transactional" in p.stderr))

    # ---- W1-20: DB-T-03/04 FK / composite ownership / CHECK ----
    c = tgt_c
    tenant_a, tenant_b, ws_a = (str(uuid.uuid4()) for _ in range(3))
    c.execute("INSERT INTO app.tenants (id, name, slug) VALUES (%s,'A','a')",
              (tenant_a,))
    c.execute("INSERT INTO app.tenants (id, name, slug) VALUES (%s,'B','b')",
              (tenant_b,))
    c.execute("INSERT INTO app.workspaces (id, tenant_id, name, slug) "
              "VALUES (%s,%s,'WS-A','ws-a')", (ws_a, tenant_a))
    fk_ws = sql_err(c, "INSERT INTO app.workspaces (id, tenant_id, name, slug) "
                   "VALUES (gen_random_uuid(), gen_random_uuid(), 'X', 'x')")
    with c.cursor() as cur:
        try:
            cur.execute("INSERT INTO app.contacts (tenant_id, workspace_id, name, email) "
                         "VALUES (%s, %s, 'cross', 'x@y.z')", (tenant_b, ws_a))
            cross = ("ok", None)
        except psycopg.Error as e:
            c.rollback()
            cross = ("err", e.sqlstate)
    with c.cursor() as cur:
        try:
            cur.execute("INSERT INTO app.operations (operation_id, tenant_id, "
                         "command_namespace, idempotency_key, request_hash, status) "
                         "VALUES (gen_random_uuid(), %s, 'crm', 'k1', "
                         "decode(repeat('ab',16),'hex'), 'bogus')", (tenant_a,))
            chk = ("ok", None)
        except psycopg.Error as e:
            c.rollback()
            chk = ("err", e.sqlstate)
    t.add("W1-20", "DB-T-03/04: FK violation (23503), composite ownership FK "
          "cross-tenant (23503), CHECK violation (23514)",
          [("err", "23503"), ("err", "23503"), ("err", "23514")],
          [fk_ws, cross, chk])
    c.execute("DELETE FROM app.tenants WHERE id IN (%s, %s)",
              (tenant_a, tenant_b))

    # ---- W1-21: RLS ENABLE+FORCE on all 59 ----
    rls = c.execute(
        "SELECT count(*) FROM pg_class cc JOIN pg_namespace n ON "
        "n.oid=cc.relnamespace WHERE n.nspname='app' AND cc.relkind='r' AND "
        "cc.relrowsecurity AND cc.relforcerowsecurity").fetchone()[0]
    t.add("W1-21", "RLS ENABLE+FORCE on all 59 tables", 59, rls)

    # ---- W1-22: drift determinism / detection / remediation (R1 model:
    # the reference is built on the ISOLATED reference cluster; the target
    # is inspected strictly read-only — no healing side effects) ----
    h_once = snapshot_hash(snapshot(tgt_c))
    h_twice = snapshot_hash(snapshot(tgt_c))
    t.add("W1-22", "security snapshot is deterministic (two consecutive "
          "reads identical)", True, h_once == h_twice)

    def drift_run():
        return subprocess.run([sys.executable, DRIFT,
                                "--target", dsn("w1t_target"),
                                "--build-reference",
                                "--reference-admin-dsn", REF_ADMIN_DSN],
                               capture_output=True, text=True, timeout=900,
                               cwd=HERE)

    def ref_leftovers():
        c = psycopg.connect(REF_ADMIN_DSN, autocommit=True)
        try:
            return c.execute("SELECT count(*) FROM pg_database "
                             "WHERE datname LIKE 'w1drift%'").fetchone()[0]
        finally:
            c.close()

    d1 = drift_run()
    t.add("W1-22b", "drift-check PASSes on the clean migration-built DB "
          "(reference built on the isolated reference cluster, nothing "
          "left behind there)",
          (0, True, 0),
          (d1.returncode, "PASS — 0 contract difference" in d1.stdout,
           ref_leftovers()))

    tgt_c.execute("GRANT UPDATE ON app.tenants TO aiws_app")
    tgt_c.execute("ALTER TABLE app.leads NO FORCE ROW LEVEL SECURITY")
    tgt_c.execute("DROP POLICY tm_read ON app.tenant_memberships")
    d2 = drift_run()
    detected = ("FAIL" in d2.stdout
                and "GRANT/REVOKE on tables" in d2.stdout
                and "RLS ENABLE+FORCE" in d2.stdout
                and "RLS policies" in d2.stdout)
    t.add("W1-22c", "drift-check FAILs on seeded DB-level drift (extra grant, "
          "NO FORCE RLS, dropped policy) with categorized diagnostics",
          (1, True), (d2.returncode, detected))
    # R1: the reference is built on a SEPARATE cluster, so the drift-check
    # can no longer (and must not) heal cluster-level role drift as a side
    # effect — the target is read-only; the check only DETECTS the drift,
    # remediation stays an explicit runbook decision (W1-22d).
    tgt_c.execute("ALTER ROLE op2_login WITH CREATEROLE")
    d2b = drift_run()
    still_drifted = tgt_c.execute(
        "SELECT rolcreaterole FROM pg_roles WHERE rolname='op2_login'"
    ).fetchone()[0]
    detected_role_drift = ("FAIL" in d2b.stdout
                           and "role attributes" in d2b.stdout)
    t.add("W1-22c2", "cluster role drift (op2_login CREATEROLE): DETECTED "
          "with role-attribute diagnostics (exit 1) and NOT auto-healed — "
          "the target cluster is untouched by the check (role still has "
          "CREATEROLE after the run)",
          (1, True, True, 0),
          (d2b.returncode, detected_role_drift, still_drifted,
           ref_leftovers()))
    tgt_c.execute(security_sql)          # runbook remediation path
    d3 = drift_run()
    t.add("W1-22d", "REPEAT-02/03 analogue: re-applying the security SQL "
          "repairs the drift; snapshot matches the reference again",
          (0, True, snapshot_hash(ref_snap)),
          (d3.returncode, "PASS — 0 contract difference" in d3.stdout,
           snapshot_hash(snapshot(tgt_c))))

    # ---- W1-23: rollback rehearsal ----
    server_major = t.pg_version.split()[1].split(".")[0]   # "PostgreSQL 17.12 …"
    pgdump = find_binary("pg_dump", "TX_PG_DUMP", prefer_major=server_major)
    psqlbin = find_binary("psql", "TX_PSQL", prefer_major=server_major)

    def dump(dbname, path):
        subprocess.run([pgdump, "--inserts", "-f", path, dsn(dbname)],
                       check=True)

    def restore(dbname, path):
        drop_create(dbname)
        subprocess.run([psqlbin, "-v", "ON_ERROR_STOP=1", "-q", "-d",
                        dsn(dbname), "-f", path], check=True,
                       stdout=subprocess.DEVNULL)

    # 1. pre-migration state (legacy fixture only) + its backup
    drop_create("w1t_rb_pre")
    pc = admin("w1t_rb_pre")
    pc.execute(LEGACY_FIXTURE)
    pc.close()
    pre_dump = os.path.join(tempfile.gettempdir(), "w1_pre_migration.sql")
    dump("w1t_rb_pre", pre_dump)

    # 2. phase-01 snapshot: TC-0101…TC-0107 applied (the runner's journal
    #    shape reproduced: same statements + same journal rows)
    drop_create("w1t_rb_phase1")
    pc = admin("w1t_rb_phase1")
    pc.execute(LEGACY_FIXTURE)
    for mid in sorted(fc):
        if mid == "TC-0108":
            continue
        fname = next(f for f in os.listdir(MIGRATIONS)
                     if migration_id(f) == mid)
        pc.execute(open(os.path.join(MIGRATIONS, fname)).read())
        pc.execute("INSERT INTO migration.schema_migrations "
                   "(id, name, checksum, applied_at, applied_by, duration_ms) "
                   "VALUES (%s, %s, %s, now(), session_user, 1)",
                   (mid, fname.split("-", 2)[2][:-4], fc[mid]))
    pc.close()
    phase1_dump = os.path.join(tempfile.gettempdir(), "w1_phase01_snapshot.sql")
    dump("w1t_rb_phase1", phase1_dump)

    # 3. rehearsal: legacy fixture + full TC-0101…TC-0108 apply
    drop_create("w1t_rb_full")
    rc = admin("w1t_rb_full")
    rc.execute(LEGACY_FIXTURE)
    rc.close()
    run_runner("w1t_rb_full")

    # 3a. TC-0108 rollback = restore the phase-01 snapshot (documented path)
    restore("w1t_rb_after8", phase1_dump)
    a8 = admin("w1t_rb_after8")
    p1 = admin("w1t_rb_phase1")
    snap_a8, snap_p1 = snapshot(a8), snapshot(p1)
    sections = ("tables", "columns", "constraints", "indexes", "triggers",
                "functions", "extensions", "policies")
    same_p1 = all(json.dumps(snap_p1[s], sort_keys=True, default=str) ==
                  json.dumps(snap_a8[s], sort_keys=True, default=str)
                  for s in sections)
    j_after8 = a8.execute("SELECT count(*) FROM migration.schema_migrations"
                         ).fetchone()[0]
    legacy_after8 = public_snapshot(a8)
    a8.close()
    p1.close()
    t.add("W1-23", "rollback rehearsal: restoring the phase-01 snapshot "
          "reproduces the pre-TC-0108 state (object sections + 7 journal "
          "rows + legacy public intact)",
          (True, 7, legacy_before), (same_p1, j_after8, legacy_after8))

    # 3b. TC-0101…TC-0107 rollback = DROP schemas (objects are empty)
    fc2 = admin("w1t_rb_full")
    legacy_full_before_drop = public_snapshot(fc2)
    fc2.execute("DROP SCHEMA app CASCADE")
    fc2.execute("DROP SCHEMA migration CASCADE")
    no_app = fc2.execute("SELECT count(*) FROM pg_namespace WHERE nspname "
                         "IN ('app','migration')").fetchone()[0]
    legacy_after = public_snapshot(fc2)
    fc2.close()
    t.add("W1-23b", "DROP of the TC-0101…TC-0107 objects removes app+migration "
          "and never touches legacy public data",
          (legacy_full_before_drop, 0, legacy_full_before_drop),
          (legacy_after, no_app, legacy_before))

    # 3c. full pre-migration backup restores the original state
    restore("w1t_rb_restored", pre_dump)
    rstr = admin("w1t_rb_restored")
    legacy_restored = public_snapshot(rstr)
    rstr.close()
    t.add("W1-23c", "pre-migration backup restores the original legacy state",
          legacy_before, legacy_restored)

    # 3d. cluster-level TC-0108 footprint (the aiws_* and LOGIN roles) is
    # removable once no database references them: drop every test DB first
    tgt_c.close()
    ref_c.close()
    adm = admin()
    for db in ("w1t_target", "w1t_ref", "w1t_cksum", "w1t_order", "w1t_unknown",
               "w1t_int", "w1t_kill", "w1t_conc", "w1t_stuck", "w1t_rb_pre",
               "w1t_rb_phase1", "w1t_rb_full", "w1t_rb_after8",
               "w1t_rb_restored"):
        adm.execute(f"DROP DATABASE IF EXISTS {db} WITH (FORCE)")
    for role in LOGIN_ROLES + FUNCTIONAL_ROLES:
        adm.execute(f"DROP ROLE IF EXISTS {role}")
    roles_left = adm.execute(
        "SELECT count(*) FROM pg_roles WHERE rolname = ANY(%s)",
        (LOGIN_ROLES + FUNCTIONAL_ROLES,)).fetchone()[0]
    t.add("W1-23d", "cluster role cleanup: after the DBs are dropped, all "
          "aiws_* functional and LOGIN roles can be removed (TC-0108 "
          "footprint fully reversible)", 0, roles_left)

    # ---- W1-24: session/lock hygiene ----
    stray = adm.execute(
        "SELECT count(*) FROM pg_stat_activity WHERE datname LIKE 'w1t_%' "
        "AND pid <> pg_backend_pid()").fetchone()[0]
    adm.close()
    t.add("W1-24", "no leftover runner sessions on test databases", 0, stray)

    print(f"\nW-1 suite: {t.passed} PASS / {t.failed} FAIL of {len(t.rows)}")
    for line in t.log:
        print(line)
    if t.failed:
        print("\n==== FAILURES ====")
        for r in t.rows:
            if not r["pass_"]:
                print(f"{r['id']}: {r['desc']}\n  expected={r['expected']}\n"
                      f"  actual={r['actual']}")
    else:
        print("\nALL W-1 TESTS PASSED")
    return 1 if t.failed else 0


if __name__ == "__main__":
    sys.exit(main())
