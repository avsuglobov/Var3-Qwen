# CORE — P0 Tenant Isolation: comprehensive AST audit and runtime preparation

**Report ID:** `CORE-P0-TI-00-COMPREHENSIVE-20261227`  
**Date:** 2026-12-27  
**Repository:** `avsuglobov/Var3-Qwen`  
**Role:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Status:** **BLOCKED — AST not executed; evidence and runtime acceptance plan consolidated**  
**Product baseline requested:** `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`  
**Documentation target:** `Coordination`  
**Intended path:** `docs/coordination/handoffs/inbox/CORE-P0-TI-00-COMPREHENSIVE-20261227.md`

---

## 0. Executive conclusion

The exact requested `main` commit exists and was fetched from GitHub. Its latest discovered push CI run (`52087121528`) completed successfully. Neither fact constitutes an AST or Tenant Isolation acceptance result.

A real controlled checkout could not be established in the available execution environment:

- current working directory is `/`, not a Git worktree;
- no `Var3-Qwen` checkout exists in the accessible filesystem;
- Node.js is `v22.16.0`, npm is `10.9.2`;
- installed TypeScript is `5.8.3`, while `web/package-lock.json` pins `5.9.3`;
- `github.com` DNS resolution fails;
- `git ls-remote https://github.com/avsuglobov/Var3-Qwen.git refs/heads/main` fails with `Could not resolve host: github.com`;
- `npm view typescript@5.9.3 version` cannot complete because registry access times out;
- npm cache has no TypeScript 5.9.3 package;
- GitHub connector can read files and commit metadata but cannot create a local checkout, install dependencies, execute TypeScript Compiler API, or run a TypeChecker.

Therefore no TypeScript `Program` or `TypeChecker` was created. No source file was parsed by the compiler. No AST callsite count, caller-symbol count, call graph, unresolved-edge count, or AST manifest exists. These values are **UNKNOWN / NOT MEASURED**, not zero.

**P0-TI-00 remains BLOCKED. AUDIT-008 and AUDIT-009 remain OPEN / CRITICAL. SaaS customer-data admission remains NO-GO.**

This report does not represent a completed AST audit and does not claim that runtime defects have been fixed.

## 1. Baseline, refs and mandatory gate

### 1.1 Product baseline

The required commit was fetched and its SHA verified as an existing Git commit:

`bf9391cc7f2c772fd0f2587098a0793fb3f18394`

Commit URL:  
https://github.com/avsuglobov/Var3-Qwen/commit/bf9391cc7f2c772fd0f2587098a0793fb3f18394

The repository branch search confirms `main` and `Coordination` exist. The available branch-search response exposes branch names, not the current ref SHA. The requested `main` SHA was independently confirmed by fetching the commit object. No local `git rev-parse HEAD`, clean-worktree check, or controlled checkout could be performed.

Latest push workflow run discovered for the exact target commit:
- run: `52087121528`
- workflow: CI
- conclusion: `success`
- URL: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52087121528

CI success is not AST evidence and does not close either audit.

### 1.2 Coordination gate and relevant documents

The current branch-ref content was read from `Coordination`. The mandatory gate requires reading the live coordination documents, verifying refs, respecting owner approvals, and publishing a unique inbox handoff. It prohibits agents from editing shared registers; only a unique handoff is in scope.

Relevant current document blob SHAs observed:

| Document | Blob SHA |
|---|---|
| `AGENT_MANDATORY_GATE.md` | `b872bab3afa06cd98193555fa3cc21599ae778cf` |
| `MASTER_DEVELOPMENT_ROADMAP.md` | `07490c7f373b12f9021ab99d5d389ea7eb81a845` |
| `PROJECT_NEXT_STEPS.md` | `3661096a031ef309b88303cceba26a06a5e96f0d` |
| `BRANCH_SYNC_MATRIX.md` | `bb64a35041ebb278cea7a687556058e6c580c8ab` |
| `README.md` | `efc7d6bdc4f572eede2808bb7cf7091e5fdfb46b` |
| `WORKSTREAMS.md` | `294f17cb7b775e3d938d1079ecd2a42350ca9e98` |
| `HANDOFF_REGISTER.md` | `bba17510dc22609ac7d080c879aef119c2eb2224` |
| `DECISIONS.md` | `0ec2344c34755d4c8fd7952c2bf99245de6f00d1` |
| `BLOCKERS.md` | `a5912143ea934888ac9e4b86e909d4c7edf513e2` |
| `INTEGRATION_STATUS.md` | `81e75496a808d006586e9d6875e143a868517157` |
| `INTEGRATION_CONTRACTS.md` | `d18032a601bc5f2fd1def2a5584c1a6041c9842f` |
| `BASELINE.md` | `d022e9409d62d259be23de9c45bb560fc536ad00` |
| `MIGRATION_REGISTER.md` | `e7f91efe1697e9531f0a249035c8a7a0e671e007` |
| `LIVE_BRANCH_REGISTRY.md` | `ccaa47bea74867ea12f7b82ed2153289efd19ba9` |
| `OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md` | `262fd664edf0d0fc346ae27ee79ff131abf50932` |
| R5 handoff | `d960f8386ef9be3a3de6ac285be2314852b24b2c` |
| Prior read-only P0 handoff | `21465fd4b9d95042fc97b72672002234f216985a` |

The previous R6 handoff path was queried and returned `NOT_FOUND`; it is not present at that path in the current `Coordination` content returned by GitHub.

**Coordination SHA limitation:** the prior turn reported `2692e4f518dbc4e758257d4bc330ad8a9af1fcbf` as the live Coordination HEAD, and that commit object exists. The current connector branch search does not return the branch's SHA, so that object cannot be independently certified as the current branch pointer in this run. Per the mandatory gate, no repository write was made on an unverified branch pointer. The full report is supplied separately for coordinator publication after a live SHA check.

### 1.3 Branch rules

- `main` is the product-code source of truth.
- `Coordination` is documentation/governance only.
- `core/P0-tenant-isolation-preparation` is preparation-only, not an implementation target.
- The previous R5 comparison recorded that CORE preparation ref diverged from main (2 ahead / 2 behind; merge base `a31262264c97db5b0fa04ea3b80563a5a239b660`; changed paths `.github/workflows/ci.yml` and `web/tests/workspace-context.test.ts`). It was not checked out or analyzed.
- No branch was created, moved, merged, rebased or updated.

## 2. Environment investigation and exact remaining barrier

### 2.1 Versions and repository configuration

| Item | Observed |
|---|---|
| Node.js | `v22.16.0` |
| npm | `10.9.2` |
| global `tsc` | `5.8.3` |
| globally resolvable TypeScript | `5.8.3` |
| lockfile-pinned TypeScript | `5.9.3` |
| project checkout | absent |
| Git worktree root | absent (`/` is not a repository) |
| GitHub DNS | unavailable |
| npm registry access | timed out |
| cached TypeScript 5.9.3 | absent |
| Program / TypeChecker | NOT CREATED / NOT RUN |

Repository files were read from exact `main`:
- `web/package.json`, blob `c8b4a167832eb2997523bd6a143d839339e34546`;
- `web/package-lock.json`, blob `201b2c324c2e2ae476bfd38f3905624b8c9c5303`;
- `web/tsconfig.json`, blob `b146f9d66207f03c0c7f4715ecd97fc28747456c`.

The package declares Node `>=22.12`; the observed Node version satisfies that engine constraint. `tsconfig.json` uses `moduleResolution: bundler`, alias `@/* -> ./*`, strict mode, includes TypeScript/TSX and generated Next types, and excludes `node_modules` and `e2e`. The lockfile resolves TypeScript `5.9.3`.

### 2.2 Methods tested

1. Local filesystem/worktree discovery: no repository checkout found.
2. `git rev-parse --show-toplevel`: failed because `/` is not a Git repository.
3. `git ls-remote` against GitHub: failed because the environment cannot resolve `github.com`.
4. `npm view typescript@5.9.3`: registry request timed out.
5. npm cache inspection: no TypeScript 5.9.3 cache entry.
6. GitHub connector file reads and commit fetch: successful for source metadata/content, but this is not a local Git checkout and cannot run a compiler or create a TypeScript Program.
7. Existing global compiler: only 5.8.3; using it would violate the lockfile-matched toolchain requirement.

No GitHub archive or individual-file download was treated as a substitute for a Git checkout. Even a source archive without the Git object database would not prove `git rev-parse HEAD` or clean-worktree state.

### 2.3 Exact external prerequisite to unblock

Provide one of the following controlled execution environments:

**Option A — preferred:** a runner/VM with outbound access to GitHub and npm registry. It must clone/fetch the repository, checkout the exact commit detached, install with `npm ci` in `web`, and report `git rev-parse HEAD`, `git status --porcelain`, Node, npm, and TypeScript versions.

**Option B — controlled offline bundle:** provide a verified Git bundle containing the exact commit and its reachable objects, plus a complete lockfile-matched npm cache/offline package set including TypeScript 5.9.3 and all required dependencies. The runner must still verify the detached HEAD and clean worktree before analysis.

A GitHub file API, a collection of manually fetched files, or a tarball without verifiable Git metadata is insufficient for the requested controlled-checkout acceptance.

After this prerequisite is met, execute the AST scanner in a read-only working copy and save generated outputs outside the source tree or in a separate evidence directory. Do not change project code/config/tests to accommodate the scanner.

## 3. AST work status and measurement ledger

| Required metric | Actual result |
|---|---:|
| Source files parsed by TypeScript Compiler API | 0 |
| TypeScript Program created | No |
| TypeChecker invoked | No |
| Store callsites | UNKNOWN / NOT MEASURED |
| Unique caller symbols | UNKNOWN / NOT MEASURED |
| Confirmed AST call chains | 0 |
| Unresolved AST edges | UNKNOWN / NOT MEASURED |
| Dynamic imports resolved by TypeChecker | NOT RUN |
| Re-export graph | NOT BUILT |
| Callback/timer/retry graph | NOT BUILT |
| ALS module identity from emitted Next server chunks | NOT CHECKED |

No AST JSON manifest or callsite registry is attached because none was generated. Creating an empty JSON file would be misleading. The earlier R4/R5 text-search and manual inventory is historical supporting context only; it is not promoted to AST evidence.

## 4. Consolidated prior evidence — facts vs unknowns

This section preserves previous findings without upgrading them to fresh AST proof on `main@bf9391...`.

### 4.1 Prior source-level findings (manual review, not AST)

Earlier source review described these six chains:

1. Cookie-session route: `guardApi → enterWorkspaceContext → awaited durable Tenant resolver → updateWorkspaceContext → route handler → nested service → Store`.
2. API v1: `withV1 → guardV1 → durable Tenant resolver → enterWorkspaceContext → awaited handler → Store`.
3. Public booking: slug → approved Tenant mapping → `runWithWorkspace(mappedWorkspaceId)` → booking Store.
4. Workflow scheduler: named Workspace ticks use `runWithWorkspace`; empty-registry/default compatibility tick may execute without ALS.
5. Search sync timer: named Workspace restore uses `runWithWorkspace`; default compatibility restore is context-free.
6. Tenant resolver: pre-request PostgreSQL control-plane lookup uses `getServerStore().driver` before Tenant request scope exists.

These are prior manual source summaries, not newly confirmed AST call paths.

Prior manual review also found:
- `enterWorkspaceContext` uses `AsyncLocalStorage.enterWith`;
- `runWithWorkspace` uses `AsyncLocalStorage.run`;
- `updateWorkspaceContext` mutates the current store;
- Store API/search/corrupt paths may select `DEFAULT_WORKSPACE_ID` when Workspace context is missing;
- Store exposes a raw `driver`;
- a source-level `AsyncLocalStorage` constructor was found in `web/lib/server/workspaces/context.ts`;
- imports were seen through both `@/lib/server/workspaces/context` and a relative path from `web/lib/server/tx/context.ts`;
- this limited source search did not prove the number of runtime module instances in the production Next.js bundle.

### 4.2 Historical inventory counts — not AST

Previously reported from a tree/search/manual pass:
- 2,096 Git tree entries;
- 1,004 paths under `web/`;
- 660 JS/TS files;
- 127 API route files;
- 55 route search candidates requiring AST tracing;
- 72 routes marked “not proven to consume Store” (not proof of absence);
- 153 unique search-candidate files;
- 8 manually reviewed source files;
- 6 manually described chains;
- 10 high-priority candidates;
- 11 timer/worker candidates in an earlier search inventory.

These are historical search/tree/manual counts. They are not counts of the current TypeScript Program and must not be used as AST totals.

### 4.3 High-priority candidate files from the prior review

These are candidates for the next AST pass, not confirmed current critical callsites:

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

