# CORE — P0 Tenant Isolation: AST and isolation result

**Report ID:** CORE-P0-TI-00-AST-AND-ISOLATION-RESULT-20261227  
**Date:** 2026-12-27  
**Repository:** `avsuglobov/Var3-Qwen`  
**Role:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Requested analysis baseline:** `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`  
**Publication branch:** `Coordination`  
**Status:** **AST BLOCKED — no TypeScript Program/TypeChecker execution; historical audit evidence consolidated; no new runtime tests**

## 1. Executive summary

The requested baseline is still the live `main` HEAD. The current execution environment still cannot provide a controlled Git checkout or the lockfile-matched TypeScript compiler. This was rechecked in this run; it is not inferred solely from R7.

A real execution-capable alternative was sought. The available GitHub integration exposes repository/file/tree/commit/workflow metadata reads and file publication, but no remote shell, Codespaces, runner allocation, repository clone transport, package installation, or arbitrary command execution. GitHub Actions tools available here are read-only run/job/log/artifact retrieval; no workflow-dispatch execution tool is exposed. The local container has no project worktree and cannot resolve `github.com`.

Consequently:
- no detached checkout of the exact baseline was created;
- `git rev-parse HEAD` and clean-worktree verification could not be completed;
- no `npm ci` was run;
- no TypeScript 5.9.3 compiler was installed or used;
- no TypeScript `Program` or `TypeChecker` was created;
- no source file was parsed by TypeScript Compiler API;
- no AST Store callsite inventory or call graph was generated.

The prior source review and historical runtime reports do contain important risk evidence. They are summarized below without upgrading them into a new AST result or fresh runtime reproduction.

**AUDIT-008: CONFIRMED as a historical audit finding; current runtime reproduction: UNKNOWN / NOT RUN.**  
**AUDIT-009: CONFIRMED as a historical audit finding; current runtime reproduction: UNKNOWN / NOT RUN.**  
**TENANT ISOLATION VERIFIED: NOT VERIFIED.**  
**SAAS DATA ADMISSION: NO-GO.**

## 2. Baseline and checkout evidence

Live GitHub branch API was queried immediately before publication:

| Ref | Live SHA | Result |
|---|---|---|
| `main` | `bf9391cc7f2c772fd0f2587098a0793fb3f18394` | Exact requested baseline confirmed |
| `Coordination` before publication | `2a1e05558b37d10b74bfec349f598af13bf0ef91` | Current documentation branch confirmed |

- Main commit: https://github.com/avsuglobov/Var3-Qwen/commit/bf9391cc7f2c772fd0f2587098a0793fb3f18394
- Main recursive tree: `5585c9596f51597b047af49802cb4f1acf141cc6`; 2,100 entries; GitHub reported `truncated=false`.
- The tree and branch metadata are remote Git evidence only. They are not a local worktree.
- Local `pwd` returned `/`.
- Local `git rev-parse --show-toplevel` returned `fatal: not a git repository`.
- A project checkout search under the accessible filesystem found no `Var3-Qwen` directory.
- `git rev-parse HEAD` and `git status --porcelain` were not executable against the target because no worktree exists.

No other branch or commit was substituted for the required baseline.

## 3. Environment and toolchain

Observed in the current container:

| Check | Result |
|---|---|
| Node.js | `v22.16.0` |
| npm | `10.9.2` |
| global `tsc` | `5.8.3` |
| project checkout | absent |
| Git worktree root | absent |
| DNS `github.com` | no address returned |
| npm registry | prior exact-version lookup timed out |
| cached TypeScript 5.9.3 | not present in the previously inspected npm cache |
| TypeScript 5.9.3 Program | NOT CREATED |
| TypeChecker | NOT CREATED / NOT USED |

The previously fetched exact-baseline package metadata records:
- `web/package.json` blob: `c8b4a167832eb2997523bd6a143d839339e34546`;
- `web/package-lock.json` blob: `201b2c324c2e2ae476bfd38f3905624b8c9c5303`;
- `web/tsconfig.json` blob: `b146f9d66207f03c0c7f4715ecd97fc28747456c`;
- lockfile TypeScript version: `5.9.3`;
- Node engine recorded in the package: `>=22.12`, so observed Node 22.16.0 meets that engine requirement.

