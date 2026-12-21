#!/usr/bin/env python3
"""W-2.1.1b provisioning tool tests.

The PostgreSQL suite accepts ONLY the socket-only clusters held by
run-provision-tool-matrix.sh. Cluster identity and destructive teardown reuse
the independently reviewed W-2.1.1a ownership proof. Test TAC values are
synthetic, generated in memory, and never passed through argv or env.
"""
from __future__ import annotations

import argparse
import contextlib
import datetime as dt
import hashlib
import hmac
import io
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from unittest import mock

import psycopg
from psycopg.conninfo import conninfo_to_dict

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import provision_tac_tool as tool
import provision_tac_key_tests as base
import migrate as runner

TOOL = HERE / "provision_tac_tool.py"
MIGRATIONS = HERE / "migrations"


class Checks:
    def __init__(self):
        self.rows = []

    @staticmethod
    def _safe_log_value(value):
        if isinstance(value, str):
            return re.sub(r"\b[0-9a-fA-F]{64}\b", "[sha256-redacted]", value)
        if isinstance(value, tuple):
            return tuple(Checks._safe_log_value(item) for item in value)
        if isinstance(value, list):
            return [Checks._safe_log_value(item) for item in value]
        if isinstance(value, dict):
            return {key: Checks._safe_log_value(item) for key, item in value.items()}
        return value

    def add(self, name, expected, actual):
        ok = expected == actual
        self.rows.append((name, ok, expected, actual))
        safe_expected = self._safe_log_value(expected)
        safe_actual = self._safe_log_value(actual)
        print(f"[{'PASS' if ok else 'FAIL'}] {name}: expected={safe_expected!r} actual={safe_actual!r}",
              flush=True)
        return ok

    @property
    def passed(self):
        return sum(1 for _, ok, _, _ in self.rows if ok)

    @property
    def failed(self):
        return sum(1 for _, ok, _, _ in self.rows if not ok)


def run_tool(dsn, env, key_id=None, keyring=None, *flags):
    cmd = [sys.executable, str(TOOL), "--env", env, "--dsn", dsn]
    if key_id:
        cmd += ["--key-id", key_id]
    if keyring:
        cmd += ["--keyring-path", str(keyring)]
    cmd += list(flags)
    return subprocess.run(cmd, capture_output=True, text=True, timeout=90,
                          cwd=str(HERE))


def month_key(env, n):
    month = dt.datetime.now(dt.timezone.utc).strftime("%Y%m")
    return f"tac-{month}-{env}-{n}"


def active_count(conn):
    return conn.execute(
        "SELECT count(*) FROM app.actor_context_keys "
        "WHERE enabled AND retired_at IS NULL").fetchone()[0]


def retire_all(conn):
    conn.execute(
        "UPDATE app.actor_context_keys SET retired_at=now() "
        "WHERE enabled AND retired_at IS NULL")


def pb35_during_failure(final: Path, workdir: Path, name: str, operation):
    """Run the PB-35 external reader concurrently with one injected failure."""
    ready = workdir / (name + ".ready")
    stop = workdir / (name + ".stop")
    status = workdir / (name + ".status")
    code = r"""
import json, os, pathlib, stat, sys, time
final, ready, stop, status = map(pathlib.Path, sys.argv[1:5])
count = 0
ready.write_text("ready")
try:
    while not stop.exists():
        st = final.lstat()
        if not stat.S_ISREG(st.st_mode) or stat.S_IMODE(st.st_mode) != 0o600 or st.st_uid != os.getuid():
            raise RuntimeError("mode-or-owner")
        data = json.loads(final.read_text(encoding="utf-8"))
        if not isinstance(data, list) or len(data) != 1 or len(data[0].get("secret", "")) != 64:
            raise RuntimeError("partial-shape")
        count += 1
        time.sleep(0.001)
    status.write_text("OK " + str(count))
except Exception as exc:
    status.write_text("FAIL " + type(exc).__name__)
    raise
"""
    reader = subprocess.Popen(
        [sys.executable, "-c", code, str(final), str(ready), str(stop), str(status)],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, cwd=str(HERE))
    started = False
    operation_error = None
    try:
        deadline = time.monotonic() + 10
        while not ready.exists() and time.monotonic() < deadline and reader.poll() is None:
            time.sleep(0.005)
        started = ready.exists() and reader.poll() is None
        if not started:
            raise RuntimeError("PB-35 reader did not start")
        try:
            operation()
        except Exception as exc:
            operation_error = type(exc).__name__
    finally:
        stop.touch(exist_ok=True)
        try:
            out, err = reader.communicate(timeout=10)
        except subprocess.TimeoutExpired:
            reader.kill()
            out, err = reader.communicate()
    result = status.read_text() if status.exists() else ""
    for marker in (ready, stop, status):
        marker.unlink(missing_ok=True)
    valid = (started and reader.returncode == 0 and result.startswith("OK ")
             and int(result.split()[1]) > 0)
    if not valid:
        raise AssertionError("PB-35 reader observed an invalid or partial keyring")
    if operation_error != "ToolError":
        raise AssertionError("injected delivery fault did not fail with ToolError")
    # Preserve the caller's existing failure assertion while proving that the
    # independent reader remained healthy throughout the same fault window.
    raise tool.ToolError("pb35-observed-failure", "expected injected delivery failure")


