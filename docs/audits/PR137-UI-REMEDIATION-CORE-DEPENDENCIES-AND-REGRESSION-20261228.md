# PR #137 — UI remediation evidence and CORE dependencies

**Date:** 2026-12-28 (UTC+07)  
**Repository:** `avsuglobov/Var3-Qwen`  
**Scope:** DESIGN E2E/UI assertions and CI evidence only. No backend/API/DB contract changes.  
**Branch:** `design/UI-002-skip-link-focus`  
**PR:** #137, OPEN / NOT MERGED, base `main`.

## 1. Live state at publication

- PR head / branch HEAD: `6db82cdaa8b213aa292d05e6343dafad32b4cb1f`.
- PR base ref: `main`; base SHA: `a31262264c97db5b0fa04ea3b80563a5a239b660`.
- CI run on previous baseline `f42cb4a74c0bec51ebf1b8ade00b14d31e332dbf`: [52222622420](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52222622420), FAILURE.
- New full CI run for this correction series: [52225741274](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52225741274), in progress at last inspection. Its checkout head is `6db82cdaa8b213aa292d05e6343dafad32b4cb1f`.
- No other branch was created or modified. No merge, rebase, force-push, retarget, or main/Coordination write was performed.

## 2. Confirmed regression evidence on f42cb4a

Source: full UI regression job `161491919979` in run [52222622420](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52222622420). Artifact: [full-ui-e2e-52222622420-1](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52222622420/artifacts/18022075385), artifact ID `18022075385`, ZIP SHA-256 `16c36efd1ed53cb37bee3457852d7a60769944429b5cc4f68535b9ff770ed8e6`.

Confirmed failed assertions:
- Overview empty KPI expectation required em-dash, while `KpiCard` deliberately renders numeric zero as a valid result (`value === null` is the empty state). Corrupt-store scenario likewise starts from the empty seed, so KPI is zero; the XSS record must still be absent.
- Agents knowledge fixture assertion did not print its actual response/state. The committed diagnostic now records count text, source IDs/statuses, and selected scope on failure. The seed currently defines five knowledge sources, three with status `Индексировано`; this assertion remains strict.
- Agents test-chat assertion expected obsolete text `Нужен LLM-провайдер`; current component copy says `подключите LLM-провайдера` and points to `Настройки → API`. The updated assertion checks the actual current user-facing guidance and greeting.
- System support assertion expected a removed `Чат с поддержкой / В разработке` presentation. Current Help UI explicitly says support is handled through configured channels and that a separate support chat does not exist.
- System status test expected 11 registry items (7 WIP + 4 setup) and old items for support chat/profile/billing. Current `web/lib/wip.ts` defines an empty WIP group and four setup items: LLM provider, live amoCRM verification, some integration adapters, and support email. Updated test now asserts that live registry, and rejects the obsolete items.

## 3. Stage 18 — CORE authorization/context dependency (not changed in DESIGN)

The regression log shows the chain:
- PIN migration session: expected protected API access failed.
- First administrator bootstrap succeeded and the status response showed a users-mode admin session.
- After locking and logging in as admin, protected reset/debug operations failed; creation of `viewer1` failed; the subsequent viewer fixture could not be seeded.

Source-level evidence on the same product tree:
1. `web/app/api/auth/login/route.ts` creates the migration session with user ID `pending-pin`.
2. `web/lib/server/auth.ts` `sessionContextOf()` returns this pending identity with role admin but no Workspace ID.
3. `guardApi()` requires a non-null `workspaceId` and then a resolvable durable Tenant/Workspace context; otherwise it returns 403. This is a materially different authorization model from the legacy single-workspace E2E assumption.
4. `web/app/api/auth/bootstrap/route.ts` calls `ensureUserWorkspace(user.id)`, but then calls `createSession(final, user.id)` without passing the created Workspace ID. The route comments state that the user starts in default compatibility mode and switches to the named Workspace via `POST /api/workspaces/switch`.
5. `web/app/api/auth/users/route.ts` uses `guardPlatformOperatorApi`; in `web/lib/server/auth.ts`, this is an alias for `guardSystemApi`, which requires the independent Platform Operator grant. An account admin / Tenant admin is not automatically a Platform Operator.

