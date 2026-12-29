# CORE AUDIT-008/009 — final branch remediation and hosted runtime handoff

Date: 2026-12-29  
Repository: `avsuglobov/Var3-Qwen`  
Working branch: `core/CORE-GHA-E2E-20261228`  
Final remediation HEAD: `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`  
Immutable baseline under audit: `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`

## 1. Ref integrity, scope and safety boundaries

- Final `main` HEAD rechecked: `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` — unchanged.
- Final CORE branch HEAD: `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`.
- Compare confirms CORE is 6 commits ahead and 0 behind the immutable main baseline.
- The complete branch diff is limited to 11 files under API-key, Tenant context, tests and Tenant HTTP harness. No workflow, trigger, secret, permission, branch-protection, payment/billing, DESIGN or unrelated product file changed.
- No PR was created, no merge was performed, no deployment or production migration was performed, and no customer/shared/staging database was accessed.
- All destructive fixture operations ran only against a uniquely generated database created from `template0` on a disposable GitHub-hosted PostgreSQL service. The source service database was checked empty and was not used for fixtures.
- Local test execution was not performed: a local repository/runtime clone was not available in this execution environment. The evidence below is from exact-SHA GitHub-hosted jobs and downloaded artifacts.

## 2. Final commit list

| Commit | Change and root cause |
|---|---|
| [`93e8019355fce116f4753b1877bf4d41433f6638`](https://github.com/avsuglobov/Var3-Qwen/commit/93e8019355fce116f4753b1877bf4d41433f6638) | Harness safety. Root cause: the old harness accepted `TEST_DATABASE_URL || DATABASE_URL` and ran broad `TRUNCATE ... CASCADE` against the supplied database without proving it disposable. Added strict GitHub/ref/URL/service-identity checks, fresh isolated DB creation from `template0`, targeted cleanup and safety regression tests; removed TRUNCATE. |
| [`be1c7033afd68d55ecadab0cf5cfac035555cb6b`](https://github.com/avsuglobov/Var3-Qwen/commit/be1c7033afd68d55ecadab0cf5cfac035555cb6b) | API-key owner fencing and membership epoch. Root cause: API-key inventory trusted a key's `workspaceId` without resolving its owner's current membership; Tenant membership lookup did not compare membership scope epoch with Tenant generation epoch. Added fail-closed owner membership lookup, epoch predicates, unit/PostgreSQL/real-HTTP regressions. |
| [`873c3ec26be2c08103fa5cca0c3f8228bb4d7935`](https://github.com/avsuglobov/Var3-Qwen/commit/873c3ec26be2c08103fa5cca0c3f8228bb4d7935) | Test fixture correction. Root cause: the stale-epoch regression attempted to set a membership epoch to zero, violating the schema's positive-epoch constraint; PostgreSQL test teardown could also delete a Workspace before its 150 ms debounced search write drained. Changed the regression to bump Tenant `generation_epoch` and added a debounce-aware flush before deleting Workspace FK parents. |
| [`44c31b31169175c0c40b832c4967807499979621`](https://github.com/avsuglobov/Var3-Qwen/commit/44c31b31169175c0c40b832c4967807499979621) | Static-analysis clarity. Root cause: API-key membership resolution was dynamically imported and PostgreSQL control-plane methods used non-null assertions, obscuring core call edges. Changed to statically traceable imports and guarded non-optional adapter types; no security semantics weakened. |
| [`3e3db838b3fcce3ddd05785ba17e18851ff71dbb`](https://github.com/avsuglobov/Var3-Qwen/commit/3e3db838b3fcce3ddd05785ba17e18851ff71dbb) | Real outage acceptance. Added real HTTP tests that disable connections only to the generated disposable Tenant DB, terminate its active backends, verify session and API-key guards fail closed, restore connections and verify recovery. |
| [`b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`](https://github.com/avsuglobov/Var3-Qwen/commit/b9bb3fc4bb4977f8d129eb7f128c6593da64ade8) | Static guard traceability. Root cause: Tenant guards in `auth.ts` dynamically imported the membership resolver, leaving guard-to-resolver edges unresolved in the compiler graph. Converted those imports to static imports; behavior and fail-closed branches are unchanged. |

## 3. Baseline verification — exact original main SHA

Dedicated workflow [run 52457304960](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960) has `head_sha=3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`, exactly the audited main commit. It was triggered by the initial push of the CORE branch at that exact commit; it is valid baseline evidence, not a transfer from an older branch.

| Baseline check on `3efbb84e...` | Status | Evidence |
|---|---|---|
| TypeScript Compiler API AST/call graph | PASS with limitation | Job [162277513183](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960/job/162277513183); artifact [core-ast](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18117493754), SHA-256 `9095d1bf1d99d9e500a7aacc12d202431492c8858706b1971e8d3be5583aaf6c`. |
| Tenant acceptance PG16 | FAIL | Job [162277513318](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960/job/162277513318): one test failed because a delayed `search_docs` write arrived after test Workspace teardown and violated its FK. |
| Tenant acceptance PG17 | PASS | Job [162277513357](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960/job/162277513357); artifact [tenant-vitest-pg17](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18116778984), SHA-256 `1e9b08c822f2651433ea73db2d3267aa2255aa3cde5ed1b888db243561061932`. |
| Real HTTP PG16 | PASS 65/65 | Job [162277512852](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960/job/162277512852); artifact [tenant-http-pg16](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18118276873), SHA-256 `7fc785f97e05c60c8032fc0ce6f61186035f4d0972b04673fbefe3d1737c1dc2`. |
| Real HTTP PG17 | PASS 65/65 | Job [162277513239](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960/job/162277513239); artifact [tenant-http-pg17](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18117613537), SHA-256 `d06f17f1adaff18dd5a09e470fd6950bc565142fb7d9af475f4c500749d1ec10`. |
| Quality / production build | PASS | Job [162277513426](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960/job/162277513426). |

Baseline AST summary: TypeScript 5.9.3; 607 source files; 3,255 imports; 0 compiler diagnostics; 0 unresolved imports; 44,417 calls; 233 unresolved call edges; 362 store data callsites; 416 store factory calls; 180 route roots; 53 routes reaching store. The unresolved edges were a limitation, not silently counted as fully resolved.

## 4. Final remediation verification — exact final CORE SHA

Final dedicated workflow [run 52461051209](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209) and generic CI [run 52461051235](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051235) both have exact `head_sha=b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`.

### Dedicated CORE workflow — all 7 jobs PASS

| Job | Status | Evidence |
|---|---|---|
| TypeScript Compiler API AST and call graph | PASS | Job [162289773537](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162289773537); artifact [core-ast](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18119362390), SHA-256 `e44d8b7d6b479a7d096afa7286c637374d895a713f5bbe90b4a1c1228f462977`. |
| Tenant acceptance PostgreSQL 16 | PASS — 141 files, 1,539 tests | Job [162289773964](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162289773964); artifact [tenant-vitest-pg16](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18118704032), SHA-256 `e71094638300423808d83454525daa329bdf3214be7c2776bac94355a19d7e79`. |
| Tenant acceptance PostgreSQL 17 | PASS — 141 files, 1,539 tests | Job [162289773912](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162289773912); artifact [tenant-vitest-pg17](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18119178446), SHA-256 `92e086c588656e9faf187bd140db068ee551f2da4fcac6a9b619004cd6ecc44d`. |
| Real-HTTP Tenant acceptance PostgreSQL 16 | PASS — 72/72, 0 failures | Job [162289773977](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162289773977); artifact [tenant-http-pg16](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18119142311), SHA-256 `dfcc48a638d72f0bad9ded8fff43b2b9525a6dfdca8c1a6af4ee223492b01054`. |
| Real-HTTP Tenant acceptance PostgreSQL 17 | PASS — 72/72, 0 failures | Job [162289773803](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162289773803); artifact [tenant-http-pg17](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18118424651), SHA-256 `294db81ab18b390a29c179943a0c4cb769cae1cce8f720689b558317db7b6770`. |
| Typecheck, lint, color checks, production build | PASS | Job [162289774070](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162289774070). |
| Required CORE gate — no skipped mandatory jobs | PASS | Job [162290666638](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209/job/162290666638). |

### Generic CI — all 4 jobs PASS

- [Quality, PostgreSQL tests, eval:ai dry-run and production build](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051235/job/162289773686) — PASS.
- [R4 / R4b / R5 security E2E](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051235/job/162289773739) — PASS.
- [W-4 entitlement PG16](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051235/job/162289773232) — PASS.
- [W-4 entitlement PG17](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051235/job/162289773491) — PASS.

## 5. Real-HTTP and SQL acceptance coverage

Both final PG16 and PG17 JSON artifacts were downloaded and inspected: exactly 72 checks, all 72 `ok=true`, zero failures.

Coverage includes:
- separate Tenant A/B sessions and Workspace selection;
- unauthenticated, missing Workspace and invalid membership fail-closed responses;
- cross-Tenant direct-ID read/update/delete and list isolation;
- forged body/query/header Workspace selectors;
- API-key inventory owner membership: A sees only A-owned active-member key; B cannot see a key rebound from A or an orphan-owner key;
- /api/v1 API-key Workspace binding, default/unbound key denial and membership revocation;
- webhook ownership/secret checks, session revocation and platform-operator grant boundaries;
- 12 concurrent A/B HTTP requests with no ALS context leakage;
- production `next start` persistence after restart;
- persisted `workspace_kv` ownership, `search_docs` Workspace separation and zero sentinel rows in the default pool;
- real membership database outage: with connections disabled only for the generated disposable database and its active backends terminated, session authorization returns 503 and API-key authorization returns 503;
- real recovery: after restoring connections, storage becomes ready and both session and API-key requests return 200.

The final PG16 log records isolated database creation, both 503 responses, both recovery responses, targeted database drop and `72/72 ok`. PG17 records the same. The source service database `aiws` is used only as the administrative connection for create/drop and targeted availability toggling; application fixtures and outage simulation use only the generated `aiws_core_e2e_*` database.

## 6. Harness safety assessment

The final harness:
1. Requires explicit `TEST_DATABASE_URL`; `DATABASE_URL` fallback is rejected.
2. Requires `GITHUB_ACTIONS=true`, numeric `GITHUB_RUN_ID`, exact repository `avsuglobov/Var3-Qwen` and exact ref `refs/heads/core/CORE-GHA-E2E-20261228`.
3. Accepts only the exact loopback PostgreSQL service URL, expected port/database/role/password, with no URL query or fragment.
4. Queries the live server before fixture setup and verifies database name, current role, database owner, server port, PostgreSQL major 16/17, non-recovery state, fresh postmaster start and zero user tables.
5. Creates a random, regex-constrained database from `template0`; all application URLs are redirected to that database only after creation and verification.
6. Uses no `TRUNCATE ... CASCADE`.
7. Quotes and drops only the harness-generated database name; cleanup errors fail the run.
8. Runs safety regression tests before the HTTP harness. Final PG16/PG17 logs show all five safety tests passing.

The controlled outage test toggles `ALLOW_CONNECTIONS` only for that generated database and restores it in a `finally` block. No workflow YAML, triggers, secrets or permissions were modified.

## 7. AST/call-graph result and remaining limits

Final AST artifact on `b9bb3fc...` reports:
- TypeScript 5.9.3; 607 source files; 3,258 imports;
- 0 compiler diagnostics; 0 unresolved imports;
- 44,498 calls; 220 unresolved call edges;
- 362 store data callsites; 416 store factory calls;
- 180 route roots; 53 routes reaching store.

The core authorization files now have zero unresolved call edges: `auth.ts`, `tenant-context-store.ts`, `tenant-context.ts` and `app/api/api-keys/route.ts`. The remaining 220 unresolved call edges are elsewhere in the repository (including tests, instrumentation and other dynamic/injected call sites); they are not counted as resolved. The AST job passes, but the repository-wide call graph is not complete.

## 8. Iteration history and failures retained in the record

- [Run 52458238746](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52458238746), commit `93e8019`: safety regression test failed 4/5 because the expected generated database identifier was mistyped. The command short-circuited before the HTTP script; no fixture SQL or destructive operation ran.
- [Run 52458985548](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52458985548), commit `be1c703`: safety tests and real HTTP PG16/PG17 passed (67/67 each), but the new stale-epoch regression attempted epoch zero and PostgreSQL correctly rejected it with SQLSTATE 23514. The test was corrected to bump Tenant `generation_epoch`.
- [Run 52459485873](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52459485873), commit `873c3ec`: PG16/PG17 Tenant acceptance and real HTTP passed; the real HTTP matrix was 67/67 each.
- [Run 52460042404](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460042404), commit `44c31b3`: all CORE jobs and generic CI passed; AST route/API-key traceability improved.
- [Run 52460485095](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460485095), commit `3e3db83`: all CORE jobs and generic CI passed; real database outage/recovery raised HTTP coverage to 72/72 on PG16/PG17.
- Final exact-SHA runs are [52461051209](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051209) and [52461051235](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52461051235); both completed successfully.

## 9. Residual risks and review requirements

- Independent second-person review: **NOT RUN**. It cannot be represented as PASS.
- Human route-by-route review of all 180 route roots: **NOT RUN**. The AST inventory reports 53 route roots reaching store; an independent reviewer should examine every data-bearing route for the correct `guardApi`, `withTenantWorkspace`, `withV1` or explicit system/public boundary.
- Legacy default-workspace fallback remains in the store layer for backward compatibility. The final HTTP/SQL matrix verifies no tested Tenant request leaks into the default pool, but the fallback still requires independent review against all store-reaching routes.
- 220 repository-wide unresolved call edges remain in the AST output; core Tenant authorization paths are resolved, but full repository call-graph closure is not claimed.
- Local execution was not performed; hosted exact-SHA evidence is the available runtime proof.
- Customer-data admission: **NO-GO** until independent review and normal coordinator approval.

## 10. Final audit disposition and recommendation

- AUDIT-008 — **PASS (technical remediation verification on CORE HEAD `b9bb3fc...`) / OPEN pending independent review**. PG16/PG17 Tenant acceptance, real HTTP, cross-Tenant CRUD, concurrent ALS, persisted SQL ownership, outage fail-closed and recovery all passed.
- AUDIT-009 — **PASS (technical remediation verification on CORE HEAD `b9bb3fc...`) / OPEN pending independent review**. API-key owner membership, rebound/orphan filtering, stale generation epoch and membership-unavailable behavior passed unit and real HTTP/SQL checks.
- Baseline remains separate: `main@3efbb84...` had real HTTP 65/65 on PG16/PG17, PG17 Tenant acceptance PASS and PG16 Tenant acceptance FAIL on the test teardown race. Remediation PASS does not rewrite baseline history.
- The CORE branch is ready for PR creation and independent security review. Do not merge until the reviewer has examined the 11-file diff, default-workspace fallback, 53 store-reaching route roots and 220 unresolved AST call edges.
- No merge, deployment, production migration or customer-data admission is authorized by this handoff.

