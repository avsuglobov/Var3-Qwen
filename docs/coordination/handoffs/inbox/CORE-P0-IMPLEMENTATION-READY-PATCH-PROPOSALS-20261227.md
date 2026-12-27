# CORE — P0 implementation-ready patch proposals: Tenant Isolation, AUDIT-008/009 и CORE findings

**Дата:** 2026-12-27  
**Роль:** CORE  
**Статус:** PATCH PROPOSALS PREPARED — NOT APPLIED; AST BLOCKED; runtime acceptance NOT RUN  
**Product baseline:** `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`  
**Scope:** read-only source review + exact proposals + tests/acceptance design. Этот документ не разрешает product-code/test/CI/DB/migration/branch/PR/deploy mutations.

## 1. Итог

Подготовлен конкретный порядок исправлений для двух критических Tenant boundary (AUDIT-008 cookie session и AUDIT-009 API v1), Store default fallback, control-plane separation, async/public consumers, а также известных CORE audit findings. Ни один patch не применён. Текущая проверка не создала TypeScript Program/TypeChecker: AST counts и полный call graph остаются UNKNOWN/NOT MEASURED. Исторические runtime claims не считаются повторно подтверждёнными на текущем baseline.

**Решение по безопасности:** Tenant Isolation NOT VERIFIED; SaaS customer-data admission NO-GO до выполнения реального HTTP + PostgreSQL A/B acceptance на production-built runtime.

## 2. Источники и точная привязка

Baseline: `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`.

Live source files прочитаны с main; blob SHAs:
- `web/lib/server/auth.ts` — `d8a338365a9c86802b139f45c5f5344325196411`
- `web/lib/server/api-keys.ts` — `28ad62d9e9205c4fa86416b50a6992d716bf0136`
- `web/lib/server/store.ts` — `dcbe4eb890998a30f59a2397317c7a92eb46e6b8`
- `web/lib/server/workspaces/context.ts` — `d856f8a371e9a6a015b1a79efc7bc3c4e2d34307`
- `web/tests/postgres-tenancy.test.ts` — `db1cb02fb3c7a9ff2e40e44a28cc0fbdadb6b707`
- `docs/audits/DEFECT_REGISTER.md` — `f6715e807ec660880f4611ebf98a0b7432a7783b`
- `docs/audits/w3-1-acceptance/W3_1_ROUTE_TO_GUARD_MATRIX_2026-12-23.md` — live main file read; route inventory includes 120-handler coverage matrix and AST route-boundary test note.
- `docs/waves/w-3-identity-tenancy/W3_1_RUNTIME_INTEGRATION_FINDINGS.md` — live main source review.

Note: requested `tenant-context-store.ts` path returned 404 on main; resolver implementation must be located via AST/import resolution in the controlled checkout, not guessed.

## 3. Source facts — confirmed by current source

### AUDIT-008 / cookie-session

In `web/lib/server/auth.ts`, `guardApi`:
1. resolves session and rejects missing Workspace;
2. calls `enterWorkspaceContext(ctx.workspaceId, ...)` before first await;
3. dynamically imports `tenant-context-store` and awaits durable `resolveRuntimeTenantRequestContext(userId, workspaceId)`;
4. rejects missing Tenant context and insufficient role;
5. mutates inherited ALS store via `updateWorkspaceContext`;
6. returns `null` to the route handler.

This is source evidence of an implicit continuation contract between an async guard and its caller. It is not proof by itself that every route continuation, nested promise, callback and Next production bundle preserves the intended ALS store. Existing `guardTenantApi = guardApi` aliases the same behavior.

### AUDIT-009 / API v1

In `web/lib/server/api-keys.ts`:
- `guardV1` validates key, enabled flag, owner, explicit non-default Workspace, then awaits durable Tenant resolver.
- It calls `enterWorkspaceContext` after the await and returns `V1Context`.
- `withV1` then awaits `handler(ctx, req)` outside an explicit `runWithWorkspace` wrapper.

This is a clear source-level async-boundary weakness: scope establishment occurs inside the guard, while the handler execution is a later awaited operation in its caller. Whether ALS continuation propagation happens to work in a given runtime must be tested, but the code should not rely on that implicit behavior.

### Store fallback and raw driver

