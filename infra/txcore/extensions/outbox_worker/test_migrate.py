from __future__ import annotations

import importlib.util
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

MODULE_PATH = Path(__file__).with_name("migrate.py")
SPEC = importlib.util.spec_from_file_location("outbox_extension_migrate", MODULE_PATH)
assert SPEC and SPEC.loader
migrate = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(migrate)


class ExtensionRegistryTests(unittest.TestCase):
    def test_loads_ordered_checksumming_registry(self):
        items = migrate.load_registry()
        self.assertEqual([item["id"] for item in items], ["OX-0001", "OX-0002", "OX-0003", "OX-0004"])
        self.assertEqual(len(items[0]["checksum"]), 64)
        self.assertEqual(len(items[1]["checksum"]), 64)
        self.assertIn("fn_lock_outbox_service_actor_identity", items[1]["sql"])
        self.assertIn("FOR UPDATE", items[1]["sql"])
        self.assertIn("fn_guard_outbox_service_actor", items[1]["sql"])
        self.assertIn("fn_reject_service_actor_membership", items[1]["sql"])
        self.assertEqual(len(items[2]["checksum"]), 64)
        self.assertIn("aiws_service_actor_admin", items[2]["sql"])
        self.assertIn("fn_register_outbox_service_actor", items[2]["sql"])
        self.assertIn("fn_revoke_outbox_service_actor", items[2]["sql"])
        self.assertIn("fn_outbox_worker_readiness", items[2]["sql"])
        self.assertIn("CREATE UNIQUE INDEX outbox_service_actors_actor_id_unique", items[2]["sql"])
        self.assertIn("fn_lock_outbox_service_actor_identity", items[2]["sql"])
        self.assertEqual(len(items[3]["checksum"]), 64)
        self.assertIn("fn_outbox_replay_dead", items[3]["sql"])
        self.assertIn("aiws_outbox_replay_admin", items[3]["sql"])
        self.assertIn("outbox_replay_audit", items[3]["sql"])
        self.assertIn("fn_outbox_worker_readiness", items[3]["sql"])

    def test_rejects_migration_gap(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "OX-0001-first.sql").write_text("SELECT 1;", encoding="utf-8")
            (root / "OX-0003-third.sql").write_text("SELECT 3;", encoding="utf-8")
            with patch.object(migrate, "MIGRATIONS", root):
                with self.assertRaisesRegex(migrate.ExtensionError, "contiguous"):
                    migrate.load_registry()

    def test_rejects_nontransactional_ddl(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "OX-0001-bad.sql").write_text(
                "CREATE INDEX CONCURRENTLY bad_idx ON t(id);", encoding="utf-8"
            )
            with patch.object(migrate, "MIGRATIONS", root):
                with self.assertRaisesRegex(migrate.ExtensionError, "non-transactional"):
                    migrate.load_registry()

    def test_checksum_changes_when_migration_bytes_change(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "OX-0001-one.sql"
            path.write_text("SELECT 1;", encoding="utf-8")
            with patch.object(migrate, "MIGRATIONS", root):
                first = migrate.load_registry()[0]["checksum"]
                path.write_text("SELECT 2;", encoding="utf-8")
                second = migrate.load_registry()[0]["checksum"]
            self.assertNotEqual(first, second)


if __name__ == "__main__":
    unittest.main()
