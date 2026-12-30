# CORE-FIX-POSTGRES-PROVISIONING-20261230 — handoff

**Status:** IMPLEMENTED / HOSTED VALIDATION PENDING  
**Role:** CORE  
**Repository:** avsuglobov/Var3-Qwen  
**Task prompt:** [CORE-FIX-POSTGRES-PROVISIONING-20261230](https://github.com/avsuglobov/Var3-Qwen/blob/coordination/NEXT-DESIGN-HTTP-20261229/docs/coordination/agent-prompts/CORE-FIX-POSTGRES-PROVISIONING-20261230.md)

## Start baseline

- Live Coordination HEAD before work: `f02e2ab50f94e32d08081844b53c8a93ab810221`.
- Live main HEAD: `c15ca8b6ab5675f7aba7fd9c8c42bfd10a545c48`.
- Task branch created from exact main HEAD: `core/CORE-FIX-POSTGRES-PROVISIONING-20261230`.
- PR #168: OPEN / DRAFT; head at inspection `72704e7caf77fe6f847d8a35a7fa51ef3ab5f969`; not modified.
- Confirmed failure run: [52552941295](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52552941295), failing source SHA `02d2458d0b6f9f51949105a8e0edad4f4f7b6b5e).

## Evidence and diagnosis

The failing Tenant PG16/PG17 and TXCORE PG17 job logs invoke `node scripts/provision-postgres-test.mjs` from `web/`, then fail with Node `MODULE_NOT_FOUND` for `web/scripts/provision-postgres-test.mjs`. The Tenant live integration step is skipped after provisioning fails, and the required CORE gate fails.

The current main tree already contains the canonical entrypoint at `web/scripts/provision-postgres-test.mjs`; the failing PR #168 branch was based on an older main snapshot and did not contain it. The repair therefore uses a fresh CORE branch based on live main and adds regression coverage/stronger provisioning validation without changing the DESIGN-owned PR #168 branch.

## Implementation

- Branch: `core/CORE-FIX-POSTGRES-PROVISIONING-20261230`.
- PR: [#172 — CORE: restore fail-closed PostgreSQL provisioning on PG16/17](https://github.com/avsuglobov/Var3-Qwen/pull/172), OPEN / DRAFT / NOT MERGED.
- Current exact HEAD: `4a1ebee2992dc6dfd1a87ba642b62900e91abe09`.
- Changed files:
  - `.github/workflows/core-hosted-e2e.yml`
  - `web/package.json`
  - `web/scripts/provision-postgres-test.mjs`
  - `web/scripts/postgres-provisioning-safety.mjs` (new)
  - `web/scripts/provision-postgres-test.test.mjs` (new)

Changes:
- Retained the canonical workflow entrypoint and assert it resolves at the exact workflow path.
- Added regression tests executed in both PostgreSQL jobs before provisioning.
- Restrict provisioning to approved GitHub repository/job/run identity, allowlisted suites, authenticated loopback host, port 5432, database `postgres`, postgres admin role and exact job-scoped service password.
- Require expected PostgreSQL major 16 or 17 and verify the live server major before database/role creation.
- Verify that the new database contains exactly one `aiws_test_harness.ownership` marker row before exporting environment credentials.
- Bind service password to run ID, attempt and matrix major; preserve the existing migration and live integration command order.

## Validation

- Local test execution: NOT RUN in this session (no exact checkout/runtime available in the container).
- Regression tests: committed; hosted execution pending.
- CORE hosted workflow exact-head PR run: [52658537243](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52658537243), event `pull_request`, head `4a1ebee2992dc6dfd1a87ba642b62900e91abe09`, status PENDING at handoff.
- Related exact-head CI: [52658537170](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52658537170), pending.
- Related W-4 PG16/17: [52658537263](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52658537263), pending.
- Related W-0.1 migrations PG16/17: [52658537228](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52658537228), pending.
- No PG16/PG17 PASS is claimed. Must inspect the exact-head CORE job logs and confirm both `Tenant acceptance isolated PostgreSQL 16/17` and `TXCORE cluster-mutating integration PostgreSQL 16/17` actually provision and execute, then verify the required CORE gate success.
- The previous failure on PR #168 remains applicable to its old head until the repair is integrated; PR #168 was not changed and PR #172 has not been merged.

## Safety and remaining work

- No production, staging, shared or customer database was targeted.
- No tenant-isolation assertion was weakened.
- No force-push, history rewrite, merge, or changes to PR #168.
- PR #172 remains draft and unmerged.
- Next: wait for run 52658537243 to start/complete; inspect PG16/PG17 provisioning and integration logs plus gate; fix concrete failures without weakening guards; update this handoff with final exact-SHA evidence.
