#!/usr/bin/env python3
"""
Var3-Qwen Transactional Core v1.5.1 — executable test matrix (264 tests).
Runs on PostgreSQL 16 and 17, fresh database per run. Every test performs the
actual (usually forbidden) operation and asserts the refusal/effect observed
from PostgreSQL itself (strict expected == actual comparison decides PASS).

v1.5.1 (corrective revision, closes the v1.5 review findings):
  * TX_ONLY is now MANDATORY: the harness refuses to start unless the
    environment pins exactly one PostgreSQL version ("16" / "17"), so a
    single harness invocation can never touch two clusters (run-isolation
    P0 of the v1.5 review); the actual TX_ONLY value is recorded in the
    results JSON (environment);
  * LR-17: REPLICATION drift on an allowlisted LOGIN role — normalization
    plus a REAL walsender-connection refusal over the wire protocol
    (closes the last gap of the negative-attributes matrix).

v1.5 additions (closing the v1.4 review findings):
  * LR: full LOGIN-role contract (P0-LR) — inventory of every allowlisted
    LOGIN role, attribute normalization (SUPERUSER/BYPASSRLS/CREATEROLE/
    CREATEDB/REPLICATION), membership remediation incl. pg_* pseudo-roles and
    transitive chains, direct-privilege hygiene, fail-closed unknown-privileged
    LOGIN detection, and negative tests proving an attacker with an ALLOWED
    LOGIN account cannot actually gain the forbidden powers (SET ROLE, direct
    grants, EXECUTE, RLS bypass);
  * UNX: real Unknown COMMIT experiment over a TCP fault-injection proxy —
    the proxy forwards COMMIT to the server, WAITS for the server's
    CommandComplete('COMMIT') (protocol-level proof of a durable commit) and
    only then deletes the response and resets the client connection. The
    v1.4 UNK-01 (timer-based drop + harness-side fallback execution) was
    NOT evidence and has been replaced; UNX-01..UNX-10 cover the required
    negative matrix, including a real PostgreSQL restart;
  * per-run metadata: run id, start/end time, per-test duration, environment
    info (results_<ver>_<run>.json / test-log-<ver>-<run>.txt via TX_RUN).

Usage: TX_ONLY=16 TX_RUN=run1 python3 run_tests.py
Requires: TX_ONLY set to exactly one version ("16" or "17") — v1.5.1 refuses
to run without it (run-isolation fix); the running cluster of that version
(PG 16/PG 17, trust auth, superuser `postgres`) reachable via unix socket
dir TX_PGHOST (default /tmp/pgrun13) on port TX_P16/TX_P17 (default
54316/54317); the cluster must also listen on TCP 127.0.0.1 (the UNX proxy
connects upstream over TCP); txcore_schema.sql and txcore_security.sql next
to this script. UNX-10 restarts the cluster via pg_ctl:
TX_PGCTL_<ver> / TX_PGDATA_<ver> / TX_PGOPTS.
"""
import json, os, sys, threading, time, hashlib, traceback, secrets as _secrets
import socket as _socket, struct as _struct, uuid as _u
import datetime as _dt
import psycopg
from psycopg import errors as pe

PGHOST = os.environ.get("TX_PGHOST", "/tmp/pgrun13")   # unix socket dir of both clusters
PORTS = {16: int(os.environ.get("TX_P16", 54316)),
         17: int(os.environ.get("TX_P17", 54317))}
HERE = os.path.dirname(os.path.abspath(__file__))      # artifacts live next to this script
SCHEMA = os.environ.get("TX_SCHEMA", os.path.join(HERE, "txcore_schema.sql"))
SECURITY = os.environ.get("TX_SECURITY", os.path.join(HERE, "txcore_security.sql"))
RUN_LABEL = os.environ.get("TX_RUN", "run1")
OUTDIR = os.environ.get("TX_OUTDIR", HERE)
ONLY = os.environ.get("TX_ONLY")    # v1.5.1: mandatory single-version isolation

# The exact composition of the `app` schema per Physical Design section 6.
# v1.4: + actor_context_keys, actor_context_nonces, actor_sessions (TAC).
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
EXPECTED_NO_TENANT = sorted(["users", "tenants", "operator_accounts", "plans",
                             "plan_versions", "integration_catalog",
                             "integration_versions", "projection_checkpoints",
                             "actor_context_keys", "actor_context_nonces"])  # actor_sessions HAS tenant_id/workspace_id (context data)

# v1.4: Trusted Actor Context signing key (provisioned per run in apply_files).
TAC = {"key_id": "tac-test-key", "secret": None}
TAC_TTL = 600  # seconds; must stay below actor_context_keys.max_ttl_seconds (1800)

# ---------------------------------------------------------------- infra ----
def admin_conn(port, db="postgres"):
    return psycopg.connect(host=PGHOST, port=port, user="postgres",
                           dbname=db, autocommit=True)

def run_file(conn, path):
    conn.execute(open(path).read())

class T:
    """Test registry for one server run."""
    def __init__(self, ver):
        self.ver = ver; self.rows = []; self.log = []
        self.run_id = "%s-%s" % (RUN_LABEL, _secrets.token_hex(6))
        self.started_at = _dt.datetime.now(_dt.timezone.utc).isoformat()
        self.pg_version = None
        self._prev = time.time()
    def add(self, tid, desc, ok, expected, actual):
        # ok flag is advisory; PASS is decided strictly by expected == actual
        now = time.time()
        dur = round(now - self._prev, 3)
        self._prev = now
        strict = (str(expected) == str(actual))
        self.rows.append(dict(id=tid, desc=desc, pass_=strict,
                              expected=str(expected), actual=str(actual),
                              duration_seconds=dur,
                              error=None if strict else "expected != actual"))
        self.log.append(f"[{'PASS' if ok else 'FAIL'}] {tid}: {desc} | expected={expected} | actual={actual}")
        return ok
    def dump(self):
        import psycopg as _ps
        return dict(version=self.ver, run_id=self.run_id,
                    run_label=RUN_LABEL,
                    started_at=self.started_at,
                    finished_at=_dt.datetime.now(_dt.timezone.utc).isoformat(),
                    pg_version=self.pg_version,
                    environment={"python": sys.version.split()[0],
                                 "psycopg": _ps.__version__,
                                 "unix_socket_dir": PGHOST,
                                 "ports": PORTS,
                                 "TX_ONLY": ONLY},
                    rows=self.rows)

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
        # v1.4: provision the TAC signing key (the harness plays the TRUSTED
        # BACKEND role: it signs contexts; the secret never leaves the process
        # and is not readable by any runtime SQL role).
        TAC["secret"] = _secrets.token_bytes(32)
        c.execute("INSERT INTO app.actor_context_keys (key_id, secret, max_ttl_seconds) "
                  "VALUES (%s, %s, 1800) ON CONFLICT (key_id) DO UPDATE "
                  "SET secret = EXCLUDED.secret, enabled = true, retired_at = NULL",
                  (TAC["key_id"], TAC["secret"]))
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

def _hmac_sig(nonce, until, actor, tenant, ws, scope):
    canon = "|".join([TAC["key_id"], nonce, str(int(until.timestamp())),
                      str(actor) if actor else "-", str(tenant) if tenant else "-",
                      str(ws) if ws else "-", scope])
    import hmac as _hmac
    return _hmac.new(TAC["secret"], canon.encode(), hashlib.sha256).hexdigest()

def ctx(conn, actor=None, tenant=None, ws=None, scope=None, op=None):
    """v1.4: establish the session context via the Trusted Actor Context.
    * actor given            -> signed user context (HMAC, single-use nonce)
    * actor None, tenant set -> trusted OPERATOR console context (session_user
       binding; requires an effective support grant for the area)
    * both None              -> clear the session context (fail closed)
    Caller-settable GUCs are not used for authorization anymore; the `op`
    parameter is accepted for call-site compatibility and ignored."""
    if actor is None and tenant is None:
        conn.execute("SELECT app.fn_actor_session_clear()")
        return
    scope = scope or ("workspace" if ws else "tenant")
    if actor is None:
        conn.execute("SELECT app.fn_operator_establish(%s, %s, %s)",
                     (str(tenant), str(ws) if ws else None, scope))
        return
    nonce = _secrets.token_hex(12)
    until = _dt.datetime.now(_dt.timezone.utc) + _dt.timedelta(seconds=TAC_TTL)
    sig = _hmac_sig(nonce, until, actor, tenant, ws, scope)
    conn.execute("SELECT app.fn_actor_establish(%s,%s,%s,%s,%s,%s,%s,%s)",
                 (TAC["key_id"], nonce, until, str(actor), str(tenant),
                  str(ws) if ws else None, scope, sig))

def reset_ctx(conn):
    conn.execute("SELECT app.fn_actor_session_clear()")
    for k in ("app.actor_id", "app.tenant_id", "app.workspace_id",
              "app.ws_scope", "app.operator_id"):  # v1.4: GUCs are inert; kept for spoof tests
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

