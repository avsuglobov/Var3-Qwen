# CORE-P0-TI-00-READONLY-ANALYSIS-20261227

**Дата:** 2026-12-27  
**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Статус:** PARTIAL / BLOCKED ON REQUIRED RUNTIME AND AST EVIDENCE  
**Scope:** только read-only P0-TI-00 и письменный план disposable PostgreSQL fixture  
**Репозиторий:** avsuglobov/Var3-Qwen

## 0. Итог для координатора

P0-TI-00 выполнен частично. По исходному коду и сохранённым независимым run-003 evidence подтверждена гипотеза о потере ALS-контекста на границе async guard → route handler. Run-003 действительно проверил production Next.js runtime + PostgreSQL 16.4 на точном main SHA.

Но owner decision запрещает в этой задаче запускать тесты, подключаться к БД и выполнять fixtures. Поэтому я не повторял runtime-сценарий и не могу выдать новое наблюдение context identity на guard → awaited handler → nested service → Store getter.

Выполнен read-only source inventory: подтверждены 127 API route files по Git tree, изучен существующий AST-based route guard inventory test, найдено 70 enumerated runtime path с прямыми Store API вызовами. Однако полный AST-backed import/call-graph inventory всех routes, services, indirect consumers и workers не был построен/исполнен. GitHub code search не является AST-доказательством. Эти части отмечены BLOCKED / NOT RUN, а не объявлены PASS.

**Итог P0-TI-00: BLOCKED.** Требуется отдельное ограниченное разрешение на read-only production-runtime diagnostic (с изолированной средой и DB, если она необходима) и на запуск отдельного статического AST inventory tooling. Никаких реализационных действий не выполнено. AUDIT-008/009 остаются NO-GO для SaaS admission.

## 1. Owner authorization и scope

Задание взято из OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md, §4. Владелец разрешил:
- read-only P0-TI-00;
- проверку реальной production Next.js ALS request boundary;
- проверку ALS module identity/duplication;
- AST-backed inventory HTTP routes, services, indirect Store consumers и workers;
- письменный fail-closed contract и decomposition P0-TI-01..07;
- только письменный безопасный plan disposable PostgreSQL fixture Tenant A/B.

Явно запрещено:
- изменения product code, tests, CI, config, SQL/DDL;
- создание/изменение БД, подключение к БД, запуск fixtures и тестов;
- изменение инфраструктуры, migrations, deployment;
- создание branches и PR.

Scope не расширялся на billing, TM/TAC implementation/admission, тарификацию, legacy default-data migration или UI.

## 2. Live baseline и Coordination gate

Точные live refs проверены через GitHub Branch API в начале этой задачи:

| Ref | Live HEAD | Статус |
|---|---|---|
| main | a31262264c97db5b0fa04ea3b80563a5a239b660 | Product baseline |
| Coordination | bd0ca6c679a74b6fbbffaf134d8c18b15aefde77 | Coordination docs baseline before this handoff |
| core/P0-tenant-isolation-preparation | a31262264c97db5b0fa04ea3b80563a5a239b660 | Preparation only; identical to main |
| design/UI-002-003-preparation | a31262264c97db5b0fa04ea3b80563a5a239b660 | Preparation only |
| audit branch | 8127d799c07514acc0fac86b9ddf433fc116a1ef | Evidence only; PR #136 |
| PR #136 | OPEN / NOT MERGED | Do not modify or merge |

Live branch registry says CORE must not create an implementation branch. No branch or PR was created. PR #136 remains an audit-only source.

Coordination and main are intentionally divergent. Their shared merge base is 749a4048ad5149a409767a757aa6336c1cc1f78d. Do not merge/rebase the histories for this task.

### Mandatory documents read

| Document | Blob SHA |
|---|---|
| AGENT_MANDATORY_GATE.md | b872bab3afa06cd98193555fa3cc21599ae778cf |
| LIVE_BRANCH_REGISTRY.md | 2126f9a76b9ce211adcb9dd32397142d2640dba3 |
| MASTER_DEVELOPMENT_ROADMAP.md | 07490c7f373b12f9021ab99d5d389ea7eb81a845 |
| PROJECT_NEXT_STEPS.md | 35eac016cf3e2af73facb5fd555102160cb005a7 |
| BLOCKERS.md | f1edfdb40780cc4391e7128581f962ccf09cfd9b |
| DECISIONS.md | 0ec2344c34755d4c8fd7952c2bf99245de6f00d1 |
| INTEGRATION_CONTRACTS.md | d18032a601bc5f2fd1def2a5584c1a6041c9842f |
| INTEGRATION_STATUS.md | 81e75496a808d006586e9d6875e143a868517157 |
| BRANCH_SYNC_MATRIX.md | bb64a35041ebb278cea7a687556058e6c580c8ab |
| HANDOFF_REGISTER.md | f676203957ebd13b2218c54ab9f231892f64787a |
| BASELINE.md | d022e9409d62d259be23de9c45bb560fc536ad00 |
| MIGRATION_REGISTER.md | e7f91efe1697e9531f0a249035c8a7a0e671e007 |
| README.md | 03c586356eb49e936d200404958ab37e653da13d |
| WORKSTREAMS.md | 294f17cb7b775e3d938d1079ecd2a42350ca9e98 |
| OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md | 262fd664edf0d0fc346ae27ee79ff131abf50932 |

