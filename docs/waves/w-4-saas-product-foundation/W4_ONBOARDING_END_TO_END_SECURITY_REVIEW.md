# W-4 — End-to-end Tenant onboarding and security review

**Review date:** 2026-12-25  
**Reviewed branch:** `saas/w4-product-foundation`  
**Code review base:** `dd6f1ca6dcdafc0b17201ec6e0e2b444cc001f0b`  
**Documentation HEAD before this review:** `d6f510ae7d3f0ccc161b34fcc4fb3d6e0e4a4669`  
**Scope:** existing account → Tenant registration → Platform approval → first Workspace → Tenant request context → subscription/AI usage boundaries.

## 1. Executive result

**Overall end-to-end onboarding: BLOCKED by a first-Workspace authorization cycle (P1).**

The individual control-plane services and isolated tests exist, but the normal authenticated user journey cannot reach the first Workspace creation endpoint:

- New login/bootstrap sessions are created without a `workspaceId`.
- `POST /api/workspaces` is guarded by `guardTenantApi` (alias of `guardApi`).
- `guardApi` rejects any session without an active `workspaceId`, then requires the selected Workspace to already resolve through an active Tenant and approved Workspace mapping.
- After Tenant activation, no Workspace exists yet, so `GET /api/workspaces` has no customer Workspace to select.
- `POST /api/workspaces/switch` also requires the target Workspace to already resolve through the same active mapping and membership checks.

Therefore, the Tenant Admin cannot call the very endpoint that creates the first Workspace: the endpoint requires a Tenant context that, in this Greenfield state, can only be established after a Workspace has been created and mapped. The service `provisionTenantWorkspace` itself rechecks Tenant Admin authority correctly, but its HTTP guard prevents the initial call from reaching it.

This review did not make runtime/API changes. The issue is recorded for a contract-first corrective implementation.

## 2. Flow findings

### 2.1 Existing account auth/bootstrap

Observed:
- `POST /api/auth/bootstrap` creates the initial local application administrator and calls `ensureUserWorkspace(user.id)`.
- The bootstrap route then calls `createSession(final, user.id)` without a Workspace argument.
- `POST /api/auth/login` likewise calls `createSession(..., user.id)` without a Workspace argument.
- `createSession` stores `workspaceId` only when explicitly supplied.
- `POST /api/tenants/register` correctly uses `guardSessionApi`, rejects the PIN migration principal, and derives `actorUserId` from the verified server-side session. The strict body accepts only `name`.

Assessment:
- Authentication identity is server-derived at the Tenant registration boundary; no client-supplied actor/Tenant/Workspace/role is accepted.
- The initial default Workspace created by legacy bootstrap is not a customer Tenant mapping and cannot safely be used as the new Tenant context.
- Account creation/credential bootstrap remains separate from Tenant registration, as specified.

### 2.2 Registration errors, retries and idempotency

Observed:
- The registration service requires PostgreSQL transaction capability.
- A transaction advisory lock serializes registration by account ID.
- The service rejects an account that already has an active Tenant Admin membership in a pending, active, or suspended Tenant.
- Tenant, initial Tenant Admin membership, and audit event are inserted in one transaction.
- Audit failure aborts the transaction.
- The HTTP route maps an existing registration to `409 tenant_already_registered`.

Assessment:
- Concurrent duplicate creation is prevented by the transaction lock and duplicate check.
- A retry after a client timeout or lost success response is not replay-safe: it receives 409 and does not return the existing Tenant ID/status. No caller-supplied idempotency key or durable request-result record exists in this endpoint.
- This is not a duplicate-creation vulnerability, but it is a recoverability/API usability gap. Add an explicit retry/recovery contract before depending on automatic client retries.

### 2.3 Platform activation

Observed:
- Activation requires a live session and an independent durable Platform Operator grant; open/demo mode is not accepted.
- The service repeats the grant check inside the transaction, locks the Tenant and memberships, requires at least one active Tenant Admin, increments Tenant generation epoch, synchronizes membership scope epochs/versions, and writes audit in the same transaction.
- Repeated activation is rejected because only pending Tenants can transition.

Assessment: the activation service is fail-closed and transactionally bounded. Existing sessions do not carry a cached positive Tenant authorization: request guards resolve membership and Tenant state from PostgreSQL on each request. Once the Tenant is activated, a subsequent authorized request can resolve the active Tenant, provided a Workspace context can be established. The first-Workspace cycle below prevents that initial context from being established.

### 2.4 First Workspace and Tenant context — P1 blocker

Relevant implementation:
- `POST /api/workspaces` calls `guardTenantApi(req, "admin")`.
- `guardTenantApi` is an alias for `guardApi`.
- `guardApi` requires `ctx.workspaceId`; absence returns 403 before route logic.
- It resolves `resolveRuntimeTenantRequestContext(userId, workspaceId)`, which requires:
  - an active Tenant;
  - active Tenant membership;
  - an approved `saas_tenant_workspaces` mapping;
  - for a Tenant Admin, the Tenant Admin role can replace a per-Workspace membership, but it does not replace the required existing approved Workspace mapping.
