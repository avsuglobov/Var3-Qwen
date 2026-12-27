# CORE — P0-TI-00 AST-STORE-01: blocked completion handoff

**Report ID:** CORE-P0-TI-00-AST-COMPLETION-20261227-R4  
**Дата:** 2026-12-27  
**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Статус:** **BLOCKED / PARTIAL — AST execution NOT RUN**  
**Scope:** read-only revalidation of AST feasibility, prior partial inventory, current source boundaries, AUDIT-008/009, module identity, and written PostgreSQL acceptance plan.  
**Product baseline:** `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`  
**Coordination baseline at start:** `Coordination@1297ed44944ccbd666328e525126249201f8c6d3`

## 1. Executive result

The requested AST completion is **not complete**. The execution container has TypeScript installed globally, but does not contain a checkout of this repository, cannot resolve `github.com`, and has no project dependency tree. The global compiler is TypeScript 5.8.3, while the repository lockfile pins TypeScript 5.9.3. Therefore, a correct lockfile-matched TypeScript `Program` + `TypeChecker` run against the exact product source could not be created.

The prior partial register was parsed and its actual counts were revalidated. It contains:
- 2,096 Git tree entries; 1,004 entries under `web/`;
- 660 JS/TS source files;
- 127 API route files, of which 55 were search candidates and 72 were not proven Store consumers;
- 153 unique search-candidate files (8 marked as manually reviewed source; all remain non-AST);
- 6 manually reviewed source-level call-chain summaries;
- 10 high-priority worker/service candidates;
- 11 timer/worker candidates in the earlier tree/search count.

**AST-confirmed Store callsites: 0. AST-confirmed route/worker call paths: 0.** This does not mean there are no consumers. It means no TypeScript AST execution occurred. The number of unresolved AST edges is **not measurable** because no AST graph or edge set was generated; do not record it as zero.

No new manual sweep of all 153 candidates was performed. The work reused the existing partial inventory and R2/R3 analysis, then targeted current source revalidation and compiler/environment feasibility.

**Final status:** P0-TI-00 BLOCKED / PARTIAL; AST-STORE-01 NOT EXECUTED; RT-ALS-01 NOT RUN; AUDIT-008/009 OPEN; SaaS customer-data admission NO-GO.

## 2. Live refs, changed Coordination and mandatory gate

Live branch inventory checked immediately before writing this handoff:

| Ref | Live HEAD |
|---|---|
| `main` | `bf9391cc7f2c772fd0f2587098a0793fb3f18394` |
| `Coordination` (start) | `1297ed44944ccbd666328e525126249201f8c6d3` |
| `core/P0-tenant-isolation-preparation` | `57f53663d69c5731f4d10500c4a9b32c30b8cf99` |
| `design/UI-002-skip-link-focus` | `400b05fc196badbc473d77c95d5341b6069433db` |
| `audit/full-project-main-audit-2026-12-26` | `8127d799c07514acc0fac86b9ddf433fc116a1ef` |

No new CORE task branch was created or used. The CORE preparation branch remains a separate ref and is not an authorized checkout target.

Since the preceding R3 handoff commit `87b5912179381ac3052855c5c5890167fa4d34fc`, Coordination advanced by exactly one commit to `1297ed44944ccbd666328e525126249201f8c6d3`. Compare result: 1 commit ahead, 0 behind; the only changed file is the unrelated DESIGN handoff `DESIGN-UI-002-PR137-FAILURE-DIAG-20261227.md`. No CORE owner decision or P0-TI-00 scope change was found in that commit.