def check_tool_behaviour(dsn, label, checks, work):
    with psycopg.connect(dsn, autocommit=True) as conn:
        initial_journal = base.journal_snapshot(conn)
        initial_count = conn.execute(
            "SELECT count(*) FROM app.actor_context_keys").fetchone()[0]

    keyring_dir = work / "keyring"
    keyring_dir.mkdir(mode=0o700)
    keyring = keyring_dir / "tac-test.keyring.json"
    # PB-47/PB-48 per-scenario ledger: (scenario, expected active count,
    # observed active count, observed lock count, documented residual marker).
    pb47_48_ledger = []
    first = month_key("test", 1)

    # Full provision: generated value is in-process; only metadata is printed.
    p = run_tool(dsn, "test", first, keyring)
    checks.add(f"{label} PB-01 tool provision exit", 0, p.returncode)
    checks.add(f"{label} PB-01 safe success protocol",
               True, "result=SUCCESS" in p.stdout and first in p.stdout)
    checks.add(f"{label} PB-02 keyring created with 0600",
               (True, 0o600, os.getuid()),
               (keyring.is_file(),
                keyring.stat().st_mode & 0o777 if keyring.exists() else None,
                keyring.stat().st_uid if keyring.exists() else None))
    checks.add(f"{label} PB-03 keyring parent is private 0700",
               (0o700, os.getuid()),
               (keyring_dir.stat().st_mode & 0o777, keyring_dir.stat().st_uid))
    data = json.loads(keyring.read_text(encoding="utf-8"))
    checks.add(f"{label} PB-17 no secret/fingerprint in protocol",
               True, data[0]["secret"] not in p.stdout + p.stderr
               and not re.search(r"\b[0-9a-fA-F]{64}\b", p.stdout + p.stderr))
    checks.add(f"{label} PB-02 canonical keyring shape",
               True, isinstance(data, list) and len(data) == 1
               and set(data[0]) == {"key_id", "secret", "max_ttl_seconds"}
               and data[0]["key_id"] == first
               and len(data[0]["secret"]) == 64)

    with psycopg.connect(dsn, autocommit=True) as conn:
        row = conn.execute(
            "SELECT key_id, max_ttl_seconds, enabled, octet_length(secret) "
            "FROM app.actor_context_keys WHERE key_id=%s", (first,)).fetchone()
        count = active_count(conn)
        journal = base.journal_snapshot(conn)
    checks.add(f"{label} PB-01/02 DB row metadata",
               (first, 120, True, 32), row)

    # PB-01 / T-04-01: use the delivered synthetic key to sign the canonical
    # TAC payload and establish it through the real SECURITY DEFINER function.
    pb01_nonce = secrets.token_hex(16)
    pb01_actor = uuid.uuid4()
    pb01_tenant = uuid.uuid4()
    pb01_until_epoch = int(
        (dt.datetime.now(dt.timezone.utc) + dt.timedelta(seconds=90)).timestamp()
    )
    pb01_until = dt.datetime.fromtimestamp(pb01_until_epoch, tz=dt.timezone.utc)
    pb01_canonical = (
        f"{first}|{pb01_nonce}|{pb01_until_epoch}|{pb01_actor}|"
        f"{pb01_tenant}|-|tenant"
    )
    pb01_secret = bytearray.fromhex(data[0]["secret"])
    pb01_signature = hmac.new(
        bytes(pb01_secret), pb01_canonical.encode("utf-8"), hashlib.sha256
    ).hexdigest()
    pb01_session_count = 0
    try:
        with psycopg.connect(dsn) as conn:
            conn.execute(
                "INSERT INTO app.users (id, login, pass_hash, pass_salt, status) "
                "VALUES (%s, %s, %s, %s, 'active')",
                (pb01_actor, "pb01-" + pb01_nonce, "test-hash", "test-salt"))
            conn.execute(
                "INSERT INTO app.tenants (id, slug, name) VALUES (%s, %s, %s)",
                (pb01_tenant, "pb01-" + pb01_nonce, "PB-01 synthetic tenant"))
            pb01_established = conn.execute(
                "SELECT app.fn_actor_establish(%s, %s, %s, %s, %s, %s, %s, %s)",
                (first, pb01_nonce, pb01_until, pb01_actor, pb01_tenant,
                 None, "tenant", pb01_signature)).fetchone()[0]
            pb01_session_count = conn.execute(
                "SELECT count(*) FROM app.actor_sessions "
                "WHERE backend_pid=pg_backend_pid() AND actor_id=%s "
                "AND tenant_id=%s AND nonce=%s",
                (pb01_actor, pb01_tenant, pb01_nonce)).fetchone()[0]
            conn.execute("SELECT app.fn_actor_session_clear()")
            conn.execute("DELETE FROM app.actor_context_nonces WHERE nonce=%s",
                         (pb01_nonce,))
            conn.execute("DELETE FROM app.users WHERE id=%s", (pb01_actor,))
            conn.execute("DELETE FROM app.tenants WHERE id=%s", (pb01_tenant,))
        checks.add(f"{label} PB-01 T-04-01 signed token establishes actor context",
                   (True, 1), (pb01_established, pb01_session_count))

        # W-2.1.1c: repeat establishment using the production Node keyring
        # loader and signer against this same isolated PostgreSQL cluster.
        integration_env = os.environ.copy()
        # Convert libpq connection strings to discrete node-postgres fields.
        # The ephemeral clusters use Unix-socket URLs with an empty authority;
        # node-postgres misparses that URL form (resolving "base" as hostname).
        pg_config = conninfo_to_dict(dsn)
        integration_env.update({
            "TAC_INTEGRATION_PGHOST": pg_config.get("host", ""),
            "TAC_INTEGRATION_PGPORT": pg_config.get("port", ""),
            "TAC_INTEGRATION_PGUSER": pg_config.get("user", ""),
            "TAC_INTEGRATION_PGDATABASE": pg_config.get("dbname", ""),
            "AIWS_TAC_KEYRING_PATH": str(keyring.resolve()),
            "AIWS_TAC_ENV": "test",
            "TAC_INTEGRATION_KEY_ID": first,
        })
        integration_script = HERE.parents[1] / "web" / "scripts" / "tac-establish.integration.mjs"
        integration = subprocess.run(
            ["node", "--experimental-strip-types", str(integration_script)],
            cwd=HERE.parents[1], env=integration_env,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=60,
        )
        integration_pass = (
            integration.returncode == 0
            and "PASS: Node keyring signature accepted by app.fn_actor_establish"
            in integration.stdout
        )
        # Surface bounded, redacted diagnostics from the end of stderr/stdout.
        # Node may print an ExperimentalWarning before the actionable exception.
        # Never emit connection strings, keyring paths, signatures, or payloads.
        diagnostic_source = integration.stderr or integration.stdout
        diagnostic_lines = [
            line.strip() for line in diagnostic_source.splitlines()
            if line.strip()
            and "ExperimentalWarning" not in line
            and "Type Stripping is an experimental feature" not in line
        ]
        # Keep the exception header and its first stack frames; the tail often
        # contains only generic pg protocol frames and omits the root cause.
        diagnostic = " | ".join(diagnostic_lines[:8]) or "no diagnostic output"
        diagnostic = diagnostic[:1800]
        diagnostic = re.sub(r"(?i)postgres(?:ql)?://\S+", "[redacted-dsn]", diagnostic)
        diagnostic = diagnostic.replace(str(keyring.resolve()), "[redacted-keyring-path]")
        diagnostic = re.sub(r"(?i)\b[0-9a-f]{64,}\b", "[redacted-hex]", diagnostic)
        integration_result = ((integration.returncode, integration_pass)
                              if integration_pass else
                              (integration.returncode, integration_pass, diagnostic))
        checks.add(f"{label} W-2.1.1c Node signer accepted by fn_actor_establish",
                   (0, True), integration_result)
    finally:
        for index in range(len(pb01_secret)):
            pb01_secret[index] = 0

    checks.add(f"{label} PB-03 enabled-key count", 1, count)

    # PB-19 / GROUP J: runtime login and functional role cannot read or
    # provision TAC secrets. The SECURITY DEFINER establish path was exercised
    # above using the delivered key; these checks exercise the runtime ACL.
    runtime_acl = {}
    with psycopg.connect(dsn, autocommit=True) as conn:
        for role in ("app_login", "aiws_app"):
            conn.execute(f"SET ROLE {role}")
            try:
                try:
                    conn.execute(
                        "SELECT secret FROM app.actor_context_keys WHERE key_id=%s",
                        (first,)).fetchall()
                    runtime_acl[f"{role}:select"] = "allowed"
                except psycopg.errors.InsufficientPrivilege:
                    runtime_acl[f"{role}:select"] = "42501"
                    conn.rollback()
                try:
                    conn.execute(
                        "INSERT INTO app.actor_context_keys "
                        "(key_id, secret, max_ttl_seconds, enabled) "
                        "VALUES (%s, %s, 120, true)",
                        (month_key("test", 990), secrets.token_bytes(32)))
                    runtime_acl[f"{role}:insert"] = "allowed"
                except psycopg.errors.InsufficientPrivilege:
                    runtime_acl[f"{role}:insert"] = "42501"
                    conn.rollback()
            finally:
                conn.execute("RESET ROLE")
    checks.add(f"{label} PB-19 runtime roles denied TAC SELECT/INSERT",
               {f"{role}:{action}": "42501"
                for role in ("app_login", "aiws_app")
                for action in ("select", "insert")},
               runtime_acl)

    # PB-07 negative validation variants: malformed JSON, unsafe mode,
    # cross-environment key_id, and a syntactically valid but absent DB key.
    pb07_bad_json = keyring_dir / "pb07-malformed.json"
    pb07_bad_json.write_text("{", encoding="utf-8")
    os.chmod(pb07_bad_json, 0o600)
    p = run_tool(dsn, "test", None, pb07_bad_json, "--validate")
    checks.add(f"{label} PB-07 malformed JSON rejected safely",
               (1, True), (p.returncode, "secret" not in p.stdout + p.stderr))
    pb07_bad_mode = keyring_dir / "pb07-mode.json"
    pb07_bad_mode.write_bytes(keyring.read_bytes())
    os.chmod(pb07_bad_mode, 0o644)
    p = run_tool(dsn, "test", None, pb07_bad_mode, "--validate")
    checks.add(f"{label} PB-07 unsafe mode rejected", 1, p.returncode)
    os.chmod(pb07_bad_mode, 0o600)
    pb07_cross_env = keyring_dir / "pb07-cross-env.json"
    pb07_records = json.loads(keyring.read_text(encoding="utf-8"))
    pb07_records[0]["key_id"] = month_key("dev", 77)
    pb07_cross_env.write_text(json.dumps(pb07_records), encoding="utf-8")
    os.chmod(pb07_cross_env, 0o600)
    p = run_tool(dsn, "test", None, pb07_cross_env, "--validate")
    checks.add(f"{label} PB-07 cross-environment key rejected", 1, p.returncode)
    pb07_unknown = keyring_dir / "pb07-unknown-db-key.json"
    pb07_records[0]["key_id"] = month_key("test", 77)
    pb07_records[0]["secret"] = secrets.token_hex(32)
    pb07_unknown.write_text(json.dumps(pb07_records), encoding="utf-8")
    os.chmod(pb07_unknown, 0o600)
    p = run_tool(dsn, "test", None, pb07_unknown, "--validate")
    checks.add(f"{label} PB-07 key absent from DB rejected", 1, p.returncode)
    with psycopg.connect(dsn, autocommit=True) as conn:
        conn.execute(
            "UPDATE app.actor_context_keys SET retired_at=now() WHERE key_id=%s",
            (first,))
    p = run_tool(dsn, "test", None, keyring, "--validate")
    checks.add(f"{label} PB-07 retired key rejected", 1, p.returncode)
    with psycopg.connect(dsn, autocommit=True) as conn:
        conn.execute(
            "UPDATE app.actor_context_keys SET retired_at=NULL WHERE key_id=%s",
            (first,))
    for invalid_path in (pb07_bad_json, pb07_bad_mode, pb07_cross_env, pb07_unknown):
        invalid_path.unlink(missing_ok=True)

    # PB-08 auto-numbering selects the next free monthly sequence from DB metadata.
    pb08_candidate = tool.choose_key_id(dsn, "test")
    checks.add(f"{label} PB-08 next free monthly key_id",
               month_key("test", 2), pb08_candidate)
    with psycopg.connect(dsn, autocommit=True) as conn:
        locks_after_success = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
    checks.add(f"{label} PB-25 advisory lock released after success", 0, locks_after_success)
    checks.add(f"{label} PB-18 migration journal unchanged",
               True, initial_journal == journal)

    # Validate mode checks and DB metadata only; the secret is not printed.
    p = run_tool(dsn, "test", None, keyring, "--validate")
    checks.add(f"{label} validate existing keyring", 0, p.returncode)
    checks.add(f"{label} validate does not print secret",
               True, not re.search(r"\b[0-9a-fA-F]{64}\b", p.stdout + p.stderr))

    # Dry-run is read-only and does not alter the delivered file.
    before = keyring.read_bytes()
    p = run_tool(dsn, "test", None, keyring, "--dry-run")
    checks.add(f"{label} dry-run exit", 0, p.returncode)
    checks.add(f"{label} dry-run leaves keyring byte-identical",
               True, before == keyring.read_bytes())
    with psycopg.connect(dsn, autocommit=True) as conn:
        dry_run_count = active_count(conn)
        dry_run_journal = base.journal_snapshot(conn)
        dry_run_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
    checks.add(f"{label} PB-06 dry-run is DB read-only",
               (1, initial_journal, 0),
               (dry_run_count, dry_run_journal, dry_run_locks))

    # PB-06/PB-09: unavailable DB must fail closed before any key generation,
    # DB write, migration-journal touch, or keyring mutation.
    unavailable_dsn = "postgresql://invalid:invalid@127.0.0.1:1/postgres?connect_timeout=1"
    before_unavailable = keyring.read_bytes()
    p = run_tool(unavailable_dsn, "test", None, keyring, "--dry-run")
    checks.add(f"{label} PB-06 dry-run rejects unavailable DB",
               (1, True, True),
               (p.returncode, keyring.read_bytes() == before_unavailable,
                not re.search(r"\b[0-9a-fA-F]{64}\b", p.stdout + p.stderr)))
    blocked_parent = keyring_dir / "not-a-directory"
    blocked_parent.write_text("sentinel", encoding="utf-8")
    blocked_target = blocked_parent / "keyring.json"
    p = run_tool(dsn, "test", None, blocked_target, "--dry-run")
    checks.add(f"{label} PB-06 dry-run rejects unavailable delivery path",
               (1, True), (p.returncode, blocked_parent.read_text(encoding="utf-8") == "sentinel"))
    blocked_parent.unlink()

    pb09_key_id = month_key("test", 909)
    before_pb09 = keyring.read_bytes()
    p = run_tool(unavailable_dsn, "test", pb09_key_id, keyring)
    with psycopg.connect(dsn, autocommit=True) as conn:
        pb09_rows = conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s",
            (pb09_key_id,)).fetchone()[0]
        pb09_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
        pb09_journal = base.journal_snapshot(conn)
    checks.add(f"{label} PB-09 unavailable DB leaves keyring and DB unchanged",
               (1, True, 0, initial_journal),
               (p.returncode, keyring.read_bytes() == before_pb09,
                pb09_rows, pb09_journal))
    checks.add(f"{label} PB-09 unavailable DB leaves no advisory lock", 0, pb09_locks)
    checks.add(f"{label} PB-09 safe unavailable-DB protocol",
               True, not re.search(r"\b[0-9a-fA-F]{64}\b", p.stdout + p.stderr))

    # A second cooperative provisioning request must fail before INSERT.
    second = month_key("test", 2)
    p = run_tool(dsn, "test", second, keyring)
    with psycopg.connect(dsn, autocommit=True) as conn:
        after_duplicate = active_count(conn)
        duplicate_row = conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s",
            (second,)).fetchone()[0]
    checks.add(f"{label} PB-09 FC-07 active key blocks second provision",
               (1, 0), (p.returncode, duplicate_row))
    checks.add(f"{label} PB-09 DB state remains one active key", 1, after_duplicate)
    with psycopg.connect(dsn, autocommit=True) as conn:
        locks_after_failure = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
    checks.add(f"{label} PB-26 advisory lock released after FC-07 refusal", 0, locks_after_failure)

    # PB-10: after retiring the first row, retry the same key_id. The
    # adapter must reach INSERT (23505), roll back, preserve delivery, and
    # release the advisory lock.
    with psycopg.connect(dsn, autocommit=True) as conn:
        retire_all(conn)
    before_duplicate_keyring = keyring.read_bytes()
    duplicate = run_tool(dsn, "test", first, keyring)
    with psycopg.connect(dsn, autocommit=True) as conn:
        duplicate_rows = conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s",
            (first,)).fetchone()[0]
        duplicate_active = active_count(conn)
        duplicate_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
    checks.add(f"{label} PB-10 duplicate key_id INSERT rolls back",
               (1, 1, 0, 0, True),
               (duplicate.returncode, duplicate_rows, duplicate_active,
                duplicate_locks, keyring.read_bytes() == before_duplicate_keyring))
    checks.add(f"{label} PB-10 duplicate failure protocol is secret-safe",
               True, not re.search(r"\b[0-9a-fA-F]{64}\b",
                                   duplicate.stdout + duplicate.stderr))

    # PB-10 CHECK violation: inject a DB-level invalid TTL INSERT after the
    # cooperative lock has been acquired; PostgreSQL must reject and roll back.
    check_id = month_key("test", 901)
    check_code = r"""
import sys, psycopg
sys.path.insert(0, sys.argv[1])
import provision_tac_tool as tool
def invalid_check_insert(dsn, key_id, secret, ttl):
    with psycopg.connect(dsn) as conn:
        conn.execute(
            "INSERT INTO app.actor_context_keys "
            "(key_id, secret, max_ttl_seconds, enabled) VALUES (%s, %s, 0, true)",
            (key_id, bytes(secret)))
tool.provision = invalid_check_insert
raise SystemExit(tool.main(["--env", "test", "--dsn", sys.argv[2],
                            "--key-id", sys.argv[3], "--keyring-path", sys.argv[4]]))
"""
    check_proc = subprocess.run(
        [sys.executable, "-c", check_code, str(HERE), dsn, check_id, str(keyring)],
        capture_output=True, text=True, timeout=90, cwd=str(HERE))
    with psycopg.connect(dsn, autocommit=True) as conn:
        check_rows = conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s",
            (check_id,)).fetchone()[0]
        check_active = active_count(conn)
        check_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
    checks.add(f"{label} PB-10 CHECK violation rolls back and releases lock",
               (1, 0, 0, 0), (check_proc.returncode, check_rows, check_active, check_locks))
    checks.add(f"{label} PB-10 CHECK failure protocol is secret-safe",
               True, not re.search(r"\b[0-9a-fA-F]{64}\b",
                                   check_proc.stdout + check_proc.stderr))

    # PB-12: the adapter commit succeeds, then the delivery adapter fails.
    # The tool must disclose the orphaned key_id and safe recovery direction.
    orphan_id = month_key("test", 902)
    orphan_code = r"""
import sys
sys.path.insert(0, sys.argv[1])
import provision_tac_tool as tool
def fail_delivery(path, key_id, secret, ttl):
    raise tool.ToolError("delivery-tmp", "injected delivery failure")
tool.deliver = fail_delivery
raise SystemExit(tool.main(["--env", "test", "--dsn", sys.argv[2],
                            "--key-id", sys.argv[3], "--keyring-path", sys.argv[4]]))
"""
    before_orphan_keyring = keyring.read_bytes()
    orphan_proc = subprocess.run(
        [sys.executable, "-c", orphan_code, str(HERE), dsn, orphan_id, str(keyring)],
        capture_output=True, text=True, timeout=90, cwd=str(HERE))
    with psycopg.connect(dsn, autocommit=True) as conn:
        orphan_rows = conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s AND enabled",
            (orphan_id,)).fetchone()[0]
        orphan_active = active_count(conn)
        orphan_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
        retire_all(conn)
    orphan_output = orphan_proc.stdout + orphan_proc.stderr
    checks.add(f"{label} PB-12 post-commit delivery failure leaves one documented orphan",
               (1, 1, 1, 0, True, True),
               (orphan_proc.returncode, orphan_rows, orphan_active, orphan_locks,
                keyring.read_bytes() == before_orphan_keyring,
                f"key_id={orphan_id}" in orphan_output and
                "recovery=retire-key-in-W-2.1.1d-or-dispose-ephemeral-db" in orphan_output))
    checks.add(f"{label} PB-12 orphan protocol is secret-safe",
               True, not re.search(r"\b[0-9a-fA-F]{64}\b", orphan_output))

    # Reject production before DB activity.
    p = run_tool(dsn, "production", first, keyring)
    checks.add(f"{label} PB-19/20 production denied", 1, p.returncode)
    checks.add(f"{label} production denial is explicit",
               True, "not_authorized" in (p.stdout + p.stderr).lower())

    # In-process F-07 restore test: injected post-publication verification failure.
    previous = keyring.read_bytes()
    old_secret = bytearray(b"\x31" * 32)
    new_secret = bytearray(b"\x32" * 32)
    original_read = tool.read_keyring
    calls = {"n": 0}
    def fail_after_publish(path):
        calls["n"] += 1
        if calls["n"] == 2:
            raise ValueError("injected post-check failure")
        return original_read(path)
    try:
        with mock.patch.object(tool, "read_keyring", side_effect=fail_after_publish):
            try:
                pb35_during_failure(keyring, keyring_dir, "pb35-pb33", lambda: tool.deliver(keyring, month_key("test", 3), new_secret, 120))
                restored = False
            except tool.ToolError:
                restored = keyring.read_bytes() == previous
        checks.add(f"{label} PB-33 F-07 restore previous keyring", True, restored)
        checks.add(f"{label} PB-36 no tmp/bak residue",
                   [], sorted(p.name for p in keyring_dir.iterdir()
                              if p.name.endswith(".tmp") or p.name.endswith(".tool.bak")))
    finally:
        for buf in (old_secret, new_secret):
            for i in range(len(buf)):
                buf[i] = 0

    # PB-28: ENOSPC while writing the temporary file; previous final is untouched.
    previous = keyring.read_bytes()
    original_write = tool.os.write
    def fail_tmp_write(fd, payload):
        raise OSError(28, "injected ENOSPC")
    try:
        try:
            with mock.patch.object(tool.os, "write", side_effect=fail_tmp_write):
                pb35_during_failure(keyring, keyring_dir, "pb35-pb28", lambda: tool.deliver(keyring, month_key("test", 7), bytearray(bytes([0x37]) * 32), 120))
            pb28_failed = False
        except tool.ToolError:
            pb28_failed = True
        pb28_clean = (keyring.read_bytes() == previous and
                      not list(keyring_dir.glob(keyring.name + ".*.tmp")) and
                      not Path(str(keyring) + ".tool.bak").exists())
        checks.add(f"{label} PB-28 ENOSPC before publish preserves previous keyring",
                   (True, True), (pb28_failed, pb28_clean))
    finally:
        pass

    # PB-29: force an incorrect temporary-file mode before pre-publish parsing.
    previous = keyring.read_bytes()
    original_open = tool.os.open
    def open_bad_mode(path, flags, mode=0o777, *args, **kwargs):
        fd = original_open(path, flags, mode, *args, **kwargs)
        if Path(path).name.endswith(".tmp"):
            os.fchmod(fd, 0o644)
        return fd
    try:
        try:
            with mock.patch.object(tool.os, "open", side_effect=open_bad_mode):
                pb35_during_failure(keyring, keyring_dir, "pb35-pb29", lambda: tool.deliver(keyring, month_key("test", 8), bytearray(bytes([0x38]) * 32), 120))
            pb29_failed = False
        except tool.ToolError:
            pb29_failed = True
        pb29_clean = (keyring.read_bytes() == previous and
                      not list(keyring_dir.glob(keyring.name + ".*.tmp")) and
                      not Path(str(keyring) + ".tool.bak").exists())
        checks.add(f"{label} PB-29 invalid temporary mode fails before publish",
                   (True, True), (pb29_failed, pb29_clean))
    finally:
        pass

    # PB-30: emulate an owner mismatch during temporary-file verification.
    previous = keyring.read_bytes()
    actual_uid = os.getuid()
    try:
        try:
            with mock.patch.object(tool.os, "getuid", return_value=actual_uid + 1):
                pb35_during_failure(keyring, keyring_dir, "pb35-pb30", lambda: tool.deliver(keyring, month_key("test", 9), bytearray(bytes([0x39]) * 32), 120))
            pb30_failed = False
        except tool.ToolError:
            pb30_failed = True
        pb30_clean = (keyring.read_bytes() == previous and
                      not list(keyring_dir.glob(keyring.name + ".*.tmp")) and
                      not Path(str(keyring) + ".tool.bak").exists())
        checks.add(f"{label} PB-30 temporary owner mismatch fails before publish",
                   (True, True), (pb30_failed, pb30_clean))
    finally:
        pass

    # PB-31: deterministic malformed temporary keyring before publication.
    previous = keyring.read_bytes()
    bad_secret = bytearray(bytes([0x41]) * 32)
    original_read = tool.read_keyring
    def reject_tmp(path):
        if Path(path).name.endswith(".tmp"):
            raise ValueError("injected malformed temporary JSON")
        return original_read(path)
    try:
        try:
            with mock.patch.object(tool, "read_keyring", side_effect=reject_tmp):
                pb35_during_failure(keyring, keyring_dir, "pb35-pb31", lambda: tool.deliver(keyring, month_key("test", 4), bad_secret, 120))
            pb31_failed = False
        except tool.ToolError:
            pb31_failed = True
        pb31_clean = (keyring.read_bytes() == previous and
                      not list(keyring_dir.glob(keyring.name + ".*.tmp")) and
                      not Path(str(keyring) + ".tool.bak").exists())
        checks.add(f"{label} PB-31 invalid temporary keyring fails before publish",
                   (True, True), (pb31_failed, pb31_clean))
    finally:
        for i in range(len(bad_secret)):
            bad_secret[i] = 0

    # PB-32a: atomic rename fails before publication; previous remains intact.
    previous = keyring.read_bytes()
    rename_secret = bytearray(bytes([0x42]) * 32)
    original_replace = tool.os.replace
    def fail_tmp_rename(src, dst):
        if Path(src).name.endswith(".tmp") and Path(dst) == keyring:
            raise OSError("injected atomic rename failure")
        return original_replace(src, dst)
    try:
        try:
            with mock.patch.object(tool.os, "replace", side_effect=fail_tmp_rename):
                pb35_during_failure(keyring, keyring_dir, "pb35-pb32a", lambda: tool.deliver(keyring, month_key("test", 5), rename_secret, 120))
            pb32a_failed = False
        except tool.ToolError:
            pb32a_failed = True
        pb32a_clean = (keyring.read_bytes() == previous and
                       not list(keyring_dir.glob(keyring.name + ".*.tmp")) and
                       not Path(str(keyring) + ".tool.bak").exists())
        checks.add(f"{label} PB-32a rename failure preserves previous keyring",
                   (True, True), (pb32a_failed, pb32a_clean))
    finally:
        for i in range(len(rename_secret)):
            rename_secret[i] = 0

    # PB-32b: rename completed, then directory fsync fails; restore from backup.
    previous = keyring.read_bytes()
    post_secret = bytearray(bytes([0x43]) * 32)
    original_fsync_dir = tool.fsync_dir
    fsync_calls = {"n": 0}
    def fail_after_rename(directory):
        fsync_calls["n"] += 1
        if fsync_calls["n"] == 1:
            raise OSError("injected post-rename directory fsync failure")
        return original_fsync_dir(directory)
    try:
        try:
            with mock.patch.object(tool, "fsync_dir", side_effect=fail_after_rename):
                pb35_during_failure(keyring, keyring_dir, "pb35-pb32b", lambda: tool.deliver(keyring, month_key("test", 6), post_secret, 120))
            pb32b_failed = False
        except tool.ToolError:
            pb32b_failed = True
        pb32b_restored = (keyring.read_bytes() == previous and
                          not Path(str(keyring) + ".tool.bak").exists() and
                          not list(keyring_dir.glob(keyring.name + ".*.tmp")))
        checks.add(f"{label} PB-32b post-rename failure restores previous keyring",
                   (True, True), (pb32b_failed, pb32b_restored))
    finally:
        for i in range(len(post_secret)):
            post_secret[i] = 0

    # PB-34: aggregate invariant — every pre/post-publish fault above preserves
    # the previous usable keyring (or restores it after publication).
    checks.add(f"{label} PB-34 previous keyring preserved across PB-28..PB-33",
               True, all((pb28_failed, pb28_clean, pb29_failed, pb29_clean,
                          pb30_failed, pb30_clean, pb31_failed, pb31_clean,
                          pb32a_failed, pb32a_clean, pb32b_failed,
                          pb32b_restored, restored)))

    # PB-35: a separate OS process continuously parses the final during replacement.
    reader_ready = keyring_dir / "pb35-reader.ready"
    reader_stop = keyring_dir / "pb35-reader.stop"
    reader_status = keyring_dir / "pb35-reader.status"
    reader_code = r"""
import json, os, pathlib, stat, sys, time
final, ready, stop, status = map(pathlib.Path, sys.argv[1:5])
count = 0
ready.write_text("ready")
try:
    while not stop.exists():
        st = final.lstat()
        if not stat.S_ISREG(st.st_mode) or stat.S_IMODE(st.st_mode) != 0o600 or st.st_uid != os.getuid():
            raise RuntimeError("mode-or-owner")
        data = json.loads(final.read_text(encoding="utf-8"))
        if not isinstance(data, list) or len(data) != 1 or len(data[0].get("secret", "")) != 64:
            raise RuntimeError("partial-shape")
        count += 1
        time.sleep(0.001)
    status.write_text("OK " + str(count))
except Exception as exc:
    status.write_text("FAIL " + type(exc).__name__)
    raise
"""
    reader = subprocess.Popen(
        [sys.executable, "-c", reader_code, str(keyring), str(reader_ready),
         str(reader_stop), str(reader_status)],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, cwd=str(HERE))
    delivery_errors = []
    try:
        deadline = time.monotonic() + 10
        while not reader_ready.exists() and time.monotonic() < deadline:
            if reader.poll() is not None:
                break
            time.sleep(0.01)
        reader_started = reader_ready.exists() and reader.poll() is None
        for index in range(10):
            reader_secret = bytearray(bytes([0x50 + index]) * 32)
            try:
                tool.deliver(keyring, month_key("test", 200 + index), reader_secret, 120)
            except tool.ToolError as exc:
                delivery_errors.append(type(exc).__name__)
            finally:
                for offset in range(len(reader_secret)):
                    reader_secret[offset] = 0
    finally:
        reader_stop.touch(exist_ok=True)
        try:
            reader_stdout, reader_stderr = reader.communicate(timeout=10)
        except subprocess.TimeoutExpired:
            reader.kill()
            reader_stdout, reader_stderr = reader.communicate()
    reader_result = reader_status.read_text() if reader_status.exists() else ""
    reader_clean = (reader_started and reader.returncode == 0 and
                    reader_result.startswith("OK ") and
                    int(reader_result.split()[1]) > 0 and
                    not delivery_errors and
                    not list(keyring_dir.glob(keyring.name + ".*.tmp")) and
                    not Path(str(keyring) + ".tool.bak").exists())
    for marker in (reader_ready, reader_stop, reader_status):
        marker.unlink(missing_ok=True)
    checks.add(f"{label} PB-35 separate-process reader sees only complete keyrings",
               True, reader_clean)

    # PB-21..PB-27: simultaneous cooperative starts; repeat ten times.
    with psycopg.connect(dsn, autocommit=True) as conn:
        retire_all(conn)
        pb38_journal_before = base.journal_snapshot(conn)
    concurrent_pass = True
    concurrent_hyg = True
    for iteration in range(10):
        left = month_key("test", 100 + iteration * 2)
        right = month_key("test", 101 + iteration * 2)
        def command_for(kid, destination=None):
            target = destination or keyring
            return [sys.executable, str(TOOL), "--env", "test", "--dsn", dsn,
                    "--key-id", kid, "--keyring-path", str(target)]
        left_path = keyring_dir / (left + ".json")
        right_path = keyring_dir / (right + ".json")
        pa = subprocess.Popen(command_for(left, left_path), stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, text=True, cwd=str(HERE))
        pb = subprocess.Popen(command_for(right, right_path), stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, text=True, cwd=str(HERE))
        oa, ea = pa.communicate(timeout=90)
        ob, eb = pb.communicate(timeout=90)
        outcomes = sorted([pa.returncode, pb.returncode])
        with psycopg.connect(dsn, autocommit=True) as conn:
            count = active_count(conn)
            lock_count = conn.execute(
                "SELECT count(*) FROM pg_locks WHERE classid=%s",
                (tool.LOCK_CLASSID,)).fetchone()[0]
            journal_unchanged = base.journal_snapshot(conn) == pb38_journal_before
            pb47_48_ledger.append((f"PB-38-iteration-{iteration+1}", 1, count, lock_count, False))
            retire_all(conn)
        valid_keyrings = [delivered for delivered in (left_path, right_path) if delivered.exists()]
        pair_ok = (outcomes == [0, 1] and count == 1 and lock_count == 0
                   and journal_unchanged and len(valid_keyrings) == 1
                   and len(tool.read_keyring(valid_keyrings[0])) == 1)
        concurrent_pass = concurrent_pass and pair_ok
        for delivered in (left_path, right_path):
            delivered.unlink(missing_ok=True)
            Path(str(delivered) + ".tool.lock").unlink(missing_ok=True)
        concurrent_hyg = concurrent_hyg and not re.search(
            r"\b[0-9a-fA-F]{64}\b", oa + ea + ob + eb)
    checks.add(f"{label} PB-21..27 ten concurrent tool pairs",
               True, concurrent_pass)
    checks.add(f"{label} PB-38 ten two-tool races preserve one keyring and journal",
               True, concurrent_pass)
    checks.add(f"{label} PB-21..27 concurrent protocol hygiene",
               True, concurrent_hyg)

    # PB-22: N>=4 simultaneous cooperative starts; exactly one winner.
    with psycopg.connect(dsn, autocommit=True) as conn:
        retire_all(conn)
    n_ids = [month_key("test", 120 + i) for i in range(4)]
    n_paths = [keyring_dir / (kid + ".json") for kid in n_ids]
    n_procs = [subprocess.Popen(command_for(kid, dest), stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, text=True, cwd=str(HERE))
               for kid, dest in zip(n_ids, n_paths)]
    n_outputs = [proc.communicate(timeout=90) for proc in n_procs]
    n_codes = sorted(proc.returncode for proc in n_procs)
    with psycopg.connect(dsn, autocommit=True) as conn:
        n_count = active_count(conn)
        n_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
        n_key_ids = [row[0] for row in conn.execute(
            "SELECT key_id FROM app.actor_context_keys WHERE enabled AND retired_at IS NULL"
        ).fetchall()]
        retire_all(conn)
    checks.add(f"{label} PB-22 N=4 cooperative starts",
               ([0, 1, 1, 1], 1, 0, 1),
               (n_codes, n_count, n_locks, len(n_key_ids)))
    checks.add(f"{label} PB-22 N=4 protocol hygiene",
               True, all(not re.search(r"\b[0-9a-fA-F]{64}\b", out + err)
                         for out, err in n_outputs))
    for dest in n_paths:
        dest.unlink(missing_ok=True)
        Path(str(dest) + ".tool.lock").unlink(missing_ok=True)

    # PB-23: concurrent starts while one active key already exists all fail.
    existing_id = month_key("test", 124)
    existing = run_tool(dsn, "test", existing_id, keyring)
    existing_ids_to_try = [month_key("test", 130 + i) for i in range(4)]
    existing_paths = [keyring_dir / (kid + ".json") for kid in existing_ids_to_try]
    existing_procs = [subprocess.Popen(command_for(kid, dest),
                                       stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                       text=True, cwd=str(HERE))
                      for kid, dest in zip(existing_ids_to_try, existing_paths)]
    existing_outputs = [proc.communicate(timeout=90) for proc in existing_procs]
    existing_codes = sorted(proc.returncode for proc in existing_procs)
    with psycopg.connect(dsn, autocommit=True) as conn:
        existing_count = active_count(conn)
        existing_ids = [row[0] for row in conn.execute(
            "SELECT key_id FROM app.actor_context_keys WHERE enabled AND retired_at IS NULL"
        ).fetchall()]
        existing_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
        retire_all(conn)
    checks.add(f"{label} PB-23 N=4 starts with existing active key",
               (0, [1, 1, 1, 1], 1, 1, 0),
               (existing.returncode, existing_codes, existing_count,
                len(existing_ids), existing_locks))
    checks.add(f"{label} PB-23 protocol hygiene",
               True, all(not re.search(r"\b[0-9a-fA-F]{64}\b", out + err)
                         for out, err in existing_outputs))
    keyring.unlink(missing_ok=True)
    Path(str(keyring) + ".tool.lock").unlink(missing_ok=True)
    for dest in existing_paths:
        dest.unlink(missing_ok=True)
        Path(str(dest) + ".tool.lock").unlink(missing_ok=True)

    # PB-24: terminate the provisioning backend after the adapter commit.
    # PostgreSQL must release the session advisory lock when the process dies.
    crash_id = month_key("test", 170)
    crash_ready = keyring_dir / "pb24-backend-ready"
    crash_code = r"""
import pathlib, sys, time
sys.path.insert(0, sys.argv[1])
import provision_tac_tool as tool
ready = pathlib.Path(sys.argv[2])
original_provision = tool.provision
def pause_after_commit(dsn, key_id, secret, ttl):
    result = original_provision(dsn, key_id, secret, ttl)
    ready.write_text("committed")
    while True:
        time.sleep(1)
tool.provision = pause_after_commit
raise SystemExit(tool.main(["--env", "test", "--dsn", sys.argv[3],
                            "--key-id", sys.argv[4]]))
"""
    crash = subprocess.Popen(
        [sys.executable, "-c", crash_code, str(HERE), str(crash_ready),
         dsn, crash_id], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        text=True, cwd=str(HERE))
    try:
        deadline = time.monotonic() + 30
        while not crash_ready.exists() and time.monotonic() < deadline:
            if crash.poll() is not None:
                break
            time.sleep(0.02)
        crash_reached = crash_ready.exists() and crash.poll() is None
        if crash.poll() is None:
            crash.kill()
        crash.communicate(timeout=10)
    finally:
        crash_ready.unlink(missing_ok=True)
    with psycopg.connect(dsn, autocommit=True) as conn:
        crash_count = active_count(conn)
        crash_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
        retire_all(conn)
    crash_retry_id = month_key("test", 171)
    crash_retry = run_tool(dsn, "test", crash_retry_id)
    with psycopg.connect(dsn, autocommit=True) as conn:
        crash_retry_count = active_count(conn)
        crash_retry_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
        retire_all(conn)
    checks.add(f"{label} PB-24 killed backend releases lock and retry succeeds",
               (True, 1, 0, 0, 1, 0),
               (crash_reached, crash_count, crash_locks,
                crash_retry.returncode, crash_retry_count, crash_retry_locks))

    # PB-27: an operation waiting on a held session lock proceeds after the
    # lock-owning backend is terminated by the operating system.
    holder_ready = keyring_dir / "pb27-holder-ready"
    holder_code = r"""
import pathlib, sys, time, psycopg
dsn, ready, classid = sys.argv[1], pathlib.Path(sys.argv[2]), int(sys.argv[3])
with psycopg.connect(dsn) as conn:
    with conn.transaction():
        oid = conn.execute("SELECT oid FROM pg_database WHERE datname=current_database()").fetchone()[0]
        conn.execute("SELECT pg_advisory_xact_lock(%s, %s)", (classid, oid))
        ready.write_text("locked")
        while True:
            time.sleep(1)
"""
    holder = subprocess.Popen(
        [sys.executable, "-c", holder_code, dsn, str(holder_ready),
         str(tool.LOCK_CLASSID)], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        text=True, cwd=str(HERE))
    waiting_id = month_key("test", 172)
    waiting = None
    try:
        deadline = time.monotonic() + 30
        while not holder_ready.exists() and time.monotonic() < deadline:
            if holder.poll() is not None:
                break
            time.sleep(0.02)
        holder_started = holder_ready.exists() and holder.poll() is None
        if holder_started:
            waiting = subprocess.Popen(command_for(waiting_id),
                                        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                        text=True, cwd=str(HERE))
            wait_deadline = time.monotonic() + 10
            waiting_was_blocked = False
            while time.monotonic() < wait_deadline and waiting.poll() is None:
                with psycopg.connect(dsn, autocommit=True) as monitor:
                    blocked = monitor.execute(
                        "SELECT count(*) FROM pg_stat_activity "
                        "WHERE wait_event_type='Lock' "
                        "AND query ILIKE '%pg_advisory_xact_lock%'"
                    ).fetchone()[0]
                if blocked:
                    waiting_was_blocked = True
                    break
                time.sleep(0.02)
            holder.kill()
            holder.communicate(timeout=10)
            waiting_out, waiting_err = waiting.communicate(timeout=90)
        else:
            waiting_was_blocked = False
            waiting_out, waiting_err = "", ""
    finally:
        if holder.poll() is None:
            holder.kill()
        holder.communicate()
        if waiting is not None and waiting.poll() is None:
            waiting.kill()
            waiting.communicate()
        holder_ready.unlink(missing_ok=True)
    with psycopg.connect(dsn, autocommit=True) as conn:
        waiting_count = active_count(conn)
        waiting_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
        retire_all(conn)
    checks.add(f"{label} PB-27 waiter proceeds after lock backend termination",
               (True, True, 0, 1, 0),
               (holder_started, waiting_was_blocked,
                waiting.returncode if waiting is not None else None,
                waiting_count, waiting_locks))

    # PB-45: the first real tool operation commits its adapter row and holds
    # the transaction lock before post-guard; a second tool waits. Killing the
    # first process releases the lock, and the waiter must observe the
    # committed row and refuse rather than creating a second key.
    pb45_holder_id = month_key("test", 450)
    pb45_waiter_id = month_key("test", 451)
    pb45_holder_path = keyring_dir / "pb45-holder.keyring.json"
    pb45_waiter_path = keyring_dir / "pb45-waiter.keyring.json"
    pb45_ready = keyring_dir / "pb45-holder.ready"
    pb45_script = r"""
import pathlib, sys, time
sys.path.insert(0, sys.argv[1])
import provision_tac_tool as tool
ready = pathlib.Path(sys.argv[2])
original = tool.provision
def pause_after_adapter_commit(dsn, key_id, secret, ttl):
    result = original(dsn, key_id, secret, ttl)
    ready.write_text("adapter-committed")
    while True:
        time.sleep(1)
tool.provision = pause_after_adapter_commit
raise SystemExit(tool.main(["--env", "test", "--dsn", sys.argv[3],
    "--key-id", sys.argv[4], "--keyring-path", sys.argv[5]]))
"""
    pb45_holder = subprocess.Popen(
        [sys.executable, "-c", pb45_script, str(HERE), str(pb45_ready),
         dsn, pb45_holder_id, str(pb45_holder_path)],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, cwd=str(HERE))
    pb45_waiter = None
    pb45_waiting = False
    pb45_holder_started = False
    pb45_waiter_out = pb45_waiter_err = ""
    try:
        deadline = time.monotonic() + 30
        while not pb45_ready.exists() and time.monotonic() < deadline:
            if pb45_holder.poll() is not None:
                break
            time.sleep(0.02)
        pb45_holder_started = pb45_ready.exists() and pb45_holder.poll() is None
        if pb45_holder_started:
            pb45_waiter = subprocess.Popen(
                command_for(pb45_waiter_id, pb45_waiter_path),
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, cwd=str(HERE))
            wait_deadline = time.monotonic() + 15
            while time.monotonic() < wait_deadline and pb45_waiter.poll() is None:
                with psycopg.connect(dsn, autocommit=True) as monitor:
                    blocked = monitor.execute(
                        "SELECT count(*) FROM pg_stat_activity "
                        "WHERE wait_event_type='Lock' "
                        "AND query ILIKE '%pg_advisory_xact_lock%'"
                    ).fetchone()[0]
                if blocked:
                    pb45_waiting = True
                    break
                time.sleep(0.02)
        if pb45_holder.poll() is None:
            pb45_holder.kill()
        pb45_holder.communicate(timeout=10)
        if pb45_waiter is not None:
            pb45_waiter_out, pb45_waiter_err = pb45_waiter.communicate(timeout=90)
    finally:
        if pb45_holder.poll() is None:
            pb45_holder.kill()
        pb45_holder.communicate()
        if pb45_waiter is not None and pb45_waiter.poll() is None:
            pb45_waiter.kill()
            pb45_waiter.communicate()
        pb45_ready.unlink(missing_ok=True)
    with psycopg.connect(dsn, autocommit=True) as conn:
        pb45_count = active_count(conn)
        pb45_holder_rows = conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s AND enabled",
            (pb45_holder_id,)).fetchone()[0]
        pb45_waiter_rows = conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s",
            (pb45_waiter_id,)).fetchone()[0]
        pb45_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
        pb47_48_ledger.append(("PB-45", 1, pb45_count, pb45_locks, False))
        retire_all(conn)
    checks.add(f"{label} PB-45 killed committed lock-holder releases waiter to FC-07",
               (True, True, 1, 1, 1, 0, 0, False),
               (pb45_holder_started, pb45_waiting,
                pb45_waiter.returncode if pb45_waiter is not None else None,
                pb45_count, pb45_holder_rows, pb45_waiter_rows, pb45_locks,
                pb45_holder_path.exists() or pb45_waiter_path.exists()))
    checks.add(f"{label} PB-45 waiter protocol hygiene", True,
               not re.search(r"\b[0-9a-fA-F]{64}\b",
                             pb45_waiter_out + pb45_waiter_err))
    for target in (pb45_holder_path, pb45_waiter_path):
        target.unlink(missing_ok=True)
        Path(str(target) + ".tool.lock").unlink(missing_ok=True)

    # PB-37: kill -9 at deterministic delivery boundaries, then run recovery.
    pb37_previous = keyring.read_bytes()
    crash_points = [
        ("before-D6", "link-before", "previous"),
        ("after-D6-before-D7", "replace-before", "previous"),
        ("after-D7-before-D8", "fsync-before", "new"),
        ("after-D8-before-D9", "backup-unlink-before", "new"),
    ]
    pb37_results = []
    for index, (point, hook, expected_version) in enumerate(crash_points):
        keyring.write_bytes(pb37_previous)
        os.chmod(keyring, 0o600)
        ready = keyring_dir / f"pb37-{index}.ready"
        new_id = month_key("test", 180 + index)
        crash_script = r"""
import pathlib, sys, time
sys.path.insert(0, sys.argv[1])
import provision_tac_tool as tool
from pathlib import Path
path, ready, hook, kid = Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4], sys.argv[5]
def pause():
    ready.write_text("at-boundary")
    while True:
        time.sleep(1)
if hook == "link-before":
    original = tool.os.link
    def injected(src, dst, *args, **kwargs):
        pause()
        return original(src, dst, *args, **kwargs)
    tool.os.link = injected
elif hook == "replace-before":
    original = tool.os.replace
    def injected(src, dst, *args, **kwargs):
        if str(src).endswith(".tmp") and Path(dst) == path:
            pause()
        return original(src, dst, *args, **kwargs)
    tool.os.replace = injected
elif hook == "fsync-before":
    original = tool.fsync_dir
    def injected(directory):
        pause()
        return original(directory)
    tool.fsync_dir = injected
elif hook == "backup-unlink-before":
    original = Path.unlink
    def injected(self, *args, **kwargs):
        if self == Path(str(path) + ".tool.bak"):
            pause()
        return original(self, *args, **kwargs)
    Path.unlink = injected
secret = bytearray(bytes([0x60 + int(kid[-1])]) * 32)
try:
    tool.deliver(path, kid, secret, 120)
finally:
    for i in range(len(secret)):
        secret[i] = 0
"""
        child = subprocess.Popen(
            [sys.executable, "-c", crash_script, str(HERE), str(keyring),
             str(ready), hook, new_id],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, cwd=str(HERE))
        reached = False
        try:
            deadline = time.monotonic() + 20
            while not ready.exists() and time.monotonic() < deadline:
                if child.poll() is not None:
                    break
                time.sleep(0.01)
            reached = ready.exists() and child.poll() is None
            if child.poll() is None:
                child.kill()
            child.communicate(timeout=10)
        finally:
            ready.unlink(missing_ok=True)
        if reached:
            try:
                recovery_action = tool.recover_delivery(keyring, "test")
                records = tool.read_keyring(keyring)
                expected_id = (new_id if expected_version == "new"
                               else json.loads(pb37_previous.decode())[0]["key_id"])
                expected_action = ("none" if point == "before-D6"
                                   else "removed-stale-backup")
                state_ok = (len(records) == 1 and records[0]["key_id"] == expected_id
                            and keyring.stat().st_mode & 0o777 == 0o600
                            and keyring.stat().st_uid == os.getuid()
                            and recovery_action == expected_action)
                clean = (not list(keyring_dir.glob(keyring.name + ".*.tmp"))
                         and not Path(str(keyring) + ".tool.bak").exists())
                pb37_results.append(reached and state_ok and clean)
            except Exception:
                pb37_results.append(False)
        else:
            pb37_results.append(False)
    checks.add(f"{label} PB-37 SIGKILL recovery at four delivery boundaries",
               [True, True, True, True], pb37_results)

    # PB-37 D8 failure path: directory fsync reports an error after the new
    # final has been renamed. The in-process recovery must restore previous.
    d8_previous = keyring.read_bytes()
    d8_id = month_key("test", 184)
    d8_secret = bytearray(bytes([0x6A]) * 32)
    original_fsync_dir = tool.fsync_dir
    d8_calls = {"n": 0}
    def fail_d8_after_rename(directory):
        d8_calls["n"] += 1
        if d8_calls["n"] == 1:
            raise OSError("injected D8 directory fsync failure")
        return original_fsync_dir(directory)
    try:
        with mock.patch.object(tool, "fsync_dir", side_effect=fail_d8_after_rename):
            try:
                tool.deliver(keyring, d8_id, d8_secret, 120)
                d8_restored = False
            except tool.ToolError:
                d8_restored = keyring.read_bytes() == d8_previous
        d8_clean = (not Path(str(keyring) + ".tool.bak").exists()
                    and not list(keyring_dir.glob(keyring.name + ".*.tmp")))
    finally:
        for i in range(len(d8_secret)):
            d8_secret[i] = 0
    checks.add(f"{label} PB-37 D8 fsync failure restores previous", True,
               d8_restored and d8_clean)
    keyring.write_bytes(pb37_previous)
    os.chmod(keyring, 0o600)

    # PB-42: adapter/database failure after the tool has acquired its
    # transaction-scoped advisory lock but before INSERT. The lock transaction
    # must roll back, no row/file may appear, and a clean retry must succeed.
    pb42_id = month_key("test", 420)
    pb42_path = keyring_dir / "pb42.keyring.json"
    pb42_output = io.StringIO()
    with psycopg.connect(dsn, autocommit=True) as conn:
        retire_all(conn)
    with mock.patch.object(tool, "provision", side_effect=psycopg.OperationalError("injected pre-INSERT disconnect")):
        with contextlib.redirect_stdout(pb42_output):
            pb42_exit = tool.main([
                "--env", "test", "--dsn", dsn, "--key-id", pb42_id,
                "--keyring-path", str(pb42_path),
            ])
    with psycopg.connect(dsn, autocommit=True) as conn:
        pb42_count = active_count(conn)
        pb42_rows = conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s", (pb42_id,)
        ).fetchone()[0]
        pb42_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s", (tool.LOCK_CLASSID,)
        ).fetchone()[0]
    checks.add(f"{label} PB-42 pre-INSERT adapter failure is fail-closed",
               (1, 0, 0, 0, False),
               (pb42_exit, pb42_count, pb42_rows, pb42_locks, pb42_path.exists()))
    checks.add(f"{label} PB-42 failure protocol is secret-safe", True,
               "result=FAILED" in pb42_output.getvalue()
               and not re.search(r"\b[0-9a-fA-F]{64}\b", pb42_output.getvalue()))
    pb42_retry = run_tool(dsn, "test", pb42_id, pb42_path)
    with psycopg.connect(dsn, autocommit=True) as conn:
        pb42_retry_state = (active_count(conn), conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s AND enabled",
            (pb42_id,)).fetchone()[0], conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s", (tool.LOCK_CLASSID,)
        ).fetchone()[0])
        pb47_48_ledger.append(("PB-42", 1, pb42_retry_state[0], pb42_retry_state[2], False))
        retire_all(conn)
    checks.add(f"{label} PB-42 clean retry succeeds after rollback",
               (0, (1, 1, 0)), (pb42_retry.returncode, pb42_retry_state))
    pb42_path.unlink(missing_ok=True)
    Path(str(pb42_path) + ".tool.lock").unlink(missing_ok=True)

    # PB-43: terminate the adapter backend immediately after SQL_INSERT and
    # before its transaction can COMMIT. PostgreSQL must roll the INSERT back.
    with psycopg.connect(dsn, autocommit=True) as conn:
        retire_all(conn)
        pb43_journal_before = base.journal_snapshot(conn)
    pb43_id = month_key("test", 430)
    pb43_path = keyring_dir / "pb43.keyring.json"
    original_adapter_connect = base.adapter._connect
    class PB43Cursor:
        def __init__(self, cursor, pid):
            self.cursor, self.pid = cursor, pid
        def __enter__(self):
            self.cursor.__enter__()
            return self
        def __exit__(self, *args):
            return self.cursor.__exit__(*args)
        def __getattr__(self, name):
            return getattr(self.cursor, name)
        def execute(self, query, params=None):
            result = (self.cursor.execute(query, params) if params is not None
                      else self.cursor.execute(query))
            if query == base.adapter.SQL_INSERT:
                with psycopg.connect(dsn, autocommit=True) as killer:
                    terminated = killer.execute(
                        "SELECT pg_terminate_backend(%s)", (self.pid,)
                    ).fetchone()[0]
                deadline = time.monotonic() + 10
                while time.monotonic() < deadline:
                    with psycopg.connect(dsn, autocommit=True) as observer:
                        alive = observer.execute(
                            "SELECT 1 FROM pg_stat_activity WHERE pid=%s",
                            (self.pid,)).fetchone()
                    if not alive:
                        break
                    time.sleep(0.01)
                if not terminated or alive:
                    raise AssertionError("PB-43 adapter backend termination was not confirmed")
            return result
    class PB43Connection:
        def __init__(self, conn):
            self.conn, self.pid = conn, conn.info.backend_pid
        def cursor(self, *args, **kwargs):
            return PB43Cursor(self.conn.cursor(*args, **kwargs), self.pid)
        def transaction(self):
            return self.conn.transaction()
        def close(self):
            return self.conn.close()
    def pb43_connect(target_dsn):
        return PB43Connection(original_adapter_connect(target_dsn))
    pb43_output = io.StringIO()
    with mock.patch.object(base.adapter, "_connect", side_effect=pb43_connect):
        with contextlib.redirect_stdout(pb43_output):
            pb43_exit = tool.main([
                "--env", "test", "--dsn", dsn, "--key-id", pb43_id,
                "--keyring-path", str(pb43_path),
            ])
    with psycopg.connect(dsn, autocommit=True) as conn:
        pb43_count = active_count(conn)
        pb43_rows = conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s",
            (pb43_id,)).fetchone()[0]
        pb43_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
        pb43_journal_after = base.journal_snapshot(conn)
    checks.add(f"{label} PB-43 backend termination before adapter COMMIT rolls INSERT back",
               (1, 0, 0, True, False),
               (pb43_exit, pb43_count, pb43_locks,
                pb43_journal_before == pb43_journal_after, pb43_path.exists()))
    checks.add(f"{label} PB-43 terminated-adapter row absent",
               0, pb43_rows)
    checks.add(f"{label} PB-43 failure protocol is secret-safe", True,
               "result=FAILED" in pb43_output.getvalue()
               and not re.search(r"\b[0-9a-fA-F]{64}\b", pb43_output.getvalue()))
    # PB-46(a): retry after a pre-COMMIT failure converges to one valid key.
    pb43_retry = run_tool(dsn, "test", pb43_id, pb43_path)
    with psycopg.connect(dsn, autocommit=True) as conn:
        pb43_retry_state = (active_count(conn),
            conn.execute("SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s AND enabled",
                         (pb43_id,)).fetchone()[0],
            conn.execute("SELECT count(*) FROM pg_locks WHERE classid=%s",
                         (tool.LOCK_CLASSID,)).fetchone()[0])
        pb47_48_ledger.append(("PB-43/PB-46(a)", 1, pb43_retry_state[0], pb43_retry_state[2], False))
        retire_all(conn)
    checks.add(f"{label} PB-46(a) retry after PB-43 succeeds exactly once",
               (0, (1, 1, 0), True),
               (pb43_retry.returncode, pb43_retry_state, pb43_path.exists()))
    pb43_path.unlink(missing_ok=True)
    Path(str(pb43_path) + ".tool.lock").unlink(missing_ok=True)

    # PB-44: terminate the tool's lock backend after adapter COMMIT but before
    # the post-guard. The committed row is an expected orphan; no keyring ships.
    pb44_id = month_key("test", 440)
    pb44_path = keyring_dir / "pb44.keyring.json"
    original_connect = tool.psycopg.connect
    captured_lock_pid = {"pid": None}
    def capture_lock_connect(*args, **kwargs):
        conn = original_connect(*args, **kwargs)
        if kwargs.get("autocommit") is True and captured_lock_pid["pid"] is None:
            captured_lock_pid["pid"] = conn.info.backend_pid
        return conn
    original_tool_provision = tool.provision
    def commit_then_kill_lock(target_dsn, kid, secret, ttl):
        result = original_tool_provision(target_dsn, kid, secret, ttl)
        pid = captured_lock_pid["pid"]
        if pid is None:
            raise AssertionError("PB-44 lock backend was not captured")
        with original_connect(dsn, autocommit=True) as killer:
            terminated = killer.execute(
                "SELECT pg_terminate_backend(%s)", (pid,)
            ).fetchone()[0]
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            with original_connect(dsn, autocommit=True) as observer:
                alive = observer.execute(
                    "SELECT 1 FROM pg_stat_activity WHERE pid=%s", (pid,)
                ).fetchone()
            if not alive:
                break
            time.sleep(0.01)
        if not terminated or alive:
            raise AssertionError("PB-44 lock backend termination was not confirmed")
        return result
    pb44_output = io.StringIO()
    with mock.patch.object(tool.psycopg, "connect", side_effect=capture_lock_connect):
        with mock.patch.object(tool, "provision", side_effect=commit_then_kill_lock):
            with contextlib.redirect_stdout(pb44_output):
                pb44_exit = tool.main([
                    "--env", "test", "--dsn", dsn, "--key-id", pb44_id,
                    "--keyring-path", str(pb44_path),
                ])
    with psycopg.connect(dsn, autocommit=True) as conn:
        pb44_count = active_count(conn)
        pb44_rows = conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s AND enabled",
            (pb44_id,)).fetchone()[0]
        pb44_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
    checks.add(f"{label} PB-44 lock backend termination after adapter COMMIT records orphan",
               (1, 1, 0, False),
               (pb44_exit, pb44_count, pb44_locks, pb44_path.exists()))
    checks.add(f"{label} PB-44 committed adapter row remains", 1, pb44_rows)
    checks.add(f"{label} PB-44 failure protocol is secret-safe", True,
               "result=FAILED" in pb44_output.getvalue()
               and not re.search(r"\b[0-9a-fA-F]{64}\b", pb44_output.getvalue()))
    # PB-46(b): orphan state blocks retry; it must not create another key.
    pb44_retry = run_tool(dsn, "test", pb44_id, pb44_path)
    with psycopg.connect(dsn, autocommit=True) as conn:
        pb44_retry_state = (active_count(conn),
            conn.execute("SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s",
                         (pb44_id,)).fetchone()[0],
            conn.execute("SELECT count(*) FROM pg_locks WHERE classid=%s",
                         (tool.LOCK_CLASSID,)).fetchone()[0])
        pb47_48_ledger.append(("PB-44/PB-46(b)", 1, pb44_retry_state[0], pb44_retry_state[2], False))
        retire_all(conn)
    checks.add(f"{label} PB-46(b) retry after PB-44 orphan fails closed",
               (1, (1, 1, 0), False),
               (pb44_retry.returncode, pb44_retry_state, pb44_path.exists()))
    pb44_path.unlink(missing_ok=True)
    Path(str(pb44_path) + ".tool.lock").unlink(missing_ok=True)

    # PB-39 phase 0: force a direct adapter INSERT after the tool's
    # adapter transaction commits but before its post-guard runs.
    with psycopg.connect(dsn, autocommit=True) as conn:
        retire_all(conn)
    incident_path = keyring_dir / "pb39.keyring.json"
    incident_tool_id = month_key("test", 80)
    incident_direct_id = month_key("test", 81)
    inserted = threading.Event()
    release = threading.Event()
    output = io.StringIO()
    result_codes = []
    original_adapter_provision = base.adapter.provision

    def pause_after_tool_insert(target_dsn, kid, secret, ttl):
        result = original_adapter_provision(target_dsn, kid, secret, ttl)
        inserted.set()
        if not release.wait(30):
            raise RuntimeError("test barrier timed out")
        return result

    def run_incident_tool():
        with contextlib.redirect_stdout(output):
            result_codes.append(tool.main([
                "--env", "test", "--dsn", dsn, "--key-id", incident_tool_id,
                "--keyring-path", str(incident_path),
            ]))

    with mock.patch.object(tool, "provision", side_effect=pause_after_tool_insert):
        worker = threading.Thread(target=run_incident_tool, daemon=True)
        worker.start()
        reached_barrier = inserted.wait(30)
        direct_buf = bytearray(secrets.token_bytes(32))
        direct_ok = False
        try:
            if reached_barrier:
                base.adapter.provision(dsn, incident_direct_id, direct_buf, 120)
                direct_ok = True
                with psycopg.connect(dsn, autocommit=True) as conn:
                    incident_count = active_count(conn)
            else:
                incident_count = -1
        finally:
            for index in range(len(direct_buf)):
                direct_buf[index] = 0
            release.set()
            worker.join(90)
    with psycopg.connect(dsn, autocommit=True) as conn:
        incident_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
    # PB-46(c): after the documented two-row phase-0 residual, a new tool
    # request must refuse without creating a third enabled row.
    incident_retry_id = month_key("test", 84)
    incident_retry_path = keyring_dir / "pb39-retry.keyring.json"
    incident_retry = run_tool(dsn, "test", incident_retry_id, incident_retry_path)
    with psycopg.connect(dsn, autocommit=True) as conn:
        incident_retry_state = (active_count(conn),
            conn.execute("SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s",
                         (incident_retry_id,)).fetchone()[0],
            conn.execute("SELECT count(*) FROM pg_locks WHERE classid=%s",
                         (tool.LOCK_CLASSID,)).fetchone()[0])
        pb47_48_ledger.append(("PB-39/PB-46(c) documented residual, OFQ-1", 2, incident_retry_state[0], incident_retry_state[2], True))
        retire_all(conn)
    checks.add(f"{label} PB-46(c) retry after PB-39 residual refuses third key",
               (1, (2, 0, 0), False),
               (incident_retry.returncode, incident_retry_state, incident_retry_path.exists()))
    incident_retry_path.unlink(missing_ok=True)
    Path(str(incident_retry_path) + ".tool.lock").unlink(missing_ok=True)
    incident_output = output.getvalue()
    checks.add(f"{label} PB-39 F-06 bypass triggers INCIDENT",
               (True, True, True, 2, 0),
               (reached_barrier and direct_ok and not worker.is_alive(),
                result_codes == [1],
                "result=INCIDENT" in incident_output and "classid=208021729" in incident_output and "objid=" in incident_output,
                incident_count, incident_locks))
    checks.add(f"{label} PB-39 bypass protocol hygiene",
               True, not re.search(r"\b[0-9a-fA-F]{64}\b", incident_output)
               and not incident_path.exists())
    Path(str(incident_path) + ".tool.lock").unlink(missing_ok=True)

    # PB-40 phase 0: two direct adapter calls do not participate in the
    # cooperative lock and can both commit; this is the documented residual.
    direct_ids = [month_key("test", 82), month_key("test", 83)]
    direct_results = []
    for kid in direct_ids:
        value = secrets.token_hex(32)
        cmd = [sys.executable, str(HERE / "provision_tac_key.py"),
               "--dsn", dsn, "--key-id", kid, "--env", "test"]
        direct_results.append(subprocess.run(
            cmd, input=value, capture_output=True, text=True,
            timeout=60, cwd=str(HERE)))
    with psycopg.connect(dsn, autocommit=True) as conn:
        direct_count = active_count(conn)
        direct_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
        pb47_48_ledger.append(("PB-40 documented residual, OFQ-1", 2, direct_count, direct_locks, True))
        retire_all(conn)
    checks.add(f"{label} PB-40 direct adapter bypass residual",
               (0, 0, 2, 0),
               (direct_results[0].returncode, direct_results[1].returncode,
                direct_count, direct_locks))
    checks.add(f"{label} PB-40 direct adapter protocol hygiene",
               True, all(not re.search(r"\b[0-9a-fA-F]{64}\b", p.stdout + p.stderr)
                         for p in direct_results))

    seed_id = month_key("test", 90)
    seed = run_tool(dsn, "test", seed_id, keyring)
    checks.add(f"{label} F-06 bypass precondition: one active tool key", 0, seed.returncode)

    # F-06 boundary: direct adapter is an explicitly documented bypass in phase 0.
    # This proves the residual; it does NOT claim the tool can prevent that path.
    bypass_id = month_key("test", 9)
    bypass_secret = secrets.token_hex(32)
    cmd = [sys.executable, str(HERE / "provision_tac_key.py"),
           "--dsn", dsn, "--key-id", bypass_id, "--env", "test"]
    p = subprocess.run(cmd, input=bypass_secret, capture_output=True, text=True,
                       timeout=60, cwd=str(HERE))
    with psycopg.connect(dsn, autocommit=True) as conn:
        residual_count = active_count(conn)
        residual_locks = conn.execute(
            "SELECT count(*) FROM pg_locks WHERE classid=%s",
            (tool.LOCK_CLASSID,)).fetchone()[0]
        pb47_48_ledger.append(("PB-41 documented residual, OFQ-1", 2, residual_count, residual_locks, True))
    checks.add(f"{label} PB-41 F-06 documented adapter bypass",
               (0, 2), (p.returncode, residual_count))
    checks.add(f"{label} PB-41 adapter protocol contains no secret",
               True, bypass_secret not in p.stdout + p.stderr)
    # PB-47/PB-48: every §4.2 scenario has an explicit per-run SQL-state
    # record; phase-0 bypasses are visibly marked as documented OFQ-1 residuals.
    pb47_expected = all(actual == expected for _, expected, actual, _, _ in pb47_48_ledger)
    pb48_clear = all(lock_count == 0 for _, _, _, lock_count, _ in pb47_48_ledger)
    pb47_residual_names = {
        scenario for scenario, _, _, _, residual in pb47_48_ledger if residual
    }
    pb47_residuals_marked = (
        pb47_residual_names == {
            "PB-39/PB-46(c) documented residual, OFQ-1",
            "PB-40 documented residual, OFQ-1",
            "PB-41 documented residual, OFQ-1",
        }
    )
    checks.add(f"{label} PB-47 per-scenario active-key ledger",
               (True, True), (pb47_expected, pb47_residuals_marked))
    checks.add(f"{label} PB-48 per-scenario advisory-lock release",
               True, pb48_clear)
    checks.add(f"{label} PB-47/48 ledger completeness",
               17, len(pb47_48_ledger))
    print(f"[{label} PB-47/48] scenario ledger={pb47_48_ledger!r}", flush=True)
    # This isolated test DB is disposable. Retire both rows before the next group.
    with psycopg.connect(dsn, autocommit=True) as conn:
        retire_all(conn)
        checks.add(f"{label} cleanup returns active count to zero", 0, active_count(conn))
    keyring.unlink(missing_ok=True)
    Path(str(keyring) + ".tool.lock").unlink(missing_ok=True)

    # PB-08: automatic key_id follows tac-YYYYMM-test-N and is persisted.
    auto = run_tool(dsn, "test", None, keyring)
    auto_match = re.search(r"key_id=(tac-\d{6}-test-\d+)", auto.stdout)
    with psycopg.connect(dsn, autocommit=True) as conn:
        auto_row = conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s AND enabled",
            (auto_match.group(1) if auto_match else "",)).fetchone()[0]
        retire_all(conn)
    checks.add(f"{label} PB-08 automatic key_id format and DB row",
               (0, True, 1),
               (auto.returncode, bool(auto_match), auto_row))

    # PB-15: rotation/revocation require explicit keyring and quiescence controls.
    rotate = run_tool(dsn, "test", None, None, "--rotate")
    revoke = run_tool(dsn, "test", None, None, "--revoke")
    checks.add(f"{label} PB-15 rotate/revoke reject incomplete safety controls",
               (2, 2), (rotate.returncode, revoke.returncode))

    # PB-16: environment/key_id mismatch is rejected before DB mutation.
    mismatch = run_tool(dsn, "test", month_key("dev", 501), None)
    with psycopg.connect(dsn, autocommit=True) as conn:
        mismatch_row = conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s",
            (month_key("dev", 501),)).fetchone()[0]
        mismatch_active = active_count(conn)
    checks.add(f"{label} PB-16 environment mismatch rejected pre-insert",
               (1, 0, 0), (mismatch.returncode, mismatch_row, mismatch_active))
    bad_month = run_tool(unavailable_dsn, "test", "tac-202613-test-501")
    overlong_id = "tac-" + "2" * 60
    overlong = run_tool(unavailable_dsn, "test", overlong_id)
    checks.add(f"{label} PB-16 invalid month rejected before DB access",
               True, bad_month.returncode == 1 and
               "stage=tool-args-validate" in (bad_month.stdout + bad_month.stderr) and
               "database unavailable" not in (bad_month.stdout + bad_month.stderr).lower())
    checks.add(f"{label} PB-16 overlong key_id rejected before DB access",
               True, overlong.returncode == 1 and
               "stage=tool-args-validate" in (overlong.stdout + overlong.stderr) and
               "database unavailable" not in (overlong.stdout + overlong.stderr).lower())

    # Test-only memory delivery: no keyring path is created by default.
    memory_id = month_key("test", 10)
    p = run_tool(dsn, "test", memory_id)
    checks.add(f"{label} test environment defaults to memory-only", 0, p.returncode)
    checks.add(f"{label} memory-only protocol", True,
               "owner=memory-only" in p.stdout and "keyring_path=" not in p.stdout)
    with psycopg.connect(dsn, autocommit=True) as conn:
        checks.add(f"{label} memory-only row committed", 1, active_count(conn))
        retire_all(conn)
    checks.add(f"{label} PB-18 schema migration runner untouched",
               True, not any(p.name.startswith("TC-0301-") for p in MIGRATIONS.iterdir()))
    checks.add(f"{label} no test keyring leaked into repo",
               False, (HERE.parent.parent / ".secrets" / "local" / "tac-dev.keyring.json").exists())

    # No TAC value is included in test artifacts or protocol strings.
    return initial_count