### Assigned handoffs read

| Handoff | Blob SHA |
|---|---|
| CORE-P0-TENANT-ISOLATION-DETAILED-DECOMPOSITION-002.md | aa1b5f019b9bcc2d45bf18c45eb8d0fb1cc55d49 |
| CORE-P0-REPORT-20261227.md | ac8dfdafe1a09632f92081b4c5afb60721d09d03 |
| CORE-P0-PACKAGE-DECOMPOSITION-RESULT.md | 8c5fa5daeeaac526c64acca25c5bdd608653345b |
| CORE-COMPREHENSIVE-REVIEW.md | 162cac13cc3dc143b2092436a7080cccbf8b53aa |
| DESIGN-UI-002-003-READINESS-20261227.md | 2a04b098e9f74fa30ff8863d4c39aa24c61d0287 |

Gate result: owner authorization covers only the work described here. All wider actions remain prohibited.

## 3. Existing runtime evidence (reviewed, not rerun)

Latest independent evidence is run-003 against main@a31262264c97db5b0fa04ea3b80563a5a239b660:
- run-003 report: https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/runs/2026-12-27-run-003/RUN_REPORT.md — blob 08e025a9e5e2fa78b1ec099cd167a37149ca9b65;
- defect re-verification: https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/runs/2026-12-27-run-003/defect-reverification.md — blob 95657ccab4e6b934b40cbea1022e5accb7f3d2da;
- isolation probe: https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/runs/2026-12-27-run-003/evidence/probes/probe-isolation-matrix.mjs — blob 49c7961d8934e629f1eaba0c49c68a185df18120;
- build output: https://github.com/avsuglobov/Var3-Qwen/blob/audit/full-project-main-audit-2026-12-26/docs/audits/runs/2026-12-27-run-003/evidence/build.out — blob a91e37c45facbac8e2fe36286af6050a94539a6f.

Recorded environment:
- Node.js v24.23.0, npm 11.21.3;
- PostgreSQL 16.4 portable;
- Next.js exact lockfile version 15.5.29;
- production build: next build, compiled successfully in 30.5s, 112/112 static pages;
- production server: next start with PostgreSQL driver; report records server ready and health HTTP 200.

Run-003 recorded:
- 12-scenario Tenant A/B matrix against the production build and live PostgreSQL;
- A read B private record: HTTP 200;
- A overwrote B record: HTTP 200, B then observed changed content;
- A deleted B record: HTTP 204;
- A/B lists and notifications were identical;
- SQL inspection found Tenant A, Tenant B, v1 record and deletion target in the same workspace_kv(default, aiws-db-v2) row;
- v1 key explicitly bound to Workspace A created a record in the same default pool and v1 list exposed the shared pool.

The run-003 report attributes this to guardApi/guardV1 using AsyncLocalStorage.enterWith(), followed by route handler execution outside a .run() boundary; store.ts then selects currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID. This is strong independent runtime evidence for the defect on the exact current product SHA. It is not a fresh context-identity trace from this agent, and it does not prove or disprove duplicate ALS module instances.

## 4. Source-level request-boundary analysis

### 4.1 Relevant main files and blob SHAs