Mandatory Coordination gate and required docs were read from the live Coordination ref. Key blob SHAs:
- `AGENT_MANDATORY_GATE.md`: `b872bab3afa06cd98193555fa3cc21599ae778cf`
- `MASTER_DEVELOPMENT_ROADMAP.md`: `07490c7f373b12f9021ab99d5d389ea7eb81a845`
- `PROJECT_NEXT_STEPS.md`: `3661096a031ef309b88303cceba26a06a5e96f0d`
- `SAAS_LAUNCH_READINESS_REGISTER.md`: `63207bad91850a2c146df1416c81b878710e68d3`
- `HANDOFF_REGISTER.md`: `71e18c48172ed129f39ee1f0b9c055cd05f3d3d1`
- `OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md`: `262fd664edf0d0fc346ae27ee79ff131abf50932`
- `LIVE_BRANCH_REGISTRY.md`: `ccaa47bea74867ea12f7b82ed2153289efd19ba9`
- `BRANCH_SYNC_MATRIX.md`: `bb64a35041ebb278cea7a687556058e6c580c8ab`
- `README.md`: `efc7d6bdc4f572eede2808bb7cf7091e5fdfb46b`
- `WORKSTREAMS.md`: `294f17cb7b775e3d938d1079ecd2a42350ca9e98`
- `DECISIONS.md`: `0ec2344c34755d4c8fd7952c2bf99245de6f00d1`
- `BLOCKERS.md`: `a5912143ea934888ac9e4b86e909d4c7edf513e2`
- `INTEGRATION_STATUS.md`: `81e75496a808d006586e9d6875e143a868517157`
- `INTEGRATION_CONTRACTS.md`: `d18032a601bc5f2fd1def2a5584c1a6041c9842f`
- `BASELINE.md`: `d022e9409d62d259be23de9c45bb560fc536ad00`
- `MIGRATION_REGISTER.md`: `e7f91efe1697e9531f0a249035c8a7a0e671e007`

The active owner decision continues to permit CORE only read-only P0-TI-00 and a paper-only disposable PostgreSQL plan. It prohibits code/tests/CI/config/SQL/DDL/DB/infra changes, DB connections, runtime acceptance, migrations, branches and PRs. AUDIT-008/009 remain critical open blockers.

**Registry editing boundary:** AGENT_MANDATORY_GATE §4 and §8 explicitly prohibit agents from editing shared Coordination registers; agents publish a unique inbox handoff and the coordinator updates `HANDOFF_REGISTER.md`, `PROJECT_NEXT_STEPS.md`, `INTEGRATION_STATUS.md`, `BLOCKERS.md`, decisions and launch readiness as appropriate. Therefore this handoff does not directly edit `SAAS_LAUNCH_READINESS_REGISTER.md` or `HANDOFF_REGISTER.md`, despite the request to update them. A precise coordinator update proposal is in §11.

## 3. Compiler and source environment — concrete blocker

Container checks performed read-only:
- working directory: `/`;
- `git rev-parse --show-toplevel`: `fatal: not a git repository`;
- `node`: v22.16.0;
- `npm`: 10.9.2;
- global `tsc`: Version 5.8.3;
- `getent hosts github.com`: no DNS result;
- no repository `tsconfig.json` or project lockfile exists in the container.

Current-main files were retrieved read-only through GitHub:
- `web/tsconfig.json`, blob `b146f9d66207f03c0c7f4715ecd97fc28747456c`;
- `web/package.json`, blob `c8b4a167832eb2997523bd6a143d839339e34546`;
- `web/package-lock.json`, blob `201b2c324c2e2ae476bfd38f3905624b8c9c5303`.

The lockfile pins TypeScript **5.9.3**; the only available global compiler is **5.8.3**. The project tsconfig uses `moduleResolution: bundler`, `paths: { "@/*": ["./*"] }`, includes all `**/*.ts` and `**/*.tsx` plus generated Next types, and excludes `node_modules` and `e2e`. A global compiler without the exact source tree, project dependency/type environment and generated types cannot produce a trustworthy project Program/TypeChecker graph.

GitHub connector can fetch source files, tree and search excerpts but cannot execute a scanner. The container cannot clone or download the source because GitHub DNS is unavailable. No attempt was made to fabricate a partial local project from isolated snippets.

**What is needed to unblock AST-STORE-01:** a read-only detached checkout of exact `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`, with lockfile-matched TypeScript 5.9.3 and project dependencies available offline or in a provisioned controlled environment. Then run a scanner with no repository writes. This is an environment provision request; it does not require DB, tests or product changes.

## 4. Prior AST register — exact evidence and counts