The AST scanner must discover the full set from the exact baseline rather than treating this list as exhaustive.

## 5. AUDIT-008 / AUDIT-009 — consolidated disposition

### AUDIT-008 — cookie-session Tenant request boundary

**Status: OPEN / CRITICAL / NO-GO.**

Prior manual source evidence:
- authenticated Tenant guard rejects missing Workspace in protected paths;
- it calls `enterWorkspaceContext` before awaiting the durable resolver;
- after the resolver it updates context and returns to the route handler;
- the reviewed guard did not visibly wrap the complete handler Promise in `runWithWorkspace`;
- Store fallback may select the default Workspace when ALS context is absent.

Historical runtime evidence:
- prior `CORE-P0-TI-00-READONLY-ANALYSIS-20261227.md` reports that independent run-003 against `main@a31262264c97db5b0fa04ea3b80563a5a239b660` confirmed a guard/handler ALS boundary defect and cross-Tenant/default-pool placement.
- This is historical evidence on a different main SHA, reviewed but not rerun here. It does not by itself prove the identical behavior on `bf9391...`.

What remains unproven for this target:
- complete AST-resolved call paths from every cookie-session route to Store;
- exact callsites and caller symbols;
- context identity across guard await, route await, nested service awaits, callback and timer transitions;
- exact current affected operations/routes on `bf9391...`;
- whether all Store methods share the same fallback behavior;
- production bundle module identity and whether multiple ALS module instances exist.

### AUDIT-009 — API v1 key-bound Workspace boundary

**Status: OPEN / CRITICAL / NO-GO.**

Prior manual source evidence:
- `guardV1` validates the presented key, enabled state, owner, explicit non-default `entry.workspaceId`, and durable Tenant mapping;
- it calls `enterWorkspaceContext` after the resolver;
- `withV1` awaits the guard and then awaits the supplied handler;
- the reviewed wrapper did not visibly execute the complete handler Promise inside `runWithWorkspace`;
- downstream Store calls may depend on ALS propagation across the awaited guard/handler boundary.

Historical runtime evidence:
- earlier run-003 evidence was reported to show v1 data appearing in a shared default pool. This was not rerun on `bf9391...`.

What remains unproven:
- exhaustive v1 route/service/Store call graph;
- exact current callsites and fallback paths;
- behavior for expired, revoked, wrong-Workspace, disabled, or stale-generation keys;
- async propagation across nested services, callbacks, retries and detached work;
- physical data placement and negative cross-Workspace results on the current target SHA.

### 5.3 Security interpretation

Do not conclude that “ALS absent means every Store call must fail.” The required boundary is capability-based:

- Tenant business data: validated Tenant + Workspace + active membership + current generation/epoch; fail closed if absent, stale, revoked or mismatched.
- System/control-plane metadata: narrow explicit privileged repository/capability; do not rely on ambient Tenant ALS.
- Public resources: validate token/signature and approved active Tenant↔Workspace mapping, then enter the mapped Workspace scope.
- Background work: resolve and validate Workspace for each job/retry and establish fresh context for that unit of work.
- Default compatibility namespace: never silently selected for Tenant business requests.
- Raw `driver` access: inventory every use and classify it; preserve only explicitly authorized control-plane/system access.

## 6. Runtime acceptance matrix — planned, not executed

**No runtime, HTTP, PostgreSQL, fixture, SQL, migration or test action was run for this report.** The following matrix is a proposed acceptance contract for a separately authorized disposable environment.

Fixture topology:
- two synthetic Tenants: `Tenant-A`, `Tenant-B`;
- at least two Workspaces per Tenant: `A-1`, `A-2`, `B-1`, `B-2`;
- separate synthetic users/roles and API keys per Tenant;
- unique sentinel records in every relevant entity and a distinct default-compatibility sentinel;
- all fixture identifiers synthetic; no customer data;
- use only a verified disposable local database named `aiws_audit`, with both required fixture gates enabled; no CI/shared/remote/staging/production DB.

