#!/usr/bin/env python3
"""Unit tests for W-2.1.1b timeout/configuration primitives."""
from __future__ import annotations

import argparse
import os
import stat
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from unittest.mock import Mock

import provision_tac_tool as tool


class SecretPrimitiveTests(unittest.TestCase):
    def test_generate_secret_uses_32_bytes_from_csprng(self):
        with mock.patch.object(tool.secrets, "token_bytes", return_value=b"x" * 32) as rng:
            secret = tool.generate_secret()
        rng.assert_called_once_with(32)
        self.assertIsInstance(secret, bytearray)
        self.assertEqual(len(secret), 32)
        tool.validate_secret(secret)

    def test_generate_secret_rejects_unexpected_csprng_length(self):
        with unittest.mock.patch.object(tool.secrets, "token_bytes", return_value=b"x" * 31):
            with self.assertRaisesRegex(tool.ToolError, "unexpected secret length"):
                tool.generate_secret()

    def test_secret_validation_rejects_short_and_oversized_values(self):
        for value in (bytearray(31), bytearray(513)):
            with self.subTest(length=len(value)), self.assertRaises(tool.ToolError):
                tool.validate_secret(value)

    def test_secret_wipe_overwrites_mutable_buffer(self):
        secret = bytearray(b"secret-material-not-for-logs")
        tool.wipe_secret(secret)
        self.assertEqual(secret, bytearray(len(secret)))

    def test_secret_validation_rejects_immutable_input(self):
        with self.assertRaises(tool.ToolError):
            tool.validate_secret(b"x" * 32)


class TimeoutConfigTests(unittest.TestCase):
    def valid(self):
        return tool.TimeoutConfig.from_values(3, 5, 10, 30)

    def test_accepts_four_explicit_positive_seconds(self):
        cfg = self.valid()
        self.assertEqual(cfg.runner_lock_timeout_seconds, 3)
        self.assertEqual(cfg.postgres_lock_timeout_seconds, 5)
        self.assertEqual(cfg.postgres_statement_timeout_seconds, 10)
        self.assertEqual(cfg.operation_deadline_seconds, 30)

    def test_rejects_zero_and_negative_values(self):
        for index in range(4):
            values = [3, 5, 10, 30]
            values[index] = 0
            with self.subTest(index=index), self.assertRaises(tool.ToolError):
                tool.TimeoutConfig.from_values(*values)
            values[index] = -1
            with self.subTest(index=index, negative=True), self.assertRaises(tool.ToolError):
                tool.TimeoutConfig.from_values(*values)

    def test_rejects_boolean_api_values(self):
        with self.assertRaises(tool.ToolError):
            tool.TimeoutConfig.from_values(True, 5, 10, 30)

    def test_rejects_component_timeout_longer_than_operation_deadline(self):
        with self.assertRaisesRegex(tool.ToolError, "cannot exceed"):
            tool.TimeoutConfig.from_values(31, 5, 10, 30)

    def test_no_numeric_upper_bound_is_invented(self):
        cfg = tool.TimeoutConfig.from_values(100_000, 100_000, 100_000, 200_000)
        self.assertEqual(cfg.operation_deadline_seconds, 200_000)

    def test_cli_timeout_arguments_are_required(self):
        parser = tool.build_parser()
        with self.assertRaises(SystemExit):
            parser.parse_args(["--env", "dev", "--dsn", "postgresql://x",
                               "--key-id", "tac-202612-dev-1",
                               "--keyring-path", "/tmp/keyring.json"])

    def test_cli_parses_seconds_without_defaults(self):
        parser = tool.build_parser()
        args = parser.parse_args([
            "--env", "dev", "--dsn", "postgresql://x",
            "--key-id", "tac-202612-dev-1", "--keyring-path", "/tmp/keyring.json",
            "--runner-lock-timeout-seconds", "3",
            "--postgres-lock-timeout-seconds", "5",
            "--postgres-statement-timeout-seconds", "10",
            "--operation-deadline-seconds", "30",
        ])
        self.assertEqual(tool.timeout_config_from_args(args), self.valid())

    def test_cli_rejects_non_positive_timeout(self):
        with self.assertRaises(argparse.ArgumentTypeError):
            tool.positive_seconds("0")
        with self.assertRaises(argparse.ArgumentTypeError):
            tool.positive_seconds("-2")
        with self.assertRaises(argparse.ArgumentTypeError):
            tool.positive_seconds("1.5")


