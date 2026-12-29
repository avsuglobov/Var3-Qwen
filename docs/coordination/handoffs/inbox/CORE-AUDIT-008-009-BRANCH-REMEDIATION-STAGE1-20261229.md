# CORE AUDIT-008/009 — branch remediation stage 1 handoff

Date: 2026-12-29  
Role: CORE verification/remediation agent  
Scope: `avsuglobov/Var3-Qwen`, branch `core/CORE-GHA-E2E-20261228` only  
Immutable baseline: `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`

## 1. Ref integrity and scope

- `main` HEAD checked after the work: `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` (unchanged).
- CORE branch HEAD at this handoff: `873c3ec26be2c08103fa5cca0c3f8228bb4d7935`.
- Branch ancestry: baseline main SHA above; commits are fast-forward descendants only.
- No changes to workflow definitions/triggers, secrets, permissions, branch protection, production databases, or production data.
- No merge, deployment, production migration, PR, or change to `main`.
- Local clone/checks were unavailable in this execution environment; validation is from GitHub-hosted jobs and their artifacts.

## 2. Commits on the CORE branch

1. [`93e8019355fce116f4753b1877bf4d41433f6638`](https://github.com/avsuglobov/Var3-Qwen/commit/93e8019355fce116f4753b1877bf4d41433f6638) — harden Tenant HTTP harness:
   - explicit `TEST_DATABASE_URL` only; no `DATABASE_URL` fallback;
   - exact GitHub repository/ref/run context and loopback service URL validation;
   - live PostgreSQL identity checks (database/user/owner/port/version/recovery/fresh postmaster/empty database);
   - create a unique database from `template0`, run fixtures only there, and drop only that generated database;
   - remove broad `TRUNCATE ... CASCADE`;
   - add Node regression tests and invoke them before the HTTP harness.
2. [`be1c7033afd68d55ecadab0cf5cfac035555cb6b`](https://github.com/avsuglobov/Var3-Qwen/commit/be1c7033afd68d55ecadab0cf5cfac035555cb6b) — API-key owner fencing and membership epoch:
   - `GET /api/api-keys` returns only keys whose owner has current durable Tenant membership in the active Workspace; missing owner or missing membership is hidden; membership resolver failure returns 503;
   - `resolveTenantRequestContext` and Tenant workspace discovery require `scope_generation_epoch = generation_epoch`;
   - add unit, PostgreSQL, and real-HTTP regressions for rebound/orphan API keys and stale membership epochs;
   - correct the harness database-name regression expectation.
3. [`873c3ec26be2c08103fa5cca0c3f8228bb4d7935`](https://github.com/avsuglobov/Var3-Qwen/commit/873c3ec26be2c08103fa5cca0c3f8228bb4d7935) — test-only correction:
   - stale membership is now simulated by incrementing Tenant `generation_epoch` (the schema correctly rejects non-positive membership epochs);
   - drain the 150 ms debounced search projection before deleting Workspace FK parents in PostgreSQL test teardown.

## 3. Baseline verification — exact original main SHA

Dedicated workflow [run 52457304960](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960), head SHA exactly `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`.

| Check | Result | Evidence |
|---|---|---|
| TypeScript Compiler API AST/call graph | PASS, with coverage limitation | Job [162277513183](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960/job/162277513183); artifact [core-ast](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18117493754), SHA-256 `9095d1bf1d99d9e500a7aacc12d202431492c8858706b1971e8d3be5583aaf6c` |
| Tenant acceptance PG16 | FAIL | Job [162277513318](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960/job/162277513318); one failed test due to delayed `search_docs` write after test Workspace teardown (FK violation) |
| Tenant acceptance PG17 | PASS | Job [162277513357](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960/job/162277513357); artifact [tenant-vitest-pg17](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18116778984), SHA-256 `1e9b08c822f2651433ea73db2d3267aa2255aa3cde5ed1b888db243561061932` |
| Real HTTP PG16 | PASS, 65/65 | Job [162277512852](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960/job/162277512852); artifact [tenant-http-pg16](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18118276873), SHA-256 `7fc785f97e05c60c8032fc0ce6f61186035f4d0972b04673fbefe3d1737c1dc2` |
| Real HTTP PG17 | PASS, 65/65 | Job [162277513239](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960/job/162277513239); artifact [tenant-http-pg17](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18117613537), SHA-256 `d06f17f1adaff18dd5a09e470fd6950bc565142fb7d9af475f4c500749d1ec10` |
| Quality / production build | PASS | Job [162277513426](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52457304960/job/162277513426) |

AST artifact summary: TypeScript 5.9.3; 607 source files; 3,255 imports; 0 compiler diagnostics; 0 unresolved imports; 44,417 calls; 233 unresolved call edges; 362 store data callsites; 416 store factory calls; 180 route roots; 53 routes reaching store. The 233 unresolved calls (many dynamic imports, injected callbacks and asserted optional methods) remain an explicit static-analysis limitation; AST job success is not a claim that every edge was resolved.

## 4. Remediation verification

### Commit `93e8019` — run 52458238746

[CORE hosted run](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52458238746), exact head SHA `93e8019355fce116f4753b1877bf4d41433f6638).

- Safety self-tests: FAIL 4/5 because the expected generated database identifier in the test was mistyped.
- Real-HTTP script was not reached: safety test command short-circuited before database creation or fixture SQL.
- Tenant acceptance PG16 and PG17: PASS.
- Generic CI [run 52458238762](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52458238762): PASS.
- No destructive acceptance SQL ran in this attempt.

### Commit `be1c703` — run 52458985548

[CORE hosted run](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52458985548), exact head SHA `be1c7033afd68d55ecadab0cf5cfac035555cb6b).

- Typecheck, lint, color checks, production build and full REST API E2E: PASS.
- AST/compiler API job: PASS (unresolved-call limitation remains).
- Safety self-tests: PASS 5/5 on both PG16 and PG17.
- Real HTTP PG16: PASS 67/67; job [162283003322](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52458985548/job/162283003322); artifact [tenant-http-pg16](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18118414071), SHA-256 `c138a7f8dbc711302d04647e630d1b18543aa06f755161986d1e35019b382f4a`.
- Real HTTP PG17: PASS 67/67; job [162283003186](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52458985548/job/162283003186); artifact [tenant-http-pg17](https://github.com/avsuglobov/Var3-Qwen/actions/artifacts/18118129001), SHA-256 `519c8800b0ec91208be5deeea9c06145eb9ef6e4232126a39a8ec9597487af83`.
- Both HTTP jobs verified a newly created unique `aiws_core_e2e_*` database, ran all fixtures there, and logged its successful drop. No `TRUNCATE` ran against the workflow service's `aiws` database.
- Tenant acceptance PG16 and PG17: FAIL only in the newly added stale-epoch regression setup, because it tried to write epoch 0 and PostgreSQL rejected it with check constraint `saas_tenant_memberships_scope_generation_epoch_check` (SQLSTATE 23514). 16 other tests passed in each job.
- Required CORE gate: FAIL because those two Tenant acceptance jobs failed.
- Generic CI [run 52458985514](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52458985514): FAIL on the same invalid regression setup; W-4 PG16/PG17 and R4/R4b/R5 jobs passed.

## 5. Real-HTTP coverage proved on remediation commit

Both PG16 and PG17 artifacts contain 67 checks, 0 failures. They cover:
- isolated Tenant A/B login and Workspace selection;
- unauthenticated and missing-Workspace fail-closed responses;
- API-key inventory owner membership (A sees only A's key; B does not see a rebound A-owned key or orphan-owner key);
- cross-Tenant direct-ID read/update/delete and list isolation;
- forged body/query/header Workspace selectors;
- API-key /api/v1 workspace binding, default/unbound key denial and membership revocation;
- webhook ownership and secret checks;
- session revocation and platform-operator grant boundaries;
- 12 concurrent A/B HTTP requests with no ALS context leakage;
- production `next start` restart persistence;
- `workspace_kv` ownership and zero sentinel rows in the shared default pool;
- `search_docs` separation by `workspace_id`.

## 6. Current state and next actions

Current branch HEAD: `873c3ec26be2c08103fa5cca0c3f8228bb4d7935`. Dedicated run [52459485873](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52459485873) and generic CI [52459485848](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52459485848) were triggered for that exact SHA and are in progress at handoff time.

Required next evidence:
1. PG16 and PG17 Tenant acceptance must pass with the corrected generation-epoch regression and Workspace teardown drain.
2. AST artifact for `873c3ec` must be inspected; unresolved calls remain a limitation.
3. Required CORE gate and generic CI must complete.
4. Re-fetch main, CORE and Coordination refs; confirm no main movement.
5. Obtain independent second-person review before recommending audit closure.

## 7. Security assessment and audit status at this stage

Harness assessment: the unsafe broad `TRUNCATE ... CASCADE` has been removed. The harness requires an explicit `TEST_DATABASE_URL`, exact repository/ref/Actions context, strict loopback URL and credentials, a fresh PostgreSQL 16/17 superuser-owned empty source database, and then creates/uses/drops a unique database generated by the harness. Ambiguous or nonmatching configuration fails before fixture SQL. Regression tests cover missing/fallback URL, remote/aliased hosts, wrong port/database/credentials, wrong branch/repository, stale/old/nonempty/recovery/unsupported-version servers and unsafe identifiers. The workflow file itself was not changed.

- AUDIT-008: **INCONCLUSIVE / CRITICAL / OPEN** — baseline real HTTP evidence exists, and remediation real HTTP PG16/PG17 is PASS; final full Tenant acceptance and independent review remain pending.
- AUDIT-009: **INCONCLUSIVE / HIGH / OPEN** — API-key owner membership fencing and fail-closed resolver handling are implemented and covered by unit plus real HTTP checks; final PG16/PG17 Tenant acceptance and independent review remain pending.
- Customer-data admission: **NO-GO**.
- No merge or deployment is authorized by this handoff.

