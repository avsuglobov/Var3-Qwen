# W-4.6.1 / TC-0201..TC-0205 implementation status

Updated: 2026-12-23

## Delivered in this branch

### TAC/TM runtime slice
- Compared the TypeScript canonical payload with `app.fn_actor_establish` in TC-0108: field order, UTF-8 HMAC input, and `floor(extract(epoch FROM p_until))::bigint::text` match. UUID text is now lowercased before signing to match PostgreSQL `uuid::text` even if an upstream UUID string is uppercase.
- Added single-use 128-bit nonce generation and HMAC assertion issuer using the existing in-memory deployment keyring. The runtime never reads signing secrets from PostgreSQL.
- Added Transaction Manager TX-1 registration / TX-2 execution path: durable idempotency registration, replay/conflict handling, bounded re-arm, fresh TAC assertion for each transaction, Tenant/Workspace fencing, operation claim, transactional audit/outbox hooks, immutable receipt, and conservative unknown-COMMIT response.
- Added explicit trusted context type and fail-closed TAC connection cleanup. A backend is discarded if session clear cannot be confirmed; dedicated unit tests cover both paths.
- Added a dedicated server-side TC PostgreSQL pool configured only by `AIWS_TXCORE_DATABASE_URL`, separate from the legacy W-3 pool. W-3 authentication and membership resolution continue through the existing store; TX-1/TX-2 use the dedicated `app_login` connection. The adapter does not accept request-body identity or activate by default. `AIWS_TXCORE_RUNTIME_ENABLED` must be explicitly true; the adapter verifies required TC schema objects, forced RLS on critical tables, both fence-read policies, absence of direct TAC-key read privileges, and rejects superuser/BYPASSRLS/migrator logins or a login that is not a member of `aiws_app`.
- Added canonical payload tests plus a static TypeScript/PostgreSQL SQL-contract test for field order, UTF-8 HMAC, expiry, nonce replay and backend session cleanup.
- Added a dedicated ephemeral PostgreSQL 16/17 GitHub Actions matrix (`w4-txcore-postgres.yml`) which applies immutable TC-0101..TC-0108 to disposable clusters, then applies the additive `TC-W4-001` fence-read policy extension to those disposable clusters only, and runs real SQL/TX tests using the non-privileged `app_login` principal.
- Added integration coverage for TAC signature acceptance and nonce replay, TX-1/TX-2 commit/replay/idempotency conflict, rollback atomicity, parallel same-key execution, Tenant/Workspace generation fencing, audit/outbox, simulated lost COMMIT acknowledgement and backend cleanup/reuse.
- The integration fixture creates a random 256-bit test-only TAC secret in a process-owned 0600 temporary keyring file and inserts the matching row only into the ephemeral `app.actor_context_keys`; both are destroyed with the runner/cluster.

### TC-0201..TC-0205 canonical package v1
- Option C is the accepted canonical format: `aiws.tc-data-package` v1.0.0, hierarchy `Platform → Tenant → Workspace`, independent role namespaces, explicit generation epochs, human-reviewed relationship decisions, and no automatic approval of default/system Workspaces.
- Canonical CSV/JSON schemas, templates, offline validator, and 17 synthetic validator tests are in `infra/txcore/contracts/tc0201_0205_v1/`.
- Dedicated PG16/PG17 workflow validates the canonical package and executes the TAC/TX/RLS/W-3 bridge integration suite. Latest recorded acceptance on HEAD `604566c2dbed6e35e2a4828243eb1d441a368698`: PG16 PASS, PG17 PASS, canonical package validator PASS. [Workflow run](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51256392689).
- The old A-format validator and SQL preflight are explicitly marked legacy; canonical v1 is the intake format.
- The sanitized-export intake and review procedure is documented in [TC0201_0205_SANITIZED_EXPORT_INTAKE_RUNBOOK.md](./TC0201_0205_SANITIZED_EXPORT_INTAKE_RUNBOOK.md).

## Acceptance still required

This is not yet a production-ready or route-enabled cutover:
1. The Transaction Manager has a gated adapter to a dedicated least-privilege TC pool, but no current route has been switched to it. The normal application startup still uses the legacy storage migration path; TC-0101..0108 and the TC `app_login` credentials are not installed/configured by that path. `AIWS_TXCORE_DATABASE_URL` and `AIWS_TXCORE_RUNTIME_ENABLED` remain unset/disabled until separate owner approval.
2. W-3 `saas_tenant_memberships.user_id` and `saas_tenant_workspaces.workspace_id` are TEXT; TC `app.users.id`, `app.tenants.id`, and `app.workspaces.id` are UUID. The W-3-to-TC context bridge re-resolves the authenticated W-3 session and durable membership after the route guard, then accepts only actor/Tenant/Workspace identifiers that are UUID-compatible. Synthetic integration verifies an identical UUID set across both schemas. Non-UUID legacy identifiers are rejected and require explicit owner-approved TC mapping; no cast/guess is performed.
3. No sanitized legacy export has been received or inspected. The offline validator has passed synthetic/CI checks only; it has not validated real source data.
4. TC-0204 commercial plan seed requires owner-confirmed entitlements and the separately approved OAD-03 decision. No subscription seed or free plan is inferred.
5. The canonical package is not import authorization. Every effective identity, Tenant/Workspace relationship, membership, role, and generation epoch requires owner evidence and review.

## Findings requiring a separate schema/identity gate