| File | Blob SHA | Read-only observation |
|---|---|---|
| web/lib/server/workspaces/context.ts | d856f8a371e9a6a015b1a79efc7bc3c4e2d34307 | One module-local AsyncLocalStorage; exports runWithWorkspace, enterWorkspaceContext, currentWorkspaceId, runWithoutWorkspace. |
| web/lib/server/auth.ts | d8a338365a9c86802b139f45c5f5344325196411 | Cookie guard calls enterWorkspaceContext before durable Tenant lookup, then mutates inherited ALS store using updateWorkspaceContext after await. |
| web/lib/server/api-keys.ts | 28ad62d9e9205c4fa86416b50a6992d716bf0136 | guardV1 resolves key-bound Tenant/Workspace and calls enterWorkspaceContext; withV1 awaits handler after guard returns. |
| web/lib/server/store.ts | 5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c | Store API and search choose currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID; absent ALS becomes default. |
| web/lib/server/tenant-context.ts | ca7f2d391646ae7d5e2efe0102a5950596791bbb | Resolver denies default and resolves durable mapping/membership; request predicate lacks epoch equality check (adjacent issue). |
| web/lib/server/tenant-context-store.ts | fd4a03b734b98baff7b197f433f8cdab1044c977 | Resolver obtains control-plane driver through getServerStore().driver; preserve explicit privileged access if ordinary Store becomes fail-closed. |
| web/lib/server/workspaces/index.ts | 2900aa5950febffd85cf27cac404b9066e630875 | Global registry deliberately uses runWithoutWorkspace; public route mappings use default/system metadata; scheduler scopes named Workspace ticks with runWithWorkspace. |
| web/app/api/v1/leads/route.ts | 3518d3054bb472f866c7f104f4d44621b71f7cdb | v1 handler reads/writes through getServerStore(). |
| web/app/api/v1/tasks/route.ts | e9187e6745f388f5ac540af3c22f37f974226ae6 | v1 handler reads/writes through getServerStore(). |
| web/app/api/v1/notifications/route.ts | d805a7db9f283b654bdee6953ee538388b4cc512 | v1 handler reads through getServerStore(). |

### 4.2 Exact control-flow issue

Cookie-session path:
1. guardApi(req) starts and initializes context with enterWorkspaceContext(...).
2. It awaits durable Tenant/Workspace authorization.
3. It mutates the current ALS store with updateWorkspaceContext(...).
4. It returns null to the route.
5. The route then continues and calls services/Store access outside an explicit als.run() callback enclosing the entire route Promise.

API-key path:
1. withV1 awaits guardV1.
2. guardV1 validates key, key owner, explicit non-default Workspace, durable Tenant membership and calls enterWorkspaceContext.
3. withV1 then calls await handler(ctx, req) outside an explicit runWithWorkspace boundary.

The production run-003 behavior matches the resulting failure: Store sees no Workspace and chooses default. The context.ts source comments claim enterWith will affect later awaits of the same request; run-003 is contrary runtime evidence for that assumption in this Next route/guard call pattern.

### 4.3 Fail-closed complication: control-plane bootstrap

tenant-context-store.ts calls getServerStore().driver to access durable Tenant control-plane data before a tenant request context is established. Therefore future fail-closed Store cannot simply throw for every context-free Store/driver call: it would prevent the authorization resolver from reading the authoritative mapping needed to create the context.

The implementation design must separate:
- explicit privileged control-plane repository/driver access used only by Tenant resolution and system operations;
- tenant-owned business Store/search/blob APIs that require a validated context;
- explicit public-resource mapping resolution;
- test/maintenance access.

Do not solve this with a broad runWithoutWorkspace around arbitrary application handlers. System scope must be narrow, auditable and not expose the legacy default business snapshot.

## 5. ALS module identity / duplication analysis

### 5.1 Source-level evidence

