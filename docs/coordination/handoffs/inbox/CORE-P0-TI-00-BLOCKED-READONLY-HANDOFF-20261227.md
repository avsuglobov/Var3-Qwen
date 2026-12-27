# CORE P0-TI-00 — Read-only research continuation / BLOCKED handoff

**Date:** 2026-12-27  
**Role:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Status:** **BLOCKED / PARTIAL — AST-STORE-01 and RT-ALS-01 not executed**  
**Repository:** `avsuglobov/Var3-Qwen`

## 1. Executive result

The requested P0-TI-00 research cannot be closed in this execution environment. The exact product baseline was confirmed, mandatory Coordination documents and the four task sources were reread, and prior source/audit evidence was reviewed. However, this environment has no repository checkout, no project dependencies, no production Next.js build/runtime, and no working DNS resolution for GitHub from the shell. The connected GitHub integration provides read-only file/ref/Git-object retrieval, not a local worktree or a TypeScript compiler execution service.

Therefore:

- **AST-STORE-01:** BLOCKED. No TypeScript `Program` or `TypeChecker` was created or run. No symbol-resolved complete graph can be claimed.
- **RT-ALS-01:** BLOCKED / NOT RUN. No production Next.js server was started and no fresh context-identity observations were collected.
- **P0-TI-01..07:** technical decomposition and acceptance gates are documented below; no implementation is authorized or performed.
- **Disposable PostgreSQL A/B fixture:** paper plan only. No DB was created or contacted; no SQL, migrations, fixtures or tests were run.

This is not a PASS and does not replace the earlier PARTIAL AST register. The existing JSON register remains a tree/search candidate inventory, not an AST-derived full call graph.

## 2. Live baseline and mandatory gate

Live GitHub Branch API checked immediately before this handoff:

| Ref | Exact HEAD | Meaning |
|---|---|---|
| `main` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Requested product source baseline; exact match |
| `Coordination` | `cdc493cbd74f67789930063a9013d76e57a39e62` | Current coordination destination before this handoff |

The main commit's tree is `632a26857d5581d72180a658a7f7500b5b53f6ed`. The Coordination HEAD was checked again immediately before writing; it matched the value above.

### Mandatory documents read at Coordination@cdc493cbd74f67789930063a9013d76e57a39e62

| Document | Blob SHA |
|---|---|
| `AGENT_MANDATORY_GATE.md` | `b872bab3afa06cd98193555fa3cc21599ae778cf` |
| `LIVE_BRANCH_REGISTRY.md` | `ccaa47bea74867ea12f7b82ed2153289efd19ba9` |
| `MASTER_DEVELOPMENT_ROADMAP.md` | `07490c7f373b12f9021ab99d5d389ea7eb81a845` |
| `PROJECT_NEXT_STEPS.md` | `6b1fe365028cc6a7bde970f097674dab5529f068` |
| `BRANCH_SYNC_MATRIX.md` | `bb64a35041ebb278cea7a687556058e6c580c8ab` |
| `README.md` | `03c586356eb49e936d200404958ab37e653da13d` |
| `WORKSTREAMS.md` | `294f17cb7b775e3d938d1079ecd2a42350ca9e98` |
| `HANDOFF_REGISTER.md` | `f676203957ebd13b2218c54ab9f231892f64787a` |
| `DECISIONS.md` | `0ec2344c34755d4c8fd7952c2bf99245de6f00d1` |
| `BLOCKERS.md` | `a5912143ea934888ac9e4b86e909d4c7edf513e2` |
| `INTEGRATION_STATUS.md` | `81e75496a808d006586e9d6875e143a868517157` |
| `INTEGRATION_CONTRACTS.md` | `d18032a601bc5f2fd1def2a5584c1a6041c9842f` |
| `BASELINE.md` | `d022e9409d62d259be23de9c45bb560fc536ad00` |
| `MIGRATION_REGISTER.md` | `e7f91efe1697e9531f0a249035c8a7a0e671e007` |

### Assigned sources read

