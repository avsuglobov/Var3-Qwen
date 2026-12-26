import importlib.util
import tempfile
import unittest
from pathlib import Path

MODULE = Path(__file__).resolve().parents[1] / "validate_greenfield.py"
SPEC = importlib.util.spec_from_file_location("tc0201_greenfield_validate", MODULE)
validator = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(validator)
PACKAGE = Path(__file__).resolve().parents[1] / "greenfield"


class GreenfieldBootstrapTests(unittest.TestCase):
    def test_repository_bootstrap_package_is_valid_and_empty(self):
        counts = validator.validate(PACKAGE)
        self.assertTrue(counts)
        self.assertEqual(set(counts.values()), {0})

    def test_import_package_is_not_accepted_as_greenfield(self):
        import json
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp)
            for item in PACKAGE.iterdir():
                if item.is_file():
                    (target / item.name).write_bytes(item.read_bytes())
            manifest = json.loads((target / "package.v1.json").read_text())
            manifest["package_mode"] = "LEGACY_IMPORT"
            (target / "package.v1.json").write_text(json.dumps(manifest))
            with self.assertRaisesRegex(ValueError, "package_mode"):
                validator.validate(target)

    def test_no_data_rows_are_permitted(self):
        self.assertEqual(validator.validate(PACKAGE)["tc0201_tenants.v1.csv"], 0)

    def test_any_synthetic_customer_row_is_rejected(self):
        import shutil
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp)
            shutil.copytree(PACKAGE, target, dirs_exist_ok=True)
            with (target / "tc0201_tenants.v1.csv").open("a") as stream:
                stream.write("fake,11111111-1111-4111-8111-111111111111,fake,Fake,active,1,PENDING_REVIEW,,,,\n")
            with self.assertRaisesRegex(ValueError, "zero data rows"):
                validator.validate(target)

    def test_commercial_plan_cannot_be_published_without_oad03(self):
        import json, shutil
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp)
            shutil.copytree(PACKAGE, target, dirs_exist_ok=True)
            policy = json.loads((target / "bootstrap-policy.v1.json").read_text())
            policy["commercial"]["plan_status"] = "PUBLISHED"
            (target / "bootstrap-policy.v1.json").write_text(json.dumps(policy))
            with self.assertRaisesRegex(ValueError, "not be represented as published"):
                validator.validate(target)


if __name__ == "__main__":
    unittest.main()
