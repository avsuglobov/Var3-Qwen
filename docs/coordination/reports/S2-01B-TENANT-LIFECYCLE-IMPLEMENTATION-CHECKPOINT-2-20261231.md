# S2-01B Tenant Lifecycle — implementation checkpoint 2

**Date:** 2026-12-31  
**Target:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`  
**Latest CORE SHA:** `7dfed6df1ea21e8eb22a7e2f19b0f134935cf1f7`  
**Parent:** `8c6ac1b918f0b488349f7ca0296992fbd529c1ed`  
**Status:** implementation slices published; fresh workflows queued/pending for latest SHA; no overall PASS claimed.

## 1. Hosted runner is the execution environment

The existing `.github/workflows/ci.yml` and `.github/workflows/core-hosted-e2e.yml` are triggered by `push` to CORE branches. The latter explicitly checks out the pushed SHA and provisions isolated PostgreSQL 16/17 service containers. No workflow expansion was required to trigger the current slices; a normal fast-forward commit on the existing CORE branch starts the workflows.

## 2. CORE implementation commits

1. [`cbafc632455ac0aa640734e3ef8421ffc4e1a83b`](https://github.com/avsuglobov/Var3-Qwen/commit/cbafc632455ac0aa640734e3ef8421ffc4e1a83b) — adds executable R8-R4…R8-R10 queue acceptance model and eight F-01–F-03 deterministic tests.
2. [`8c6ac1b918f0b488349f7ca0296992fbd529c1ed`](https://github.com/avsuglobov/Var3-Qwen/commit/8c6ac1b918f0b488349f7ca0296992fbd529c1ed) — prevents duplicate worker observations from inflating bipartite maximum matching; rejects conflicting readiness observations and invalid observation times; adds two regression tests.
3. [`7dfed6df1ea21e8eb22a7e2f19b0f134935cf1f7`](https://github.com/avsuglobov/Var3-Qwen/commit/7dfed6df1ea21e8eb22a7e2f19b0f134935cf1f7) — adds W-3 Workspace mapping `scope_generation_epoch`, enforces generation match in user/public/worker resolution, advances Tenant generation on suspend/close/reactivation, invalidates stale approved mappings to pending review, re-stamps mapping generation only on approval, and re-stamps membership generation on explicit membership update.

Latest source changes are additive and fail-closed. No TC principal schema, cross-database projection, live worker, provider contract or customer-data path was activated.

## 3. Fresh CI evidence by exact SHA

### First implementation SHA `cbafc632455ac0aa640734e3ef8421ffc4e1a83b`

- [CI #2711](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52968161357): overall SUCCESS. Quality job passed; Vitest reported 137 passed / 11 skipped files and 1,544 passed / 78 skipped tests; new model tests 8/8. PG16 Tenant Lifecycle integration 11/11. TXCORE and entitlement projection PG16/17 passed. postgres-tenancy and postgres-reliability jobs were pending at the report checkpoint.
- [CORE hosted E2E #461](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52968161306): all substantive jobs inspected completed successfully, including isolated Tenant PG16/17, Outbox PG16/17, TXCORE PG16/17, real-HTTP Tenant PG16/17 (120/120 each), quality and AST. The final required gate remained queued; the run is therefore not reported as overall PASS.
- Artifacts: [PG16 HTTP](https://api.github.com/repos/avsuglobov/Var3-Qwen/actions/artifacts/18330659008), [PG17 HTTP](https://api.github.com/repos/avsuglobov/Var3-Qwen/actions/artifacts/18330797942), [AST](https://api.github.com/repos/avsuglobov/Var3-Qwen/actions/artifacts/18330929861).

### Second implementation SHA `8c6ac1b918f0b488349f7ca0296992fbd529c1ed`

- [CI #2712](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52971192012): queued at checkpoint.
- [CORE hosted E2E #462](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52971192035): cancelled when the next commit superseded it; it is not evidence of test success.

### Latest implementation SHA `7dfed6df1ea21e8eb22a7e2f19b0f134935cf1f7`

- [CI #2713](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52971530732): queued at checkpoint.
- [CORE hosted E2E #463](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52971530731): pending at checkpoint.
- These are the required fresh runs for the latest source SHA. PG16/PG17 execution and final required gates are not yet confirmed. No result from earlier SHAs is substituted.

## 4. Finding and blocker disposition

- F-01/F-02/F-03 have executable-model corrections and unit tests from commit 1; commit 2 additionally closes a discovered duplicate-worker matching inflation edge case. This is model-level evidence only, not a deployed queue/CDC consumer closure.
- R1–R4 remain OPEN/BLOCKER. The new W-3 generation fence is a partial R1/R3/R4 safeguard, not proof of zero revocation window, cross-database TC deny fencing, complete writer coverage or canonical identity bridge.
- D1–D10 remain pending where owner evidence is required. W-3/TC physical topology remains unverified; TC credential-free principal choice and deployed Outbox/worker/provider inventory remain unresolved.
- AUDIT-008/009 remain OPEN.
- Customer-data admission remains NO-GO. No production/staging/shared DB DDL, migration, backfill, deployment, runtime worker activation or customer data was used.

## 5. Branch integrity

- CORE latest SHA: `7dfed6df1ea21e8eb22a7e2f19b0f134935cf1f7`.
- `main`: `b93751331bd12a7b7e32db38946447afdaf5383e`, unchanged.
- No new branches, PRs or merges.
- `Coordination` contains this evidence checkpoint only; no product code.

**Next gate:** inspect logs and artifacts for both workflows on `7dfed6d...`; fix any failure with a new fast-forward commit and repeat PG16/PG17. Do not close R1–R4 or declare PASS until all applicable technical and independent evidence is present.
