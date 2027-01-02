#!/usr/bin/env python3
"""Fail-closed, separately journaled extension runner for the TC outbox worker.

This runner is intentionally independent of infra/txcore/migrate.py. It never
adds OX migrations to the immutable W-1 TC-0101..TC-0108 registry.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import re
import sys
import time
from pathlib import Path

import psycopg

HERE = Path(__file__).resolve().parent
MIGRATIONS = HERE / "migrations"
BASELINE_DIR = HERE.parent.parent / "migrations"
LOCK_KEY = 730517342022
LOCK_ATTEMPTS = 12
LOCK_SLEEP = 1.0
NON_TRANSACTIONAL = re.compile(
    r"\b(?:CREATE\s+(?:UNIQUE\s+)?INDEX\s+CONCURRENTLY|"
    r"DROP\s+INDEX\s+CONCURRENTLY|ALTER\s+SYSTEM|"
    r"CREATE\s+DATABASE|DROP\s+DATABASE|VACUUM|CLUSTER)\b",
    re.IGNORECASE,
)


class ExtensionError(RuntimeError):
    pass


def load_registry():
    items = []
    for path in sorted(MIGRATIONS.glob("OX-*.sql")):
        match = re.fullmatch(r"(OX-(\d{4}))-(.+)\.sql", path.name)
        if not match:
            raise ExtensionError(f"unrecognized extension migration filename: {path.name}")
        raw = path.read_bytes()
        sql = raw.decode("utf-8")
        if NON_TRANSACTIONAL.search(sql):
            raise ExtensionError(f"{match.group(1)} contains a non-transactional statement")
        items.append({
            "id": match.group(1),
            "name": match.group(3),
            "path": path,
            "sql": sql,
            "checksum": hashlib.sha256(raw).hexdigest(),
        })
    ids = [item["id"] for item in items]
    expected = [f"OX-{number:04d}" for number in range(1, len(ids) + 1)]
    if not ids or ids != expected:
        raise ExtensionError(f"extension migration sequence must be contiguous from OX-0001; found {ids}")
    return items


def verify_tc_baseline(conn):
    files = sorted(BASELINE_DIR.glob("TC-*.sql"))
    ids = [path.name[:7] for path in files]
    expected_ids = [f"TC-{number:04d}" for number in range(101, 109)]
    if ids != expected_ids:
        raise ExtensionError(f"TC source baseline must be exactly {expected_ids}; found {ids}")
    rows = conn.execute(
        "SELECT id, name, checksum FROM migration.schema_migrations ORDER BY applied_at, id"
    ).fetchall()
    if [row[0] for row in rows] != expected_ids:
        raise ExtensionError("database must have the complete TC-0101..TC-0108 migration journal")
    by_id = {row[0]: (row[1], row[2]) for row in rows}
    for path in files:
        migration_id = path.name[:7]
        expected_name = path.name[8:-4]
        expected_checksum = hashlib.sha256(path.read_bytes()).hexdigest()
        if by_id.get(migration_id) != (expected_name, expected_checksum):
            raise ExtensionError(f"TC baseline name/checksum mismatch: {path.name}")
    required = conn.execute("""
      SELECT
        to_regclass('app.transactional_outbox') IS NOT NULL,
        to_regclass('app.actor_sessions') IS NOT NULL,
        to_regclass('app.users') IS NOT NULL,
        to_regclass('app.tenants') IS NOT NULL,
        to_regclass('app.tenant_control') IS NOT NULL,
        to_regclass('app.tenant_memberships') IS NOT NULL,
        to_regclass('app.workspace_memberships') IS NOT NULL,
        to_regclass('app.audit_events') IS NOT NULL,
        to_regprocedure('app.fn_actor_establish(text,text,timestamptz,uuid,uuid,uuid,text,text)') IS NOT NULL,
        EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aiws_app'),
        EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aiws_rls_helper'),
        EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aiws_migrator'),
        (SELECT count(*) = 14 FROM pg_roles WHERE rolname = ANY(ARRAY[
          'aiws_migrator','aiws_app','aiws_readonly','aiws_operator','aiws_rls_helper','aiws_grant_admin',
          'app_login','op_login','op2_login','op3_login','ro_login','bi_login','ga_login','ga2_login'
        ]))
    """).fetchone()
    if not all(required):
        raise ExtensionError("TC schema/security prerequisites are incomplete")


def bootstrap_journal(conn):
    with conn.transaction():
        conn.execute("CREATE SCHEMA IF NOT EXISTS txcore_extension AUTHORIZATION aiws_migrator")
        conn.execute("ALTER SCHEMA txcore_extension OWNER TO aiws_migrator")
        conn.execute("""
          CREATE TABLE IF NOT EXISTS txcore_extension.schema_migrations (
            id text PRIMARY KEY CHECK (id ~ '^OX-[0-9]{4}$'),
            name text NOT NULL,
            checksum char(64) NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
            applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
            applied_by text NOT NULL,
            duration_ms bigint NOT NULL CHECK (duration_ms >= 0)
          )
        """)
        conn.execute("ALTER TABLE txcore_extension.schema_migrations OWNER TO aiws_migrator")
        conn.execute("REVOKE ALL ON SCHEMA txcore_extension FROM PUBLIC, aiws_app, aiws_operator, aiws_readonly, aiws_grant_admin, aiws_rls_helper, app_login, op_login, op2_login, op3_login, ro_login, bi_login, ga_login, ga2_login")
        # OX-0003 readiness is SECURITY DEFINER-owned by aiws_rls_helper. Reapply
        # its narrow journal access on every bootstrap: the runner is re-entrant,
        # and a later --list/recheck must not silently revoke the function's grants.
        conn.execute("GRANT USAGE ON SCHEMA txcore_extension TO aiws_migrator, aiws_rls_helper")
        conn.execute("REVOKE ALL ON txcore_extension.schema_migrations FROM PUBLIC, aiws_app, aiws_operator, aiws_readonly, aiws_grant_admin, aiws_rls_helper, app_login, op_login, op2_login, op3_login, ro_login, bi_login, ga_login, ga2_login")
        conn.execute("GRANT SELECT ON txcore_extension.schema_migrations TO aiws_rls_helper")


def check_journal(conn, registry):
    rows = conn.execute(
        "SELECT id, name, checksum FROM txcore_extension.schema_migrations ORDER BY applied_at, id"
    ).fetchall()
    by_id = {item["id"]: item for item in registry}
    seen = []
    for migration_id, name, checksum in rows:
        item = by_id.get(migration_id)
        if item is None:
            raise ExtensionError(f"extension journal contains unknown migration {migration_id}")
        if name != item["name"] or checksum.strip() != item["checksum"]:
            raise ExtensionError(f"extension journal checksum/name mismatch for {migration_id}")
        seen.append(migration_id)
    expected_prefix = [item["id"] for item in registry[:len(seen)]]
    if seen != expected_prefix:
        raise ExtensionError(f"extension journal is not an exact ordered prefix: {seen}")
    return {row[0] for row in rows}


def run(dsn: str, list_only: bool = False) -> int:
    registry = load_registry()
    conn = psycopg.connect(dsn, autocommit=True)
    locked = False
    try:
        is_superuser = conn.execute(
            "SELECT rolsuper FROM pg_roles WHERE rolname = session_user"
        ).fetchone()
        if not is_superuser or is_superuser[0] is not True:
            raise ExtensionError("extension migration runner requires the isolated cluster administrator")
        verify_tc_baseline(conn)
        # Lock BEFORE journal bootstrap: concurrent first-run processes must
        # not race CREATE SCHEMA/TABLE IF NOT EXISTS catalog operations.
        for attempt in range(1, LOCK_ATTEMPTS + 1):
            if conn.execute("SELECT pg_try_advisory_lock(%s)", (LOCK_KEY,)).fetchone()[0]:
                locked = True
                break
            print(f"waiting for outbox extension lock ({attempt}/{LOCK_ATTEMPTS})", flush=True)
            time.sleep(LOCK_SLEEP)
        if not locked:
            raise ExtensionError("another outbox extension migration runner holds the advisory lock")

        verify_tc_baseline(conn)
        bootstrap_journal(conn)
        applied = check_journal(conn, registry)
        pending = [item for item in registry if item["id"] not in applied]
        print(f"outbox extension journal: {len(applied)} applied, {len(pending)} pending")
        if list_only:
            for item in pending:
                print(f"  pending {item['id']} {item['name']} sha256={item['checksum']}")
            return 0

        for item in registry:
            if item["id"] in applied:
                continue
            started = time.monotonic()
            with conn.transaction():
                conn.execute("SET LOCAL lock_timeout = '5s'")
                conn.execute(item["sql"])
                duration = int((time.monotonic() - started) * 1000)
                conn.execute(
                    """INSERT INTO txcore_extension.schema_migrations
                       (id,name,checksum,applied_by,duration_ms)
                       VALUES (%s,%s,%s,session_user,%s)""",
                    (item["id"], item["name"], item["checksum"], duration),
                )
            print(f"applied {item['id']} in {duration} ms", flush=True)
        check_journal(conn, registry)
        print(f"outbox extension ready: {len(registry)}/{len(registry)} migrations journal-verified")
        return 0
    finally:
        if locked:
            conn.execute("SELECT pg_advisory_unlock(%s)", (LOCK_KEY,))
        conn.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dsn", default=os.environ.get("TXCORE_TEST_ADMIN_URL") or os.environ.get("TX_MIGRATE_DSN"))
    parser.add_argument("--list", action="store_true")
    args = parser.parse_args()
    if not args.dsn:
        print("TXCORE_TEST_ADMIN_URL or --dsn is required", file=sys.stderr)
        return 2
    try:
        return run(args.dsn, args.list)
    except (ExtensionError, psycopg.Error) as exc:
        # Never echo database diagnostics: they may contain connection/query details.
        code = getattr(exc, "sqlstate", None) or "extension_or_database_error"
        print(f"OUTBOX EXTENSION ABORTED: {type(exc).__name__}: {code}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