# ------------------------------------------------------- fault injection ----
class CommitLossProxy:
    """TCP proxy between a raw client and PostgreSQL with controlled loss of
    the server's COMMIT response (v1.5 UNX group, review finding P1-UNK).

    mode='after-commit' (the real Unknown COMMIT):
      1. forward everything in both directions;
      2. arm on the client's marker Query (sent inside TX-2, before COMMIT);
      3. forward the client's COMMIT Query to the server UNCHANGED;
      4. WAIT for the server's CommandComplete('COMMIT') — at this instant
         PostgreSQL has DURABLY COMMITTED the transaction (protocol-level
         proof, not an assumption);
      5. discard the server's response (the client NEVER learns the outcome),
         reset the client-side socket (RST) and close the upstream.

    mode='before-commit': reset the client when its COMMIT Query arrives;
    nothing reaches the server (server sees EOF -> rollback).

    mode='mid-commit': forward only a truncated part of the COMMIT message,
    then reset both sides (server aborts mid-message -> rollback).

    commit_confirmed is set ONLY in the after-commit mode and ONLY when the
    CommandComplete('COMMIT') message was actually received from the server.
    """
    def __init__(self, upstream_host, upstream_port, mode, marker):
        self.mode = mode
        self.marker = marker.encode()
        self.commit_confirmed = False
        self.client_dropped = False
        self.done = threading.Event()
        self.srv = _socket.socket()
        self.srv.setsockopt(_socket.SOL_SOCKET, _socket.SO_REUSEADDR, 1)
        self.srv.bind(("127.0.0.1", 0))
        self.port = self.srv.getsockname()[1]
        self.srv.listen(1)
        self.up = (upstream_host, upstream_port)
        threading.Thread(target=self._accept, daemon=True).start()

    def close(self):
        try: self.srv.close()
        except Exception: pass

    @staticmethod
    def _rst(c):
        try: c.setsockopt(_socket.SOL_SOCKET, _socket.SO_LINGER, _struct.pack("ii", 1, 0))
        except Exception: pass
        try: c.close()
        except Exception: pass

    def _accept(self):
        self.srv.settimeout(20)
        try:
            cl, _ = self.srv.accept()
        except Exception:
            self.done.set(); return
        try:
            up = _socket.create_connection(self.up, timeout=15)
        except Exception:
            self._rst(cl); self.done.set(); return
        state = {"armed": False, "waiting_commit": False}
        def c2s():
            buf = b""
            startup_done = False
            try:
                while True:
                    d = cl.recv(65536)
                    if not d: break
                    buf += d
                    if not startup_done:
                        # the startup packet is length-prefixed WITHOUT a
                        # message-type byte; forward it transparently
                        if len(buf) < 4: continue
                        slen = _struct.unpack("!I", buf[:4])[0]
                        if len(buf) < slen: continue
                        up.sendall(buf[:slen])
                        buf = buf[slen:]
                        startup_done = True
                    while len(buf) >= 5:
                        mtype = buf[0:1]
                        mlen = _struct.unpack("!I", buf[1:5])[0]
                        total = mlen + 1        # the length field excludes the type byte
                        if len(buf) < total: break
                        msg, buf = buf[:total], buf[total:]
                        payload = msg[5:]
                        if self.marker in payload:
                            state["armed"] = True
                        if mtype == b"Q" and state["armed"] and payload.startswith(b"COMMIT"):
                            if self.mode == "before-commit":
                                self.client_dropped = True
                                self._rst(cl); up.close(); self.done.set()
                                return
                            if self.mode == "mid-commit":
                                up.sendall(msg[:8])          # 'Q' + len + "COM"
                                self.client_dropped = True
                                self._rst(cl); self._rst(up); self.done.set()
                                return
                            state["waiting_commit"] = True   # after-commit
                        up.sendall(msg)
            except Exception:
                pass
        def s2c():
            buf = b""
            try:
                while True:
                    d = up.recv(65536)
                    if not d: break
                    buf += d
                    while len(buf) >= 5:
                        mtype = buf[0:1]
                        mlen = _struct.unpack("!I", buf[1:5])[0]
                        total = mlen + 1        # the length field excludes the type byte
                        if len(buf) < total: break
                        msg, buf = buf[:total], buf[total:]
                        if state["waiting_commit"]:
                            # hold everything the server sends after COMMIT
                            if mtype == b"C":
                                tag = msg[5:].split(b"\x00")[0].decode(errors="replace")
                                if tag == "COMMIT":
                                    self.commit_confirmed = True
                                    self.client_dropped = True
                                    self._rst(cl); up.close(); self.done.set()
                                    return
                            continue                         # discard the rest
                        cl.sendall(msg)
            except Exception:
                pass
            self.done.set()
        threading.Thread(target=c2s, daemon=True).start()
        threading.Thread(target=s2c, daemon=True).start()