class DeadlineTests(unittest.TestCase):
    def test_deadline_uses_monotonic_remaining_time(self):
        ticks = iter([100.0, 102.0, 106.0])
        deadline = tool.OperationDeadline(5, clock=lambda: next(ticks))
        self.assertEqual(deadline.remaining_seconds(), 3.0)
        with self.assertRaisesRegex(tool.ToolError, "deadline exceeded"):
            deadline.check()

    def test_rejects_invalid_deadline(self):
        with self.assertRaises(tool.ToolError):
            tool.OperationDeadline(0)


class PostgresTimeoutTests(unittest.TestCase):
    def test_guc_durations_are_seconds(self):
        self.assertEqual(tool.postgres_timeout_value(7), "7s")
        with self.assertRaises(tool.ToolError):
            tool.postgres_timeout_value(0)

    def test_applies_two_independent_transaction_local_gucs(self):
        cursor = Mock()
        connection = Mock()
        connection.cursor.return_value = mock.MagicMock()
        connection.cursor.return_value.__enter__.return_value = cursor
        cfg = tool.TimeoutConfig.from_values(3, 5, 10, 30)
        tool.apply_postgres_timeouts(connection, cfg)
        self.assertEqual(cursor.execute.call_count, 2)
        calls = cursor.execute.call_args_list
        self.assertEqual(calls[0].args[0], "SELECT set_config('lock_timeout', %s, true)")
        self.assertEqual(calls[0].args[1], ("5s",))
        self.assertEqual(calls[1].args[0], "SELECT set_config('statement_timeout', %s, true)")
        self.assertEqual(calls[1].args[1], ("10s",))


class AdvisoryLockTests(unittest.TestCase):
    class Cursor:
        def __init__(self, values):
            self.values = iter(values)
            self.sql = None
            self.params = None
        def __enter__(self):
            return self
        def __exit__(self, *_):
            return False
        def execute(self, sql, params):
            self.sql, self.params = sql, params
        def fetchone(self):
            return (next(self.values),)

    class Connection:
        def __init__(self, values):
            self.cursor_instance = AdvisoryLockTests.Cursor(values)
        def cursor(self):
            return self.cursor_instance

    def test_lock_is_acquired_with_try_lock_and_parameterized_ids(self):
        clock_values = iter([10.0, 10.1])
        conn = self.Connection([True])
        waited = tool.acquire_provisioning_lock(
            conn, 208021729, 16384, 5,
            tool.OperationDeadline(20, clock=lambda: 0.0),
            clock=lambda: next(clock_values),
        )
        self.assertAlmostEqual(waited, 100.0)
        self.assertEqual(conn.cursor_instance.sql,
                         "SELECT pg_try_advisory_xact_lock(%s, %s)")
        self.assertEqual(conn.cursor_instance.params, (208021729, 16384))

    def test_lock_wait_timeout_fails_closed(self):
        now = [0.0]
        def clock():
            return now[0]
        def sleep(seconds):
            now[0] += seconds
        conn = self.Connection([False] * 10)
        with self.assertRaisesRegex(tool.ToolError, "runner advisory-lock timeout"):
            tool.acquire_provisioning_lock(
                conn, 208021729, 16384, 1,
                tool.OperationDeadline(10, clock=lambda: 0.0),
                clock=clock, sleeper=sleep, poll_interval_seconds=0.5,
            )

    def test_invalid_lock_identity_rejected(self):
        conn = self.Connection([True])
        with self.assertRaises(tool.ToolError):
            tool.acquire_provisioning_lock(
                conn, -1, 16384, 5,
                tool.OperationDeadline(10, clock=lambda: 0.0),
            )


