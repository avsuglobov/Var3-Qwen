#!/usr/bin/env python3
"""Integration tests for the read-only OFQ-1 preflight inspector.

The test suite is intentionally destructive only inside a disposable local
PostgreSQL service explicitly marked by OFQ1_TEST_ALLOW_RESET=1. It refuses
remote hosts, non-postgres databases and non-postgres test users.
"""
from __future__ import annotations

import os
import unittest

import psycopg

from ofq1_preflight import inspect_connection


DSN = os.environ.get("OFQ1_TEST_DSN")
ALLOW_RESET = os.environ.get("OFQ1_TEST_ALLOW_RESET") == "1"


def guarded_test_connection():
    if not DSN or not ALLOW_RESET:
        raise RuntimeError(
            "tests require OFQ1_TEST_DSN and OFQ1_TEST_ALLOW_RESET=1"
        )
    conn = psycopg.connect(DSN, autocommit=True)
    facts = conn.execute(
        "SELECT current_database(), session_user, inet_server_addr()"
    ).fetchone()
    host = conn.info.host
    if (
        facts[0] != "postgres"
        or facts[1] != "postgres"
        or host not in ("localhost", "127.0.0.1")
    ):
        conn.close()
        raise RuntimeError("refusing to reset a non-disposable PostgreSQL target")
    return conn


def reset_fixture(conn):
    conn.execute("DROP SCHEMA IF EXISTS app CASCADE")
    conn.execute("DROP SCHEMA IF EXISTS ops CASCADE")
    conn.execute("CREATE SCHEMA app")
    conn.execute("CREATE SCHEMA ops")
    conn.execute("""
        CREATE TABLE app.actor_context_keys (
            key_id text PRIMARY KEY,
            secret bytea NOT NULL,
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
            outcome text NOT NULL CHECK (outcome = 'SUCCEEDED'),
            started_at timestamptz NOT NULL,
            completed_at timestamptz NOT NULL,
            session_user_name text NOT NULL,
            current_user_name text NOT NULL,
            runner_version text NOT NULL,
            evidence_ref text,
            correlation_id text NOT NULL,
            UNIQUE (target_identity, operation_id, operation_version)
        )
    """)