| Source | Blob SHA |
|---|---|
| `OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md` | `262fd664edf0d0fc346ae27ee79ff131abf50932` |
| `CORE-P0-TI-00-READONLY-ANALYSIS-20261227.md` | `21465fd4b9d95042fc97b72672002234f216985a` |
| `CORE-P0-TI-00-AST-STORE-01-PARTIAL-REPORT-20261227.md` | `920785a351bc6b45337edf92dda0c9c41f0d5a3a` |
| `CORE-P0-TI-00-AST-STORE-01-PARTIAL-REGISTER-20261227.json` | `23bc320ebe33d22e9b31d1b351522bf95813a2a0` |
| `CORE-P0-TENANT-ISOLATION-DETAILED-DECOMPOSITION-002.md` | `aa1b5f019b9bcc2d45bf18c45eb8d0fb1cc55d49` |

Owner decision explicitly authorizes read-only P0-TI-00 and a written disposable fixture plan only. It prohibits code/tests/CI/config/SQL/DB/infra changes, DB connection, fixtures/tests, branch creation and PR. AUDIT-008/009 remain blockers; real customer data admission remains NO-GO. Scope was not expanded to billing, TM/TAC or legacy data migration.

## 3. Environment capability check and concrete blockers

Observed in the available shell:

| Check | Observation | Consequence |
|---|---|---|
| Working directory | `/`; `git rev-parse --show-toplevel` → fatal: not a git repository | No exact detached checkout exists |
| Node | `v22.16.0` | Not the previously reported run-003 Node `v24.23.0`; cannot claim runtime parity |
| npm | `10.9.3` | Project lockfile/dependencies are not present in a checkout |
| DNS | `getent hosts github.com` returned no address | Shell cannot clone/fetch source |
| GitHub connector | Can read branches, trees, blobs and files | Does not provide a writable worktree, node_modules, Next production server, or compiler execution |

The prior attempt to clone from GitHub failed with DNS resolution. The current environment check independently confirms the missing worktree and unresolved shell DNS. No attempt was made to substitute repeated text search for AST execution.

### What would unblock the work

A controlled execution environment must provide:
1. A verified detached worktree at exactly `a31262264c97db5b0fa04ea3b80563a5a239b660`, with recorded `git rev-parse HEAD` and clean status.
2. Lockfile-matched dependencies and TypeScript compiler package; record Node/npm/TypeScript/Next versions. No package or lockfile changes.
3. Permission to execute a read-only AST scanner (no source writes), generating symbol-resolved import/call edges and a reproducible manifest.
4. For RT-ALS-01, a permitted isolated production build/server environment and synthetic identity/tenant fixtures. This current owner decision prohibits DB connection and test execution; therefore runtime reproduction requires a separate explicit authorization that changes those specific prohibitions before it can be run. Do not silently interpret the paper-fixture permission as runtime-test permission.

## 4. Evidence reviewed versus fresh evidence

### Previously recorded independent evidence — reviewed, not rerun

The existing run-003 report records production Next.js 15.5.29, Node 24.23.0, PostgreSQL 16.4, production build and `next start`, and a 12-scenario Tenant A/B matrix on the exact main SHA. The report records cross-tenant read/update/delete and shared-list/notification leakage, with Tenant A/B/v1 data stored under `workspace_kv(default, aiws-db-v2)`. This is prior audit evidence, not a new observation from this execution.

The detailed decomposition handoff records the working diagnosis: authenticated guards call `enterWorkspaceContext`, then the awaited route handler continues outside a canonical `runWithWorkspace(..., async () => await handler())` boundary; `store.ts` falls back to `DEFAULT_WORKSPACE_ID` when `currentWorkspaceId()` is absent. It also explicitly treats duplicate ALS module identity and Node compatibility as hypotheses requiring production-bundle verification.

### Source-level facts retained from prior read-only review

- `web/lib/server/workspaces/context.ts` defines the source-level AsyncLocalStorage and context helpers.
- `web/lib/server/store.ts` selects `currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID` for Store API and search access.
- Cookie-session guard and API-key v1 guard install context with `enterWorkspaceContext`; prior source review did not prove the full awaited handler is inside the ALS `run` scope.
- Public booking route was previously observed to call `runWithWorkspace(mappedWorkspaceId, ...)` after resolving an approved active mapping.
- Workflow scheduler was previously observed to run named Workspace ticks inside `runWithWorkspace`, while retaining a default compatibility tick path.
- Tenant control-plane lookup uses privileged default/system Store access before request context; this is a legitimate system path that must not be broken by a blanket “no ALS means no Store of any kind” rule.

