#!/usr/bin/env python3
"""Disposable PostgreSQL integration tests for W-2.1.1d rotation/revoke.

The suite accepts only the socket-only cluster created by run-provision-matrix.sh.
It creates one uniquely named database and drops it only after verifying a
run-token ownership row created by this invocation.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
from pathlib import Path
import secrets
import shutil
import stat
import subprocess
import sys
import tempfile
import threading
import uuid

import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import tac_rotation as rotation
import ofq1_corrective_wave as ofq1
from provision_tac_key import provision


class Checks:
    def __init__(self):
        self.passed = 0
        self.failed = 0

    def check(self, name, condition):
        if condition:
            self.passed += 1
            print(f"[PASS] {name}", flush=True)
        else:
            self.failed += 1
            print(f"[FAIL] {name}", flush=True)


def validate_owned_cluster(dsn: str, run_id: str, root: Path) -> tuple[str, str]:
    manifest = root / "w2prov-run.json"
    data = json.loads(manifest.read_text(encoding="utf-8"))
    if data.get("kind") != "w2prov-test-run" or data.get("run_id") != run_id or Path(data.get("run_root", "")).resolve() != root.resolve():
        raise RuntimeError("run-root ownership manifest mismatch")
    with psycopg.connect(dsn, autocommit=True) as conn:
        db, session_user, current_user, version, data_dir, addr = conn.execute(
            "SELECT current_database(), session_user, current_user, "
            "current_setting('server_version_num')::int, "
            "current_setting('data_directory'), inet_server_addr()"
        ).fetchone()
        host = conn.info.host or ""
        if db != "postgres" or session_user != "postgres" or current_user != "postgres" or addr is not None:
            raise RuntimeError("test target is not the expected local socket-only postgres cluster")
        if not host or not Path(host).resolve().is_relative_to((root / "sock").resolve()):
            raise RuntimeError("PostgreSQL socket is outside this run root")
        if not Path(data_dir).resolve().is_relative_to(root.resolve()):
            raise RuntimeError("PostgreSQL data directory is outside this run root")
        major = int(version) // 10000
        if major not in (16, 17):
            raise RuntimeError("unsupported PostgreSQL major version")
    return f"ofq1w2_{run_id.replace('-', '')[:16]}", f"PG{major}"


def create_fixture(dsn: str, dbname: str, run_id: str):
    with psycopg.connect(dsn, autocommit=True) as admin:
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(dbname)))
    test_dsn = make_conninfo(dsn, dbname=dbname)
    with psycopg.connect(test_dsn, autocommit=True) as conn:
        conn.execute("CREATE SCHEMA app")
        conn.execute("CREATE SCHEMA ops")
        conn.execute("""
            CREATE TABLE app.actor_context_keys (
                key_id text PRIMARY KEY,
                secret bytea NOT NULL CHECK (octet_length(secret) >= 32),
                max_ttl_seconds integer NOT NULL CHECK (max_ttl_seconds BETWEEN 5 AND 3600),
                enabled boolean NOT NULL DEFAULT true,
                created_at timestamptz NOT NULL DEFAULT now(),
                retired_at timestamptz
            )
        """)
        conn.execute("""
            CREATE TABLE ops.corrective_wave_journal (
                target_identity text NOT NULL,
                operation_id text NOT NULL,
                operation_version text NOT NULL,
                checksum_algorithm text NOT NULL,
                checksum text NOT NULL,
                outcome text NOT NULL,
                started_at timestamptz NOT NULL,
                completed_at timestamptz NOT NULL,
                session_user_name text NOT NULL,
                current_user_name text NOT NULL,
                runner_version text NOT NULL,
                evidence_ref text,
                correlation_id text NOT NULL,
                CONSTRAINT corrective_wave_journal_pk PRIMARY KEY
                    (target_identity, operation_id, operation_version),
                CONSTRAINT corrective_wave_journal_outcome_ck
                    CHECK (outcome = 'SUCCEEDED')
            )
        """)
        conn.execute("REVOKE ALL ON TABLE ops.corrective_wave_journal FROM PUBLIC")
        conn.execute("REVOKE CREATE ON SCHEMA ops FROM PUBLIC")
        conn.execute("""
            CREATE TABLE ops.ofq1_test_ownership (
                run_id text PRIMARY KEY,
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        conn.execute("INSERT INTO ops.ofq1_test_ownership(run_id) VALUES (%s)", (run_id,))
    return test_dsn


def seed_key(dsn: str, key_id: str, secret: bytes, ttl: int = 120):
    with psycopg.connect(dsn, autocommit=True) as conn:
        conn.execute(
            "INSERT INTO app.actor_context_keys(key_id, secret, max_ttl_seconds, enabled) "
            "VALUES (%s, %s, %s, true)", (key_id, secret, ttl)
        )


def write_keyring(path: Path, key_id: str, secret: bytes, ttl: int = 120):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(path.parent, 0o700)
    path.write_text(json.dumps([{
        "key_id": key_id, "secret": secret.hex(), "max_ttl_seconds": ttl
    }], separators=(",", ":")) + "\n", encoding="utf-8")
    os.chmod(path, 0o600)


def run_suite(dsn: str, label: str, run_id: str, root: Path, evidence: Path) -> int:
    checks = Checks()
    dbname, detected_label = validate_owned_cluster(dsn, run_id, root)
    if label != detected_label:
        raise RuntimeError("caller PostgreSQL label does not match server version")
    test_dsn = create_fixture(dsn, dbname, run_id)
    work = Path(tempfile.mkdtemp(prefix="w2rotation-", dir=evidence))
    os.chmod(work, 0o700)
    marker = work / ".w2rotation-owned"
    marker.write_text(run_id, encoding="ascii")
    os.chmod(marker, 0o600)
    path = work / "tac-test.keyring.json"
    old_id = "tac-202612-test-1"
    new_id = "tac-202612-test-2"
    old_secret = secrets.token_bytes(32)
    new_secret = None
    try:
        seed_key(test_dsn, old_id, old_secret)
        seed_key(test_dsn, "tac-202612-test-20", secrets.token_bytes(32))
        write_keyring(path, old_id, old_secret)
        os.environ["OFQ1_TEST_ALLOW_RESET"] = "1"
        os.environ["OFQ1_TEST_RUN_ROOT"] = str(root)
        os.environ["OFQ1_TEST_RUN_ID"] = run_id
        with psycopg.connect(test_dsn, autocommit=True) as conn:
            proof = ofq1._test_only_issue_proof(conn, "DISPOSABLE-" + label)
            duplicate_rejected = False
            try:
                ofq1.apply_wave(conn, proof)
            except ofq1.WaveError:
                duplicate_rejected = True
            no_partial = conn.execute(
                "SELECT to_regclass('app.uq_actor_context_keys_single_active') IS NULL"
            ).fetchone()[0] and conn.execute(
                "SELECT count(*) FROM ops.corrective_wave_journal"
            ).fetchone()[0] == 0
        checks.check("OFQ-1 precheck refuses duplicate active keys without partial DDL/journal",
                     duplicate_rejected and no_partial)
        with psycopg.connect(test_dsn, autocommit=True) as conn:
            conn.execute(
                "UPDATE app.actor_context_keys SET enabled=false, retired_at=now() WHERE key_id=%s",
                ("tac-202612-test-20",))
            proof = ofq1._test_only_issue_proof(conn, "DISPOSABLE-" + label)
            applied = ofq1.apply_wave(conn, proof)
            repeated = ofq1.apply_wave(conn, proof)
        with psycopg.connect(test_dsn) as conn:
            index_state = ofq1._index_state(conn)
            rotation._verify_index(conn)
            journal_count = conn.execute("SELECT count(*) FROM ops.corrective_wave_journal").fetchone()[0]
        checks.check("OFQ-1 Variant A commits valid partial unique index and atomic journal row",
                     applied["status"] == "APPLIED" and index_state is not None and journal_count == 1)
        checks.check("OFQ-1 repeat is idempotent only with matching index and journal",
                     repeated["status"] == "ALREADY_APPLIED")
        result = subprocess.run(
            [sys.executable, str(HERE / "provision_tac_tool.py"),
             "--env", "test", "--dsn", test_dsn, "--keyring-path", str(path),
             "--rotate", "--key-id", new_id, "--max-ttl", "120",
             "--lock-timeout", "5", "--issuance-quiesced",
             "--drain-complete", "--drain-seconds", "150"],
            capture_output=True, text=True, timeout=60, cwd=str(HERE),
        )
        records = rotation._read_records(path, "test")
        with psycopg.connect(test_dsn) as conn:
            rows = conn.execute(
                "SELECT key_id, enabled, retired_at, secret FROM app.actor_context_keys ORDER BY key_id"
            ).fetchall()
            active = conn.execute(
                "SELECT key_id FROM app.actor_context_keys WHERE enabled AND retired_at IS NULL"
            ).fetchall()
        rows_by_id = {row[0]: row for row in rows}
        old_row = rows_by_id.get(old_id)
        new_row = rows_by_id.get(new_id)
        checks.check("rotation CLI commits retire-first switch with exactly one active key",
                     result.returncode == 0 and len(active) == 1 and active[0][0] == new_id
                     and old_row is not None and old_row[1] is False and old_row[2] is not None
                     and new_row is not None and new_row[1] is True and new_row[2] is None)
        checks.check("published keyring contains only the new key and matches DB secret",
                     len(records) == 1 and records[0]["key_id"] == new_id
                     and new_row is not None
                     and bytes.fromhex(records[0]["secret"]) == bytes(new_row[3]))
        checks.check("rotation CLI output contains safe identifiers and no secret material",
                     f"old_key_id={old_id}" in result.stdout and f"new_key_id={new_id}" in result.stdout
                     and "secret" not in (result.stdout + result.stderr).lower())
        checks.check("successful rotation removes recovery stage",
                     not Path(str(path) + ".rotate-stage").exists())

        # Unchanged W-2.1.1a adapter must be stopped by the DB invariant.
        adapter_rejected = False
        try:
            provision(test_dsn, "tac-202612-test-3", bytearray(secrets.token_bytes(32)), 120)
        except psycopg.errors.UniqueViolation as exc:
            adapter_rejected = exc.sqlstate == "23505"
        checks.check("unchanged provisioning adapter receives SQLSTATE 23505 for second active key",
                     adapter_rejected)

        # A failed/invalid preflight must not alter the active key or keyring.
        bad_revoke = False
        try:
            rotation.revoke(test_dsn, path, "test", old_id, 5, True)
        except rotation.RotationError:
            bad_revoke = True
        with psycopg.connect(test_dsn) as conn:
            still_active = conn.execute(
                "SELECT key_id FROM app.actor_context_keys WHERE enabled AND retired_at IS NULL"
            ).fetchall()
        checks.check("revoke of retired key fails closed without changing active key",
                     bad_revoke and still_active == [(new_id,)])

        revoke_result = subprocess.run(
            [sys.executable, str(HERE / "provision_tac_tool.py"),
             "--env", "test", "--dsn", test_dsn, "--keyring-path", str(path),
             "--revoke", "--key-id", new_id, "--lock-timeout", "5",
             "--issuance-quiesced"],
            capture_output=True, text=True, timeout=60, cwd=str(HERE),
        )
        with psycopg.connect(test_dsn) as conn:
            remaining = conn.execute(
                "SELECT count(*) FROM app.actor_context_keys WHERE enabled AND retired_at IS NULL"
            ).fetchone()[0]
        checks.check("emergency revoke retires key and removes keyring to fail closed",
                     revoke_result.returncode == 0 and remaining == 0 and not path.exists()
                     and f"key_id={new_id}" in revoke_result.stdout)

        # Recovery after DB commit but before keyring publication.
        old2, new2 = "tac-202612-test-4", "tac-202612-test-5"
        s_old2, s_new2 = secrets.token_bytes(32), secrets.token_bytes(32)
        seed_key(test_dsn, old2, s_old2)
        write_keyring(path, old2, s_old2)
        rotation._write_stage(path,
            {"key_id": old2, "secret": s_old2.hex(), "max_ttl_seconds": 120},
            {"key_id": new2, "secret": s_new2.hex(), "max_ttl_seconds": 120})
        with psycopg.connect(test_dsn, autocommit=True) as conn:
            with conn.transaction():
                conn.execute("UPDATE app.actor_context_keys SET enabled=false, retired_at=now() WHERE key_id=%s", (old2,))
                conn.execute(
                    "INSERT INTO app.actor_context_keys(key_id, secret, max_ttl_seconds, enabled) VALUES (%s,%s,120,true)",
                    (new2, s_new2))
        recovery = rotation.recover_rotation(test_dsn, path, "test")
        recovered = rotation._read_records(path, "test")
        checks.check("crash recovery publishes committed new key from protected stage",
                     recovery == "published-committed-new-key" and len(recovered) == 1
                     and recovered[0]["key_id"] == new2)
        with psycopg.connect(test_dsn, autocommit=True) as conn:
            conn.execute("UPDATE app.actor_context_keys SET enabled=false, retired_at=now() WHERE key_id=%s", (new2,))

        # Recovery before DB commit discards only the staged new key.
        old3, new3 = "tac-202612-test-6", "tac-202612-test-7"
        s_old3, s_new3 = secrets.token_bytes(32), secrets.token_bytes(32)
        seed_key(test_dsn, old3, s_old3)
        write_keyring(path, old3, s_old3)
        rotation._write_stage(path,
            {"key_id": old3, "secret": s_old3.hex(), "max_ttl_seconds": 120},
            {"key_id": new3, "secret": s_new3.hex(), "max_ttl_seconds": 120})
        recovery2 = rotation.recover_rotation(test_dsn, path, "test")
        recovered2 = rotation._read_records(path, "test")
        checks.check("pre-commit crash recovery preserves old active key",
                     recovery2 == "discarded-uncommitted-stage" and len(recovered2) == 1
                     and recovered2[0]["key_id"] == old3)

        # Partial unique index blocks raw INSERT and disabled->active UPDATE.
        insert_rejected = False
        try:
            with psycopg.connect(test_dsn, autocommit=True) as conn:
                conn.execute(
                    "INSERT INTO app.actor_context_keys(key_id,secret,max_ttl_seconds,enabled) VALUES (%s,%s,120,true)",
                    ("tac-202612-test-8", secrets.token_bytes(32)))
        except psycopg.errors.UniqueViolation as exc:
            insert_rejected = exc.sqlstate == "23505"
        checks.check("raw SQL second active INSERT is rejected with 23505", insert_rejected)

        update_rejected = False
        try:
            with psycopg.connect(test_dsn, autocommit=True) as conn:
                conn.execute(
                    "INSERT INTO app.actor_context_keys(key_id,secret,max_ttl_seconds,enabled) VALUES (%s,%s,120,false)",
                    ("tac-202612-test-9", secrets.token_bytes(32)))
                conn.execute(
                    "UPDATE app.actor_context_keys SET enabled=true WHERE key_id=%s",
                    ("tac-202612-test-9",))
        except psycopg.errors.UniqueViolation as exc:
            update_rejected = exc.sqlstate == "23505"
        checks.check("disabled-to-active UPDATE is rejected with 23505", update_rejected)

        # Two simultaneous raw INSERTs: exactly one transaction may win.
        with psycopg.connect(test_dsn, autocommit=True) as conn:
            conn.execute("UPDATE app.actor_context_keys SET enabled=false, retired_at=now() WHERE enabled AND retired_at IS NULL")
        barrier = threading.Barrier(2)
        outcomes = []
        def concurrent_insert(number):
            try:
                with psycopg.connect(test_dsn) as conn:
                    barrier.wait(timeout=10)
                    conn.execute(
                        "INSERT INTO app.actor_context_keys(key_id,secret,max_ttl_seconds,enabled) VALUES (%s,%s,120,true)",
                        (f"tac-202612-test-{10+number}", secrets.token_bytes(32)))
                outcomes.append("success")
            except psycopg.errors.UniqueViolation:
                outcomes.append("23505")
        workers = [threading.Thread(target=concurrent_insert, args=(n,)) for n in range(2)]
        for worker in workers: worker.start()
        for worker in workers: worker.join(timeout=20)
        with psycopg.connect(test_dsn) as conn:
            count = conn.execute("SELECT count(*) FROM app.actor_context_keys WHERE enabled AND retired_at IS NULL").fetchone()[0]
        checks.check("concurrent insert race yields one success, one 23505, and one active row",
                     sorted(outcomes) == ["23505", "success"] and count == 1)

    finally:
        # Destructive cleanup is limited to this run's unique database and a
        # token stored inside that database; no global schemas or objects touched.
        try:
            with psycopg.connect(test_dsn, autocommit=True) as conn:
                owned = conn.execute(
                    "SELECT EXISTS(SELECT 1 FROM ops.ofq1_test_ownership WHERE run_id=%s)",
                    (run_id,)).fetchone()[0]
            if owned:
                with psycopg.connect(dsn, autocommit=True) as admin:
                    admin.execute(sql.SQL("DROP DATABASE {} WITH (FORCE)").format(sql.Identifier(dbname)))
        except Exception as exc:
            print(f"[WARN] owned disposable DB cleanup requires review ({type(exc).__name__})", file=sys.stderr)
        try:
            st = work.lstat()
            if stat.S_ISDIR(st.st_mode) and not stat.S_ISLNK(st.st_mode) and st.st_uid == os.getuid() and marker.read_text(encoding="ascii") == run_id:
                shutil.rmtree(work)
            else:
                print("[WARN] rotation test workdir ownership mismatch; secrets retained for manual review", file=sys.stderr)
        except Exception as exc:
            print(f"[WARN] rotation test workdir cleanup requires review ({type(exc).__name__})", file=sys.stderr)
    print(f"{label} W-2.1.1d rotation/revoke: {checks.passed} PASS / {checks.failed} FAIL", flush=True)
    return 1 if checks.failed else 0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dsn", required=True)
    parser.add_argument("--label", required=True, choices=("PG16", "PG17"))
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--expected-data-root", required=True)
    parser.add_argument("--evidence-dir", required=True)
    args = parser.parse_args()
    root = Path(args.expected_data_root).resolve()
    evidence = Path(args.evidence_dir).resolve()
    if not root.is_absolute() or not evidence.is_absolute():
        raise SystemExit("absolute paths required")
    evidence.mkdir(parents=True, exist_ok=True, mode=0o700)
    return run_suite(args.dsn, args.label, args.run_id, root, evidence)


if __name__ == "__main__":
    sys.exit(main())