class PreflightValidationTests(unittest.TestCase):
    def make_args(self, **overrides):
        values = dict(
            env="dev", dsn="postgresql://127.0.0.1/db", max_ttl=120,
            key_id="tac-202612-dev-1", keyring_path="/tmp/tac.keyring",
        )
        values.update(overrides)
        return argparse.Namespace(**values)

    def test_key_id_accepts_matching_dev_and_test(self):
        self.assertEqual(tool.validate_key_id("tac-202612-dev-1", "dev"), "dev")
        self.assertEqual(tool.validate_key_id("tac-202601-test-9999", "test"), "test")

    def test_key_id_rejects_bad_month_format_and_environment_mismatch(self):
        for key_id, env in (
            ("tac-202600-dev-1", "dev"),
            ("tac-202613-dev-1", "dev"),
            ("tac-202612-dev-10000", "dev"),
            ("tac-202612-test-1", "dev"),
            ("tac-202612-production-1", "production"),
            ("not-a-key-id", "dev"),
        ):
            with self.subTest(key_id=key_id), self.assertRaises(tool.ToolError):
                tool.validate_key_id(key_id, env)

    def test_cli_validation_requires_dsn_and_enforces_ttl(self):
        with self.assertRaisesRegex(tool.ToolError, "DSN is required"):
            tool.validate_tool_arguments(self.make_args(dsn=None))
        for ttl in (4, 301):
            with self.subTest(ttl=ttl), self.assertRaisesRegex(tool.ToolError, "5..300"):
                tool.validate_tool_arguments(self.make_args(max_ttl=ttl))

    def test_dev_environment_uses_documented_default_keyring_path(self):
        args = self.make_args(keyring_path=None)
        tool.validate_tool_arguments(args)
        self.assertEqual(Path(args.keyring_path), tool.default_keyring_path("dev"))

    def test_test_environment_requires_explicit_keyring_path(self):
        with self.assertRaisesRegex(tool.ToolError, "required for test"):
            tool.validate_tool_arguments(
                self.make_args(env="test", key_id="tac-202612-test-1", keyring_path=None)
            )

    def test_staging_and_production_are_rejected(self):
        for env in ("staging", "production"):
            with self.subTest(env=env), self.assertRaises(tool.ToolError):
                tool.validate_tool_arguments(
                    self.make_args(env=env, key_id=f"tac-202612-{env}-1")
                )

    def test_dev_default_path_is_documented_location_and_test_has_none(self):
        dev_path = tool.default_keyring_path("dev")
        self.assertEqual(dev_path.parts[-3:], (".secrets", "local", "tac-dev.keyring.json"))
        self.assertIsNone(tool.default_keyring_path("test"))

    def test_prepare_directory_creates_private_directory(self):
        with tempfile.TemporaryDirectory() as root:
            target = Path(root) / "new" / "private"
            result = tool.prepare_delivery_directory(target)
            self.assertEqual(result, target)
            info = target.lstat()
            self.assertTrue(stat.S_ISDIR(info.st_mode))
            self.assertEqual(stat.S_IMODE(info.st_mode), 0o700)
            self.assertEqual(info.st_uid, os.getuid())

    def test_prepare_directory_rejects_existing_unsafe_mode(self):
        with tempfile.TemporaryDirectory() as root:
            target = Path(root) / "private"
            target.mkdir(mode=0o700)
            target.chmod(0o755)
            with self.assertRaisesRegex(tool.ToolError, "exactly 0700"):
                tool.prepare_delivery_directory(target)

    def test_prepare_directory_rejects_symlink_target(self):
        with tempfile.TemporaryDirectory() as root:
            actual = Path(root) / "actual"
            actual.mkdir(mode=0o700)
            link = Path(root) / "link"
            link.symlink_to(actual, target_is_directory=True)
            with self.assertRaises(tool.ToolError):
                tool.prepare_delivery_directory(link)

    def test_prepare_directory_rejects_unsafe_existing_ancestor(self):
        with tempfile.TemporaryDirectory() as root:
            parent = Path(root) / "parent"
            parent.mkdir(mode=0o700)
            parent.chmod(0o777)
            target = parent / "delivery"
            with self.assertRaisesRegex(tool.ToolError, "ancestor is group/world writable"):
                tool.prepare_delivery_directory(target)

    def test_prepare_directory_allows_sticky_shared_ancestor(self):
        with tempfile.TemporaryDirectory() as root:
            shared = Path(root) / "shared"
            shared.mkdir(mode=0o700)
            shared.chmod(0o1777)
            target = shared / "delivery"
            result = tool.prepare_delivery_directory(target)
            self.assertEqual(result, target.resolve())
            self.assertEqual(stat.S_IMODE(result.stat().st_mode), 0o700)

    def test_probe_uses_non_secret_file_and_cleans_up(self):
        with tempfile.TemporaryDirectory() as root:
            target = Path(root) / "delivery"
            tool.probe_delivery_directory(target)
            self.assertEqual(list(target.iterdir()), [])
            self.assertEqual(stat.S_IMODE(target.stat().st_mode), 0o700)