**Conclusion:** the existing E2E sequence assumes a legacy PIN/admin session can perform Tenant writes and global user administration. The current guards distinguish account session, Workspace/Tenant membership and Platform Operator grants. DESIGN did not change guards, session scope, Tenant resolution, grants, or API contracts. Creating a synthetic Tenant/Workspace/Operator or bypassing the guard would violate project security rules.

**CORE decision needed:** define the supported migration journey for `pending-pin` (which setup-only routes it may call and when a Workspace becomes active), confirm bootstrap session Workspace-selection semantics, and confirm whether creating `viewer1` is intended to require an independent Platform Operator grant or a tenant-scoped user-management permission. After CORE publishes the approved contract/test fixture, DESIGN can update only the browser flow/assertions accordingly.

## 4. Stage 34 — public webhook requires approved non-default Tenant mapping

Evidence:
- CI E2E regression job ran with `AIWS_DB_DRIVER=file` and isolated `AIWS_DATA_DIR` (see job log in run 52222622420).
- `web/app/api/hook/[id]/route.ts` calls `publicRouteWorkspace("hook", id)` before secret validation; null returns 404.
- `web/lib/server/workspaces/index.ts` documents that `publicRouteWorkspace()` returns null for file/SQLite drivers because they do not provide durable Tenant authorization.
- The same function resolves only a non-default Workspace mapped to an active Tenant. `registerPublicRoute()` skips the default Workspace; the default compatibility workspace is not an accepted public-route Tenant binding.
- The regression test creates a hook in the default/file E2E context and expects 401 without secret / 200 with secret. That test fixture cannot satisfy the current public-route admission rules.

**Conclusion:** do not change webhook route semantics or bypass the Tenant mapping. Stage 34 needs a CORE-approved disposable PostgreSQL fixture with an authorized non-default Workspace-to-active-Tenant mapping and approved test identity/grant. Do not invent a Tenant or operator grant in DESIGN.

## 5. Changes committed in this correction series

Only E2E assertions/diagnostics changed:
- `web/e2e/overview.check.mjs`: empty and corrupt-store assertions now distinguish a real numeric zero from the null/no-data state; XSS rejection remains asserted.
- `web/e2e/agents.check.mjs`: knowledge failure now prints the actual fixture source IDs/statuses and mode state; test-chat copy assertion now matches the current component copy while retaining greeting and provider-configuration requirements.
- `web/e2e/system.check.mjs`: support presentation and WIP registry checks now match current `help-view.tsx` and `lib/wip.ts` source. The registry check remains exact (4 setup entries; no obsolete WIP entries).

No test was skipped, disabled, quarantined, or relaxed. Stage 18 and stage 34 acceptance assertions were deliberately not rewritten to pass without the required CORE authorization context.

## 6. Current CI status

Run [52225741274](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52225741274) was launched for the updated HEAD `6db82cdaa8b213aa292d05e6343dafad32b4cb1f`. At last inspection:
- PostgreSQL entitlement PG16 — SUCCESS.
- PostgreSQL entitlement PG17 — SUCCESS.
- Security R4, R4b, R5 — still running.
- Shell E2E — still running.
- Operations E2E — still running.
- Full remaining UI regression — still running.
- Full UI Audit P1a–P5 + Accessibility — still running.
- Quality/Vitest/typecheck/lint/eval/build — still running.

No PASS is claimed for any still-running job. Final aggregate gate is not yet known.

## 7. Acceptance / blockers

- PR #137 remains OPEN / NOT MERGED, base `main`.
- Full 120-stage acceptance is **not complete**.
- Stages depending on the corrected UI assertions are pending the result of run 52225741274.
- Stage 18 is blocked pending CORE authorization/session-context decision and an approved non-fabricated test fixture.
- Stage 34 is blocked pending CORE-approved PostgreSQL Tenant/Workspace mapping fixture.
- Do not change backend contracts from DESIGN. Do not invent test Tenant, Workspace, User or Platform Operator grants.
- After CORE decision and runner evidence are available, continue only in `design/UI-002-skip-link-focus`, re-checking PR/branch HEAD before each write.


## 8. Corrective execution revalidation — new task prompt (2026-12-28 12:12 +07)