def create_secondary_owned_database(label, admin_dsn, run_id, expected_root, adm):
    """Create a second DB with the same persistent ownership proof as W-1.1a."""
    base.read_run_manifest(expected_root, run_id)
    base.verify_cluster_identity(adm, label, run_id, expected_root)
    pre_dbs = base.snapshot_databases(adm)
    pre_roles = base.snapshot_roles(adm)
    primary_db = base.derive_test_db(run_id)
    if primary_db not in pre_dbs:
        raise base.GuardRefusal(
            "secondary-owner-precheck",
            "primary owned database is absent from the cluster snapshot")
    secondary_db = primary_db[:-1] + "x"
    if secondary_db in pre_dbs:
        raise base.GuardRefusal(
            "secondary-database-collision",
            "secondary database name already exists; refusing to reuse it")
    active_template_sessions = adm.execute(
        "SELECT count(*) FROM pg_stat_activity "
        "WHERE datname=%s AND pid <> pg_backend_pid()", (primary_db,)
    ).fetchone()[0]
    if active_template_sessions:
        raise base.GuardRefusal(
            "secondary-template-busy",
            "primary database has active sessions; refusing to clone it")
    adm.execute(base.sql.SQL("CREATE DATABASE {} WITH TEMPLATE {}").format(
        base.sql.Identifier(secondary_db), base.sql.Identifier(primary_db)))
    secondary_dsn = base.db_dsn(admin_dsn, secondary_db)
    with psycopg.connect(secondary_dsn, autocommit=True) as own:
        owners = [row[0] for row in own.execute(
            "SELECT run_id FROM w2prov_meta.run_ownership").fetchall()]
        if owners != [run_id]:
            raise base.GuardRefusal(
                "secondary-ownership-clone",
                "cloned ownership record does not match the current run")
        own.execute(
            "UPDATE w2prov_meta.run_ownership "
            "SET suite=%s WHERE run_id=%s",
            ("provision_tac_tool_tests_secondary", run_id))
        own.execute("DELETE FROM w2prov_meta.preexisting")
        with own.cursor() as cur:
            cur.executemany(
                "INSERT INTO w2prov_meta.preexisting (kind, name) VALUES (%s, %s)",
                [("database", name) for name in pre_dbs]
                + [("role", name) for name in pre_roles])
        recorded_dbs = sorted(row[0] for row in own.execute(
            "SELECT name FROM w2prov_meta.preexisting "
            "WHERE kind='database' ORDER BY 1").fetchall())
        recorded_roles = sorted(row[0] for row in own.execute(
            "SELECT name FROM w2prov_meta.preexisting "
            "WHERE kind='role' ORDER BY 1").fetchall())
    if recorded_dbs != sorted(pre_dbs) or recorded_roles != sorted(pre_roles):
        raise base.GuardRefusal(
            "secondary-ownership-record",
            "secondary database ownership snapshot did not read back exactly")
    print(f"[{label}] secondary owned database recorded", flush=True)
    return secondary_db, secondary_dsn