Prior artifacts and SHAs:
- `CORE-P0-TI-00-AST-STORE-01-PARTIAL-REPORT-20261227.md`: `920785a351bc6b45337edf92dda0c9c41f0d5a3a`
- `CORE-P0-TI-00-AST-STORE-01-PARTIAL-REGISTER-20261227.json`: `23bc320ebe33d22e9b31d1b351522bf95813a2a0`
- `CORE-P0-TI-00-RESEARCH-20261227-R2.md`: `b542d66a124f69127ea655d8100cb2e75c277327`
- `CORE-P0-TI-00-REVALIDATION-20261227-R3.md`: `68d95fabf6390f2e52b49c608a5b68a5effbeb36`

The machine register declares `PARTIAL_BLOCKED_NOT_AST_EXECUTED`, `ast_execution=false`, and `exhaustive_ast_call_graph=false`. Its 127 route entries are all marked either `candidate-consumer-needs-AST-trace` (55 search hits) or `not-proven-to-consume-Store` (72; absence of search hit is not proof of no Store use).

Six source-level chain summaries already exist:
1. Cookie-session route: `guardApi → enterWorkspaceContext → awaited durable Tenant resolver → updateWorkspaceContext → route handler → nested service → Store`. Runtime propagation not proven in this task.
2. API v1: `withV1 → guardV1 → durable resolver → enterWorkspaceContext → awaited handler → Store`. Runtime propagation not proven.
3. Public booking: slug → approved Tenant mapping → `runWithWorkspace(mappedWorkspaceId)` → booking Store. Source-reviewed positive pattern; runtime confirmation absent.
4. Workflow scheduler: named Workspace ticks use `runWithWorkspace`; empty registry/default compatibility tick can execute without ALS.
5. Search sync timer: named Workspace restore uses `runWithWorkspace`; default compatibility restore is context-free.
6. Tenant resolver: pre-request PostgreSQL control-plane lookup uses `getServerStore().driver` before Tenant request scope exists; this is a legitimate privileged control-plane path, not an ordinary Tenant business Store access.

Ten high-priority candidates already listed in the partial register:
- `web/lib/server/events/due-checker.ts`
- `web/lib/server/notify/digest.ts`
- `web/lib/server/calendar/poller.ts`
- `web/lib/server/mail/poller.ts`
- `web/lib/server/telegram/poller.ts`
- `web/lib/server/outbound.ts`
- `web/lib/server/auto-sync.ts`
- `web/lib/server/backups.ts`
- `web/lib/server/billing.ts`
- `web/app/api/billing/claim/route.ts`

These six chains and ten candidates are source/manual inventory only. They are not AST-derived paths and must not be used as exhaustive call graph.

## 5. Current source revalidation — AUDIT-008

Current source blobs:
- `web/lib/server/auth.ts`: `d8a338365a9c86802b139f45c5f5344325196411`
- `web/lib/server/workspaces/context.ts`: `d856f8a371e9a6a015b1a79efc7bc3c4e2d34307`
- `web/lib/server/store.ts`: `5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c`

Source facts:
- `guardApi` rejects missing Workspace for authenticated Tenant paths; it calls `enterWorkspaceContext(ctx.workspaceId, ...)` before its first `await`.
- It then awaits a dynamic import of `tenant-context-store`, awaits the durable Tenant resolver, checks membership/mapping/role, and calls `updateWorkspaceContext` on the inherited ALS store.
- It returns `null`; the caller route handler typically awaits `guardTenantApi` and then continues its own handler.
- `runWithWorkspace` uses `als.run`; `enterWorkspaceContext` uses `als.enterWith`; `updateWorkspaceContext` mutates the current store.
- No complete handler-level `runWithWorkspace` wrapper is established by the source snippets reviewed for the cookie guard path.
- Store `api`, `driverSearch`, and `corrupt` select `DEFAULT_WORKSPACE_ID` when no ALS Workspace is present. The Store also exposes raw `driver`.

**Confirmed risk:** a Tenant business path reaching the Store without a validated Workspace context can silently fall back to the shared default compatibility namespace. This is not a recommendation to make every context-free operation fail globally.

**Unproven runtime question:** the precise ALS propagation semantics across the guard's awaited dynamic import/resolver and the caller's awaited guard → handler continuation in the actual production Next bundle. Source comments say enterWith occurs before the first await so the continuation inherits it; historical audit run-003 reported cross-tenant/default leakage. This cycle did not run RT-ALS-01, so it cannot independently confirm the current runtime behavior or isolate the exact failure point.

