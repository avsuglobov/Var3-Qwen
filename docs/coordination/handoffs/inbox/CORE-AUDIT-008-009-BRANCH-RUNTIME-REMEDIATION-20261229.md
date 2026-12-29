# CORE Agent — AUDIT-008/009 branch remediation and hosted runtime handoff

**Date:** 2026-12-29  
**Repository:** `avsuglobov/Var3-Qwen`  
**Role:** CORE remediation / verification  
**Immutable baseline:** `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`  
**Live main at close:** `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` (unchanged)  
**Task branch:** `core/CORE-GHA-E2E-20261228`  
**Task branch HEAD at close:** `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`  
**Coordination HEAD before this handoff:** `6ff7c7c46d9c83b816e3a5e2d97555000712a2ec`  
**Scope:** AUDIT-008/009 Tenant isolation and API-key membership remediation, safe disposable PostgreSQL HTTP harness, exact-SHA hosted verification. No merge/deploy/production migration.

## 1. Executive result

- **Remediation branch:** six commits ahead of immutable main; compare reports ahead 6 / behind 0.
- **Dedicated CORE hosted gate on final branch SHA:** PASS, 7/7 jobs.
- **Generic CI on final branch SHA:** PASS, 4/4 jobs.
- **PostgreSQL 16:** Tenant suite PASS (141 files / 1,539 tests); real-HTTP acceptance PASS (72/72); harness safety unit tests PASS (5/5).
- **PostgreSQL 17:** Tenant suite PASS (141 files / 1,539 tests); real-HTTP acceptance PASS (72/72); harness safety unit tests PASS (5/5).
- **AST/compiler API audit:** PASS for compilation/import resolution and relevant Tenant call graph; 0 compiler diagnostics, 0 unresolved imports, 220 unresolved call edges remain elsewhere in the repository. The relevant auth guards, tenant resolver and API-key route have no unresolved call edges per generated AST report.
- **Harness safety:** PASS for the implemented workflow identity checks and generated disposable-database lifecycle. The previous broad `TRUNCATE ... CASCADE` path has been removed; fixtures run in a fresh generated database created from `template0`, then that database is dropped.
- **Baseline main:** dedicated Tenant HTTP/SQL and AST evidence remain BLOCKED/NOT RUN on the immutable main SHA. Remediation PASS is not baseline PASS.
- **Independent second-person review:** NOT PERFORMED.
- **Production/customer-data admission:** NO-GO pending independent review and owner acceptance. No merge performed.

## 2. Start gate and ref verification

At start/close:
- live `main`: `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`.
- live CORE branch: `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`.
- GitHub compare `3efbb84e...3e3db838...` and final compare `3efbb84e...b9bb3fc...`: CORE branch is based directly on baseline main; final compare reports **6 commits ahead, 0 behind**.
- live `Coordination` before publication: `6ff7c7c46d9c83b816e3a5e2d97555000712a2ec`.
- Read current `AGENTS.md`, `docs/coordination/AGENT_MANDATORY_GATE.md`, current Coordination roadmap, next steps, branch sync matrix, README, workstreams, handoff register, decisions, blockers, integration status/contracts, baseline, migration register, prior CORE handoff and branch workflow.
- Existing workflow `.github/workflows/core-hosted-e2e.yml` is active. Its push trigger includes `core/CORE-GHA-E2E-20261228`; its definition, triggers, secrets and permissions were not changed.
- No work on main, DESIGN branch or PR #137. No merge, deployment, production migration, customer-data test or shared/staging database operation.

## 3. Remediation commits

All six commits are on `core/CORE-GHA-E2E-20261228`, in this order:

1. [`93e8019355fce116f4753b1877bf4d41433f6638`](https://github.com/avsuglobov/Var3-Qwen/commit/93e8019355fce116f4753b1877bf4d41433f6638) — `test(core): isolate tenant HTTP fixtures in verified disposable database`. Added `web/e2e/lib/tenant-http-db-safety.mjs` and `tenant-http-db-safety.test.mjs`; changed HTTP harness to require an exact approved test service URL and generated isolated DB.
2. [`be1c7033afd68d55ecadab0cf5cfac035555cb6b`](https://github.com/avsuglobov/Var3-Qwen/commit/be1c7033afd68d55ecadab0cf5cfac035555cb6b) — `fix(core): fence API-key owners by current Tenant membership`. API-key inventory/authorization resolves current owner membership and excludes rebound/orphan/invalid mappings.
3. [`873c3ec26be2c08103fa5cca0c3f8228bb4d7935`](https://github.com/avsuglobov/Var3-Qwen/commit/873c3ec26be2c08103fa5cca0c3f8228bb4d7935) — `test(core): drain debounced search writes before tenant fixture teardown`. Waits for deferred search writes before isolated fixture teardown.
4. [`44c31b31169175c0c40b832c4967807499979621`](https://github.com/avsuglobov/Var3-Qwen/commit/44c31b31169175c0c40b832c4967807499979621) — `refactor(core): make Tenant membership calls statically resolvable`. Removes optional non-null adapter call sites and dynamic import from API-key route.
5. [`3e3db838b3fcce3ddd05785ba17e18851ff71dbb`](https://github.com/avsuglobov/Var3-Qwen/commit/3e3db838b3fcce3ddd05785ba17e18851ff71dbb) — `test(core): verify fail-closed Tenant authorization during PostgreSQL outage`. Adds real HTTP outage/recovery checks against the generated disposable DB.
6. [`b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`](https://github.com/avsuglobov/Var3-Qwen/commit/b9bb3fc4bb4977f8d129eb7f128c6593da64ade8) — `refactor(core): make Tenant guards statically traceable`. Replaces dynamic imports in Tenant/auth guards with static imports so compiler API call graph can follow them.

Final compare from immutable main:  
`https://github.com/avsuglobov/Var3-Qwen/compare/3efbb84e6bdbc16fe462bb6733f855d74e3f23a3...b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`

Files changed (11): `web/app/api/api-keys/route.ts`, `web/e2e/lib/tenant-http-db-safety.mjs`, `web/e2e/lib/tenant-http-db-safety.test.mjs`, `web/e2e/tenant-http.check.mjs`, `web/lib/server/auth.ts`, `web/lib/server/tenant-context-store.ts`, `web/lib/server/tenant-context.ts`, `web/package.json`, `web/tests/api-v1.test.ts`, `web/tests/postgres-tenancy.test.ts`, `web/tests/tenant-context.test.ts`.

## 4. Harness security assessment

Reviewed `web/e2e/tenant-http.check.mjs` and `web/e2e/lib/tenant-http-db-safety.mjs`.

Safety controls now include:
- Explicit `TEST_DATABASE_URL` required; `DATABASE_URL` fallback is rejected.
- Exact protocol/host/port/user/password/database path required: PostgreSQL at `127.0.0.1:5432`, test service identity, database `aiws`; query/hash and aliases such as `localhost` are rejected.
- Requires GitHub Actions context, numeric run ID, exact repository and exact CORE branch ref.
- Before fixture setup, queries actual server identity: current DB/user, PostgreSQL major version, server port, postmaster start time, recovery state, superuser status, database owner and non-system table count.
- Requires PG16 or PG17, fresh instance (postmaster start within 90 minutes), primary, empty database, postgres superuser and postgres database owner.
- Creates a generated `aiws_core_e2e_<pid>_<uuid>` database from `template0`; SQL identifier is regex-validated and quoted. App `DATABASE_URL` is switched to this generated DB only after creation and verification.
- No `TRUNCATE` remains in the harness. Destructive cleanup/outage operations use only the generated identifier; cleanup drops only that generated DB.
- Five regression subtests reject missing explicit test URL, non-Actions/wrong repository/wrong ref, remote/aliased/wrong-port/wrong-DB/wrong-credential URLs, non-empty/stale/wrong-owner/wrong-version/recovery DB identities, and unsafe generated identifiers.
- Outage test toggles `ALLOW_CONNECTIONS` only for generated DB, terminates its active backends, checks HTTP 503 for session and API-key authorization, restores connections, checks HTTP 200 recovery, then cleanup drops generated DB.

Observed exact log evidence in run 52461051209:
- PG17: verified fresh generated database `aiws_core_e2e_3106_052cc9a74d8249bb93b88b009c1e2c3f`, then dropped it.
- PG16: verified fresh generated database `aiws_core_e2e_3090_69311d83f61e4049968b911c395476a3`, then dropped it.
- Both jobs printed `REAL HTTP TWO-TENANT ACCEPTANCE: PASS (72 проверок, 0 провалов)`.

Residual security caveat: this is a strong fail-closed guard for the configured hosted service, not a cryptographic attestation of the PostgreSQL host. The approved URL and GitHub context are environment inputs; never manually run this destructive acceptance against a non-disposable/shared server. Keep it constrained to the unchanged dedicated workflow's per-job disposable PostgreSQL service.

## 5. Final remediation hosted runs (exact SHA)

### Dedicated CORE hosted E2E

[Run 52461051209](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209)  
Workflow: **CORE hosted end-to-end**  
`head_sha=b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`  
Result: **SUCCESS, 7/7 jobs**.

| Job | Job ID | PG | Result | Evidence |
|---|---:|---:|---|---|
| TypeScript Compiler API AST and call graph | 162289773537 | N/A | PASS | [job logs](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162289773537) |
| Tenant acceptance | 162289773964 | 16 | PASS | [job logs](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162289773964) |
| Tenant acceptance | 162289773912 | 17 | PASS | [job logs](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162289773912) |
| Real-HTTP Tenant acceptance | 162289773977 | 16 | PASS | [job logs](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162289773977) |
| Real-HTTP Tenant acceptance | 162289773803 | 17 | PASS | [job logs](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162289773803) |
| Typecheck, lint, colors, production build and REST E2E | 162289774070 | N/A (plus HTTP build on PG16/17) | PASS | [job logs](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162289774070) |
| Required CORE gate (no skipped mandatory jobs) | 162290666638 | N/A | PASS | [job logs](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162290666638) |

AST report: 0 compiler diagnostics, 3,258 imports, 0 unresolved imports, 220 unresolved call edges repository-wide. The relevant Tenant guard/resolver/API-key paths were resolved (0 unresolved call edges for `auth.ts`, `tenant-context-store.ts`, `tenant-context.ts`, and `app/api/api-keys/route.ts`). This does not claim that every call edge in the entire application is resolved.

Tenant PG16 and PG17 jobs each reported 141 test files and 1,539 tests passed. Each confirmed its actual PostgreSQL major version.

Real-HTTP PG16 and PG17 jobs each:
- built production Next.js output;
- ran all five harness-safety regression subtests;
- started production `next start`;
- passed 72/72 HTTP/SQL acceptance assertions;
- proved A/B isolation, cross-tenant read/write/delete fencing, API-key membership fencing, parallel A/B request isolation, membership revocation, persisted SQL ownership, restart persistence and cleanup;
- proved membership DB outage returns 503 for session and API-key requests and returns 200 after DB access is restored;
- dropped the generated disposable DB.

### Generic CI

[Run 52461051235](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051235)  
Workflow: generic CI; exact same `head_sha=b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`  
Result: **SUCCESS, 4/4 jobs**.

| Job | Job ID | Result | Evidence |
|---|---:|---|---|
| W-4 entitlement outbox/projection PG16 | 162289773232 | PASS | [job logs](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051235/job/162289773232) |
| W-4 entitlement outbox/projection PG17 | 162289773491 | PASS | [job logs](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051235/job/162289773491) |
| Quality/tests/eval/build | 162289773686 | PASS | [job logs](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051235/job/162289773686) |
| Security R4/R4b/R5 | 162289773739 | PASS | [job logs](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051235/job/162289773739) |

Generic CI supplements but does not replace dedicated Tenant evidence.

## 6. Artifacts and checksums

All five artifacts below are attached to exact-SHA dedicated run 52461051209; the listed SHA-256 values are GitHub's uploaded artifact ZIP digests.

| Artifact | Artifact ID / link | SHA-256 |
|---|---|---|
| AST/call graph | [18119362390](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18119362390) | `e44d8b7d6b479a7d096afa7286c637374d895a713f5bbe90b4a1c1228f462977` |
| Tenant Vitest PG17 | [18119178446](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18119178446) | `92e086c588656e9faf187bd140db068ee551f2da4fcac6a9b619004cd6ecc44d` |
| Tenant HTTP PG16 | [18119142311](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18119142311) | `dfcc48a638d72f0bad9ded8fff43b2b9525a6dfdca8c1a6af4ee223492b01054` |
| Tenant Vitest PG16 | [18118704032](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18118704032) | `e71094638300423808d83454525daa329bdf3214be7c2776bac94355a19d7e79` |
| Tenant HTTP PG17 | [18118424651](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18118424651) | `294db81ab18b390a29c179943a0c4cb769cae1cce8f720689b558317db7b6770` |

Artifacts were present, non-expired at verification, and their digests match the upload logs. Run/job logs are linked above.

## 7. Per-criterion status

| Criterion | Baseline main SHA | Remediation PG16 | Remediation PG17 |
|---|---|---|---|
| AST/compiler API call graph | BLOCKED (dedicated run unavailable) | PASS (shared AST job) | PASS (shared AST job) |
| Tenant acceptance suite | NOT RUN | PASS (1,539 tests) | PASS (1,539 tests) |
| Typecheck/lint/color checks/production build | generic CI PASS only; dedicated Tenant build NOT RUN | PASS | PASS |
| Real production HTTP acceptance | NOT RUN | PASS (72/72) | PASS (72/72) |
| Synthetic Tenant A/B setup and positive controls | NOT RUN | PASS | PASS |
| Cross-tenant CRUD fencing | NOT RUN | PASS | PASS |
| Concurrent AsyncLocalStorage A/B isolation | NOT RUN | PASS | PASS |
| API-key membership fencing (rebound/orphan/no-workspace/default/revoked) | NOT RUN | PASS | PASS |
| Persisted SQL ownership / no default-pool sentinel leakage | NOT RUN | PASS | PASS |
| Membership DB outage fail-closed + recovery | NOT RUN | PASS (503/503 then 200/200) | PASS (503/503 then 200/200) |
| Disposable DB safety and cleanup | unsafe harness at baseline; NOT RUN | PASS | PASS |

### Baseline-specific limitation

Baseline exact-target generic CI run [52311669501](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52311669501) had 4/4 jobs PASS, including generic quality, R4/R4b/R5 and W-4 PG16/PG17. It did **not** execute dedicated Tenant HTTP/SQL or AST acceptance. The dedicated workflow has no `workflow_dispatch`; its push branch filter excludes main, and its PR trigger would require creating a PR. No workflow definition/trigger was changed and no PR was created merely to obtain baseline evidence. Therefore baseline Tenant-specific runtime remains NOT RUN/BLOCKED and the old PASS on SHA `1bc6d24a30537ae308f4d61e83e52c72bbafac58` remains non-transferable.

## 8. AUDIT verdicts and residual risk

- **AUDIT-008 (Tenant/Workspace data isolation): VERIFIED on remediation SHA `b9bb3fc...` for the tested route/runtime/SQL matrix; baseline main remains INCONCLUSIVE.**
- **AUDIT-009 (API-key Tenant membership fencing): VERIFIED on remediation SHA `b9bb3fc...` for the tested key inventory and real HTTP authorization matrix; baseline main remains INCONCLUSIVE.**
- **Independent second-person security review:** NOT PERFORMED. Coordinator should require a reviewer who did not author these changes to inspect the diff, exact run artifacts and security semantics.
- **Owner acceptance:** PENDING.
- **Customer-data / production admission:** NO-GO until independent review and owner approval.

Residual risks/limits:
1. 220 repository-wide unresolved call edges remain in AST output, though the relevant Tenant guard/resolver/API-key route edges are resolved. Broader unrelated call-graph coverage is not claimed.
2. The real-HTTP matrix covers the tested endpoints and scenarios, not every route/background worker/file/search/AI path in the entire application. A full route × method × principal inventory and broader async worker audit may still be needed.
3. Harness guard strongly restricts the configured hosted service and writes only to a newly generated DB, but its URL and GitHub context are environment inputs, not cryptographic host attestation. Do not manually run against shared/staging/production PostgreSQL.
4. The immutable main baseline still has no dedicated Tenant runtime evidence and its old unsafe harness must not be executed.
5. No second-person review or owner acceptance has occurred.

## 9. Coordinator recommendations

1. Assign an independent security reviewer to review the six-commit diff, the two real-HTTP artifacts, the AST artifact and the fail-closed harness logic on exact SHA `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`.
2. Keep the CORE branch unmerged; if review finds changes, make a new small commit on the same CORE branch and rerun the dedicated workflow on the resulting SHA.
3. Treat baseline main as a historical immutable audit target; do not rewrite its result using remediation evidence. Record baseline Tenant runtime as BLOCKED/NOT RUN.
4. Do not admit customer data, deploy or run migrations based only on this handoff. Require explicit owner acceptance and the independent review outcome.
5. Update shared Coordination registers only through the coordinator.

## 10. Scope integrity

Only the six commits listed above were pushed to `core/CORE-GHA-E2E-20261228`. The workflow definition, triggers, secrets and permissions were not modified. No product changes were pushed to main or Coordination. No PR was created, no merge/deployment/migration occurred, and no real customer data or shared/staging/production database was used. This handoff is a separate docs-only Coordination publication.