def check_cross_environment_isolation(dev_dsn, test_dsn, label, checks, work):
    """PB-20: separate dev/test DBs, keyrings, and TAC key namespaces."""
    dev_dir = work / "secrets" / "dev"
    test_dir = work / "secrets" / "test"
    dev_dir.mkdir(mode=0o700, parents=True)
    test_dir.mkdir(mode=0o700, parents=True)
    dev_path = dev_dir / "tac-dev.keyring.json"
    test_path = test_dir / "tac-test.keyring.json"
    dev_id = month_key("dev", 701)
    test_id = month_key("test", 701)

    dev_result = run_tool(dev_dsn, "dev", dev_id, dev_path)
    test_result = run_tool(test_dsn, "test", test_id, test_path)
    checks.add(f"{label} PB-20 dev/test provisioning succeeds",
               (0, 0), (dev_result.returncode, test_result.returncode))

    dev_records = json.loads(dev_path.read_text(encoding="utf-8"))
    test_records = json.loads(test_path.read_text(encoding="utf-8"))
    dev_secret = bytearray.fromhex(dev_records[0]["secret"])
    test_secret = bytearray.fromhex(test_records[0]["secret"])
    checks.add(f"{label} PB-20 secret values differ byte-for-byte",
               True, not hmac.compare_digest(bytes(dev_secret), bytes(test_secret)))
    checks.add(f"{label} PB-20 per-environment keyring paths and permissions",
               (True, 0o700, 0o700, 0o600, 0o600),
               (dev_path != test_path and dev_path.parent != test_path.parent,
                dev_dir.stat().st_mode & 0o777,
                test_dir.stat().st_mode & 0o777,
                dev_path.stat().st_mode & 0o777,
                test_path.stat().st_mode & 0o777))

    with psycopg.connect(dev_dsn, autocommit=True) as dev_conn:
        dev_row = dev_conn.execute(
            "SELECT count(*) FROM app.actor_context_keys "
            "WHERE key_id=%s AND enabled AND retired_at IS NULL",
            (dev_id,)).fetchone()[0]
    with psycopg.connect(test_dsn, autocommit=True) as test_conn:
        test_row = test_conn.execute(
            "SELECT count(*) FROM app.actor_context_keys "
            "WHERE key_id=%s AND enabled AND retired_at IS NULL",
            (test_id,)).fetchone()[0]
        foreign_row = test_conn.execute(
            "SELECT count(*) FROM app.actor_context_keys WHERE key_id=%s",
            (dev_id,)).fetchone()[0]
    checks.add(f"{label} PB-20 keys exist only in their own database",
               (1, 1, 0), (dev_row, test_row, foreign_row))

    copied_path = test_dir / "copied-dev.keyring.json"
    copied_path.write_bytes(dev_path.read_bytes())
    os.chmod(copied_path, 0o600)
    copied_validation = run_tool(
        test_dsn, "test", None, copied_path, "--validate")
    checks.add(f"{label} PB-20 copied dev keyring rejected in test environment",
               True, copied_validation.returncode == 1
               and not re.search(r"\b[0-9a-fA-F]{64}\b",
                                 copied_validation.stdout + copied_validation.stderr))

    nonce = secrets.token_hex(16)
    actor = uuid.uuid4()
    tenant = uuid.uuid4()
    until_epoch = int(
        (dt.datetime.now(dt.timezone.utc) + dt.timedelta(seconds=90)).timestamp()
    )
    until = dt.datetime.fromtimestamp(until_epoch, tz=dt.timezone.utc)
    canonical = (
        f"{dev_id}|{nonce}|{until_epoch}|{actor}|{tenant}|-|tenant"
    )
    signature = hmac.new(
        bytes(dev_secret), canonical.encode("utf-8"), hashlib.sha256
    ).hexdigest()
    establish_sqlstate = None
    unexpectedly_established = False
    try:
        with psycopg.connect(test_dsn) as conn:
            conn.execute(
                "INSERT INTO app.users (id, login, pass_hash, pass_salt, status) "
                "VALUES (%s, %s, %s, %s, 'active')",
                (actor, "pb20-" + nonce, "test-hash", "test-salt"))
            conn.execute(
                "INSERT INTO app.tenants (id, slug, name) VALUES (%s, %s, %s)",
                (tenant, "pb20-" + nonce, "PB-20 synthetic tenant"))
            try:
                conn.execute(
                    "SELECT app.fn_actor_establish(%s, %s, %s, %s, %s, %s, %s, %s)",
                    (dev_id, nonce, until, actor, tenant, None, "tenant", signature))
                unexpectedly_established = True
                conn.execute("SELECT app.fn_actor_session_clear()")
            except psycopg.errors.InsufficientPrivilege as exc:
                establish_sqlstate = exc.sqlstate
                conn.rollback()
    finally:
        if unexpectedly_established:
            with psycopg.connect(test_dsn, autocommit=True) as cleanup:
                cleanup.execute("DELETE FROM app.actor_context_nonces WHERE nonce=%s",
                                (nonce,))
                cleanup.execute("DELETE FROM app.users WHERE id=%s", (actor,))
                cleanup.execute("DELETE FROM app.tenants WHERE id=%s", (tenant,))
    checks.add(f"{label} PB-20 dev key rejected by test DB with 42501",
               "42501", establish_sqlstate)
    checks.add(f"{label} PB-20 dev key never established in test DB",
               False, unexpectedly_established)

    copied_path.unlink(missing_ok=True)
    for path in (dev_path, test_path):
        path.unlink(missing_ok=True)
        Path(str(path) + ".tool.lock").unlink(missing_ok=True)
    with psycopg.connect(dev_dsn, autocommit=True) as dev_conn:
        retire_all(dev_conn)
    with psycopg.connect(test_dsn, autocommit=True) as test_conn:
        retire_all(test_conn)
    for buf in (dev_secret, test_secret):
        for index in range(len(buf)):
            buf[index] = 0