- The service `provisionTenantWorkspace` can atomically create the Workspace, initial Workspace Admin membership, approved mapping, and audit event, but the route guard runs before the service.
- `GET /api/workspaces` lists already-existing approved runtime Tenant Workspaces.
- `POST /api/workspaces/switch` requires the target Workspace to resolve successfully before changing the session.

Reproducible state from the inspected code:
1. Bootstrap/login returns a session with no selected Workspace.
2. Tenant registration creates a pending Tenant and Tenant Admin membership, not a Workspace.
3. Platform Operator activates the Tenant.
4. Workspace discovery returns no customer Workspace because none exists.
5. Workspace switch cannot select a nonexistent/unmapped Workspace.
6. Workspace creation is rejected by `guardApi` because no selected Workspace/Tenant request context exists.

Required correction (not implemented in this review):
- Introduce a narrowly scoped first-Workspace provisioning entry path that authenticates the existing account session and derives the actor from that session.
- It must resolve the Tenant Admin membership directly from PostgreSQL using an explicit Tenant selection/reference, require Tenant status active, and perform no trust of client-supplied role or Tenant authority.
- The service must continue to create Workspace + initial Workspace membership + approved mapping + audit atomically.
- The path must not use the legacy `default` Workspace as a Tenant context, must not permit general Workspace mutations, and must be idempotent/recoverable.
- Update API types/contracts first, add negative route tests, then implementation.

### 2.5 Workspace access before activation

Positive controls observed:
- The Tenant context resolver requires `t.status = 'active'`.
- It requires `tw.mapping_state = 'approved'`.
- Tenant membership must be active.
- It returns null for missing/pending/inactive records and performs no positive or negative process cache.
- `guardApi` returns 403 if no valid durable Tenant context; database errors return 503.
- The Greenfield registration endpoint does not create a Workspace or mapping.

Assessment: normal guarded Tenant data routes fail closed before activation and before a Workspace mapping exists. The first Workspace deadlock is an availability/onboarding defect, not evidence that pre-activation access is granted.

Caveat: the route test suite includes unit tests for the resolver and discovery behavior, but the reviewed tests do not execute the entire bootstrap → register → activate → create → switch journey as one route-level integration scenario.

## 3. Subscription and AI-consumption boundary

Observed:
- Tenant registration writes only Tenant, Tenant Admin membership, and control-plane audit records.
- Activation changes Tenant lifecycle status/epoch and membership epochs; it does not create a plan, subscription, payment method, or AI quota.
- `evaluateNumericEntitlement` denies missing/inactive subscriptions, unpublished plan versions, absent/malformed entitlements, and over-limit requests. It has no implicit free-plan fallback.
- The AI provider usage runtime stores raw tenant-attributed usage for later owner-approved conversion and explicitly sets `creditConversion: "not_configured"`; it does not debit AI credits.
- The billing/AI Transaction Manager module is a contract, not an operational adapter; its comments require the deployed TC schema, TAC permit, fencing, and Transaction Manager before reserve/settle or payment application.
- The identity bridge contract states no SaaS API route currently calls the Transaction Manager and requires separately owner-approved TC identity/membership provisioning. UUID-shaped W-3 identifiers alone do not prove corresponding TC rows exist.

Assessment:
- No subscription or AI credit activation is performed by the Greenfield registration or activation flow.
- No SaaS credit debit is implemented by the raw provider-usage recorder.
- This does not prove that every legacy AI provider route is globally disabled for an account with no SaaS subscription. Existing legacy Workspace-level AI behavior is a separate execution/quota path and must not be represented as SaaS subscription enforcement.
- Before enabling SaaS AI consumption, require a server-side entitlement gate before provider invocation and a durable reserve/settle path; fail closed if subscription, published plan, quota, TC identity mapping, TAC, or TM runtime is missing.

## 4. Test coverage gap

Existing focused tests cover:
- registration transaction and audit rollback;
- duplicate registration rejection;
- activation grant, pending-state and membership requirements;
- activation epoch synchronization and audit rollback;
- Workspace provisioning service transaction and Tenant Admin authority;
- Tenant request context and mapping denial;
- entitlement fail-closed arithmetic;
- raw AI usage idempotency and absence of credit conversion.

Missing acceptance test:
- one route-level end-to-end test that starts with a real authenticated session created by the auth flow, registers a Tenant, activates it with a separate operator identity, discovers/creates the first Workspace, switches session context, and verifies both successful Tenant-scoped access and pre-activation denial.

The missing test would have exposed the first-Workspace guard cycle.

## 5. Disposition and next work

| Area | Result |
|---|---|
| Existing account authentication / server-derived actor | PASS (code review) |
| Atomic Tenant registration and duplicate concurrency guard | PASS (service-level tests) |
| Retry after lost registration response | GAP — no idempotent replay/recovery |
| Independent Platform Operator activation | PASS (service-level tests) |
| Tenant context re-resolution after activation | PASS in resolver/guard design, but blocked for initial Workspace bootstrap |
| First Workspace HTTP onboarding path | **BLOCKED — P1 guard/context cycle** |
| Pre-activation Tenant Workspace access | FAIL-CLOSED by inspected guard/resolver |
| Subscription auto-creation during registration/activation | NOT PRESENT |
| SaaS AI credit debit during raw usage recording | NOT PRESENT |
| Global legacy AI provider execution without SaaS subscription | NOT established by this review |
| End-to-end auth-to-first-Workspace integration test | MISSING |

