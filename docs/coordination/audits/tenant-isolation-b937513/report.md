# CORE Tenant Isolation & AST Call Graph Audit

**Status:** `AUDIT INCOMPLETE FOR SECURITY ADMISSION — FINDINGS RECORDED`  
**Scope:** READ-ONLY / AUDIT ONLY. No source, tests, workflow or runtime configuration changed.  
**Analyzed commit:** `b93751331bd12a7b7e32db38946447afdaf5383e`

## 1. Executive summary

The audit independently downloaded and parsed the original AST workflow artifact and both Real-HTTP Tenant acceptance artifacts. The AST artifact identifies exactly 220 unresolved call expressions (60 production, 160 test); all 220 are classified in the machine-readable overlay. The unresolved edges are predominantly analyzer limitations, not 220 missing application calls.

**Confirmed application findings:** (1) scheduler enumeration is not tenant-lifecycle aware: `activeWorkspaceIds()` returns every row from the global `workspaces` registry, and `runTickAcrossWorkspaces()` runs every tick without checking active Tenant + approved mapping; (2) public widget AI calls are not persisted to the Tenant provider-usage ledger. The widget establishes Workspace-only context, while `recordAiProviderUsage()` returns `false` when Tenant/user identity is absent and the gateway ignores that boolean. The second finding is a confirmed accounting/attribution behavior; whether it is a billing defect depends on whether public AI usage is required to count against the owning Tenant.

**Confirmed storage limitation:** file and SQLite drivers namespace KV snapshots by `@@ws:<id>`, but their blob store and in-memory search backend are global, not Workspace-scoped. The Tenant control-plane rejects non-PostgreSQL drivers, so this is not confirmed as externally reachable through supported Tenant HTTP routes; nevertheless these drivers must not be treated as Tenant-isolated storage.

No cross-Tenant read/write defect was confirmed in the reviewed PostgreSQL authenticated CRUD/API-key/search paths. That is not a PASS: public token routes, background lifecycle behavior, asynchronous delivery, AI retrieval/usage attribution, CRM/STT concurrency and non-PostgreSQL driver behavior remain incompletely covered.

**Confirmed application gaps:** 2 (worker lifecycle fence; public AI usage attribution).  
**Additional confirmed architecture limitation:** 1 non-PostgreSQL storage isolation limitation (guarded/non-supported for durable Tenant authorization).  
**Overall verdict:** NOT PASS / NOT SUFFICIENT FOR CUSTOMER-DATA ADMISSION. AUDIT-008 and AUDIT-009 remain open.

## 2. Commit and provenance

