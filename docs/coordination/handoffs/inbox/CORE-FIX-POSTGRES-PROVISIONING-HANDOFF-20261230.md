# CORE-FIX-POSTGRES-PROVISIONING-20261230 — handoff

**Status:** IMPLEMENTED / CROSS-WORKFLOW HARNESS FIX COMMITTED / HOSTED VALIDATION PENDING  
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
- Initial implementation HEAD: `4a1ebee2992dc6dfd1a87ba642b62900e91abe09`.
- Current exact HEAD: `3a6e127529acc7c11c2c895699415b4906f82b8f`.
- Changed files:
  - `.github/workflows/core-hosted-e2e.yml`
  - `.github/workflows/ci.yml`
  - `.github/workflows/w01-migrations.yml`
  - `.github/workflows/w4-txcore-postgres.yml`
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
- Corrected `web/package.json` `@types/better-sqlite3` from unavailable `^9.6.1` to lockfile/main-compatible `^9.6.0` after exact-head Actions logs showed `npm ci` failed with `ETARGET` before any integration job ran.
- Extended the provisioner allowlists to all legitimate existing harness callers: `postgres-safe-harness`, `migrations`, `txcore-postgres` plus the CORE jobs, and their explicitly enumerated suites.
- Updated CI, W-0.1 and W-4 PostgreSQL service definitions to use per-run/attempt/matrix credentials and pass `PG_HARNESS_EXPECTED_PG` plus `PG_HARNESS_EXPECTED_ADMIN_PASSWORD`. This fixes the observed fail-closed rejection in existing jobs without relaxing target checks.
- Added regression coverage for all approved job/suite pairs and asserts every calling workflow passes the expected matrix and scoped password.

## Validation

- Local test execution: NOT RUN in this session (no exact checkout/runtime available in the container).
- Initial exact-head run [52658537243](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52658537243) exposed `npm ci` failure: `ETARGET No matching version found for @types/better-sqlite3@^9.6.1`; provisioning and live suites were consequently skipped.
- After correcting the package range, related workflows exposed that existing CI/W-0.1/W-4 callers were missing the new job/suite allowlist entries and expected service identity variables. Exact W-4 job log confirmed refusal at `validateProvisioningTarget` for job `txcore-postgres` / suite `tenant-lifecycle`.
- Added caller allowlists, scoped service passwords and expected-major/password env to all four workflows using the canonical provisioner.
- Regression tests: committed; hosted execution pending.
- Initial CORE hosted workflow: [52658537243](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52658537243) — failed at `npm ci` due unavailable type package; no provisioning tests ran.
- Follow-up CORE hosted workflow on intermediate head: [52660726421](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52660726421) — queued; superseded by subsequent cross-workflow fixes.
- Latest exact-head CORE hosted PR run: [52661125192](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52661125192) — QUEUED / runner pending.
- Latest exact-head CI PR run: [52661125229](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52661125229) — QUEUED.
- Latest exact-head W-0.1 PG16/17 PR run: [52661125301](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52661125301) — QUEUED.
- Latest exact-head W-4 TC/TX PG16/17 PR run: [52661125179](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52661125179) — QUEUED.
- Latest exact-head CI push run: [52661119768](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52661119768) — QUEUED (duplicate push event; PR runs are the acceptance evidence).
- Previous intermediate CI/W-4/W-0.1 runs are diagnostic only and must not be used as evidence for the latest HEAD.
- No PG16/PG17 PASS is claimed. Must inspect the exact-head CORE job logs and confirm both `Tenant acceptance isolated PostgreSQL 16/17` and `TXCORE cluster-mutating integration PostgreSQL 16/17` actually provision and execute, then verify the required CORE gate success.
- The previous failure on PR #168 remains applicable to its old head until the repair is integrated; PR #168 was not changed and PR #172 has not been merged.

## Safety and remaining work

- No production, staging, shared or customer database was targeted.
- No tenant-isolation assertion was weakened.
- No force-push, history rewrite, merge, or changes to PR #168.
- PR #172 remains draft and unmerged.
- Next: inspect run `52661119768` and obtain CORE hosted, W-0.1 and W-4 runs on latest HEAD `3a6e127529acc7c11c2c895699415b4906f82b8f`. Confirm `npm ci`, provisioning regression tests, all live Tenant/TXCORE suites on PG16/17 and required CORE gate actually pass. Fix any concrete failures without weakening guards, then update this handoff with final exact-SHA evidence.
