# CORE P0-TI-00 — Independent Tenant Isolation research handoff

**Report ID:** CORE-P0-TI-00-RESEARCH-20261227-R2  
**Date:** 2026-12-27  
**Role:** CORE — Architecture, Security, DB, Storage, API  
**Scope:** read-only investigation of AUDIT-008 / AUDIT-009; written-only disposable PostgreSQL fixture plan  
**Overall status:** **BLOCKED / PARTIAL — not a PASS**  
**Product readiness:** **AUDIT-008/009 OPEN; SaaS customer-data admission NO-GO**

## 1. Executive conclusion

The task was restarted from live Coordination and the current product baseline. Current `main` is `bf9391cc7f2c772fd0f2587098a0793fb3f18394`, not the previously investigated `a31262264c97db5b0fa04ea3b80563a5a239b660`. GitHub compare proves the two commits between those baselines add only two audit archive Markdown files; no product-code path changed. Prior source findings therefore remain applicable to the current product-code tree, but are not a fresh runtime pass.

A fresh read-only source review of the principal Store/context/auth/control-plane paths at current `main` confirms:
- Store API and search still resolve absent ALS context to `DEFAULT_WORKSPACE_ID`;
- cookie-session and API-key guards rely on `enterWith` across awaited guard boundaries rather than enclosing the complete handler in `runWithWorkspace`;
- public booking uses an explicit approved Tenant mapping and `runWithWorkspace`;
- Tenant resolver and global Workspace registry use raw driver/system metadata access before or outside Tenant request scope; these paths must be separated from tenant business data, not indiscriminately disabled;
- the central request-context SQL checks active Tenant, active membership and approved Workspace mapping, but does **not** compare `tm.scope_generation_epoch` with `t.generation_epoch`. This is a source-level epoch-fencing gap in that resolver.

**P0-AST remains BLOCKED:** no exact detached checkout, package installation or TypeScript compiler execution context exists here. No TypeScript `Program` or `TypeChecker` was run. Existing partial registers and this source review are not a complete AST graph.

**P0-ALS remains NOT RUN:** owner decision prohibits production runtime experiments, tests and PostgreSQL acceptance. No Next production server was started and no current runtime ALS identity evidence was collected. Historical run-003 evidence remains important but is not a fresh reproduction.

No implementation or database action was performed. No branch or PR was created. This handoff is for coordinator review only and does not close P0-TI-00.

## 2. Live baseline and Coordination gate

### 2.1 Live refs checked through GitHub Branch API

| Ref | Live HEAD | Finding |
|---|---|---|
| `main` | `bf9391cc7f2c772fd0f2587098a0793fb3f18394` | Current product baseline |
| `Coordination` before this handoff | `e161efa4ee71a5e7a4ef5c88fc24afd1472d0573` | Current documentation target |
| `core/P0-tenant-isolation-preparation` | `57f53663d69c5731f4d10500c4a9b32c30b8cf99` | Live branch exists; registry snapshot stale |
| `design/UI-002-skip-link-focus` | `400b05fc196badbc473d77c95d5341b6069433db` | Inventory only; not touched |
| `audit/full-project-main-audit-2026-12-26` | `8127d799c07514acc0fac86b9ddf433fc116a1ef` | Audit ref only; not touched |

### 2.2 Main baseline applicability

GitHub compare:
`a31262264c97db5b0fa04ea3b80563a5a239b660...bf9391cc7f2c772fd0f2587098a0793fb3f18394`

- status: ahead; 2 commits;
- only two files added, both under `docs/audits/archive/2026-12-26/`;
- no product-code file changed.

Tree IDs differ because of those documentation additions:
- a312 tree: `632a26857d5581d72180a658a7f7500b5b53f6ed`;
- bf939 tree: `5585c9596f51597b047af49802cb4f1acf141cc6`.

The current product-code paths therefore match the previous source baseline. The source observations below were rebound to current main by fetching the key files at `bf9391cc`.

### 2.3 Mandatory documents read

All mandatory Coordination documents and assigned CORE handoffs were read from `Coordination@5bfc8ef250bb63cb42e18068ee50487ac9981d6b`. During preparation Coordination advanced by one commit to `e161efa4ee71a5e7a4ef5c88fc24afd1472d0573`; compare shows that commit adds only `DESIGN-UI-002-PR137-REACCEPTANCE-20261227.md`. The current gate, owner decision, SaaS register, next steps, branch registry and previous CORE handoffs were re-fetched at the new HEAD; their blob SHAs are unchanged. The new DESIGN handoff was read and is unrelated to CORE P0-TI-00.