- context.ts constructs exactly one module-local new AsyncLocalStorage<WorkspaceRequestContext>().
- TypeScript path alias in web/tsconfig.json: @/* -> ./*.
- Main source references include canonical alias @/lib/server/workspaces/context and relative references from:
  - web/lib/server/workspaces/index.ts → ./context;
  - web/lib/server/tx/context.ts → ../workspaces/context.
- GitHub code search returned 77 path hits for the canonical alias; relative ./context and ../workspaces/context were found in the two files above. This is a source-search result, not a count of unique runtime imports.
- web/next.config.ts blob 8424b9060d6007a2006d90356e0396d11c9f8c88: server external package list only names better-sqlite3; output is standalone; no custom alias/chunk split for the context module is configured.
- web/package-lock.json search identifies Next 15.5.29.

### 5.2 Conclusion

**Duplicate ALS module: NOT PROVEN / NOT DISPROVEN.**

Source imports appear to resolve to one physical TypeScript file under the configured alias, and no second hand-written ALS instance was found in the inspected source. This does not establish that the production Next server bundle contains exactly one module instance. The built .next/server output and live module registry were not available for inspection in this read-only GitHub source review. No production server was started and no runtime debugger was attached.

### 5.3 Required non-mutating proof method for the next approved diagnostic

On an isolated disposable environment only, with explicit permission for a runtime diagnostic:
1. Build exact main@a31262264c97db5b0fa04ea3b80563a5a239b660 using locked dependencies; record node --version, npm --version, resolved Next version, build ID, and hashes of relevant server bundles.
2. Start the production Next server on loopback. Do not expose it externally.
3. Attach Node inspector/debugger; set breakpoints in enterWorkspaceContext, updateWorkspaceContext, runWithWorkspace, workspaceContext and the Store getter.
4. Capture module/closure identity for the ALS object at guard, after Tenant resolver await, route continuation, first awaited handler statement, nested service, Store getter and timer callback. Use only synthetic request IDs and Tenant/Workspace labels; never log tokens, cookies, secrets or business payloads.
5. Inspect generated route/server chunks and module registry for multiple module IDs containing the same resolved workspaces/context source. Correlate module IDs with observed ALS object identity.
6. Run overlapping Tenant A/B requests with an async barrier to test propagation and cross-request isolation.
7. Record the full awaited call graph and detached callbacks; callbacks must explicitly establish their own Workspace scope.
8. Preserve build manifest, bundle SHA256 list, sanitized inspector transcript and HTTP response evidence.

If debugger instrumentation cannot inspect the closure without a source patch, stop and request a separately approved diagnostic-only patch; do not smuggle instrumentation into this read-only task.

## 6. Route and Store consumer inventory

### 6.1 Repository-wide route baseline

The Git tree for main@a31262264c97db5b0fa04ea3b80563a5a239b660 has 1,686 blobs, 722 files under web/, 113 files under web/lib/server/, 146 files under web/tests/ and **127 files matching web/app/api/**/route.ts**. The Git tree response was not truncated.

Existing web/tests/tenant-route-guard-inventory.test.ts blob 5480887fb05c04daaf98c1a26067cc7d89b6a193 uses the TypeScript compiler API to parse exported HTTP methods and recursively inspect calls to a known boundary helper. It asserts 127 routes and explicit route classification. It is an AST-backed route guard inventory, not a Store consumer call-graph inventory; it does not establish that all indirect service/worker Store calls inherit the request scope.

### 6.2 Candidate direct Store API consumer paths from code search

Read-only GitHub source search for getServerStore() returned the following runtime paths. The code-search response returned 71 results; this handoff enumerates 70 runtime paths that could be reconciled to source paths. One search hit was not confidently reconciled and is deliberately not claimed as inventoried. This is a candidate inventory, not an AST-proven exhaustive call graph.

**HTTP route candidates:**
- web/app/api/events/route.ts
- web/app/api/company-profile/route.ts
- web/app/api/search/route.ts
- web/app/api/v1/leads/route.ts
- web/app/api/v1/tasks/route.ts
- web/app/api/v1/notifications/route.ts
- web/app/api/ai/teach/route.ts
- web/app/api/crm/sync/route.ts
- web/app/api/data/demo/route.ts
- web/app/api/data/reset/route.ts
- web/app/api/hook/[id]/route.ts
- web/app/api/hook/payments/[workspaceId]/route.ts
- web/app/api/book/[slug]/route.ts
- web/app/api/pay/[token]/start/route.ts
- web/app/api/billing/claim/route.ts
- web/app/api/csat/resend/route.ts
- web/app/api/analytics/ai/route.ts
- web/app/api/analytics/csat/route.ts
- web/app/api/calendar/ics/route.ts
- web/app/api/routing/rules/route.ts
- web/app/api/billing/invoices/route.ts
- web/app/api/billing/invoices/[id]/route.ts
- web/app/api/reference/[name]/route.ts
- web/app/api/onboarding/knowledge/route.ts
- web/app/api/ai/doc-summary/route.ts
- web/app/api/mail/[id]/ai/route.ts
- web/app/api/mail/[id]/reply/route.ts
- web/app/api/telegram/[id]/ai/route.ts
- web/app/api/telegram/[id]/reply/route.ts
- web/app/api/widget/[token]/rate/route.ts
- web/app/api/widget/[token]/messages/route.ts
- web/app/api/export/[collection]/route.ts
- web/app/api/conversations/[id]/notes/route.ts
- web/app/api/collections/[collection]/batch/route.ts
- web/app/api/collections/[collection]/[id]/complete/route.ts
- web/app/api/workspaces/switch/route.ts
- web/app/api/tenants/first-workspace/route.ts
- web/app/api/messenger/conversations/[id]/reply/route.ts
- web/app/api/platform/support/incidents/route.ts
- web/app/api/platform/support/incidents/[incidentId]/route.ts
- web/app/api/saas/product-blocks/[block]/route.ts
- web/app/api/debug/route.ts
- web/app/api/workflows/test-run/route.ts