- `app.fn_actor_establish` canonical construction is byte-order compatible with the TypeScript issuer. The database function additionally validates expiry against the database key row, actor status in `app.users`, nonce uniqueness, and records the backend-bound session. The application issuer uses the in-memory keyring; the corresponding `app.actor_context_keys` row must be provisioned through an approved secure channel before runtime can work.
- TC-0108 remains byte-identical to the v1.5.1 security reference. The required read-only Tenant/Workspace fence policies are isolated in `infra/txcore/w4/TC-W4-001-tenant-control-fence-read-policy.sql`; it also removes the baseline `FOR ALL` app policy from `workspace_control`, preventing app-role mutation of fencing generation/status; it is applied only by the disposable W-4 acceptance workflow, not by the production migration runner. It requires a separately approved migration plan before any shared-environment use.
- TC-0102/0103 define target identity tables under schema `app`; W-3 authorization continues to run first and is not replaced. The separate pool is intentional: the legacy W-3 store and TC `aiws_app` role have different schema/privilege contracts and must not be collapsed into one over-privileged connection. The explicit adapter converts only its resolved durable membership result and rejects non-UUID IDs. It does not synchronize/copy users or memberships: TC `app.users`, `app.tenant_memberships`, and `app.workspace_memberships` must be provisioned from the approved TC mapping set. The normal application startup still does not apply TC-0101..0108.
- The current `app.audit_events.entity_id` column is UUID. The TM audit helper rejects non-UUID entity identifiers and actions outside the database 1..128 character bound; callers must not pass arbitrary business strings.
- TC-0201 mapping remains owner-gated; the validator rejects both `default` and `default-workspace` as approved Workspace identifiers and requires timezone-aware ISO-8601 subscription periods.

## Explicit non-actions

- No staging/production connection, DDL, DML, migration, credentials, key provisioning, deployment, enrollment, or cutover.
- No live payment activation.
- No OFQ-1 critical operational execution; critical execution remains disabled.
- No UI or design changes. UI audit is excluded from SaaS/architecture PRs.
- main and PR #122 were not changed; PR #127 remains Draft and unmerged.

## Greenfield bootstrap decision and implementation (2026-12-23)

The owner confirmed that no legacy customer database exists and selected a
structure-only starting point. The work therefore uses **Greenfield Bootstrap**,
not a fabricated legacy sanitized export.

Implemented in this branch:
- `infra/txcore/contracts/tc0201_0205_v1/greenfield/`: explicit package manifest,
  exact-header empty TC-0201..TC-0204 CSV files, empty TC-0205 JSON array, README,
  and proposed bootstrap policy.
- `validate_greenfield.py`: dedicated standard-library validator. It requires
  `package_mode=GREENFIELD_BOOTSTRAP`, verifies metadata and exact headers, and
  rejects any data rows. The legacy-import validator remains unchanged and still
  requires source rows.
- `tests/test_validate_greenfield.py`: regression tests for empty package,
  mode separation, rejection of synthetic rows, and the OAD-03 publication gate.
- The canonical manifest JSON Schema now declares the optional package_mode
  discriminator. CI compiles and runs both validators' test suites and validates
  the checked-in bootstrap package.

Commercial policy remains PROPOSED and not activated: Free plan publication and
subscription seeding require OAD-03 owner approval. No Tenant, Workspace, User,
membership, Platform Admin, credentials, or customer data are fabricated or seeded.

### Gate disposition

- Legacy source export, legacy identity crosswalk, and legacy relationship approvals:
  **N/A for initial greenfield launch**; retain them if a legacy import is later
  introduced.
- Bootstrap package structural validation: **implemented; CI result pending**.
- First Tenant registration / first Tenant Admin: must be implemented and tested
  as a real authenticated bootstrap flow; this empty package does not create one.
- First Workspace: existing atomic Tenant Admin provisioning remains the intended
  path and requires its runtime/API acceptance tests.
- Free plan and subscription activation: **blocked on OAD-03**.
- TAC/TM runtime enablement, production credentials, staging/production migrations,
  deployment, tenant enrollment/cutover, live payments, and critical OFQ-1:
  **not authorized / remain disabled**.

The bootstrap package is a structural baseline only; it is not evidence that the
SaaS registration or billing runtime is operational. PR #127 remains Draft and
unmerged; main is untouched.

## First Tenant registration implementation (2026-12-23)

Added contract-first greenfield onboarding:
- Contract: `TENANT_REGISTRATION_API_CONTRACT_V1.md`.
- Endpoint: `POST /api/tenants/register`, session-only; actor identity is derived
  from the verified server session and strict body accepts only Tenant name.
- Service: `web/lib/server/tenant-registration.ts` creates Tenant, first
  Tenant Admin membership and audit record in one PostgreSQL transaction.
- New Tenant is always `pending`; the endpoint cannot self-activate it and does
  not create a Workspace, default mapping, plan, subscription, payment, or quota.
- Transaction advisory lock serializes first Tenant registration for one account;
  an existing active Tenant Admin registration returns 409.
- Additive PostgreSQL schema fields: `saas_tenants.generation_epoch` and
  `saas_tenant_memberships.scope_generation_epoch`, positive and defaulted to 1.
  Existing rows are upgraded additively. Migration code is committed but has not
  been applied to staging/production.
- Unit tests cover atomic write sequence, duplicate registration, invalid input,
  and audit failure; PostgreSQL tenancy test asserts the generation columns;
  route inventory includes the new session boundary.

### Runtime gate clarification

The existing account bootstrap creates an account but is not a public self-service
signup flow. This endpoint registers a Tenant for an already authenticated account;
it does not create login credentials. Tenant activation still requires a separately
authorized platform operator. Only after activation can the Tenant Admin use the
existing atomic Workspace provisioning endpoint. This deliberately preserves the
owner-approval gate in the Greenfield policy.

CI for this code change is pending; no passing result is claimed yet. PR #127 remains
Draft and unmerged. No deployment, staging/production migration, credentials,
payment activation, or critical OFQ-1 operation was performed.