Using global TypeScript 5.8.3 would violate the exact lockfile toolchain requirement and was not done. No `npm ci` was attempted without the repository checkout and network/package source.

### Alternative execution environment search

The available connected GitHub toolset was inspected. It supports GET retrieval of repository resources, source files, trees, commits, workflow runs, job summaries/logs and artifacts. It does not expose a Codespaces/runner/shell/terminal command execution facility. No existing workflow-dispatch action is exposed. Reading GitHub files or workflow logs cannot execute the requested scanner against this checkout.

**Exact external blocker:** a controlled runner with GitHub and npm access, or a verified offline Git bundle for the exact commit plus a complete lockfile-matched npm offline package cache containing TypeScript 5.9.3 and all dependencies. The runner must prove detached exact HEAD and clean worktree before analysis.

## 4. TypeScript Program / TypeChecker result

**NOT RUN.** There is no TypeScript Compiler API execution evidence.

| Required item | Result |
|---|---|
| Exact detached checkout | NOT CREATED |
| `git rev-parse HEAD` | NOT RUN — no worktree |
| Clean worktree check | NOT RUN — no worktree |
| `npm ci` | NOT RUN |
| TypeScript 5.9.3 loaded | NO |
| TypeScript Program | NOT CREATED |
| TypeChecker | NOT CREATED / NOT USED |
| TypeScript source files parsed | 0 |
| AST manifests | NOT GENERATED |

The value 0 for parsed files describes the absence of AST execution. It does **not** mean there are no Store callsites.

## 5. AST inventory and metrics

The complete AST inventory requested in the task is **UNKNOWN / NOT MEASURED**.

| Metric | Result |
|---|---|
| Store callsites | UNKNOWN / NOT MEASURED |
| Unique caller symbols | UNKNOWN / NOT MEASURED |
| Unique callee symbols | UNKNOWN / NOT MEASURED |
| Full route → service → Store call graph | NOT BUILT |
| Worker/callback/retry call graph | NOT BUILT |
| Dynamic imports resolved by TypeChecker | NOT RUN |
| Re-export and alias resolution | NOT RUN |
| Unresolved AST edges | UNKNOWN / NOT MEASURED |
| Unclassified AST nodes/callsites | UNKNOWN / NOT MEASURED |

Historical search/manual inventory from earlier handoffs (not AST, and not newly recomputed here) recorded 2,096 Git tree entries, 1,004 entries under `web/`, 660 JS/TS source candidates, 127 API route files, 153 search-candidate files and 55 search-candidate API routes. These figures must not be used as AST reachability or complete Store-callsite counts.