| Document | Blob SHA |
|---|---|
| `AGENT_MANDATORY_GATE.md` | `b872bab3afa06cd98193555fa3cc21599ae778cf` |
| `SAAS_LAUNCH_READINESS_REGISTER.md` | `63207bad91850a2c146df1416c81b878710e68d3` |
| `OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md` | `262fd664edf0d0fc346ae27ee79ff131abf50932` |
| `PROJECT_NEXT_STEPS.md` | `3661096a031ef309b88303cceba26a06a5e96f0d` |
| `MASTER_DEVELOPMENT_ROADMAP.md` | `07490c7f373b12f9021ab99d5d389ea7eb81a845` |
| `LIVE_BRANCH_REGISTRY.md` | `ccaa47bea74867ea12f7b82ed2153289efd19ba9` |
| `BRANCH_SYNC_MATRIX.md` | `bb64a35041ebb278cea7a687556058e6c580c8ab` |
| `README.md` | `efc7d6bdc4f572eede2808bb7cf7091e5fdfb46b` |
| `WORKSTREAMS.md` | `294f17cb7b775e3d938d1079ecd2a42350ca9e98` |
| `HANDOFF_REGISTER.md` | `71e18c48172ed129f39ee1f0b9c055cd05f3d3d1` |
| `DECISIONS.md` | `0ec2344c34755d4c8fd7952c2bf99245de6f00d1` |
| `BLOCKERS.md` | `a5912143ea934888ac9e4b86e909d4c7edf513e2` |
| `INTEGRATION_STATUS.md` | `81e75496a808d006586e9d6875e143a868517157` |
| `INTEGRATION_CONTRACTS.md` | `d18032a601bc5f2fd1def2a5584c1a6041c9842f` |
| `BASELINE.md` | `d022e9409d62d259be23de9c45bb560fc536ad00` |
| `MIGRATION_REGISTER.md` | `e7f91efe1697e9531f0a249035c8a7a0e671e007` |

Assigned and previous CORE handoffs:

| Source | Blob SHA |
|---|---|
| `CORE-P0-TI-00-READONLY-ANALYSIS-20261227.md` | `21465fd4b9d95042fc97b72672002234f216985a` |
| `CORE-P0-TI-00-BLOCKED-READONLY-HANDOFF-20261227.md` | `04c6069f83f7e3d5149e23d3dbfe4035d6f3441a` |
| `CORE-P0-TI-00-BLOCKED-STATUS-REGISTER-20261227.json` | `1f3ca9cf4e519748e437ac87458596115608d9ab` |
| `CORE-P0-TI-00-AST-STORE-01-PARTIAL-REPORT-20261227.md` | `920785a351bc6b45337edf92dda0c9c41f0d5a3a` |
| `CORE-P0-TI-00-AST-STORE-01-PARTIAL-REGISTER-20261227.json` | `23bc320ebe33d22e9b31d1b351522bf95813a2a0` |
| `DESIGN-UI-002-PR137-REACCEPTANCE-20261227.md` | `e0e77fbd3fa57a99e21951baf6526bf9ebda2d81` |

Owner decision permits only read-only P0-TI-00 and a written disposable fixture plan. It prohibits code/tests/CI/config/SQL/DB/infra changes, DB connection, fixture/test execution, branch creation and PR. Runtime and PostgreSQL acceptance require separate explicit owner authorization. AUDIT-008/009 remain open and NO-GO.

### 2.4 Branch registry drift

The live `core/P0-tenant-isolation-preparation` SHA is `57f53663...`, while the registry snapshot lists `a3126226...`. Compare to current main reports **diverged, 2 ahead / 2 behind**, with changes in `.github/workflows/ci.yml` and `web/tests/workspace-context.test.ts`. This is a coordination registry drift, not an instruction to use or modify that branch. It was not used as source baseline and was not touched. Coordinator should reconcile it separately.

## 3. Execution environment and exact blockers

Observed in the current container:

| Check | Result | Consequence |
|---|---|---|
| Working directory | `/` | No project checkout |
| `git rev-parse --show-toplevel` | `fatal: not a git repository` | No detached checkout |
| Node | `v22.16.0` | Not historical run-003 Node `v24.23.0` |
| npm | `10.9.3` | No lockfile-backed project install |
| DNS `github.com` | No address returned | Shell cannot clone/fetch source |
| GitHub integration | Read-only branch/tree/blob/file retrieval | No compiler execution, local worktree, node_modules or Next runtime |

The earlier clone attempt also failed DNS. Current checks independently confirm no checkout and no shell DNS.

### P0-AST blocker

The task requires TypeScript `Program` + `TypeChecker`. Neither is available because there is no detached worktree at the exact source SHA, no shell network access to retrieve it, no lockfile-backed dependencies and no compiler execution service in the GitHub connector. No substitute text search was relabelled as AST.

Unblock requirement: controlled read-only checkout at `bf9391cc7f2c772fd0f2587098a0793fb3f18394`, lockfile-matched TypeScript dependencies already provisioned, and a scanner runner. Record `git rev-parse HEAD`, clean status, Node/npm/TypeScript versions and source manifest. Scanner must not write into the repository.

### P0-ALS blocker

