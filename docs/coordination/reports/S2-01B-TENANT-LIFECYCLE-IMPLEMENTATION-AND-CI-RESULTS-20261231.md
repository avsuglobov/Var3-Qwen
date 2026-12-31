# S2-01B Tenant Lifecycle — first implementation and hosted CI checkpoint

**Date:** 2026-12-31  
**CORE target:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`  
**CORE SHA:** `cbafc632455ac0aa640734e3ef8421ffc4e1a83b`  
**Parent CORE SHA:** `b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d`  
**Coordination plan update:** `0457afe71c829c27c2397e53cdce9368cda11b72`  
**Status:** FIRST IMPLEMENTATION SLICE PUBLISHED; EXECUTED JOBS PASS; FINAL WORKFLOW GATES STILL QUEUED AT CHECKPOINT

## 1. Hosted runner correction

The existing workflows are usable execution infrastructure. Both were triggered by the normal commit push and checked out the exact new SHA on GitHub-hosted runners. Job logs confirm Docker service containers `postgres:16-alpine` and `postgres:17-alpine`, Node 22, `npm ci`, migrations and test execution. No workflow expansion was needed for this first slice.

- [CORE hosted E2E #461](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52968161306)
- [CI #2711](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52968161357)

These are fresh runs for `cbafc632455ac0aa640734e3ef8421ffc4e1a83b`, not reused baseline evidence.

## 2. First code commit

Commit: [`cbafc632455ac0aa640734e3ef8421ffc4e1a83b`](https://github.com/avsuglobov/Var3-Qwen/commit/cbafc632455ac0aa640734e3ef8421ffc4e1a83b)

Exactly two files were added:

1. `web/lib/server/tenant-lifecycle-queue-acceptance.ts` — pure executable R8-R4…R8-R10 acceptance model.
2. `web/tests/tenant-lifecycle-queue-acceptance.test.ts` — eight deterministic tests.

The model keeps separate:
- `Q_nonterminal` — distinct nonterminal logical events;
- `Q_queued_unleased` — neutral durable queue state;
- `Q_claimable` — distinct union of events acquirable by the ready cohort;
- `maximumMatching` — worker-to-distinct-event bipartite matching.

It also distinguishes active-time outcomes (ready worker service, genuinely empty queue, lawful valid-lease exhaustion, not-ready, policy/scope exclusion, nonclaimable backlog and invalid/stale lease) and deduplicates CDC/replay/failover observations by stable canonical logical event identity, rejecting missing or conflicting lineage.

**Scope qualification:** this is an executable acceptance/measurement model for F-01/F-02/F-03, not a production Outbox worker, consumer or lifecycle projection. It does not by itself close R1–R4.

## 3. Fresh CI results for this SHA

### 3.1 CI #2711

<badge>Completed quality job — SUCCESS</badge>

Quality job `163997293582`:
- `npm ci` — success.
- TC-0201..TC-0205 synthetic validator acceptance — success.
- `npm run typecheck` — success.
- `npm run lint` — success.
- Vitest all suites — success: **137 passed / 11 skipped test files; 1,544 passed / 78 skipped tests**.
- New `tenant-lifecycle-queue-acceptance.test.ts` — **8/8 passed**.
- `npm run check:colors` — success.
- `eval:ai --dry-run` — success.
- Production build — success.

Live PostgreSQL jobs that completed:
- Tenant Lifecycle integration on PostgreSQL 16 — **11/11 passed**.
- TXCORE cluster isolation/integration — PostgreSQL 16 and 17 both success.
- W-4 entitlement Outbox/projection — PostgreSQL 16 and 17 both success.
- SaaS AI credit runtime, schema bootstrap, TAC keys, migration concurrency, SaaS foundation and SaaS commercial runtime jobs — success.

At report time, the remaining `postgres-tenancy` and `postgres-reliability` jobs were still queued. Therefore **CI workflow #2711 overall is not declared PASS** yet.

### 3.2 CORE hosted E2E #461

All ten substantive jobs completed successfully:
- Tenant acceptance isolated PostgreSQL 16 — success.
- Tenant acceptance isolated PostgreSQL 17 — success.
- Typecheck/lint/color checks/production build/full REST API E2E — success.
- TXCORE cluster-mutating integration PostgreSQL 16 — success.
- TXCORE cluster-mutating integration PostgreSQL 17 — success.
- Durable outbound Outbox acceptance PostgreSQL 16 — success.
- Durable outbound Outbox acceptance PostgreSQL 17 — success.
- Real-HTTP two-Tenant acceptance PostgreSQL 16 — **120/120 checks, 0 failures**.
- Real-HTTP two-Tenant acceptance PostgreSQL 17 — **120/120 checks, 0 failures**.
- TypeScript Compiler API AST/call graph audit — success.

The workflow's final `Required CORE gate (no skipped mandatory jobs)` was still queued at the checkpoint. Thus all executed substantive jobs are green, but **CORE hosted E2E #461 overall is not declared PASS until the required gate completes**.

### 3.3 Logs and artifacts

- [CORE hosted E2E #461 logs](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52968161306)
- [CI #2711 logs](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52968161357)
- [Tenant HTTP PostgreSQL 16 artifact](https://api.github.com/repos/avsuglobov/Var3-Qwen/actions/artifacts/18330659008) — `tenant-http-pg16-cbafc632455ac0aa640734e3ef8421ffc4e1a83b`, SHA-256 `72f95406e9d7af7e9ae939a7b94c2282759d4fe64f9fe2708baec240450152df`.
- [Tenant HTTP PostgreSQL 17 artifact](https://api.github.com/repos/avsuglobov/Var3-Qwen/actions/artifacts/18330797942) — `tenant-http-pg17-cbafc632455ac0aa640734e3ef8421ffc4e1a83b`, SHA-256 `b5d347f222a1c4b2ed0c1f2b7277a90ffa4234649309c03c88cca7120a2ee74e`.
- [CORE AST artifact](https://api.github.com/repos/avsuglobov/Var3-Qwen/actions/artifacts/18330929861) — `core-ast-cbafc632455ac0aa640734e3ef8421ffc4e1a83b`, SHA-256 `46a7b0d48df1b5adedf2c9931c6ef9632afae884557c4aaf4cd19aa8c80dd7b9`.

The Outbox PG16 logs include Vitest child-process SIGKILL warnings for the child integration file, followed by successful child-test reruns and **13/13 Outbox tests passed**. The job itself completed successfully; retain the warning in the evidence record rather than hiding it.

## 4. F-01–F-03 disposition

| Finding | Executable correction in this commit | Test evidence | Production closure |
|---|---|---|---|
| F-01 HIGH | Neutral `queued_unleased` partition separated from cohort `Q_claimable`; matching computed separately | 2 targeted tests passed | Not applicable to a production queue yet; full R8 measurement closure still requires independent audit |
| F-02 HIGH | Explicit active-time dispositions; policy/scope exclusion and stale leases cannot be lawful pauses | 3 targeted tests passed | Not closed for a deployed worker; acceptance model only |
| F-03 MEDIUM | Stable `logicalEventId`, source lineage collision detection, immutable payload check and cross-epoch deduplication | 3 targeted tests passed | Not closed for real CDC/Outbox consumer until producer/consumer lineage contract and replay tests exist |

No finding is represented as a proven production defect. The three spec/measurement corrections are now executable and tested, but production integration and independent verification remain.

## 5. Residual blockers and external decisions

- R1–R4 remain **OPEN / BLOCKER**.
- D1–D10 remain **10 PENDING / 0 APPROVED / 0 REJECTED / 0 NEEDS-REVISION**. No owner decision is inferred from this implementation request.
- Physical W-3/TC topology remains **UNVERIFIED**.
- AUDIT-008/009 remain **OPEN**.
- Customer-data admission remains **NO-GO**.
- No production/staging/shared database DDL, migration, backfill, runtime activation, worker deployment or customer-data use was performed.
- No SQL/DDL/migration or runtime code was changed in this first commit.
- No per-customer manual approval has been introduced; unresolved decisions concern platform-level contracts only.

The next safe engineering slices must address W-3 generation/fencing and all legacy writer paths, source-side lifecycle durability and TC projection compatibility. TC principal schema/identity mapping and TC Outbox contract changes remain blocked where D1–D7 evidence is mandatory. Revocation success must not be claimed until a durable TC deny-fence path is implemented and tested.

## 6. Branch integrity

- CORE target now at `cbafc632455ac0aa640734e3ef8421ffc4e1a83b`.
- `main` remains `b93751331bd12a7b7e32db38946447afdaf5383e`; unchanged.
- `Coordination` report/plan documentation only.
- No new branches, no PRs, no merge/rebase/cherry-pick/force-push.
- No customer data admitted.

**Conclusion:** the hosted runner is the correct execution environment and has successfully checked out and tested the first code commit. The first F-01–F-03 executable model slice is published and its unit/quality checks pass. The overall workflows still have queued final gates at this checkpoint, and R1–R4 remain open. No broader PASS or release-readiness claim is made.