Prior manual source review covered these key files:
- [store.ts](https://github.com/avsuglobov/Var3-Qwen/blob/bf9391cc7f2c772fd0f2587098a0793fb3f18394/web/lib/server/store.ts)
- [workspaces/context.ts](https://github.com/avsuglobov/Var3-Qwen/blob/bf9391cc7f2c772fd0f2587098a0793fb3f18394/web/lib/server/workspaces/context.ts)
- [auth.ts](https://github.com/avsuglobov/Var3-Qwen/blob/bf9391cc7f2c772fd0f2587098a0793fb3f18394/web/lib/server/auth.ts)
- [api-keys.ts](https://github.com/avsuglobov/Var3-Qwen/blob/bf9391cc7f2c772fd0f2587098a0793fb3f18394/web/lib/server/api-keys.ts)
- [tenant-context.ts](https://github.com/avsuglobov/Var3-Qwen/blob/bf9391cc7f2c772fd0f2587098a0793fb3f18394/web/lib/server/tenant-context.ts)
- [tenant-context-store.ts](https://github.com/avsuglobov/Var3-Qwen/blob/bf9391cc7f2c772fd0f2587098a0793fb3f18394/web/lib/server/tenant-context-store.ts)
- [workspaces/index.ts](https://github.com/avsuglobov/Var3-Qwen/blob/bf9391cc7f2c772fd0f2587098a0793fb3f18394/web/lib/server/workspaces/index.ts)
- [workflow scheduler](https://github.com/avsuglobov/Var3-Qwen/blob/bf9391cc7f2c772fd0f2587098a0793fb3f18394/web/lib/server/workflows/scheduler.ts)
- [public booking route](https://github.com/avsuglobov/Var3-Qwen/blob/bf9391cc7f2c772fd0f2587098a0793fb3f18394/web/app/api/book/%5Bslug%5D/route.ts)

These are source-review references, not an exhaustive AST register. Exact line/callsite references must be generated by the future scanner from the controlled checkout.

## 6. Store callsite inventory — available source facts only

A complete per-callsite table cannot be truthfully produced without the required AST pass. The following are the previously reviewed high-value boundaries; each remains subject to full caller/callee tracing:

| Area | Previously observed behavior | Context / trust classification | Remaining proof |
|---|---|---|---|
| Store API getter | Uses current Workspace and falls back to `DEFAULT_WORKSPACE_ID` when absent | Tenant business Store risk; legacy default compatibility also exists | All callsites and operation types |
| Store search path | Search namespace similarly falls back to default when context is absent | Tenant business Store risk | All search consumers and raw search paths |
| Raw Store driver | General driver can bypass Workspace-scoped facade | SYSTEM/control-plane and potential bypass boundary | Every caller, SQL scope and authorization |
| Cookie-session guard | Establishes context using `enterWorkspaceContext`, awaits durable Tenant resolution, updates context | Authenticated Tenant request boundary | Complete handler continuation and parallel request runtime |
| API v1 guard | Resolves key-bound Workspace and durable authorization, then enters context before returning to awaited wrapper/handler | API-key Tenant boundary | Every v1 route and async descendant |
| Tenant resolver | Reads control-plane metadata through PostgreSQL raw driver before Tenant scope exists | SYSTEM / CONTROL PLANE | Capability narrowing and all callers |
| Global Workspace registry | Uses explicit global/default metadata operations | SYSTEM / GLOBAL REGISTRY | Keyspace isolation and all callers |
| Public booking | Resolves approved mapping and wraps business operation in `runWithWorkspace` | PUBLIC RESOURCE | Other public/webhook/payment/messenger entrypoints |
| Workflow scheduler | Named Workspace ticks use explicit Workspace scope; empty-registry compatibility path may tick default without ALS | BACKGROUND WORK / LEGACY DEFAULT | Whether the default tick can reach Tenant business data |
| Search sync and other timers | Prior review found named Workspace restore and a context-free compatibility restore | BACKGROUND WORK | All timers, queues, callbacks, retries and indirect Store calls |

No numeric Store callsite count is asserted. No fabricated zeroes or empty registers are supplied.

## 7. Call graph and unresolved edges

The complete graph is NOT BUILT. Existing manual summaries describe these representative paths:

1. Cookie-session route: `guardApi → enterWorkspaceContext → awaited durable Tenant resolver → updateWorkspaceContext → route handler → nested service → Store`.
2. API v1: `withV1 → guardV1 → durable Tenant resolver → enterWorkspaceContext → awaited handler → Store`.
3. Public booking: slug → approved Tenant mapping → `runWithWorkspace(mappedWorkspaceId)` → booking Store.
4. Workflow scheduler: named Workspace tick → `runWithWorkspace`; empty-registry/default compatibility tick can execute without ALS.
5. Search sync timer: named Workspace restore uses scope; default compatibility restore is context-free.
6. Tenant resolver: pre-request PostgreSQL control-plane lookup uses raw `getServerStore().driver` before request scope exists.

Unresolved edges include indirect service imports, dynamic imports, re-exports, closures, callback registrations, event handlers, retry wrappers, worker startup and route-to-service call chains. Their count is UNKNOWN, not zero.

## 8. AUDIT-008 — cookie-session routes

**Audit status: CONFIRMED (historical audit finding). Current runtime reproduction: UNKNOWN / NOT RUN.**

Previously reviewed source facts:
- cookie-session guard establishes Workspace context using `enterWorkspaceContext`;
- durable Tenant authorization/resolution is awaited;
- context is then updated;
- the reviewed wrapper does not establish that the complete route-handler Promise and every nested service execute inside one explicit `runWithWorkspace` scope;
- Store API/search can fall back to `DEFAULT_WORKSPACE_ID` if Workspace context is missing.

Historical run-003 evidence, as recorded in CORE research handoff R2:
- reported production Next.js 15.5.29, Node.js 24.23.0 / npm 11.21.3, PostgreSQL 16.4;
- reported a 12-scenario Tenant A/B matrix;
- reported cross-tenant read/update/delete and shared list/notification leakage;
- reported Tenant A/B/v1 rows physically stored in `workspace_kv(default, aiws-db-v2)`.

This is a prior audit record, not a new reproduction in this run. The primary run-003 raw report was not found in the current `main/docs/audits` tree; the details above are traceable to the prior R2/R3 Coordination handoffs.

**Assessment:** the combination of a context-dependent guard boundary and a default-fallback Store is a serious, source-supported isolation risk. Historical run-003 recorded observed cross-tenant behavior. The exact current production runtime point of context loss, whether due to async propagation, middleware continuation, bundling/module identity or another boundary, remains unproven here.

Required follow-up:
- trace guard entry, after every await, guard return, caller continuation, first handler statement, nested service, Store getter and selected namespace;
- run parallel A/B request barriers and missing-context negative cases in a separately approved isolated runtime;
- inspect production Next server chunks and compare the actual ALS object/module identity at every trace point.

## 9. AUDIT-009 — API v1 keys

**Audit status: CONFIRMED (historical audit finding). Current runtime reproduction: UNKNOWN / NOT RUN.**

Previously reviewed source facts:
- `guardV1` validates the presented key, enabled state, owner and explicit key-bound Workspace;
- durable Tenant/Workspace authorization is awaited;
- after authorization, the guard calls `enterWorkspaceContext`;
- `withV1` awaits the guard and then awaits the supplied handler; the reviewed wrapper did not explicitly enclose the complete handler Promise in `runWithWorkspace`;
- Store fallback remains available if context is absent.

Historical run-003, as recorded in R2, reported v1 key-bound data reaching the shared default pool and v1 list operations returning shared-pool data. This was not rerun here.

**Assessment:** the key-bound Workspace check is necessary but does not, by itself, prove that all downstream Store operations execute under that Workspace. Historical audit evidence records a failure; the exact async boundary and every affected v1 route remain to be established by AST plus controlled runtime trace.

Required follow-up:
- enumerate all `withV1` route registrations and all nested services/Store calls;
- test valid A key against A, A key against B, missing/disabled/revoked/expired keys and invalid mappings;
- verify CRUD/list/search/notification paths and physical namespace placement;
- verify handler, nested async work and callback scopes after each await.

## 10. Other context and isolation risks

| Risk | Existing evidence | Status |
|---|---|---|
| Silent default fallback for Tenant Store calls | Previously reviewed Store getter/search behavior | SOURCE-CONFIRMED RISK |
| Raw driver bypass | Store exposes general driver; resolver and registry use it for privileged metadata | SOURCE-CONFIRMED DESIGN RISK; per-caller impact incomplete |
| Duplicate ALS module in Next output | One source-level ALS declaration found in prior search; runtime chunk identity not inspected | UNKNOWN |
| Empty-registry scheduler default tick | Prior source review describes unscoped compatibility tick that reaches workflow business logic | SOURCE-REVIEWED HIGH RISK; full graph not built |
| Public booking mapping | Explicit approved mapping and `runWithWorkspace` in reviewed route | SOURCE-REVIEWED POSITIVE PATTERN; not a whole-public-surface proof |
| Epoch fencing | Prior review reports central resolver SQL checks active Tenant/membership/mapping but omits equality of membership and Tenant generation epochs | SOURCE-REPORTED GAP; all callers/races not tested |
| Registration / first Workspace / activation | Raw control-plane transactions with service-level checks | SYSTEM / PROVISIONING; actor provenance and callsites need full graph |
| Other timers, webhooks, events and pollers | Partial search/manual candidates only | UNKNOWN |

## 11. Runtime evidence and what actually ran

### 11.1 Historical run-003 (from R2/R3 handoff)

The prior research handoff reports production-built Next + PostgreSQL 16.4 and cross-tenant read/update/delete plus list/notification leakage, with physical default-pool placement. It is historical evidence on source baseline `a31262264c97db5b0fa04ea3b80563a5a239b660`, not a fresh run on the current build.

A previous compare recorded `a31262264c97db5b0fa04ea3b80563a5a239b660...bf9391cc7f2c772fd0f2587098a0793fb3f18394` as two documentation-only commits, with no product-code path changed. That supports source-code applicability, but it does not recreate the old runtime, environment, database state or build ID.

### 11.2 run-002

No primary run-002 report or raw evidence artifact was located in the current `main` audit tree during this retrieval. No run-002 result is asserted.

### 11.3 run-001 — distinct older runtime test

The repository contains `docs/audits/runs/2026-12-22-run-001`, based on `main@16d9470c` and the file driver, not the required current baseline or PostgreSQL path. Its report records:
- 10/10 PASS in a two-user scenario and 8/8 PASS in a one-user/two-workspace scenario;
- cross-workspace task GET/PUT attempts returned 404;
- list checks did not leak the seeded task;
- lead seeding returned 400 due to missing required `channel`, so the lead-list negative check was over empty data;
- a default-namespace access concern was separately recorded as AUDIT-005;
- PostgreSQL Tenant isolation was explicitly NOT runtime-verified.

This older file-driver result neither overrides the later run-003 report nor proves current PostgreSQL Tenant isolation.

### 11.4 PostgreSQL 16/17 audit files

The repository also contains Block A / OFQ-1 PostgreSQL security rehearsal reports for disposable PostgreSQL 16.16 and 17.12. Those results concern a different subsystem and audit scope. They are **not** Tenant A/B HTTP isolation evidence and must not be cited as AUDIT-008/009 acceptance.

### 11.5 Actions in this task

Only read-only environment checks and GitHub source/tree/document retrieval were performed. No tests, build, HTTP server, browser, SQL, database connection, migrations, fixtures or runtime trace were run. This respects the current owner decision, which permits read-only P0-TI-00 and a written fixture plan only.

## 12. Remediation plan — design only, no implementation authorized

### TI-01 — canonical awaited request boundary

- **Problem:** a guard establishes ALS but the full awaited handler chain is not explicitly scoped.
- **Candidate files:** `web/lib/server/auth.ts`, `web/lib/server/api-keys.ts`, `web/lib/server/workspaces/context.ts`, shared route-wrapper modules identified by future AST.
- **Minimal design:** authenticate and durably resolve the principal/tenant/workspace first; then invoke the entire handler Promise inside one canonical `runWithWorkspace(validatedWorkspaceId, () => handler(ctx))` boundary. Do not rely on ambient `enterWith` state surviving an awaited guard return.
- **Compatibility:** retain existing authentication, role checks, response/error contracts and public/system routes. Do not wrap pre-request control-plane resolution in Tenant scope.
- **Acceptance:** every protected route uses the canonical wrapper; scope remains identical after awaits/nested services; thrown/rejected handlers do not leak scope; concurrent A/B requests remain isolated.

### TI-02 — fail-closed Tenant Store

- **Problem:** absent context can silently select default for business Store/search operations.
- **Candidate files:** `web/lib/server/store.ts`, Store facade/search/blob/export/secrets modules discovered by AST, plus explicit system repositories.
- **Minimal design:** distinguish Tenant business access from explicit privileged system/control-plane access. Tenant-owned Store APIs require a validated context object and fail closed before any read/write if absent, stale, revoked or mismatched. Do not silently substitute default.
- **Compatibility:** preserve legacy/default data access only through an explicit, narrow compatibility capability; preserve SQLite/file mode behavior for supported non-SaaS/local flows. Keep PostgreSQL control-plane lookup available through a separate narrow repository. Do not blanket-ban all context-free driver use.
- **Acceptance:** missing/stale context denies; no Tenant-owned marker appears in default; authorized system registry/resolver operations still pass; direct raw-driver consumers are enumerated and restricted.

### TI-03 — API v1 boundary

- **Problem:** API key Workspace validation is not sufficient proof of context across the full handler Promise.
- **Candidate files:** `web/lib/server/api-keys.ts`, all v1 route files and their nested services discovered by AST.
- **Minimal design:** bind the verified key to a durable Tenant + Workspace principal, then run the entire handler under the canonical scope from TI-01.
- **Acceptance:** positive A→A and B→B; negative A→B; revoked/expired/disabled key denied; all CRUD/list/search/notification paths remain in the bound namespace.

### TI-04 — system/default capability separation

- **Problem:** raw driver and default namespace currently combine several different trust domains.
- **Candidate files:** `tenant-context-store.ts`, `workspaces/index.ts`, control-plane/provisioning modules, Store raw-driver exports.
- **Minimal design:** introduce narrow interfaces for Tenant resolver, global registry and provisioning. Explicitly classify default keyspaces; no generic business Store capability should be implied by access to registry metadata.
- **Compatibility/migration:** no automatic legacy-data migration or deletion. Keep existing data readable only under a separately approved, explicit legacy policy.
- **Acceptance:** system positive tests and Tenant negative tests; registry metadata cannot expose business records.

### TI-05 — public and asynchronous consumers

- **Problem:** timers, workers, callbacks, retries and public routes may start outside a request ALS scope.
- **Candidate files:** workflow scheduler and all pollers/webhooks/events/timers discovered by AST.
- **Minimal design:** require verified external token/signature plus approved active mapping for public business access; resolve a fresh Workspace context for each job/retry; quarantine unscoped legacy default business ticks.
- **Acceptance:** every worker entrypoint has an explicit principal/scope policy; missing mapping denies; parallel A/B jobs never cross namespaces.

### TI-06 — generation/epoch fencing

- **Problem:** prior source review reports a missing equality check between membership scope epoch and Tenant generation epoch in the central request resolver.
- **Candidate files:** `tenant-context.ts`, control-plane lifecycle/membership mutation modules and all resolver callers.
- **Minimal design:** enforce active Tenant + active membership + approved mapping + matching generation epoch at the durable boundary and in relevant transactional mutation paths.
- **Acceptance:** stale epoch, revoked membership and race/replay cases deny before business data access. Exact transaction placement requires schema/callsite review first.

### TI-07 — independent HTTP + PostgreSQL acceptance

- **Problem:** source/AST evidence alone cannot prove runtime tenant isolation or physical data placement.
- **Scope:** exact candidate SHA, production-built Next server and isolated disposable PostgreSQL, synthetic A/B identities only.
- **Acceptance:** independent positive/negative HTTP matrix across cookie, v1, public, worker, CRUD/list/search/notification/export/blob; concurrency barriers; missing-context/fallback checks; physical row/namespace assertions; build/runtime identity recorded; independent QA sign-off.
- **Approval:** this execution is not authorized by the current owner decision and requires a separate explicit approval.

### Central Store enforcement

A central Store boundary is a strong defense-in-depth option, but only after the AST inventory classifies every callsite. The safe design is not “no ALS means no storage under all circumstances.” It is:
1. Tenant business repositories require validated Tenant/Workspace scope;
2. control-plane, provisioning and global registry use narrow explicit capabilities;
3. public resource access requires validated mapping/token before scope entry;
4. each background job/retry establishes a fresh scope;
5. default compatibility is never an implicit Tenant identity.

## 13. Acceptance matrix — planned, not executed

| Scenario | Expected result | Current status |
|---|---|---|
| Cookie session A reads A | Allow | NOT RUN on current baseline |
| Cookie session A reads/updates/deletes B | Deny; B unchanged | NOT RUN on current baseline |
| Cookie session B reads A lists/search/notifications | No A data | NOT RUN on current baseline |
| Concurrent A/B requests across awaited barriers | No context crossover | NOT RUN |
| Missing Workspace context on Tenant business Store | Fail closed; no default fallback | NOT RUN |
| Stale/revoked membership or Tenant | Deny before Store | NOT RUN |
| API v1 key A accesses A | Allow | NOT RUN on current baseline |
| API v1 key A accesses B | Deny | NOT RUN on current baseline |
| API v1 revoked/expired/disabled key | Deny | NOT RUN |
| Nested service/callback/retry | Same validated Workspace or fresh per-job scope | NOT RUN |
| Public mapping approved and token valid | Only mapped Workspace | NOT RUN on current baseline |
| Public mapping absent/revoked/token invalid | Deny | NOT RUN |
| Named background jobs A/B | Each isolated to own Workspace | NOT RUN |
| Empty-registry scheduler/default compatibility | No Tenant business access | NOT RUN |
| System resolver/global registry | Explicit capability works, no Tenant business access | NOT RUN |
| Generation epoch mismatch | Deny | NOT RUN |
| Physical PostgreSQL placement | Tenant rows only in expected Workspace namespace | NOT RUN on current baseline |
| SQLite/file compatibility | Existing approved local flows preserved | NOT RUN |
| Exception/rejection cleanup | No leaked request scope | NOT RUN |

## 14. Limitations and non-verified areas

- No TypeScript AST/TypeChecker analysis.
- No complete Store callsite register or call graph.
- No current production Next.js runtime trace.
- No ALS runtime module identity or duplicate-bundle proof.
- No current HTTP/Playwright tests.
- No PostgreSQL connection or physical placement assertion.
- No new fixture, synthetic record, SQL, migration, schema change or database operation.
- No direct primary run-003 raw report found in current `main/docs/audits`; run-003 facts are cited as recorded by prior R2/R3 handoffs.
- No run-002 primary artifact located in current audit tree.
- The old run-001 file-driver result and Block A PG16/17 results are different audit scopes and cannot close AUDIT-008/009.
- No claim is made that historical runtime observations were repeated on the current build.
- The current owner decision remains read-only for CORE; runtime tests, DB access and fixtures require separate approval.

## 15. Final GO / NO-GO

| Status field | Final value |
|---|---|
| AST | **AST BLOCKED** |
| AUDIT-008 | **CONFIRMED — historical audit finding; current runtime reproduction UNKNOWN / NOT RUN** |
| AUDIT-009 | **CONFIRMED — historical audit finding; current runtime reproduction UNKNOWN / NOT RUN** |
| TENANT ISOLATION | **NOT VERIFIED** |
| SaaS data admission | **NO-GO** |

No product code, tests, CI/workflows, configuration, SQL/DDL, database, fixtures or infrastructure were changed. No build, test, HTTP runtime, browser test, database operation or migration was run. No branch or PR was created. No merge, rebase or deployment was performed. No shared Coordination register was edited.

### Next unblock

Provide a controlled execution runner with GitHub/npm access, or a verified offline Git bundle and complete npm cache including TypeScript 5.9.3. The next authorized AST run should be read-only and produce machine-readable callsite and call-graph manifests outside the source tree. Runtime/HTTP/PostgreSQL acceptance remains a separate owner-approval gate.

---

**Evidence basis:** exact-baseline branch/tree metadata; current Coordination mandatory gate and owner decision; prior CORE R2/R3/R7 handoffs; `docs/audits/runs/2026-12-22-run-001`; Block A PostgreSQL rehearsal reports (used only to delimit scope).
