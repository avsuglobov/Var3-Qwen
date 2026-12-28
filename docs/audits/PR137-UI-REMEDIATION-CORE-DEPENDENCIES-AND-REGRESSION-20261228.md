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