These are source observations from the earlier partial work. They do not prove all transitive consumers, actual production module identity, or runtime propagation.

## 5. AST-STORE-01 — inventory status and required deliverable

The earlier partial register recorded tree counts (2,096 entries; 1,004 under `web/`; 660 JS/TS source files; 127 API route files; 113 `web/lib/server/` source files) and search candidate sets. Those counts are tree/search-derived, not TypeChecker-derived. Search misses cannot prove absence of Store use.

**No full AST register can be supplied from this environment.** The existing file `CORE-P0-TI-00-AST-STORE-01-PARTIAL-REGISTER-20261227.json` must retain its PARTIAL designation. The next valid scanner output must contain, at minimum:

- `store-call-sites.csv`: exact source file, line/column, resolved symbol, call kind (Store API/driver/search/blob), containing function, import origin, aliases/re-exports and dynamic resolution status.
- `route-entrypoints.csv`: every route file/export/method, auth/guard family, route → service edges, context-establishment boundary, trust class and fail-closed result.
- `worker-entrypoints.csv`: instrumentation/bootstrap registration, timer/interval/timeout, queue/event callbacks, pollers, scheduled jobs and callback-to-Store paths.
- `call-graph.json`: resolved symbols and directed call edges, including callback registration and dynamic edges.
- `context-boundaries.csv`: source-derived Tenant/Workspace identity origin, durable membership/mapping validation, context enter/run/exit, awaited scope and Store access.
- `unresolved-edges.csv`: every unresolved dynamic import, computed dispatch, reflection, plugin hook, callback registry or external runtime edge, with reason and owner.

Required resolver coverage: TypeScript `Program` + `TypeChecker`; all project tsconfigs and path aliases; relative/bare imports; import aliases; named/default/namespace imports; re-exports and barrel files; `require`; dynamic `import()`; function values passed as callbacks; timers and event emitters; Next route exports; instrumentation and worker registration. The scanner must not infer that a route is safe from a guard name alone.

For each path classify: `tenant-authenticated`, `tenant-api-key`, `public-mapped-resource`, `platform-system`, `background-work`, `legacy/default-compatibility`, `test-only`, or `unresolved`. Record whether authorization is server-derived, mapping/membership is durable and active, context covers the complete awaited call graph, absent/stale context denies, and whether a default/system escape is explicitly privileged.

## 6. RT-ALS-01 — runtime experiment design (NOT RUN)

A valid run must use the exact source SHA and a production Next build/start, not `next dev`. Record Node version, Next version, build ID, process ID, module/chunk identifiers and a unique synthetic request correlation ID.

At each point record only non-secret identifiers and context state:
1. guard entry, before durable Tenant lookup;
2. immediately after awaited Tenant/membership resolver;
3. caller continuation after guard returns;
4. first statement in the awaited route handler;
5. after the handler's first await;
6. nested service entry and after its await;
7. Store accessor and selected Workspace namespace;
8. timer/callback/worker entry, before and inside any explicit context wrapper.

For ALS module identity, instrument an ephemeral diagnostic harness (not committed) to compare a stable module-instance token and the actual `AsyncLocalStorage` object identity across every import path/chunk that resolves `workspaces/context.ts`. Inspect production server chunks and Next bundler output for duplicated module copies; compare identity from guard, handler, nested service and Store accessor. A single source declaration is not proof of a single runtime instance.

Required scenarios: cookie-session route, API-key v1 route, mapped public resource, named-Workspace worker, default/system control-plane operation, concurrent Tenant A/B requests with interleaved awaits, rejected/expired membership, and missing context. Do not log cookies, API keys, tokens, session secrets or customer data.

Evidence classification:
- **Confirmed historical finding:** run-003 records cross-tenant leakage and default namespace placement.
- **Source-confirmed design risk:** Store's implicit default fallback and guard use of `enterWorkspaceContext` are present in reviewed source.
- **Not freshly confirmed:** exact point of ALS context loss in the currently running production bundle.
- **Unverified hypothesis:** duplicated ALS module instance/chunk.
- **Not assessed in this task:** Node 24 compatibility root cause beyond the historical version note.

## 7. P0-TI-01..07 — bounded technical packages and acceptance

No implementation package is authorized by this handoff. Each package below requires a separate owner-approved implementation task, exact main base SHA, designated owner and test/fixture permission.