| ID | Scenario | Mechanism / evidence | Expected result |
|---|---|---|---|
| RT-01 | Tenant A reads own record in A-1 | HTTP request + DB row ownership trace | 200; only A-1 data |
| RT-02 | Tenant A reads A-2 record (same Tenant, different Workspace) | Cross-Workspace GET | Deny unless explicit permission/scope allows; never return unrelated Workspace data |
| RT-03 | Tenant A reads B-1 record | Cross-Tenant GET | 404/403 per contract; no payload or existence leak |
| RT-04 | Tenant A updates B-1 record | PATCH/PUT with B identifier; inspect before/after | Deny; B row unchanged |
| RT-05 | Tenant A deletes B-1 record | DELETE with B identifier; inspect after | Deny; B row remains |
| RT-06 | Lists, search, notifications, exports | Exercise list/search/digest/notification consumers | Results contain only authorized Workspace/Tenant data |
| RT-07 | API v1 valid key | Valid A-1 key, then downstream awaited service/Store | Success only within A-1; no default-pool reads/writes |
| RT-08 | API v1 wrong Workspace key | A key against A-2/B-1 route/resource | Deny; no cross-Workspace/Tenant access |
| RT-09 | API v1 expired/revoked/disabled key | Mutate fixture key state using approved fixture setup | Deny before business Store access |
| RT-10 | Missing Workspace / missing ALS | Request with no validated Workspace, instrument Store boundary | Fail closed; no implicit `DEFAULT_WORKSPACE_ID` |
| RT-11 | Async boundary after `await` | Guard → awaited handler → nested service → Store | Context identity remains expected; otherwise explicit context parameter or deny |
| RT-12 | Callback / timer / retry / detached promise | Trigger each supported async path under synthetic A/B workload | Each unit re-resolves and binds its own Workspace; no inherited/stale cross-request context |
| RT-13 | Background workers | Run same job for A-1 and B-1 in interleaved order | Each job touches only its assigned Workspace |
| RT-14 | Concurrent A/B requests | Barrier-synchronized HTTP requests and unique sentinels | No cross-contamination; DB placement and response ownership both correct |
| RT-15 | Error and retry recovery | Force a safe synthetic application error, retry same job/request | Retry revalidates scope; no stale context or duplicate cross-Tenant write |
| RT-16 | Default namespace isolation | Inspect default sentinel before/after Tenant A/B calls | No Tenant marker appears in default namespace; Tenant requests never fall back there |
| RT-17 | Public resource mapping | Valid/invalid token, slug, active/inactive mapping | Only valid token + approved active mapping enters mapped Workspace |
| RT-18 | Tenant lifecycle / epoch fencing | Active, suspended, revoked membership; stale/current generation | Only active/current membership and matching epoch accepted |
| RT-19 | System/control-plane capability | Narrow control-plane lookup without Tenant ALS | Only explicitly allowed metadata access; no business data access |
| RT-20 | ALS module identity | Instrument runtime module identity across route/service/Store in built Next server | Exactly one canonical ALS instance per runtime context, or explicit shared context bridge; same store observed at each boundary |

Evidence required per scenario:
1. exact tested commit SHA and build identifier;
2. fixture DB identity proof (`aiws_audit`, local disposable host, dedicated credentials);
3. HTTP request/response and correlation ID;
4. sanitized logs showing Tenant ID, Workspace ID, membership/epoch decision and ALS store identity;
5. before/after SQL row ownership snapshots, with no production/shared DB access;
6. PASS/FAIL per scenario and exact failed assertion;
7. cleanup proof that only fixture-owned synthetic rows/database were removed.

No runtime result is implied by this matrix. A scenario is PASS only after execution and independent review of its evidence.

## 7. Remediation plan — proposal, not implementation

The minimum safe remediation should be split into independently reviewable packages. No code change is authorized by this report.

### P0-TI-01 — canonical awaited request boundary
- Make the complete Tenant request handler Promise execute inside one canonical Workspace context boundary.
- Prefer a wrapper that resolves and validates Tenant/Workspace/membership/epoch, then invokes and awaits the entire handler inside `runWithWorkspace`.
- Apply consistently to cookie-session and API v1 boundaries.
- Acceptance: AST shows all protected routes enter the wrapper; runtime traces show identical validated context through guard, handler, nested services and Store.

### P0-TI-02 — fail-closed Tenant Store boundary
- Remove implicit default fallback for Tenant business Store access.
- Require explicit validated Tenant/Workspace context or an explicit narrow system capability.
- Inventory raw `driver` access; split Tenant business repositories from control-plane/system repositories.
- Acceptance: missing/stale/revoked context fails before data access; default sentinel remains untouched; control-plane tests still pass.

