# SECURITY — OX-0004 audited dead-letter replay implementation — 2027-01-02

## Status

**IMPLEMENTATION ACCEPTED / EXACT-HEAD ACCEPTANCE PASS; PRODUCTION BLOCKED BY INFRASTRUCTURE.**

- Work branch: `security/ASYNC-TENANT-ISOLATION-20270101`
- Latest checked work HEAD: `9433c518eabaa02320040d1e871da036d360e9a7`
- PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180), open and unmerged.
- No production/staging DDL, admin principal provisioning, event replay, or worker activation.

## Implemented

- Added `OX-0004-audited-dead-letter-replay.sql`: bounded replay counter (maximum three generations), append-only forced-RLS audit table, dedicated NOLOGIN/NOBYPASSRLS replay-admin role, narrow SECURITY DEFINER replay API, and a trigger exception that permits only a matching audited `dead -> pending` transition.
- Replay preserves the original event UUID, Tenant, Workspace, event type, payload and producer metadata. It resets delivery attempts only after recording prior attempts/generation in the same transaction.
- Replay uses a caller-stable replay UUID. An advisory transaction lock serializes duplicate request IDs; exact duplicates return the prior generation and altered arguments are rejected. Event-row locking serializes competing replay requests.
- Added `outbox_replay_admin.py`; the authenticated database `session_user` is the operator identity. CLI metadata is not treated as authentication.
- Updated the exact OX-0004 SHA-256 manifest in both `outbox-worker.ts` and `outbox-worker-disposable.mjs`, and replaced OX-0003's three-entry readiness checks with the exact four-entry OX-0004 checks.
- Updated extension migration registry tests and README.
- Added live PostgreSQL test cases for successful replay, audit contents, exact duplicate idempotency, altered-argument rejection, non-dead/cross-Tenant denial, concurrent competing replay, replay ceiling and direct-DML denial.

## Relevant commits

- `9f694b35315d08f518140f98ca3e9c7e80fcbc5d` — initial OX-0004 migration.
- `a779ab584b11ef92ec05060b83a987c2f7896bae` — migration correction.
- `e9a4121edbd5a5a4614bf45508979c1d83e14b72` — advisory serialization and narrow column reads.
- `d5c2e6c546ae4bb93546e2cb30e2545bcfcf8771`, `f921e6b4ea5700855e4ce63b0dfc2929f3157883` — worker manifest updates.
- `1b73012419645e18254aaa0d71b922239eb927ad` — replay CLI.
- `9ed11e59bd5b93309686b078ab6908482ffa4776` — migration registry tests.
- `61ac845b18ab7e42ce098debc5d9993ddea9160e` — replay operations documentation.
- `e14e5858b8dc9a06defcf300f310f2e919a5a195` — initial PG replay acceptance tests.
- `1645308da48d16acea7989ef4a6788ef1fe7fc70` — concurrency and three-generation ceiling tests.
- `6a29e4027b37214b789fc4f6384588670124935a` — replay-admin direct-DML denial assertions.
- `54119c980b3650beaaa861fba2c21a490c6c9edf` — add replay CLI to required CI Python syntax validation.

## Validation

- The migration file's SHA-256 was recalculated and the same exact value,
  `13b6e0db4f7915526b6c420933684b6e5d3ead4a97bf454ed8de3d5a13d1efd1`,
  was checked in both worker manifests.
- GitHub Actions on intermediate heads were cancelled by subsequent pushes.
  A CI run was queued on `1645308da48d16acea7989ef4a6788ef1fe7fc70`; the latest
  source head advanced to `6a29e4027b37214b789fc4f6384588670124935a`.
- **No OX-0004 PG16/PG17 or full-CI PASS is claimed.** Acceptance must complete
  on the exact latest branch/PR head. SQL execution, migration re-run/checksum
  validation, runtime readiness and live replay tests remain gates.

## Safety and next block

- PR #180 stays open and unmerged.
- Production worker remains disabled; no production adapter was added.
- Dead-letter replay is implemented but not operationally provisioned or used.
- Next: obtain exact-HEAD CI and PG16/PG17 results, fix any SQL/privilege/test
  findings, rerun against the resulting exact SHA, then publish final evidence.


## 11. First live acceptance findings and remediation — 2027-01-02

The first full CI run on `54119c980b3650beaaa861fba2c21a490c6c9edf`
failed identically on PG16 and PG17 in the F-001 TXCORE outbox integration
suite. The suite reported three failing cases (the same three on both engine
versions), not two distinct platform-specific defects:

