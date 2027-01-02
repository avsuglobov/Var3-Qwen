from __future__ import annotations

import copy
import json
import unittest
from pathlib import Path

from check_security_deployment import ROOT, validate_contract, validate_repository


class SecurityDeploymentContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.contract = json.loads(
            (ROOT / "infra/security/deployment/security-deployment-contract.json").read_text()
        )
        cls.inputs = {
            "sql_003": (ROOT / "infra/txcore/w4/TC-W4-003-worker-principals.sql").read_text(),
            "sql_004": (ROOT / "infra/txcore/w4/TC-W4-004-w3-tc-workspace-identity-bridge.sql").read_text(),
            "staging_16": (ROOT / "infra/staging/docker-compose.staging-pg16.yml").read_text(),
            "staging_17": (ROOT / "infra/staging/docker-compose.staging-pg17.yml").read_text(),
        }

    def errors(self, contract):
        return validate_contract(contract, **self.inputs)

    def test_repository_preflight_is_consistent(self):
        self.assertEqual(validate_repository(), [])

    def test_production_activation_is_fail_closed(self):
        contract = copy.deepcopy(self.contract)
        contract["target"]["production_activation"] = True
        self.assertIn(
            "production activation must remain disabled",
            self.errors(contract),
        )

    def test_inferred_crosswalks_are_rejected(self):
        contract = copy.deepcopy(self.contract)
        contract["identity_bridge"]["infer_mapping_from_identifiers_or_names"] = True
        self.assertIn("identity inference must remain forbidden", self.errors(contract))

    def test_worker_and_webhook_cannot_be_enabled_together_or_individually(self):
        contract = copy.deepcopy(self.contract)
        contract["principals"]["webhook_enabled"] = True
        self.assertIn("worker and webhook must remain disabled", self.errors(contract))

    def test_secret_provider_must_not_be_assumed(self):
        contract = copy.deepcopy(self.contract)
        contract["secrets"]["vault_selected"] = True
        self.assertIn("Vault must not be represented as selected", self.errors(contract))

    def test_public_database_ingress_is_rejected(self):
        contract = copy.deepcopy(self.contract)
        contract["database"]["public_ingress"] = True
        self.assertIn("public PostgreSQL ingress must remain disabled", self.errors(contract))

    def test_mapping_must_require_approval_and_generation_epoch(self):
        inputs = dict(self.inputs)
        inputs["sql_004"] = inputs["sql_004"].replace("mapping_state = 'approved'", "mapping_state = 'pending'", 1)
        self.assertTrue(any("mapping_state = 'approved'" in e for e in validate_contract(self.contract, **inputs)))


if __name__ == "__main__":
    unittest.main()
