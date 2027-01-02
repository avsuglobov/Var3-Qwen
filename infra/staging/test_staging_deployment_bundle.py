from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parent


class StagingDeploymentBundleTests(unittest.TestCase):
    def read(self, name):
        return (ROOT / name).read_text()

    def test_pg16_and_pg17_are_separate_and_loopback_only(self):
        for version, port in ((16, 54326), (17, 54327)):
            text = self.read(f"docker-compose.staging-pg{version}.yml")
            self.assertIn(f"image: postgres:{version}-alpine", text)
            self.assertIn(f'"127.0.0.1:{port}:5432"', text)
            self.assertIn(f"POSTGRES_PASSWORD: ${{STAGE{version}_PG_PASSWORD:?", text)
            self.assertNotIn("0.0.0.0:", text)
            self.assertIn("./volumes/stage", text)
            self.assertIn("healthcheck:", text)

    def test_compose_projects_and_credentials_are_distinct(self):
        pg16 = self.read("docker-compose.staging-pg16.yml")
        pg17 = self.read("docker-compose.staging-pg17.yml")
        for marker in ("aiws-w01-staging16", "aiws_stage16", "STAGE16_PG_PASSWORD"):
            self.assertIn(marker, pg16)
            self.assertNotIn(marker, pg17)
        for marker in ("aiws-w01-staging17", "aiws_stage17", "STAGE17_PG_PASSWORD"):
            self.assertIn(marker, pg17)
            self.assertNotIn(marker, pg16)

    def test_wrapper_is_explicit_and_never_destroys_volumes(self):
        script = self.read("deploy-staging-db.sh")
        self.assertIn("validate|up|status|down", script)
        self.assertIn("config --quiet", script)
        self.assertIn("at least 32 characters", script)
        self.assertNotIn("down -v", script)
        self.assertIn('up -d', script)
        self.assertIn('docker compose', script)
        self.assertNotIn('migrate', script.lower())
        self.assertNotIn('psql ', script)

    def test_bundle_does_not_claim_production_provisioning(self):
        doc = " ".join(self.read("STAGING-DEPLOYMENT-BUNDLE.md").lower().split())
        for phrase in ("does not apply migrations", "does not run sql migrations",
                       "create principals", "loopback only"):
            self.assertIn(phrase, doc)


if __name__ == "__main__":
    unittest.main()