In `web/lib/server/store.ts`:
- `api` selects `currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID`;
- `driverSearch` uses the same fallback;
- `corrupt()` uses the same fallback;
- `ServerStore` publicly exposes raw `driver: StorageDriver`.

This makes missing scope silently select legacy default data for facade access. Raw driver bypasses the facade and requires a complete caller inventory/classification before restricting it.

In `web/lib/server/workspaces/context.ts`:
- `currentWorkspaceId()` returns null outside ALS;
- comments explicitly describe context-free operations as default compatibility;
- `runWithWorkspace` supports async callbacks via `als.run`;
- `enterWorkspaceContext` uses `als.enterWith`.

### Existing test evidence and caveat

`web/tests/postgres-tenancy.test.ts` contains real PostgreSQL A/B storage isolation assertions, but the suite begins by issuing destructive `TRUNCATE ... CASCADE` against its configured test database. It is NOT safe to run unless the owner-approved disposable DB and both fixture gates are positively established. This task did not run tests or connect to a DB.

The route-to-guard matrix documents broad static route-boundary coverage and selected live HTTP PostgreSQL negatives. It explicitly says not every handler has a bespoke HTTP negative test. That evidence does not close AUDIT-008/009's complete awaited-handler/production ALS behavior.

## 4. Exact patch proposals — apply only after separate owner approval

### Wave TI-A — canonical awaited boundary (AUDIT-008 + AUDIT-009)

**Target files**
- `web/lib/server/auth.ts`
- `web/lib/server/api-keys.ts`
- `web/lib/server/workspaces/context.ts`
- all route wrappers discovered by AST (do not mass-edit routes before inventory).

**Proposed API**
Introduce one canonical boundary helper in a server-only module, conceptually:

```ts
export async function withValidatedWorkspace<T>(
  context: ValidatedTenantWorkspaceContext,
  handler: () => Promise<T>
): Promise<T> {
  assertValidatedTenantWorkspaceContext(context);
  return await runWithWorkspace(
    context.workspaceId,
    handler,
    {
      userId: context.userId,
      role: context.workspaceRole,
      tenantId: context.tenantId,
      tenantRole: context.tenantRole
    }
  );
}
```

The real type must be derived from the durable resolver's actual return type, not copied from this illustrative signature. Context must be immutable and contain the validated Tenant ID, Workspace ID, actor, workspace role, tenant role, and generation/membership epoch fields actually supplied by the control plane.

**Cookie route change**
Split authentication/authorization from execution:
- guard resolves and returns either a denial Response or a validated context; it must not rely on `enterWith` to affect a future caller continuation.
- canonical wrapper executes the entire handler Promise inside `runWithWorkspace(validatedContext.workspaceId, () => handler(validatedContext))`.
- all exceptions, early returns, `Promise.all`, nested services and awaited dynamic imports remain inside that Promise.
- preserve route-specific required-role and viewer method checks before handler execution.
- migrate every AST-discovered tenant route atomically by shared wrapper or a route adapter; no route may silently fall back to old guard semantics.

**API v1 change**
Refactor `withV1` to call the same canonical boundary after `guardV1` returns the durable validated context:
`return await withValidatedWorkspace(ctx, () => handler(ctx, req))`.
Keep final audit status recording inside the wrapper's try/catch and within the same request lifecycle. Remove the post-await `enterWorkspaceContext` from `guardV1`; do not change key validation, role policy, rate limiting or audit semantics.

**Acceptance**
- Handler promise starts and finishes in the exact validated Workspace scope.
- A key/session for A cannot use payload/query/header to select B.
- resolver failure -> 503; missing/stale membership or mapping -> 403/404 per existing public contract; no handler invocation and no Store side effects.
- production-built Next HTTP tests prove nested awaits, `Promise.all`, thrown/rejected promises and sequential A/B requests preserve scope.
- No source-level reliance on `enterWith` across guard/caller boundary remains for Tenant handlers.

### Wave TI-B — fail-closed Tenant data access and explicit system capabilities

**Target files**
- `web/lib/server/store.ts`
- `web/lib/server/workspaces/context.ts`
- all raw-driver callers found by AST, including control-plane modules and workers.