**Safe design constraint:** fail closed at Tenant business Store boundaries only after the caller is classified as Tenant-owned. Preserve explicit privileged control-plane and global registry access through narrow capabilities/repositories. Do not blanket-reject every raw driver or every context-free call.

## 6. Current source revalidation — AUDIT-009

Current source blob:
- `web/lib/server/api-keys.ts`: `28ad62d9e9205c4fa86416b50a6992d716bf0136`

Source facts:
- `guardV1` validates the presented key, enabled state, owner, explicit `entry.workspaceId`, rejects missing/default Workspace, and awaits the durable Tenant resolver.
- After the resolver succeeds, it calls `enterWorkspaceContext` for the key-bound Workspace and then returns a `V1Context`.
- `withV1` awaits `guardV1`, checks role, then awaits the supplied handler and records its final status.
- The reviewed wrapper does not explicitly execute the entire handler Promise inside `runWithWorkspace`.
- V1 routes include `/api/v1/leads`, `/api/v1/tasks`, and `/api/v1/notifications`; the partial register records these as the known V1 entrypoints, not necessarily every indirect consumer.

**Confirmed risk:** API v1 relies on ALS established inside an awaited guard before an awaited handler. The key is explicitly bound to a non-default Workspace in source, but that alone does not prove that all downstream Store calls execute in the intended context.

**Unproven runtime questions:** propagation through the `await guardV1` boundary; nested services/callbacks; key revoke/expiry and cross-Workspace negative matrix on the current runtime; actual physical row placement. Historical run-003 reported v1 data in the shared default pool, but this cycle did not repeat it.

AUDIT-009 remains OPEN / CONFIRMED — AUDIT, fresh runtime NOT RUN.

## 7. Module identity / duplicate ALS investigation

Current evidence:
- GitHub code search for `AsyncLocalStorage` returned 15 results; the one source-level instantiation found is `const als = new AsyncLocalStorage<WorkspaceRequestContext>()` in `web/lib/server/workspaces/context.ts`.
- `web/tsconfig.json` defines `@/*` as `./*` with bundler module resolution.
- The context module is imported using the alias path `@/lib/server/workspaces/context`; `web/lib/server/tx/context.ts` also imports it through the relative path `../workspaces/context`.
- Older audit/remediation material contains a CORE-001 assertion/hypothesis about production-bundle ALS module duplication. That is historical audit evidence, not proof of the current bundle's module identity.

**Conclusion:** no second source-level ALS constructor was identified in the limited search, but absence of a second constructor does not prove a single runtime module instance. Alias/relative path canonicalization, barrel/re-export resolution, Next server chunking and bundle module IDs were not inspected through TypeChecker or production bundle/runtime instrumentation. Duplicate module identity remains **UNKNOWN / NOT VERIFIED**; do not close the issue.

Required later evidence (not performed): TypeChecker-resolved canonical source file for every context import/re-export; inspect production server chunks/module IDs; log or instrument the ALS store identity in guard, handler, nested service and Store getter under synthetic concurrent A/B requests. Runtime instrumentation requires separate permission.

## 8. Trust-boundary rules retained

Do not collapse all context-free access into one category:

| Class | Examples | Required treatment |
|---|---|---|
| Tenant business data | CRUD, lists, search, exports, blobs, notifications, Workspace secrets, AI/CRM/calendar/workflow data | Validated Tenant + Workspace scope on every request/job; missing/stale/revoked scope denies before data access |
| Privileged control plane | `tenant-context-store.ts` durable Tenant/membership/mapping/operator lookup | Explicit narrow system capability/repository; usable before request Tenant scope exists; durable auth checks remain mandatory |
| Global registry | Workspace registry keys and approved route mappings | Explicit registry capability and constrained keyspace; do not expose generic Tenant Store |
| Provisioning/lifecycle | registration, first Workspace, activation, Tenant mapping/membership mutations | Verified actor/operator authority, transactional invariants, audit and generation/epoch fencing |
| Public mapped resources | booking/widget/payment/public token routes | Verify token/signature and approved active Tenant↔Workspace mapping before entering mapped Workspace scope |
| Background work | pollers, timers, event handlers, retries, queue callbacks | Resolve target Workspace per job; establish fresh scope for each job/retry; no ambient/default inference |
| Legacy default compatibility | single-tenant/demo compatibility data and empty-registry scheduler fallback | Explicitly segregate/quarantine; never silently treat default as a Tenant or route Tenant requests into it |