class CliExitCodeContractTests(unittest.TestCase):
    def _argv(self, *extra):
        return [
            "--env", "dev",
            "--dsn", "postgresql://tester@127.0.0.1/db",
            "--runner-lock-timeout-seconds", "3",
            "--postgres-lock-timeout-seconds", "5",
            "--postgres-statement-timeout-seconds", "10",
            "--operation-deadline-seconds", "30",
            *extra,
        ]

    def test_unsupported_environment_fails_with_exit_one(self):
        import contextlib
        import io
        stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr):
            code = tool.main(self._argv("--env", "staging"))
        self.assertEqual(code, 1)
        self.assertIn("only dev/test", stderr.getvalue())

    def test_invalid_key_id_fails_with_exit_one_before_work(self):
        import contextlib
        import io
        stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr):
            code = tool.main(self._argv("--key-id", "tac-202613-dev-1"))
        self.assertEqual(code, 1)
        self.assertIn("month component", stderr.getvalue())



class KeyringDeliveryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.directory = Path(self.temp.name) / "private"
        self.directory.mkdir(mode=0o700)
        self.final = self.directory / "tac.keyring.json"
        self.secret = bytearray(b"x" * 32)

    def tearDown(self):
        tool.wipe_secret(self.secret)
        self.temp.cleanup()

    def test_keyring_document_has_exact_single_record_shape(self):
        import json
        value = json.loads(tool._keyring_document("tac-202612-dev-1", self.secret, 120))
        self.assertEqual(len(value), 1)
        self.assertEqual(set(value[0]), {"key_id", "secret", "max_ttl_seconds"})
        self.assertEqual(value[0]["secret"], "78" * 32)

    def test_atomic_delivery_creates_0600_keyring(self):
        result = tool.write_keyring_atomic(self.final, "tac-202612-dev-1", self.secret, 120)
        self.assertTrue(result)
        info = self.final.lstat()
        self.assertEqual(stat.S_IMODE(info.st_mode), 0o600)
        self.assertEqual(info.st_uid, os.getuid())
        self.assertEqual(tool._validate_keyring_file(self.final)["key_id"], "tac-202612-dev-1")
        self.assertFalse(Path(str(self.final) + ".tool.bak").exists())
        self.assertEqual(list(self.directory.glob("*.tmp")), [])

    def test_atomic_delivery_preserves_previous_inode_until_success(self):
        self.final.write_text('[{"key_id":"tac-202612-dev-1","secret":"' + "11" * 32 + '","max_ttl_seconds":120}]')
        self.final.chmod(0o600)
        previous = self.final.read_bytes()
        tool.write_keyring_atomic(self.final, "tac-202612-dev-2", self.secret, 90)
        self.assertNotEqual(self.final.read_bytes(), previous)
        self.assertFalse(Path(str(self.final) + ".tool.bak").exists())

    def test_recovery_restores_backup_when_final_is_invalid(self):
        backup = Path(str(self.final) + ".tool.bak")
        self.final.write_text("invalid")
        self.final.chmod(0o600)
        backup.write_text('[{"key_id":"tac-202612-dev-1","secret":"' + "22" * 32 + '","max_ttl_seconds":120}]')
        backup.chmod(0o600)
        action = tool.recover_delivery(self.final)
        self.assertEqual(action, "restored")
        self.assertEqual(tool._validate_keyring_file(self.final)["key_id"], "tac-202612-dev-1")
        self.assertFalse(backup.exists())

    def test_recovery_rejects_invalid_backup_without_replacing_final(self):
        backup = Path(str(self.final) + ".tool.bak")
        self.final.write_text("invalid-final")
        self.final.chmod(0o600)
        backup.write_text("invalid-backup")
        backup.chmod(0o600)
        original_final = self.final.read_bytes()
        original_backup = backup.read_bytes()
        with self.assertRaisesRegex(tool.ToolError, "invalid JSON"):
            tool.recover_delivery(self.final)
        self.assertEqual(self.final.read_bytes(), original_final)
        self.assertEqual(backup.read_bytes(), original_backup)
        self.assertTrue(backup.exists())

    def test_recovery_rejects_symlink_backup_without_replacing_final(self):
        backup = Path(str(self.final) + ".tool.bak")
        self.final.write_text("invalid-final")
        self.final.chmod(0o600)
        target = self.directory / "outside.json"
        target.write_text("not-a-keyring")
        target.chmod(0o600)
        backup.symlink_to(target)
        original_final = self.final.read_bytes()
        with self.assertRaisesRegex(tool.ToolError, "regular file"):
            tool.recover_delivery(self.final)
        self.assertEqual(self.final.read_bytes(), original_final)
        self.assertTrue(backup.is_symlink())
        self.assertEqual(target.read_text(), "not-a-keyring")

    def test_recovery_cleans_backup_when_final_is_valid(self):
        backup = Path(str(self.final) + ".tool.bak")
        self.final.write_text('[{"key_id":"tac-202612-dev-1","secret":"' + "33" * 32 + '","max_ttl_seconds":120}]')
        self.final.chmod(0o600)
        os.link(self.final, backup)
        self.assertEqual(tool.recover_delivery(self.final), "cleanup")
        self.assertFalse(backup.exists())

    def test_recovery_removes_stale_tmp_when_no_backup(self):
        stale = self.directory / "tac.keyring.json.deadbeef.tmp"
        stale.write_text("incomplete")
        self.assertEqual(tool.recover_delivery(self.final), "none")
        self.assertFalse(stale.exists())

    def test_validation_rejects_multiple_records(self):
        self.final.write_text("[]")
        self.final.chmod(0o600)
        with self.assertRaises(tool.ToolError):
            tool._validate_keyring_file(self.final)