**Proposed changes**
1. Add an explicit scope resolver for Tenant business access. It must reject null context and reject `default` for Tenant-facing repositories; never coerce null to `DEFAULT_WORKSPACE_ID`.
2. Make Tenant business facade methods obtain Workspace only from validated ALS context; missing/invalid/stale scope raises a typed authorization/scope error before reading or writing.
3. Replace generic raw-driver exposure with narrow capabilities, e.g. control-plane repository interfaces and storage maintenance interface. Do not blanket-ban DB access: Tenant resolver, membership/grant lookups, migrations and global registry have legitimate system duties.
4. Split `driverSearch` by explicit Tenant/system contract; Tenant search requires validated Workspace; system index access must be narrow and documented.
5. `corrupt()` remains test/maintenance-only and must not be callable from Tenant request scope; confirm actual usage before moving/removing.
6. Keep legacy default namespace readable only through a separately approved compatibility/system path, never as an implicit Tenant.

**Do not implement** a global `if (!ALS) throw` in the raw driver: that would break pre-request control-plane resolution and provisioning. Enforce at classified Tenant-data boundaries.

**Acceptance**
- Unit tests: no context, default context, malformed Workspace, stale epoch -> deny before driver call.
- System resolver and registry tests still pass through explicit least-privilege capability.
- Raw-driver AST inventory has zero unclassified callsites; every remaining direct caller has named capability and justification.
- Tenant Store/search/blob/export paths cannot touch default namespace.
- Negative assertions inspect physical PostgreSQL `workspace_id` placement, not only API response bodies.

### Wave TI-C — public routes, workers, timers and retries

**Target areas** (final list must come from AST): public booking/resource routes, webhooks, payment callbacks, scheduler, search restore/index rebuild, workflow jobs, queue consumers and retry handlers.

**Proposed changes**
- Public resource: validate credential/signature AND resolve active approved Tenant↔Workspace mapping before entering Workspace scope. Missing, revoked, ambiguous or stale mapping denies; never default-fallback.
- Background job: job payload carries immutable server-issued Workspace identity and expected Tenant generation; worker re-resolves active status on each execution/retry and enters fresh scope around the entire job promise.
- Empty-registry scheduler must perform no Tenant business reads/writes. Remove compatibility business tick or restrict it to explicitly classified system metadata.
- Timer callbacks must capture only explicit Workspace ID and re-enter scope inside callback; do not assume ALS crosses timer/queue boundary.
- retries use same idempotency key but revalidate scope/epoch each attempt.

**Acceptance**
- A/B workers and retry interleaving cannot cross namespaces.
- invalid public token/mapping denies before business Store access.
- empty registry creates no default-namespace Tenant records.
- callback/retry after Tenant suspension or epoch increment denies.

### Wave TI-D — default namespace data and migration safety

No migration/SQL in this proposal. Before any change:
1. inventory all default namespace keys and callers read-only in a separately approved disposable environment;
2. classify system metadata vs legacy business records;
3. map each business record to a verified Tenant/Workspace provenance; ambiguous records are quarantined;
4. produce dry-run manifest with counts, checksums, source/target namespace and unresolved count;
5. obtain backup, migration, rollback and data-owner approval;
6. migrate transactionally and verify reconciliation invariants;
7. only then disable compatibility read path.

**Acceptance:** zero unmapped business records silently adopted by a Tenant; source/target checksums reconcile; rollback restores exact prior state; default contains no Tenant business writes after cutover.

## 5. Other CORE findings — proposed dispositions

