# CORE Real-HTTP Tenant Acceptance — implementation handoff

**Task:** CORE-REAL-HTTP-TENANT-ACCEPTANCE-20261229  
**Status:** IMPLEMENTED / GATE CHECKOUT FIX COMMITTED / HOSTED VALIDATION PENDING  
**Role:** CORE  
**Repository:** avsuglobov/Var3-Qwen

## Start baseline
- Coordination HEAD: `a47ed5fc87bec9c56e891297ecbddd3326ecfc62`
- main HEAD: `c15ca8b6ab5675f7aba7fd9c8c42bfd10a545c48`
- Task branch: `core/CORE-REAL-HTTP-TENANT-ACCEPTANCE-20261229`
- Initial implementation HEAD: `54db7af7c2b22a37d134eb80711b8b1a2fb3e81b`
- Gate checkout fix HEAD: `9397158ac91dde97f522118d9feddaff7e4599eb`
- Base comparison: 8 commits ahead / 0 behind; merge base is exact main HEAD.
- PR: [#171 — CORE: enable Real-HTTP Tenant acceptance on active refs](https://github.com/avsuglobov/Var3-Qwen/pull/171), OPEN / DRAFT / UNMERGED.

## Implemented
1. Workflow triggers now include pushes to `main` and `core/**`, and PRs targeting `main` or `core/**`.
2. HTTP job runs on eligible pushes and same-repository CORE PRs. PR context uses `GITHUB_BASE_REF` / `GITHUB_HEAD_REF` and `refs/pull/<n>/merge` semantics rather than comparing the merge ref to a branch name.
3. Required gate requires `success` on acceptance events and explicitly requires `skipped` on non-acceptance events. A shared assertion is unit-tested against skipped, cancelled, failed and neutral outcomes.
4. Safety helper validates event/ref, base/head refs, repository identity, job ID, run ID/attempt and matrix PG major.
5. PostgreSQL service password is scoped to run ID + attempt + matrix major; both explicit `TEST_DATABASE_URL` and `DATABASE_URL` are configured. Runtime identity checks enforce loopback host, port, DB/user/owner, fresh server, empty initial DB and exact PG16/17 matrix version.
6. Existing generated disposable database lifecycle, production `next start`, TCP/HTTP requests, adversarial assertions, artifact output and cleanup remain in place.
7. Regression tests cover accepted push/PR contexts; unrelated refs/events/PRs; foreign repositories; missing context; remote/wrong database/user/password/port; wrong matrix major; non-empty/stale/non-disposable identity; and required-gate result policy. Test run identity is synthetic, not copied from historical runs.

## Changed files
- `.github/workflows/core-hosted-e2e.yml`
- `web/e2e/lib/tenant-http-db-safety.mjs`
- `web/e2e/lib/tenant-http-db-safety.test.mjs`
- `web/e2e/tenant-http.check.mjs`

## Follow-up CI diagnosis and fix
- Initial PR hosted run [52552225124](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52552225124): AST, Tenant PG16/17, TXCORE PG16/17, full quality and Real-HTTP PG16/17 all succeeded; only `required-gate` failed.
- Gate log confirmed all required results were `success` and `HTTP_REQUIRED=true`, but the Node assertion could not import `web/e2e/lib/tenant-http-db-safety.mjs` because the gate job had no checkout step.
- Fixed by adding `actions/checkout@v5` to `required-gate`, pinned to PR head SHA (or `github.sha` on push). No gate policy or acceptance assertions were weakened.
- Fix commit: `9397158ac91dde97f522118d9feddaff7e4599eb` on the existing task branch.

## Validation status on exact task HEAD
- Safety-helper unit suite: NOT RUN locally (container could not resolve github.com for clone); hosted `npm run e2e:tenant-http` is queued and includes the unit suite.
- Real HTTP PG16: NOT RUN / hosted run pending.
- Real HTTP PG17: NOT RUN / hosted run pending.
- Initial PR CORE hosted workflow: [52552225124](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52552225124) — matrix jobs succeeded; required gate failed due to missing checkout (fixed in follow-up commit).
- Follow-up push CORE hosted workflow on fix commit: [52660842342](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52660842342) — QUEUED at handoff update.
- New exact-head PG16/PG17 PASS and gate PASS are NOT YET established; inspect run `52660842342` and evidence artifacts.
- No PG16/PG17 PASS is claimed until the jobs execute and artifact JSON is inspected for all checks and `passed === checks.length`.

## Safety and scope
- No production/shared/staging database is targeted.
- No destructive-operation guard was removed or weakened.
- No force-push, history rewrite, merge, or main write performed.
- PR remains draft and unmerged.
- No SaaS customer-data admission or production-readiness conclusion is implied.

## Next step
Inspect run `52660842342` on exact HEAD `9397158ac91dde97f522118d9feddaff7e4599eb`. Confirm the gate passes after checkout, both HTTP matrix jobs execute with all evidence checks passing, and artifacts contain `passed === checks.length`. If any further failure occurs, fix only within this task scope, rerun on a new exact SHA, then update this handoff and PR description.