Known source-level special cases from the existing inventory:
- `tenant-context-store.ts` uses raw PG driver before request scope; preserve as narrow control-plane.
- `workspaces/index.ts` wraps global registry driver operations in `runWithoutWorkspace`; preserve only under constrained registry capability.
- named scheduler ticks use `runWithWorkspace`; empty registry can lead to default compatibility workflow tick and requires explicit policy/quarantine.
- search timer restores named Workspace context; default compatibility path is deliberately context-free.
- public booking establishes mapped Workspace with `runWithWorkspace` after mapping; this is a route-specific source pattern, not proof for all public endpoints.

## 9. P0-TI-01…07 — task package, dependencies and independent acceptance

| Package | Scope / components | Main change proposal | Key risks | Independent acceptance |
|---|---|---|---|---|
| **TI-01 Canonical awaited request boundary** | Cookie/session guard, route wrapper, auth/context | One canonical wrapper scopes the complete awaited handler Promise using server-validated immutable Tenant/Workspace identity; errors/throws close scope | Context leaks across sibling requests; principal inheritance; nested scope confusion | AST proves all protected routes use wrapper; trace after every await/nested service/Store getter; concurrent A/B; denial on missing/revoked identity |
| **TI-02 Fail-closed Tenant Store** | Store facade, search, blob, secrets, export and raw driver access | Separate Tenant business repository from privileged system repository; remove implicit default fallback for Tenant-owned paths | Breaking resolver/legacy/system operations if applied globally; direct driver bypass | Negative no-context/stale/revoked tests for every Tenant surface; positive control-plane tests; no Tenant markers in default |
| **TI-03 API v1 boundary** | `api-keys.ts`, `withV1`, all v1 routes and nested services | Key-bound Workspace and complete awaited handler scope under canonical wrapper | Guard/handler await boundary; key revocation/rotation; audit side effects | Key A only A, B only B; wrong/default/revoked/expired keys denied; nested async scope and physical namespace assertions |
| **TI-04 System/default separation** | `tenant-context-store.ts`, `workspaces/index.ts`, provisioning, operator routes, legacy default | Narrow capabilities for control plane/global registry/provisioning; isolate default compatibility from Tenant business data | Accidental privilege broadening; breaking Tenant resolver; orphaned legacy records | Inventory every privileged callsite; positive allowed system paths; Tenant actor denied; registry keyspace cannot read/write business snapshots |
| **TI-05 Public + async consumers** | Public token routes, workers, timers, pollers, callbacks, retries, event bus | Validate public mapping/token; establish fresh scope per job/retry; remove implicit default worker behavior | Unmapped public token, cross-job context bleed, retry replay | AST covers all route/worker registrations; A/B concurrent workers; invalid/revoked mapping deny; each callback/retry scope verified |
| **TI-06 Generation/epoch fencing** | Tenant resolver, membership/mapping, activation/lifecycle, request/public/worker resolvers | Enforce active Tenant + active membership + approved mapping + membership scope epoch equals Tenant generation epoch | Race/revocation ordering; stale session/key; inconsistent update transaction | Stale/future/revoked epoch denied on every entrypoint; race tests; transactional/audit evidence |
| **TI-07 Independent HTTP + PostgreSQL acceptance** | Production Next build, disposable PG, HTTP routes, CI required check, QA | No product behavior accepted until exact-SHA independent A/B matrix and physical storage proof pass | Test harness bypasses actual HTTP/runtime; fixture leaks into shared DB; CI check optional | Full matrix below, physical row/namespace assertions, exact SHA/runtime versions, required CI gate, independent QA and owner acceptance |

Dependencies: AST/source boundary evidence first; then TI-01 and TI-03; then TI-02 and TI-04; then TI-05 and TI-06; finally TI-07. This is a decomposition proposal, not implementation authorization.

## 10. Written PostgreSQL Tenant A/B acceptance plan — paper only

**No database was created or connected. No SQL/DDL, migration, fixture, test, runtime acceptance or cleanup was executed.**

### 10.1 Required synthetic fixture