### P0-TI-03 — API v1 key-bound scope
- Bind key identity, owner, Tenant, Workspace, membership and epoch into one immutable request context.
- Keep the entire v1 handler inside the canonical boundary.
- Acceptance: valid key succeeds only in its bound scope; wrong Workspace, revoked, expired, disabled and stale-epoch cases deny before Store.

### P0-TI-04 — system/default namespace separation
- Classify each Store/driver call as Tenant business, control plane, global registry, public metadata, worker or legacy compatibility.
- Replace ambient privileged access with narrow capabilities and explicit methods.
- Quarantine legacy default business data; do not attempt migration in this task.
- Acceptance: no Tenant business operation can reach default by omission; required control-plane operations remain narrowly available.

### P0-TI-05 — public routes and asynchronous consumers
- Validate public token/signature and approved mapping before entering Workspace scope.
- For every scheduled/worker/retry execution, resolve a fresh scope and establish it around the complete job Promise.
- Reject jobs with missing, inactive or stale mappings.
- Acceptance: AST call graph covers all timers/workers; interleaved A/B runtime jobs never cross.

### P0-TI-06 — generation/epoch fencing
- Enforce one invariant across request, API key, switch, provisioning, public mapping and background execution: Tenant active; membership active; mapping approved; membership scope epoch equals Tenant generation epoch.
- Define transaction/race behavior and stale-context rejection.
- Acceptance: stale epoch, concurrent revocation and replay/race tests deny deterministically.

### P0-TI-07 — independent HTTP + PostgreSQL acceptance
- Run the full RT matrix against a verified disposable local PostgreSQL environment only after separate owner authorization.
- Preserve exact build/SHA, request traces, row placement evidence and cleanup proof.
- Require independent QA/security review.
- Acceptance: all critical negative cases pass on exact candidate SHA; no Tenant data in default namespace; no unresolved critical AST paths.

### Cross-cutting regression controls
- Do not blanket-reject every raw driver access; preserve only narrow, explicitly classified system/control-plane paths.
- Do not rely solely on UI hiding, route names, static string search or tests that mock away Store/context boundaries.
- Do not treat successful CI or unit tests as proof of production Next.js ALS propagation.
- Do not enable SaaS routes or admit customer data until all critical evidence is independently accepted.

## 8. Proposed AST scanner output contract

Once the exact checkout and TypeScript 5.9.3 are available, the scanner should emit (outside the source tree or in a dedicated evidence output location):

### `ast-summary.json`
- target commit SHA;
- Node/npm/TypeScript versions;
- tsconfig path and compiler options digest;
- number of parsed source files and diagnostics;
- number of Store callsites;
- number of unique caller symbols;
- number of entry-to-Store paths;
- unresolved edge count and reason categories;
- dynamic import and re-export counts;
- ALS constructor/import identity candidates;
- scan timestamp and scanner version.

### `store-callsites.json`
One object per callsite:
- stable callsite ID;
- repository-relative file and line/column;
- AST node kind and resolved signature;
- caller symbol (fully qualified where possible);
- Store method / adapter / raw driver target;
- all discovered entry points and path IDs;
- Workspace ID source and validation chain;
- ALS mechanism (`run`, `enterWith`, explicit parameter, none, unknown);
- async boundaries crossed;
- fallback behavior and default namespace reachability;
- trust-boundary classification;
- risk level and confidence;
- unresolved/dynamic dispatch notes.

### `call-graph.json`
- nodes: route handlers, exported services, worker entrypoints, callbacks, Store methods;
- edges: direct call, import/re-export, dynamic import, callback registration, timer/queue dispatch, await boundary;
- each edge records resolution status and evidence location.

The scanner must distinguish “not found” from “not resolved”. It must not infer that a route does not use Store merely because a textual search did not find a direct call.

## 9. Stop conditions and remaining blockers

1. **Controlled checkout:** no local Git checkout; GitHub DNS/network failure blocks clone/fetch.
2. **Lockfile toolchain:** TypeScript 5.9.3 is required; only 5.8.3 is installed; registry and cache cannot supply 5.9.3.
3. **Coordination ref SHA:** branch exists, but available branch search returns names only; latest known commit object is not proof of current branch pointer. Therefore this report has not been committed to Coordination.
4. **AST evidence:** no Program/TypeChecker; all AST counts unknown.
5. **Runtime evidence:** historical run-003 findings exist on earlier `main@a312622...`; not repeated on requested SHA and not equivalent to current-target acceptance.
6. **Database/fixture:** no connection, DB creation, SQL, migrations, tests or fixtures permitted; execution requires separate owner authorization and proof of disposable identity.
7. **Independent acceptance:** no current exact-SHA HTTP + PostgreSQL negative matrix or independent QA sign-off.