class ProcessHygieneAudit:
    """Observe every subprocess launch without retaining argv/env values."""
    TOKEN = re.compile(rb"(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F])")

    def __init__(self):
        self.launches = 0
        self.findings = []

    @contextlib.contextmanager
    def installed(self):
        original = subprocess.Popen
        audit = self

        class AuditedPopen(original):
            def __init__(self, args, *pargs, **kwargs):
                audit.launches += 1
                try:
                    argv = os.fsencode(args if isinstance(args, (str, bytes)) else
                                       "\\0".join(os.fsdecode(x) for x in args))
                except Exception:
                    argv = b"<uninspectable>"
                if audit.TOKEN.search(argv):
                    audit.findings.append("argv")
                child_env = kwargs.get("env")
                env_values = (child_env if child_env is not None else os.environ).values()
                for value in env_values:
                    try:
                        raw = os.fsencode(value)
                    except Exception:
                        continue
                    if audit.TOKEN.search(raw):
                        audit.findings.append("env")
                        break
                super().__init__(args, *pargs, **kwargs)

        with mock.patch.object(subprocess, "Popen", AuditedPopen):
            yield self

    def scan_artifacts(self, roots):
        """Scan run artifacts and __pycache__; pin only parsed keyring secrets."""
        findings = []
        files = []
        for root in roots:
            root = Path(root)
            if not root.exists():
                continue
            candidates = [root] if root.is_file() else root.rglob("*")
            for candidate in candidates:
                if not candidate.is_file():
                    continue
                # PostgreSQL datadirs are database storage, not emitted test
                # artifacts. All run-root control files and logs remain in scope.
                if any(part.startswith("pgdata-") for part in candidate.parts):
                    continue
                files.append(candidate)

        pins = {}
        for candidate in files:
            if candidate.name.endswith(".keyring.json"):
                try:
                    records = json.loads(candidate.read_text(encoding="utf-8"))
                    values = [record["secret"].encode("ascii") for record in records]
                    if not records or any(len(value) != 64 or
                                          not re.fullmatch(rb"[0-9a-f]{64}", value)
                                          for value in values):
                        findings.append("invalid-keyring")
                    else:
                        pins[candidate] = [(value, bytes.fromhex(value.decode("ascii")))
                                           for value in values]
                except Exception:
                    findings.append("unparseable-keyring")

        for candidate in files:
            try:
                raw = candidate.read_bytes()
            except OSError:
                findings.append("unreadable-file")
                continue
            if candidate in pins:
                # The only permitted 64-hex values are the exact secret fields
                # in a structurally parsed keyring at its expected file path.
                try:
                    text = raw.decode("utf-8")
                    parsed = json.loads(text)
                    for hex_value, raw_secret in pins[candidate]:
                        if text.count(hex_value.decode("ascii")) != 1:
                            findings.append("keyring-pin-mismatch")
                            break
                        if raw_secret in raw:
                            findings.append("raw-secret-in-keyring-file")
                        raw = raw.replace(hex_value, b"<PINNED-KEYRING-SECRET>")
                except Exception:
                    findings.append("keyring-pin-mismatch")
            if self.TOKEN.search(raw):
                # Report only the basename and finding class; never include
                # matched bytes, hashes, or file contents in CI output.
                findings.append(f"unaccounted-64hex:{candidate.name}")
            for keyring_path, secret_pairs in pins.items():
                if candidate != keyring_path and any(raw_secret in raw
                                                     for _hex_value, raw_secret in secret_pairs):
                    findings.append(f"raw-secret-outside-keyring:{candidate.name}")
                    break
        return findings