The owner decision prohibits production runtime experiment, test execution and PostgreSQL acceptance. No Next production build/server was started; no `.next/server` output or live module registry is available. RT-ALS-01 is NOT RUN.

## 4. AST inventory — real completeness status

**BLOCKED / NOT EXECUTED. No complete AST inventory is delivered.**

Inherited read-only tree/search counts from the previous report (same product-code tree, not AST):
- 2,096 Git tree entries;
- 1,004 entries under `web/`;
- 660 JS/TS source files under `web/`;
- 127 API route files;
- 113 server modules under `web/lib/server/`;
- 70 reconciled runtime paths with direct `getServerStore()` calls in previous search review; one search hit not confidently reconciled.

These are tree/search counts only. They do not prove transitive reachability, alias/re-export resolution, callback registration, dynamic dispatch or absence of Store consumers in routes not returned by search.

### Required artifacts — NOT GENERATED

- `store-call-sites.csv`: Store API, raw driver, search, blob, secrets, export and backup calls; source span; resolved symbol; import chain; enclosing function; call kind.
- `route-entrypoints.csv`: every API route and HTTP method/export; guard; service chain; principal derivation; trust boundary; full awaited-scope result.
- `worker-entrypoints.csv`: instrumentation/bootstrap, timer/interval/timeout, poller, event listener, queue and scheduled callback registrations, including callback-to-Store paths.
- `call-graph.json`: resolved symbols and directed edges, including imported/re-exported functions, aliases, dynamic imports and callback sinks.
- `context-boundaries.csv`: identity source, durable Tenant/membership/mapping checks, epoch predicate, context enter/run/exit, awaits, Store call and fail-closed behavior.
- `unresolved-edges.csv`: unresolved dynamic import/require, computed dispatch, reflection, plugin hook, callback registry and external runtime edge with reason.

Scanner requirements: TypeScript `Program` from all applicable tsconfigs (starting with `web/tsconfig.json`); `TypeChecker` and TypeScript module resolver; tsconfig paths; relative/package imports; aliases; default/named/namespace imports; re-exports/barrels; `require`; dynamic `import()`; callbacks and returned handlers; Next route exports; instrumentation; timers/event emitters/pollers/workers; direct Store and raw driver/search/blob/secrets/export paths. Every unresolved edge must remain explicit. Every node/edge needs source blob SHA and line/column.

## 5. Current-main source review and trust boundaries

The following files were fetched directly from `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`.

| Source file | Blob SHA | Observation |
|---|---|---|
| `web/lib/server/store.ts` | `5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c` | Store API, raw driver, search getter and default fallback |
| `web/lib/server/workspaces/context.ts` | `d856f8a371e9a6a015b1a79efc7bc3c4e2d34307` | One source-level ALS instance; run/enter/update/without helpers |
| `web/lib/server/auth.ts` | `d8a338365a9c86802b139f45c5f5344325196411` | Cookie session guard and strict system guard |
| `web/lib/server/api-keys.ts` | `28ad62d9e9205c4fa86416b50a6992d716bf0136` | v1 key validation and handler wrapper |
| `web/lib/server/tenant-context.ts` | `ca7f2d391646ae7d5e2efe0102a5950596791bbb` | Durable request/public mapping SQL |
| `web/lib/server/tenant-context-store.ts` | `fd4a03b734b98baff7b197f433f8cdab1044c977` | PostgreSQL control-plane resolver/operator lookup |
| `web/lib/server/workspaces/index.ts` | `2900aa5950febffd85cf27cac404b9066e630875` | Global registry, public route mapping and scheduler scope |
| `web/lib/server/workflows/scheduler.ts` | `e7ab9ada46d74f9f5e87a6e59e1788d2249f4c38` | Interval worker and workflow Store consumer |
| `web/app/api/book/[slug]/route.ts` | `f869f7f0a3b43f2e738e6512a9674da51a60c408` | Public slug → approved mapping → scoped booking data |
| `web/lib/server/tenant-registration.ts` | `2f198a4da0f918750ddf99c50999a67a847e6668` | Greenfield Tenant registration transaction |
| `web/lib/server/tenant-first-workspace.ts` | `4aa8b8d158896a4973c878de1109993062b3d76a` | First Workspace provisioning transaction |
| `web/lib/server/tenant-activation.ts` | `227ec5b18199abc82ce817af58768e7802d0aec5` | Platform approval and generation increment |
| `web/lib/server/tenant-control-plane.ts` | `f833468665549a381153964f369ee07eef27bc7f` | Tenant lifecycle, mapping and membership mutations |

### 5.1 Tenant HTTP — cookie session

Source chain:
`guardApi` → `enterWorkspaceContext(workspaceId)` → awaited dynamic import and durable Tenant resolver → `updateWorkspaceContext` → route handler → nested services → `getServerStore().api`.

