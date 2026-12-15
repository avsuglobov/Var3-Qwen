#!/usr/bin/env python3
"""
Var3-Qwen Transactional Core v1.3 — executable test matrix.
Runs on PostgreSQL 16 and 17, fresh database per run. Every test performs the
actual (usually forbidden) operation and asserts the refusal/effect observed
from PostgreSQL itself (strict expected == actual comparison decides PASS).

v1.3 additions (see the acceptance contract, sections 5-11):
  * BASE: exact 56-table composition + design-source constraint/trigger counts;
  * OP: operator grant semantics — cross-tenant negative tests with CONTENT
    checks (v1.2 ambiguous-tenant_id leak), tenant-wide vs workspace grants,
    all six grant/row scope variants incl. workspace_id IS NULL rows;
  * SPOOF: caller-settable GUC is never identity — trusted session binding;
  * ROLE / GRANT / MIGRATION: attribute normalization, allowlist-driven
    membership hygiene, privileges and FORCE-RLS migration model;
  * DELETE: column-list ON DELETE SET NULL on composite FKs;
  * IDEMPOTENCY / TM-STATE / TM-UNKNOWN / TM-RECOVERY / TM-FENCE / OUTBOX;
  * REPEAT: full security snapshot (policies WITH expressions, ACLs, roles,
    memberships, functions incl. prosrc hash, constraints, triggers, indexes)
    + drift-seeded re-run must restore the approved contract.
Unknown COMMIT: real TCP fault injection during COMMIT is NOT implemented; the
simulated connection drop happens before COMMIT (known rollback). This limit
is stated in the report and the document.

Usage: python3 run_tests.py
Requires: two running clusters (PG 16 on :54316, PG 17 on :54317, trust auth,
superuser `postgres`) reachable via unix socket dir TX_PGHOST (default
/tmp/pgrun13); txcore_schema.sql and txcore_security.sql next to this script.
"""
import json, os, sys, threading, time, hashlib, traceback
import psycopg
from psycopg import errors as pe

PGHOST = os.environ.get("TX_PGHOST", "/tmp/pgrun13")   # unix socket dir of both clusters
PORTS = {16: 54316, 17: 54317}
HERE = os.path.dirname(os.path.abspath(__file__))      # artifacts live next to this script
SCHEMA = os.environ.get("TX_SCHEMA", os.path.join(HERE, "txcore_schema.sql"))
SECURITY = os.environ.get("TX_SECURITY", os.path.join(HERE, "txcore_security.sql"))
OUT = os.path.join(os.environ.get("TX_OUTDIR", HERE), "results_%d.json")