def run_cluster(label, admin_dsn, run_id, expected_root, evidence_dir, checks):
    adm = None
    test_db = None
    secondary_db = None
    try:
        adm, _pg_version, _pre_dbs, _pre_roles, test_db, target_dsn = base.preflight(
            label, admin_dsn, run_id, expected_root)
        runner.run(target_dsn, str(MIGRATIONS))
        secondary_db, secondary_dsn = create_secondary_owned_database(
            label, admin_dsn, run_id, expected_root, adm)
        work = Path(expected_root) / ("w2tool-" + label.lower())
        work.mkdir(mode=0o700)
        process_audit = ProcessHygieneAudit()
        with process_audit.installed():
            check_tool_behaviour(target_dsn, label, checks, work)
            check_cross_environment_isolation(target_dsn, secondary_dsn, label, checks, work)
        filesystem_findings = process_audit.scan_artifacts([
            expected_root, work, evidence_dir, HERE / "__pycache__"
        ])
        checks.add(f"{label} PB-17 subprocess argv/env hygiene",
                   [], sorted(set(process_audit.findings)))
        checks.add(f"{label} PB-17 run-root/work/evidence/__pycache__ HYG scan",
                   [], filesystem_findings)
        checks.add(f"{label} PB-17 subprocess launches audited",
                   True, process_audit.launches > 0)
        pb49_scenarios = []
        for name, passed, _expected, _actual in checks.rows:
            if name.startswith(label + " ") and re.search(r"\bPB-(?:38|39|40|41|42|43|44|45|46|47|48)\b", name):
                scenario = name.split(" ", 1)[1] if " " in name else name
                pb49_scenarios.append({"scenario": scenario, "passed": bool(passed)})
        summary_path = evidence_dir / "pb49-summary.json"
        summary_path.write_text(
            json.dumps({"postgres_label": label, "scenarios": pb49_scenarios},
                       sort_keys=True, separators=(",", ":")) + "\n",
            encoding="utf-8")
        os.chmod(summary_path, 0o600)
        print(f"[{label}] PB-49 summary published to evidence directory", flush=True)
    finally:
        if adm is not None:
            if secondary_db is not None:
                base.teardown_owned(adm, admin_dsn, label, run_id,
                                    expected_root, secondary_db)
            if test_db is not None:
                base.teardown_owned(adm, admin_dsn, label, run_id,
                                    expected_root, test_db)
            adm.close()