Source positives: missing Workspace denies 403; resolver unavailable returns 503; missing active membership/approved mapping denies 403; role checks occur before guard success. The resolver checks active Tenant, active membership, approved Workspace mapping and Workspace membership for ordinary members.

Unresolved boundary: route handler Promise is not visibly wrapped in `runWithWorkspace`. Correctness depends on ALS propagation from `enterWith` across the awaited guard boundary into the caller continuation. Historical run-003 reports this boundary failing and tenant records landing in `default`. Current production runtime was not freshly tested.

Classification: **TENANT HTTP; durable auth source-level present; async context propagation historically failed and is not freshly reproduced.**

### 5.2 API v1 — workspace-bound key

Source chain:
`withV1` → awaited `guardV1` → key/owner/enabled check → explicit non-default Workspace binding → awaited durable Tenant resolver → `enterWorkspaceContext` → guard returns → `await handler(ctx, req)` → nested services/Store.

Source positives: missing/disabled key or owner denies; no explicit non-default Workspace denies; resolver failure returns 503; missing mapping/membership denies; handler is awaited and final status audited.

Unresolved boundary: handler is not visibly invoked inside `runWithWorkspace`; `enterWorkspaceContext` is executed after the durable resolver await and before `guardV1` returns to `withV1`. Historical run-003 reports v1 data in shared default namespace. Current v1 runtime propagation was not tested.

Classification: **TENANT API KEY; durable key-to-Workspace checks source-confirmed; complete async ALS scope historically failed/current runtime NOT RUN.**

### 5.3 Store/default fallback

In `store.ts`, Store API selection is `currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID`; `driverSearch()` uses the same fallback. `getServerStore().driver` exposes the underlying driver directly.

This is a source-confirmed design risk for tenant-owned data: absent context silently selects default instead of denying. It does not mean every default/system access is invalid. The same raw driver is intentionally used for control-plane tables and global registry metadata. Each direct-driver consumer needs its own trust classification.

Classification: **shared Store gateway; not fail-closed for tenant API/search; raw driver paths require per-callsite classification.**

### 5.4 System/control-plane Tenant resolver

`tenant-context-store.ts` obtains `getServerStore().driver`, requires PostgreSQL, waits for readiness and executes direct SQL against Tenant/membership/mapping/operator tables.

This access occurs before ordinary Tenant Workspace context exists and is required to resolve the context itself. It is an intentional privileged control-plane path; forcing it through a tenant Store namespace would create resolver recursion or prevent authorization lookup.

Risk: service obtains the general raw driver, not a narrow capability-limited control-plane repository. This is a P0-TI-04 design concern, not evidence that the resolver should be blocked.

Classification: **SYSTEM / CONTROL PLANE; no ALS required for its own metadata query; PostgreSQL-only; durable membership/grant checks; raw-driver capability too broad.**

### 5.5 Global Workspace registry and public-route metadata

`workspaces/index.ts` wraps global registry key operations (`aiws-ws:`, `aiws-wsm:`, `aiws-route:`) in `runWithoutWorkspace`. Comments identify the registry as global. Public route mappings are stored/read in `workspace_kv` under Workspace `default`; resolution then checks approved Tenant mapping and active Tenant.

This is legitimate system metadata use of default, distinct from a Tenant business snapshot. It should remain available through an explicit registry/control-plane capability. Physical co-location under default requires clear keyspace ownership and access boundaries.

Classification: **SYSTEM / GLOBAL REGISTRY; explicit context bypass; approved public mapping required before Tenant data access.**

### 5.6 Public mapped resource — booking

`/api/book/[slug]` resolves slug to Workspace, then `resolveMappedTenantWorkspace` requires non-default Workspace, PostgreSQL, approved mapping and active Tenant. Data operation is enclosed in `runWithWorkspace(mappedWorkspaceId, run)`.

Positive source-level pattern, not proof for every public hook, widget, pay, webhook or messenger route. Slug is a locator, not authorization; route-specific token/signature checks remain necessary.

Classification: **PUBLIC RESOURCE; explicit mapped Workspace and run scope in this route; broader route inventory not AST-verified.**

### 5.7 Background worker — workflow scheduler

`startWorkflowScheduler` registers `setInterval`, calls `runTickAcrossWorkspaces`, and `workflowTickSafe` reads/writes workflow Store data. Each named Workspace tick is wrapped in `runWithWorkspace(wsId, tick)`.

Exception: if registry is empty, `activeWorkspaceIds()` returns [`default`] and scheduler executes `tick()` directly without ALS. Comments call this legacy compatibility mode. It is not automatically a privileged system task: the tick reads Tenant business workflow data. SaaS policy must explicitly disable/quarantine this branch or prove its safe purpose.

Classification: **BACKGROUND WORK; named Workspace scope explicit; empty-registry default path unscoped and policy-dependent/high risk.**

### 5.8 Tenant provisioning/lifecycle