- Tenant A and Tenant B with unique synthetic immutable IDs.
- Workspace A1 mapped only to Tenant A; Workspace B1 mapped only to Tenant B.
- Separate synthetic users A/B, sessions, key material, API keys bound explicitly to A1/B1, active memberships and matching current generation epochs.
- Unique marker records per tenant for each supported business surface: leads, tasks, conversations/messages, calendar/events, notifications, blobs/documents, secrets/config and workflow records where supported.
- One separate synthetic system/operator principal and a deliberately empty legacy default namespace baseline. No real customer identifiers or secrets.

### 10.2 HTTP matrix

For every relevant route/surface, execute both positive and negative cases only after explicit approval:
- **Read:** A reads A; B reads B; A cannot read B and vice versa.
- **Create:** A creates only under A1; B only under B1; body-supplied foreign Tenant/Workspace IDs are ignored or rejected.
- **Update:** own record succeeds; foreign record is denied/not found without mutation.
- **Delete:** own record succeeds; foreign record is denied/not found without mutation.
- **List/pagination:** each response contains only the caller's tenant/workspace markers; totals/cursors do not reveal foreign records.
- **Search:** full-text and filtered search return only current Workspace results; no shared/default index.
- **Notifications/events:** list, unread counts, delivery/digest and event subscriptions contain only current Workspace data.
- **API key:** key A can access A1 only; key B can access B1 only; default/missing/wrong Workspace, revoked, expired and disabled keys deny.
- **Public mapped resources:** valid token/signature + approved active mapping enters only mapped Workspace; forged, expired, revoked or ambiguous mappings deny before Store access.
- **Parallel requests:** simultaneous A/B CRUD/list/search and background jobs never cross markers, including interleaved awaits, retries and callbacks.
- **No context:** Tenant business endpoints and Store/search/blob entrypoints deny before data access; they must not silently access default.
- **Default bypass:** an A/B principal cannot read/write default compatibility records by omitting Workspace, spoofing IDs, invoking legacy routes or triggering empty-registry worker fallback.
- **Control plane:** explicitly privileged resolver/operator/registry operations still function through their narrow capabilities and do not expose Tenant business snapshots.

### 10.3 Physical PostgreSQL assertions (query intent only)

Exact executable SQL must be derived from the approved migration/schema set and reviewed before execution. Planned read-only assertions:
1. inspect database identity, server version, database name, role and schema before and after the test run;
2. inspect the Workspace/Tenant mapping and membership rows for A1/B1, active state and generation-epoch equality;
3. query the durable business tables / `workspace_kv` by Workspace/Tenant key and prove A markers exist only under A1 and B markers only under B1;
4. query blob metadata and search-index records to prove their Workspace ownership matches the source record;
5. query the default namespace and prove it contains no A/B marker records before or after tests;
6. compare row counts and marker hashes before/after forbidden cross-tenant update/delete attempts to prove no mutation occurred;
7. record the exact SQL text, parameters (synthetic only), row counts and redacted results in the evidence package.

No schema names/columns beyond those confirmed by the exact approved migrations should be guessed. No destructive SQL or broad cleanup.

### 10.4 Runtime trace and environment

Capture a correlation ID and trace:
- HTTP route entry;
- guard start/end and principal source;
- Tenant resolver result and mapping/epoch decision;
- Workspace ALS context identity at guard, after awaited guard, route handler, after each nested await, service, callback/retry and Store getter;
- Store namespace/Workspace ID selected;
- SQL statement class and physical Workspace placement (redact values/secrets).

Use production-built Next server and pinned Node/Next/PG versions, exact candidate SHA, isolated network/VM/container, unique disposable volume/DB, fixture-only non-superuser role and synthetic identities. Confirm DB identity twice before the app starts. Fixture gates `AIWS_TEST_FIXTURE_OWNER_APPROVED=1` and `AIWS_TEST_FIXTURE_ENABLED=1` are necessary but do not replace explicit owner approval.

STOP if DSN/host/database identity is ambiguous, shared mounts/sockets/secrets are reachable, any non-synthetic data appears, or teardown target is uncertain. Teardown only the named ephemeral resource after separate explicit approval and a second identity check.

## 11. Additional approvals and coordinator actions

### Environment needed for the already-authorized static AST task