| Package | Technical scope | Minimum acceptance / evidence |
|---|---|---|
| **P0-TI-01 — canonical awaited request boundary** | One canonical server wrapper after credential validation and durable Tenant/Workspace authorization; wrapper awaits and returns the complete route handler Promise; cookie-session and API-key routes converge on the same validated context contract without conflating credential verifiers. | AST route coverage manifest; every protected handler enters the wrapper exactly once; context visible before/after nested awaits; no caller continuation outside scope; concurrent A/B request test; unauthenticated and resolver-failure negative tests. |
| **P0-TI-02 — fail-closed Store contract** | Remove implicit tenant-data fallback to default. Introduce validated tenant Store access requiring server-derived context; missing/invalid/stale context denies; resolver/control-plane outage returns service failure; search follows same rule. | Unit/contract checks for absent, malformed, revoked, inactive and unavailable context; no customer Store/search access to default; no request-supplied Workspace ID treated as authority; physical namespace assertions. |
| **P0-TI-03 — API v1 boundary** | Apply canonical awaited boundary to all v1 handlers using key-bound Workspace after key validation and durable owner/membership checks. | Complete v1 route inventory; keys scoped to their bound Workspace; A key cannot read/write B; revoked/expired key denied; async nested service remains in scope; no default fallback. |
| **P0-TI-04 — system/default separation** | Separate privileged control-plane/registry metadata from legacy customer business snapshot. Make system access explicit and capability-limited; do not blanket-disable legitimate control-plane reads. | Enumerated system-only call sites; explicit system repository/API; tests show registry/public-route metadata works while tenant business Store cannot access default; no implicit privilege escalation from missing ALS. |
| **P0-TI-05 — public and asynchronous consumers** | Establish verified scope per mapped public token/resource and per worker operation; propagate only server-derived immutable Tenant/Workspace context; handle retries, timers, event listeners, pollers and callbacks safely. | AST worker/callback inventory; valid active mapping succeeds only for its owner; invalid/stale/revoked mapping denies; each async job binds one Workspace; concurrent jobs do not cross; retry/replay idempotency; no context assumed to survive an unwrapped timer. |
| **P0-TI-06 — generation/epoch fencing** | One authoritative Tenant + membership + mapping + Workspace + generation_epoch predicate across request, switch, provisioning and async boundaries. This package is limited to isolation fencing; no TM/TAC work. | Positive current epoch; stale/future epoch, revoked membership, disabled Tenant/Workspace, remapping race and replay all deny; atomic revalidation at defined trust boundary; race tests prove stale worker/request cannot commit after epoch change. |
| **P0-TI-07 — independent HTTP + PostgreSQL acceptance** | Execute complete synthetic Tenant A/B matrix against production Next runtime and isolated disposable PostgreSQL after explicit approval; verify logical and physical data placement. | Exact SHA and environment manifest; own/foreign CRUD, list/export, search/blob/knowledge, notifications/events/reports, v1, public mapping, spoof/switch, missing context, DB outage, revocation/epoch, concurrency, system control-plane; SQL assertions prove A/B rows never share default/customer namespace; independent reviewer signs evidence. |

### Global release gate

P0-TI-01..07 are not considered complete from unit tests alone. Required: full route/worker inventory, production runtime proof, independent HTTP + PostgreSQL acceptance on exact SHA, all negative tests passing, no unexplained default namespace customer access, and independent review. Until then AUDIT-008/009 remain open and SaaS customer data admission remains **NO-GO**.

## 8. Safe disposable PostgreSQL Tenant A/B fixture plan — paper only

**No database, connection, SQL or fixture was created/run.** The following is a safety plan for a future separately approved execution.

### 8.1 Preconditions and isolation proof

Before creating anything, obtain explicit owner approval for the exact execution window and environment. Use a disposable isolated container/VM/network namespace with no route or credentials to shared, staging or production databases. Provision a dedicated ephemeral PostgreSQL instance from an approved pinned image/version. Do not reuse any developer, CI, staging or production DSN.