- `tenant-registration.ts`: raw PostgreSQL control-plane transaction; comments require actor ID from verified server session; Tenant starts pending and no Workspace/default mapping is created. Caller identity derivation is not AST-verified.
- `tenant-first-workspace.ts`: raw control-plane transaction; requires exactly one active Tenant Admin with `scope_generation_epoch = generation_epoch`; active Tenant; rejects ambiguous scope; creates approved mapping. Caller identity derivation remains to verify.
- `tenant-activation.ts`: transaction checks active platform operator grant, pending Tenant and active Tenant Admin; increments Tenant generation epoch and updates membership scope epochs.
- `tenant-control-plane.ts`: lifecycle/mapping/membership mutations use raw driver transactions and service-level active platform operator grant checks. Workspace mapping begins pending review; approval is explicit and audited.

These are privileged control-plane mutation paths, not ordinary Tenant business Store consumers. Actor ID is an identifier, not proof of authority; callsites must derive it from a verified principal. AST/callsite completeness is NOT RUN.

### 5.9 Generation/epoch fencing — source-level gap

The reviewed `resolveTenantRequestContext` SQL joins active Tenant and active membership and checks approved mapping, but does **not** include `tm.scope_generation_epoch = t.generation_epoch`.

By contrast, `tenant-first-workspace.ts` explicitly checks this equality, and `tenant-activation.ts` increments `t.generation_epoch` and updates membership scope epochs.

Finding: **source-confirmed missing epoch predicate in the central request resolver query.** This establishes a source contract gap, not a proven live exploit. Complete callsite coverage and controlled tests are needed to determine every affected path and race.

### 5.10 Remaining worker/indirect candidates — not AST verified

Previously identified candidates:
- `calendar/poller.ts`, `mail/poller.ts`, `telegram/poller.ts`;
- `outbound.ts`, `auto-sync.ts`, `calendar/reminders.ts`;
- `reports/report.ts`, `backups.ts`;
- `events/due-checker.ts`, `notify/digest.ts`, `events/bus.ts`;
- `mail/ingest.ts`, `messenger.ts`, `telegram/handle.ts`, `vk/handle.ts`, `avito/handle.ts`;
- `workflows/index.ts`.

These are candidate modules, not AST-confirmed entrypoints or complete call paths. Follow each from bootstrap/registration through callback/retry into every Store/driver/search/blob consumer. Each async job must establish its own validated Workspace scope.

## 6. P0-ALS — evidence classification

### Confirmed current source facts
1. `context.ts` constructs one source-level `AsyncLocalStorage<WorkspaceRequestContext>`.
2. `runWithWorkspace` uses `als.run(context, fn)`.
3. `enterWorkspaceContext` uses `als.enterWith(...)`; `updateWorkspaceContext` mutates the current store after awaited authorization.
4. Cookie guard calls `enterWorkspaceContext` before its first await, then updates the store after durable resolver.
5. v1 guard calls `enterWorkspaceContext` after its durable resolver await, then returns to the awaiting wrapper which invokes the handler.
6. Store API and search fall back to default when `currentWorkspaceId()` is null.
7. Public booking uses explicit `runWithWorkspace`.

### Historical runtime evidence — not rerun
Existing run-003 report records:
- production Next.js 15.5.29;
- Node.js 24.23.0 / npm 11.21.3;
- PostgreSQL 16.4;
- production build + `next start`;
- Tenant A/B 12-scenario matrix on product source SHA `a31262264c97db5b0fa04ea3b80563a5a239b660`;
- cross-tenant read/update/delete and shared list/notification leakage;
- Tenant A/B/v1 data under `workspace_kv(default, aiws-db-v2)`.

Current `main@bf9391cc` differs from that source baseline only by two audit archive documents, so product-code applicability is strong. Run-003 is still historical evidence, not a fresh experiment with current build ID/runtime.

### Source-level risks
- ALS `enterWith` is relied upon across awaited guard boundaries without the complete handler being explicitly scoped by `runWithWorkspace`.
- API v1 has the same dependency after awaited durable resolution.
- Missing ALS selects default namespace for Store API/search.
- Raw global driver bypasses Workspace-scoped Store API.
- Empty registry can trigger an unscoped default workflow tick.
- Central request resolver omits generation epoch equality.

### Hypotheses, not confirmed
- Production Next bundling creates more than one runtime instance of the ALS context module.
- Node/Next runtime/version differences affect propagation.
- A specific duplicate module/chunk or async resource boundary is the exact current failure point.

### Unknowns
- Current production Node/Next versions and build ID.
- Current production module/chunk identity for `context.ts`.
- Exact current runtime point where ALS is lost, if lost.
- Complete route/service/worker Store graph and all dynamic edges.
- Current PostgreSQL schema/data placement.
- Whether every Tenant mutation and worker checks generation epoch.
- Whether all lifecycle callers derive actor IDs from verified session/operator context.

## 7. RT-ALS-01 — methodology and required permissions (NOT RUN)