- Workflow: [CORE hosted end-to-end #52697274530](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530)
- Workflow head SHA verified through GitHub Actions API: `b93751331bd12a7b7e32db38946447afdaf5383e`.
- AST artifact: [core-ast-b93751331bd12a7b7e32db38946447afdaf5383e](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530/artifacts/18218926717), artifact ID `18218926717`.
- Real-HTTP PG16 artifact: [tenant-http-pg16](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530/artifacts/18218516915), artifact ID `18218516915`.
- Real-HTTP PG17 artifact: [tenant-http-pg17](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530/artifacts/18218062706), artifact ID `18218062706`.

All three archives were downloaded through GitHub artifact APIs and parsed locally. The AST archive contains all eight requested files: `call-graph.json`, `import-graph.json`, `route-store-reachability.json`, `source-inventory.json`, `store-callsites.json`, `store-factories.json`, `compiler-diagnostics.json`, `summary.json`.

AST summary, independently read from `summary.json`:

| Metric | Value |
|---|---:|
| Source commit | `b93751331bd12a7b7e32db38946447afdaf5383e` |
| TypeScript | 5.9.3 |
| Source files | 610 |
| TypeScript diagnostics | 0 |
| Imports | 3,276 |
| Unresolved imports | 0 |
| Call/new edges | 44,740 |
| Unresolved calls | 220 |
| Store data callsites | 362 |
| Store factory calls | 416 |
| API route roots | 180 |
| Routes reaching store in static graph | 53 |

Zero diagnostics and zero unresolved static imports are useful checks, but do not establish call-graph completeness.

## 3. Classification of all 220 unresolved calls

The AST producer's `call-graph.json` records each unresolved edge with caller file, line, enclosing function, expression and `symbol-not-resolved` reason. The overlay in [unresolved-classification.json](./unresolved-classification.json) classifies every entry by its original zero-based position in `call-graph.json → unresolvedEdges`. Join `categoryCodesByOriginalOrder[i]` to `unresolvedEdges[i]`; the JSON includes the category legend and counts.

| Category | Production | Tests | Total |
|---|---:|---:|---:|
| 1. Dynamic import / dynamic dispatch | 38 | 95 | 133 |
| 2. Callback / dependency injection | 14 | 1 | 15 |
| 3. Framework/library call | 2 | 19 | 21 |
| 4. TypeScript symbol-resolution limitation | 0 | 45 | 45 |
| 5. IIFE / anonymous function / closure | 6 | 0 | 6 |
| 6. Ambiguous symbol relationship | 0 | 0 | 0 |
| 7. Real unresolved project call | 0 | 0 | 0 |
| 8. Not classified | 0 | 0 | 0 |
| **Total** | **60** | **160** | **220** |

### 3.1 Production calls (60)

The full per-call table is in [production-unresolved.md](./production-unresolved.md). It includes file, line, enclosing caller, expression, category and tenant relevance for all 60 production entries.

Interpretation:
- The 38 `import` expressions are dynamic `import()` call sites. The AST implementation records `n.expression.getText()`; for dynamic imports this becomes only `import`, omitting the module specifier. This is an analyzer representation limitation, not a missing static import. The 38 production source locations were checked against their source statements and their targets are existing internal modules or declared provider packages.
- The 14 callback/DI expressions are injected `fetchImpl` or `providerFactory` calls. Their runtime target is supplied by the dependency contract, not a statically named function at the call site.
- The 6 IIFEs/closures are inline function expressions invoked immediately; they have no named declaration target.
- The 2 framework/library calls are the SQLite transaction callback in search index replacement and Zustand `createStore`.
- No confirmed missing project target was found among the 60 production entries after source review. This does not imply that the application is free of defects; the worker lifecycle finding below is independent of unresolved call resolution.

### 3.2 Test calls (160)

The 160 test-only entries are also individually represented in the classification overlay and original AST artifact:
- 95 dynamic imports;
- 45 non-null-asserted helper/method calls such as `makeWs!`, `runWs!` and optional `.transcribe!` in tests;
- 19 Vitest/Jest-style `describe.each`, `it.each`, `skipIf` or ordinary collection method calls;
- 1 callback/type-assertion invocation.

The 45 TypeScript-resolution cases are not evidence of missing test helpers: the expressions are wrapped in non-null assertions or type assertions, which the AST script does not unwrap before `checker.getSymbolAtLocation(expr)`. The helper declarations and typed optional methods must still be reviewed at their source declarations when changing those tests.

### 3.3 AST reachability limitations

Source: [scripts/core-tenant-ast-audit.mjs](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/scripts/core-tenant-ast-audit.mjs#L96-L105) and [lines 130–145](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/scripts/core-tenant-ast-audit.mjs#L130-L145).

The script:
1. obtains a symbol only from `checker.getSymbolAtLocation(expr)` (with a PropertyAccess-name fallback);
2. records unresolved calls but does not infer a target;
3. constructs route adjacency only from edges with a non-null `targetId`;
4. reports reachable unresolved calls but cannot traverse through those unresolved edges;
5. discovers roots only from exported HTTP method handlers in `app/api/**/route.*`.

Consequences:
- Dynamic imports and callback dispatches are absent from static route traversal.
- The 53/180 `routesReachingStore` metric is not a completeness or safety metric.
- Page handlers, worker entrypoints, timers and asynchronous tasks are not route roots.
- Zero diagnostics cannot establish that all runtime call targets were analyzed.

## 4. Tenant isolation: reviewed boundaries and evidence

### 4.1 Request context and authorization

- [workspaces/context.ts:34–66](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/workspaces/context.ts#L34-L66): AsyncLocalStorage stores Workspace, principal and optional Tenant identity. Switching Workspace drops the previous Tenant identity; same-Workspace nesting preserves it only when the principal is unchanged.
- [tenant-context-store.ts:15–31](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/tenant-context-store.ts#L15-L31): durable Tenant authorization requires a PostgreSQL control-plane driver; file/SQLite throws rather than silently authorizing through legacy membership.
- [tenant-context.ts:94–105](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/tenant-context.ts#L94-L105): public route resolution requires an approved Workspace mapping and active Tenant.
- [workspaces/index.ts:366–375](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/workspaces/index.ts#L366-L375): public resource mapping rejects file/SQLite, default Workspace, invalid/missing mapping and delegates to the active-Tenant check.

**Assessment:** CONFIRMED for the reviewed request guard and public mapping code. Missing/invalid durable Tenant context fails closed on the supported PostgreSQL path. The default Workspace fallback remains a deliberate single-company compatibility mode when no ALS context exists; it must not be used as evidence of multi-Tenant safety.

### 4.2 PostgreSQL store, namespaces, blobs and search

- [store.ts:110–123](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/store.ts#L110-L123): non-default snapshot keys are suffixed with `@@ws:<id>`.
- [store.ts:135–165](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/store.ts#L135-L165): store API selects the current Workspace engine; named Workspace search returns `null` on non-PostgreSQL drivers.
- [storage/postgres.ts:96–103](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/storage/postgres.ts#L96-L103): in-memory mirrors are keyed by Workspace ID.
- [storage/postgres.ts:430–459](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/storage/postgres.ts#L430-L459): storage derives Workspace identity from the namespaced key, persists it per Workspace and creates search backend with explicit Workspace ID.
- Real-HTTP artifacts independently confirm A/B separation in `workspace_kv` and `search_docs` on PG16 and PG17.

**Assessment:** CONFIRMED for the tested PostgreSQL storage/search paths. This does not cover every consumer, public route or worker.

### 4.3 File and SQLite drivers

- [file-driver.ts:32–42, 72–87](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/storage/file-driver.ts#L32-L87): KV keys can be namespaced by the store wrapper, but `getBlob(id)` reads one global attachments directory.
- [sqlite-driver.ts:37–47, 82–100](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/storage/sqlite-driver.ts#L37-L47): SQLite blob lookup uses `SELECT bytes FROM blobs WHERE id = ?`; it has no Workspace predicate. The driver also returns one in-memory FTS backend for every Workspace.
- [attachments.ts:57–69, 92–116](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/storage/attachments.ts#L57-L116): persisted snapshots contain `blob:<sha256>` references and hydration resolves them through the driver's `getBlob`.
- [store.ts:71–86](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/store.ts#L71-L86): search-sync rebuilds via `driver.search(ws)`; file/SQLite `search()` returns the same global in-memory backend. `driverSearch()` hides named-Workspace search from named requests, but does not make the underlying blob/search primitives Workspace-isolated.

**Assessment:** CONFIRMED architecture limitation. No supported Tenant HTTP exploit was established because Tenant control-plane authorization explicitly refuses non-PostgreSQL drivers. Any internal or future multi-Workspace use of file/SQLite must be treated as unsafe until blob and search APIs are Workspace-scoped or those modes are prohibited at runtime.

### 4.4 Workers and schedulers

- [workspaces/index.ts:87–105](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/workspaces/index.ts#L87-L105): `listWorkspaces()` returns every row in the global Workspace registry.
- [workspaces/index.ts:293–319](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/workspaces/index.ts#L293-L319): `activeWorkspaceIds()` simply maps every listed Workspace ID; `runTickAcrossWorkspaces()` runs the tick in each Workspace context.
- Compare [tenant-context.ts:94–105](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/tenant-context.ts#L94-L105): public entrypoints explicitly require approved mapping + active Tenant. The worker path does not call this gate or an equivalent lifecycle filter.

**Finding F-01 — CONFIRMED:** worker lifecycle fence is missing. Pending-review, suspended and unmapped Workspaces are not excluded by the scheduler enumerator. This applies to every ticker using `runTickAcrossWorkspaces`, including auto-sync, mail/Telegram polling, calendar/reminder tasks, workflow execution, outbound export, reports and notifications. The data store remains Workspace-scoped, but external side effects may continue after Tenant suspension. No live external delivery was attempted because the scope is read-only.

### 4.5 Event bus and outbound delivery

- [events/bus.ts:132–172](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/events/bus.ts#L132-L172): event configuration and notification writes are read through the current Workspace context; webhook delivery and workflow rules are fire-and-forget.
- [events/bus.ts:190–204](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/events/bus.ts#L190-L204): webhook sends use the Workspace's URLs/secret; source comments explicitly state retries are outside the current implementation.
- [outbound.ts:33–46, 61–92](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/outbound.ts#L33-L92): outbound payload is built from current Workspace leads and current Workspace outbound config; periodic tick uses the common scheduler.

**Assessment:** code is Workspace-context scoped, but async cross-Workspace delivery, error persistence and future retry behavior were NOT COVERED by the 72-check HTTP suite. There is no retry queue to test today. F-01 means suspended Workspaces can still reach these tickers.

### 4.6 AI, knowledge, retrieval and embeddings

- [ai/knowledge.ts:84–107](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/ai/knowledge.ts#L84-L107): legacy agent knowledge is collected from the current Workspace store.
- SaaS assistant execution and knowledge-source routes require a Tenant authorization context and use Tenant-scoped source/document identifiers; indexed blob reads are performed in the current Workspace.
- [ai/gateway.ts:149–152, 174–189](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/ai/gateway.ts#L149-L189): gateway quota and trace file keys are Workspace-based.
- [ai/gateway.ts:276–301](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/ai/gateway.ts#L276-L301) calls tenant usage persistence; [ai-provider-usage-runtime.ts:73–101](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/saas/ai-provider-usage-runtime.ts#L73-L101) returns `false` if Tenant ID or user ID is absent.
- Public widget and inbound channel paths establish Workspace context from a token/path mapping but do not necessarily establish a logged-in Tenant principal. This can leave Tenant usage attribution absent even while Workspace quota/trace files are written.

**Assessment:** legacy knowledge is Workspace-scoped; SaaS knowledge queries bind `tenant_id`, require active source ACLs and approved Workspace mappings, restrict non-admin members to their current Workspace, then read the blob under that Workspace context and verify SHA-256 ([ai/reply.ts:273–343](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/ai/reply.ts#L273-L343)). SaaS assistant references fail closed without Tenant/user identity. No vector/embedding retrieval implementation was identified in the scanned TypeScript program; embedding isolation is therefore NOT COVERED (an external service outside this program is not assessed). **Confirmed attribution gap:** public widget routes call `runWithWorkspace(workspaceId, …)` without Tenant/user identity ([widget route:33–44](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/app/api/widget/%5Btoken%5D/messages/route.ts#L33-L44)); `handleWidgetMessage` calls `aiReply` ([widget.ts:268–278](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/widget.ts#L268-L278)); gateway calls Tenant usage persistence, but `recordAiProviderUsage` returns false when `tenantId` or `userId` is absent ([ai-provider-usage-runtime.ts:73–76](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/saas/ai-provider-usage-runtime.ts#L73-L76)) and the gateway does not check the boolean ([gateway.ts:276–301](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/lib/server/ai/gateway.ts#L276-L301)). Tenant-level attribution of public AI usage is therefore absent in this path. Do not infer safety from workspace-local quotas.

### 4.7 Public routes

- `publicRouteWorkspace(kind, routeId)` validates a persisted Workspace mapping and requires active Tenant + approved mapping.
- Public pay, rating/CSAT and widget handlers use token-to-Workspace mapping before entering Workspace context. Booking uses `workspaceBySlug()` followed by `resolveMappedTenantWorkspace()` in [api/book/[slug]/route.ts:24–39, 42–66](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/app/api/book/%5Bslug%5D/route.ts#L24-L66); the page repeats the mapping check at [book/[slug]/page.tsx:20–33](https://github.com/avsuglobov/Var3-Qwen/blob/b93751331bd12a7b7e32db38946447afdaf5383e/web/app/book/%5Bslug%5D/page.tsx#L20-L33). The token remains a bearer credential; the mapping establishes only the server-side data boundary.
- The two Real-HTTP artifacts test public webhook secret validation and event isolation, but do not test cross-Tenant replay/invalid/revoked cases for pay, book, rate and widget tokens individually.

**Assessment:** mapping code CONFIRMED; route-specific cross-Tenant acceptance for `/pay/[id]`, `/book/[slug]`, `/rate/[token]`, `/widget/[token]` is NOT COVERED. A valid public token intentionally grants access to its own public resource; tests must prove it cannot be rebound or used to select another Workspace.

### 4.8 Search

- PostgreSQL search backend is created with an explicit Workspace ID; its queries constrain `search_docs.workspace_id`.
- `getServerStore().driverSearch()` returns no search backend for a named Workspace when driver is file/SQLite.
- Real-HTTP PG16/17 artifacts confirm the two sentinel search indexes are separated by Workspace ID.

**Assessment:** PostgreSQL Workspace filtering CONFIRMED. Result metadata/count side channels and search under concurrent worker context were NOT COVERED. File/SQLite shared backend remains the architecture limitation in §4.3.

### 4.9 CRM and STT

- CRM and STT credentials are read from Workspace-scoped secrets; their API clients accept injected fetch functions and execute using the current Workspace config.
- STT local usage/traces are keyed by Workspace; CRM records and lead mutations use the current Workspace store.
- Public webhook handlers resolve a mapped Workspace before dispatch; async work is initiated while that Workspace context is active.

**Assessment:** per-Workspace credential and storage scoping is visible in code. Cross-Tenant concurrent CRM/STT requests, provider credential swap, trace/quota attribution and post-response async completion were NOT COVERED by the HTTP acceptance artifacts. Tenant-level aggregation across multiple Workspaces is not proven.

## 5. Existing acceptance tests: what they prove and what they do not

The independently downloaded artifact JSONs report:
- PG16: `postgres=16, passed=72, failed=0`.
- PG17: `postgres=17, passed=72, failed=0`.

The 72 checks cover:
- two-tenant login, missing session and no-active-Workspace fail-closed;
- own-Workspace selection and API-key inventory/ownership;
- CRUD isolation and direct foreign-ID read/update/delete;
- spoofed Workspace in body, query and header;
- v1 API-key scope and default Workspace rejection;
- webhook secret validation and Workspace-local event publication;
- session revocation, operator grants and membership revocation;
- 12 parallel A/B requests with no observed ALS context crossover;
- restart persistence, Workspace KV partition and default-pool sentinel;
- PostgreSQL `search_docs` partition.

Additional source-level test evidence reviewed:
- `tenant-route-guard-inventory.test.ts` classifies every API route into an authorization boundary and explicitly checks both public booking methods use approved Tenant mapping. This is a static inventory assertion, not an end-to-end test of every public token flow.
- `workspace-context.test.ts` covers same-Workspace principal inheritance, clearing Tenant identity on Workspace switch, and concurrent async A/B context separation.
- `ai-assistant-execution-security.test.ts` checks Tenant-scoped assistant lookup, no legacy fallback for a SaaS UUID, source ACLs, active/indexed source checks and refusal to read documents after ACL denial.
- `agent-knowledge.test.ts` checks legacy knowledge isolation between default and named Workspace snapshots.
- `stt.test.ts` and `crm-gateway.test.ts` cover per-Workspace credentials, quotas/traces or CRM status in unit-level flows. They do not prove cross-Tenant concurrent provider calls through real HTTP entrypoints.
- `web-widget.test.ts` checks token-not-found, disabled widget, Origin validation, session behavior and AI reply; `pay-token.test.ts` checks token format and lookup. Neither is a cross-Tenant replay matrix for all public routes.

These results are strong evidence for the covered PostgreSQL request/data paths, not a general Tenant Isolation certification. In particular, they do not establish:
- worker exclusion for pending/suspended/unmapped tenants;
- token-boundary behavior for each pay/book/rate/widget route;
- asynchronous webhook/outbound/CRM/STT cross-Workspace delivery and retry behavior;
- AI retrieval/embeddings or public-ingress Tenant usage attribution;
- file/SQLite Tenant isolation.

## 6. Uncovered scenarios and risk

| Zone | Status | Missing evidence / risk |
|---|---|---|
| Worker lifecycle | **CONFIRMED gap** | Pending/suspended/unmapped Workspaces still enter scheduled ticks; external side effects may continue. |
| Sequential worker context | NOT COVERED | A/B tick sequence, thrown/rejected tick, nested task, timer/microtask and no-context default behavior tested against real consumers. |
| Event bus/outbound | NOT COVERED | Two tenants with distinct URLs/secrets under concurrent deferred fetch; verify event body and failure state cannot cross. No retry system exists today. |
| AI retrieval | NOT COVERED | Cross-Tenant source/document selection and conversation-history isolation through public widget and authenticated AI routes. |
| Embeddings | NOT COVERED | No embedding/vector retrieval path identified; if one exists outside scanned TS source or in an external service, its namespace/filter contract is unknown. |
| Public pay/book/rate/widget | NOT COVERED | Each token/slug needs foreign-token, revoked mapping, suspended Tenant and altered path/body/header acceptance cases. |
| Search metadata | NOT COVERED | Counts, facets, timing and concurrent index rebuild side channels; PostgreSQL row filtering itself is confirmed. |
| CRM/STT | NOT COVERED | Concurrent cross-Workspace provider credentials, quota, trace and async completion isolation. |
| File/SQLite | **CONFIRMED limitation** | KV keys namespace, but blobs/search backend are shared; Tenant auth rejects these drivers, so external exploitability is not confirmed. |
| Missing ALS context | NOT COVERED | Default store is selected when no context exists; ensure every non-legacy Tenant entrypoint establishes context before first store access. |

## 7. Recommended acceptance tests

1. **Worker lifecycle matrix:** create active+approved, pending_review, suspended and unmapped Workspaces. Assert only active+approved tenants enter all scheduler callbacks. Assert no provider/network call, event, CRM sync, mail/Telegram poll or outbound export occurs for excluded workspaces. Repeat after Tenant status/mapping changes without process restart.
2. **Worker context isolation:** execute A then B then A; include delayed promises, rejected tick, nested Workspace switch, fire-and-forget child task and timer. Assert every store/secrets/trace write remains in its originating Workspace and no previous Tenant principal is inherited.
3. **Event/outbound async isolation:** A/B distinct webhook URL, secret and payload marker; hold both fetch promises, interleave completion and errors, verify correct destination/signature and per-Workspace error state. If retries are introduced, persist immutable Workspace/Tenant identity and idempotency key with the queued event.
4. **Public token matrix:** for pay, book, rate and widget, test A token against B resource and vice versa, invalid/revoked token, approved→pending mapping, active→suspended Tenant, replay after remap, and spoofed Workspace ID in body/query/header. Run on PG16/17.
5. **AI isolation:** seed unique canary documents, embeddings (if introduced), dialog history and source IDs for A/B; query from A/B and public widget. Verify no foreign content, source IDs, counts or metadata. Explicitly decide how public AI usage is attributed to the owning Tenant when there is no user session.
6. **Search:** cross-Workspace query, no-match/count/facet behavior, concurrent index rebuild, default Workspace and named Workspace. Verify every PostgreSQL query binds Workspace ID.
7. **CRM/STT:** distinct provider credentials and canary responses for A/B; overlap requests and delay completion; verify credentials, quota, trace and stored result never cross. Include public webhook ingress and failure paths.
8. **Driver policy:** either prohibit file/SQLite when named Workspaces or Tenant features are enabled, or make blob get/put, GC and search backends Workspace-scoped. Add a regression test that submits a foreign `blob:<sha256>` reference and proves no other Workspace bytes can be hydrated.

## 8. Confirmed defects

### F-01 — Scheduler ignores Tenant lifecycle state

- **Status:** CONFIRMED (code-level eligibility gap).
- **Severity:** High for data processing governance; actual outbound disclosure not reproduced.
- **Evidence:** `web/lib/server/workspaces/index.ts:87–105` returns all Workspace rows; `:297–300` maps every row to activeWorkspaceIds; `:308–317` executes every tick. The active/approved Tenant check exists separately in `web/lib/server/tenant-context.ts:94–105` and is not called by scheduler enumeration.
- **Impact:** suspended/pending/unmapped Workspace integrations may continue polling, syncing, processing AI or exporting data.
- **Required proof to close:** tests in recommendation 1 with network side-effect assertions.

### F-03 — Public widget AI usage is not attributed to the owning Tenant

- **Status:** CONFIRMED behavior; whether it is a billing defect depends on the product's accounting policy.
- **Severity:** Medium for usage accounting and Tenant-level quota/credit reconciliation; not a data-read isolation defect.
- **Evidence:** `web/app/api/widget/[token]/messages/route.ts:33–44` resolves a public token then enters `runWithWorkspace(workspaceId, …)` without Tenant/user identity. `web/lib/server/widget.ts:268–278` calls `aiReply()`. `web/lib/server/ai/gateway.ts:276–301` invokes `recordAiProviderUsage()` but ignores its boolean return. `web/lib/server/saas/ai-provider-usage-runtime.ts:73–76` returns `false` when `workspaceContext().tenantId` or `userId` is absent.
- **Impact:** public widget AI provider usage is omitted from `saas_ai_provider_usage`; workspace-local `ai-usage/<workspace>.json` and traces still update. Public Telegram/VK webhook contexts are similarly Workspace-only and require their own attribution decision.
- **Required proof to close:** add an acceptance test that posts a public widget AI message and verifies usage is attributed to the mapped Tenant (using an explicit service principal/system actor if required), and that failure to persist usage is observable rather than silently ignored.

### F-02 — File/SQLite blob and search primitives are not Workspace-isolated

- **Status:** CONFIRMED implementation limitation; external Tenant exploitability NOT CONFIRMED.
- **Severity:** Medium if a named Workspace is ever used with these drivers.
- **Evidence:** `file-driver.ts:32–42` and `sqlite-driver.ts:37–47` use global blob lookup; both expose one shared search backend. `attachments.ts:57–69,92–116` accepts existing blob references and hydrates them through `getBlob`. Tenant authorization refuses non-PostgreSQL drivers at `tenant-context-store.ts:15–31`; public route mapping returns null for non-PostgreSQL at `workspaces/index.ts:366–375`.
- **Impact:** a future/internal multi-Workspace use could expose another Workspace's blob bytes or overwrite shared search index state. Current supported Tenant HTTP reachability was not demonstrated.
- **Required proof to close:** enforce driver policy at startup and/or implement Workspace-aware blob/search operations with cross-Workspace tests.

## 9. Residual risks and limitations

- No source code, tests, workflow or runtime configuration was modified or executed for remediation; this is a read-only source/artifact audit.
- No live external webhook, CRM, STT or AI provider calls were made.
- The AST's dynamic import records omit module specifiers; category 1 is syntactic classification. The 38 production import callsites were checked against source; 95 test dynamic imports are classified by syntax and remain test-only.
- No embedding/vector retrieval implementation was found in the audited source inventory; this is not proof that no external embedding system exists.
- The two 72/72 HTTP artifacts are scoped acceptance, not customer-data admission.
- AUDIT-008 and AUDIT-009 are not closed by this report.

## 10. Final verdict

**NOT PASS.** The supported PostgreSQL request/CRUD/API-key/search boundaries have strong positive evidence from 72/72 Real-HTTP checks on PG16 and PG17, but the audit found a confirmed worker lifecycle fence gap, missing Tenant-level usage attribution for public widget AI calls, and a non-PostgreSQL storage isolation limitation. Public token routes, async delivery, AI/embedding behavior and CRM/STT concurrency remain NOT COVERED or NOT CONFIRMED. Customer-data admission must not be declared safe on the basis of these results.

## Audit files

- [Machine-readable 220-call classification overlay](./unresolved-classification.json)
- [Production 60-call table](./production-unresolved.md)
- [Original AST artifact](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530/artifacts/18218926717)
- [Real-HTTP PG16 evidence](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530/artifacts/18218516915)
- [Real-HTTP PG17 evidence](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52697274530/artifacts/18218062706)