class LocalDsnGuardTests(unittest.TestCase):
    def test_rejects_remote_database_endpoint(self):
        parser = tool.build_parser()
        args = parser.parse_args([
            "--env", "dev", "--dsn", "postgresql://u:p@db.example.com/db",
            "--runner-lock-timeout-seconds", "3",
            "--postgres-lock-timeout-seconds", "5",
            "--postgres-statement-timeout-seconds", "10",
            "--operation-deadline-seconds", "30",
        ])
        with self.assertRaisesRegex(tool.ToolError, "only local PostgreSQL"):
            tool.validate_tool_arguments(args)

    def test_accepts_loopback_database_endpoint(self):
        parser = tool.build_parser()
        args = parser.parse_args([
            "--env", "dev", "--dsn", "postgresql://u:p@127.0.0.1/db",
            "--runner-lock-timeout-seconds", "3",
            "--postgres-lock-timeout-seconds", "5",
            "--postgres-statement-timeout-seconds", "10",
            "--operation-deadline-seconds", "30",
        ])
        tool.validate_tool_arguments(args)


class DatabaseProvisioningPrimitiveTests(unittest.TestCase):
    def test_adapter_dsn_enforces_both_postgres_timeouts(self):
        import psycopg.conninfo
        cfg = tool.TimeoutConfig.from_values(3, 5, 10, 30)
        value = tool.dsn_with_postgres_timeouts(
            "postgresql://tester:pw@localhost:5432/db", cfg
        )
        options = psycopg.conninfo.conninfo_to_dict(value)["options"]
        self.assertIn("-c lock_timeout=5s", options)
        self.assertIn("-c statement_timeout=10s", options)

    def test_key_id_allocator_uses_first_free_suffix(self):
        class Cursor:
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def execute(self, query, params):
                self.params = params
            def fetchall(self):
                return [("tac-202612-dev-1",), ("tac-202612-dev-3",)]
        class Connection:
            def cursor(self): return Cursor()
        from datetime import datetime, timezone
        result = tool._allocate_key_id(
            Connection(), "dev",
            now=datetime(2026, 12, 20, tzinfo=timezone.utc),
        )
        self.assertEqual(result, "tac-202612-dev-2")

    def test_enabled_guard_reads_only_count(self):
        class Cursor:
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def execute(self, query):
                self.query = query
            def fetchone(self):
                return (0,)
        class Connection:
            def cursor(self): return Cursor()
        self.assertEqual(tool._enabled_key_count(Connection()), 0)

    def test_database_provisioning_runs_pre_and_post_guard_under_lock(self):
        import contextlib
        import provision_tac_key as adapter

        class Cursor:
            def __init__(self, connection):
                self.connection = connection
                self.query = ""
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def execute(self, query, params=None):
                self.query = query
                if "pg_database" in query:
                    self.connection.last = ("isolated_test", 4242)
                elif "pg_try_advisory_xact_lock" in query:
                    self.connection.last = (True,)
                elif "count(*)" in query:
                    self.connection.count_calls += 1
                    self.connection.last = ((0,) if self.connection.count_calls == 1 else (1,))
                return self
            def fetchone(self):
                return self.connection.last

        class Connection:
            def __init__(self):
                self.last = None
                self.count_calls = 0
            def __enter__(self): return self
            def __exit__(self, *args): return False
            @contextlib.contextmanager
            def transaction(self):
                yield self
            def cursor(self): return Cursor(self)

        connection = Connection()
        cfg = tool.TimeoutConfig.from_values(3, 5, 10, 30)
        deadline = tool.OperationDeadline(30)
        with mock.patch("psycopg.connect", return_value=connection), \
             mock.patch.object(adapter, "provision", return_value={
                 "enabled_keys": 1, "session_user": "provisioner",
                 "pg_version": "PostgreSQL 17",
             }) as provision:
            result = tool.provision_database(
                "postgresql://tester@localhost/db", "test",
                "tac-202612-test-1", bytearray(b"x" * 32), 120,
                cfg, deadline, operator="unit-test",
            )
        provision.assert_called_once()
        self.assertEqual(connection.count_calls, 2)
        self.assertEqual(result["enabled_keys"], 1)
        self.assertEqual(result["database_oid"], 4242)