def static_selftest():
    """Filesystem and delivery safety checks; no PostgreSQL or real secrets."""
    with tempfile.TemporaryDirectory(prefix="w2tool-selftest-") as raw:
        root = Path(raw)
        os.chmod(root, 0o700)
        keydir = root / "keyring"
        keydir.mkdir(mode=0o700)
        final = keydir / "selftest.json"
        key_id = month_key("test", 1)
        secret = bytearray(bytes([65]) * 32)
        tool.probe_delivery(final)
        marker, had_previous = tool.deliver(final, key_id, secret, 120)
        assert marker and not had_previous
        assert tool.read_keyring(final)[0]["key_id"] == key_id
        assert stat_mode(final) == 0o600
        previous = final.read_bytes()

        # Recovery restores a valid hardlink backup over a corrupt final.
        backup = Path(str(final) + ".tool.bak")
        backup.write_bytes(previous)
        os.chmod(backup, 0o600)
        final.write_text("corrupt", encoding="utf-8")
        assert tool.recover_delivery(final) == "restored-backup"
        assert final.read_bytes() == previous and not backup.exists()

        # Recovery removes a redundant backup when final is already valid.
        backup.write_bytes(previous)
        os.chmod(backup, 0o600)
        assert tool.recover_delivery(final) == "removed-stale-backup"
        assert not backup.exists()

        # Post-publication verification failure restores the previous bytes.
        newer = bytearray(bytes([66]) * 32)
        original = tool.read_keyring
        seen = {"count": 0}
        def injected(candidate):
            seen["count"] += 1
            if seen["count"] == 3:
                raise ValueError("injected post-check failure")
            return original(candidate)
        try:
            with mock.patch.object(tool, "read_keyring", side_effect=injected):
                try:
                    tool.deliver(final, month_key("test", 2), newer, 120)
                except tool.ToolError:
                    pass
                else:
                    raise AssertionError("injected post-check failure was not raised")
            assert final.read_bytes() == previous
            assert not backup.exists()
        finally:
            for buf in (secret, newer):
                for i in range(len(buf)):
                    buf[i] = 0

        assert not list(keydir.glob("*.tmp"))
        assert not list(keydir.glob("*.tool.bak"))
        lock_fd = tool.acquire_delivery_lock(final)
        tool.fcntl.flock(lock_fd, tool.fcntl.LOCK_UN)
        os.close(lock_fd)
    print("W-2.1.1b static selftest: PASS (probe, 0600, recovery, restore, lock, cleanup)", flush=True)