| Finding | Current evidence/status | Exact remediation proposal | Required tests / acceptance |
|---|---|---|---|
| AUDIT-002 TAC keyring / startup and harness | Historical CONFIRMED in defect register; current runtime not rerun | Document `AIWS_TAC_KEYRING_PATH` and `AIWS_TAC_ENV` in both env examples and deployment docs; add a test-only keyring fixture generator with strict permissions; pass explicit test keyring env into local e2e harness; do not add production fallback | startup succeeds with valid test keyring; fails closed for missing/invalid production keyring; harness reports child stderr on startup failure; no real key material in repo |
| AUDIT-004 PostgreSQL dependency in tac-keys test | Historical CONFIRMED; current suite not rerun | Separate pure unit tests from PG integration test; PG test must be explicitly opt-in and fail (not silently skip) when CI declares PG required; ensure CI has a dedicated disposable PG service | unit suite passes without PG; dedicated PG job runs parity assertions; required job cannot silently skip |
| AUDIT-005 unaffiliated user/default namespace | Historical CONFIRMED, but current main has durable Tenant guard changes; reclassify NOT VERIFIED pending targeted regression | No-membership user must not obtain Tenant data scope; session discovery may list zero Workspaces but all Tenant endpoints deny; system/default access only through operator capability | HTTP login then zero memberships: Tenant GET/POST 403; no default reads/writes; explicit platform operator route still works only for authorized operator |
| AUDIT-006 membership cache/global role fallback | Historical CONFIRMED; current auth source now uses durable resolver in guardApi; other consumers require AST audit | Remove global role fallback for Tenant authorization; role must come from durable membership/grant; cache may accelerate only if version/epoch validated and revocation invalidates it | cold-cache/restart, role downgrade, revoked membership, cross-Tenant role mismatch all deny; no global admin role inherited into Tenant |
| AUDIT-008 cookie-session awaited boundary | Source-confirmed design weakness, runtime NOT VERIFIED | Wave TI-A cookie wrapper | production-built HTTP A/B + concurrency matrix |
| AUDIT-009 API v1 awaited boundary | Source-confirmed design weakness, runtime NOT VERIFIED | Wave TI-A v1 wrapper | API key A/B + invalid/revoked/expired key + concurrency |
| AUDIT-010/011/012 | IDs referenced by program, exact current descriptions not captured in fetched register excerpt | Do not invent defect titles or patches. Retrieve their complete entries from current audit register and map each to exact current main files before proposing changes | Each needs current source proof, owner impact, regression test and acceptance; status remains NOT VERIFIED in this package |

**Important:** defect register snapshot read in this run lists AUDIT-001…007 only; it does not contain AUDIT-008/009 or 010–012 in the fetched text. Therefore the latter must be reconciled with current audit master report / source of truth before changing their status. The route matrix is separate evidence and not a substitute for the canonical defect register.

## 6. Test plan and acceptance matrix

Tests below are proposed, not run. Use synthetic Tenant A/B identities only.

| Layer | Test | Expected |
|---|---|---|
| Context unit | `runWithWorkspace(A, async () => await nested())` | every nested await sees A |
| Context unit | rejected handler followed by unrelated request | no context bleed |
| Cookie HTTP | session A reads/writes A | allowed; physical A |
| Cookie HTTP | session A reads/updates/deletes B | deny; B unchanged |
| Cookie HTTP | user with no membership | deny before Store; no default data |
| Cookie concurrency | A/B barrier-controlled overlapping requests | no cross-tenant result/write |
| v1 HTTP | key A reads/writes A | allowed; physical A |
| v1 HTTP | key A attempts Workspace B | deny; B unchanged |
| v1 auth | disabled/revoked/expired key, deleted owner, stale mapping | deny before handler |
| Store | Tenant facade with no scope/default scope | typed fail-closed error before driver |
| Store | explicit system resolver capability | allowed only for permitted control-plane tables |
| Search | A query cannot return B document; B cannot infer A counts | strict per-Workspace |
| Notifications | unread/list/count are A/B isolated | no foreign identifiers or counts |
| Files | metadata/blob/signed URL paths are A/B isolated | no cross-tenant object access |
| Public route | invalid token or pending mapping | deny before Store side effect |
| Worker | A/B concurrent jobs and retry after epoch change | isolated; stale retry denied |
| Migration rehearsal | dry-run only first | zero unexplained/unmapped rows; checksums stable |
| Runtime | production-built Next server over real HTTP | all representative tests run against built server |
| DB | disposable PostgreSQL 16 and 17 | physical namespace assertions pass |

### Safety gates for tests

- Never run the current `postgres-tenancy.test.ts` against an unknown/shared database: it contains `TRUNCATE ... CASCADE`.
- Before any PG test, owner must separately approve a disposable local `aiws_audit` database and both environment gates:
  - `AIWS_TEST_FIXTURE_OWNER_APPROVED=1`
  - `AIWS_TEST_FIXTURE_ENABLED=1`