**Task prompt:** `DESIGN-PR137-AUTH-MIGRATION-WEBHOOK-E2E-CORRECTION-120-STAGES-20261228.md`  
**Coordination HEAD read:** `b8244d0b17eef21cf39b6729305c0914dce94e37`.  
**Branch / PR pre-write:** `920b8466f6d4f32b65c2a62480136b262c1cf798`; PR #137 OPEN / NOT MERGED, base `main` @ `a31262264c97db5b0fa04ea3b80563a5a239b660`.  
**main:** `bf9391cc7f2c772fd0f2587098a0793fb3f18394`.  
**Scope:** DESIGN E2E evidence and fixture compatibility only. No backend/API/auth/Tenant/Workspace/security semantics changed.

### 8.1 Exact-SHA CI evidence

- Push run [52226027831](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52226027831), checked out exact SHA `920b8466f6d4f32b65c2a62480136b262c1cf798`, completed FAILURE.
- Full regression job [161502985102](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52226027831/job/161502985102), artifact [full-ui-e2e-52226027831-1](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52226027831/artifacts/18023066558), artifact ID `18023066558`, 25,893 bytes.
- Passing jobs on that SHA: Shell E2E `161502985547`; Operations E2E `161502985498`; Security R4 `161502985612`, R4b `161502985340`, R5 `161502985554`; quality/typecheck/lint/Vitest/color/eval/build `161502985552`; entitlement PG16 `161502985565`, PG17 `161502985373`; Full UI Audit + Accessibility `161502985580`.
- Failing jobs: complete UI regression `161502985102`; aggregate gate `161510901326`.
- Migration workflow [52226032888](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52226032888) PASS on the same SHA (PG16/PG17).
- All above are observations for `920b8466f6d4f32b65c2a62480136b262c1cf798` only; no result is carried to a later SHA.

### 8.2 Stage 18 — distinguish browser-fixture defect from CORE authorization contract

**Confirmed DESIGN test defect:** `web/e2e/system.check.mjs:536-539` drives the PIN form in the browser, then verifies a protected endpoint `/api/integrations/runs` expecting HTTP 200. The migration PIN login creates a `pending-pin` session without a Workspace ID (`web/app/api/auth/login/route.ts:57`; `web/lib/server/auth.ts:332-350`). The tenant-facing `guardApi()` explicitly returns HTTP 403 when `ctx.workspaceId` is absent (`web/lib/server/auth.ts:425-438`). Therefore a successful PIN migration cookie does not imply a Tenant Workspace is selected or that tenant data APIs are open. The browser test is asserting the wrong post-PIN capability. A valid proof should inspect the server-confirmed auth status/migration state and separately assert tenant API denial until Workspace activation; it must not expect business API HTTP 200.

**Further CORE-owned authorization mismatch after bootstrap/login:**
- `web/app/api/auth/bootstrap/route.ts` creates the first admin Workspace via `ensureUserWorkspace(user.id)` but intentionally calls `createSession(final, user.id)` without a Workspace ID; the adjacent source comment says the session starts in default compatibility mode and switches to the named Workspace via `POST /api/workspaces/switch`.
- `guardApi()` requires a selected Workspace and a resolvable durable Tenant membership/mapping before tenant operations. The E2E path does not perform the supported Workspace selection before stage-10 Lead/Task mutations.
- `web/app/api/auth/users/route.ts` delegates to `guardPlatformOperatorApi`; in `web/lib/server/auth.ts:473-503` this resolves to `guardSystemApi` and requires an independent runtime Platform Operator grant. An ordinary Tenant admin is not sufficient. The file's route comment still says "Только админ", so the documented route description and actual guard policy need CORE reconciliation.
- `/api/data/reset` also uses the system guard; `/api/debug` is tenant-guarded. An ordinary admin session with no selected Workspace / Platform Operator grant cannot be assumed to receive the test's expected 200 for both.
- Log outcome: valid PIN check FAIL; first-admin creation, PIN removal, first-admin session status, and invalid-password behavior PASS; admin reset/debug and `viewer1` creation FAIL; stage-10 Lead/Task fixture then FAIL. This separates the test's invalid PIN capability assertion from the later authorization/fixture failures.

**DESIGN action:** do not weaken the requested business/security assertions or manufacture a Platform Operator grant. The test can be corrected to assert the narrow migration-session contract, but successful `viewer1` provisioning and global reset require a CORE-approved route/permission contract and a non-fabricated authorized test identity. No such approval or fixture is present in the current Coordination decisions. CORE handoff required before changing those expectations or adding fixture identities.

### 8.3 Stage 34 — confirmed fail-closed fixture mismatch

