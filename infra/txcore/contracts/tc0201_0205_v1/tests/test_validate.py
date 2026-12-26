import csv
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

MODULE = Path(__file__).resolve().parents[1] / "validate.py"
SPEC = importlib.util.spec_from_file_location("tc0201_v1_validate", MODULE)
validator = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(validator)

TENANT = "11111111-1111-4111-8111-111111111111"
WORKSPACE = "22222222-2222-4222-8222-222222222222"
USER = "33333333-3333-4333-8333-333333333333"
MEMBERSHIP = "44444444-4444-4444-8444-444444444444"

HEADERS = validator.FILES


class CanonicalPackageV1Tests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / "package.v1.json").write_text(json.dumps({
            "contract_id": "aiws.tc-data-package",
            "contract_version": "1.0.0",
            "hierarchy": ["PLATFORM", "TENANT", "WORKSPACE"],
            "files": {
                "TC-0201": "tc0201_tenants.v1.csv",
                "TC-0202": "tc0202_workspaces.v1.csv",
                "TC-0203": "tc0203_users.v1.csv",
                "TC-0204": "tc0204_memberships.v1.csv",
                "TC-0205": "tc0205_relationship_reviews.v1.json"
            },
            "export_metadata": {
                "export_id": "fixture-001",
                "created_at": "2026-01-01T00:00:00Z",
                "source_system": "synthetic-fixture",
                "platform_generation_epoch": 7,
                "sanitized": True,
                "contains_credentials": False
            }
        }), encoding="utf-8")
        rows = {
            "tc0201_tenants.v1.csv": [{
                "source_tenant_ref":"src-tenant-1","tenant_id":TENANT,"tenant_slug":"acme","tenant_name":"Acme",
                "tenant_status":"active","generation_epoch":"3","review_status":"APPROVED",
                "evidence_ref":"ev-1","approved_by":"owner-1","approval_ref":"approval-1"}],
            "tc0202_workspaces.v1.csv": [{
                "source_workspace_ref":"src-workspace-1","workspace_id":WORKSPACE,"tenant_id":TENANT,
                "workspace_slug":"sales","workspace_name":"Sales","workspace_status":"active","generation_epoch":"5",
                "review_status":"APPROVED","evidence_ref":"ev-2","approved_by":"owner-1","approval_ref":"approval-2"}],
            "tc0203_users.v1.csv": [{
                "source_user_ref":"src-user-1","user_id":USER,"identity_provider_ref":"idp-1","login":"alice",
                "email":"alice@example.invalid","user_status":"active","review_status":"APPROVED",
                "evidence_ref":"ev-3","approved_by":"owner-1","approval_ref":"approval-3"}],
            "tc0204_memberships.v1.csv": [{
                "source_membership_ref":"src-membership-1","membership_id":MEMBERSHIP,"user_id":USER,
                "scope_type":"WORKSPACE","scope_id":WORKSPACE,"role_code":"workspace_manager",
                "membership_status":"active","scope_generation_epoch":"5","review_status":"APPROVED",
                "evidence_ref":"ev-4","approved_by":"owner-1","approval_ref":"approval-4"}]
        }
        for name, records in rows.items():
            with (self.root / name).open("w", encoding="utf-8", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=HEADERS[name])
                writer.writeheader()
                writer.writerows(records)
        (self.root / "tc0205_relationship_reviews.v1.json").write_text(json.dumps([{
            "review_id":"review-1","relationship_type":"WORKSPACE_TO_TENANT","source_refs":["src-workspace-ambiguous-2"],
            "candidate_target_refs":["tenant-candidate-a","tenant-candidate-b"],
            "reason_codes":["MULTIPLE_CANDIDATES"],"review_status":"PENDING_REVIEW","evidence_refs":["ev-review-1"],
            "reviewer":None,"approval_ref":None,"reviewed_at":None,"notes":"ambiguous fixture"
        }]), encoding="utf-8")

    def tearDown(self):
        self.temp.cleanup()

    def csv_rows(self, name):
        with (self.root / name).open(encoding="utf-8", newline="") as stream:
            return list(csv.DictReader(stream))

    def write_rows(self, name, rows):
        with (self.root / name).open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=HEADERS[name])
            writer.writeheader()
            writer.writerows(rows)

    def test_valid_package_counts_only_approved_records(self):
        result = validator.validate(self.root)
        self.assertEqual(result["approved_tenants"], 1)
        self.assertEqual(result["approved_workspaces"], 1)
        self.assertEqual(result["approved_users"], 1)
        self.assertEqual(result["approved_memberships"], 1)
        self.assertEqual(result["pending_reviews"], 1)

    def test_default_workspace_cannot_be_approved(self):
        rows = self.csv_rows("tc0202_workspaces.v1.csv")
        rows[0]["workspace_slug"] = "default-workspace"
        self.write_rows("tc0202_workspaces.v1.csv", rows)
        with self.assertRaisesRegex(ValueError, "default-workspace cannot be approved"):
            validator.validate(self.root)

    def test_pending_default_workspace_is_quarantined_not_effective(self):
        rows = self.csv_rows("tc0202_workspaces.v1.csv")
        rows[0].update({"workspace_slug":"default-workspace","review_status":"PENDING_REVIEW",
                        "evidence_ref":"","approved_by":"","approval_ref":""})
        self.write_rows("tc0202_workspaces.v1.csv", rows)
        memberships = self.csv_rows("tc0204_memberships.v1.csv")
        memberships[0].update({"review_status":"PENDING_REVIEW","evidence_ref":"","approved_by":"","approval_ref":""})
        self.write_rows("tc0204_memberships.v1.csv", memberships)
        result = validator.validate(self.root)
        self.assertEqual(result["approved_workspaces"], 0)
        self.assertEqual(result["approved_memberships"], 0)

    def test_pending_relationship_review_blocks_approved_source_mapping(self):
        reviews = json.loads((self.root / "tc0205_relationship_reviews.v1.json").read_text())
        reviews[0]["source_refs"] = ["src-workspace-1"]
        (self.root / "tc0205_relationship_reviews.v1.json").write_text(json.dumps(reviews))
        with self.assertRaisesRegex(ValueError, "relationship review blocks approval"):
            validator.validate(self.root)

    def test_platform_membership_uses_manifest_generation_epoch(self):
        rows = self.csv_rows("tc0204_memberships.v1.csv")
        rows[0].update({"scope_type":"PLATFORM","scope_id":"platform","role_code":"platform_auditor","scope_generation_epoch":"7"})
        self.write_rows("tc0204_memberships.v1.csv", rows)
        result = validator.validate(self.root)
        self.assertEqual(result["approved_memberships"], 1)

    def test_default_workspace_alias_with_spaces_is_not_approved(self):
        rows = self.csv_rows("tc0202_workspaces.v1.csv")
        rows[0]["workspace_name"] = "Default Workspace"
        self.write_rows("tc0202_workspaces.v1.csv", rows)
        with self.assertRaisesRegex(ValueError, "default-workspace cannot be approved"):
            validator.validate(self.root)

    def test_pending_row_may_retain_evidence_without_approval(self):
        rows = self.csv_rows("tc0202_workspaces.v1.csv")
        rows[0].update({"review_status":"PENDING_REVIEW","evidence_ref":"source-evidence-7",
                        "approved_by":"","approval_ref":""})
        self.write_rows("tc0202_workspaces.v1.csv", rows)
        memberships = self.csv_rows("tc0204_memberships.v1.csv")
        memberships[0].update({"review_status":"PENDING_REVIEW","evidence_ref":"membership-evidence-7",
                               "approved_by":"","approval_ref":""})
        self.write_rows("tc0204_memberships.v1.csv", memberships)
        result = validator.validate(self.root)
        self.assertEqual(result["approved_workspaces"], 0)

    def test_generation_epoch_mismatch_rejected(self):
        rows = self.csv_rows("tc0204_memberships.v1.csv")
        rows[0]["scope_generation_epoch"] = "4"
        self.write_rows("tc0204_memberships.v1.csv", rows)
        with self.assertRaisesRegex(ValueError, "stale generation epoch"):
            validator.validate(self.root)

    def test_platform_membership_rejects_stale_platform_epoch(self):
        rows = self.csv_rows("tc0204_memberships.v1.csv")
        rows[0].update({"scope_type":"PLATFORM","scope_id":"platform","role_code":"platform_auditor","scope_generation_epoch":"6"})
        self.write_rows("tc0204_memberships.v1.csv", rows)
        with self.assertRaisesRegex(ValueError, "PLATFORM scope_id or generation epoch mismatch"):
            validator.validate(self.root)

    def test_workspace_role_cannot_be_used_at_tenant_scope(self):
        rows = self.csv_rows("tc0204_memberships.v1.csv")
        rows[0].update({"scope_type":"TENANT","scope_id":TENANT,"role_code":"workspace_admin","scope_generation_epoch":"3"})
        self.write_rows("tc0204_memberships.v1.csv", rows)
        with self.assertRaisesRegex(ValueError, "role_code is invalid for TENANT"):
            validator.validate(self.root)

    def test_missing_approval_evidence_rejected(self):
        rows = self.csv_rows("tc0201_tenants.v1.csv")
        rows[0]["approval_ref"] = ""
        self.write_rows("tc0201_tenants.v1.csv", rows)
        with self.assertRaisesRegex(ValueError, "APPROVED row missing"):
            validator.validate(self.root)

    def test_pending_records_do_not_enter_effective_memberships(self):
        rows = self.csv_rows("tc0204_memberships.v1.csv")
        rows[0].update({"review_status":"PENDING_REVIEW","evidence_ref":"","approved_by":"","approval_ref":""})
        self.write_rows("tc0204_memberships.v1.csv", rows)
        result = validator.validate(self.root)
        self.assertEqual(result["approved_memberships"], 0)

    def test_approved_review_item_requires_human_approval(self):
        reviews = json.loads((self.root / "tc0205_relationship_reviews.v1.json").read_text())
        reviews[0].update({"review_status":"APPROVED","reviewer":None,"approval_ref":None,"reviewed_at":None})
        (self.root / "tc0205_relationship_reviews.v1.json").write_text(json.dumps(reviews))
        with self.assertRaisesRegex(ValueError, "requires reviewer"):
            validator.validate(self.root)

    def test_default_relationship_review_cannot_be_approved(self):
        reviews = json.loads((self.root / "tc0205_relationship_reviews.v1.json").read_text())
        reviews[0].update({"reason_codes":["DEFAULT_WORKSPACE"],"review_status":"APPROVED",
                           "reviewer":"owner","approval_ref":"approval","reviewed_at":"2026-01-01T00:00:00Z"})
        (self.root / "tc0205_relationship_reviews.v1.json").write_text(json.dumps(reviews))
        with self.assertRaisesRegex(ValueError, "default-workspace relationship cannot be approved"):
            validator.validate(self.root)

    def test_optional_commercial_extension_validates_owner_approved_free_seed(self):
        manifest = json.loads((self.root / "package.v1.json").read_text())
        manifest["supplemental_files"] = {
            "plan_catalog":"saas_plan_catalog.v1.csv",
            "subscription_seed":"saas_subscription_seed.v1.csv"
        }
        (self.root / "package.v1.json").write_text(json.dumps(manifest), encoding="utf-8")
        with (self.root / "saas_plan_catalog.v1.csv").open("w", encoding="utf-8", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(["plan_code","plan_name","version","status","entitlements_json","owner_decision_ref"])
            writer.writerow(["free","Free","1","published",'{"workspaces.max":1}',"oad03-approved-ref"])
        with (self.root / "saas_subscription_seed.v1.csv").open("w", encoding="utf-8", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(["tenant_id","plan_code","plan_version","period_start","period_end","owner_decision_ref"])
            writer.writerow([TENANT,"free","1","2026-01-01T00:00:00Z","2027-01-01T00:00:00Z","seed-owner-ref"])
        result = validator.validate(self.root)
        self.assertEqual(result["approved_tenants"], 1)

    def test_partial_commercial_extension_is_rejected(self):
        (self.root / "saas_plan_catalog.v1.csv").write_text(
            "plan_code,plan_name,version,status,entitlements_json,owner_decision_ref\nfree,Free,1,published,{},ref\n",
            encoding="utf-8"
        )
        with self.assertRaisesRegex(ValueError, "must declare and supply both plan catalog and subscription seed files"):
            validator.validate(self.root)

    def test_case_insensitive_login_collision_rejected(self):
        rows = self.csv_rows("tc0203_users.v1.csv")
        second = dict(rows[0])
        second.update({"source_user_ref":"src-user-2","user_id":"55555555-5555-4555-8555-555555555555",
                       "login":"ALICE","evidence_ref":"ev-5","approval_ref":"approval-5"})
        self.write_rows("tc0203_users.v1.csv", rows + [second])
        with self.assertRaisesRegex(ValueError, "login collision"):
            validator.validate(self.root)


if __name__ == "__main__":
    unittest.main()