- These gates do not authorize shared, remote, CI, staging or production databases.
- No fixture, destructive SQL, migration, DDL, credentials, production build/runtime or external integration test was run in this task.
- Do not weaken or skip tests to obtain green CI.

## 7. Implementation order and gates

1. **AST unblock:** exact detached checkout of baseline + TypeScript 5.9.3 lockfile install + Program/TypeChecker + full Store/raw-driver graph. This is a prerequisite for claiming completeness.
2. **TI-A request boundary:** shared cookie and v1 canonical awaited scope; unit tests first.
3. **TI-B data fence:** classify every Store/raw-driver callsite, then scoped Tenant repositories and narrow system capabilities.
4. **TI-C async/public:** worker, scheduler, timer, webhook and public mapping paths.
5. **TI-D migration:** separate owner approval, read-only inventory, dry run, backup, transactional migration and rollback.
6. **HTTP/PG acceptance:** built server + synthetic A/B + physical PostgreSQL assertions + independent QA.
7. Only after all required gates pass may AUDIT-008/009 be considered closed. No code change alone closes a runtime isolation finding.

Each wave requires a separate explicit owner approval before modifying product code/tests/CI/DB. UI files are out of scope.

## 8. Stage ledger (121-step package, grouped without false completion claims)

| Stages | Status | Evidence / result |
|---|---|---|
| 1–7 live refs, PR #136, prior handoffs, current programs | PARTIAL | Baseline main SHA confirmed from live refs in current task context; PR #136 and full 159-stage program not re-fetched in this pass |
| 8–10 runner and AST prerequisites | BLOCKED | No repo checkout / runner capability; no grep substituted for AST |
| 11–21 Compiler API and symbol graph | BLOCKED | Program, TypeChecker, manifests and graph not created |
| 22–38 entrypoints, ALS and auth flow | PARTIAL SOURCE REVIEW | Cookie/v1 source chains read; runtime propagation, bundle identity and complete callback graph not proven |
| 39–61 Store, raw driver, system and data classification | PARTIAL SOURCE REVIEW | Store fallback and raw driver confirmed; complete caller inventory not available |
| 62–65 AUDIT-008/009 and historical runtime reconciliation | PARTIAL | Current source weaknesses identified; historical runtime claims not reproduced |
| 66–83 patch proposals and exact diff preparation | PARTIAL | File-level proposals prepared; no executable product diff applied; exact per-line patch awaits complete AST caller list |
| 84–105 tests and runtime/DB protocol | PLAN COMPLETE / NOT RUN | Matrix and safety gates documented; no tests/DB/fixtures executed |
| 106–114 other findings, quotas, SSRF, threat model, approvals | PARTIAL | AUDIT-002/004/005/006 mapped; 010–012 descriptions not retrieved; quota/SSRF review not completed |
| 115–121 reconciliation, residual risks, owner package, no-go gates | PARTIAL | Main baseline fixed; Tenant isolation NOT VERIFIED; SaaS admission NO-GO; no mutation performed |

## 9. Remaining blockers / owner decisions

1. Provide controlled runner or offline Git bundle + full npm cache for exact main SHA and TypeScript 5.9.3.
2. Approve separate product-code/test wave after AST inventory and per-file diff review.
3. Approve disposable local PostgreSQL test DB and fixture gates before any destructive suite.
4. Retrieve canonical AUDIT-010/011/012 entries and reconcile AUDIT-008/009 with the canonical defect register.
5. Keep shared Coordination registers coordinator-owned; this handoff is an inbox artifact only.

## 10. Final verdict

- **Prepared:** concrete remediation architecture, file-level change proposals, test matrix, acceptance criteria, rollback/migration gates.
- **Applied:** none.
- **AST:** BLOCKED / NOT RUN.
- **AUDIT-008:** OPEN / source-level awaited-boundary risk; runtime NOT VERIFIED.
- **AUDIT-009:** OPEN / source-level awaited-boundary risk; runtime NOT VERIFIED.
- **Other CORE findings:** AUDIT-002/004/005/006 have proposals; AUDIT-010/011/012 require canonical definitions before safe remediation.
- **Tenant Isolation:** NOT VERIFIED.
- **SaaS customer-data admission:** NO-GO pending AST + production-built HTTP A/B + disposable PostgreSQL physical-isolation acceptance.