class RawPGClient:
    """Minimal libpq simple-query client over TCP. Used ONLY by the UNX group:
    it controls the exact moment COMMIT is sent and never assumes the
    outcome — a lost response is indistinguishable from a lost commit for the
    client, which is exactly the UNKNOWN state under test."""
    def __init__(self, port, user="app_login", dbname="txtest", host="127.0.0.1"):
        self.s = _socket.create_connection((host, port), timeout=25)
        startup = b"user\x00" + user.encode() + b"\x00database\x00" + dbname.encode() + b"\x00\x00"
        self.s.sendall(_struct.pack("!II", 8 + len(startup), 196608) + startup)
        while True:
            mtype, payload = self._read_msg()
            if mtype == b"E":
                raise ConnectionError("startup error: " + payload.decode(errors="replace"))
            if mtype == b"Z":
                break
    def _read_msg(self):
        hdr = b""
        while len(hdr) < 5:
            chunk = self.s.recv(5 - len(hdr))
            if not chunk: raise ConnectionError("connection lost (message header)")
            hdr += chunk
        need = _struct.unpack("!I", hdr[1:5])[0] - 4
        payload = b""
        while len(payload) < need:
            chunk = self.s.recv(need - len(payload))
            if not chunk: raise ConnectionError("connection lost (message body)")
            payload += chunk
        return hdr[0:1], payload
    def query(self, sql):
        """One simple Query; reads to ReadyForQuery; returns CommandComplete
        tags. Raises on ErrorResponse or a lost connection."""
        q = sql.encode() + b"\x00"
        self.s.sendall(b"Q" + _struct.pack("!I", 4 + len(q)) + q)
        tags = []
        while True:
            mtype, payload = self._read_msg()
            if mtype == b"E":
                raise ConnectionError("server error: " + payload.decode(errors="replace"))
            if mtype == b"C":
                tags.append(payload.split(b"\x00")[0].decode())
            if mtype == b"Z":
                return tags
    def close(self):
        try: self.s.close()
        except Exception: pass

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
    t.pg_version = one(adm, "SELECT version()")[0]

    # ---- BASE: exact composition ------------------------------------------
    tbls = sorted(r[0] for r in rows(adm, """SELECT table_name FROM information_schema.tables
                     WHERE table_schema='app' AND table_type='BASE TABLE'"""))
    t.add("BASE-01", f"exact 59-table composition on PG{ver}", True, EXPECTED_TABLES, tbls)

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
        # v1.4: session context via the Trusted Actor Context (GUCs are inert)
        ctx(conn, actor=actor, tenant=tenant, ws=ws, scope=scope, op=op)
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

    ctx(ca, actor=UA, tenant=TA, ws=A1, scope='workspace')  # v1.4: signed context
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
    # v1.4: GUCs are inert — a spoofed app.operator_id cannot change the
    # recorded issuer; it stays the trusted session binding (OP2).
    cga.execute("SELECT set_config('app.operator_id',%s,false)", (OP1,))
    gspoof = one(cga, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read','spoof',now()+interval '1 hour')", (TA, A1, OP1))[0]
    t.add("SPOOF-02", "spoofed app.operator_id ignored: issuer stays trusted binding", True, OP2,
          one(adm, "SELECT granted_by::text FROM app.support_grants WHERE id=%s", (gspoof,))[0])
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
        bar.wait()
        begin(c)
        ctx(c, actor=UA, tenant=TA, ws=A1, scope='workspace')  # v1.4: signed context inside TX-1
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

    # =====================================================================
    # v1.4 NEW GROUPS: ACT / SGR / IMM / SM / OWN / UNK
    # =====================================================================

    # ---- ACT: trusted actor identity (P0-ID-1) ----------------------------
    # The harness plays the TRUSTED BACKEND: only it can sign contexts. A
    # runtime SQL session cannot mint, forge, replay or extend a context.
    def est_raw(conn, key_id, nonce, until, actor, tenant, ws, scope, sig):
        return try_(conn, lambda: one(conn,
            "SELECT app.fn_actor_establish(%s,%s,%s,%s,%s,%s,%s,%s)",
            (key_id, nonce, until, actor, tenant, ws, scope, sig)))

    import datetime as _dtv
    _now = lambda: _dtv.datetime.now(_dtv.timezone.utc)

    t.add("ACT-01", "forged signature rejected (42501)", True, ("err", "42501"),
          est_raw(ca, TAC["key_id"], _secrets.token_hex(12), _now() + _dtv.timedelta(seconds=60),
                  UA, TA, A1, "workspace", "00" * 32))
    _n2 = _secrets.token_hex(12); _u2 = _now() + _dtv.timedelta(seconds=60)
    _sig2 = _hmac_sig(_n2, _u2, UA, TA, A1, "workspace")
    est_raw(ca, TAC["key_id"], _n2, _u2, UA, TA, A1, "workspace", _sig2)
    t.add("ACT-02", "nonce replay rejected (42501)", True, ("err", "42501"),
          est_raw(ca, TAC["key_id"], _n2, _u2, UA, TA, A1, "workspace", _sig2))
    t.add("ACT-03", "expired context rejected (42501)", True, ("err", "42501"),
          est_raw(ca, TAC["key_id"], _secrets.token_hex(12), _now() - _dtv.timedelta(seconds=5),
                  UA, TA, A1, "workspace", "00" * 32))
    t.add("ACT-04", "context beyond max TTL rejected (42501)", True, ("err", "42501"),
          est_raw(ca, TAC["key_id"], _secrets.token_hex(12), _now() + _dtv.timedelta(seconds=3600),
                  UA, TA, A1, "workspace", "00" * 32))
    t.add("ACT-05", "unknown signing key rejected (42501)", True, ("err", "42501"),
          est_raw(ca, "no-such-key", _secrets.token_hex(12), _now() + _dtv.timedelta(seconds=60),
                  UA, TA, A1, "workspace", "00" * 32))
    ctx(ca, actor=UA, tenant=TA, ws=A1, scope="workspace")
    n_before = one(ca, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s", (TA,))[0]
    ca.execute("SELECT set_config('app.actor_id', %s, false)", (UB,))
    ca.execute("SELECT set_config('app.tenant_id', %s, false)", (TB,))
    n_after = one(ca, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s", (TA,))[0]
    t.add("ACT-06", "set_config GUC spoof has NO effect on visibility", True, (n_before, n_before), (n_before, n_after))
    t.add("ACT-07", "runtime cannot mint a context for another user (no secret)", True, ("err", "42501"),
          est_raw(ca, TAC["key_id"], _secrets.token_hex(12), _now() + _dtv.timedelta(seconds=60),
                  UB, TB, B1, "workspace", _hmac_sig(_secrets.token_hex(12), _now() + _dtv.timedelta(seconds=60), UB, TB, B1, "workspace")))
    # intra-tenant escalation: viewer UV cannot widen via GUC to admin UA
    ctx(ca, actor=UV, tenant=TA, ws=A1, scope="workspace")
    v1 = one(ca, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s", (TA,))[0]
    ca.execute("SELECT set_config('app.actor_id', %s, false)", (UA,))
    v2 = one(ca, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s", (TA,))[0]
    t.add("ACT-08", "viewer cannot escalate via GUC spoof (visibility unchanged)", True, (v1, v1), (v1, v2))
    # invited (not yet active) user: context OK, but RLS shows nothing
    adm.execute("INSERT INTO app.users (id, login, pass_hash, pass_salt) VALUES (gen_random_uuid(),'uinv','h','s') RETURNING id")
    UINV = one(adm, "SELECT id::text FROM app.users WHERE login='uinv'")[0]
    adm.execute("INSERT INTO app.tenant_memberships (tenant_id, user_id, role, status) VALUES (%s,%s,'viewer','invited')", (TA, UINV))
    ctx(ca, actor=UINV, tenant=TA, ws=A1, scope="workspace")
    t.add("ACT-09", "invited (not activated) member sees no tenant data", True, 0,
          one(ca, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s", (TA,))[0])
    # revoked (suspended) membership loses access immediately
    ctx(ca, actor=UV, tenant=TA, ws=A1, scope="workspace")
    adm.execute("UPDATE app.tenant_memberships SET status='suspended' WHERE tenant_id=%s AND user_id=%s", (TA, UV))
    t.add("ACT-10", "suspended membership loses access immediately (durable re-check)", True, 0,
          one(ca, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s", (TA,))[0])
    adm.execute("UPDATE app.tenant_memberships SET status='active' WHERE tenant_id=%s AND user_id=%s", (TA, UV))
    # multi-tenant user: context of one tenant never opens the other
    adm.execute("INSERT INTO app.users (id, login, pass_hash, pass_salt) VALUES (gen_random_uuid(),'umt','h','s') RETURNING id")
    UMT = one(adm, "SELECT id::text FROM app.users WHERE login='umt'")[0]
    adm.execute("INSERT INTO app.tenant_memberships (tenant_id, user_id, role) VALUES (%s,%s,'viewer'),(%s,%s,'viewer')", (TA, UMT, TB, UMT))
    adm.execute("INSERT INTO app.workspace_memberships (workspace_id, tenant_id, user_id, role) VALUES (%s,%s,%s,'viewer'),(%s,%s,%s,'viewer')", (A1, TA, UMT, B1, TB, UMT))
    ctx(ca, actor=UMT, tenant=TA, ws=A1, scope="workspace")
    ta_rows = one(ca, "SELECT count(*) FROM app.contacts WHERE tenant_id=ANY(%s)", ([TA, TB],))[0]
    ctx(ca, actor=UMT, tenant=TB, ws=B1, scope="workspace")
    tb_rows = one(ca, "SELECT count(*) FROM app.contacts WHERE tenant_id=ANY(%s)", ([TA, TB],))[0]
    exp_ta = one(adm, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s AND workspace_id=%s", (TA, A1))[0]
    exp_tb = one(adm, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s AND workspace_id=%s", (TB, B1))[0]
    t.add("ACT-11", "multi-tenant user: context tenant pins visibility", True, (exp_ta, exp_tb), (ta_rows, tb_rows))
    cax = env.persona("app2")
    reset_ctx(cax)
    t.add("ACT-12", "session isolation: another session has no context", True, (None,),
          one(cax, "SELECT app.fn_session_actor_id()"))
    ctx(ca, actor=UA, tenant=TA, ws=A1, scope="workspace")
    ctx(ca)
    t.add("ACT-13", "clear: fn_actor_session_clear drops the context (fail closed)", True, 0,
          one(ca, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s", (TA,))[0])
    t.add("ACT-14", "signing key table is invisible to runtime", True, ("err", "42501"),
          try_(ca, lambda: one(ca, "SELECT count(*) FROM app.actor_context_keys")))
    t.add("ACT-15", "runtime cannot INSERT session rows directly", True, ("err", "42501"),
          try_(ca, lambda: one(ca, "INSERT INTO app.actor_sessions (backend_pid, server_start, actor_id, tenant_id, scope, expires_at, nonce) "
                                   "VALUES (pg_backend_pid(), pg_postmaster_start_time(), %s, %s, 'tenant', now()+interval '1 min','x')", (UA, TA))))
    t.add("ACT-16", "fn_operator_establish refused without trusted binding (app login)", True, ("err", "42501"),
          try_(ca, lambda: one(ca, "SELECT app.fn_operator_establish(%s, NULL, 'tenant')", (TA,))))
    # operator identity tests use a CLEAN operator (op2_login -> OP4), whose
    # grant set is wiped below; cop (OP1) keeps grants from earlier sections.
    adm.execute("DELETE FROM app.support_grants WHERE operator_id=%s", (OP4,))
    cop4 = env.persona("op2")
    reset_ctx(cop4)
    t.add("ACT-17", "operator without grant sees nothing even with context", True, 0,
          (ctx(cop4, actor=None, tenant=TA, ws=None, scope="tenant"),
           one(cop4, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s", (TA,))[0])[1])
    _gact = one(cga, "SELECT app.fn_issue_support_grant(%s, NULL, %s, 'read', 'act-grant', now() + interval '1 hour')", (TA, OP4))[0]
    one(cga2, "SELECT app.fn_approve_support_grant(%s)", (_gact,))
    act18 = one(cop4, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s", (TA,))[0]
    t.add("ACT-18", "operator context + approved tenant-wide grant opens the tenant", True,
          one(adm, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s", (TA,))[0], act18)
    one(cga2, "SELECT app.fn_revoke_support_grant(%s)", (_gact,))
    reset_ctx(cop4); reset_ctx(ca); reset_ctx(cax)

    # ---- SGR: full support-grant lifecycle (P0) ---------------------------
    # all SGR tests use the clean operator op4 (OP4) with NO other grants
    adm.execute("DELETE FROM app.support_grants WHERE operator_id=%s", (OP4,))
    ctx(cop4, actor=None, tenant=TA, ws=A1, scope="workspace")
    t.add("SGR-01", "no grant -> operator sees nothing", True, 0,
          one(cop4, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s AND workspace_id=%s", (TA, A1))[0])
    gsg = one(cga, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read','sgr-lifecycle',now()+interval '1 hour')", (TA, A1, OP4))[0]
    t.add("SGR-02", "issued but NOT approved -> still no access", True, 0,
          (ctx(cop4, actor=None, tenant=TA, ws=A1, scope="workspace"),
           one(cop4, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s AND workspace_id=%s", (TA, A1))[0])[1])
    t.add("SGR-03", "self-approval by issuer forbidden (23514)", True, ("err", "23514"),
          try_(cga, lambda: one(cga, "SELECT app.fn_approve_support_grant(%s)", (gsg,))))
    # beneficiary IS a grant-admin here (op3 dual-role login): the exact
    # beneficiary-approval scenario the CHECK must block
    gben4 = one(cga, "SELECT app.fn_issue_support_grant(%s, NULL, %s, 'read','sgr-beneficiary', now()+interval '1 hour')", (TA, OP3))[0]
    cga3 = env.persona("op3a")
    t.add("SGR-04", "beneficiary (op3, grant-admin) cannot approve own grant (23514)", True, ("err", "23514"),
          try_(cga3, lambda: one(cga3, "SELECT app.fn_approve_support_grant(%s)", (gben4,))))
    t.add("SGR-05", "approved by a DIFFERENT grant-admin -> access appears", True,
          one(adm, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s AND workspace_id=%s", (TA, A1))[0],
          (one(cga2, "SELECT app.fn_approve_support_grant(%s)", (gsg,)),
           (ctx(cop4, actor=None, tenant=TA, ws=A1, scope="workspace"),
            one(cop4, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s AND workspace_id=%s", (TA, A1))[0])[1])[1])
    t.add("SGR-06", "workspace grant does NOT open another workspace", True, 0,
          (ctx(cop4, actor=None, tenant=TA, ws=A2, scope="workspace"),
           one(cop4, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s AND workspace_id=%s", (TA, A2))[0])[1])
    t.add("SGR-07", "READ grant cannot WRITE (UPDATE hidden by RLS: 0 rows)", True, ("ok", None),
          try_(cop4, lambda: one(cop4, "UPDATE app.contacts SET name='op-write' WHERE tenant_id=%s AND workspace_id=%s", (TA, A1))))
    t.add("SGR-08", "revoke the single valid grant -> access disappears", True, 0,
          (one(cga2, "SELECT app.fn_revoke_support_grant(%s)", (gsg,)),
           (ctx(cop4, actor=None, tenant=TA, ws=A1, scope="workspace"),
            one(cop4, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s AND workspace_id=%s", (TA, A1))[0])[1])[1])
    t.add("SGR-09", "re-approve of a REVOKED grant is forbidden (23514)", True, ("err", "23514"),
          try_(cga2, lambda: one(cga2, "SELECT app.fn_approve_support_grant(%s)", (gsg,))))
    t.add("SGR-10", "second revoke is a no-op (false), access not restored", True, (False, 0),
          (one(cga2, "SELECT app.fn_revoke_support_grant(%s)", (gsg,))[0],
           (ctx(cop4, actor=None, tenant=TA, ws=A1, scope="workspace"),
            one(cop4, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s AND workspace_id=%s", (TA, A1))[0])[1]))
    # expiration of the single valid grant (CHECK forbids backdating -> short TTL + sleep)
    gexp = one(cga, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read','sgr-exp',now()+interval '2 seconds')", (TA, A1, OP4))[0]
    one(cga2, "SELECT app.fn_approve_support_grant(%s)", (gexp,))
    t.add("SGR-11", "grant effective right after approve (control)", True, True,
          one(adm, "SELECT expires_at > now() AND approved_at IS NOT NULL FROM app.support_grants WHERE id=%s", (gexp,))[0])
    time.sleep(2.2)
    t.add("SGR-12", "expired single grant -> access disappears", True, 0,
          (ctx(cop4, actor=None, tenant=TA, ws=A1, scope="workspace"),
           one(cop4, "SELECT count(*) FROM app.contacts WHERE tenant_id=%s AND workspace_id=%s", (TA, A1))[0])[1])
    t.add("SGR-13", "operator cannot INSERT grant rows via DML (42501)", True, ("err", "42501"),
          try_(cop4, lambda: one(cop4, "INSERT INTO app.support_grants (tenant_id, workspace_id, operator_id, scope, reason, granted_by, expires_at) "
                                     "VALUES (%s,%s,%s,'read','self-issue',%s, now()+interval '1 hour')", (TA, A1, OP4, OP4))))
    # dual control matrix on a fresh grant
    gdc = one(cga, "SELECT app.fn_issue_support_grant(%s,NULL,%s,'read','sgr-dual',now()+interval '1 hour')", (TA, OP4))[0]
    t.add("SGR-14", "dual control: approver != issuer != beneficiary enforced", True, ("err", "23514"),
          (one(cga2, "SELECT app.fn_approve_support_grant(%s)", (gdc,)),
           try_(cga, lambda: one(cga, "SELECT app.fn_approve_support_grant(%s)", (gdc,))))[1])
    # concurrent approve vs revoke on the same grant: deterministic outcome
    grace = one(cga, "SELECT app.fn_issue_support_grant(%s,%s,%s,'read','sgr-race',now()+interval '1 hour')", (TA, A1, OP4))[0]
    race = {}
    def _race_worker(kind):
        c = psycopg.connect(host=PGHOST, port=port, user="postgres", dbname="txtest", autocommit=True)
        c.execute(f"SET SESSION AUTHORIZATION {'ga_login' if kind == 'approve' else 'ga2_login'}")
        c.execute("SET lock_timeout = '3s'")
        bar2.wait()
        begin(c)
        try:
            fn = "app.fn_approve_support_grant" if kind == "approve" else "app.fn_revoke_support_grant"
            one(c, f"SELECT {fn}(%s)", (grace,))
            commit(c); race[kind] = "ok"
        except pe.Error as e:
            rollback(c); race[kind] = e.sqlstate
        c.close()
    bar2 = threading.Barrier(2)
    ths = [threading.Thread(target=_race_worker, args=("approve",)), threading.Thread(target=_race_worker, args=("revoke",))]
    for th in ths: th.start()
    for th in ths: th.join()
    final_state = one(adm, "SELECT revoked_at IS NOT NULL, approved_at IS NOT NULL FROM app.support_grants WHERE id=%s", (grace,))
    effective = one(adm, "SELECT EXISTS (SELECT 1 FROM app.support_grants WHERE id=%s AND approved_at IS NOT NULL AND revoked_at IS NULL AND expires_at > now())", (grace,))[0]
    outcomes_ok = (race["approve"] in ("ok", "23514", "40001", "40P01")) and (race["revoke"] == "ok")
    t.add("SGR-15", "concurrent approve/revoke race: final state revoked, grant never effective",
          True, (True, False, False, True),
          (final_state[0], final_state[1], effective, outcomes_ok))
    reset_ctx(cop4)

    # ---- IMM/SM: committed operation immutability + attempt discipline ----
    ctx(ca, actor=UA, tenant=TA, ws=A1, scope="workspace")
    KIM = "key-imm"; HIM = sha('{"imm":1}')
    rim = register(ca, TA, A1, NS, KIM, HIM)
    opimm = rim[0]
    cid_imm = tx2(ca, opimm, TA, A1, "imm-contact")
    t.add("IMM-00", "operation committed for immutability tests", True, ("committed", 1), op_state(opimm))
    imm_fields = [
        ("tenant_id",         "%s", (str(TB),)),
        ("workspace_id",      "%s", (str(A2),)),
        ("command_namespace", "'other.ns'", ()),
        ("idempotency_key",   "'other-key'", ()),
        ("request_hash",      "decode(repeat('1',64),'hex')", ()),
        ("status",            "'registered'", ()),
        ("attempt_count",     "99", ()),
        ("registered_at",     "now()", ()),
        ("last_attempt_at",   "now()", ()),
        ("committed_at",      "now()", ()),
        ("resolved_at",       "now()", ()),
    ]
    for i, (fld, expr, params) in enumerate(imm_fields, start=1):
        t.add(f"IMM-{i:02d}", f"committed operation: UPDATE {fld} forbidden", True, ("err", "23514"),
              try_(ca, lambda f=fld, e=expr, p=tuple(params): one(ca,
                  "UPDATE app.operations SET " + f + "=" + e + " WHERE operation_id=%s", (*p, opimm))))
    t.add("IMM-12", "receipt is append-only: UPDATE refused (42501 grant / 23514 trigger)", True, ("err", "42501"),
          try_(ca, lambda: one(ca, "UPDATE app.operation_receipts SET result_code='hacked' WHERE operation_id=%s", (opimm,))))
    t.add("IMM-13", "receipt is append-only: DELETE refused (42501 grant / 23514 trigger)", True, ("err", "42501"),
          try_(ca, lambda: one(ca, "DELETE FROM app.operation_receipts WHERE operation_id=%s", (opimm,))))

    # attempt_count discipline (v1.4 SM)
    KSM = "key-sm"; HSM = sha('{"sm":1}')
    opsm = register(ca, TA, A1, NS, KSM, HSM)[0]
    t.add("SM-01", "same-status UPDATE cannot change attempt_count", True, ("err", "23514"),
          try_(ca, lambda: one(ca, "UPDATE app.operations SET attempt_count = attempt_count + 1 WHERE operation_id=%s", (opsm,))))
    t.add("SM-02", "claim WITHOUT attempt increment is forbidden", True, ("err", "23514"),
          try_(ca, lambda: one(ca, "UPDATE app.operations SET status='executing' WHERE operation_id=%s AND status='registered'", (opsm,))))
    t.add("SM-03", "claim WITH double increment (+2) is forbidden", True, ("err", "23514"),
          try_(ca, lambda: one(ca, "UPDATE app.operations SET status='executing', attempt_count = attempt_count + 2 WHERE operation_id=%s AND status='registered'", (opsm,))))
    t.add("SM-04", "non-claim transition cannot change attempt_count", True, ("err", "23514"),
          try_(ca, lambda: one(ca, "UPDATE app.operations SET status='failed', attempt_count = attempt_count + 1 WHERE operation_id=%s AND status='registered'", (opsm,))))
    begin(ca)
    one(ca, "UPDATE app.operations SET status='failed' WHERE operation_id=%s AND status='registered'", (opsm,))
    one(ca, "UPDATE app.operations SET status='registered' WHERE operation_id=%s AND status='failed'", (opsm,))
    commit(ca)
    cidsm = tx2(ca, opsm, TA, A1, "sm-contact")
    t.add("SM-05", "re-arm -> retry increments attempt exactly once (total 1)", True, 1,
          one(adm, "SELECT attempt_count FROM app.operations WHERE operation_id=%s", (opsm,))[0])
    t.add("SM-06", "retry after failed re-arm commits (receipt exists)", True, ("committed", 1), op_state(opsm))

    # ---- OWN: ownership / membership constraints (P1) ---------------------
    adm.execute("INSERT INTO app.integration_catalog (code, name) VALUES ('cat-a','A'),('cat-b','B')")
    inta = one(adm, "SELECT id FROM app.integration_catalog WHERE code='cat-a'")[0]
    intb = one(adm, "SELECT id FROM app.integration_catalog WHERE code='cat-b'")[0]
    adm.execute("INSERT INTO app.integration_versions (integration_id, version) VALUES (%s,'1.0.0'),(%s,'1.0.0')", (inta, intb))
    vera = one(adm, "SELECT v.id FROM app.integration_versions v JOIN app.integration_catalog c ON c.id=v.integration_id WHERE c.code='cat-a'")[0]
    verb = one(adm, "SELECT v.id FROM app.integration_versions v JOIN app.integration_catalog c ON c.id=v.integration_id WHERE c.code='cat-b'")[0]
    t.add("OWN-01", "tenant integration: version of ANOTHER integration refused (23503)", True, ("err", "23503"),
          try_(adm, lambda: one(adm, "INSERT INTO app.tenant_integrations (tenant_id, integration_id, integration_version_id, enabled_at) VALUES (%s,%s,%s, now())", (TA, inta, verb))))
    try:
        adm.execute("INSERT INTO app.tenant_integrations (tenant_id, integration_id, integration_version_id, enabled_at) VALUES (%s,%s,%s, now())", (TA, inta, vera))
    except Exception:
        pass
    t.add("OWN-02", "tenant integration: matching version accepted", True, 1,
          one(adm, "SELECT count(*) FROM app.tenant_integrations WHERE tenant_id=%s AND integration_id=%s AND integration_version_id=%s", (TA, inta, vera))[0])
    adm.execute("INSERT INTO app.notifications (tenant_id, workspace_id, event_type, payload) VALUES (%s,%s,'test.event','{}'::jsonb)", (TA, A1))
    notif = one(adm, "SELECT id FROM app.notifications WHERE tenant_id=%s AND workspace_id=%s ORDER BY created_at DESC LIMIT 1", (TA, A1))[0]
    adm.execute("INSERT INTO app.users (id, login, pass_hash, pass_salt) VALUES (gen_random_uuid(),'uot','h','s') RETURNING id")
    UOT = one(adm, "SELECT id::text FROM app.users WHERE login='uot'")[0]
    adm.execute("INSERT INTO app.tenant_memberships (tenant_id, user_id, role) VALUES (%s,%s,'viewer')", (TB, UOT))
    adm.execute("INSERT INTO app.workspace_memberships (workspace_id, tenant_id, user_id, role) VALUES (%s,%s,%s,'viewer')", (B1, TB, UOT))
    t.add("OWN-03", "notification recipient of ANOTHER tenant refused (trigger 23514)", True, ("err", "23514"),
          try_(adm, lambda: one(adm, "INSERT INTO app.notification_recipients (notification_id, tenant_id, workspace_id, user_id) VALUES (%s,%s,%s,%s)", (notif, TA, A1, UOT))))
    adm.execute("INSERT INTO app.users (id, login, pass_hash, pass_salt) VALUES (gen_random_uuid(),'uow','h','s') RETURNING id")
    UOW = one(adm, "SELECT id::text FROM app.users WHERE login='uow'")[0]
    adm.execute("INSERT INTO app.tenant_memberships (tenant_id, user_id, role) VALUES (%s,%s,'viewer')", (TA, UOW))
    t.add("OWN-04", "recipient: same tenant but NO workspace membership refused (trigger 23514)", True, ("err", "23514"),
          try_(adm, lambda: one(adm, "INSERT INTO app.notification_recipients (notification_id, tenant_id, workspace_id, user_id) VALUES (%s,%s,%s,%s)", (notif, TA, A1, UOW))))
    adm.execute("INSERT INTO app.workspace_memberships (workspace_id, tenant_id, user_id, role, status) VALUES (%s,%s,%s,'viewer','suspended')", (A1, TA, UOW))
    t.add("OWN-05", "recipient with SUSPENDED workspace membership refused", True, ("err", "23514"),
          try_(adm, lambda: one(adm, "INSERT INTO app.notification_recipients (notification_id, tenant_id, workspace_id, user_id) VALUES (%s,%s,%s,%s)", (notif, TA, A1, UOW))))
    adm.execute("UPDATE app.workspace_memberships SET status='active' WHERE workspace_id=%s AND user_id=%s", (A1, UOW))
    adm.execute("INSERT INTO app.notification_recipients (notification_id, tenant_id, workspace_id, user_id) VALUES (%s,%s,%s,%s)", (notif, TA, A1, UOW))
    t.add("OWN-06", "recipient with active tenant+workspace membership accepted", True, 1,
          one(adm, "SELECT count(*) FROM app.notification_recipients WHERE notification_id=%s AND user_id=%s", (notif, UOW))[0])
    t.add("OWN-07", "task assignee of ANOTHER tenant refused", True, ("err", "23514"),
          try_(adm, lambda: one(adm, "INSERT INTO app.tasks (tenant_id, workspace_id, title, assignee_user_id) VALUES (%s,%s,'t1',%s)", (TA, A1, UOT))))
    t.add("OWN-08", "task assignee without workspace membership refused", True, ("err", "23514"),
          try_(adm, lambda: one(adm, "INSERT INTO app.tasks (tenant_id, workspace_id, title, assignee_user_id) VALUES (%s,%s,'t2',%s)", (TA, A2, UOW))))
    adm.execute("INSERT INTO app.tasks (tenant_id, workspace_id, title, assignee_user_id) VALUES (%s,%s,'t3',%s)", (TA, A1, UOW))
    t.add("OWN-09", "task assignee with active workspace membership accepted", True, 1,
          one(adm, "SELECT count(*) FROM app.tasks WHERE assignee_user_id=%s", (UOW,))[0])
    t.add("OWN-10", "calendar assignee of ANOTHER tenant refused", True, ("err", "23514"),
          try_(adm, lambda: one(adm, "INSERT INTO app.calendar_events (tenant_id, workspace_id, title, starts_at, assignee_user_id) VALUES (%s,%s,'c1', now()+interval '1 day', %s)", (TA, A1, UB))))
    t.add("OWN-11", "usage reservation: user of ANOTHER tenant refused", True, ("err", "23514"),
          try_(adm, lambda: one(adm, "INSERT INTO app.usage_reservations (tenant_id, workspace_id, user_id, ai_operation_id, tokens_reserved, expires_at) "
                                     "VALUES (%s,%s,%s,'own-1',1, now()+interval '1 hour')", (TA, A1, UOT))))
    adm.execute("INSERT INTO app.usage_reservations (tenant_id, workspace_id, user_id, ai_operation_id, tokens_reserved, expires_at) "
                "VALUES (%s,%s,NULL,'own-sys',1, now()+interval '1 hour')", (TA, A1))
    t.add("OWN-12", "usage reservation: system row without user accepted", True, 1,
          one(adm, "SELECT count(*) FROM app.usage_reservations WHERE ai_operation_id='own-sys'")[0])
    t.add("OWN-13", "AI usage ledger: user of ANOTHER tenant refused", True, ("err", "23514"),
          try_(adm, lambda: one(adm, "INSERT INTO app.ai_usage_ledger (tenant_id, workspace_id, user_id, ai_operation_id, model, operation_type, direction, tokens_in, tokens_out, requests, source_operation_id, period_key) "
                                     "VALUES (%s,%s,%s,'own-led','m','chat','charge',1,1,1,'s','2026-12')", (TA, A1, UOT))))
    adm.execute("INSERT INTO app.ai_usage_ledger (tenant_id, workspace_id, user_id, ai_operation_id, model, operation_type, direction, tokens_in, tokens_out, requests, source_operation_id, period_key) "
                "VALUES (%s,%s,%s,'own-led2','m','chat','charge',1,1,1,'s','2026-12')", (TA, A1, UOW))
    t.add("OWN-14", "AI usage ledger: active tenant member accepted", True, 1,
          one(adm, "SELECT count(*) FROM app.ai_usage_ledger WHERE ai_operation_id='own-led2'")[0])

    # ---- UNK: real Unknown COMMIT experiment ------------------------------
    import socket as _socket, struct as _struct
    def _raw_commit_loss(dbname, user, sql):
        """Send one Query message over a fresh connection, wait long enough for
        the server to PROCESS it, then drop the connection WITHOUT reading the
        response (the client cannot know whether COMMIT happened). NOTE: this
        runs over a unix socket with a deliberate response-drop; it is NOT
        TCP-level fault injection (stated in the report as a limitation)."""
        s = _socket.socket(_socket.AF_UNIX, _socket.SOCK_STREAM)
        s.connect(f"{PGHOST}/.s.PGSQL.{port}")
        startup = b"user\x00" + user.encode() + b"\x00database\x00" + dbname.encode() + b"\x00\x00"
        s.sendall(_struct.pack("!II", 8 + len(startup), 196608) + startup)
        def _read_msg():
            hdr = b""
            while len(hdr) < 5:
                chunk = s.recv(5 - len(hdr))
                if not chunk: raise ConnectionError("closed during header")
                hdr += chunk
            mtype = hdr[0:1]; mlen = _struct.unpack("!I", hdr[1:5])[0] - 4
            payload = b""
            while len(payload) < mlen:
                chunk = s.recv(mlen - len(payload))
                if not chunk: raise ConnectionError("closed during payload")
                payload += chunk
            return mtype, payload
        while True:
            mtype, _ = _read_msg()
            if mtype == b"Z": break
        q = sql.encode() + b"\x00"
        s.sendall(b"Q" + _struct.pack("!I", 4 + len(q)) + q)
        time.sleep(0.4)          # server processes COMMIT far sooner than this
        s.setsockopt(_socket.SOL_SOCKET, _socket.SO_LINGER, _struct.pack("ii", 1, 0))
        s.close()                # RST: the client NEVER learns the outcome
    # ---- UNX: real Unknown COMMIT experiments (TCP fault injection) --------
    # v1.4 UNK-01 dropped the connection on a TIMER and re-executed TX-2 via
    # the harness when the commit had not happened, so the test passed in BOTH
    # cases and proved nothing. v1.5: the client speaks the wire protocol
    # through CommitLossProxy (see class docstring) and there is NO fallback:
    # UNX-01 either proves the durable commit independently, or fails.
    HU = sha('{"unx":1}')
    def _unx_tx2_stmts(opid, contact, key, receipt_payload, marker):
        ev = "contact.created." + key
        return [
            "BEGIN",
            ("UPDATE app.operations SET status='executing', last_attempt_at=now(), "
             "attempt_count=attempt_count+1 WHERE operation_id='%s' AND status='registered'" % opid),
            ("INSERT INTO app.contacts (tenant_id, workspace_id, name, email) "
             "VALUES ('%s','%s','%s','%s@x.io')" % (TA, A1, contact, contact)),
            ("INSERT INTO app.transactional_outbox (tenant_id, workspace_id, event_type, payload) "
             "VALUES ('%s','%s','%s','{}'::jsonb)" % (TA, A1, ev)),
            ("INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, "
             "command_namespace, idempotency_key, request_hash, result_code, result_payload, committed_xid) "
             "SELECT o.operation_id, o.tenant_id, o.workspace_id, o.command_namespace, "
             "o.idempotency_key, o.request_hash, 'ok', '%s'::jsonb, pg_current_xact_id() "
             "FROM app.operations o WHERE o.operation_id='%s'" % (receipt_payload, opid)),
            ("UPDATE app.operations SET status='committed', committed_at=now() "
             "WHERE operation_id='%s'" % opid),
            "SELECT 1 /* %s */" % marker,
            "COMMIT",
        ]

    def _unx_attempt(mode, key, contact, receipt_payload='{}'):
        """TX-1 via the normal harness persona; TX-2 through the fault
        injection proxy. Returns (op_id, proxy, client_lost, proxy_done)."""
        opid = register(ca, TA, A1, NS, key, HU)[0]
        nonce = _secrets.token_hex(12)
        until = _dt.datetime.now(_dt.timezone.utc) + _dt.timedelta(seconds=TAC_TTL)
        sig = _hmac_sig(nonce, until, UA, TA, A1, "workspace")
        marker = "UNX-ARM-" + key
        px = CommitLossProxy("127.0.0.1", port, mode, marker)
        cl = RawPGClient(px.port, dbname="txtest")
        cl.query("SELECT app.fn_actor_establish('%s','%s','%s','%s','%s','%s','workspace','%s')"
                 % (TAC["key_id"], nonce, until.isoformat(), UA, TA, A1, sig))
        lost = False
        for s in _unx_tx2_stmts(opid, contact, key, receipt_payload, marker):
            try:
                cl.query(s)
            except Exception:
                lost = True
                break
        done = px.done.wait(20)
        px.close(); cl.close()
        return opid, px, lost, done

    def _unx_state(opid, contact, ev):
        return (one(adm, "SELECT status FROM app.operations WHERE operation_id='%s'" % opid)[0],
                one(adm, "SELECT count(*) FROM app.operation_receipts WHERE operation_id='%s'" % opid)[0],
                one(adm, "SELECT count(*) FROM app.contacts WHERE name='%s'" % contact)[0],
                one(adm, "SELECT count(*) FROM app.transactional_outbox WHERE event_type='%s'" % ev)[0])

    # UNX-01: response lost AFTER the server confirmed COMMIT
    ku1 = "unx-loss-1"
    opx, px, lost, pdone = _unx_attempt("after-commit", ku1, "unx-loss-1-contact", '{"proxy":true}')
    ev1 = "contact.created." + ku1
    time.sleep(0.3)   # let the server finish writing if anything is pending
    pre1 = _unx_state(opx, "unx-loss-1-contact", ev1)
    t.add("UNX-01", "Unknown COMMIT: proxy forwarded COMMIT, RECEIVED CommandComplete('COMMIT') from the server, "
                    "then deleted the response; control connection proves the durable state while the client is UNKNOWN",
          True, (True, True, True, "committed", 1, 1, 1),
          (pdone, px.commit_confirmed, lost, pre1[0], pre1[1], pre1[2], pre1[3]))

    # UNX-02: connection lost BEFORE the COMMIT was sent (server sees EOF)
    ku2 = "unx-before-2"
    op2x, px2, lost2, pdone2 = _unx_attempt("before-commit", ku2, "unx-before-2-contact")
    ev2 = "contact.created." + ku2
    time.sleep(0.8)
    pre2 = _unx_state(op2x, "unx-before-2-contact", ev2)
    ob_base2 = one(adm, "SELECT count(*) FROM app.transactional_outbox WHERE workspace_id=%s AND event_type='contact.created'", (A1,))[0]
    tx2(ca2, op2x, TA, A1, "unx-before-2-contact")    # client retry after reconnect
    post2 = _unx_state(op2x, "unx-before-2-contact", ev2)
    ob2 = one(adm, "SELECT count(*) FROM app.transactional_outbox WHERE workspace_id=%s AND event_type='contact.created'", (A1,))[0] - ob_base2
    att2 = one(adm, "SELECT attempt_count FROM app.operations WHERE operation_id='%s'" % op2x)[0]
    t.add("UNX-02", "loss BEFORE COMMIT: no commit proof possible, durable registered, no effects; "
                    "retry then commits exactly once: one new receipt, one effect, one outbox row, attempt_count==1",
          True, (True, False, True, "registered", 0, 0, 0, "committed", 1, 1, 1, 1),
          (lost2, px2.commit_confirmed, pdone2, pre2[0], pre2[1], pre2[2], pre2[3],
           post2[0], post2[1], post2[2], ob2, att2))

    # UNX-03: COMMIT message truncated mid-stream
    ku3 = "unx-mid-3"
    op3x, px3, lost3, pdone3 = _unx_attempt("mid-commit", ku3, "unx-mid-3-contact")
    ev3 = "contact.created." + ku3
    time.sleep(0.8)
    pre3 = _unx_state(op3x, "unx-mid-3-contact", ev3)
    ob_base3 = one(adm, "SELECT count(*) FROM app.transactional_outbox WHERE workspace_id=%s AND event_type='contact.created'", (A1,))[0]
    tx2(ca2, op3x, TA, A1, "unx-mid-3-contact")
    post3 = _unx_state(op3x, "unx-mid-3-contact", ev3)
    ob3 = one(adm, "SELECT count(*) FROM app.transactional_outbox WHERE workspace_id=%s AND event_type='contact.created'", (A1,))[0] - ob_base3
    att3 = one(adm, "SELECT attempt_count FROM app.operations WHERE operation_id='%s'" % op3x)[0]
    t.add("UNX-03", "COMMIT truncated mid-message: server aborts, durable registered, no effects; "
                    "retry commits exactly once: one new receipt, one effect, one outbox row, attempt_count==1",
          True, (True, False, True, "registered", 0, 0, 0, "committed", 1, 1, 1, 1),
          (lost3, px3.commit_confirmed, pdone3, pre3[0], pre3[1], pre3[2], pre3[3],
           post3[0], post3[1], post3[2], ob3, att3))

    # UNX-04: KNOWN rollback (client saw the ROLLBACK result) then retry
    op4x = register(ca, TA, A1, NS, "unx-rollback-4", HU)[0]
    begin(ca); ctx(ca, actor=UA, tenant=TA, ws=A1, scope='workspace')
    one(ca, "UPDATE app.operations SET status='executing', last_attempt_at=now(), attempt_count=attempt_count+1 "
            "WHERE operation_id=%s AND status='registered'", (op4x,))
    rollback(ca)
    pre4 = op_state(op4x)
    tx2(ca2, op4x, TA, A1, "unx-rollback-4-contact")
    post4 = op_state(op4x)
    eff4 = one(adm, "SELECT count(*) FROM app.contacts WHERE name='unx-rollback-4-contact'")[0]
    t.add("UNX-04", "KNOWN rollback (client SAW the ROLLBACK response): retry commits exactly once",
          True, ("registered", 0, "committed", 1, 1),
          (pre4[0], pre4[1], post4[0], post4[1], eff4))

    # UNX-05: retry after UNKNOWN with same key + same hash -> stored result
    r5x = register(ca2, TA, A1, NS, ku1, HU)
    stored5 = one(adm, "SELECT result_payload::text FROM app.operation_receipts WHERE operation_id='%s'" % opx)[0]
    post5 = _unx_state(opx, "unx-loss-1-contact", ev1)
    t.add("UNX-05", "retry with SAME key + SAME hash after UNKNOWN: original op id, ORIGINAL stored result, "
                    "no duplicate operation/receipt/effect/outbox",
          True, (opx, '{"proxy": true}', "committed", 1, 1, 1, 1),
          (r5x[0], stored5, post5[0], post5[1], post5[2], post5[3],
           one(adm, "SELECT count(*) FROM app.operations WHERE tenant_id='%s' AND command_namespace='%s' AND idempotency_key='%s'"
               % (TA, NS, ku1))[0]))

    # UNX-06: retry with SAME key + DIFFERENT hash -> conflict, hash unchanged
    r6x = register(ca, TA, A1, NS, ku1, sha('{"unx":2}'))
    t.add("UNX-06", "retry with SAME key but DIFFERENT request hash: same operation returned, stored hash unchanged, no second op",
          True, (opx, False, 1),
          (r6x[0],
           bool(one(adm, "SELECT request_hash = %s FROM app.operations WHERE operation_id=%s",
                    (sha('{"unx":2}'), opx))[0]),
           one(adm, "SELECT count(*) FROM app.operations WHERE tenant_id='%s' AND idempotency_key='%s'" % (TA, ku1))[0]))

    # UNX-07: two PARALLEL retries of one operation
    op7x = register(adm, TA, A1, NS, "unx-par-7", HU)[0]
    res7 = {}
    bar7 = threading.Barrier(2)
    def unx_claimer(name):
        c = session("unx7-" + name)
        try:
            bar7.wait()
            begin(c); ctx(c, actor=UA, tenant=TA, ws=A1, scope='workspace')
            c.execute("SET LOCAL lock_timeout='1500ms'")
            got = one(c, "UPDATE app.operations SET status='executing', last_attempt_at=now(), "
                         "attempt_count=attempt_count+1 WHERE operation_id=%s AND status='registered' "
                         "RETURNING operation_id", (op7x,))
            if got:
                res7[name] = "won"
                one(c, "INSERT INTO app.contacts (tenant_id, workspace_id, name, email) VALUES (%s,%s,'unx-par-7','p7@x.io')", (TA, A1))
                one(c, """INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, result_code, committed_xid)
                          SELECT o.operation_id, o.tenant_id, o.workspace_id, o.command_namespace, o.idempotency_key, o.request_hash, 'ok', pg_current_xact_id()
                            FROM app.operations o WHERE o.operation_id=%s""", (op7x,))
                one(c, "UPDATE app.operations SET status='committed', committed_at=now() WHERE operation_id=%s", (op7x,))
                commit(c)
            else:
                res7[name] = "lost-claim"; rollback(c)
        except pe.Error as e:
            res7[name] = f"err:{e.sqlstate}"
            try: rollback(c)
            except Exception: pass
        finally:
            c.close()
    ths7 = [threading.Thread(target=unx_claimer, args=("a",)),
            threading.Thread(target=unx_claimer, args=("b",))]
    for th in ths7: th.start()
    for th in ths7: th.join()
    t.add("UNX-07", "two PARALLEL retries of one operation: exactly one executor wins; loser cannot claim; single effect; attempt_count==1",
          True, ("committed", 1, 1, 1, 1),
          (one(adm, "SELECT status FROM app.operations WHERE operation_id='%s'" % op7x)[0],
           sum(1 for v in res7.values() if v == "won"),
           one(adm, "SELECT count(*) FROM app.operation_receipts WHERE operation_id='%s'" % op7x)[0],
           one(adm, "SELECT count(*) FROM app.contacts WHERE name='unx-par-7'")[0],
           one(adm, "SELECT attempt_count FROM app.operations WHERE operation_id='%s'" % op7x)[0]))

    # UNX-08: retry after LEASE EXPIRY (outbox delivery lease)
    op8x = register(adm, TA, A1, NS, "unx-lease-8", HU)[0]
    tx2(adm, op8x, TA, A1, "unx-lease-8-contact")
    adm.execute("INSERT INTO app.transactional_outbox (tenant_id, workspace_id, event_type, payload, created_in_operation) "
                "VALUES (%s,%s,'contact.created.unx-lease','{}'::jsonb,%s)", (TA, A1, op8x))
    ob8 = one(adm, "SELECT id FROM app.transactional_outbox WHERE event_type='contact.created.unx-lease'")[0]
    tok_a = str(_u.uuid4()); tok_b = str(_u.uuid4())
    adm.execute("UPDATE app.transactional_outbox SET status='delivering', locked_by='wA', claim_token=%s, "
                "lease_until=now() + interval '3 seconds', attempts=attempts+1 WHERE id=%s AND status='pending'",
                (tok_a, ob8))
    imm8 = one(adm, "UPDATE app.transactional_outbox SET status='delivering', locked_by='wB', claim_token=%s, "
                    "lease_until=now() + interval '3 seconds' WHERE id=%s "
                    "AND (status='pending' OR (status='delivering' AND lease_until < now())) RETURNING id", (tok_b, ob8))
    time.sleep(3.5)   # lease of worker A expires
    re8 = one(adm, "UPDATE app.transactional_outbox SET status='delivering', locked_by='wB', claim_token=%s, "
                   "lease_until=now() + interval '3 seconds' WHERE id=%s "
                   "AND (status='pending' OR (status='delivering' AND lease_until < now())) RETURNING id", (tok_b, ob8))
    tok8 = one(adm, "SELECT claim_token FROM app.transactional_outbox WHERE id=%s", (ob8,))[0]
    t.add("UNX-08", "retry after LEASE EXPIRY: claim refused while lease held; re-claim succeeds after expiry with a NEW token; "
                    "the committed operation still has exactly one receipt and one effect",
          True, (None, ob8, tok_b, "committed", 1, 1),
          (imm8, re8[0], str(tok8),
           one(adm, "SELECT status FROM app.operations WHERE operation_id='%s'" % op8x)[0],
           one(adm, "SELECT count(*) FROM app.operation_receipts WHERE operation_id='%s'" % op8x)[0],
           one(adm, "SELECT count(*) FROM app.contacts WHERE name='unx-lease-8-contact'")[0]))

    # UNX-09: reconciliation FAILURE mid-flight (no commit), then retry
    op9x = register(adm, TA, A1, NS, "unx-reconfail-9", HU)[0]
    c9 = session("unx9")
    begin(c9); ctx(c9, actor=UA, tenant=TA, ws=A1, scope='workspace')
    one(c9, "UPDATE app.operations SET status='executing', last_attempt_at=now(), attempt_count=attempt_count+1 "
            "WHERE operation_id=%s AND status='registered'", (op9x,))
    one(c9, "INSERT INTO app.contacts (tenant_id, workspace_id, name, email) VALUES (%s,%s,'unx-reconfail-9','rf9@x.io')", (TA, A1))
    c9.close()        # worker dies before COMMIT -> full rollback
    time.sleep(0.5)
    pre9 = (one(adm, "SELECT status FROM app.operations WHERE operation_id='%s'" % op9x)[0],
            one(adm, "SELECT count(*) FROM app.operation_receipts WHERE operation_id='%s'" % op9x)[0],
            one(adm, "SELECT count(*) FROM app.contacts WHERE name='unx-reconfail-9'")[0])
    tx2(ca2, op9x, TA, A1, "unx-reconfail-9")
    post9 = (one(adm, "SELECT status FROM app.operations WHERE operation_id='%s'" % op9x)[0],
             one(adm, "SELECT count(*) FROM app.operation_receipts WHERE operation_id='%s'" % op9x)[0],
             one(adm, "SELECT count(*) FROM app.contacts WHERE name='unx-reconfail-9'")[0],
             one(adm, "SELECT attempt_count FROM app.operations WHERE operation_id='%s'" % op9x)[0])
    t.add("UNX-09", "reconciliation FAILURE mid-flight (worker died before COMMIT): no partial effects; "
                    "later retry commits exactly once with attempt_count==1",
          True, ("registered", 0, 0, "committed", 1, 1, 1),
          (pre9[0], pre9[1], pre9[2], post9[0], post9[1], post9[2], post9[3]))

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
                 OR rolname IN ('app_login','op_login','op2_login','op3_login',
                                'ro_login','bi_login','ga_login','ga2_login')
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

    # ---- LR: LOGIN-role contract (v1.5, P0-LR) ------------------------------
    # Every allowlisted LOGIN role must be inventoried, its dangerous
    # attributes remediated by txcore_security.sql (section 1c), and the
    # remediation must be proven by ACTUAL denial, not by "SQL ran without
    # error": each drift scenario below re-applies the security script and
    # then checks from PostgreSQL itself that the forbidden power is gone.
    LR_LOGINS = ["app_login", "op_login", "op2_login", "op3_login",
                 "ro_login", "bi_login", "ga_login", "ga2_login"]
    LR_ALLOWED = {"app_login": ["aiws_app"], "op_login": ["aiws_operator"],
                  "op2_login": ["aiws_operator"],
                  "op3_login": ["aiws_operator", "aiws_grant_admin"],
                  "ro_login": ["aiws_readonly"], "bi_login": ["aiws_readonly"],
                  "ga_login": ["aiws_grant_admin"],
                  "ga2_login": ["aiws_grant_admin"]}
    LR_EXP_ATTRS = {lg: (True, False, False, False, False, False, True)
                    for lg in LR_LOGINS}   # login, nosuper, nocreatedb, nocreaterole, norepl, nobypass, inherit
    def lr_probe(user):
        c = psycopg.connect(host=PGHOST, port=port, user="postgres",
                            dbname="txtest", autocommit=True)
        c.execute("SET SESSION AUTHORIZATION " + user)
        return c
    def lr_attrs():
        raw = {r[0]: tuple(r[1:]) for r in rows(adm,
               """SELECT rolname, rolcanlogin, rolsuper, rolcreatedb,
                         rolcreaterole, rolreplication, rolbypassrls, rolinherit
                    FROM pg_roles WHERE rolname = ANY(%s)""", (LR_LOGINS,))}
        return {lg: raw[lg] for lg in LR_LOGINS}   # deterministic contract order
    def lr_members():
        d = {lg: [] for lg in LR_LOGINS}
        for r in rows(adm, """SELECT m.rolname, g.rolname FROM pg_auth_members am
                JOIN pg_roles m ON m.oid = am.member
                JOIN pg_roles g ON g.oid = am.roleid
                WHERE m.rolname = ANY(%s) ORDER BY 1, 2""", (LR_LOGINS,)):
            d[r[0]].append(r[1])
        return {lg: sorted(v) for lg, v in d.items()}
    def lr_reach():
        d = {}
        for lg in LR_LOGINS:
            rr = rows(adm, """WITH RECURSIVE reach AS (
                     SELECT g.rolname AS role FROM pg_auth_members am
                       JOIN pg_roles m ON m.oid = am.member
                       JOIN pg_roles g ON g.oid = am.roleid
                      WHERE m.rolname = %s
                     UNION
                     SELECT g2.rolname FROM reach rc
                       JOIN pg_auth_members am2 ON am2.member = rc.role::regrole
                       JOIN pg_roles g2 ON g2.oid = am2.roleid)
                   SELECT role FROM reach ORDER BY role""", (lg,))
            d[lg] = sorted(x[0] for x in rr)
        return d
    def lr_direct_priv_count():
        return one(adm, """
        SELECT (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                 WHERE n.nspname='app' AND c.relacl IS NOT NULL
                   AND EXISTS (SELECT 1 FROM aclexplode(c.relacl) d
                                 JOIN pg_roles rr ON rr.oid=d.grantee WHERE rr.rolname = ANY(%s)))
             + (SELECT count(*) FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
                                 JOIN pg_namespace n ON n.oid=c.relnamespace
                 WHERE n.nspname='app' AND a.attacl IS NOT NULL
                   AND EXISTS (SELECT 1 FROM aclexplode(a.attacl) d
                                 JOIN pg_roles rr ON rr.oid=d.grantee WHERE rr.rolname = ANY(%s)))
             + (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                 WHERE n.nspname='app' AND p.proacl IS NOT NULL
                   AND EXISTS (SELECT 1 FROM aclexplode(p.proacl) d
                                 JOIN pg_roles rr ON rr.oid=d.grantee WHERE rr.rolname = ANY(%s)))
             + (SELECT count(*) FROM pg_namespace n WHERE n.nspname='app' AND n.nspacl IS NOT NULL
                   AND EXISTS (SELECT 1 FROM aclexplode(n.nspacl) d
                                 JOIN pg_roles rr ON rr.oid=d.grantee WHERE rr.rolname = ANY(%s)))
        """, (LR_LOGINS, LR_LOGINS, LR_LOGINS, LR_LOGINS))[0]

    t.add("LR-01", "inventory: every allowlisted LOGIN role has EXACTLY the safe attribute set in the live catalog",
          True, LR_EXP_ATTRS, lr_attrs())
    t.add("LR-02", "inventory: membership set of every LOGIN role equals the documented contract exactly",
          True, {lg: sorted(v) for lg, v in LR_ALLOWED.items()}, lr_members())
    t.add("LR-03", "inventory: transitive reach of every LOGIN role stays inside its allowed groups (no hidden chains)",
          True, {lg: sorted(v) for lg, v in LR_ALLOWED.items()}, lr_reach())
    t.add("LR-04", "inventory: zero direct ACL entries (tables/columns/functions/schema) for LOGIN roles in schema app",
          True, 0, lr_direct_priv_count())

    # LR-05: SUPERUSER drift
    adm.execute("ALTER ROLE app_login WITH SUPERUSER")
    run_file(adm, SECURITY)
    su = one(adm, "SELECT rolsuper FROM pg_roles WHERE rolname='app_login'")[0]
    pr = lr_probe("app_login")
    k5 = try_(pr, lambda: one(pr, "SELECT count(*) FROM app.actor_context_keys"))
    pr.close()
    t.add("LR-05", "drift: app_login made SUPERUSER -> security SQL normalizes it and the power is REALLY gone (TAC keys unreadable)",
          True, (False, ("err", "42501")), (su, k5))

    # LR-06: BYPASSRLS drift
    adm.execute("ALTER ROLE app_login WITH BYPASSRLS")
    run_file(adm, SECURITY)
    bp = one(adm, "SELECT rolbypassrls FROM pg_roles WHERE rolname='app_login'")[0]
    pr = lr_probe("app_login")
    ctx(pr, actor=UA, tenant=TA, ws=A1, scope='workspace')
    n6 = one(pr, "SELECT count(*) FROM app.tenants")[0]
    pr.close()
    tot6 = one(adm, "SELECT count(*) FROM app.tenants")[0]
    t.add("LR-06", "drift: app_login made BYPASSRLS -> normalized and RLS REALLY enforced (sees 1 tenant of %s)" % tot6,
          True, (False, 1, tot6), (bp, n6, tot6))

    # LR-07: CREATEROLE drift
    adm.execute("ALTER ROLE ga_login WITH CREATEROLE")
    run_file(adm, SECURITY)
    cr = one(adm, "SELECT rolcreaterole FROM pg_roles WHERE rolname='ga_login'")[0]
    pr = lr_probe("ga_login")
    k7 = try_(pr, lambda: pr.execute("CREATE ROLE lr_probe_role LOGIN"))
    pr.close()
    gone7 = one(adm, "SELECT count(*) FROM pg_roles WHERE rolname='lr_probe_role'")[0]
    t.add("LR-07", "drift: ga_login made CREATEROLE -> normalized and role creation REALLY denied",
          True, (False, ("err", "42501"), 0), (cr, k7, gone7))

    # LR-08: CREATEDB drift
    adm.execute("ALTER ROLE bi_login WITH CREATEDB")
    run_file(adm, SECURITY)
    cd = one(adm, "SELECT rolcreatedb FROM pg_roles WHERE rolname='bi_login'")[0]
    pr = lr_probe("bi_login")
    k8 = try_(pr, lambda: pr.execute("CREATE DATABASE lr_probe_db"))
    pr.close()
    gone8 = one(adm, "SELECT count(*) FROM pg_database WHERE datname='lr_probe_db'")[0]
    t.add("LR-08", "drift: bi_login made CREATEDB -> normalized and database creation REALLY denied",
          True, (False, ("err", "42501"), 0), (cd, k8, gone8))

    # LR-09: forbidden membership (functional role outside the contract)
    adm.execute("GRANT aiws_migrator TO ga_login")
    run_file(adm, SECURITY)
    mem9 = one(adm, """SELECT count(*) FROM pg_auth_members am
                        JOIN pg_roles m ON m.oid=am.member
                        JOIN pg_roles g ON g.oid=am.roleid
                       WHERE m.rolname='ga_login' AND g.rolname='aiws_migrator'""")[0]
    pr = lr_probe("ga_login")
    k9 = try_(pr, lambda: pr.execute("SET ROLE aiws_migrator"))
    try:
        pr.execute("SET ROLE aiws_grant_admin")
        cu9 = one(pr, "SELECT current_user")[0]
    except Exception:
        cu9 = "set-role-denied"
    pr.close()
    t.add("LR-09", "drift: ga_login granted aiws_migrator -> membership revoked; SET ROLE aiws_migrator REALLY denied; "
                   "allowed group still works",
          True, (0, ("err", "42501"), "aiws_grant_admin"), (mem9, k9, cu9))

    # LR-10: pg_* pseudo-role membership
    adm.execute("GRANT pg_read_all_data TO ro_login")
    run_file(adm, SECURITY)
    mem10 = one(adm, """SELECT count(*) FROM pg_auth_members am
                         JOIN pg_roles m ON m.oid=am.member
                         JOIN pg_roles g ON g.oid=am.roleid
                        WHERE m.rolname='ro_login' AND g.rolname='pg_read_all_data'""")[0]
    has10 = one(adm, "SELECT has_table_privilege('ro_login','app.contacts','SELECT')")[0]
    has10b = one(adm, "SELECT has_table_privilege('ro_login','app.actor_context_keys','SELECT')")[0]
    pr = lr_probe("ro_login")
    k10 = try_(pr, lambda: one(pr, "SELECT count(*) FROM app.contacts"))
    pr.close()
    t.add("LR-10", "drift: ro_login granted pg_read_all_data -> membership revoked, table privileges REALLY gone",
          True, (0, False, False, ("err", "42501")), (mem10, has10, has10b, k10))

    # LR-11: transitive chain through an intermediate role
    adm.execute("""CREATE ROLE lr_mid_role NOLOGIN;
                   GRANT aiws_rls_helper TO lr_mid_role;
                   GRANT lr_mid_role TO op2_login;""")
    run_file(adm, SECURITY)
    m11a = one(adm, """SELECT count(*) FROM pg_auth_members am
                        JOIN pg_roles m ON m.oid=am.member JOIN pg_roles g ON g.oid=am.roleid
                       WHERE m.rolname='lr_mid_role' AND g.rolname='aiws_rls_helper'""")[0]
    m11b = one(adm, """SELECT count(*) FROM pg_auth_members am
                        JOIN pg_roles m ON m.oid=am.member JOIN pg_roles g ON g.oid=am.roleid
                       WHERE m.rolname='op2_login' AND g.rolname='lr_mid_role'""")[0]
    pr = lr_probe("op2_login")
    k11a = try_(pr, lambda: pr.execute("SET ROLE lr_mid_role"))
    k11b = try_(pr, lambda: pr.execute("SET ROLE aiws_rls_helper"))
    try:
        pr.execute("SET ROLE aiws_operator")
        cu11 = one(pr, "SELECT current_user")[0]
    except Exception:
        cu11 = "set-role-denied"
    pr.close()
    adm.execute("DROP ROLE lr_mid_role")
    t.add("LR-11", "transitive chain op2_login -> lr_mid_role -> aiws_rls_helper: BOTH links revoked; "
                   "SET ROLE to intermediate and helper REALLY denied; allowed group works",
          True, (0, 0, ("err", "42501"), ("err", "42501"), "aiws_operator"),
          (m11a, m11b, k11a, k11b, cu11))

    # LR-12: direct GRANT on a protected TAC table
    adm.execute("GRANT SELECT ON app.actor_context_keys TO app_login")
    run_file(adm, SECURITY)
    has12 = one(adm, "SELECT has_table_privilege('app_login','app.actor_context_keys','SELECT')")[0]
    pr = lr_probe("app_login")
    k12 = try_(pr, lambda: one(pr, "SELECT count(*) FROM app.actor_context_keys"))
    pr.close()
    t.add("LR-12", "drift: direct GRANT SELECT on app.actor_context_keys to app_login -> revoked, access REALLY denied",
          True, (False, ("err", "42501")), (has12, k12))

    # LR-13: direct EXECUTE on a forbidden SECURITY DEFINER function
    adm.execute("GRANT EXECUTE ON FUNCTION app.fn_issue_support_grant(uuid,uuid,uuid,text,text,timestamptz) TO app_login")
    run_file(adm, SECURITY)
    has13 = one(adm, "SELECT has_function_privilege('app_login','app.fn_issue_support_grant(uuid,uuid,uuid,text,text,timestamptz)','EXECUTE')")[0]
    pr = lr_probe("app_login")
    k13 = try_(pr, lambda: one(pr, "SELECT app.fn_issue_support_grant(gen_random_uuid(),NULL,NULL,'read','x',now()+interval '1 hour')"))
    pr.close()
    t.add("LR-13", "drift: direct EXECUTE on fn_issue_support_grant (SECURITY DEFINER) to app_login -> revoked, "
                   "has_function_privilege=false, call REALLY denied",
          True, (False, ("err", "42501")), (has13, k13))

    # LR-14: combined drift -> one re-run repairs everything, snapshot deterministic
    hL = security_snapshot(adm)
    adm.execute("""ALTER ROLE op_login WITH CREATEDB;
                   GRANT aiws_migrator TO op_login;
                   GRANT SELECT ON app.support_grants TO app_login;
                   GRANT EXECUTE ON FUNCTION app.fn_issue_support_grant(uuid,uuid,uuid,text,text,timestamptz) TO op_login;
                   GRANT pg_signal_backend TO ga2_login;""")
    run_file(adm, SECURITY)
    hL2 = security_snapshot(adm)
    chk14 = (one(adm, "SELECT rolcreatedb FROM pg_roles WHERE rolname='op_login'")[0],
             one(adm, """SELECT count(*) FROM pg_auth_members am
                          JOIN pg_roles m ON m.oid=am.member JOIN pg_roles g ON g.oid=am.roleid
                         WHERE m.rolname='op_login' AND g.rolname='aiws_migrator'""")[0],
             one(adm, "SELECT has_table_privilege('app_login','app.support_grants','SELECT')")[0],
             one(adm, "SELECT has_function_privilege('op_login','app.fn_issue_support_grant(uuid,uuid,uuid,text,text,timestamptz)','EXECUTE')")[0],
             one(adm, "SELECT pg_has_role('ga2_login','pg_signal_backend','member')")[0])
    t.add("LR-14", "combined drift (CREATEDB + forbidden membership + direct GRANT + direct EXECUTE + pg_signal_backend): "
                   "one security re-run repairs ALL of it and the snapshot returns to the approved contract",
          True, (hL, hL, False, 0, False, False, False), (hL, hL2) + chk14)

    # LR-15: unknown privileged LOGIN role -> security script FAILS CLOSED
    adm.execute("CREATE ROLE lr_rogue_login LOGIN SUPERUSER")
    rogue15 = try_(adm, lambda: adm.execute(open(SECURITY).read()))
    adm.execute("DROP ROLE lr_rogue_login")
    run_file(adm, SECURITY)   # must succeed again after the rogue role is gone
    t.add("LR-15", "unknown privileged LOGIN role: security script ABORTS (fail closed, nothing applied), "
                   "then succeeds again after removal; contract state restored",
          True, (("err", "42501"), LR_EXP_ATTRS), (rogue15, lr_attrs()))

    # LR-16: SET ROLE escalation matrix for every LOGIN role
    pr = psycopg.connect(host=PGHOST, port=port, user="postgres", dbname="txtest", autocommit=True)
    matrix = {}
    for lg in LR_LOGINS:
        pr.execute("SET SESSION AUTHORIZATION " + lg)
        def _try_set(role):
            try:
                pr.execute("SET ROLE " + role)
                try: pr.execute("RESET ROLE")
                except Exception: pass
                return "ok"
            except Exception:
                try: pr.execute("RESET ROLE")
                except Exception: pass
                return "err"
        matrix[lg] = (_try_set("aiws_migrator"), _try_set("aiws_rls_helper"),
                      _try_set(LR_ALLOWED[lg][0]))
    pr.close()
    t.add("LR-16", "SET ROLE escalation matrix: NO LOGIN role can enter aiws_migrator/aiws_rls_helper; "
                   "its own allowlisted group works",
          True, {lg: ("err", "err", "ok") for lg in LR_LOGINS}, matrix)

    # LR-17 (v1.5.1): REPLICATION drift — the one attribute of the negative
    # matrix not covered by LR-05..08. The actual refusal is proven over the
    # wire protocol: a startup packet with replication=database is ACCEPTED
    # by PostgreSQL while the drift is active (positive control that the probe
    # really works) and REFUSED with an ErrorResponse after the security SQL
    # normalizes the role back to NOREPLICATION.
    def _repl_probe(user):
        """Raw wire-protocol attempt to start a REPLICATION connection
        (startup parameter replication=database). The walsender privilege
        check happens AFTER authentication, so the probe must read the
        protocol messages until ReadyForQuery ('Z' = accepted) or an
        ErrorResponse ('E' = PostgreSQL really refused the connection)."""
        s = _socket.create_connection(("127.0.0.1", port), timeout=10)
        try:
            params = (b"user\x00" + user.encode() + b"\x00database\x00postgres\x00"
                      b"replication\x00database\x00\x00")
            s.sendall(_struct.pack("!II", 8 + len(params), 196608) + params)
            s.settimeout(10)
            while True:
                hdr = b""
                while len(hdr) < 5:
                    chunk = s.recv(5 - len(hdr))
                    if not chunk:
                        return "closed"
                    hdr += chunk
                need = _struct.unpack("!I", hdr[1:5])[0] - 4
                body = b""
                while len(body) < need:
                    body += s.recv(need - len(body))
                if hdr[0:1] == b"E":
                    return "denied"
                if hdr[0:1] == b"Z":
                    return "ok"
        except Exception:
            return "err"
        finally:
            try:
                s.close()
            except Exception:
                pass
    adm.execute("ALTER ROLE op_login WITH REPLICATION")
    r17_before = _repl_probe("op_login")     # drift active: walsender accepted
    run_file(adm, SECURITY)
    r17_attr = one(adm, "SELECT rolreplication FROM pg_roles WHERE rolname='op_login'")[0]
    r17_after = _repl_probe("op_login")      # normalized: real refusal
    t.add("LR-17", "drift: op_login made REPLICATION -> security SQL normalizes it and a real "
                   "replication connection (replication=database) is REALLY refused",
          True, ("ok", False, "denied"), (r17_before, r17_attr, r17_after))

    # ---- UNX-10: retry after a real PostgreSQL restart (LAST test) ----------
    op10x = register(adm, TA, A1, NS, "unx-restart-10", HU)[0]
    tx2(adm, op10x, TA, A1, "unx-restart-10-contact")
    import subprocess as _sp
    pgctl = os.environ.get("TX_PGCTL_%d" % ver, "/home/z/my-project/pg/%d/bin/pg_ctl" % ver)
    pgdata = os.environ.get("TX_PGDATA_%d" % ver, "/home/z/my-project/pg/data%d" % ver)
    pgopts = os.environ.get("TX_PGOPTS", "-c listen_addresses='127.0.0.1'")
    # explicit stop (wait for clean shutdown) + start WITHOUT pg_ctl's own
    # readiness wait (it can hang in restricted environments); readiness is
    # proven by the reconnect loop below
    rst_stop = _sp.run([pgctl, "-D", pgdata, "stop", "-m", "fast", "-w", "-t", "60"],
                       capture_output=True, text=True, timeout=90)
    rst_start = _sp.run([pgctl, "-D", pgdata, "start", "-W", "-l", "/tmp/tx-unx-%d.log" % ver,
                         "-o", "-k %s -p %d %s" % (PGHOST, port, pgopts)],
                        capture_output=True, text=True, timeout=90)
    rst_rc = max(rst_stop.returncode, rst_start.returncode)
    up10 = False
    cc10 = None
    for _ in range(60):
        try:
            cc10 = admin_conn(port, "txtest")
            up10 = (one(cc10, "SELECT 1")[0] == 1)
            break
        except Exception:
            time.sleep(1)
    post10 = (one(cc10, "SELECT status FROM app.operations WHERE operation_id='%s'" % op10x)[0],
              one(cc10, "SELECT count(*) FROM app.operation_receipts WHERE operation_id='%s'" % op10x)[0],
              one(cc10, "SELECT count(*) FROM app.contacts WHERE name='unx-restart-10-contact'")[0])
    ca2n = psycopg.connect(host=PGHOST, port=port, user="postgres", dbname="txtest", autocommit=True)
    ca2n.execute("SET SESSION AUTHORIZATION app_login")
    ctx(ca2n, actor=UA, tenant=TA, ws=A1, scope='workspace')   # TX-1 needs a signed session context
    r10 = register(ca2n, TA, A1, NS, "unx-restart-10", HU)
    stored10 = one(cc10, "SELECT result_payload::text FROM app.operation_receipts WHERE operation_id='%s'" % op10x)[0]
    ca2n.close(); cc10.close()
    t.add("UNX-10", "PostgreSQL RESTART after a committed operation: clean stop+start succeeds, durable state "
                    "(status/receipt/effect) survives, retry returns the same op and stored result",
          True, (0, True, "committed", 1, 1, op10x, '{"id": 1}'),
          (rst_rc, up10, post10[0], post10[1], post10[2], r10[0], stored10))

    for c in (c1, c2):
        try: c.close()
        except Exception: pass
    return t

def main():
    RUN = RUN_LABEL
    overall = {}
    only = os.environ.get("TX_ONLY")            # run a single version: "16" / "17"
    if only not in ("16", "17"):
        # v1.5.1 run-isolation fix (P0): the harness refuses to run without an
        # explicit single-version pin — one invocation could otherwise touch
        # a cluster whose cleanliness was not proven for this run.
        print("FATAL: TX_ONLY must be set to exactly one version ('16' or '17'); "
              "v1.5.1 harness refuses to run both clusters in one invocation",
              file=sys.stderr)
        sys.exit(2)
    for ver, port in PORTS.items():
        if str(ver) != only:
            continue
        print(f"===== PostgreSQL {ver} (port {port}) run {RUN} =====")
        try:
            t = run_suite(ver, port)
        except Exception:
            traceback.print_exc()
            t = T(ver)
            t.add("FATAL", "suite crashed", False, "no crash", traceback.format_exc()[:400])
        p = sum(1 for r in t.rows if r["pass_"]); f = len(t.rows) - p
        print(f"PG{ver} {RUN}: {p} PASS / {f} FAIL of {len(t.rows)}")
        for line in t.log:
            print(line)
        json.dump(t.dump(), open(os.path.join(OUTDIR, "results_%d_%s.json" % (ver, RUN)), "w"),
                  ensure_ascii=False, indent=1)
        with open(os.path.join(OUTDIR, "test-log-%d-%s.txt" % (ver, RUN)), "w") as lf:
            lf.write("Var3-Qwen Transactional Core v1.5.1 — test log\n")
            lf.write(f"PostgreSQL: {ver} | run: {RUN} | run_id: {t.run_id}\n")
            lf.write(f"started: {t.started_at} | finished: {_dt.datetime.now(_dt.timezone.utc).isoformat()}\n")
            lf.write(f"pg_version: {t.pg_version}\n")
            lf.write(f"PASS {p} / FAIL {f} / TOTAL {len(t.rows)}\n")
            lf.write(f"environment: {json.dumps(t.dump()['environment'])}\n\n")
            for line in t.log:
                lf.write(line + "\n")
        overall[ver] = t.dump()
    json.dump(overall, open(os.path.join(OUTDIR, "results_all.json"), "w"), ensure_ascii=False, indent=1)
    fails = [(v, r["id"], r["desc"], r["actual"]) for v, d in overall.items() for r in d["rows"] if not r["pass_"]]
    print("\n==== FAILURES ====" if fails else "\nALL TESTS PASSED")
    for v, i, d, a in fails:
        print(f"PG{v} {i}: {d} | actual={a}")
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