**Service/shared/background candidates:**
- web/lib/server/prefs.ts
- web/lib/server/widget.ts
- web/lib/server/routes.ts
- web/lib/server/booking.ts
- web/lib/server/billing.ts
- web/lib/server/billing/usage.ts
- web/lib/server/outbound.ts
- web/lib/server/mail/ingest.ts
- web/lib/server/ai/knowledge.ts
- web/lib/server/ai/reply.ts
- web/lib/server/integrations.ts
- web/lib/server/csat.ts
- web/lib/server/crm-triggers.ts
- web/lib/server/workflows/index.ts
- web/lib/server/workflows/scheduler.ts
- web/lib/server/events/bus.ts
- web/lib/server/events/due-checker.ts
- web/lib/server/calendar/sync.ts
- web/lib/server/calendar/reminders.ts
- web/lib/server/workspaces/index.ts
- web/lib/server/messenger.ts
- web/lib/server/telegram/handle.ts
- web/lib/server/vk/handle.ts
- web/lib/server/avito/handle.ts
- web/lib/server/reports/report.ts
- web/lib/server/notify/digest.ts
- web/lib/server/backups.ts

Additional direct driver/control-plane hits include:
- web/lib/server/tenant-registration.ts
- web/lib/server/tenant-first-workspace.ts
- web/lib/server/tenant-activation.ts
- web/lib/server/tenant-control-plane.ts
- web/lib/server/tenant-context-store.ts
- web/lib/server/saas/ai-credit-runtime.ts
- web/lib/server/saas/ai-provider-usage-runtime.ts
- web/lib/server/saas/commercial-runtime.ts

This inventory is deliberately not labelled complete. Search results may omit aliased/re-exported/dynamic calls and do not resolve whether a route reaches Store through an indirect service.

### 6.3 Background worker / timer candidates

Source search found timer/scheduler candidates:
- web/lib/server/calendar/poller.ts
- web/lib/server/mail/poller.ts
- web/lib/server/telegram/poller.ts
- web/lib/server/outbound.ts
- web/lib/server/auto-sync.ts
- web/lib/server/workflows/scheduler.ts
- web/lib/server/calendar/reminders.ts
- web/lib/server/reports/report.ts
- web/lib/server/backups.ts
- web/lib/server/events/due-checker.ts
- web/lib/server/notify/digest.ts

Other asynchronous consumer modules to include in the AST/call graph:
- web/lib/server/events/bus.ts
- web/lib/server/mail/ingest.ts
- web/lib/server/messenger.ts
- web/lib/server/telegram/handle.ts
- web/lib/server/vk/handle.ts
- web/lib/server/avito/handle.ts
- web/lib/server/workflows/index.ts

The frontend web/components/widget/widget-chat.tsx appeared in timer search but is not a server Store worker; exclude from server consumer inventory unless it invokes a server endpoint.

### 6.4 Required AST manifest schema

A complete static inventory should be emitted as machine-readable JSON/CSV in a separately approved analysis run (not in product source). Each row should include:
- source path + SHA256/blob SHA;
- exported HTTP method/route or worker entrypoint;
- direct import chain and re-export/alias resolution to Store/driver/search/secrets/blob;
- reachable functions and call edges to getServerStore, getServerSearch, driver, driverSearch, storage driver methods, search, secrets, blob, backup/export;
- boundary class: TENANT, PUBLIC_RESOURCE, SYSTEM/CONTROL_PLANE, WORKER, TEST/MAINTENANCE;
- principal source and Tenant/Workspace derivation;
- whether full async Promise is enclosed in explicit runWithWorkspace;
- timer/retry/detached Promise edges requiring a new context;
- explicit exception rationale and owner/guard contract;
- confidence: statically resolved / dynamic unresolved / manually reviewed.

Algorithm: TypeScript Program built from web/tsconfig.json; resolve aliases and relative imports with TypeScript module resolver; traverse all 127 route ASTs and all server modules; collect exported functions and local call graph; follow imported/re-exported functions; detect direct Store symbols and member chains; detect dynamic import and timer/event callback sinks; output unresolved dynamic edges rather than silently dropping them. Review all unresolved edges manually. Existing guard inventory test is not a substitute.

**AST-backed Store inventory status: BLOCKED / NOT RUN.** No AST extraction was executed. No claim of exhaustive Store consumer coverage is made.

## 7. Trust-boundary classification and exceptions

