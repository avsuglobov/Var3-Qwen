#!/usr/bin/env python3
"""Var3-Qwen Transactional Core — W-1 migration runner.

Applies the versioned phase-01 migrations TC-0101…TC-0108 (strict order)
through an administrative deploy principal (superuser `postgres`, the
documented exception of the v1.5.1 LOGIN contract; POSTGRES_MIGRATION_PLAN §2).

W-1 contract of the runner (all fail-closed):
  * strict sequence          — TC-0101…TC-0108 only; out-of-order or unknown
                                journal state aborts BEFORE applying anything;
  * journal                  — migration.schema_migrations (id, name, sha256
                                checksum, applied_at, applied_by, duration_ms);
                                the row is INSERTed inside the SAME transaction
                                as the migration DDL (atomic apply+record);
  * checksum integrity       — sha256 of every file is verified against the
                                journal; a changed checksum of an applied
                                migration is an immediate STOP;
  * skip applied             — already applied migrations with a matching
                                checksum are skipped (idempotent re-run);
  * atomic apply             — each migration runs in ONE transaction
                                (single protocol batch, like the v1.5.1
                                harness applies its reference files);
  * non-transactional guard  — statements that PostgreSQL cannot run inside a
                                transaction (CREATE INDEX CONCURRENTLY, ALTER
                                SYSTEM, CREATE/DROP DATABASE, VACUUM, REINDEX
                                CONCURRENTLY, CLUSTER, REFRESH MATERIALIZED
                                VIEW CONCURRENTLY) are refused; the W-1 files
                                contain none (verified on every run);
  * lock discipline          — lock_timeout = 5s inside every migration
                                transaction + a session advisory lock serializes
                                concurrent runners (try-lock with bounded
                                retries, correct release in finally);
  * fail-closed journal      — journal rows must form an exact prefix of the
                                known sequence; unknown ids / gaps / checksum
                                mismatch = abort;
  * SPEC §3.3 role timeouts  — TC-0101 defers the aiws_app timeout application
                                to TC-0108 when the role does not exist yet;
                                the deferral is recorded in the runner output
                                and the timeouts are applied at TC-0108.

Exit codes: 0 = success (all applied or everything already up to date),
1 = failure (nothing partially applied without a journal row), 2 = usage.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import re
import sys
import time

import psycopg

MIGRATIONS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "migrations")

# Session advisory lock serializing migration runners on one database.
# Fixed literal (version-stable, unlike hashtext): documented contract key.
ADVISORY_LOCK_KEY = 730517342021
LOCK_TIMEOUT = "5s"            # per-migration transaction lock_timeout
# bounded retries for the advisory lock; overridable ONLY for tests via env
ADVISORY_ATTEMPTS = int(os.environ.get("TX_MIGRATE_LOCK_ATTEMPTS", "12"))
ADVISORY_SLEEP = float(os.environ.get("TX_MIGRATE_LOCK_SLEEP", "5.0"))
APPLY_RETRIES = 3              # bounded retries for lock_timeout/deadlock

# SPEC §3.3 — per-role timeouts for aiws_app (applied at TC-0101 when the role
# exists, otherwise DEFERRED and applied at TC-0108; idempotent either way).
SPEC_33_AIWS_APP = (
    "ALTER ROLE aiws_app SET statement_timeout = '5s'",
    "ALTER ROLE aiws_app SET lock_timeout = '2s'",
    "ALTER ROLE aiws_app SET idle_in_transaction_session_timeout = '30s'",
)

# Operations PostgreSQL cannot execute inside a transaction block. The W-1
# migration set contains NONE of them; the scan below fails closed if a future
# file tries to sneak one in (such a file needs an explicit design change).
# Distinctive keywords are matched anywhere; VACUUM/CLUSTER are also plain
# English words, so those two are only matched at a statement start
# (beginning of a statement, after ';' or a newline).
NON_TRANSACTIONAL = [
    re.compile(p, re.IGNORECASE)
    for p in (
        r"\bCREATE\s+(?:UNIQUE\s+)?INDEX\s+CONCURRENTLY\b",
        r"\bDROP\s+INDEX\s+CONCURRENTLY\b",
        r"\bREINDEX\s+(?:\S+\s+)*CONCURRENTLY\b",
        r"\bALTER\s+SYSTEM\b",
        r"\bCREATE\s+DATABASE\b",
        r"\bDROP\s+DATABASE\b",
        r"\bREFRESH\s+MATERIALIZED\s+VIEW\s+CONCURRENTLY\b",
        r"(?:^|;)[ \t]*(?:VACUUM|CLUSTER)\b",
    )
]


class RunnerError(Exception):
    pass


def strip_comments(sql: str) -> str:
    """Remove -- comments and $$-quoted bodies are kept (function DDL needs
    full text; a comment-stripped scan is enough to REJECT files: it can only
    under-report, so a false positive is impossible, a miss is conservative)."""
    out = []
    for line in sql.splitlines():
        # naive: dollar-quoted bodies with '--' inside stay in their line; the
        # patterns we scan for cannot appear in v1.5.1 function bodies, and the
        # scan is a conservative guard, not a parser.
        out.append(line.split("--", 1)[0] if "--" in line else line)
    return "\n".join(out)


def scan_transactional(sql_text: str, name: str) -> None:
    stripped = strip_comments(sql_text)
    for rx in NON_TRANSACTIONAL:
        m = rx.search(stripped)
        if m:
            raise RunnerError(
                f"{name}: contains a non-transactional statement "
                f"({m.group(0)!r}); the W-1 runner applies migrations in a "
                "single transaction and refuses such statements. Phase-01 "
                "migrations must not need them (verified: TC-0101…TC-0108 "
                "contain none).")


def load_registry(migrations_dir: str):
    """Ordered registry [(id, path, name, checksum, bytes)] from TC-*.sql."""
    items = []
    for fname in sorted(os.listdir(migrations_dir)):
        m = re.fullmatch(r"(TC-\d{4})-(.+)\.sql", fname)
        if not m:
            continue
        path = os.path.join(migrations_dir, fname)
        data = open(path, "rb").read()
        items.append({
            "id": m.group(1),
            "name": m.group(2),
            "path": path,
            "sql": data.decode(),
            "checksum": hashlib.sha256(data).hexdigest(),
        })
    ids = [it["id"] for it in items]
    if ids != sorted(ids) or len(set(ids)) != len(ids):
        raise RunnerError(f"migration ids are not strictly ordered/unique: {ids}")
    if ids != [f"TC-01{i:02d}" for i in range(1, 9)]:
        raise RunnerError(
            "the W-1 migration set must be exactly TC-0101…TC-0108 "
            f"(found: {ids}); changing the phase composition requires a new "
            "wave application, not an ad-hoc file")
    for it in items:
        scan_transactional(it["sql"], it["id"])
    return items


def journal_rows(conn):
    """Read the journal; missing table => empty journal (nothing applied yet)."""
    exists = conn.execute(
        "SELECT EXISTS (SELECT 1 FROM information_schema.tables "
        "WHERE table_schema='migration' AND table_name='schema_migrations')"
    ).fetchone()[0]
    if not exists:
        return []
    return conn.execute(
        "SELECT id, name, checksum FROM migration.schema_migrations "
        "ORDER BY applied_at, id").fetchall()


def check_journal(registry, rows):
    """Fail-closed validation: journal must be an exact prefix of the sequence."""
    known = [it["id"] for it in registry]
    by_id = {it["id"]: it for it in registry}
    seen = []
    for row_id, row_name, row_checksum in rows:
        if row_id not in by_id:
            raise RunnerError(
                f"journal contains unknown migration {row_id!r} — the journal "
                "state is unrecognized; refusing to continue (fail-closed)")
        seen.append(row_id)
        exp = by_id[row_id]
        if row_checksum != exp["checksum"]:
            raise RunnerError(
                f"checksum mismatch for applied migration {row_id}: journal "
                f"{row_checksum} != file {exp['checksum']} — the migration "
                "file was changed after being applied; refusing to continue "
                "(fail-closed)")
    # the applied set must be an exact prefix in order (no gaps, no reordering)
    if seen != known[:len(seen)]:
        raise RunnerError(
            f"journal is not an ordered prefix of TC-0101…TC-0108 "
            f"(applied: {seen}) — refusing to continue (fail-closed)")


def acquire_advisory(conn) -> bool:
    """Bounded try-lock; each attempt is cheap, total wait ~60s max."""
    for attempt in range(1, ADVISORY_ATTEMPTS + 1):
        got = conn.execute(
            "SELECT pg_try_advisory_lock(%s)", (ADVISORY_LOCK_KEY,)
        ).fetchone()[0]
        if got:
            return True
        print(f"  waiting for the migration advisory lock "
              f"(attempt {attempt}/{ADVISORY_ATTEMPTS})", flush=True)
        time.sleep(ADVISORY_SLEEP)
    return False


def post_apply_hooks(cur, migration_id: str):
    """Runner-side post-migration steps executed INSIDE the migration
    transaction (they are deployment config, not contract SQL):

    TC-0108 — SPEC §3.3 timeouts for aiws_app, deferred from TC-0101 when the
    role did not exist at TC-0101 time. txcore_security.sql creates the role,
    so by the end of TC-0108 it must exist (fail otherwise).
    """
    if migration_id == "TC-0108":
        exists = cur.execute(
            "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aiws_app')"
        ).fetchone()[0]
        if not exists:
            raise RunnerError(
                "TC-0108: role aiws_app does not exist after the security "
                "contract — SPEC §3.3 timeouts cannot be applied")
        for stmt in SPEC_33_AIWS_APP:
            cur.execute(stmt)
        print("  SPEC §3.3: aiws_app timeouts applied at TC-0108 "
              "(deferred from TC-0101 — role did not exist at TC-0101)",
              flush=True)


def apply_one(conn, it):
    """Apply one migration atomically: DDL + journal row in one transaction."""
    started = time.monotonic()
    last_err = None
    for attempt in range(1, APPLY_RETRIES + 1):
        try:
            with conn.transaction():
                with conn.cursor() as cur:
                    cur.execute(f"SET LOCAL lock_timeout = '{LOCK_TIMEOUT}'")
                    # defensive in-transaction re-check (a crashed runner can
                    # never leave a partial state, but never trust that)
                    already = cur.execute(
                        "SELECT EXISTS (SELECT 1 FROM information_schema.tables "
                        "WHERE table_schema='migration' "
                        "AND table_name='schema_migrations')"
                    ).fetchone()[0]
                    if already:
                        row = cur.execute(
                            "SELECT checksum FROM migration.schema_migrations "
                            "WHERE id = %s", (it["id"],)).fetchone()
                        if row is not None:
                            raise RunnerError(
                                f"{it['id']}: journal row appeared concurrently "
                                f"(checksum {row[0]}) — another runner applied it; "
                                "skipping (advisory lock should have prevented this)")
                    cur.execute(it["sql"])          # single atomic batch
                    post_apply_hooks(cur, it["id"])
                    duration_ms = int((time.monotonic() - started) * 1000)
                    cur.execute(
                        "INSERT INTO migration.schema_migrations "
                        "(id, name, checksum, applied_at, applied_by, duration_ms) "
                        "VALUES (%s, %s, %s, now(), session_user, %s)",
                        (it["id"], it["name"], it["checksum"], duration_ms))
            return duration_ms
        except psycopg.errors.DeadlockDetected as e:            # 40P01
            last_err = e
            print(f"  {it['id']}: deadlock detected "
                  f"(attempt {attempt}/{APPLY_RETRIES})", flush=True)
        except psycopg.errors.LockNotAvailable as e:            # 55P03
            last_err = e
            print(f"  {it['id']}: lock_timeout {LOCK_TIMEOUT} exceeded "
                  f"(attempt {attempt}/{APPLY_RETRIES})", flush=True)
    raise RunnerError(f"{it['id']}: migration failed after {APPLY_RETRIES} "
                      f"attempts: {last_err}")


def run(dsn: str, migrations_dir: str, list_only: bool = False) -> int:
    registry = load_registry(migrations_dir)
    conn = psycopg.connect(dsn, autocommit=True)
    locked = False
    try:
        rows = journal_rows(conn)                     # pre-check (informational)
        check_journal(registry, rows)                 # fail-closed validation
        pending = [it for it in registry
                   if it["id"] not in {r[0] for r in rows}]
        print(f"journal: {len(rows)} applied, {len(pending)} pending "
              f"(of {len(registry)})", flush=True)
        if list_only:
            for it in pending:
                print(f"  pending: {it['id']} {it['name']} "
                      f"(sha256 {it['checksum'][:16]}…)")
            return 0
        if not pending:
            print("nothing to apply — database is up to date", flush=True)
            return 0
        if not acquire_advisory(conn):
            raise RunnerError(
                "another migration runner holds the advisory lock "
                f"(waited {ADVISORY_ATTEMPTS * ADVISORY_SLEEP:.0f}s) — aborting")
        locked = True
        # re-read and re-validate the journal under the lock
        rows = journal_rows(conn)
        check_journal(registry, rows)
        pending = [it for it in registry
                   if it["id"] not in {r[0] for r in rows}]
        if not pending:
            print("nothing to apply — database is up to date (under lock)",
                  flush=True)
            return 0
        for it in pending:
            print(f"applying {it['id']} «{it['name']}» "
                  f"(sha256 {it['checksum'][:16]}…)", flush=True)
            dur = apply_one(conn, it)
            print(f"applied  {it['id']} in {dur} ms", flush=True)
        final = journal_rows(conn)
        check_journal(registry, final)
        print(f"done: {len(final)}/{len(registry)} migrations applied "
              "and journal-verified", flush=True)
        return 0
    finally:
        if locked:
            try:
                conn.execute("SELECT pg_advisory_unlock(%s)",
                             (ADVISORY_LOCK_KEY,))
                print("advisory lock released", flush=True)
            except Exception:
                pass  # connection close releases session locks anyway
        conn.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dsn", default=os.environ.get("TX_MIGRATE_DSN"),
                    help="target database DSN (default: TX_MIGRATE_DSN)")
    ap.add_argument("--migrations", default=MIGRATIONS_DIR,
                    help="migrations directory (default: alongside the runner)")
    ap.add_argument("--list", action="store_true",
                    help="only list pending migrations")
    args = ap.parse_args()
    if not args.dsn:
        print("usage: migrate.py --dsn postgresql://user@host:port/db "
              "(or set TX_MIGRATE_DSN)", file=sys.stderr)
        return 2
    try:
        return run(args.dsn, args.migrations, list_only=args.list)
    except RunnerError as e:
        print(f"MIGRATION ABORTED: {e}", file=sys.stderr)
        return 1
    except psycopg.Error as e:
        # Database exceptions can include connection/query details; never echo them.
        code = getattr(e, "sqlstate", None) or "database_error"
        print(f"MIGRATION ABORTED (database error): {type(e).__name__}: {code}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