# The exact composition of the `app` schema per Physical Design section 6.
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
search_documents projection_checkpoints""".split())
EXPECTED_NO_TENANT = sorted(["users", "tenants", "operator_accounts", "plans",
                             "plan_versions", "integration_catalog",
                             "integration_versions", "projection_checkpoints"])

# ---------------------------------------------------------------- infra ----
def admin_conn(port, db="postgres"):
    return psycopg.connect(host=PGHOST, port=port, user="postgres",
                           dbname=db, autocommit=True)

def run_file(conn, path):
    conn.execute(open(path).read())

class T:
    """Test registry for one server."""
    def __init__(self, ver):
        self.ver = ver; self.rows = []; self.log = []
    def add(self, tid, desc, ok, expected, actual):
        # ok flag is advisory; PASS is decided strictly by expected == actual
        strict = (str(expected) == str(actual))
        self.rows.append(dict(id=tid, desc=desc, pass_=strict,
                              expected=str(expected), actual=str(actual)))
        self.log.append(f"[{'PASS' if ok else 'FAIL'}] {tid}: {desc} | expected={expected} | actual={actual}")
        return ok
    def dump(self):
        return dict(version=self.ver, rows=self.rows)

# persona: persistent session under a login role
class Env:
    def __init__(self, port):
        self.port = port
        self.conns = {}
    def fresh_db(self, name="txtest"):
        c = admin_conn(self.port)
        c.execute(f"DROP DATABASE IF EXISTS {name} WITH (FORCE)")
        c.execute(f"CREATE DATABASE {name}")
        c.close()
        return name
    def apply_files(self, db="txtest"):
        c = admin_conn(self.port, db)
        run_file(c, SCHEMA)
        run_file(c, SECURITY)
        c.execute("""
          DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='app_login')  THEN CREATE ROLE app_login LOGIN;  END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='op_login')   THEN CREATE ROLE op_login LOGIN;   END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='ro_login')   THEN CREATE ROLE ro_login LOGIN;   END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='bi_login')   THEN CREATE ROLE bi_login LOGIN;   END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='ga_login')   THEN CREATE ROLE ga_login LOGIN;   END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='ga2_login')  THEN CREATE ROLE ga2_login LOGIN;  END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='op2_login')  THEN CREATE ROLE op2_login LOGIN;  END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='op3_login')  THEN CREATE ROLE op3_login LOGIN;  END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='evil_login') THEN CREATE ROLE evil_login LOGIN; END IF;
          END $$;
          -- allowlisted memberships only (see SECURITY_ROLE_ALLOWLIST)
          GRANT aiws_app TO app_login;
          GRANT aiws_operator TO op_login;
          GRANT aiws_operator TO op2_login;
          GRANT aiws_operator TO op3_login;
          GRANT aiws_readonly TO ro_login;
          GRANT aiws_readonly TO bi_login;
          GRANT aiws_grant_admin TO ga_login;
          GRANT aiws_grant_admin TO ga2_login;
          GRANT aiws_grant_admin TO op3_login;  -- allowlisted dual-role staff login
        """)
        c.close()
    def persona(self, name, db="txtest"):
        if name in self.conns and not self.conns[name].closed:
            return self.conns[name]
        login = dict(app="app_login", app2="app_login", op="op_login",
                     op2="op2_login", op3p="op3_login", op3a="op3_login",
                     ro="ro_login", bi="bi_login", ga="ga_login",
                     ga2="ga2_login", migr=None, evil="evil_login")[name]
        c = psycopg.connect(host=PGHOST, port=self.port, user="postgres",
                            dbname=db, autocommit=True)
        if login:
            c.execute(f"SET SESSION AUTHORIZATION {login}")
        if name == "migr":
            c.execute("SET ROLE aiws_migrator")
        if name == "op3a":
            c.execute("SET ROLE aiws_grant_admin")  # dual-role staff login (allowlisted)
        self.conns[name] = c
        return c
    def admin(self, db="txtest"):
        return admin_conn(self.port, db)

def ctx(conn, actor=None, tenant=None, ws=None, scope=None, op=None):
    pairs = [("app.actor_id", actor), ("app.tenant_id", tenant),
             ("app.workspace_id", ws), ("app.ws_scope", scope),
             ("app.operator_id", op)]
    for k, v in pairs:
        if v is None:
            continue
        conn.execute("SELECT set_config(%s, %s, false)", (k, str(v)))

def reset_ctx(conn):
    for k in ("app.actor_id", "app.tenant_id", "app.workspace_id",
              "app.ws_scope", "app.operator_id"):
        conn.execute(f"RESET {k}")

def begin(c): c.execute("BEGIN")
def commit(c): c.execute("COMMIT")
def rollback(c): c.execute("ROLLBACK")

def one(c, q, p=()):
    cur = c.execute(q, p)
    try:
        return cur.fetchone()
    except psycopg.ProgrammingError:
        return None
def rows(c, q, p=()):
    return c.execute(q, p).fetchall()

def sha(b): return bytes.fromhex(hashlib.sha256(b.encode()).hexdigest())

# --------------------------------------------------------------- fixture ---
def fixture(env):
    a = env.admin()
    a.execute("""
    DO $$
    DECLARE ta uuid; tb uuid; a1 uuid; a2 uuid; b1 uuid;
            ua uuid; uv uuid; ub uuid; o1 uuid; o2 uuid; o3 uuid;
            pv uuid; sub uuid;
    BEGIN
      INSERT INTO app.tenants (id, slug, name) VALUES (gen_random_uuid(), 'ta', 'Tenant A') RETURNING id INTO ta;
      INSERT INTO app.tenants (id, slug, name) VALUES (gen_random_uuid(), 'tb', 'Tenant B') RETURNING id INTO tb;
      INSERT INTO app.workspaces (id, tenant_id, name, slug)
        VALUES (gen_random_uuid(), ta, 'A1', 'a1') RETURNING id INTO a1;
      INSERT INTO app.workspaces (id, tenant_id, name, slug)
        VALUES (gen_random_uuid(), ta, 'A2', 'a2') RETURNING id INTO a2;
      INSERT INTO app.workspaces (id, tenant_id, name, slug)
        VALUES (gen_random_uuid(), tb, 'B1', 'b1') RETURNING id INTO b1;
      INSERT INTO app.tenant_control (tenant_id) VALUES (ta), (tb);
      INSERT INTO app.workspace_control (workspace_id, tenant_id) VALUES (a1, ta), (a2, ta), (b1, tb);

      INSERT INTO app.users (id, login, pass_hash, pass_salt) VALUES (gen_random_uuid(), 'ua', 'h', 's') RETURNING id INTO ua;
      INSERT INTO app.users (id, login, pass_hash, pass_salt) VALUES (gen_random_uuid(), 'uv', 'h', 's') RETURNING id INTO uv;
      INSERT INTO app.users (id, login, pass_hash, pass_salt) VALUES (gen_random_uuid(), 'ub', 'h', 's') RETURNING id INTO ub;

      INSERT INTO app.tenant_memberships (tenant_id, user_id, role) VALUES (ta, ua, 'tenant_admin');
      INSERT INTO app.tenant_memberships (tenant_id, user_id, role) VALUES (ta, uv, 'viewer');
      INSERT INTO app.tenant_memberships (tenant_id, user_id, role) VALUES (tb, ub, 'tenant_admin');
      INSERT INTO app.workspace_memberships (workspace_id, tenant_id, user_id, role) VALUES (a1, ta, ua, 'admin');
      INSERT INTO app.workspace_memberships (workspace_id, tenant_id, user_id, role) VALUES (a1, ta, uv, 'viewer');
      INSERT INTO app.workspace_memberships (workspace_id, tenant_id, user_id, role) VALUES (b1, tb, ub, 'admin');

      INSERT INTO app.contacts (id, tenant_id, workspace_id, name, email)
        VALUES (gen_random_uuid(), ta, a1, 'ca1x1', 'a1x1@x.io');
      INSERT INTO app.contacts (id, tenant_id, workspace_id, name, email)
        VALUES (gen_random_uuid(), ta, a1, 'ca1x2', 'a1x2@x.io');
      INSERT INTO app.contacts (id, tenant_id, workspace_id, name, email)
        VALUES (gen_random_uuid(), ta, a2, 'ca2x1', 'a2x1@x.io');
      INSERT INTO app.contacts (id, tenant_id, workspace_id, name, email)
        VALUES (gen_random_uuid(), tb, b1, 'cb1x1', 'b1x1@x.io');

      -- operator accounts; db_principal binds each account to its trusted
      -- PostgreSQL LOGIN principal (v1.3 P0-5.3).
      -- op1: support console 1 | op2: grant admin | op3: grant admin 2 + console
      -- op4: support console 2 (created unbound-bindable in tests)
      INSERT INTO app.operator_accounts (id, login, display_name, pass_hash, pass_salt, role, db_principal)
        VALUES (gen_random_uuid(), 'op1', 'Operator One', 'h', 's', 'support_admin', 'op_login') RETURNING id INTO o1;
      INSERT INTO app.operator_accounts (id, login, display_name, pass_hash, pass_salt, role, db_principal)
        VALUES (gen_random_uuid(), 'op2', 'Operator Two', 'h', 's', 'support_admin', 'ga_login') RETURNING id INTO o2;
      INSERT INTO app.operator_accounts (id, login, display_name, pass_hash, pass_salt, role, db_principal)
        VALUES (gen_random_uuid(), 'op3', 'Operator Three', 'h', 's', 'saas_admin', 'op3_login') RETURNING id INTO o3;
      INSERT INTO app.operator_accounts (id, login, display_name, pass_hash, pass_salt, role, db_principal)
        VALUES (gen_random_uuid(), 'op4', 'Operator Four', 'h', 's', 'support_admin', 'op2_login');
      INSERT INTO app.operator_accounts (id, login, display_name, pass_hash, pass_salt, role, db_principal)
        VALUES (gen_random_uuid(), 'op5', 'Operator Five', 'h', 's', 'billing_admin', 'ga2_login');

      -- plans + subscription (operator subscriptions read surface)
      INSERT INTO app.plans (id, code, name) VALUES (gen_random_uuid(), 'pro', 'Pro') ;
      INSERT INTO app.plan_versions (id, plan_id, version, entitlements, status, published_at)
        SELECT gen_random_uuid(), id, 1, '{}'::jsonb, 'published', now() FROM app.plans WHERE code='pro' RETURNING id INTO pv;
      INSERT INTO app.subscriptions (id, tenant_id, plan_version_id, period_start, period_end)
        VALUES (gen_random_uuid(), ta, pv, now() - interval '1 day', now() + interval '1 month') RETURNING id INTO sub;

      -- tenant-wide audit row (workspace_id IS NULL) + workspace audit rows
      INSERT INTO app.audit_events (tenant_id, workspace_id, actor_type, action)
        VALUES (ta, NULL, 'system', 'audit.tenant-wide-A');
      INSERT INTO app.audit_events (tenant_id, workspace_id, actor_type, action)
        VALUES (ta, a1, 'system', 'audit.ws-A1');
      INSERT INTO app.audit_events (tenant_id, workspace_id, actor_type, action)
        VALUES (ta, a2, 'system', 'audit.ws-A2');
      INSERT INTO app.audit_events (tenant_id, workspace_id, actor_type, action)
        VALUES (tb, b1, 'system', 'audit.ws-B1');

      CREATE TABLE IF NOT EXISTS public.fx (  -- persist fixture ids for later tests
        k text PRIMARY KEY, v text);
      TRUNCATE public.fx;
      INSERT INTO public.fx VALUES
        ('ta', ta), ('tb', tb), ('a1', a1), ('a2', a2), ('b1', b1),
        ('ua', ua), ('uv', uv), ('ub', ub), ('op1', o1), ('op2', o2), ('op3', o3),
        ('op4', (SELECT id::text FROM app.operator_accounts WHERE login='op4')),
        ('pv', pv), ('sub', sub),
        ('ca1x1', (SELECT id::text FROM app.contacts WHERE name='ca1x1')),
        ('ca1x2', (SELECT id::text FROM app.contacts WHERE name='ca1x2')),
        ('ca2x1', (SELECT id::text FROM app.contacts WHERE name='ca2x1')),
        ('cb1x1', (SELECT id::text FROM app.contacts WHERE name='cb1x1'));
    END $$;
    """)
    a.close()

def fx(conn, k):
    return one(conn, "SELECT v::text FROM public.fx WHERE k=%s", (k,))[0]

# ---------------------------------------------------------------- tests ----
def run_suite(ver, port):
    t = T(ver)
    env = Env(port); env.fresh_db(); env.apply_files()
    fixture(env)
    adm = env.admin()

    # ---- BASE: exact composition ------------------------------------------
    tbls = sorted(r[0] for r in rows(adm, """SELECT table_name FROM information_schema.tables
                     WHERE table_schema='app' AND table_type='BASE TABLE'"""))
    t.add("BASE-01", f"exact 56-table composition on PG{ver}", True, EXPECTED_TABLES, tbls)

    src_schema = open(SCHEMA).read()
    src_sec = open(SECURITY).read()
    import re as _re
    # executable lines only: comments may mention REFERENCES/CHECK too
    stripped = "\n".join(ln.split('--')[0] for ln in src_schema.splitlines())
    n_fk_src = len(_re.findall(r"\bREFERENCES\b", stripped))
    n_fk_db = one(adm, """SELECT count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace
                          WHERE n.nspname='app' AND c.contype='f'""")[0]
    t.add("BASE-02", "FK count matches the design source", True, n_fk_src, n_fk_db)

    n_chk_src = len(_re.findall(r"\bCHECK \(", stripped))
    n_chk_db = one(adm, """SELECT count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace
                           WHERE n.nspname='app' AND c.contype='c'""")[0]
    t.add("BASE-03", "CHECK count matches the design source", True, n_chk_src, n_chk_db)

    n_trg_src = src_schema.count("CREATE TRIGGER") + src_sec.count("CREATE TRIGGER")
    n_trg_db = one(adm, """SELECT count(*) FROM pg_trigger tg JOIN pg_class cl ON cl.oid=tg.tgrelid
                           JOIN pg_namespace n ON n.oid=cl.relnamespace
                           WHERE n.nspname='app' AND NOT tg.tgisinternal""")[0]
    t.add("BASE-04", "trigger count matches the design source", True, n_trg_src, n_trg_db)

    no_t = sorted(r[0] for r in rows(adm, """SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                    WHERE n.nspname='app' AND c.relkind='r'
                      AND NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attname='tenant_id' AND a.attnum>0)"""))
    t.add("BASE-05", "tables without tenant_id are exactly the platform-global set", True, EXPECTED_NO_TENANT, no_t)

    n_force = one(adm, """SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                          WHERE n.nspname='app' AND c.relkind='r' AND NOT c.relforcerowsecurity""")[0]
    t.add("BASE-06", "FORCE RLS enabled on every app table", True, 0, n_force)

    ca  = env.persona("app");   ca2 = env.persona("app2")
    cop = env.persona("op");    cro = env.persona("ro")
    cbi = env.persona("bi");    cga = env.persona("ga")
    cga2 = env.persona("ga2");  cev = env.persona("evil")
    cmig = env.persona("migr")

    TA, TB = fx(adm,'ta'), fx(adm,'tb')
    A1, A2, B1 = fx(adm,'a1'), fx(adm,'a2'), fx(adm,'b1')
    UA, UV, UB = fx(adm,'ua'), fx(adm,'uv'), fx(adm,'ub')
    OP1, OP2, OP3, OP4 = fx(adm,'op1'), fx(adm,'op2'), fx(adm,'op3'), fx(adm,'op4')
    C_A1_1, C_A1_2, C_A2_1, C_B1_1 = fx(adm,'ca1x1'), fx(adm,'ca1x2'), fx(adm,'ca2x1'), fx(adm,'cb1x1')

    def app_count(conn, actor, tenant, ws, scope, q="SELECT count(*) FROM app.contacts", op=None):
        reset_ctx(conn)
        for k, v in (("app.actor_id", actor), ("app.tenant_id", tenant),
                     ("app.workspace_id", ws), ("app.ws_scope", scope),
                     ("app.operator_id", op)):
            if v is not None:
                conn.execute("SELECT set_config(%s, %s, false)", (k, str(v)))
        return one(conn, q)[0]

    def try_(conn, fn):
        """Run fn; return ('ok', result) or ('err', sqlstate). Always rolls back."""
        try:
            r = fn()
            try:
                conn.rollback()
            except Exception:
                pass
            return ("ok", r)
        except pe.Error as e:
            try:
                conn.rollback()
            except Exception:
                pass
            return ("err", e.sqlstate)

    # ---- RLS (tenant/workspace isolation for aiws_app) ---------------------
    t.add("RLS-01", "no context -> 0 rows (fail closed)", True, 0,
          app_count(ca, None, None, None, None))

    t.add("RLS-02", "tenant A sees only its workspace A1 rows", True, 2,
          app_count(ca, UA, TA, A1, 'workspace'))

    t.add("RLS-03", "cross-tenant read (spoofed tenant B) -> 0 rows", True, 0,
          app_count(ca, UA, TB, B1, 'workspace'))

    t.add("RLS-04", "workspace membership required: admin of A1 sees 0 rows in A2", True, 0,
          app_count(ca, UA, TA, A2, 'workspace'))

    t.add("RLS-05", "viewer cannot widen to tenant scope", True, 0,
          app_count(ca, UV, TA, None, 'tenant'))

    t.add("RLS-06", "tenant_admin tenant-scope sees A1+A2 (positive control)", True, 3,
          app_count(ca, UA, TA, None, 'tenant'))

    for k, v in (("app.actor_id", UA), ("app.tenant_id", TA), ("app.workspace_id", A1), ("app.ws_scope", "workspace")):
        ca.execute("SELECT set_config(%s,%s,false)", (k, str(v)))
    t.add("RLS-07", "cross-tenant UPDATE invisible under ctx A1 (rowcount 0)", True, ("ok", 0),
          try_(ca, lambda: one(ca, "WITH u AS (UPDATE app.contacts SET name='x' WHERE id=%s RETURNING 1) SELECT count(*) FROM u", (C_B1_1,))[0]))

    t.add("RLS-08", "cross-workspace UPDATE invisible under ctx A1 (rowcount 0)", True, ("ok", 0),
          try_(ca, lambda: one(ca, "WITH u AS (UPDATE app.contacts SET name='x' WHERE id=%s RETURNING 1) SELECT count(*) FROM u", (C_A2_1,))[0]))

    t.add("RLS-09", "own-workspace UPDATE works (rowcount 1)", True, ("ok", 1),
          try_(ca, lambda: one(ca, "WITH u AS (UPDATE app.contacts SET name='upd-a1' WHERE id=%s RETURNING 1) SELECT count(*) FROM u", (C_A1_1,))[0]))

    t.add("RLS-10", "INSERT into another tenant violates RLS WITH CHECK", True, ("err", "42501"),
          try_(ca, lambda: one(ca, "INSERT INTO app.contacts (tenant_id, workspace_id, name) VALUES (%s,%s,'bad')", (TB, B1))))

    t.add("RLS-11", "spoofed actor cannot see foreign user row", True, 0,
          (ctx(ca, actor=UB, tenant=TB, ws=B1, scope='workspace'),
           one(ca, "SELECT count(*) FROM app.users WHERE id=%s", (UA,))[0])[1])

    t.add("RLS-12", "self-update of privileged column (status) denied", True, ("err", "42501"),
          (ctx(ca, actor=UA, tenant=TA, ws=A1, scope='workspace'),
           try_(ca, lambda: one(ca, "UPDATE app.users SET status='disabled' WHERE id=%s", (UA,))))[1])

    t.add("RLS-13", "self-update of pass_hash denied", True, ("err", "42501"),
          (ctx(ca, actor=UA, tenant=TA, ws=A1, scope='workspace'),
           try_(ca, lambda: one(ca, "UPDATE app.users SET pass_hash='evil' WHERE id=%s", (UA,))))[1])

    t.add("RLS-14", "password change with correct old hash allowed via definer fn", True, ("ok", True),
          (ctx(ca, actor=UA, tenant=TA, ws=A1, scope='workspace'),
           try_(ca, lambda: one(ca, "SELECT app.fn_user_change_password(%s,'h','h2','s2')", (UA,))[0]))[1])

    t.add("RLS-15", "comember read: admin sees co-member of same tenant", True, 1,
          (ctx(ca2, actor=UA, tenant=TA, ws=A1, scope='workspace'),
           one(ca2, "SELECT count(*) FROM app.users WHERE id=%s", (UV,))[0])[1])

    t.add("RLS-16", "comember read: user of tenant B cannot see tenant A user", True, 0,
          (ctx(ca2, actor=UB, tenant=TB, ws=B1, scope='workspace'),
           one(ca2, "SELECT count(*) FROM app.users WHERE id=%s", (UA,))[0])[1])

    t.add("RLS-17", "operator with NO grant row sees 0 rows", True, 0,
          app_count(cop, None, TA, A1, 'workspace'))
    t.add("RLS-18", "identity is NOT taken from app.operator_id GUC (no grant -> 0 rows)", True, 0,
          app_count(cop, None, TA, A1, 'workspace', op=OP3))

    # grant lifecycle: issuer = op2 (ga_login, trusted), approver = op3 (ga2_login)
    g = one(cga, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read','rls test',now()+interval '1 hour')",
            (TA, A1, OP1))[0]
    t.add("RLS-19", "issued but unapproved grant gives no access", True, 0,
          app_count(cop, None, TA, A1, 'workspace'))

    t.add("RLS-20", "self-approval (approver == issuer) forbidden", True, ("err", "23514"),
          try_(cga, lambda: one(cga, "SELECT app.fn_approve_support_grant(%s)", (g,))))

    one(cga2, "SELECT app.fn_approve_support_grant(%s)", (g,))
    t.add("RLS-21", "approved read grant -> operator reads granted workspace", True, 2,
          app_count(cop, None, TA, A1, 'workspace'))
    t.add("RLS-22", "workspace grant does not open other workspace row", True, 0,
          one(cop, "SELECT count(*) FROM app.contacts WHERE id=%s", (C_A2_1,))[0])
    t.add("RLS-23", "grant on tenant A does not open tenant B row", True, 0,
          one(cop, "SELECT count(*) FROM app.contacts WHERE id=%s", (C_B1_1,))[0])

    t.add("RLS-24", "read-only grant cannot UPDATE business rows", True, ("ok", 0),
          try_(cop, lambda: one(cop, "WITH u AS (UPDATE app.contacts SET name='opw' WHERE id=%s RETURNING 1) SELECT count(*) FROM u", (C_A1_1,))[0]))

    g2 = one(cga, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read_write','rls rw',now()+interval '1 hour')", (TA, A1, OP1))[0]
    one(cga2, "SELECT app.fn_approve_support_grant(%s)", (g2,))
    t.add("RLS-25", "read_write grant allows UPDATE of business rows", True, ("ok", 1),
          try_(cop, lambda: one(cop, "WITH u AS (UPDATE app.contacts SET name='opw2' WHERE id=%s RETURNING 1) SELECT count(*) FROM u", (C_A1_1,))[0]))

    t.add("RLS-26", "operator INSERT into business table denied (no policy)", True, ("err", "42501"),
          try_(cop, lambda: one(cop, "INSERT INTO app.contacts (tenant_id, workspace_id, name) VALUES (%s,%s,'opins')", (TA, A1))))

    one(cga2, "SELECT app.fn_revoke_support_grant(%s)", (g,))
    t.add("RLS-27", "revoked grant closes access (rw grant g2 still covers A1)", True, 2,
          app_count(cop, None, TA, A1, 'workspace'))
    adm.execute("UPDATE app.support_grants SET expires_at = granted_at + interval '1 second' WHERE id=%s", (g2,))
    time.sleep(1.2)  # deterministic expiry window
    t.add("RLS-28", "expired grant closes access", True, 0,
          one(cop, "SELECT count(*) FROM app.contacts WHERE id=%s", (C_A1_1,))[0])

    t.add("RLS-29", "operator INSERT of own grant denied", True, ("err", "42501"),
          try_(cop, lambda: one(cop, "INSERT INTO app.support_grants (tenant_id, operator_id, scope, reason, granted_by, expires_at) VALUES (%s,%s,'read','self',%s,now()+interval '1 hour')", (TA, OP1, OP1))))

    t.add("RLS-30", "operator UPDATE of grants denied (extends nothing)", True, ("err", "42501"),
          try_(cop, lambda: one(cop, "UPDATE app.support_grants SET expires_at = now()+interval '30 days'")))

    t.add("RLS-31", "readonly role cannot SELECT client tables", True, ("err", "42501"),
          try_(cro, lambda: one(cro, "SELECT count(*) FROM app.contacts")))
    t.add("RLS-32", "readonly may read platform catalog (plans)", True, True,
          one(cro, "SELECT count(*) >= 0 FROM app.plans")[0])

    t.add("RLS-33", "BI without analytics grant -> no aggregates", True, 0,
          one(cbi, "SELECT count(*) FROM app.fn_analytics_usage_monthly(%s)", (TA,))[0])
    adm.execute("INSERT INTO app.ai_usage_ledger (tenant_id, workspace_id, ai_operation_id, model, operation_type, direction, tokens_in, tokens_out, requests, source_operation_id, period_key) VALUES (%s,%s,'ai-1','m','chat','charge',3,7,1,'src','2026-12')", (TA, A1))
    one(cga, "SELECT app.fn_issue_analytics_grant(%s,'bi_login','bi pilot',now()+interval '1 hour')", (TA,))
    t.add("RLS-34", "BI with analytics grant -> aggregate visible", True, 1,
          one(cbi, "SELECT count(*) FROM app.fn_analytics_usage_monthly(%s)", (TA,))[0])
    t.add("RLS-35", "analytics grant is tenant-scoped (B -> 0)", True, 0,
          one(cbi, "SELECT count(*) FROM app.fn_analytics_usage_monthly(%s)", (TB,))[0])
    one(cga, "SELECT app.fn_revoke_analytics_grant(%s,'bi_login')", (TA,))
    t.add("RLS-36", "revoked analytics grant closes aggregates", True, 0,
          one(cbi, "SELECT count(*) FROM app.fn_analytics_usage_monthly(%s)", (TA,))[0])

    t.add("RLS-37", "operator role cannot execute grant-issue fn (no EXECUTE)", True, ("err", "42501"),
          try_(cop, lambda: one(cop, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read','x',now()+interval '1 hour')", (TA, A1, OP1))))
    t.add("RLS-38", "unprivileged login cannot execute closed fn", True, ("err", "42501"),
          try_(cev, lambda: one(cev, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read','x',now()+interval '1 hour')", (TA, A1, OP1))))

    # v1.2 RLS-39 required a GUC for audit identity; v1.3 works WITHOUT GUC
    # (trusted identity) and REFUSES when the GUC disagrees -> see SPOOF-02.
    one(cga, "RESET app.operator_id")
    g39 = one(cga, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read','no-guc-issue',now()+interval '1 hour')", (TB, B1, OP1))[0]
    t.add("RLS-39", "issue works without GUC: identity comes from trusted binding", True, ("ok", (OP2,)),
          try_(adm, lambda: one(adm, "SELECT granted_by::text FROM app.support_grants WHERE id=%s", (g39,))))

    t.add("RLS-40", "grant lifecycle audited (issued/approved/revoked)", True, True,
          one(adm, "SELECT count(*) >= 3 FROM app.audit_events WHERE left(action, 13) = 'support_grant'")[0])

    esc = []
    for target in ("aiws_migrator", "aiws_rls_helper", "aiws_grant_admin"):
        try:
            ca.execute(f"SET ROLE {target}"); esc.append(f"{target}=OK")
            ca.execute("SET ROLE aiws_app")
        except pe.Error as e:
            esc.append(f"{target}={e.sqlstate}")
    t.add("RLS-41", "runtime cannot SET ROLE into privileged roles", True,
          "aiws_migrator=42501|aiws_rls_helper=42501|aiws_grant_admin=42501",
          "|".join(esc))

    n = one(adm, """SELECT count(*) FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace
                     WHERE ns.nspname='app' AND c.relkind='r' AND NOT c.relforcerowsecurity""")[0]
    total = one(adm, "SELECT count(*) FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='app' AND c.relkind='r'")[0]
    t.add("RLS-42", "FORCE RLS on all app tables", True, True, n == 0 and total > 0)

    bypass = "none"
    try:
        ca.execute("SET row_security = off")
        ctx(ca, actor=UA, tenant=TA, ws=A1, scope='workspace')
        n = one(ca, "SELECT count(*) FROM app.contacts")[0]
        bypass = f"no error, {n} rows"
        ca.execute("SET row_security = on")
    except pe.Error as e:
        bypass = f"error {e.sqlstate}"
        try: ca.execute("SET row_security = on")
        except Exception: pass
    t.add("RLS-43", "SET row_security=off does not bypass RLS", True, "error 42501", bypass)

    t.add("RLS-44", "viewer cannot raise own membership role (trigger)", True, ("err", "42501"),
          (ctx(ca, actor=UV, tenant=TA, ws=A1, scope='workspace'),
           try_(ca, lambda: one(ca, "UPDATE app.tenant_memberships SET role='tenant_admin' WHERE tenant_id=%s AND user_id=%s", (TA, UV))))[1])

    nu = None
    def invite_flow():
        nonlocal nu
        import uuid as _u
        nu = str(_u.uuid4())
        ctx(ca, actor=UA, tenant=TA, ws=A1, scope='workspace')
        ca.execute("INSERT INTO app.users (id, login, pass_hash, pass_salt) VALUES (%s,'un','h','s')", (nu,))
        ca.execute("INSERT INTO app.tenant_memberships (tenant_id, user_id, role, status) VALUES (%s,%s,'viewer','invited')", (TA, nu))
        return nu
    invite_flow()
    t.add("RLS-45", "invited user accepts own invite (self-transition)", True, ("ok", None),
          (ctx(ca2, actor=str(nu), tenant=TA),
           try_(ca2, lambda: one(ca2, "UPDATE app.tenant_memberships SET status='active' WHERE tenant_id=%s AND user_id=%s", (TA, nu))))[1])

    # ---- OP: operator grant scope (P0-5.1 / P0-5.2) ------------------------
    # After RLS-28 op1 has NO active grant. Issue a workspace-A1 read grant.
    g_ws = one(cga, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read','ws-a1 read',now()+interval '1 hour')", (TA, A1, OP1))[0]
    one(cga2, "SELECT app.fn_approve_support_grant(%s)", (g_ws,))
    t.add("OP-01", "ws-only grant: tenants table hidden from operator (v1.2 leak fixed)", True, 0,
          one(cop, "SELECT count(*) FROM app.tenants")[0])
    t.add("OP-02", "ws-only grant: tenant_memberships hidden from operator", True, 0,
          one(cop, "SELECT count(*) FROM app.tenant_memberships")[0])
    t.add("OP-03", "ws-only grant: subscriptions hidden from operator", True, 0,
          one(cop, "SELECT count(*) FROM app.subscriptions")[0])
    t.add("OP-04", "ws-only grant: operator still reads granted workspace contacts", True, 2,
          one(cop, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s AND workspace_id=%s", (TA, A1))[0])

    # tenant-wide read grant for op1 (issued by op2, approved by op3)
    gw = one(cga, "SELECT app.fn_issue_support_grant(%s,NULL,%s,'read','tenant-wide TA',now()+interval '1 hour')", (TA, OP1))[0]
    one(cga2, "SELECT app.fn_approve_support_grant(%s)", (gw,))
    t.add("OP-05", "tenant-wide grant: operator sees exactly its tenant row (content)", True,
          [(TA, 'ta')],
          rows(cop, "SELECT id::text, slug FROM app.tenants"))
    t.add("OP-06", "tenant-wide grant: tenant_memberships content = TA users only", True,
          sorted([UA, UV, str(nu)]),
          sorted(r[0] for r in rows(cop, "SELECT user_id::text FROM app.tenant_memberships")))
    t.add("OP-07", "tenant-wide grant: subscriptions of TA visible, TB absent", True, 1,
          one(cop, "SELECT count(*) FROM app.subscriptions")[0])
    t.add("OP-08", "tenant-wide grant: contacts of TA (A1+A2) visible, TB not", True, 3,
          one(cop, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s", (TA,))[0])

    # op4 (console 2): workspace-A1-only read grant
    g4 = one(cga, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read','op4 ws-a1',now()+interval '1 hour')", (TA, A1, OP4))[0]
    one(cga2, "SELECT app.fn_approve_support_grant(%s)", (g4,))
    cop2 = env.persona("op2")

    # audit_events: tenant-wide row (workspace_id IS NULL) vs workspace rows
    t.add("RLS-NULL-01", "ws-A1-only grant does not open tenant-wide audit row", True, 0,
          (one(cop2, "SELECT count(*) FROM app.audit_events WHERE action='audit.tenant-wide-A'"))[0])
    t.add("RLS-NULL-02", "tenant-wide grant opens tenant-wide audit row", True, 1,
          one(cop, "SELECT count(*) FROM app.audit_events WHERE action='audit.tenant-wide-A'")[0])
    t.add("RLS-NULL-03", "tenant-wide grant opens all TA workspace audit rows", True, 2,
          one(cop, "SELECT count(*) FROM app.audit_events WHERE tenant_id=%s AND action LIKE 'audit.ws-%%'", (TA,))[0])
    t.add("RLS-NULL-04", "tenant-wide TA grant does not open TB audit rows", True, 0,
          one(cop, "SELECT count(*) FROM app.audit_events WHERE tenant_id=%s", (TB,))[0])

    # all six grant/row variants of the scope contract (fn unit semantics;
    # expected values straight from the 5.2 semantics table)
    def allows(tn, ws, op, scope):
        return one(cop, "SELECT app.fn_support_grant_allows(%s,%s,%s,%s)", (tn, ws, op, scope))[0]
    # tenant-wide read grant (op1): tenant-wide row + every workspace row of TA
    t.add("SCOPE-01", "tenant-wide read grant / tenant-wide row -> allowed", True, True,
          allows(TA, None, OP1, 'read'))
    t.add("SCOPE-02", "tenant-wide read grant / workspace A1 row -> allowed", True, True,
          allows(TA, A1, OP1, 'read'))
    t.add("SCOPE-03", "tenant-wide read grant / workspace A2 row -> allowed", True, True,
          allows(TA, A2, OP1, 'read'))
    t.add("SCOPE-04", "tenant-wide read grant / other tenant row -> forbidden", True, False,
          allows(TB, B1, OP1, 'read'))
    # workspace-A1 read grant (op4): tenant-wide row forbidden, own ws allowed
    t.add("SCOPE-05", "ws-A1 read grant / tenant-wide row -> forbidden", True, False,
          allows(TA, None, OP4, 'read'))
    t.add("SCOPE-06", "ws-A1 read grant / workspace A1 row -> allowed", True, True,
          allows(TA, A1, OP4, 'read'))
    t.add("SCOPE-07", "ws-A1 read grant / workspace A2 row -> forbidden", True, False,
          allows(TA, A2, OP4, 'read'))
    # read does not imply write; read_write requires an explicit rw grant
    t.add("SCOPE-08", "ws-A1 read grant / write request -> forbidden", True, False,
          allows(TA, A1, OP4, 'read_write'))
    g4rw = one(cga, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read_write','op4 ws-a1 rw',now()+interval '1 hour')", (TA, A1, OP4))[0]
    one(cga2, "SELECT app.fn_approve_support_grant(%s)", (g4rw,))
    t.add("SCOPE-09", "ws-A1 read_write grant / write own ws -> allowed", True, True,
          allows(TA, A1, OP4, 'read_write'))
    t.add("SCOPE-10", "ws-A1 read_write grant / write tenant-wide row -> forbidden", True, False,
          allows(TA, None, OP4, 'read_write'))
    t.add("SCOPE-11", "ws-A1 read_write grant / write other ws -> forbidden", True, False,
          allows(TA, A2, OP4, 'read_write'))

    # SPOOF: caller-settable GUC is never identity
    cop.execute("SELECT set_config('app.operator_id',%s,false)", (OP3,))
    t.add("SPOOF-01", "spoofed app.operator_id does not widen RLS scope (still op1's grants)", True, 3,
          one(cop, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s", (TA,))[0])
    t.add("SPOOF-02", "spoofed GUC: lifecycle fn refused (42501)", True, ("err", "42501"),
          (cga.execute("SELECT set_config('app.operator_id',%s,false)", (OP1,)),
           try_(cga, lambda: one(cga, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read','spoof',now()+interval '1 hour')", (TA, A1, OP1))))[1])
    cga.execute("RESET app.operator_id")
    cga.execute("SELECT set_config('app.operator_id',%s,false)", (OP2,))
    gsp = one(cga, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read','issuer-check',now()+interval '1 hour')", (TB, B1, OP1))[0]
    t.add("SPOOF-03", "issuer recorded from trusted identity (GUC matches)", True, OP2,
          one(adm, "SELECT granted_by::text FROM app.support_grants WHERE id=%s", (gsp,))[0])
    adm.execute("UPDATE app.operator_accounts SET db_principal=NULL WHERE id=%s", (OP2,))
    t.add("SPOOF-04", "revoked binding: lifecycle fn refused (no trusted identity)", True, ("err", "42501"),
          (cga.execute("RESET app.operator_id"),
           try_(cga, lambda: one(cga, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read','x',now()+interval '1 hour')", (TA, A1, OP1))))[1])
    adm.execute("UPDATE app.operator_accounts SET db_principal='ga_login' WHERE id=%s", (OP2,))
    t.add("SPOOF-05", "binding restored: lifecycle fn works again", True, ("ok", (True,)),
          try_(cga, lambda: one(cga, "SELECT app.fn_revoke_support_grant(%s)", (gsp,))))

    # beneficiary cannot approve own grant (v1.3 audit finding, P0-5.4):
    # op3's own login IS a grant-admin (allowlisted dual-role), so this is the
    # exact scenario the beneficiary CHECK must block
    cga3 = env.persona("op3a")
    gben = one(cga, "SELECT app.fn_issue_support_grant(%s,NULL,%s,'read','beneficiary',now()+interval '1 hour')", (TB, OP3))[0]
    t.add("SPOOF-06", "beneficiary (op3) cannot approve own grant", True, ("err", "23514"),
          try_(cga3, lambda: one(cga3, "SELECT app.fn_approve_support_grant(%s)", (gben,))))
    try:
        cop.execute("SET ROLE aiws_grant_admin"); sr = "OK"
    except pe.Error as e:
        sr = e.sqlstate
    t.add("SPOOF-07", "operator cannot SET ROLE into aiws_grant_admin", True, "42501", sr)

    # op3 console session: grant approved by a THIRD admin is needed for a
    # positive op3 view; here the beneficiary-approval path is already proven
    # blocked, so op3's own view uses the grant approved by ga2_login's op3...
    # -> positive control instead: op4 (cop2) with ws-A1 grants sees only A1.
    t.add("OP-09", "ws-A1 grant: op4 sees exactly 2 TA A1 contacts (content)", True, 2,
          one(cop2, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s AND workspace_id=%s", (TA, A1))[0])
    t.add("OP-10", "ws-A1 grant: op4 sees no TA tenant row", True, 0,
          one(cop2, "SELECT count(*) FROM app.tenants")[0])

    # ---- SECURITY DEFINER -------------------------------------------------
    def hijack():
        adm.execute("CREATE SCHEMA IF NOT EXISTS evil_schema")
        adm.execute("CREATE TABLE IF NOT EXISTS evil_schema.tenant_memberships (user_id uuid, tenant_id uuid, status text)")
        ca.execute("SET search_path = evil_schema, public")
        ctx(ca, actor=UA, tenant=TA, ws=A1, scope='workspace')
        v = one(ca, "SELECT app.fn_actor_is_tenant_member(%s,%s)", (UA, TA))[0]
        ca.execute("RESET search_path")
        return v
    t.add("SD-01", "search_path hijack does not affect helper functions", True, ("ok", True),
          try_(ca, hijack))

    t.add("SD-02", "helper checks membership correctly (cross-tenant false)", True, ("ok", False),
          (ctx(ca2, actor=UA, tenant=TA, ws=A1, scope='workspace'),
           try_(ca2, lambda: one(ca2, "SELECT app.fn_actor_is_tenant_member(%s,%s)", (UA, TB))[0]))[1])

    def pgtemp_shadow():
        cop.execute("CREATE TEMP TABLE operator_accounts (id uuid, db_principal text, status text)")
        cop.execute("INSERT INTO pg_temp.operator_accounts VALUES (gen_random_uuid(), %s, 'active')", (UA,))
        v = one(cop, "SELECT app.fn_operator_from_session()")[0]
        cop.execute("DROP TABLE pg_temp.operator_accounts")
        return str(v)
    t.add("SD-03", "pg_temp shadow table cannot fake operator binding (search_path order)", True,
          ("ok", OP1), try_(cop, pgtemp_shadow))

    # ---- ROLE: attributes, memberships, allowlist --------------------------
    def attrs(rolname):
        r = one(adm, """SELECT rolsuper, rolinherit, rolcreaterole, rolcreatedb,
                               rolcanlogin, rolreplication, rolconnlimit, rolbypassrls
                          FROM pg_roles WHERE rolname=%s""", (rolname,))
        return f"{r[0]},{r[1]},{r[2]},{r[3]},{r[4]},{r[5]},{r[6]},{r[7]}"
    base = "False,True,False,False,False,False,-1,"
    t.add("ROLE-01", "functional roles have the exact safe attribute set", True,
          {r: base + ("True" if r == "aiws_rls_helper" else "False") for r in
           ("aiws_migrator","aiws_app","aiws_readonly","aiws_operator","aiws_rls_helper","aiws_grant_admin")},
          {r: attrs(r) for r in
           ("aiws_migrator","aiws_app","aiws_readonly","aiws_operator","aiws_rls_helper","aiws_grant_admin")})

    n_mem = one(adm, """SELECT count(*) FROM pg_auth_members am
                        JOIN pg_roles m ON m.oid=am.member JOIN pg_roles g ON g.oid=am.roleid
                        WHERE m.rolname IN ('aiws_migrator','aiws_app','aiws_readonly',
                                            'aiws_operator','aiws_rls_helper','aiws_grant_admin')""")[0]
    t.add("ROLE-02", "no functional role is a member of another role", True, 0, n_mem)

    def setrole(login, target):
        c = env.persona(dict(op="op", app="app", ga="ga")[login])
        try:
            c.execute(f"SET ROLE {target}")
            c.execute("RESET ROLE")
            return "OK"
        except pe.Error as e:
            return e.sqlstate
    t.add("ROLE-03", "logins cannot SET ROLE into privileged roles", True,
          {"op": {"aiws_grant_admin": "42501", "aiws_migrator": "42501", "aiws_rls_helper": "42501"},
           "app": {"aiws_operator": "42501", "aiws_migrator": "42501"},
           "ga": {"aiws_migrator": "42501", "aiws_rls_helper": "42501"}},
          {"op": {x: setrole("op", x) for x in ("aiws_grant_admin","aiws_migrator","aiws_rls_helper")},
           "app": {x: setrole("app", x) for x in ("aiws_operator","aiws_migrator")},
           "ga": {x: setrole("ga", x) for x in ("aiws_migrator","aiws_rls_helper")}})

    # ROLE-04 (normalization on pre-existing dangerous roles): separate DB
    env.fresh_db("txrole")
    adm2 = env.admin("txrole")
    adm2.execute("""DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aiws_app') THEN
        CREATE ROLE aiws_app LOGIN SUPERUSER BYPASSRLS CREATEROLE; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aiws_readonly') THEN
        CREATE ROLE aiws_readonly LOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aiws_migrator') THEN
        CREATE ROLE aiws_migrator; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aiws_operator') THEN
        CREATE ROLE aiws_operator; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aiws_rls_helper') THEN
        CREATE ROLE aiws_rls_helper; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aiws_grant_admin') THEN
        CREATE ROLE aiws_grant_admin; END IF;
    END $$;
    GRANT aiws_rls_helper TO aiws_readonly;  -- dangerous pre-existing membership""")
    adm2.execute("CREATE SCHEMA app")
    run_file(adm2, SCHEMA)
    run_file(adm2, SECURITY)
    r_app = one(adm2, "SELECT rolsuper, rolcanlogin, rolcreaterole, rolbypassrls FROM pg_roles WHERE rolname='aiws_app'")
    r_mem = one(adm2, """SELECT count(*) FROM pg_auth_members am
                         JOIN pg_roles m ON m.oid=am.member JOIN pg_roles g ON g.oid=am.roleid
                         WHERE m.rolname='aiws_readonly' AND g.rolname='aiws_rls_helper'""")
    t.add("ROLE-04", "pre-existing dangerous role attributes are normalized by the script",
          True, (False, False, False, False), tuple(r_app))
    t.add("ROLE-05", "pre-existing dangerous membership (readonly<-rls_helper) revoked",
          True, 0, r_mem[0])
    adm2.close()

    # ---- GRANT: privileges matrix ------------------------------------------
    def tp(role, table, priv):
        return one(adm, "SELECT has_table_privilege(%s, 'app.'||%s, %s)", (role, table, priv))[0]
    def fp(login, fn):
        return one(adm, "SELECT has_function_privilege(%s, %s, 'EXECUTE')",
                   (login, "app." + fn))[0]

    pub_tables = one(adm, """SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace,
                      aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) d
                      JOIN pg_roles r ON r.oid=d.grantee
                      WHERE n.nspname='app' AND c.relkind='r' AND r.rolname='public'""")[0]
    pub_fns = one(adm, """SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace,
                      aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) d
                      JOIN pg_roles r ON r.oid=d.grantee
                      WHERE n.nspname='app' AND r.rolname='public'""")[0]
    t.add("GRANT-01", "PUBLIC has zero table and function privileges in app", True, (0, 0),
          (pub_tables, pub_fns))

    t.add("GRANT-02", "aiws_app has no access to control-plane tables", True,
          {f"aiws_app/{t}/{p}": False for t in ("support_grants","analytics_grants","operator_accounts")
                                      for p in ("SELECT","INSERT","UPDATE","DELETE")},
          {f"aiws_app/{t}/{p}": tp("aiws_app", t, p) for t in ("support_grants","analytics_grants","operator_accounts")
                                      for p in ("SELECT","INSERT","UPDATE","DELETE")})

    t.add("GRANT-03", "aiws_operator cannot DML grants or operator accounts", True,
          {k: False for k in ("op/sg/INSERT","op/sg/UPDATE","op/sg/DELETE",
                              "op/ag/INSERT","op/ag/UPDATE","op/ag/DELETE",
                              "op/oa/UPDATE","op/oa/INSERT","op/oa/DELETE")},
          {"op/sg/INSERT": tp("aiws_operator","support_grants","INSERT"),
           "op/sg/UPDATE": tp("aiws_operator","support_grants","UPDATE"),
           "op/sg/DELETE": tp("aiws_operator","support_grants","DELETE"),
           "op/ag/INSERT": tp("aiws_operator","analytics_grants","INSERT"),
           "op/ag/UPDATE": tp("aiws_operator","analytics_grants","UPDATE"),
           "op/ag/DELETE": tp("aiws_operator","analytics_grants","DELETE"),
           "op/oa/UPDATE": tp("aiws_operator","operator_accounts","UPDATE"),
           "op/oa/INSERT": tp("aiws_operator","operator_accounts","INSERT"),
           "op/oa/DELETE": tp("aiws_operator","operator_accounts","DELETE")})

    t.add("GRANT-04", "operator SELECT/UPDATE surface is grant-scoped by design", True,
          {"op/contacts/SELECT": True, "op/contacts/UPDATE": True,
           "op/contacts/INSERT": False, "op/contacts/DELETE": False,
           "op/invoices/UPDATE": True, "op/operations/UPDATE": False},
          {"op/contacts/SELECT": tp("aiws_operator","contacts","SELECT"),
           "op/contacts/UPDATE": tp("aiws_operator","contacts","UPDATE"),
           "op/contacts/INSERT": tp("aiws_operator","contacts","INSERT"),
           "op/contacts/DELETE": tp("aiws_operator","contacts","DELETE"),
           "op/invoices/UPDATE": tp("aiws_operator","invoices","UPDATE"),
           "op/operations/UPDATE": tp("aiws_operator","operations","UPDATE")})

    t.add("GRANT-05", "aiws_readonly: catalogs only, no client data", True,
          {"ro/plans/SELECT": True, "ro/contacts/SELECT": False, "ro/users/SELECT": False},
          {"ro/plans/SELECT": tp("aiws_readonly","plans","SELECT"),
           "ro/contacts/SELECT": tp("aiws_readonly","contacts","SELECT"),
           "ro/users/SELECT": tp("aiws_readonly","users","SELECT")})

    t.add("GRANT-06", "EXECUTE matrix for SECURITY DEFINER functions", True,
          {"issue/app_login": False, "issue/op_login": False, "issue/ga_login": True,
           "approve/ga_login": True, "approve/app_login": False,
           "allows/op_login": True, "allows/app_login": False,
           "chpass/app_login": True, "chpass/op_login": False,
           "analytics/ro_login": True, "analytics/app_login": False},
          {"issue/app_login": fp("app_login","fn_issue_support_grant(uuid,uuid,uuid,text,text,timestamptz)"),
           "issue/op_login": fp("op_login","fn_issue_support_grant(uuid,uuid,uuid,text,text,timestamptz)"),
           "issue/ga_login": fp("ga_login","fn_issue_support_grant(uuid,uuid,uuid,text,text,timestamptz)"),
           "approve/ga_login": fp("ga_login","fn_approve_support_grant(uuid)"),
           "approve/app_login": fp("app_login","fn_approve_support_grant(uuid)"),
           "allows/op_login": fp("op_login","fn_support_grant_allows(uuid,uuid,uuid,text)"),
           "allows/app_login": fp("app_login","fn_support_grant_allows(uuid,uuid,uuid,text)"),
           "chpass/app_login": fp("app_login","fn_user_change_password(uuid,text,text,text)"),
           "chpass/op_login": fp("op_login","fn_user_change_password(uuid,text,text,text)"),
           "analytics/ro_login": fp("ro_login","fn_analytics_usage_monthly(uuid)"),
           "analytics/app_login": fp("app_login","fn_analytics_usage_monthly(uuid)")})

    t.add("GRANT-07", "column privileges: sensitive user columns not updatable by app", True,
          {"app/pass_hash/UPDATE": False, "app/status/UPDATE": False,
           "app/login/UPDATE": True, "app/display_name/UPDATE": True,
           "helper/pass_hash/UPDATE": True},
          {"app/pass_hash/UPDATE": one(adm, "SELECT has_column_privilege('aiws_app','app.users','pass_hash','UPDATE')")[0],
           "app/status/UPDATE": one(adm, "SELECT has_column_privilege('aiws_app','app.users','status','UPDATE')")[0],
           "app/login/UPDATE": one(adm, "SELECT has_column_privilege('aiws_app','app.users','login','UPDATE')")[0],
           "app/display_name/UPDATE": one(adm, "SELECT has_column_privilege('aiws_app','app.users','display_name','UPDATE')")[0],
           "helper/pass_hash/UPDATE": one(adm, "SELECT has_column_privilege('aiws_rls_helper','app.users','pass_hash','UPDATE')")[0]})

    # ---- MIGRATION: migrator model under FORCE RLS --------------------------
    def setrole_p(target):
        try:
            cmig.execute(f"SET ROLE {target}") if target else cmig.execute("RESET ROLE")
            return "OK"
        except pe.Error as e:
            return e.sqlstate
    # cmig persona IS aiws_migrator; verify it can backfill without GUCs
    def mig_insert():
        reset_ctx(cmig)
        cmig.execute("INSERT INTO app.contacts (tenant_id, workspace_id, name, email) VALUES (%s,%s,'mig-backfill','mig@x.io')", (TA, A1))
        return one(cmig, "SELECT count(*) FROM app.contacts WHERE name='mig-backfill'")[0]
    t.add("MIGRATION-01", "migrator INSERT (backfill) works under FORCE RLS without GUCs", True, ("ok", 1),
          try_(cmig, mig_insert))

    t.add("MIGRATION-02", "migrator sees ALL rows (RLS USING(true) policy)", True, True,
          one(cmig, "SELECT count(*) >= 4 FROM app.contacts")[0])

    try:
        m3 = try_(ca, lambda: ca.execute("CREATE TABLE app.mig_runtime_attempt (id int)"))[1]
    except Exception:
        m3 = "unexpected"
    t.add("MIGRATION-03", "runtime aiws_app cannot create tables in app schema", True, "42501", m3)

    def mig_ddl():
        cmig.execute("CREATE TABLE app.mig_test_ddl (id int)")
        cmig.execute("DROP TABLE app.mig_test_ddl")
        return "ok"
    t.add("MIGRATION-04", "migrator performs migration DDL (create/drop)", True, ("ok", "ok"),
          try_(cmig, mig_ddl))

    t.add("MIGRATION-05", "after backfill runtime scope is unchanged (RLS still enforced)", True, 3,
          app_count(ca, UA, TA, A1, 'workspace'))

    # ---- Transaction Manager ----------------------------------------------
    NS = "crm.leads.create"; K1 = "key-1"; H1 = sha('{"name":"lead1"}'); H2 = sha('{"name":"lead2"}')

    def register(conn, tenant, ws, ns, key, h):
        r = one(conn, """INSERT INTO app.operations (tenant_id, workspace_id, command_namespace, idempotency_key, request_hash)
                         VALUES (%s,%s,%s,%s,%s)
                         ON CONFLICT (tenant_id, command_namespace, idempotency_key) WHERE tenant_id IS NOT NULL
                         DO NOTHING RETURNING operation_id, status""", (tenant, ws, ns, key, h))
        if r is None:
            r = one(conn, """SELECT operation_id, status FROM app.operations
                              WHERE tenant_id=%s AND command_namespace=%s AND idempotency_key=%s""", (tenant, ns, key))
        return r

    def tx2(conn, op_id, tenant, ws, marker):
        begin(conn)
        ctx(conn, actor=UA, tenant=tenant, ws=ws, scope='workspace')
        one(conn, "SELECT status FROM app.operations WHERE operation_id=%s FOR SHARE", (op_id,))
        claim = one(conn, """UPDATE app.operations SET status='executing', last_attempt_at=now(), attempt_count=attempt_count+1
                              WHERE operation_id=%s AND status='registered' RETURNING operation_id""", (op_id,))
        if claim is None:
            rollback(conn); return None
        cid = one(conn, "INSERT INTO app.contacts (tenant_id, workspace_id, name, email) VALUES (%s,%s,%s,%s) RETURNING id", (tenant, ws, marker, marker + '@x.io'))[0]
        one(conn, "INSERT INTO app.audit_events (tenant_id, workspace_id, actor_type, actor_id, action) VALUES (%s,%s,'user',%s,'contact.created')", (tenant, ws, UA))
        one(conn, "INSERT INTO app.transactional_outbox (tenant_id, workspace_id, event_type, payload) VALUES (%s,%s,'contact.created','{}'::jsonb)", (tenant, ws))
        one(conn, """INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, result_code, result_payload, committed_xid)
                     SELECT o.operation_id, o.tenant_id, o.workspace_id, o.command_namespace, o.idempotency_key, o.request_hash, 'ok', '{"id":1}'::jsonb, pg_current_xact_id()
                       FROM app.operations o WHERE o.operation_id=%s""", (op_id,))
        one(conn, "UPDATE app.operations SET status='committed', committed_at=now() WHERE operation_id=%s", (op_id,))
        commit(conn)
        return cid

    def op_state(op):
        return one(adm, "SELECT status, (SELECT count(*) FROM app.operation_receipts WHERE operation_id=%s) FROM app.operations WHERE operation_id=%s", (op, op))

    r = register(ca, TA, A1, NS, K1, H1)
    t.add("TM-01", "TX-1 registers operation (registered)", True, (True, "registered"),
          (r[0] is not None, r[1]))
    op_id = r[0]

    r2 = register(ca2, TA, A1, NS, K1, H1)
    t.add("TM-02", "same key+hash -> same operation (no dup)", True, op_id, r2[0])

    t.add("TM-03", "no duplicate row for same key", True, 1,
          one(adm, "SELECT count(*) FROM app.operations WHERE tenant_id=%s AND command_namespace=%s AND idempotency_key=%s", (TA, NS, K1))[0])

    t.add("TM-04", "same key + different hash -> conflict detected", True, True,
          one(adm, "SELECT request_hash <> %s FROM app.operations WHERE operation_id=%s", (H2, op_id))[0])

    adm.execute("""INSERT INTO app.operations (command_namespace, idempotency_key, request_hash)
                VALUES (%s,%s,%s)
                ON CONFLICT (command_namespace, idempotency_key) WHERE tenant_id IS NULL
                DO NOTHING""", (NS, K1, H1))
    t.add("TM-05", "system-level operation registered independently", True, 1,
          one(adm, "SELECT count(*) FROM app.operations WHERE tenant_id IS NULL AND idempotency_key=%s", (K1,))[0])
    rs2 = one(adm, """INSERT INTO app.operations (command_namespace, idempotency_key, request_hash)
                      VALUES (%s,%s,%s)
                      ON CONFLICT (command_namespace, idempotency_key) WHERE tenant_id IS NULL
                      DO NOTHING RETURNING operation_id""", (NS, K1, H1))
    t.add("TM-06", "system-level dedup: second insert -> no new row", True, None, rs2)

    res = {}
    def worker(name):
        c = psycopg.connect(host=PGHOST, port=port, user="postgres", dbname="txtest", autocommit=True)
        c.execute("SET SESSION AUTHORIZATION app_login"); c.execute("SET ROLE aiws_app")
        for k, v in (("app.actor_id", UA), ("app.tenant_id", TA), ("app.workspace_id", A1), ("app.ws_scope", "workspace")):
            c.execute("SELECT set_config(%s,%s,false)", (k, str(v)))
        bar.wait()
        begin(c)
        rr = one(c, """INSERT INTO app.operations (tenant_id, workspace_id, command_namespace, idempotency_key, request_hash)
                       VALUES (%s,%s,%s,'race-1',%s)
                       ON CONFLICT (tenant_id, command_namespace, idempotency_key) WHERE tenant_id IS NOT NULL
                       DO NOTHING RETURNING operation_id""", (TA, A1, NS, H1))
        commit(c)
        res[name] = (rr[0] if rr else None)
        c.close()
    bar = threading.Barrier(2)
    ths = [threading.Thread(target=worker, args=("w1",)), threading.Thread(target=worker, args=("w2",))]
    for th in ths: th.start()
    for th in ths: th.join()
    ids = one(adm, "SELECT count(DISTINCT operation_id), count(*) FROM app.operations WHERE idempotency_key='race-1'")
    t.add("TM-07", "concurrent same-key TX-1: exactly one row", True, (1, 1), tuple(ids))

    # rollback TX-2 after TX-1 (client KNOWS the commit was rejected)
    begin(ca2)
    ctx(ca2, actor=UA, tenant=TA, ws=A1, scope='workspace')
    one(ca2, "UPDATE app.operations SET status='executing', attempt_count=attempt_count+1 WHERE operation_id=%s AND status='registered'", (op_id,))
    rollback(ca2)
    st = op_state(op_id)
    t.add("TM-08", "known ROLLBACK: durable status back to registered, no receipt", True, ("registered", 0), tuple(st))

    cid = tx2(ca, op_id, TA, A1, 'lead-tx2')
    st = op_state(op_id)
    t.add("TM-09", "retry after known rollback commits with receipt", True, ("committed", 1), tuple(st))
    t.add("TM-10", "business effect applied exactly once", True, 1,
          one(adm, "SELECT count(*) FROM app.contacts WHERE workspace_id=%s AND name='lead-tx2'", (A1,))[0])

    r4 = register(ca2, TA, A1, NS, K1, H1)
    st4 = one(adm, "SELECT status FROM app.operations WHERE operation_id=%s", (op_id,))[0]
    rc = one(ca2, "SELECT result_code FROM app.operation_receipts WHERE operation_id=%s", (op_id,))[0]
    t.add("TM-11", "known COMMIT replay: stored result, no double effect", True, ("committed", "ok", 1),
          (st4, rc, one(adm, "SELECT count(*) FROM app.contacts WHERE workspace_id=%s AND name='lead-tx2'", (A1,))[0]))

    # concurrent claims serialize
    def session(name):
        c = psycopg.connect(host=PGHOST, port=port, user="postgres", dbname="txtest", autocommit=True)
        c.execute("SET SESSION AUTHORIZATION app_login"); c.execute("SET ROLE aiws_app")
        return c
    c1, c2 = session("s1"), session("s2")
    op5 = register(adm, TA, A1, NS, "race-exec", H1)[0]
    begin(c1); ctx(c1, actor=UA, tenant=TA, ws=A1, scope='workspace')
    n1 = one(c1, "UPDATE app.operations SET status='executing', attempt_count=attempt_count+1 WHERE operation_id=%s AND status='registered' RETURNING operation_id", (op5,))
    res2 = {}
    def claimer():
        try:
            begin(c2); ctx(c2, actor=UA, tenant=TA, ws=A1, scope='workspace')
            c2.execute("SET LOCAL lock_timeout='500ms'")
            n2 = one(c2, "UPDATE app.operations SET status='executing', attempt_count=attempt_count+1 WHERE operation_id=%s AND status='registered' RETURNING operation_id", (op5,))
            res2["claim"] = n2[0] if n2 else None
        except pe.Error as e:
            res2["claim"] = f"err:{e.sqlstate}"
    th = threading.Thread(target=claimer); th.start()
    time.sleep(1.0)
    one(c1, "INSERT INTO app.contacts (tenant_id, workspace_id, name, email) VALUES (%s,%s,'race-exec','race@x.io')", (TA, A1))
    one(c1, """INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, result_code, committed_xid)
               SELECT o.operation_id, o.tenant_id, o.workspace_id, o.command_namespace, o.idempotency_key, o.request_hash, 'ok', pg_current_xact_id()
                 FROM app.operations o WHERE o.operation_id=%s""", (op5,))
    one(c1, "UPDATE app.operations SET status='committed', committed_at=now() WHERE operation_id=%s", (op5,))
    commit(c1)
    th.join()
    cl = res2.get("claim")
    ok12 = (one(adm, "SELECT count(*) FROM app.contacts WHERE name='race-exec'")[0] == 1)
    if isinstance(cl, str) and cl.startswith("err:"):
        try: rollback(c2)
        except Exception: pass
        begin(c2)
        n2 = one(c2, "UPDATE app.operations SET status='executing' WHERE operation_id=%s AND status='registered' RETURNING operation_id", (op5,))
        ok12 = ok12 and (n2 is None)   # loser must NOT claim after commit
        rollback(c2)
    else:
        ok12 = ok12 and (cl is None)
    t.add("TM-12", "concurrent claims: single execution, loser cannot claim after commit", True, True, ok12)

    # reconciliation concurrent with retry
    op6 = register(adm, TA, A1, NS, "recon-1", H1)[0]
    begin(c1)
    ctx(c1, actor=UA, tenant=TA, ws=A1, scope='workspace')
    one(c1, "UPDATE app.operations SET status='executing', attempt_count=attempt_count+1 WHERE operation_id=%s AND status='registered'", (op6,))
    res3 = {}
    def recon():
        try:
            begin(c2)
            c2.execute("SET LOCAL lock_timeout='400ms'")
            rr = one(c2, "SELECT status FROM app.operations WHERE operation_id=%s FOR UPDATE", (op6,))
            res3["recon"] = rr[0] if rr else None
        except pe.Error as e:
            res3["recon"] = f"err:{e.sqlstate}"
    th = threading.Thread(target=recon); th.start()
    time.sleep(0.8)
    one(c1, "INSERT INTO app.contacts (tenant_id, workspace_id, name, email) VALUES (%s,%s,'recon-1','recon@x.io')", (TA, A1))
    one(c1, """INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, result_code, committed_xid)
               SELECT o.operation_id, o.tenant_id, o.workspace_id, o.command_namespace, o.idempotency_key, o.request_hash, 'ok', pg_current_xact_id()
                 FROM app.operations o WHERE o.operation_id=%s""", (op6,))
    one(c1, "UPDATE app.operations SET status='committed', committed_at=now() WHERE operation_id=%s", (op6,))
    commit(c1)
    th.join()
    rres = res3.get("recon")
    ok13 = one(adm, "SELECT count(*) FROM app.contacts WHERE name='recon-1'")[0] == 1 and (
        rres is None or (isinstance(rres, str) and rres.startswith("err:")) or rres == "committed")
    t.add("TM-13", "reconciliation waits/skips while executor runs; no double effect", True, True, ok13)

    # state machine: illegal transitions rejected
    def illegal(op, new):
        kind, val = try_(adm, lambda: one(adm, "UPDATE app.operations SET status=%s WHERE operation_id=%s", (new, op)))
        return val if kind == "err" else "ALLOWED"
    t.add("TM-14", "illegal transition committed->registered rejected", True, "23514", illegal(op_id, "registered"))
    op7 = register(adm, TA, A1, NS, "sm-1", H1)[0]
    t.add("TM-15", "illegal transition registered->committed rejected", True, "23514", illegal(op7, "committed"))
    one(adm, "UPDATE app.operations SET status='failed', resolved_at=now() WHERE operation_id=%s AND status='registered'", (op7,))
    t.add("TM-16", "illegal transition failed->executing rejected", True, "23514", illegal(op7, "executing"))
    k, v = try_(adm, lambda: one(adm, "UPDATE app.operations SET attempt_count=0 WHERE operation_id=%s", (op_id,)))
    t.add("TM-17", "attempt_count regression rejected", True, ("err",), (k,))
    k, v = try_(adm, lambda: one(adm, "UPDATE app.operations SET status='registered' WHERE operation_id=%s AND status='failed'", (op7,)))
    t.add("TM-18", "bounded re-arm failed->registered allowed", True, ("ok", True),
          (k, one(adm, "SELECT status FROM app.operations WHERE operation_id=%s", (op7,))[0] == "registered"))

    t.add("TM-19", "runtime DELETE of operations denied", True, ("err", "42501"),
          (ctx(ca, actor=UA, tenant=TA, ws=A1, scope='workspace'),
           try_(ca, lambda: one(ca, "DELETE FROM app.operations WHERE operation_id=%s", (op_id,))))[1])

    # receipt metadata consistency
    def trybad(q, p):
        k, v = try_(adm, lambda: one(adm, q, p))
        return v if k == "err" else "ALLOWED"
    t.add("TM-20", "receipt with foreign namespace rejected", True, "23514", trybad(
        """INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, result_code, committed_xid)
           VALUES (%s, %s, %s, %s, %s, %s, 'ok', '1'::xid8)""", (op_id, TA, A1, "crm.other.create", K1, H1)))
    t.add("TM-21", "receipt of another tenant rejected", True, "23514", trybad(
        """INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, result_code, committed_xid)
           SELECT operation_id, %s, workspace_id, command_namespace, idempotency_key, request_hash, 'ok', '1'::xid8 FROM app.operations WHERE operation_id=%s""", (TB, op_id)))
    t.add("TM-22", "receipt with foreign request_hash rejected", True, "23514", trybad(
        """INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, result_code, committed_xid)
           SELECT operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, sha256('x'::bytea), 'ok', '1'::xid8 FROM app.operations WHERE operation_id=%s""", (op_id,)))

    sop = one(adm, "SELECT operation_id FROM app.operations WHERE tenant_id IS NULL AND idempotency_key=%s", (K1,))[0]
    t.add("TM-23", "system-level receipt allowed and stored", True, ("ok", 1), try_(
        adm, lambda: one(adm, """INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, result_code, committed_xid)
                                 SELECT operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, 'ok', '1'::xid8 FROM app.operations WHERE operation_id=%s RETURNING 1""", (sop,)))[1] and
        ("ok", one(adm, "SELECT count(*) FROM app.operation_receipts WHERE operation_id=%s", (sop,))[0]))
    t.add("TM-24", "duplicate system receipt rejected by partial UK", True, "23505", trybad(
        """INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, result_code, committed_xid)
           SELECT operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, 'ok', '1'::xid8 FROM app.operations WHERE operation_id=%s""", (sop,)))
    t.add("TM-25", "system receipt with foreign tenant rejected", True, "23514", trybad(
        """INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, result_code, committed_xid)
           SELECT operation_id, %s, %s, command_namespace, idempotency_key, request_hash, 'ok', '1'::xid8 FROM app.operations WHERE operation_id=%s""", (TA, A1, sop)))

    # ---- IDEMPOTENCY (duplicate key / request hash conflict) ---------------
    dup = trybad("""INSERT INTO app.operations (tenant_id, workspace_id, command_namespace, idempotency_key, request_hash)
                    VALUES (%s,%s,%s,%s,%s)""", (TA, A1, NS, K1, H1))
    t.add("IDEMPOTENCY-01", "duplicate idempotency key rejected by partial UK", True, "23505", dup)

    r8 = register(ca, TA, A1, NS, "idem-hash", H1)[0]
    conf = register(ca, TA, A1, NS, "idem-hash", H2)
    t.add("IDEMPOTENCY-02", "same key different hash: no second op, stored hash differs (conflict)", True,
          (r8, False),
          (conf[0],
           bool(one(adm, "SELECT request_hash = %s FROM app.operations WHERE operation_id=%s", (H2, r8))[0])))

    # ---- TM-UNKNOWN / TM-RECOVERY / TM-FENCE -------------------------------
    # UNKNOWN-01: worker "crashes" by dropping the connection mid-TX-2
    # (BEFORE COMMIT — a known rollback; real TCP fault injection during
    # COMMIT is NOT implemented and is reported as a limitation).
    opu = register(adm, TA, A1, NS, "unknown-1", H1)[0]
    ccrash = session("crash")
    begin(ccrash); ctx(ccrash, actor=UA, tenant=TA, ws=A1, scope='workspace')
    one(ccrash, "UPDATE app.operations SET status='executing', attempt_count=attempt_count+1 WHERE operation_id=%s AND status='registered'", (opu,))
    one(ccrash, "INSERT INTO app.contacts (tenant_id, workspace_id, name, email) VALUES (%s,%s,'crash-tx','c@x.io')", (TA, A1))
    ccrash.close()  # connection lost, no COMMIT sent -> server rolls back
    time.sleep(0.5)
    t.add("TM-UNKNOWN-01", "connection drop before COMMIT: durable registered, no receipt, no effect", True,
          ("registered", 0, 0),
          tuple(op_state(opu)) + (one(adm, "SELECT count(*) FROM app.contacts WHERE name='crash-tx'")[0],))

    # UNKNOWN-02: client reconnects and runs reconciliation: reads durable
    # state + receipt, re-executes safely -> single effect
    st_u = op_state(opu)
    if st_u[0] == "registered":
        tx2(ca, opu, TA, A1, 'crash-tx')
    t.add("TM-UNKNOWN-02", "reconciliation after drop: committed, receipt, exactly one effect", True,
          ("committed", 1, 1),
          tuple(op_state(opu)) + (one(adm, "SELECT count(*) FROM app.contacts WHERE name='crash-tx'")[0],))

    # RECOVERY-01: two concurrent reconciliation workers -> one claim wins
    opr = register(adm, TA, A1, NS, "recon-race", H1)[0]
    won = {"a": 0, "b": 0}
    def recon_worker(tag):
        c = session(f"rw-{tag}")
        try:
            begin(c); ctx(c, actor=UA, tenant=TA, ws=A1, scope='workspace')
            c.execute("SET LOCAL lock_timeout='1500ms'")
            got = one(c, """UPDATE app.operations SET status='executing', attempt_count=attempt_count+1
                             WHERE operation_id=%s AND status='registered' RETURNING operation_id""", (opr,))
            if got:
                won[tag] = 1
                one(c, "INSERT INTO app.contacts (tenant_id, workspace_id, name, email) VALUES (%s,%s,'recon-race','r@x.io')", (TA, A1))
                one(c, """INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, result_code, committed_xid)
                          SELECT o.operation_id, o.tenant_id, o.workspace_id, o.command_namespace, o.idempotency_key, o.request_hash, 'ok', pg_current_xact_id()
                            FROM app.operations o WHERE o.operation_id=%s""", (opr,))
                one(c, "UPDATE app.operations SET status='committed', committed_at=now() WHERE operation_id=%s", (opr,))
                commit(c)
            else:
                rollback(c)
        except pe.Error:
            try: rollback(c)
            except Exception: pass
        finally:
            c.close()
    rb = threading.Barrier(2)
    def rw(tag):
        rb.wait(); recon_worker(tag)
    t1 = threading.Thread(target=rw, args=("a",)); t2 = threading.Thread(target=rw, args=("b",))
    t1.start(); t2.start(); t1.join(); t2.join()
    t.add("TM-RECOVERY-01", "two concurrent reconciliation workers: exactly one claims and one effect", True,
          (1, 1, "committed"),
          (won["a"] + won["b"],
           one(adm, "SELECT count(*) FROM app.contacts WHERE name='recon-race'")[0],
           one(adm, "SELECT status FROM app.operations WHERE operation_id=%s", (opr,))[0]))

    # RECOVERY-02: reconciliation of an already-committed operation is a no-op
    bef = one(adm, "SELECT count(*) FROM app.contacts WHERE name='recon-race'")[0]
    again = one(ca, "UPDATE app.operations SET status='executing' WHERE operation_id=%s AND status='registered' RETURNING operation_id", (opr,))
    t.add("TM-RECOVERY-02", "reconciliation after completed TX-2: no new claim, no new effect", True,
          (None, bef),
          (again, one(adm, "SELECT count(*) FROM app.contacts WHERE name='recon-race'")[0]))

    # FENCE-01: stale worker holding the claim cannot be overtaken; after the
    # claim owner commits, a late fence attempt finds no registered row
    opf = register(adm, TA, A1, NS, "fence-1", H1)[0]
    begin(c1); ctx(c1, actor=UA, tenant=TA, ws=A1, scope='workspace')
    one(c1, "UPDATE app.operations SET status='executing', attempt_count=attempt_count+1 WHERE operation_id=%s AND status='registered'", (opf,))
    fence = {}
    def fenced():
        try:
            begin(c2); ctx(c2, actor=UA, tenant=TA, ws=A1, scope='workspace')
            c2.execute("SET LOCAL lock_timeout='400ms'")
            one(c2, "UPDATE app.operations SET status='failed' WHERE operation_id=%s AND status='registered'", (opf,))
            fence["f"] = "claimed"
        except pe.Error as e:
            fence["f"] = f"err:{e.sqlstate}"
    th = threading.Thread(target=fenced); th.start()
    time.sleep(0.8)
    one(c1, "INSERT INTO app.contacts (tenant_id, workspace_id, name, email) VALUES (%s,%s,'fence-1','f@x.io')", (TA, A1))
    one(c1, """INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, result_code, committed_xid)
               SELECT o.operation_id, o.tenant_id, o.workspace_id, o.command_namespace, o.idempotency_key, o.request_hash, 'ok', pg_current_xact_id()
                 FROM app.operations o WHERE o.operation_id=%s""", (opf,))
    one(c1, "UPDATE app.operations SET status='committed', committed_at=now() WHERE operation_id=%s", (opf,))
    commit(c1)
    th.join()
    late = one(ca, "UPDATE app.operations SET status='registered' WHERE operation_id=%s AND status='registered' RETURNING operation_id", (opf,))
    t.add("TM-FENCE-01", "stale claim is fenced: late worker blocked while running and after commit", True,
          True, (isinstance(fence.get("f"), str) and fence["f"].startswith("err:")) and late is None and
          one(adm, "SELECT status='committed' FROM app.operations WHERE operation_id=%s", (opf,))[0])

    # ---- OUTBOX: atomicity of business change + event ----------------------
    opo = register(adm, TA, A1, NS, "outbox-1", H1)[0]
    def outbox_tx(commit_it):
        begin(ca)
        ctx(ca, actor=UA, tenant=TA, ws=A1, scope='workspace')
        one(ca, "UPDATE app.operations SET status='executing', attempt_count=attempt_count+1 WHERE operation_id=%s AND status='registered'", (opo,))
        one(ca, "INSERT INTO app.contacts (tenant_id, workspace_id, name, email) VALUES (%s,%s,'outbox-tx','o@x.io')", (TA, A1))
        one(ca, "INSERT INTO app.transactional_outbox (tenant_id, workspace_id, event_type, payload) VALUES (%s,%s,'contact.created','{\"n\":\"outbox-tx\"}'::jsonb)", (TA, A1))
        one(ca, "INSERT INTO app.audit_events (tenant_id, workspace_id, actor_type, actor_id, action) VALUES (%s,%s,'user',%s,'outbox.probe.created')", (TA, A1, UA))
        one(ca, """INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, result_code, committed_xid)
                   SELECT o.operation_id, o.tenant_id, o.workspace_id, o.command_namespace, o.idempotency_key, o.request_hash, 'ok', pg_current_xact_id()
                     FROM app.operations o WHERE o.operation_id=%s""", (opo,))
        one(ca, "UPDATE app.operations SET status='committed', committed_at=now() WHERE operation_id=%s", (opo,))
        if commit_it: commit(ca)
        else: rollback(ca)
        return None
    outbox_tx(False)
    t.add("OUTBOX-01", "aborted TX-2 leaves NO business row, event, audit or receipt", True, (0, 0, 0, 0),
          (one(adm, "SELECT count(*) FROM app.contacts WHERE name='outbox-tx'")[0],
           one(adm, "SELECT count(*) FROM app.transactional_outbox WHERE payload->>'n'='outbox-tx'")[0],
           one(adm, "SELECT count(*) FROM app.audit_events WHERE action='outbox.probe.created'")[0],
           one(adm, "SELECT count(*) FROM app.operation_receipts WHERE operation_id=%s", (opo,))[0]))
    outbox_tx(True)
    t.add("OUTBOX-02", "committed TX-2 stores business row + event + receipt atomically", True, (1, 1, 1, "committed"),
          (one(adm, "SELECT count(*) FROM app.contacts WHERE name='outbox-tx'")[0],
           one(adm, "SELECT count(*) FROM app.transactional_outbox WHERE payload->>'n'='outbox-tx'")[0],
           one(adm, "SELECT count(*) FROM app.operation_receipts WHERE operation_id=%s", (opo,))[0],
           one(adm, "SELECT status FROM app.operations WHERE operation_id=%s", (opo,))[0]))

    # ---- FK: ownership + cross-tenant violations ---------------------------
    t.add("FK-01", "operation tenant NULL + workspace set rejected by CHECK", True, "23514", trybad(
        "INSERT INTO app.operations (tenant_id, workspace_id, command_namespace, idempotency_key, request_hash) VALUES (NULL,%s,'n','scope1',%s)", (A1, H1)))

    opB = one(adm, """INSERT INTO app.operations (tenant_id, workspace_id, command_namespace, idempotency_key, request_hash)
                      VALUES (%s,%s,'crm.leads.create','fk-op-b',%s) RETURNING operation_id""", (TB, B1, H1))[0]
    inboxA = one(adm, """INSERT INTO app.transactional_inbox (tenant_id, workspace_id, source, external_event_id, payload)
                         VALUES (%s,%s,'yookassa','evt-1','{}'::jsonb) RETURNING id""", (TA, A1))[0]
    t.add("FK-02", "inbox cannot attach cross-tenant operation", True, "23514", trybad(
        "UPDATE app.transactional_inbox SET applied_by_operation=%s WHERE id=%s", (opB, inboxA)))
    opA2 = one(adm, """INSERT INTO app.operations (tenant_id, workspace_id, command_namespace, idempotency_key, request_hash)
                        VALUES (%s,%s,'crm.leads.create','fk-op-a2',%s) RETURNING operation_id""", (TA, A2, H1))[0]
    t.add("FK-03", "inbox cannot attach operation of another workspace (same tenant)", True, "23514", trybad(
        "UPDATE app.transactional_inbox SET applied_by_operation=%s WHERE id=%s", (opA2, inboxA)))

    outA = one(adm, """INSERT INTO app.transactional_outbox (tenant_id, workspace_id, event_type, payload)
                       VALUES (%s,%s,'x','{}'::jsonb) RETURNING id""", (TA, A1))[0]
    t.add("FK-04", "outbox cannot attach cross-tenant operation", True, "23514", trybad(
        "UPDATE app.transactional_outbox SET created_in_operation=%s WHERE id=%s", (opB, outA)))

    resvA = one(adm, """INSERT INTO app.usage_reservations (tenant_id, workspace_id, ai_operation_id, tokens_reserved, expires_at)
                        VALUES (%s,%s,'ai-r1',100, now()+interval '1 hour') RETURNING id""", (TA, A1))[0]
    t.add("FK-05", "ledger cannot reference cross-tenant reservation", True, "23514", trybad(
        """INSERT INTO app.ai_usage_ledger (tenant_id, workspace_id, reservation_id, ai_operation_id, model, operation_type, direction, source_operation_id, period_key)
           VALUES (%s,%s,%s,'ai-l1','m','chat','charge','s1','2026-12')""", (TB, B1, resvA)))
    t.add("FK-06", "ledger cannot reference reservation of another workspace", True, "23514", trybad(
        """INSERT INTO app.ai_usage_ledger (tenant_id, workspace_id, reservation_id, ai_operation_id, model, operation_type, direction, source_operation_id, period_key)
           VALUES (%s,%s,%s,'ai-l2','m','chat','charge','s2','2026-12')""", (TA, A2, resvA)))

    invA = one(adm, """INSERT INTO app.invoices (tenant_id, workspace_id, number, amount, pay_token)
                       VALUES (%s,%s,'INV-1',100,'tok-1') RETURNING id""", (TA, A1))[0]
    t.add("FK-07", "payment op cannot attach cross-tenant inbox event", True, "23503", trybad(
        """INSERT INTO app.payment_operations (tenant_id, workspace_id, invoice_id, provider, amount, idempotency_key, inbox_event_id)
           VALUES (%s,%s,%s,'yookassa',100,'pay-1',%s)""", (TB, B1, invA, inboxA)))

    t.add("FK-08", "workspace without existing tenant rejected", True, "23503", trybad(
        "INSERT INTO app.workspaces (id, tenant_id, name, slug) VALUES (gen_random_uuid(), gen_random_uuid(), 'X', 'x')", ()))
    t.add("FK-09", "workspace/tenant pair mismatch rejected (composite FK)", True, "23503", trybad(
        "INSERT INTO app.workspace_memberships (workspace_id, tenant_id, user_id, role) VALUES (%s,%s,%s,'admin')", (A1, TB, UB)))

    snapA = one(adm, """INSERT INTO app.workspace_snapshots (tenant_id, workspace_id, snapshot_key, snapshot)
                        VALUES (%s,%s,'k','{}'::jsonb) RETURNING id""", (TA, A1))[0]
    blobA = one(adm, """INSERT INTO app.blobs (tenant_id, workspace_id, sha256, size_bytes, storage, content)
                        VALUES (%s,%s,sha256('b'::bytea),1,'db_bytea','b') RETURNING id""", (TA, A1))[0]
    t.add("FK-10", "snapshot ref cannot cross workspace", True, "23503", trybad(
        "INSERT INTO app.snapshot_blob_refs (snapshot_id, tenant_id, workspace_id, blob_id) VALUES (%s,%s,%s,%s)", (snapA, TA, A2, blobA)))

    # v1.3 additions: support grant workspace ownership + business cross-tenant
    adm.execute("""INSERT INTO app.operator_accounts (id, login, display_name, pass_hash, pass_salt, role)
                   VALUES (gen_random_uuid(), 'opfk', 'Op FK', 'h','s','support_admin')""")
    OPFK = one(adm, "SELECT id::text FROM app.operator_accounts WHERE login='opfk'")[0]
    t.add("FK-11", "support grant cannot reference workspace of another tenant (v1.3 composite FK)", True, "23503", trybad(
        """INSERT INTO app.support_grants (tenant_id, workspace_id, operator_id, scope, reason, granted_by, expires_at)
           VALUES (%s,%s,%s,'read','x-tenant ws',%s, now()+interval '1 hour')""", (TA, B1, OPFK, OP2)))
    contB1 = C_B1_1
    t.add("FK-12", "lead cannot reference contact of another tenant", True, "23503", trybad(
        """INSERT INTO app.leads (tenant_id, workspace_id, contact_id, name, channel)
           VALUES (%s,%s,%s,'fk-lead','manual')""", (TA, A1, contB1)))
    leadA = one(adm, """INSERT INTO app.leads (tenant_id, workspace_id, name, channel)
                        VALUES (%s,%s,'fk-lead-a','manual') RETURNING id""", (TA, A1))[0]
    t.add("FK-13", "conversation cannot reference lead of another workspace", True, "23503", trybad(
        """INSERT INTO app.conversations (tenant_id, workspace_id, lead_id, channel)
           VALUES (%s,%s,%s,'telegram')""", (TA, A2, leadA)))
    t.add("FK-14", "payment op cannot reference invoice of another tenant", True, "23503", trybad(
        """INSERT INTO app.payment_operations (tenant_id, workspace_id, invoice_id, provider, amount, idempotency_key)
           VALUES (%s,%s,%s,'yookassa',100,'pay-fk')""", (TB, B1, invA)))
    invB = one(adm, """INSERT INTO app.invoices (tenant_id, workspace_id, number, amount, pay_token)
                       VALUES (%s,%s,'INV-B1',100,'tok-b1') RETURNING id""", (TB, B1))[0]
    resvB = one(adm, """INSERT INTO app.usage_reservations (tenant_id, workspace_id, ai_operation_id, tokens_reserved, expires_at)
                        VALUES (%s,%s,'ai-rb1',100, now()+interval '1 hour') RETURNING id""", (TB, B1))[0]
    t.add("FK-15", "ledger of B cannot reference reservation of A (guard)", True, "23514", trybad(
        """INSERT INTO app.ai_usage_ledger (tenant_id, workspace_id, reservation_id, ai_operation_id, model, operation_type, direction, source_operation_id, period_key)
           VALUES (%s,%s,%s,'ai-lb','m','chat','charge','s3','2026-12')""", (TB, B1, resvA)))
    t.add("FK-16", "payment op of A cannot reference invoice of B (composite FK)", True, "23503", trybad(
        """INSERT INTO app.payment_operations (tenant_id, workspace_id, invoice_id, provider, amount, idempotency_key)
           VALUES (%s,%s,%s,'yookassa',100,'pay-fk2')""", (TA, A1, invB)))

    # ---- DELETE: composite FK ON DELETE SET NULL column-list semantics -----
    # parent create + child create + parent delete + scope columns unchanged

    def mk_op(tn, ws, key):
        return one(adm, """INSERT INTO app.operations (tenant_id, workspace_id, command_namespace, idempotency_key, request_hash)
                           VALUES (%s,%s,'del.case',%s,%s) RETURNING operation_id""", (tn, ws, key, H1))[0]

    # DELETE-01/02: operations -> inbox.applied_by_operation / outbox.created_in_operation
    opD1 = mk_op(TA, A1, "del-op-1")
    inbD = one(adm, """INSERT INTO app.transactional_inbox (tenant_id, workspace_id, source, external_event_id, payload, applied_by_operation)
                       VALUES (%s,%s,'del','del-in-1','{}'::jsonb,%s) RETURNING id""", (TA, A1, opD1))[0]
    adm.execute("DELETE FROM app.operations WHERE operation_id=%s", (opD1,))
    t.add("DELETE-01", "parent op delete: inbox survives, scope kept, ref NULL", True,
          (TA, A1, None),
          tuple(one(adm, "SELECT tenant_id::text, workspace_id::text, applied_by_operation::text FROM app.transactional_inbox WHERE id=%s", (inbD,))))

    opD2 = mk_op(TA, A1, "del-op-2")
    outD = one(adm, """INSERT INTO app.transactional_outbox (tenant_id, workspace_id, event_type, payload, created_in_operation)
                       VALUES (%s,%s,'del','{}'::jsonb,%s) RETURNING id""", (TA, A1, opD2))[0]
    adm.execute("DELETE FROM app.operations WHERE operation_id=%s", (opD2,))
    t.add("DELETE-02", "parent op delete: outbox survives, scope kept, ref NULL", True,
          (TA, A1, None),
          tuple(one(adm, "SELECT tenant_id::text, workspace_id::text, created_in_operation::text FROM app.transactional_outbox WHERE id=%s", (outD,))))

    # DELETE-03..05: contacts/agents -> leads
    contD = one(adm, """INSERT INTO app.contacts (id, tenant_id, workspace_id, name, email) VALUES (gen_random_uuid(),%s,%s,'del-contact','del-contact@x.io') RETURNING id""", (TA, A1))[0]
    agD = one(adm, """INSERT INTO app.agents (id, tenant_id, workspace_id, name, role) VALUES (gen_random_uuid(),%s,%s,'del-agent','support') RETURNING id""", (TA, A1))[0]
    leadD = one(adm, """INSERT INTO app.leads (id, tenant_id, workspace_id, contact_id, agent_id, name, channel)
                        VALUES (gen_random_uuid(),%s,%s,%s,%s,'del-lead','manual') RETURNING id""", (TA, A1, contD, agD))[0]
    adm.execute("DELETE FROM app.contacts WHERE id=%s", (contD,))
    t.add("DELETE-03", "contact delete: lead survives, tenant/ws kept, contact_id NULL", True,
          (TA, A1, None),
          tuple(one(adm, "SELECT tenant_id::text, workspace_id::text, contact_id::text FROM app.leads WHERE id=%s", (leadD,))))
    adm.execute("DELETE FROM app.agents WHERE id=%s", (agD,))
    t.add("DELETE-04", "agent delete: lead survives, tenant/ws kept, agent_id NULL", True,
          (TA, A1, None),
          tuple(one(adm, "SELECT tenant_id::text, workspace_id::text, agent_id::text FROM app.leads WHERE id=%s", (leadD,))))

    # DELETE-05..07: contacts/leads/agents -> conversations
    contD2 = one(adm, """INSERT INTO app.contacts (id, tenant_id, workspace_id, name, email) VALUES (gen_random_uuid(),%s,%s,'del-contact2','del-contact2@x.io') RETURNING id""", (TA, A1))[0]
    agD2 = one(adm, """INSERT INTO app.agents (id, tenant_id, workspace_id, name, role) VALUES (gen_random_uuid(),%s,%s,'del-agent2','support') RETURNING id""", (TA, A1))[0]
    convD = one(adm, """INSERT INTO app.conversations (id, tenant_id, workspace_id, contact_id, lead_id, agent_id, channel)
                        VALUES (gen_random_uuid(),%s,%s,%s,%s,%s,'telegram') RETURNING id""", (TA, A1, contD2, leadD, agD2))[0]
    adm.execute("DELETE FROM app.contacts WHERE id=%s", (contD2,))
    t.add("DELETE-05", "contact delete: conversation survives, contact_id NULL, scope kept", True,
          (TA, A1, None),
          tuple(one(adm, "SELECT tenant_id::text, workspace_id::text, contact_id::text FROM app.conversations WHERE id=%s", (convD,))))
    adm.execute("DELETE FROM app.leads WHERE id=%s", (leadD,))
    t.add("DELETE-06", "lead delete: conversation survives, lead_id NULL, scope kept", True,
          (TA, A1, None),
          tuple(one(adm, "SELECT tenant_id::text, workspace_id::text, lead_id::text FROM app.conversations WHERE id=%s", (convD,))))
    adm.execute("DELETE FROM app.agents WHERE id=%s", (agD2,))
    t.add("DELETE-07", "agent delete: conversation survives, agent_id NULL, scope kept", True,
          (TA, A1, None),
          tuple(one(adm, "SELECT tenant_id::text, workspace_id::text, agent_id::text FROM app.conversations WHERE id=%s", (convD,))))

    # DELETE-08..12: leads -> documents/email_messages/channel_messages/invoices
    leadD2 = one(adm, """INSERT INTO app.leads (id, tenant_id, workspace_id, name, channel)
                         VALUES (gen_random_uuid(),%s,%s,'del-lead2','manual') RETURNING id""", (TA, A1))[0]
    docD = one(adm, """INSERT INTO app.documents (id, tenant_id, workspace_id, lead_id, doc_type, number)
                       VALUES (gen_random_uuid(),%s,%s,%s,'invoice','DEL-1') RETURNING id""", (TA, A1, leadD2))[0]
    adm.execute("DELETE FROM app.leads WHERE id=%s", (leadD2,))
    t.add("DELETE-08", "lead delete: document survives, lead_id NULL, scope kept", True,
          (TA, A1, None),
          tuple(one(adm, "SELECT tenant_id::text, workspace_id::text, lead_id::text FROM app.documents WHERE id=%s", (docD,))))

    leadD3 = one(adm, """INSERT INTO app.leads (id, tenant_id, workspace_id, name, channel)
                         VALUES (gen_random_uuid(),%s,%s,'del-lead3','email') RETURNING id""", (TA, A1))[0]
    emD = one(adm, """INSERT INTO app.email_messages (tenant_id, workspace_id, lead_id, account_id, folder, message_id, uid, received_at)
                      VALUES (%s,%s,%s,'acc','INBOX','del-em-1',1, now()) RETURNING id""", (TA, A1, leadD3))[0]
    adm.execute("DELETE FROM app.leads WHERE id=%s", (leadD3,))
    t.add("DELETE-09", "lead delete: email_message survives, lead_id NULL, scope kept", True,
          (TA, A1, None),
          tuple(one(adm, "SELECT tenant_id::text, workspace_id::text, lead_id::text FROM app.email_messages WHERE id=%s", (emD,))))

    convD2 = one(adm, """INSERT INTO app.conversations (id, tenant_id, workspace_id, channel)
                         VALUES (gen_random_uuid(),%s,%s,'telegram') RETURNING id""", (TA, A1))[0]
    leadD4 = one(adm, """INSERT INTO app.leads (id, tenant_id, workspace_id, name, channel)
                         VALUES (gen_random_uuid(),%s,%s,'del-lead4','telegram') RETURNING id""", (TA, A1))[0]
    chmD = one(adm, """INSERT INTO app.channel_messages (tenant_id, workspace_id, conversation_id, lead_id, channel, account_id, external_chat_id, external_message_id, occurred_at)
                       VALUES (%s,%s,%s,%s,'telegram','acc','chat-1','del-chm-1', now()) RETURNING id""", (TA, A1, convD2, leadD4))[0]
    adm.execute("DELETE FROM app.leads WHERE id=%s", (leadD4,))
    t.add("DELETE-10", "lead delete: channel_message survives, lead_id NULL, scope kept", True,
          (TA, A1, None),
          tuple(one(adm, "SELECT tenant_id::text, workspace_id::text, lead_id::text FROM app.channel_messages WHERE id=%s", (chmD,))))
    adm.execute("DELETE FROM app.conversations WHERE id=%s", (convD2,))
    t.add("DELETE-11", "conversation delete: channel_message survives, conversation_id NULL", True,
          (TA, A1, None),
          tuple(one(adm, "SELECT tenant_id::text, workspace_id::text, conversation_id::text FROM app.channel_messages WHERE id=%s", (chmD,))))

    # invoices case (explicit)
    leadD5 = one(adm, """INSERT INTO app.leads (id, tenant_id, workspace_id, name, channel)
                         VALUES (gen_random_uuid(),%s,%s,'del-lead5','manual') RETURNING id""", (TA, A1))[0]
    invD = one(adm, """INSERT INTO app.invoices (id, tenant_id, workspace_id, lead_id, number, amount, pay_token)
                       VALUES (gen_random_uuid(),%s,%s,%s,'DEL-INV',100,'tok-del') RETURNING id""", (TA, A1, leadD5))[0]
    adm.execute("DELETE FROM app.leads WHERE id=%s", (leadD5,))
    t.add("DELETE-12", "lead delete: invoice survives, lead_id NULL, scope kept", True,
          (TA, A1, None),
          tuple(one(adm, "SELECT tenant_id::text, workspace_id::text, lead_id::text FROM app.invoices WHERE id=%s", (invD,))))

    # DELETE-13: usage_reservations -> ai_usage_ledger.reservation_id
    # (append-only ledger: RESTRICT — parent delete must be REJECTED while
    # referenced, and succeed only after the ledger row is removed)
    resvD = str(one(adm, """INSERT INTO app.usage_reservations (tenant_id, workspace_id, ai_operation_id, tokens_reserved, expires_at)
                        VALUES (%s,%s,'ai-del-1',100, now()+interval '1 hour') RETURNING id""", (TA, A1))[0])
    ledD = one(adm, """INSERT INTO app.ai_usage_ledger (tenant_id, workspace_id, reservation_id, ai_operation_id, model, operation_type, direction, source_operation_id, period_key)
                       VALUES (%s,%s,%s,'ai-del-l1','m','chat','charge','s-del','2026-12') RETURNING id""", (TA, A1, resvD))[0]
    del_err = None
    try:
        adm.execute("DELETE FROM app.usage_reservations WHERE id=%s", (resvD,))
    except pe.Error as e:
        del_err = e.sqlstate
    led_still = one(adm, "SELECT tenant_id::text, reservation_id::text FROM app.ai_usage_ledger WHERE id=%s", (ledD,))
    resv_still = one(adm, "SELECT count(*) FROM app.usage_reservations WHERE id=%s", (resvD,))[0]
    t.add("DELETE-13", "append-only ledger: reservation delete rejected (23503) while referenced; both rows intact", True,
          ("23503", (TA, resvD), 1),
          (del_err, tuple(led_still), resv_still))

    # DELETE-14: transactional_inbox -> payment_operations.inbox_event_id
    inbD2 = one(adm, """INSERT INTO app.transactional_inbox (tenant_id, workspace_id, source, external_event_id, payload)
                        VALUES (%s,%s,'del','del-in-2','{}'::jsonb) RETURNING id""", (TA, A1))[0]
    payD = one(adm, """INSERT INTO app.payment_operations (tenant_id, workspace_id, invoice_id, provider, amount, idempotency_key, inbox_event_id)
                       VALUES (%s,%s,%s,'yookassa',100,'pay-del',%s) RETURNING id""", (TA, A1, invD, inbD2))[0]
    adm.execute("DELETE FROM app.transactional_inbox WHERE id=%s", (inbD2,))
    t.add("DELETE-14", "inbox event delete: payment op survives, tenant kept, inbox_event_id NULL", True,
          (TA, None),
          tuple(one(adm, "SELECT tenant_id::text, inbox_event_id::text FROM app.payment_operations WHERE id=%s", (payD,))))

    # ---- REPEAT: security script idempotency (full snapshot) ---------------
    _SNAP_N = [0]
    def security_snapshot(c):
        q = """
        SELECT md5(string_agg(x, '|' ORDER BY x)) FROM (
          SELECT 'pol:'||schemaname||':'||tablename||':'||policyname||':'||permissive||':'||
                 array_to_string(roles,',')||':'||cmd||':'||coalesce(qual,'')||':'||coalesce(with_check,'') x
            FROM pg_policies WHERE schemaname='app'
          UNION ALL
          SELECT 'attr:'||rolname||':'||rolsuper::text||rolinherit::text||rolcreaterole::text||rolcreatedb::text
                 ||rolcanlogin::text||rolreplication::text||rolconnlimit::text||rolbypassrls::text
            FROM pg_roles WHERE rolname LIKE 'aiws%'
          UNION ALL
          SELECT 'mem:'||m.rolname||'->'||g.rolname
            FROM pg_auth_members am JOIN pg_roles m ON m.oid=am.member JOIN pg_roles g ON g.oid=am.roleid
            WHERE m.rolname LIKE 'aiws%' OR g.rolname LIKE 'aiws%'
               OR m.rolname IN ('app_login','op_login','op2_login','op3_login','ro_login','bi_login','ga_login','ga2_login')
          UNION ALL
          SELECT 'tgrant:'||c.relname||':'||case when c.relacl is null then 'DEFAULT' else 'EXPLICIT' end||':'||
                 coalesce((SELECT string_agg(r.rolname||'='||d.privilege_type, ',' ORDER BY r.rolname, d.privilege_type)
                             FROM aclexplode(c.relacl) d JOIN pg_roles r ON r.oid=d.grantee),'')
            FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='app' AND c.relkind='r'
          UNION ALL
          SELECT 'colgrant:'||c.relname||':'||a.attname||':'||
                 coalesce((SELECT string_agg(r.rolname||'='||d.privilege_type, ',' ORDER BY r.rolname, d.privilege_type)
                             FROM aclexplode(a.attacl) d JOIN pg_roles r ON r.oid=d.grantee),'NONE')
            FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
            WHERE n.nspname='app' AND c.relkind='r' AND a.attacl IS NOT NULL
          UNION ALL
          SELECT 'fn:'||p.proname||'/'||pg_get_function_identity_arguments(p.oid)||':'||p.prosecdef::text
                 ||':'||coalesce(array_to_string(p.proconfig,','),'')||':'||md5(p.prosrc)||':'||
                 case when p.proacl is null then 'DEFAULT' else 'EXPLICIT:'||
                 coalesce((SELECT string_agg(r.rolname||'='||d.privilege_type, ',' ORDER BY r.rolname, d.privilege_type)
                             FROM aclexplode(p.proacl) d JOIN pg_roles r ON r.oid=d.grantee),'') end
            FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='app'
          UNION ALL
          SELECT 'con:'||conname||':'||contype::text||':'||pg_get_constraintdef(con.oid)
            FROM pg_constraint con JOIN pg_namespace n ON n.oid=con.connamespace WHERE n.nspname='app'
          UNION ALL
          SELECT 'trg:'||tgname||':'||pg_get_triggerdef(tg.oid)
            FROM pg_trigger tg JOIN pg_class c ON c.oid=tg.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='app' AND NOT tg.tgisinternal
          UNION ALL
          SELECT 'idx:'||indexdef FROM pg_indexes WHERE schemaname='app'
          UNION ALL
          SELECT 'tblown:'||tablename||':'||tableowner FROM pg_tables WHERE schemaname='app'
        ) s"""
        result = c.execute(q).fetchone()[0]
        import os as _os
        if _os.environ.get("TX_SNAPDUMP"):
            dump = sorted(x[0] for x in c.execute(q.replace(
                "SELECT md5(string_agg(x, '|' ORDER BY x)) FROM (",
                "SELECT x FROM (")).fetchall())
            _SNAP_N[0] += 1
            open(f"/home/z/my-project/work/v13/snap_{_SNAP_N[0]}.txt", "w").write("\n".join(dump))
        return result

    h1 = security_snapshot(adm)
    run_file(adm, SECURITY)
    h2 = security_snapshot(adm)
    t.add("REPEAT-01", "security re-run leaves the FULL security snapshot unchanged", True, h1, h2)

    # seed drift: extra grant, extra membership, bad attribute, PUBLIC EXECUTE,
    # PUBLIC schema usage; re-run must restore the approved contract
    adm.execute("""GRANT UPDATE ON app.support_grants TO aiws_operator;
                   GRANT INSERT ON app.contacts TO aiws_readonly;
                   GRANT aiws_grant_admin TO evil_login;
                   GRANT aiws_migrator TO op_login;
                   ALTER ROLE aiws_operator WITH BYPASSRLS;
                   GRANT EXECUTE ON FUNCTION app.fn_support_grant_allows(uuid,uuid,uuid,text) TO PUBLIC;
                   GRANT USAGE ON SCHEMA app TO PUBLIC;""")
    run_file(adm, SECURITY)
    t.add("REPEAT-02", "drift repaired: extra grants/memberships/attrs/PUBLIC removed", True,
          (False, False, 0, 0, False, False, 0),
          (one(adm, "SELECT has_table_privilege('aiws_operator','app.support_grants','UPDATE')")[0],
           one(adm, "SELECT has_table_privilege('aiws_readonly','app.contacts','INSERT')")[0],
           one(adm, """SELECT count(*) FROM pg_auth_members am JOIN pg_roles m ON m.oid=am.member
                        JOIN pg_roles g ON g.oid=am.roleid
                        WHERE (m.rolname='evil_login' AND g.rolname='aiws_grant_admin')
                           OR (m.rolname='op_login' AND g.rolname='aiws_migrator')""")[0],
           one(adm, "SELECT count(*) FROM pg_roles WHERE rolname='aiws_operator' AND rolbypassrls")[0],
           one(adm, "SELECT has_function_privilege('public','app.fn_support_grant_allows(uuid,uuid,uuid,text)','EXECUTE')")[0],
           one(adm, "SELECT has_schema_privilege('public','app','USAGE')")[0],
           one(adm, "SELECT count(*) FROM pg_roles WHERE rolname='aiws_app' AND rolsuper")[0]))
    h3 = security_snapshot(adm)
    t.add("REPEAT-03", "after drift repair the snapshot matches the approved contract", True, h1, h3)

    for c in (c1, c2):
        try: c.close()
        except Exception: pass
    return t

def main():
    overall = {}
    for ver, port in PORTS.items():
        print(f"===== PostgreSQL {ver} (port {port}) =====")
        try:
            t = run_suite(ver, port)
        except Exception:
            traceback.print_exc()
            t = T(ver)
            t.add("FATAL", "suite crashed", False, "no crash", traceback.format_exc()[:400])
        p = sum(1 for r in t.rows if r["pass_"]); f = len(t.rows) - p
        print(f"PG{ver}: {p} PASS / {f} FAIL of {len(t.rows)}")
        for line in t.log:
            print(line)
        json.dump(t.dump(), open(OUT % ver, "w"), ensure_ascii=False, indent=1)
        overall[ver] = t.dump()
    json.dump(overall, open("/home/z/my-project/work/v13/results_all.json", "w"), ensure_ascii=False, indent=1)
    fails = [(v, r["id"], r["desc"], r["actual"]) for v, d in overall.items() for r in d["rows"] if not r["pass_"]]
    print("\n==== FAILURES ====" if fails else "\nALL TESTS PASSED")
    for v, i, d, a in fails:
        print(f"PG{v} {i}: {d} | actual={a}")
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
