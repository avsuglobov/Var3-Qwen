import unittest
from audit_post_rules import demote_expected

class ClassificationTests(unittest.TestCase):
    def make(self, env, section, name, status, endpoint, count=1):
        return {"env":env,"section":section,"name":name,
                "failed":[f"{status} {endpoint}"]*count,
                "console":[f"error: Failed to load resource: the server responded with a status of {status} (Expected)"]*count}

    def test_bootstrap_503_allowlist_and_unexpected_endpoint(self):
        r=self.make("D","auth","first-run-bootstrap-form","503","/api/collections/onboarding")
        r["failed"].append("503 /api/unreviewed")
        r["console"].append(r["console"][0])
        demote_expected(r)
        self.assertEqual(r["failed"],["503 /api/unreviewed"])
        self.assertEqual(len(r["console"]),2)

    def test_all_bootstrap_endpoints_demoted_only_when_console_counts_match(self):
        eps=["/api/collections/conversations","/api/collections/emails","/api/collections/tg-messages",
             "/api/collections/documents","/api/collections/tasks","/api/workspaces","/api/events",
             "/api/collections/agents","/api/collections/notifications","/api/company-profile",
             "/api/collections/onboarding","/api/auth/users","/api/reference/channels"]
        r={"env":"D","section":"auth","name":"first-run-bootstrap-form",
           "failed":["503 "+e for e in eps],
           "console":["error: Failed to load resource: the server responded with a status of 503 (Expected)" for _ in eps]}
        demote_expected(r)
        self.assertEqual(r["failed"],[])
        self.assertEqual(r["console"],[])

    def test_429_only_for_login_lockout(self):
        r=self.make("D","auth","login-lockout-5-fails","429","/api/auth/login")
        demote_expected(r)
        self.assertEqual((r["failed"],r["console"]),([],[]))
        other=self.make("D","auth","login-form","429","/api/auth/login")
        demote_expected(other)
        self.assertTrue(other["failed"] and other["console"])

    def test_404_only_for_deliberate_not_found_route(self):
        r=self.make("A","public","not-found-404","404","/no-such-page-000")
        demote_expected(r)
        self.assertEqual((r["failed"],r["console"]),([],[]))
        other=self.make("A","public","home","404","/api/missing")
        demote_expected(other)
        self.assertTrue(other["failed"] and other["console"])

    def test_unexpected_503_remains(self):
        r=self.make("D","auth","first-run-bootstrap-form","503","/api/unreviewed")
        demote_expected(r)
        self.assertTrue(r["failed"] and r["console"])

    def test_existing_mock_filter_remains(self):
        r=self.make("C","agents","agents","500","/api/agents")
        r["failed"].append("403 /api/private")
        demote_expected(r)
        self.assertEqual((r["failed"],r["console"]),([],[]))

if __name__ == "__main__":
    unittest.main()