- Workflow job `161502985102` runs the full regression with `AIWS_DB_DRIVER=file` and isolated `AIWS_DATA_DIR` (see job log). This driver does not provide durable Tenant authorization.
- `web/app/api/hook/[id]/route.ts:27-29` resolves `publicRouteWorkspace("hook", id)` before secret validation and returns HTTP 404 if no approved Workspace mapping is resolved.
- `web/lib/server/workspaces/index.ts:366-375` explicitly returns null for file/SQLite; PostgreSQL must resolve a non-default Workspace mapped to an active Tenant.
- The test at `web/e2e/system.check.mjs` creates the hook in the file/default fixture, then expects 401 for missing secret and 200 for valid secret. Actual first response is necessarily 404 before the secret is inspected; the test's valid-secret branch cannot be reached in this fixture.
- The same log shows downstream notification/status assertions PASS because the UI's own local hook state/event path is separate from the public receive endpoint; these do not prove external HTTP receive works.
- No webhook handler or Tenant admission logic was changed. A real stage-34 receive acceptance needs an owner/CORE-approved ephemeral PostgreSQL fixture with a real, authorized non-default Workspace-to-active-Tenant mapping and test identity/grant. Coordination currently authorizes CORE to prepare a fixture plan only; DB creation/connection/SQL/fixture execution remain NOT AUTHORIZED. Do not fabricate Tenant/Workspace/Operator records in DESIGN or make file driver bypass the public-route guard.

### 8.4 System timeout classification

The 30-second timeout at `web/e2e/system.check.mjs:587` occurs when the test tries to wait for the viewer login to dismiss the auth gate. It follows the failed `viewer1` creation assertion at line 572. The viewer account therefore does not exist; the subsequent viewer login cannot succeed. This timeout is a cascade from the stage-18 provisioning failure, not evidence of an independent rendering/readiness defect. Do not increase the timeout.

### 8.5 Required next owner/CORE decisions

1. Confirm migration PIN session capability: which setup-only routes are permitted while `pending-pin` has no Workspace, and the intended server-confirmed success predicate.
2. Confirm first-admin session semantics and required `/api/workspaces/switch` journey before tenant mutations.
3. Reconcile `POST /api/auth/users`: Tenant admin user-management permission vs independent Platform Operator grant; route comment and runtime guard currently disagree.
4. Define safe test identity/fixture for the system-only `/api/data/reset` route; do not mint a Platform Operator grant from DESIGN.
5. Approve an isolated PostgreSQL 16/17 test fixture and its exact lifecycle for stage-34 public hook mapping. Until then webhook receive E2E is blocked by design.

### 8.6 Execution disposition

- Stages 1-24: live refs, run/job matrix and exact failing assertions revalidated; remaining substeps requiring trace/network artifact inspection are not claimed.
- Stages 25-64: root cause classified. A DESIGN-only correction is possible for the PIN assertion, but it should be committed only together with the corresponding negative tenant-access assertion and after a focused E2E run. Admin/Viewer acceptance remains CORE-blocked.
- Stages 65-85: endpoint contract and fixture mismatch proven; valid/invalid secret receive cannot be exercised with the current file driver.
- Stages 86-100: system timeout classified as cascade; artifact/log safety checked at metadata level only; trace/screenshot and secret-content scan not yet performed.
- Stages 101-120: no workflow was weakened; exact-SHA status matrix above recorded; full final-SHA matrix is not complete because required UI regression and aggregate gate fail.
- **Overall: BLOCKED / PARTIAL, not PASS.** No backend/API/DB/Tenant/Workspace/auth/security changes, no database access or fixture execution, no branch creation, no PR retarget, no merge, no deployment, and no production action.


### 8.7 DESIGN-owned PIN regression correction committed

- Commit: `2f9a31c4bfac5fe418b5fdeaa3dcba6142faafd7`.
- File: `web/e2e/system.check.mjs`.
- Replaced the incorrect expectation that a successful migration PIN session grants access to `/api/integrations/runs` (HTTP 200) with a contract-aligned check: `GET /api/auth/status` must report `mode: "pin"` and `unlocked: true`, while the Tenant API remains denied with HTTP 403 until a Workspace is selected and its Tenant authorization is resolved.
- This is not a security relaxation: it explicitly verifies the migration session exists and the Tenant data API remains closed before Workspace activation.
- No backend/API/auth implementation or security guard was modified. Focused and full hosted CI verification for this commit is pending.