class Ofq1PreflightTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.conn = guarded_test_connection()

    @classmethod
    def tearDownClass(cls):
        cls.conn.execute("DROP SCHEMA IF EXISTS app CASCADE")
        cls.conn.execute("DROP SCHEMA IF EXISTS ops CASCADE")
        cls.conn.close()

    def setUp(self):
        reset_fixture(self.conn)

    def report(self):
        return inspect_connection(self.conn)

    def test_baseline_is_read_only_and_never_authenticates_target(self):
        before = self.conn.execute(
            "SELECT count(*) FROM app.actor_context_keys"
        ).fetchone()[0]
        report = self.report()
        after = self.conn.execute(
            "SELECT count(*) FROM app.actor_context_keys"
        ).fetchone()[0]
        self.assertEqual(report.status, "STOP")
        self.assertFalse(report.target_identity_verified)
        self.assertFalse(report.execution_permitted)
        self.assertEqual(report.session.transaction_isolation, "repeatable read")
        self.assertIn("CORRECTIVE_JOURNAL_SCHEMA_CONTRACT_NOT_FINALIZED",
                      report.findings)
        self.assertIn("CORRECTIVE_JOURNAL_OWNER_AND_GRANTS_NOT_VERIFIED",
                      report.findings)
        self.assertEqual(before, after)
        self.assertIn("TARGET_IDENTITY_NOT_CRYPTOGRAPHICALLY_VERIFIED",
                      report.findings)
        self.assertIn("EXTERNAL_AUDIT_APPROVAL_AND_HOLD_NOT_CONNECTED",
                      report.findings)

    def test_duplicate_active_keys_are_a_hard_stop(self):
        self.conn.execute(
            "INSERT INTO app.actor_context_keys(key_id, secret) VALUES "
            "('synthetic-1', decode(repeat('11', 32), 'hex')), "
            "('synthetic-2', decode(repeat('22', 32), 'hex'))"
        )
        report = self.report()
        self.assertEqual(report.status, "STOP")
        self.assertEqual(report.active_key_count, 2)
        self.assertIn("DUPLICATE_ACTIVE_KEYS", report.findings)

    def test_missing_journal_is_a_hard_stop(self):
        self.conn.execute("DROP TABLE ops.corrective_wave_journal")
        report = self.report()
        self.assertEqual(report.status, "STOP")
        self.assertIn("CORRECTIVE_JOURNAL_MISSING", report.findings)

    def test_user_trigger_on_journal_is_detected(self):
        self.conn.execute("""
            CREATE FUNCTION ops.synthetic_trigger() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN RETURN NEW; END;
            $$
        """)
        self.conn.execute("""
            CREATE TRIGGER synthetic_journal_trigger
            BEFORE INSERT ON ops.corrective_wave_journal
            FOR EACH ROW EXECUTE FUNCTION ops.synthetic_trigger()
        """)
        report = self.report()
        self.assertEqual(report.status, "STOP")
        self.assertIn("CORRECTIVE_JOURNAL_OBJECT_DRIFT", report.findings)

    def test_expected_index_catalog_state_is_reported(self):
        self.conn.execute("""
            CREATE UNIQUE INDEX uq_actor_context_keys_single_active
            ON app.actor_context_keys (enabled)
            WHERE enabled AND retired_at IS NULL
        """)
        report = self.report()
        self.assertIsNotNone(report.expected_index)
        self.assertTrue(report.expected_index.unique)
        self.assertTrue(report.expected_index.valid)
        self.assertTrue(report.expected_index.ready)
        self.assertTrue(report.expected_index.live)
        self.assertEqual(report.expected_index.access_method, "btree")

    def test_missing_expected_index_is_a_hard_stop(self):
        report = self.report()
        self.assertEqual(report.status, "STOP")
        self.assertIsNone(report.expected_index)
        self.assertIn("EXPECTED_INDEX_MISSING", report.findings)

    def test_wrong_index_definition_is_a_hard_stop(self):
        self.conn.execute("""
            CREATE UNIQUE INDEX uq_actor_context_keys_single_active
            ON app.actor_context_keys (key_id)
            WHERE enabled AND retired_at IS NULL
        """)
        report = self.report()
        self.assertEqual(report.status, "STOP")
        self.assertIn("EXPECTED_INDEX_NAME_HAS_UNSAFE_STATE", report.findings)

    def test_catalog_shadowing_search_path_cannot_forge_relation_facts(self):
        self.conn.execute("CREATE SCHEMA evil")
        self.conn.execute("""
            CREATE TABLE evil.pg_class (
                oid oid, relname name, relkind "char", relowner oid,
                relrowsecurity boolean, relforcerowsecurity boolean,
                relispartition boolean, relnamespace oid
            )
        """)
        self.conn.execute("""
            CREATE TABLE evil.pg_namespace (oid oid, nspname name)
        """)
        self.conn.execute("""
            INSERT INTO evil.pg_namespace VALUES (900001, 'app')
        """)
        self.conn.execute("""
            INSERT INTO evil.pg_class VALUES
              (900002, 'actor_context_keys', 'r', 10, false, false, false, 900001)
        """)
        self.conn.execute("SET search_path = evil, pg_catalog")
        report = self.report()
        self.assertTrue(report.actor_context_table_present)
        self.assertEqual(report.session.database_name, "postgres")
        self.assertIn("CORRECTIVE_JOURNAL_SCHEMA_CONTRACT_NOT_FINALIZED",
                      report.findings)
        self.conn.execute("RESET search_path")
        self.conn.execute("DROP SCHEMA evil CASCADE")

    def test_catalog_text_decodes_sql_ascii_bytes_without_repr(self):
        from ofq1_preflight import _catalog_text
        self.assertEqual(_catalog_text(b"actor_context_keys", "name"), "actor_context_keys")
        self.assertEqual(_catalog_text("actor_context_keys", "name"), "actor_context_keys")
        with self.assertRaises(ValueError):
            _catalog_text(bytes([255]), "name")
        with self.assertRaises(TypeError):
            _catalog_text(123, "name")

    def test_report_contains_no_secret_column_values(self):
        secret = bytes.fromhex("ab" * 32)
        self.conn.execute(
            "INSERT INTO app.actor_context_keys(key_id, secret) VALUES (%s, %s)",
            ("synthetic-secret-row", secret),
        )
        serialized = str(self.report().to_dict())
        self.assertNotIn(secret.hex(), serialized)
        self.assertNotIn("secret", serialized.lower().replace("secret_user", ""))


if __name__ == "__main__":
    unittest.main(verbosity=2)