A future controlled experiment must be separately authorized; it must not be run under the current decision.

Environment: exact source SHA `bf9391cc7f2c772fd0f2587098a0793fb3f18394` (or separately approved candidate); lockfile-matched production build; record Node/npm/TypeScript/Next/PG versions, build ID, bundle hashes and process ID; local isolated runtime only; synthetic Tenant A/B identities; no secrets or customer data in logs.

Trace points:
1. guard entry;
2. immediately after `enterWorkspaceContext`;
3. after each awaited durable resolver;
4. guard return;
5. caller continuation after `await guardApi/withV1`;
6. first route-handler statement;
7. after handler's first await;
8. nested service entry and post-await;
9. Store getter and selected Workspace namespace;
10. timer/callback/worker entry and inside explicit job scope.

Record only request correlation ID, module instance token, Workspace ID, Tenant ID and whether ALS store exists.

Module identity test:
- inspect production server bundle/chunk graph for every resolved copy of `workspaces/context.ts`;
- compare stable module token and actual ALS object identity at guard, route, nested service and Store getter;
- compare imports through `@/lib/server/workspaces/context` and relative `./context`;
- verify whether Next chunks share one module instance per process or duplicate it.
A single source declaration or TypeScript resolution to one file is not proof of one runtime module instance.

Minimum scenarios: cookie-session A/B; v1 A/B; public mapped resource; nested service with awaits; concurrent A/B barriers; missing Workspace; revoked membership; inactive Tenant; stale epoch; resolver failure; named and default worker; strict operator/control-plane path; error/throw and context restoration.

Separate owner approvals required:
1. isolated production Next build/start diagnostic;
2. test harness/test execution if required;
3. synthetic disposable PostgreSQL create/connect/query if required;
4. ephemeral diagnostic instrumentation if debugger/bundle inspection alone cannot establish identity;
5. fixture teardown/destruction if not included in exact fixture approval.

## 8. P0-SYSTEM — system access boundaries

The correct design is **not** “no ALS means no Store under all circumstances”. Required separation:
- Tenant business data requires validated Tenant/Workspace scope and fails closed if absent, stale or revoked.
- System/control-plane metadata uses a narrow explicit privileged repository/capability with its own authorization.
- Public resources require external credential plus approved active Tenant↔Workspace mapping before entering a Workspace data scope.
- Background work resolves and establishes a new scope per job/retry.
- Default compatibility is not an implicit Tenant and must never be selected silently for a Tenant request.

| Path | Classification | Required future contract |
|---|---|---|
| `tenant-context-store.ts` resolver/operator lookup | SYSTEM / CONTROL PLANE | Narrow PG-only repository; explicit caller purpose; durable membership/grant checks; no business snapshot access |
| registration/first Workspace/activation/Tenant lifecycle services | SYSTEM / PROVISIONING | Verified actor; service-level authorization; transactions/audit; epoch consistency |
| `workspaces/index.ts` registry keys | SYSTEM / GLOBAL REGISTRY | Separate registry capability/keyspace; registry metadata only |
| public route map in `workspace_kv(default)` | SYSTEM metadata used by PUBLIC_RESOURCE | Restrict keys/operations; verify token/signature and approved active mapping; then enter mapped Workspace |
| booking `/api/book/[slug]` | PUBLIC RESOURCE | Slug is locator only; mapping check then explicit `runWithWorkspace`; route-specific public credential policy |
| named Workspace scheduler tick | BACKGROUND WORK | Resolve eligible Workspace list; one `runWithWorkspace` per job |
| empty-registry default workflow tick | LEGACY / DEFAULT COMPATIBILITY | Explicitly disable/quarantine in SaaS or prove system-only; current tick reads business workflow Store |
| Store implicit default fallback | LEGACY / DEFAULT COMPATIBILITY (dangerous for Tenant access) | Tenant APIs/search deny; compatibility only through named explicit legacy/system API |
| raw `getServerStore().driver` | UNRESOLVED per callsite | AST inventory and explicit system vs tenant repository boundary |

Do not blanket-delete `runWithoutWorkspace`, prohibit every raw driver query, or block the Tenant resolver before validated Workspace context exists. Replace broad ambient access with narrow system capabilities; make Tenant business Store/search/blob/export require validated context. The same physical default namespace must not silently mean both system authority and customer business data.

## 9. P0-TI-01..07 — decomposition, dependencies, risks and acceptance

No implementation is authorized. Each package needs a separate owner-approved implementation task, exact base SHA, designated owner and explicit test/fixture permission.

