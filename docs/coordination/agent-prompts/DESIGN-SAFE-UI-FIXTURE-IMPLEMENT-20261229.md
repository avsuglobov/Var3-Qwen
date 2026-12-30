# DESIGN — implement SAFE-UI-FIXTURE isolation and unblock public UI browser acceptance

**Owner:** DESIGN / E2E implementation agent  
**Repository:** avsuglobov/Var3-Qwen  
**Target:** PR #168 branch `design/DESIGN-FINDING2-WS-PAY-20261229` (coordinate shared edits with the DESIGN owner).  
**Authorization:** Code, fixture, test, and directly required workflow changes are approved. Start immediately; no additional audit is required.

## Problem
PR #168 has working implementation/unit coverage for WorkspaceSwitcher and public payment setup state, but the PG16/PG17 public UI browser journey remains blocked by SAFE-UI-FIXTURE. The current destructive fixture pattern (notably `TRUNCATE ... CASCADE`) is not safe to run unless the target is proven disposable. The solution is to redesign the fixture lifecycle, not to keep the browser test blocked indefinitely.

## Required implementation
1. Locate the exact UI browser test, fixture bootstrap, and cleanup code responsible for SAFE-UI-FIXTURE. Trace all DB/file mutations and all cleanup paths.
2. Replace shared/global fixture mutation with one isolated fixture per test run:
   - Prefer a unique temporary data directory for file-driver UI tests; or
   - For PostgreSQL tests, create a unique disposable database/schema under the existing job-local PostgreSQL service and attach an ownership marker.
3. Before any destructive operation, positively verify loopback/service identity, expected PG major version, generated database/schema name, owner, run marker, and empty-or-owned state. Fail closed if any field is absent or mismatched.
4. Scope all inserts, updates, deletes, and cleanup to the generated fixture identity. Never truncate unqualified/shared tables or use `CASCADE` on an unverified target.
5. Ensure cleanup runs after success, assertion failure, timeout, and partial fixture creation, but only deletes resources created by the current run. A cleanup error must not hide the original test failure.
6. Make parallel PG16/PG17 runs and repeated retries collision-free. Do not rely on fixed IDs, fixed database names, or shared mutable fixtures.
7. Add tests for rejection of non-disposable targets, unique naming, ownership mismatch, cleanup isolation, partial setup, repeat execution, and concurrent runs.
8. Wire the safe fixture into the existing public UI browser journey; keep all existing behavior assertions and make the previously blocked PG16/PG17 acceptance execute.

## Validation
- Run fixture safety unit tests and the focused UI browser journey locally where possible.
- Run the hosted PG16/PG17 browser acceptance and retain screenshots, traces, and structured reports.
- Demonstrate that an intentionally seeded unrelated record/resource survives setup and cleanup.
- Demonstrate that the generated fixture is removed after both successful and failing test runs.
- Run typecheck, lint, and production build for changed code.
- Report exact head SHA and CI links. A green unrelated CI run is not proof that this browser journey executed.

## Non-negotiable safety
- Never run destructive fixture setup against production, staging, shared, customer, or payment data.
- No broad `TRUNCATE ... CASCADE`, wildcard cleanup, or cleanup based only on a guessed name.
- No real payments and no secret changes.
- Do not weaken or skip browser assertions to get a green workflow.
- No force-push, history rewrite, or merge.

## Completion
Deliver an implementation PR/commit containing the isolated fixture lifecycle, regression tests, and CI wiring; provide PG16/PG17 browser evidence and exact run SHA. If a required workflow edit is denied by GitHub permissions, finish all permitted code/test work and provide the exact remaining diff plus the one required owner action.
