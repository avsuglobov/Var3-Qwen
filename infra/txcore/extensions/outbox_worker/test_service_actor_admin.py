from __future__ import annotations

import argparse
import importlib.util
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

MODULE_PATH = Path(__file__).with_name("service_actor_admin.py")
SPEC = importlib.util.spec_from_file_location("outbox_service_actor_admin", MODULE_PATH)
assert SPEC and SPEC.loader
admin_cli = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(admin_cli)


class ServiceActorAdminCliTests(unittest.TestCase):
    def test_uuid_arguments_are_canonicalized(self):
        value = "A0B1C2D3-E4F5-4678-9012-ABCDEF012345"
        self.assertEqual(
            admin_cli.parse_uuid(value, "actor"),
            "a0b1c2d3-e4f5-4678-9012-abcdef012345",
        )

    def test_rejects_non_uuid_argument(self):
        with self.assertRaises(argparse.ArgumentTypeError):
            admin_cli.parse_uuid("not-a-uuid", "tenant")

    def test_refuses_to_run_without_admin_dsn(self):
        argv = [
            "service_actor_admin.py", "register",
            "--tenant", "a0b1c2d3-e4f5-4678-9012-abcdef012345",
            "--actor", "b0b1c2d3-e4f5-4678-9012-abcdef012345",
            "--created-by", "test-change",
        ]
        with patch.dict(os.environ, {}, clear=True), patch.object(sys, "argv", argv):
            self.assertEqual(admin_cli.main(), 2)


if __name__ == "__main__":
    unittest.main()