| Package | Scope / dependencies | Risks | Minimum acceptance and evidence |
|---|---|---|---|
| **P0-TI-01 canonical awaited request boundary** | Wrapper after credential validation and durable Tenant/Workspace authorization; wrapper awaits full handler Promise; cookie and v1 share context contract. Depends on AST inventory. | Double entry; wrapper returns early; privilege inheritance on Workspace switch; breaking system/session-only routes. | AST manifest proves every Tenant HTTP route uses exactly one wrapper. Production trace confirms Tenant/Workspace at guard completion, handler entry, post-await, nested service and Store getter. A/B concurrency barriers; throw/reject restoration; no cross-request context bleed. |
| **P0-TI-02 fail-closed Store** | Separate tenant Store/search/blob/secrets/export from system control-plane driver. Tenant getter requires validated server context; no implicit default. Depends on TI-04 contract. | Blanket denial breaks control-plane; raw driver bypass; legacy compatibility becomes tenant authority. | Missing/null/malformed/stale/revoked/inactive/unavailable context denies tenant data. No Tenant marker in default. Search/blob/export follow same rule. Positive system lookup remains functional through explicit system capability. HTTP and physical namespace evidence. |
| **P0-TI-03 API v1 boundary** | Canonical awaited boundary for every v1 handler using key-bound Workspace after key/owner/membership/mapping/epoch validation. Depends on TI-01/02. | Key identity confused with account role; scope widening; audit/last-used behavior broken. | Complete v1 inventory; key A only A, B only B; disabled/expired/revoked/wrong Workspace denied; nested awaits scoped; final audit preserved; no default fallback; SQL placement evidence. |
| **P0-TI-04 system/default separation** | Narrow control-plane and global registry capabilities for resolver, operator grants, provisioning, registry and public mappings; quarantine legacy default customer business snapshot. Depends on TI-02. | Resolver recursion; registry unavailable during bootstrap; operator escalation; metadata/business records mixed in default. | Enumerate all raw driver/default consumers. Positive resolver/registry/provisioning/public mapping works via explicit authority. Negative ordinary Tenant access to system tables/default business snapshot. Operator mutations require active durable grant inside transaction. |
| **P0-TI-05 public and async consumers** | Public token/signature → approved active mapping → scoped operation. Every worker/retry/timer/event callback resolves Tenant/Workspace and enters fresh scope. Depends on AST, TI-01/02/04. | Token treated as Workspace authority; stale mappings; timer has no context; detached promises outlive scope. | AST covers all public routes/workers/callbacks. Valid token only reaches mapped Tenant; invalid/revoked/stale denies. A/B worker jobs isolated under concurrency and retry. No unwrapped timer accesses Tenant Store. Default worker behavior explicitly tested/policy-approved. |
| **P0-TI-06 generation/epoch fencing** | One predicate across request resolver, switch, provisioning, public mapping and async mutation: active Tenant + active membership + approved mapping + membership scope epoch equals Tenant generation epoch. Depends on TI-01/03/05. | Partial predicate leaves stale path; validation/commit race; epoch updates incomplete. | Every protected request/mutation/job checks current epoch. Stale/future epoch, revoked membership, suspended Tenant, unapproved/remapped Workspace and replay deny. Race test proves stale in-flight operation cannot commit after epoch change. |
| **P0-TI-07 independent HTTP + PostgreSQL acceptance** | Production Next build + isolated disposable PostgreSQL + synthetic A/B matrix, independent reviewer and mandatory release gate. Depends on TI-01..06 and separate approval. | Test-only bypass; shared DB target; skipped CI; test fails to reproduce baseline defect. | Exact SHA/build/runtime manifest. Real HTTP matrix covers own/foreign CRUD, list/search/export/blob/notifications/events, v1, public resources, missing context, spoof/switch, resolver outage, revocation/epoch, concurrency, workers and system paths. SQL proves physical A/B placement and no Tenant marker in default. Required CI check enabled; independent sign-off and cleanup evidence. |

Global acceptance requires complete AST route/worker inventory, production runtime proof, negative and concurrency coverage, physical PostgreSQL placement, no unexplained Tenant access to default, preserved system paths under explicit authority, required CI gate actually enabled, independent reviewer evidence tied to exact tested SHA. Unit tests alone are insufficient.

## 10. Written-only disposable PostgreSQL Tenant A/B fixture plan

**PAPER ONLY / NOT EXECUTED.** No DB was created, connected, queried, migrated or deleted. No SQL, DDL, fixtures, tests or cleanup commands were run.

### Approval and isolation gates

Separate explicit owner approval must name exact source SHA, environment/time window, PostgreSQL version/image digest, whether schema migrations are included, synthetic HTTP matrix and cleanup permission.

Use a new disposable local VM/container/network namespace with no shared/staging/production route or credentials. Disable outbound network except required local app/DB traffic. Do not inherit CI/shared DSNs or secrets.

### Disposable identity proof before connection

Use unique run ID and ephemeral DB identity. Independently prove:
- new instance/container ID and pinned image digest/version;
- loopback/private isolated server address;
- unique DB name such as `aiws_ti00_fixture_<run-id>`;
- fixture-only non-superuser role and unique credential;
- newly created data directory/volume owned by this fixture;
- no shared sockets, volumes, mounts, service credentials or remote DSNs;
- app points only to this DB and isolated blob/search directories;
- two independent checks agree on database identity;
- gates `AIWS_TEST_FIXTURE_OWNER_APPROVED=1` and `AIWS_TEST_FIXTURE_ENABLED=1`.