| Class | Examples | Required rule |
|---|---|---|
| TENANT HTTP | authenticated CRM, leads, notifications, reports, collections, AI, billing routes | Server-derived session + active Tenant + membership + approved Workspace + epoch + role; full handler Promise inside canonical scope |
| API KEY | /api/v1/leads, /api/v1/tasks, /api/v1/notifications | Validate enabled key, owner, explicit Workspace binding and durable Tenant membership; then full awaited handler inside same canonical scope |
| PUBLIC_RESOURCE | booking slug, payment token, widget token, signed webhook/resource routes | Verify token/signature, resolve approved active Tenant↔Workspace mapping, then explicitly scoped operation; never trust path Workspace ID alone |
| SYSTEM / CONTROL PLANE | Workspace registry, Tenant resolution, strict Platform Operator, system backup/maintenance | Dedicated privileged repository/accessor and strict guard; no access to legacy default business snapshot by ordinary Tenant handlers |
| WORKER | timers, pollers, event handlers, schedulers, retries | Each job resolves/validates Tenant + Workspace independently and establishes its own scope; no assumption that timer inherits request ALS |
| TEST / MAINTENANCE | test harness, audit scripts, fixture, backup drill | Synthetic identity, isolated disposable environment, explicit gates and separate owner approval |

Important existing exceptions:
- runWithoutWorkspace in Workspace registry is intentional global metadata access; do not blanket-delete it.
- Public route mapping is held in default/system key namespace in current implementation; distinguish it from default customer business snapshot.
- System/operator guards that deliberately establish DEFAULT_WORKSPACE_ID are not tenant data guards.
- Session-only auth and Tenant lifecycle endpoints must be classified by exact resource/data access; guardSessionApi is not authorization for Tenant business data.
- Search, blobs, attachments, secrets, export and backup are data consumers even if they do not call collection APIs directly.

## 8. Proposed fail-closed request contract

Target contract for future implementation; not implemented or tested here.

1. Credential principal: derive only from verified HttpOnly session or valid API key. Client body/query/header Workspace/Tenant fields are not authority.
2. Durable authorization: resolve active Tenant, active membership, approved Workspace mapping, active Workspace membership/role and generation equality. Fail closed on missing, stale, revoked, ambiguous or unavailable mapping.
3. Canonical scope: after authorization, invoke the complete async handler within one runWithWorkspace(validatedWorkspaceId, () => handler(...), validatedPrincipal); wrapper must await and return the entire Promise. No reliance on context installed in a preceding async guard.
4. Nested services: consume validated server context; no caller-supplied Tenant/Workspace authority. A service called from a scoped request must either inherit exact scope or receive explicit validated context.
5. Store access: tenant-owned Store/search/blob/secrets/export methods require valid scoped context. Missing context must throw/deny and must never select legacy default business snapshot.
6. Status contract: missing/invalid credential → 401; authenticated principal without authorized Tenant/Workspace scope → 403 (or 404 for object-level non-disclosure where API contract chooses it); durable authorization/control-plane unavailable → 503; no silent compatibility fallback.
7. API v1: keep key validation/rate limit/audit behavior, but run the complete awaited v1 handler inside the same canonical scope as cookie-session routes.
8. Public resources: resource token/signature → mapping → active Tenant/Workspace resolution → scoped operation. Invalid, stale or unmapped token denies.
9. System APIs: only named, narrow system/control-plane methods under strict system/operator authority. No general Store getter that infers system access from absent context.
10. Workers: new job scope at each execution/retry; timer callbacks do not inherit HTTP request scope. Detached promises must be awaited or explicitly scoped.
11. Control-plane bootstrap: Tenant resolver needs explicit privileged control-plane read path that does not depend on ordinary tenant Store context. This avoids resolver recursion when tenant Store becomes fail-closed.
12. No default tenant: default is not a Tenant or customer Workspace. It may survive only as a quarantined legacy namespace and/or temporary system metadata store with explicit access APIs.

## 9. P0-TI-01..07 implementation decomposition and acceptance

| Package | Scope | Minimum acceptance/evidence |
|---|---|---|
| P0-TI-01 | Canonical request boundary for cookie session | Production Next HTTP trace proves context is present at handler, nested service and Store getter; full awaited Promise scoped; errors do not leak context |
| P0-TI-02 | Fail-closed Store/search/data access | Missing context cannot read/write default customer snapshot; control-plane resolver still functions through explicit privileged API; tests prove no fallback |
| P0-TI-03 | API v1 shared boundary | All three v1 endpoints use same scope; keys bound to A cannot access B; positive/negative GET/POST tests and SQL placement evidence |
| P0-TI-04 | System/default separation | Registry and public-route metadata remain functional via system-only path; ordinary Tenant APIs cannot access default business snapshot; explicit system guard tests |
| P0-TI-05 | Public routes and workers | Token-to-mapping authorization, worker-per-job scope, retry/timer/event isolation; concurrent A/B barrier tests |
| P0-TI-06 | Generation fencing | One predicate checks active Tenant + membership + approved mapping + scope_generation_epoch = generation_epoch; stale/future/revoked/race tests across request, v1, switch and provisioning |
| P0-TI-07 | End-to-end acceptance and CI gate | Built Next production runtime + disposable PostgreSQL HTTP matrix; SQL row placement; CI cannot silently skip; route/consumer inventory gate |