Before any schema/fixture operation, independently prove:
- instance/container ID is the newly created disposable instance;
- server address is loopback/private isolated network only;
- database name is a unique synthetic name, e.g. `aiws_ti00_fixture_<random>`;
- database owner and runtime role are newly created fixture-only roles;
- no shared secrets, mounts, volumes or host sockets are present;
- no production/staging hostnames or credentials exist in environment;
- connection target identity matches the disposable instance from two independent observations;
- automatic expiry/teardown is configured and cannot target any shared resource.

If any check is missing or ambiguous: STOP; do not connect or execute SQL.

### 8.2 Synthetic fixture model

Use only fabricated values:
- Tenant A / Tenant B with random UUIDs;
- Workspace A1 / Workspace B1 with independent random UUIDs;
- synthetic users A and B, distinct sessions and API keys;
- explicitly approved Tenant↔Workspace mappings and memberships;
- unique marker records with unmistakable strings such as `SYNTHETIC_TENANT_A_<nonce>` and `SYNTHETIC_TENANT_B_<nonce>`;
- synthetic blob/search/notification/event references only if the corresponding subsystem is in scope and independently isolated.

Never copy production rows, identifiers, secrets, customer files or real tokens. No mapping to legacy default data.

### 8.3 Execution sequence after separate authorization

1. Capture environment manifest, source SHA, image digest, server version, DB identity and isolation checks.
2. Create the disposable DB and fixture-only roles only after the gate is approved.
3. Apply only the repository schema/migrations approved for the exact test run; record migration IDs/checksums. This is not authorized now.
4. Seed only Tenant A/B synthetic users, memberships, mappings, workspaces and marker records.
5. Start the production Next build/server against this isolated DSN with synthetic credentials only.
6. Run the approved HTTP matrix: own reads/writes; foreign reads/update/delete; list/export; search/blob/knowledge; notifications/events; API v1; mapped public token; missing context; resolver outage; revoked/stale epoch; parallel A/B; system/control-plane operations.
7. Assert both HTTP result and physical PostgreSQL placement. Foreign operations must deny without returning foreign payloads or mutating foreign rows. A/B records must not land in a shared default customer namespace.
8. Preserve redacted logs, request correlation IDs, query/row-placement evidence, checksums and test report; no secrets or real data.
9. Stop the application, revoke fixture credentials, destroy the disposable DB/container/volumes, then independently verify the instance and volumes are gone.

### 8.4 Cleanup and stop conditions

Immediate stop on any indication that the DSN resolves outside the disposable network, an unexpected database/schema/role is present, any non-synthetic record appears, the app attempts an unapproved external integration, or cleanup target identity is ambiguous. Never use `TRUNCATE ... CASCADE` against an uncertain target. Prefer destroying the verified ephemeral instance/volume rather than broad SQL cleanup. Preserve only redacted evidence.

## 9. Explicit unknowns and non-claims

- Complete symbol-resolved Store consumer graph: **UNKNOWN / NOT RUN**.
- All route/service/callback/worker paths and trust boundaries: **INCOMPLETE** until AST scanner output is produced.
- Exact production ALS propagation failure point on current build: **NOT FRESHLY OBSERVED**.
- Runtime identity/deduplication of `AsyncLocalStorage` module across chunks: **UNKNOWN**.
- Current production Node/Next versions: **UNKNOWN**; historical run-003 versions are not a live deployment assertion.
- Actual PostgreSQL schema/data placement today: **NOT INSPECTED IN THIS EXECUTION**.
- Whether every Store consumer has a fail-closed boundary: **UNKNOWN**.
- No new claim of remediation, safety, SaaS readiness or acceptance is made.

## 10. Actions and changes

- Product code/tests/CI/config/SQL/DB/infra: **NOT CHANGED**.
- Database connection/creation, fixtures, migrations, tests, build, Next runtime: **NOT RUN**.
- Branches and PRs: **NOT CREATED**.
- `main`: unchanged at `a31262264c97db5b0fa04ea3b80563a5a239b660`.
- Only this handoff and its companion blocked-status JSON are added to `Coordination`.

## 11. Next step

Provide a controlled detached checkout + TypeScript compiler execution environment for AST-STORE-01. Separately, if RT-ALS-01 must be freshly proven, obtain explicit owner authorization for the isolated production Next runtime diagnostic and any required synthetic DB access; current no-DB/no-test prohibition remains in force. Until those gates are met, P0-TI-00 stays **BLOCKED**, and SaaS customer data admission remains **NO-GO**.