Any mismatch/uncertainty: STOP before connecting. Gates do not replace separate owner approval.

### Synthetic dataset and run sequence

Only random synthetic Tenant A/B IDs, Workspace A1/B1, distinct users/sessions/API keys, approved mappings/memberships with current epochs and unique marker records. No production IDs, customer rows, credentials/files or legacy default mapping.

After approval:
1. capture environment manifest, exact source SHA, image digest, DB identity, Node/Next versions and isolation proof;
2. create disposable DB/fixture role;
3. apply only explicitly authorized migrations to the empty disposable DB and record checksums;
4. seed synthetic A/B identities, mappings and markers;
5. start production-built Next server locally against isolated DSN;
6. run approved real HTTP requests for own/foreign CRUD, list/search/export/blob/notifications/events, v1 A/B keys, public mapped token, missing context, spoofed IDs, resolver outage, revoked membership, stale/future epoch, parallel A/B, workers and system control-plane;
7. verify HTTP outcomes and physical namespace/row placement;
8. preserve redacted transcripts, correlation IDs, query summaries, build/version manifest and checksums; no secrets;
9. stop app/workers, close pools, revoke credentials, destroy only verified ephemeral cluster/volume if teardown was authorized, independently verify absence.

Expected invariants: A sees/changes only A1; B only B1; foreign operations deny without payload/mutation; no Tenant marker under default business namespace; registry/control-plane available only through explicit system capability; invalid/revoked/stale public tokens deny; stale epoch cannot authorize request or worker mutation; no A/B bleed under concurrency.

Stop immediately if target DSN/host/database identity is ambiguous, non-synthetic data appears, external integration is contacted, shared mount/socket is detected or teardown target is uncertain. Never run broad destructive cleanup or `TRUNCATE ... CASCADE` against an uncertain target. Cleanup failure means retain isolated instance, mark BLOCKED and escalate.

## 11. Exact additional owner permissions required

No additional permission is required for the source review already completed. AST scanner execution is read-only and can proceed once a controlled checkout/compiler environment is provided, without source writes.

Before RT-ALS-01:
1. isolated production Next build/start diagnostic;
2. test harness/test execution if required;
3. synthetic disposable PostgreSQL create/connect/query if required;
4. ephemeral diagnostic instrumentation if debugger/bundle inspection cannot establish identity;
5. fixture teardown/destruction if not included in the exact fixture approval.

Before P0-TI-07:
- exact candidate SHA;
- disposable DB creation and migration permissions;
- synthetic fixture seeding and real HTTP acceptance permissions;
- CI/required-check modification permission if a release gate is to be implemented;
- independent QA reviewer and cleanup authorization.

No such additional approval is inferred. None was requested or executed.

## 12. Actions and change log

| Action | Status |
|---|---|
| Coordination gate and live SHA check | DONE |
| Mandatory docs and assigned CORE handoffs | READ |
| Main compare a312 → bf939 | DONE; only two audit archive docs added |
| Current-main source review of key Store/context/auth/control-plane files | DONE |
| Branch inventory check | DONE; stale registry entry for CORE preparation branch found |
| TypeScript Program / TypeChecker | NOT RUN — no checkout/compiler environment |
| Complete AST consumer graph | BLOCKED / NOT RUN |
| Production Next runtime / ALS identity experiment | NOT RUN — owner-prohibited |
| PostgreSQL create/connect/SQL/DDL/migrations | NOT RUN — owner-prohibited |
| Fixtures and tests | NOT RUN — owner-prohibited |
| Build / CI | NOT RUN |
| Product code/tests/CI/config/SQL/DB/infra | NOT CHANGED |
| Branch/PR creation or changes | NOT DONE |
| main | NOT CHANGED |

## 13. Next step and final status

1. Provide controlled detached read-only checkout at `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394` with lockfile-matched TypeScript dependencies and scanner execution support. Run P0-AST and publish the six required artifacts plus unresolved edges.
2. Separately obtain the exact owner permissions in section 11 before any RT-ALS-01 production runtime diagnostic or PostgreSQL acceptance.
3. Coordinator should reconcile the stale live branch registry entry for `core/P0-tenant-isolation-preparation`; this agent did not touch it.
4. After AST and approved runtime evidence, coordinator reviews P0-TI-01..07 and obtains separate implementation approvals. No implementation starts from this handoff.

**Final status: P0-TI-00 BLOCKED / PARTIAL. AST-STORE-01 NOT EXECUTED. RT-ALS-01 NOT RUN. AUDIT-008/009 OPEN. SaaS customer-data admission NO-GO. Stop here and await coordinator review.**
