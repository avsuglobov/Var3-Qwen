import csv
import tempfile
import unittest
from pathlib import Path

from tc0201_0205_validate import SPECS, validate


class Tc0201To0205ValidatorTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = Path(self.temp.name)
        rows = {
            "tc0201_tenant_map.csv": [[
                "ws-legacy-1", "tenant-a", "tenant-a", "Tenant A",
                "approved", "export:1", "owner", "decision:1"
            ]],
            "tc0202_user_map.csv": [[
                "user-1", "11111111-1111-4111-8111-111111111111",
                "alice", "alice@example.test", "approved", "export:2", "owner", "decision:2"
            ]],
            "tc0203_memberships.csv": [[
                "ws-legacy-1", "user-1", "tenant-a", "tenant_admin", "admin",
                "approved", "export:3", "owner", "decision:3"
            ]],
            "tc0204_plan_catalog.csv": [[
                "free", "Free", "1", "published", '{"ai.period_tokens":1000}', "decision:4"
            ]],
            "tc0205_subscription_seed.csv": [[
                "tenant-a", "free", "1", "2026-01-01T00:00:00Z",
                "2027-01-01T00:00:00Z", "decision:5"
            ]],
        }
        for name, header in SPECS.items():
            with (self.folder / name).open("w", encoding="utf-8", newline="") as stream:
                writer = csv.writer(stream)
                writer.writerow(header.split(","))
                writer.writerows(rows[name])

    def tearDown(self):
        self.temp.cleanup()

    def rows(self, name):
        path = self.folder / name
        with path.open(encoding="utf-8", newline="") as stream:
            return list(csv.reader(stream))

    def rewrite(self, name, rows):
        with (self.folder / name).open("w", encoding="utf-8", newline="") as stream:
            csv.writer(stream).writerows(rows)

    def test_valid_synthetic_dataset_passes(self):
        self.assertEqual(validate(self.folder), {
            "tenant_workspace_mappings": 1,
            "users": 1,
            "memberships": 1,
            "plan_versions": 1,
            "subscriptions": 1,
        })

    def test_default_workspace_alias_cannot_be_approved(self):
        rows = self.rows("tc0201_tenant_map.csv")
        rows[1][0] = "default-workspace"
        self.rewrite("tc0201_tenant_map.csv", rows)
        with self.assertRaisesRegex(ValueError, "default Workspace"):
            validate(self.folder)

    def test_cross_tenant_membership_is_rejected(self):
        rows = self.rows("tc0203_memberships.csv")
        rows[1][2] = "tenant-other"
        self.rewrite("tc0203_memberships.csv", rows)
        with self.assertRaisesRegex(ValueError, "cross-Tenant"):
            validate(self.folder)

    def test_case_insensitive_login_collision_is_rejected(self):
        rows = self.rows("tc0202_user_map.csv")
        rows.append(["user-2", "22222222-2222-4222-8222-222222222222",
                     "ALICE", "alice2@example.test", "approved", "export:2b", "owner", "decision:2b"])
        self.rewrite("tc0202_user_map.csv", rows)
        with self.assertRaisesRegex(ValueError, "colliding login"):
            validate(self.folder)

    def test_unpublished_plan_version_is_rejected(self):
        rows = self.rows("tc0204_plan_catalog.csv")
        rows[1][3] = "draft"
        self.rewrite("tc0204_plan_catalog.csv", rows)
        with self.assertRaisesRegex(ValueError, "not owner-approved and published"):
            validate(self.folder)

    def test_duplicate_subscription_seed_is_rejected(self):
        rows = self.rows("tc0205_subscription_seed.csv")
        rows.append(rows[1])
        self.rewrite("tc0205_subscription_seed.csv", rows)
        with self.assertRaisesRegex(ValueError, "duplicate seed"):
            validate(self.folder)

    def test_timezone_is_required_for_subscription_period(self):
        rows = self.rows("tc0205_subscription_seed.csv")
        rows[1][3] = "2026-01-01T00:00:00"
        self.rewrite("tc0205_subscription_seed.csv", rows)
        with self.assertRaisesRegex(ValueError, "must include timezone"):
            validate(self.folder)


if __name__ == "__main__":
    unittest.main()