class PostgreSQLProvisioningIntegrationTests(unittest.TestCase):
    """Real adapter + advisory-lock integration against ephemeral CI PostgreSQL."""

    @classmethod
    def setUpClass(cls):
        import os
        import psycopg
        cls.dsn = os.environ.get("TX_PROVISION_DSN")
        if not cls.dsn:
            raise unittest.SkipTest("TX_PROVISION_DSN is not configured")
        cls.psycopg = psycopg
        with psycopg.connect(cls.dsn, autocommit=True) as conn:
            conn.execute("CREATE SCHEMA IF NOT EXISTS app")
            conn.execute("""
                CREATE TABLE IF NOT EXISTS app.actor_context_keys (
                    key_id text PRIMARY KEY,
                    secret bytea NOT NULL CHECK (octet_length(secret) >= 32),
                    max_ttl_seconds integer NOT NULL DEFAULT 300
                        CHECK (max_ttl_seconds BETWEEN 5 AND 3600),
                    enabled boolean NOT NULL DEFAULT true,
                    created_at timestamptz NOT NULL DEFAULT now(),
                    retired_at timestamptz
                )
            """)

    def setUp(self):
        with self.psycopg.connect(self.dsn, autocommit=True) as conn:
            conn.execute("TRUNCATE TABLE app.actor_context_keys")

    def test_real_pg_provisioning_pre_post_guard_and_adapter_insert(self):
        import provision_tac_key as adapter
        cfg = tool.TimeoutConfig.from_values(3, 5, 10, 30)
        secret = bytearray(b"i" * 32)
        result = tool.provision_database(
            self.dsn, "test", "tac-202612-test-91", secret, 120,
            cfg, tool.OperationDeadline(30), operator="ci-integration",
        )
        self.assertEqual(result["enabled_keys"], 1)
        self.assertEqual(result["key_id"], "tac-202612-test-91")
        with self.psycopg.connect(self.dsn) as conn:
            row = conn.execute(
                "SELECT key_id, octet_length(secret), max_ttl_seconds, enabled "
                "FROM app.actor_context_keys"
            ).fetchone()
        self.assertEqual(row, ("tac-202612-test-91", 32, 120, True))

        # Second cooperative invocation must stop at pre-guard before adapter INSERT.
        with mock.patch.object(adapter, "provision", side_effect=AssertionError(
            "adapter must not be called after pre-guard refusal"
        )):
            with self.assertRaisesRegex(tool.ToolError, "pre-guard refused"):
                tool.provision_database(
                    self.dsn, "test", "tac-202612-test-92", bytearray(b"j" * 32),
                    120, cfg, tool.OperationDeadline(30), operator="ci-integration",
                )
        with self.psycopg.connect(self.dsn) as conn:
            count = conn.execute(
                "SELECT count(*) FROM app.actor_context_keys "
                "WHERE enabled AND retired_at IS NULL"
            ).fetchone()[0]
        self.assertEqual(count, 1)

    def test_real_pg_advisory_lock_is_database_scoped(self):
        cfg = tool.TimeoutConfig.from_values(3, 5, 10, 30)
        with self.psycopg.connect(self.dsn) as conn:
            with conn.transaction():
                tool.apply_postgres_timeouts(conn, cfg)
                metadata = tool._database_metadata(conn)
                waited = tool.acquire_provisioning_lock(
                    conn, tool.ADVISORY_LOCK_CLASS_ID, metadata["database_oid"],
                    cfg.runner_lock_timeout_seconds, tool.OperationDeadline(30),
                )
        self.assertGreaterEqual(waited, 0.0)



if __name__ == "__main__":
    unittest.main()
