import re

_BASELINE = re.compile(r"Failed to load resource.*status of (?:401|403|500)|^(?:401|403|500)[ ]")
_CONSOLE = re.compile(r"Failed to load resource.*status of ([0-9]{3}) [(]")
_ALLOWED = {
    ("D", "auth", "first-run-bootstrap-form"): ("503", {
        "/api/collections/conversations", "/api/collections/emails",
        "/api/collections/tg-messages", "/api/collections/documents",
        "/api/collections/tasks", "/api/workspaces", "/api/events",
        "/api/collections/agents", "/api/collections/notifications",
        "/api/company-profile", "/api/collections/onboarding",
        "/api/auth/users", "/api/reference/channels",
    }),
    ("D", "auth", "login-lockout-5-fails"): ("429", {"/api/auth/login"}),
    ("A", "public", "not-found-404"): ("404", {"/no-such-page-000"}),
}

def demote_expected(row):
    if row.get("env") in ("C", "D"):
        row["console"] = [x for x in (row.get("console") or []) if not _BASELINE.search(x)]
        row["failed"] = [x for x in (row.get("failed") or []) if not _BASELINE.match(x)]
    expected = _ALLOWED.get((row.get("env"), row.get("section"), row.get("name")))
    if not expected:
        return
    status, endpoints = expected
    failed = row.get("failed") or []
    status_failures = [x for x in failed if x.startswith(status + " ")]
    expected_failures = [x for x in status_failures if any(x == status + " " + ep for ep in endpoints)]
    row["failed"] = [x for x in failed if x not in expected_failures]
    console = row.get("console") or []
    matching = [x for x in console if (m := _CONSOLE.search(x)) and m.group(1) == status]
    if expected_failures and len(expected_failures) == len(status_failures) and len(matching) == len(expected_failures):
        row["console"] = [x for x in console if x not in matching]