Provide a read-only detached checkout at exact `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`, lockfile-matched TypeScript 5.9.3 and project dependencies, with the compiler and filesystem available. Permit a local scanner that writes only report artifacts outside the checkout. No DB, test, Next runtime, product changes or branch/PR are needed for AST-STORE-01.

Scanner outputs required:
- `store-call-sites.csv`
- `route-entrypoints.csv`
- `worker-entrypoints.csv`
- `call-graph.json`
- `context-boundaries.csv`
- `unresolved-edges.csv`

Minimum scanner behavior: TypeScript Program + TypeChecker; tsconfig paths and canonical file resolution; import aliases and re-exports; dynamic imports/require; direct and transitive calls; callback arguments/registrations; timers, event listeners, worker/bootstrap registrations; all API route entrypoints; Store API, driver, search, blob and secrets sinks; classify unresolved dynamic/reflection edges rather than dropping them.

### Separate owner permission requests (not granted by this handoff)

| Request | Exact actions | Risk |
|---|---|---|
| RT-ALS-01 isolated runtime diagnostic | Build/start exact candidate SHA in isolated local environment; trace production Next guard → await → handler → nested service → Store; inspect server bundle/chunk module identity; synthetic A/B only | Executes application code; no shared/staging/prod DB; runtime writes must be impossible or directed only to explicitly approved disposable resources |
| Runtime HTTP harness | Run only the owner-approved positive/negative route matrix and trace instrumentation | May write synthetic data; isolated environment required |
| Disposable PostgreSQL acceptance | Create/connect/query a named ephemeral PG instance, run only the approved migration set if separately listed, seed synthetic fixtures, perform SQL assertions | DB writes; no shared/staging/production target |
| Ephemeral instrumentation | If required, add temporary diagnostic instrumentation outside product branch or through an explicitly approved temporary patch, then remove and verify | Can alter build/runtime artifacts; requires bounded file/method and cleanup plan |
| Fixture teardown | Stop and destroy only the named ephemeral DB/container/volume after identity re-check | Irreversible; no wildcard cleanup |
| CI release gate | Add/require a Tenant A/B check and verify repository rules/required status | Changes CI/governance and is outside current read-only scope |

### Coordinator update proposal

Per mandatory gate, coordinator (not CORE agent) should:
1. add report ID `CORE-P0-TI-00-AST-COMPLETION-20261227-R4` and this handoff link to `HANDOFF_REGISTER.md`;
2. update LR-005 / P0-TI-00 to **BLOCKED / PARTIAL — AST not executed, RT-ALS-01 not run**;
3. keep LR-001/AUDIT-008 and LR-002/AUDIT-009 **CONFIRMED — AUDIT / OPEN**, with fresh runtime NOT RUN;
4. keep LR-004 default fallback as source-confirmed design risk and AST/runtime coverage PARTIAL/BLOCKED;
5. keep LR-007 public/worker/epoch scope PARTIAL / NOT VERIFIED and LR-008 acceptance BLOCKED / NOT RUN;
6. retain **SaaS customer-data admission = NO-GO**;
7. request the controlled read-only checkout/compiler environment for AST; request separate owner approvals for runtime/DB actions.

## 12. Execution and safety log

- Read current live refs and required Coordination documents.
- Read R3, previous AST partial report and parsed the full partial JSON register.
- Revalidated current source blobs for `store.ts`, `workspaces/context.ts`, `auth.ts`, `api-keys.ts`, plus tsconfig/package/lockfile.
- Ran read-only container checks for cwd, git root, Node/npm/tsc, DNS and local project files.
- Performed targeted GitHub source search for ALS instantiation and context import paths; this is source discovery, not AST.
- No TypeScript Program or TypeChecker was created or run.
- No build, test, CI, Next runtime, SQL/DDL, database create/connect/query, migration, fixture or cleanup was run.
- No product code, tests, CI, config, SQL, database or infrastructure changed.
- No task branch or PR created.
- Only this documentation handoff is being added to `Coordination`.
- Shared Coordination registers were not edited, as required by the mandatory gate.

**Stop condition:** after publication and link verification, CORE stops and waits for coordinator/owner direction. No implementation is authorized. AUDIT-008/009 remain OPEN; SaaS customer-data admission remains NO-GO.