def stat_mode(path):
    return path.stat().st_mode & 0o777


def main(argv=None):
    ap = argparse.ArgumentParser(allow_abbrev=False)
    ap.add_argument("--pg16-dsn")
    ap.add_argument("--pg17-dsn")
    ap.add_argument("--run-id")
    ap.add_argument("--expected-data-root")
    ap.add_argument("--evidence-dir", required=False)
    ap.add_argument("--required", default="16,17")
    ap.add_argument("--selftest-guard", action="store_true")
    args = ap.parse_args(argv)
    if args.selftest_guard:
        static_selftest()
        return 0
    if not args.run_id or not args.expected_data_root:
        print("FAIL: run-id and expected-data-root are required", file=sys.stderr)
        return 2
    if not os.path.isabs(args.expected_data_root):
        print("FAIL: expected-data-root must be absolute", file=sys.stderr)
        return 2
    evidence_dir = Path(args.evidence_dir).resolve() if args.evidence_dir else Path(args.expected_data_root).resolve()
    evidence_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    checks = Checks()
    required = {v.strip() for v in args.required.split(",") if v.strip()}
    provided = {"16": args.pg16_dsn, "17": args.pg17_dsn}
    for ver in ("16", "17"):
        dsn = provided[ver]
        if ver not in required:
            continue
        if not dsn:
            print(f"UNAVAILABLE PG{ver}: required cluster DSN missing", file=sys.stderr)
            return 1
        try:
            run_cluster("PG" + ver, dsn, args.run_id,
                        args.expected_data_root, evidence_dir, checks)
        except Exception as exc:
            print(f"FAIL PG{ver}: {type(exc).__name__}: {exc}", file=sys.stderr)
            return 1
    print(f"W-2.1.1b provisioning tool suite: {checks.passed} PASS / {checks.failed} FAIL",
          flush=True)
    if checks.failed:
        return 1
    print("ALL W-2.1.1b PROVISIONING TOOL TESTS PASSED", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