Global acceptance:
- two synthetic Tenants A/B and distinct Workspaces;
- own read/write allowed; foreign read/update/delete denied;
- list/search/notifications/events/export/blob/secrets are tenant-only;
- API v1 keys cannot cross their bound Workspace;
- spoofed Workspace/Tenant IDs ignored/rejected;
- absent context never falls back to default;
- resolver outage returns 503;
- stale/revoked/inactive mapping denied;
- overlapping A/B HTTP requests cannot exchange ALS context;
- public token routes and background workers are separately scoped;
- system registry/operator functions continue only through explicit authority;
- SQL inspection proves A/B records in their respective Workspace rows and no Tenant-owned marker in default business snapshot;
- production Next runtime build ID, Node/Next/PG versions and all evidence tied to exact tested SHA.

No implementation package is authorized by this report.

## 10. Written-only disposable PostgreSQL fixture plan (NOT EXECUTED)

Paper plan only. No DB was created, connected, inspected, initialized, queried or deleted.

### 10.1 Approval and preflight gates

Before any future fixture execution, obtain separate explicit owner approval for that execution and exact scope. Confirm:
- execution is local, disposable and non-shared;
- both environment gates are present: AIWS_TEST_FIXTURE_OWNER_APPROVED=1 and AIWS_TEST_FIXTURE_ENABLED=1;
- no CI/shared/remote/staging/production DSN or credential can be inherited;
- outbound network is disabled or tightly allowlisted;
- local runtime identity, filesystem path, port and database name are unique to this run;
- no existing developer database/data directory is reused.

If any check is uncertain, STOP before connecting.

### 10.2 Disposable identity

Create a fresh isolated PostgreSQL cluster/data directory dedicated to this run, bound to loopback only, with a unique random role credential and database name such as aiws_audit_<run-id>. Do not reuse the historical audit database name blindly. Use the supported PostgreSQL version selected by owner (PG16 first; PG17 compatibility can be a separate run). No production secrets or credentials.

Before the app starts, independently verify and record:
- current_database() equals the exact generated disposable database name;
- current_user equals the fixture-only non-superuser role;
- server address is loopback and port is the fixture-only port;
- server version and cluster/data directory correspond to the newly created local cluster;
- database is not a template/shared database and has no external clients;
- connection string contains no production hostname or shared credential;
- application environment points only to this database and an isolated data directory.

A mismatch or missing proof is a hard stop. Do not switch to another DSN to “fix” it.

### 10.3 Provision synthetic Tenant A/B

After migrations are separately authorized for the new empty disposable database only:
1. start the production-built Next app locally with exact locked dependencies and fixture-only environment;
2. create two synthetic principals with unrelated credentials and identifiers;
3. create/register Tenant A and Tenant B using approved HTTP lifecycle flows;
4. activate both using a test-only operator identity with narrowly scoped test grant;
5. provision one Workspace per Tenant and verify durable mapping and membership;
6. create unique synthetic markers in leads/tasks/notifications/search/blob-like resources, including a B-only secret marker;
7. issue one API key explicitly bound to A's Workspace and another explicitly bound to B's Workspace;
8. never insert or copy real customer records.

### 10.4 HTTP test matrix

Use real HTTP requests to the built production Next server, not direct route-function imports:
- own A/B GET, list, create and update;
- A attempts B private read/update/delete; B repeats against A;
- list/search/notifications/events/export/blob and attachment paths;
- API v1 GET/POST under A key and B key;
- missing/disabled/wrong-Workspace/revoked key;
- Workspace ID spoofing in body/query/header/path and hostile switch;
- missing request context;
- resolver/control-plane unavailable in an isolated controlled failure scenario;
- revoked membership, inactive Tenant, stale/future generation;
- parallel overlapping A/B requests using explicit barriers and delayed nested service calls;
- public token route mapped to A, wrong/stale token and cross-Tenant attempts;
- background worker execution for A and B in separate job scopes.