**Decision:** do not mark the onboarding journey end-to-end accepted. Fix the first-Workspace authorization cycle and add the end-to-end route integration test before claiming the full onboarding flow works.

No UI, CSS, staging/production DDL, credentials, deployment, live payments, customer enrollment, or OFQ-1 operation was performed.


---

## 6. Remediation update — 2026-12-25

The following additive changes have now been committed on the same working branch:

- Added `POST /api/tenants/first-workspace`, protected by the existing verified account session but deliberately independent of a selected Workspace context.
- Added `provisionFirstTenantWorkspace`: it resolves the actor's single active Tenant Admin membership directly from PostgreSQL, locks Tenant/membership rows, requires Tenant status active, and creates Workspace + initial Workspace Admin membership + approved mapping + audit in one transaction.
- The endpoint accepts only a Workspace name. It accepts no Tenant ID, Workspace ID, role, plan, or approval input from the client.
- It never uses or maps `default`. After successful creation or recovery, it writes the resolved Workspace ID into the same authenticated session outside Workspace ALS context. Normal Tenant API guards continue to re-resolve durable authorization from PostgreSQL.
- Repeated first-Workspace requests recover the existing approved Workspace (HTTP 200) rather than creating another. Ambiguous multiple active Tenant scopes or multiple approved Workspace mappings fail closed.
- Tenant registration now returns the existing Tenant ID/status/generation epoch on retry (HTTP 200, `replayed: true`) rather than returning an unrecoverable duplicate-registration conflict. Ambiguous multiple existing Tenant registrations fail closed with 409.
- Added unit tests for the first-Workspace service and route, retry recovery, no-session denial, pending Tenant denial, ambiguous scope, and no default Workspace use.
- Expanded the PostgreSQL lifecycle integration test to attempt first-Workspace provisioning concurrently, assert exactly one new Workspace plus one replay, resolve the resulting Tenant request context, and discover the new Workspace. It also asserts provisioning denial before activation.

### Verification status

These code and test changes have been committed, but this report does not claim that the new tests have passed until GitHub Actions executes them against the resulting branch HEAD. The existing PostgreSQL 16/17 PASS predates these changes and is not evidence for the new route/service implementation.

The route-level test uses a verified-session fixture; the PostgreSQL integration test exercises the database lifecycle services and context resolver. A single fully live HTTP test invoking the actual bootstrap/login handlers, Platform Operator activation route, first-Workspace route, Workspace switch route, and a final Tenant API request remains a desired stronger acceptance test. Do not mark the entire auth-to-first-Workspace journey accepted until that test and the new CI suite pass.

### Legacy AI / SaaS entitlement boundary

See `W4_LEGACY_AI_ENTITLEMENT_BOUNDARY_REVIEW.md`. The P2 review found that Tenant guards are not SaaS subscription entitlement checks. AI employee replies/document summaries use the legacy Workspace quota path; Mail and Telegram AI actions call providers directly and bypass that gateway; STT calls the provider directly and records raw usage only after execution. None of these facts imply automatic subscription creation or SaaS credit debit. The SaaS entitlement evaluator has no durable runtime adapter wired before all provider calls. OAD-03 and the owner-approved entitlement/transaction adapter remain blockers before monetized SaaS AI is enabled. No provider route behavior was changed in this remediation block.

## Follow-up — authenticated HTTP lifecycle coverage (2026-12-25)

Added `web/tests/tenant-lifecycle-postgres.integration.test.ts` coverage that invokes the actual HTTP handlers against the disposable PostgreSQL test database:

1. Creates a synthetic existing account and authenticates through `POST /api/auth/login`.
2. Registers the Tenant through `POST /api/tenants/register` using the issued session cookie.
3. Before activation, asserts the Tenant API guard denies access and `POST /api/tenants/first-workspace` returns 403.
4. Creates a synthetic independent Platform Operator grant in the disposable database, authenticates the operator, and invokes the real activation route.
5. Invokes the real first-Workspace route, verifies it creates and selects the Workspace in the authenticated session.
6. Invokes the real Workspace switch route and then the Tenant API guard; verifies the resulting server-side context contains the expected Tenant, user, Workspace and `tenant_admin` role.

The test uses synthetic accounts and a disposable CI PostgreSQL database only. It does not invoke bootstrap because this scenario begins with an existing account, matching the account-to-Tenant onboarding path. Bootstrap remains separately covered by its existing auth/bootstrap tests and is not claimed as part of this single HTTP scenario.

### CI status for this follow-up

The new commit is `4b796703121c2c6b6ceba14cda2b22f05fb20d8c`. The W-4 PostgreSQL acceptance workflow has been created and its PG16/PG17 jobs are queued. This new HTTP test is **not yet accepted** until those jobs execute and pass. General CI status for this exact HEAD must also be checked before declaring the change green.