1. The readiness test still supplied the OX-0001..OX-0003 manifest. Updated it
   to the exact four-entry OX-0004 manifest and renamed the test accordingly.
2. Deleting a test outbox row caused PostgreSQL's FK check to access the private
   `outbox_replay_audit` table as the deleting role. Removed the event FK:
   the audit intentionally retains the immutable event UUID and must remain
   inaccessible to application roles; the FK is not needed for audit integrity.
3. The user-disable path did not fence the in-flight claim in that run. Added
   explicit, idempotent claim invalidation in the user-disable trigger path and
   strengthened the integration test to assert the row is `delivering` before
   disable and the registry is revoked before checking the fenced row.

The OX-0004 migration checksum was recalculated from the corrected SQL and
updated consistently in both worker entrypoints and the integration manifest:
`a73547188472c36459dc52abe2064dbb81a0aa033733353b8a08f441e417dcfc`.

Current exact-HEAD validation on `f3aa43e5da98a8c93bfd470f01c54d943a8d00e7`:
- CI [#53239301453] — queued.
- W-4 TC/TX PostgreSQL acceptance [#53239301481] — in progress.
- W-3.1 [#53239301360] — in progress.
- Drift-check [#53239301482] — queued.
- UI audit [#53239301581] — queued.
- UI W-4 [#53239301411] — queued.

**No PASS is claimed for the corrected head.** The third finding remains
unverified until the strengthened PG16/PG17 tests complete. The initial failed
run is retained as evidence; no tests were weakened and the audit table remains
private. PR #180 remains open/unmerged and production worker remains disabled.


## 12. Exact-head OX-0004 acceptance and next worker-lifecycle test — 2027-01-02

OX-0004 acceptance is now **PASS** on exact work HEAD
`d4e6dd8e1180fe3405cbe97efbc843bde514a8eb`:

- CI [#53248406625](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248406625) — SUCCESS; all jobs succeeded, including quality/unit/eval/build, e2e security, F-001 TXCORE isolation on PG16 and PG17, and isolated PostgreSQL suites.
- W-4 TC/TX acceptance [#53248406571](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248406571) — SUCCESS.
- W-3.1 [#53248406621](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248406621) — SUCCESS.
- UI audit [#53248406581](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248406581) — SUCCESS.
- UI W-4 [#53248406578](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248406578) — SUCCESS.
- TXCORE drift-check [#53248406565](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53248406565) — SUCCESS.

The remaining SECURITY worker-lifecycle gap is now being covered without
enabling production dispatch. Commit `2579328f476c6d340eaa08707ebf95989e19ac47`
adds a live PostgreSQL integration test for the existing long-running loop:
abort during an active delivery, verify the active adapter receives shutdown,
and verify undispatched claims are released through the token-fenced failure
API. The branch was advanced to
`d222fb3f84a9dd3e07f0f5adb970632bc0f707de` to trigger a fresh exact-head
acceptance matrix. Runs currently queued/in progress at update time:

- CI [#53251861421](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53251861421)
- W-4 TC/TX [#53251861450](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53251861450)
- W-3.1 [#53251861416](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53251861416)
- UI audit [#53251861415](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53251861415)
- UI W-4 [#53251861417](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53251861417)
- Drift-check [#53251861424](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53251861424)

No PASS is claimed for `d222fb3` until these runs complete. PR #180 remains
open/unmerged; no production/staging DDL, service-principal provisioning,
external adapter activation, replay operation, or worker activation occurred.


## 13. TX-2 contact producer coverage — 2027-01-02

Added a PostgreSQL-backed integration case for the existing
`createContactWithOutbox` producer. The test exercises the real command helper
through the app login and verifies the atomic contact + audit + outbox + durable
receipt write, receipt replay without duplicate rows/events, immutable event
identity/scope, and idempotency-key conflict behavior.

The first run exposed a test-query type mismatch (`text = uuid`) in the
outbox evidence predicate, not a producer/runtime defect. The predicate now
casts the UUID parameter to text for the JSONB text extraction comparison.
The corrected test passed on PostgreSQL 17 in W-4 acceptance and on PostgreSQL
16 and 17 in the CI TXCORE isolation jobs.

Exact work HEAD: `81764b2181a38a5eccf2374477f65133c7338b90`.

- CI [#53254971180](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971180) — SUCCESS; quality/unit/eval/build and isolated PostgreSQL suites, including TXCORE isolation PG16 and PG17.
- W-4 TC/TX acceptance [#53254971181](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971181) — SUCCESS; PostgreSQL 17 PR acceptance.
- W-3.1 [#53254971271](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971271) — SUCCESS.
- TXCORE drift-check [#53254971379](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971379) — SUCCESS.
- UI W-4 [#53254971205](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971205) — SUCCESS.
- Full UI audit [#53254971182](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971182) — IN PROGRESS at report update time.

**Scope boundary:** `createContactWithOutbox` remains a TX-2 command helper;
it is not wired to an HTTP route. The existing public `/api/v1/leads` route
still writes through the legacy store and intentionally does not trigger the
event bus. Do not treat this helper test as producer-route migration or a
production cutover. Wiring requires the approved runtime TX pool, W-3 identity
mapping, TAC key provisioning and a separately reviewed route contract.

PR #180 remains open/unmerged. Production worker remains disabled; no
production/staging DDL, service-principal provisioning, external adapter
activation, dead-letter replay or customer-data cutover occurred.


## 14. W-3 → TC identity bridge dependency audit — 2027-01-02

The complete UI audit for SECURITY work HEAD
`81764b2181a38a5eccf2374477f65133c7338b90` subsequently completed **SUCCESS**
([#53254971182](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53254971182)).
This closes the exact-HEAD UI acceptance matrix for the TX-2 producer coverage
recorded above.

A cross-branch dependency audit was then performed before attempting to wire a
real API route:

- SECURITY branch currently contains only `TC-W4-001` and `TC-W4-002` under
  `infra/txcore/w4/`. Its request context still rejects any W-3 Workspace ID
  that is not already a canonical UUID.
- CORE branch
  `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`, current HEAD
  `5290b3d30cfbedc9557825d8519432089fb6447b`, contains
  `TC-W4-003-worker-principals.sql` and
  `TC-W4-004-w3-tc-workspace-identity-bridge.sql`, plus the DB-backed
  `fn_w3_tc_identity_resolve` request resolver and provisioning utilities.
- CORE exact-HEAD W-4 run
  [#53255887510](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53255887510)
  completed **SUCCESS** on both PG17
  [job 164923559976](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53255887510/job/164923559976)
  and PG16
  [job 164923560267](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53255887510/job/164923560267).

The CORE bridge is additive and explicitly evidence-backed: W-3 source Tenant,
Workspace and generation are mapped to TC Tenant/Workspace UUIDs; W-3 source
users map to active TC users; resolution requires approved mappings, active
memberships and active Tenant/Workspace controls. It does not infer mappings
from UUID shape, names, slugs or positional coincidence. The migration is
bundled with the worker-principal contract in TC-W4-003/004 and is not yet
present on the SECURITY branch. No actual source/target crosswalk rows,
worker principal, TAC key, or deployment grant were provisioned.

**Decision:** do not wire `/api/v1/leads` to `createContactWithOutbox`.
That route creates a Lead through the legacy Store, while the tested TX-2
producer creates a TC Contact; these are not interchangeable domain contracts.
Do not cast legacy Workspace TEXT IDs to UUID or invent a contact/lead mapping.
The SECURITY branch needs the approved CORE identity-bridge foundation and a
route-specific domain contract before a safe API cutover.

**Next source-only implementation block:** reconcile TC-W4-003/004 and their
resolver/provisioning dependencies into the SECURITY acceptance line (without
changing TC-0101..0108 or the OX migration ledger), then add a real route-specific
TX-2 integration slice only where the domain model and API semantics match.
Re-run exact-HEAD PG16/PG17 W-4, CI, W-3.1, drift and UI acceptance. Production
runtime, real mapping rows, secrets, worker and external adapters remain off.


## 15. TC-W4-003/004 identity bridge integrated with OX/TX-2 — 2027-01-02

Implemented on SECURITY branch `security/ASYNC-TENANT-ISOLATION-20270101`,
exact HEAD `ce2dfa09255bfacd5ccb02d4149429366724567a`.

### Reconciliation and runtime path

- Transferred CORE's additive `TC-W4-003-worker-principals.sql` and
  `TC-W4-004-w3-tc-workspace-identity-bridge.sql` into SECURITY. Canonical
  TC-0101..TC-0108 and the OX-0001..OX-0004 journal/checksums were not changed.
- Added the server-side W-3 → TC identity resolution path. W-3 authorization
  supplies its current `saas_tenants.generation_epoch` and membership epoch;
  TC returns target UUID identities only through approved Workspace and user
  crosswalks, active users, memberships and active Tenant/Workspace controls.
  No UUID coercion, slug/name matching or inferred mapping is permitted.
- Important schema correction from live PG: `saas_tenant_workspaces` has no
  `scope_generation_epoch`; the current source epoch is `saas_tenants.generation_epoch`,
  checked against `saas_tenant_memberships.scope_generation_epoch`.
- Workspace worker/webhook principals are separate from OX Tenant-scoped
  Outbox service actors. Dedicated W4 TAC namespaces (worker 2xxx, webhook
  3xxx) are not used by OX actors. The OX integration test verifies a Tenant
  Outbox actor remains an OX user principal, can pass OX readiness, and is
  rejected by the Workspace-worker authorization API.
- TX-2 contact producer is exercised using the resolved crosswalk context:
  atomic Contact/Audit/Outbox/receipt, replay without duplicate events,
  wrong-generation/unmapped identity denial, worker scope fencing and
  crosswalk-revocation denial.

### Exact-HEAD acceptance

- W-4 TC/TX PostgreSQL acceptance [#53260322413](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53260322413) — **SUCCESS** (PG17 PR acceptance).
- W-3.1 live PostgreSQL [#53260322382](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53260322382) — **SUCCESS**.
- CI [#53260322420](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53260322420) — **SUCCESS**, including TXCORE + OX integration on PG16
  [job 164937649385](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53260322420/job/164937649385)
  and PG17
  [job 164937649386](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53260322420/job/164937649386).
  Both jobs applied OX-0001..0004 first, then TC-W4-003/004, then ran the
  TXCORE PostgreSQL integration suites successfully.
- Transactional Core security drift-check [#53260322416](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53260322416) — **SUCCESS**.
- UI W-4 static acceptance [#53260322371](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53260322371) — **SUCCESS**.
- Full UI audit [#53260322410](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53260322410) — **IN PROGRESS** at this report update.
- Quality job on CI: typecheck, lint, full Vitest, color checks, eval dry-run and production build — **SUCCESS**.

No production/staging DDL, real crosswalk rows, TAC secrets, service-principal
provisioning, external adapter activation, production worker enablement or
replay operation occurred. Transaction Core runtime remains fail-closed.
PR #180 remains open/unmerged.


## 16. Exact-HEAD acceptance and staging bundle verification — 2027-01-02

**Status: EXACT-HEAD ACCEPTANCE PASS.** SECURITY branch and PR #180 head were re-read from GitHub; both point to `d00b6f8b290ef5f79444260fc71179f85fdcd81c`. PR #180 remains open and unmerged.

The following workflow runs are associated with that exact commit SHA, completed successfully, and their job logs contain the checked-out SHA:

- CI [#53264523886](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523886) — SUCCESS. Includes quality/typecheck/lint/full Vitest/eval dry-run/production build, security E2E, isolated PostgreSQL suites, and F-001 TXCORE cluster isolation jobs on PG16 and PG17. Both PG jobs applied TC-W4-003/004 after OX extension and ran TXCORE integration.
- W-4 TC/TX PostgreSQL acceptance [#53264523852](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523852) — SUCCESS (PG17 job); includes tenant lifecycle, W-4.11..W-4.17 schema, AI credit, commercial runtime, TXCORE migrations, TC-W4-003/004, TAC, TX-1/TX-2, RLS and W-3 bridge acceptance.
- W-3.1 live PostgreSQL integration [#53264523909](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523909) — SUCCESS.
- TXCORE security drift-check [#53264523864](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523864) — SUCCESS.
- UI W-4 static acceptance [#53264523890](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523890) — SUCCESS.
- Full UI audit [#53264523931](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523931) — SUCCESS; full phases P1a/P1b/P2/P3/P4/P5 and keyboard/accessibility regressions completed. Optional quick-mode steps were skipped by workflow design; full mode succeeded.
- Staging bundle [#53264523914](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523914) — SUCCESS.
- Deployment preflight [#53264523963](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53264523963) — SUCCESS.

The CI PG16 and PG17 job logs, W-4 job log, quality job log and UI audit job log were independently inspected; each contains the exact SECURITY checkout SHA above. No stale ancestor result is used for this acceptance claim.

### Staging readiness boundary

The deployment bundle and static/preflight validation are ready. The disposable staging databases have **not** been started on a VPS; no VPS exists yet. No production/staging database DDL, real W-3/TC crosswalk rows, TAC secrets, worker/webhook principals, deployment grants, external adapters, production worker activation or dead-letter replay have been provisioned or executed. This report does not authorize or claim operational deployment.

### Next step

Proceed with a controlled staging-host bring-up only after the owner supplies/provisions the VPS and a secret-manager destination, then run the documented PG16/PG17 staging bundle using newly generated environment secrets. Keep PR #180 open/unmerged and all production activation gates disabled.


## 17. Final five-point SECURITY audit and merge readiness — 2027-01-02

**Final branch HEAD: `9433c518eabaa02320040d1e871da036d360e9a7`.** PR #180 remains open and unmerged. All required source/CI acceptance gates on this exact HEAD completed successfully.

### P1 — migration, RLS and privileged SQL audit
Reviewed OX-0001..OX-0004 and TC-W4-003/004, including forced RLS, direct-DML denial, narrow grants, SECURITY DEFINER ownership/search paths, actor/session fencing, immutable replay audit and checksum-pinned migration readiness. Exact-head disposable PostgreSQL 16/17 TXCORE cluster integration passed. No confirmed cross-Tenant policy bypass was found in the reviewed paths.

### P2 — CORE / SECURITY / OX / TX-2 consistency
The W-3→TC bridge requires explicit approved crosswalks and current source generation epoch; TEXT identifiers are not coerced to UUID and mappings are never inferred from names/slugs. Workspace worker/webhook principals remain separate from Tenant-scoped OX actors. TX-2 Contact + audit + outbox + receipt remains an atomic command helper, not a silently substituted HTTP route.

### P3 — fail-closed and tenant-isolation regression
TAC, active membership, Tenant/Workspace controls and generation checks fail closed. Cross-Tenant access, revoked crosswalks, invalid/stale worker authority and missing membership DB fail closed in the exact-head test matrix. Real-HTTP two-Tenant acceptance passed **72/72, 0 failures on PG16** and **72/72, 0 failures on PG17**.

### P4 — secret and exposure review
PR patch scan found no committed private key, GitHub token, AWS access key or production credential. Pattern matches were limited to generated CI-only PostgreSQL connection strings and a synthetic test-only login password. No production secret was written to source, runbook or logs. Staging database ports remain loopback-only.

### P5 — blockers and merge readiness
- PR #180 is **OPEN / UNMERGED**; GitHub reports `mergeable=true`.
- Branch comparison: 257 commits ahead / 51 behind current `main`; the 51 main-side commits since the common ancestor modify 26 paths, with **zero overlapping paths** against the PR's 53 changed files.
- No VPS exists. Staging databases have not been started.
- No real crosswalk rows, TAC secrets, worker/webhook principals, deployment grants, external adapters, production worker or replay operation were provisioned.
- Production deployment and customer-data admission remain **NO-GO** until the owner-controlled infrastructure and provisioning gates exist.

### Exact-head GitHub Actions evidence

- CORE hosted end-to-end [#53270017213](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017213) — **SUCCESS**, including real-HTTP PG16/PG17, TXCORE PG16/PG17, AST audit, tenant integration and the required gate (no mandatory job skipped).
- CI [#53270017194](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017194) — **SUCCESS**, including F-001 TXCORE isolation PG16/PG17, W-4 entitlement/outbox and security E2E.
- W-4 TC/TX [#53270017249](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017249) — **SUCCESS**.
- W-3.1 live Tenant integration [#53270017223](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017223) — **SUCCESS**.
- Drift-check [#53270017143](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017143) — **SUCCESS**.
- UI W-4 static acceptance [#53270017247](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017247) — **SUCCESS**.
- Staging bundle [#53270017328](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017328) and deployment preflight [#53270017163](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017163) — **SUCCESS**.

The full screenshot-based UI audit [#53270017178](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53270017178) was still running at this report update. It is not part of the SECURITY required gate and is not claimed as passed.

### CI defects found and corrected in this block
1. `.github/workflows/core-hosted-e2e.yml` had only `workflow_dispatch`; it now runs on SECURITY branch pushes and same-repository SECURITY PRs to `main`/CORE base branches.
2. Real-HTTP Tenant acceptance now runs on both PG16 and PG17 for PRs; the required gate rejects skipped, cancelled or failed mandatory HTTP jobs.
3. TXCORE cluster integration now applies TC-W4-001..004 before running bridge-dependent tests. The earlier exact-head run exposed the missing TC-W4-003/004 harness migrations; the corrected PG16/PG17 jobs pass.

**Disposition:** SECURITY implementation and required acceptance are complete; safe to merge PR #180 into `main`. Do not interpret this as production readiness. Keep all production worker, external adapters, real secrets/principals and data cutover disabled until VPS/secret-manager provisioning and separate staging acceptance.