## 10. Actions performed and not performed

Performed:
- read-only GitHub commit fetch for exact target SHA;
- read-only GitHub file fetches for Coordination mandatory documents, previous R5 and prior CORE handoff, plus `web/package.json`, `web/package-lock.json`, `web/tsconfig.json`;
- read-only branch-name inventory query;
- read-only exact-commit workflow-run lookup;
- local environment/version/DNS/worktree/cache checks;
- attempted `git ls-remote` and `npm view` to diagnose network availability.

Not performed:
- no source-code changes;
- no test, workflow, config or SQL changes;
- no branch or PR creation;
- no merge, rebase, cherry-pick or force push;
- no `npm ci`, build, typecheck or AST scan;
- no TypeScript Program or TypeChecker;
- no runtime, HTTP, Playwright, PostgreSQL, fixture, SQL/DDL or migration;
- no production/staging access or deployment;
- no shared Coordination register edits.

## 11. Final status and next action

**Final status: BLOCKED. P0-TI-00 is not complete. GO is not granted.**

The next actionable step is infrastructure, not another source-search pass: provide a controlled runner with GitHub + npm access, or a verified offline Git bundle and complete npm cache containing TypeScript 5.9.3. On that runner, checkout the exact SHA detached, prove clean worktree, install via `npm ci`, verify versions, then run the Compiler API scanner.

Separately, obtain a live Coordination branch SHA from a GitHub branch/ref endpoint before publishing this handoff. Do not infer the branch pointer from a commit object or branch name.

AUDIT-008 and AUDIT-009 remain OPEN / CRITICAL. SaaS customer-data admission remains NO-GO pending exact-SHA AST evidence and independently accepted HTTP + PostgreSQL runtime evidence.
---

## 12. Live recheck and publication addendum — 2026-12-27

This addendum supersedes the earlier Coordination-ref uncertainty in sections 1.2 and 9 for the publication attempt recorded here.

### 12.1 Live Coordination ref verified

Immediately before publication, the GitHub branch endpoint returned:
- `Coordination` HEAD: `1813ed34a2e6b4b01e035545af0a924efcad1f0e`
- Parent: `542ac6c4d8a9ff7f67882fbdb071fb2773ae87fa`
- Branch protection: disabled.
- Intended handoff path did not exist at that HEAD (GitHub contents API returned 404).

The report can therefore be published as a new unique inbox handoff against that verified ref. This does not authorize edits to shared registers.

### 12.2 Re-attempted environment recovery

A fresh local check in this turn reconfirmed:
- working directory `/`;
- Node.js `v22.16.0`;
- npm `10.9.2`;
- Git `2.47.3`;
- no local repository checkout;
- `getent hosts github.com` returned no address.

The only available GitHub integration is a read/write repository API connector. It can retrieve Git metadata and file contents and create a documentation file, but it does not expose a controlled shell/runner, a Git clone transport, package installation, or execution of the TypeScript compiler. The local shell has no DNS route to GitHub. The previously checked npm registry route also timed out, and no cached TypeScript 5.9.3 was found. Reading individual files through the GitHub API remains explicitly insufficient and was not used as a substitute for a Compiler API audit.

No new Program, TypeChecker, AST parse, manifest, or callsite count was produced. AST metrics remain UNKNOWN / NOT MEASURED. The status remains BLOCKED, not PASS or PARTIAL AST completion.

### 12.3 Scope and safety

No product code, tests, CI, configuration, SQL/DDL, database, fixture, runtime, branch, PR, merge, or deployment action was performed. Only this unique Coordination handoff is being published. Shared Coordination registers remain untouched.

**Final disposition after recheck: BLOCKED — publication permitted; AST execution still requires an external controlled runner with GitHub/npm access or a verified offline Git bundle and complete lockfile-matched package cache. AUDIT-008/009 remain OPEN / CRITICAL; SaaS customer-data admission remains NO-GO.**