Expected outcomes: own data visible; foreign data denied without leaking payload; no customer Store fallback to default; unavailable resolver fails closed; A/B concurrent requests remain isolated.

### 10.5 SQL placement and integrity checks

After each group of requests, inspect only the disposable database:
- Tenant/Workspace control-plane rows and memberships;
- workspace_kv rows for A, B and default;
- blobs/attachments and search documents;
- v1-created records;
- notification/event projections;
- marker counts and checksums.

Required invariant: every Tenant-owned marker is attached to its approved Workspace; no Tenant-owned marker appears in the default business snapshot; system registry/public-route metadata is explicitly distinguishable from business data. Preserve sanitized query results and hashes, not secrets.

### 10.6 Cleanup and evidence

After test completion:
- stop Next server and worker processes cleanly;
- close DB pools and verify no fixture clients remain;
- archive sanitized HTTP transcripts, SQL result summaries, build ID, version info and SHA256 manifest;
- independently re-check cluster path and generated run ID before deleting the ephemeral cluster;
- destroy only the fixture-owned cluster/data directory after explicit cleanup authorization and positive identity re-verification;
- never issue broad cleanup against a developer/shared database;
- record final absence of fixture processes/files and exact cleanup evidence.

Do not use destructive UI fixture scripts or any fixture containing unbounded TRUNCATE ... CASCADE against a non-disposable target. A cleanup failure means retain the isolated fixture, mark cleanup BLOCKED and escalate; do not broaden cleanup.

## 11. Risks / unresolved evidence

| Item | Current status | Risk / next evidence |
|---|---|---|
| ALS propagation in production Next | Existing run-003 confirms data leakage; this agent did not rerun | Fresh debugger/HTTP identity trace needed |
| ALS module duplication | NOT PROVEN / NOT DISPROVEN | Inspect production bundle and runtime module identity |
| Exact Store consumer AST graph | NOT RUN | TypeScript Program + import/call graph needed; search inventory is preliminary |
| Route guard AST inventory | Existing source test uses TS AST, asserts 127 routes | Test was not executed in this task; guard classification does not prove Store propagation |
| Worker scope | Candidate timers/pollers identified | Trace every job/retry/event callback and scope each independently |
| Fail-closed Store design | Must preserve explicit control-plane access | Avoid resolver recursion and blanket default ban |
| Tenant generation fencing | Prior CORE review identified resolver epoch gap | Include as P0-TI-06; do not expand beyond agreed scope |
| Legacy default business data | Ambiguous ownership | Out of scope; separate owner decision and migration design |
| Existing audit evidence | Strong, two runs reported | PR #136 remains open and unmerged; no product fix |
| Fixture environment | Paper plan only | Separate owner approval, identity gates and execution evidence required |

## 12. Work log / evidence status

| Activity | Status |
|---|---|
| Read current owner decision and mandatory Coordination documents | DONE |
| Verify live main and Coordination SHA | DONE |
| Verify CORE preparation branch and PR #136 | DONE |
| Read both fresh CORE/DESIGN handoffs and assigned CORE reports | DONE |
| Review run-003 production Next + PG16.4 evidence | DONE (existing evidence only) |
| Inspect current main context/auth/Store/API v1 source | DONE |
| Record package versions and existing production build evidence | DONE |
| Enumerate 127 API route files from complete Git tree | DONE |
| Review existing TypeScript AST route guard inventory implementation | DONE (source review only) |
| Full AST-backed Store consumer graph | BLOCKED / NOT RUN |
| Fresh production Next runtime context-identity diagnostic | BLOCKED / NOT RUN |
| ALS module identity in generated production bundle | BLOCKED / NOT RUN |
| Tests / build / CI / fixtures | NOT RUN (owner-prohibited) |
| DB create/connect/query/SQL/DDL | NOT RUN (owner-prohibited) |
| Code/tests/CI/config/SQL/DB/infrastructure | NOT CHANGED |
| Branch / PR creation or modification | NOT DONE |
| main | NOT CHANGED |
| Preparation branch | NOT CHANGED |

## 13. Coordinator next action

Please review this handoff and request a narrowly scoped owner decision for the two blocked evidence items:
1. read-only production Next runtime diagnostic with local isolated fixture connectivity if required, but no code/test/CI changes and no production/shared DB;
2. execution of a static TypeScript AST inventory tool against a read-only source checkout, producing a complete route/service/worker Store call graph.

Until those approvals and evidence exist, P0-TI-00 remains BLOCKED, no P0-TI-01..07 implementation should start, and AUDIT-008/009 remain NO-GO for real customer data.
