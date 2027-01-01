import json
import tempfile
import unittest
from pathlib import Path

from provision_w3_tc_workspace_principals import load_manifest


TENANT = "11111111-1111-4111-8111-111111111111"
WORKSPACE = "22222222-2222-4222-8222-222222222222"
PRINCIPAL = "33333333-3333-4333-8333-333333333333"
USER = "44444444-4444-4444-8444-444444444444"


def manifest():
    return {
        "contract_id": "aiws.w3-tc-worker-provisioning",
        "contract_version": "1.0.0",
        "mappings": [{
            "source_tenant_id": TENANT,
            "source_workspace_id": "legacy-workspace-01",
            "source_generation_epoch": 1,
            "target_tenant_id": TENANT,
            "target_workspace_id": WORKSPACE,
            "evidence_ref": "evidence:workspace",
            "approved_by": "owner",
            "approval_ref": "approval:workspace",
        }],
        "users": [{
            "source_user_id": "legacy-user-01",
            "target_user_id": USER,
            "evidence_ref": "evidence:user",
            "approved_by": "identity-owner",
            "approval_ref": "approval:user",
        }],
        "principals": [{
            "principal_id": PRINCIPAL,
            "source_tenant_id": TENANT,
            "source_workspace_id": "legacy-workspace-01",
            "target_tenant_id": TENANT,
            "target_workspace_id": WORKSPACE,
            "principal_type": "worker",
            "tac_key_id": "tac-202701-inbound-worker-1",
            "expires_at": "2027-02-01T00:00:00Z",
            "evidence_ref": "evidence:worker",
            "approved_by": "security-owner",
            "approval_ref": "approval:worker",
        }],
    }


class ProvisioningManifestTests(unittest.TestCase):
    def validate(self, data):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "manifest.json"
            path.write_text(json.dumps(data), encoding="utf-8")
            return load_manifest(path)

    def test_accepts_explicit_approved_workspace_user_and_worker_records(self):
        mappings, principals = self.validate(manifest())
        self.assertEqual(len(mappings), 1)
        self.assertEqual(len(principals), 1)

    def test_rejects_default_workspace(self):
        data = manifest()
        data["mappings"][0]["source_workspace_id"] = "default"
        data["principals"][0]["source_workspace_id"] = "default"
        with self.assertRaisesRegex(ValueError, "default/system Workspace"):
            self.validate(data)

    def test_rejects_cross_tenant_principal_target(self):
        data = manifest()
        data["principals"][0]["target_tenant_id"] = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        with self.assertRaisesRegex(ValueError, "target scope does not match"):
            self.validate(data)

    def test_rejects_wrong_dedicated_key_namespace(self):
        data = manifest()
        data["principals"][0]["tac_key_id"] = "tac-202701-outbox-worker-1"
        with self.assertRaisesRegex(ValueError, "outside the dedicated worker namespace"):
            self.validate(data)

    def test_rejects_duplicate_target_workspace(self):
        data = manifest()
        second = dict(data["mappings"][0])
        second["source_workspace_id"] = "legacy-workspace-02"
        data["mappings"].append(second)
        with self.assertRaisesRegex(ValueError, "duplicate source mapping or target Workspace"):
            self.validate(data)

    def test_rejects_inconsistent_tenant_crosswalk(self):
        data = manifest()
        second = dict(data["mappings"][0])
        second["source_workspace_id"] = "legacy-workspace-02"
        second["target_tenant_id"] = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        second["target_workspace_id"] = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
        data["mappings"].append(second)
        with self.assertRaisesRegex(ValueError, "one-to-one and consistent"):
            self.validate(data)

    def test_rejects_principal_without_source_mapping(self):
        data = manifest()
        data["principals"][0]["source_workspace_id"] = "unmapped-workspace"
        with self.assertRaisesRegex(ValueError, "no approved Workspace mapping"):
            self.validate(data)


if __name__ == "__main__":
    unittest.main()
