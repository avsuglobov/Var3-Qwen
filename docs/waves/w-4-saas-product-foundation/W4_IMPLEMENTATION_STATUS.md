# W-4 — SaaS Product Foundation implementation status

**Branch:** `saas/w4-product-foundation`  
**PR:** [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127)  
**Status:** implementation in progress; not production-ready; not approved for merge.

## Scope delivered in this branch so far

### W-4.2 — Tenant-scoped Workspace provisioning slice
- `POST /api/workspaces` accepts only a Workspace name; Tenant identity is taken from the authenticated Tenant request context.
- The service rechecks active Tenant Admin membership under row lock.
- Workspace, initial Workspace Admin membership, approved mapping, and control-plane audit are written in one PostgreSQL transaction.
- The shared compatibility Workspace is not used.
- This is a narrow provisioning slice. It is not a substitute for entitlement checks or the Transaction Manager.

### W-4.3 — Versioned entitlement contract
- Added a pure evaluator for published plan-version snapshots and active subscription periods.
- Missing subscription, non-published version, invalid period, missing entitlement, malformed entitlement, and exhausted quota all fail closed.
- The evaluator does not infer a plan from legacy `workspaces.plan` and does not invent a default `free` subscription.
- Plan version and subscription transition contracts are explicit; published plan versions are immutable.

### W-4.4 — Billing and AI usage contract
- Added typed reservation/ledger/payment-operation contracts.
- Added deterministic quota arithmetic and reservation state-transition validation.
- No direct ledger writes, payment activation, provider webhook application, or AI provider call has been wired by this contract-only slice.

## Mandatory integration gates before operational use

1. **Tenant Authorization / TAC + Transaction Manager:** the W-3.1 PostgreSQL Tenant guard remains the current application authorization boundary. A production-grade TAC permit/fencing/Transaction Manager adapter is not yet wired to these SaaS operations. Do not claim TAC/TM acceptance from the existing guard.
2. **Transactional Core schema:** TC-0201…TC-0205 and the operational billing/usage tables are not part of the legacy `web/lib/server/storage/pg-migrations.ts` schema. The TC-0101…TC-0108 artifacts under `infra/txcore` are a separate `app` schema contract and are not proof that those tables exist in the application's active database. No migration or DDL was run by this work.
3. **Plan catalog values:** OAD-03 marks the numeric v1 seed values as a working proposal; OQ-03-1 remains owner decision. The code intentionally does not seed or publish speculative limits/prices.
4. **Commercial activation:** OAD-08/OAD-10 and legal/payment owner approvals remain gates. No live payment provider is activated.
5. **AI usage:** reserve/settle, advisory quota lock, append-only ledger, webhook inbox/outbox, reconciliation and fencing must be implemented through the accepted Transaction Manager path before the AI gateway is switched from its legacy local usage mechanism.
6. **Acceptance:** no tests were run after the latest implementation commits by instruction. PG16/PG17 runtime integration, recovery, cross-Tenant negative cases and end-to-end subscription/payment/AI usage acceptance remain pending.

## Safety and non-claims
- No UI/design changes.
- No staging/production credentials, DDL, migrations, deployment, enrollment or cutover.
- No real payment activation.
- Critical OFQ-1 execution remains disabled.
- This document does not certify production rollout readiness.

## Next implementation dependency
Complete and accept the application-facing TC/TAC/Transaction Manager adapter and schema provisioning plan, then wire the entitlement evaluator and billing/AI usage contracts to that single transactional boundary. Owner approval is required for OAD-03 catalog values and OAD-08/OAD-10 commercial rules before publishing paid plans or activating payments.

## W-4 documentation completion update (2026-12-23)

Added owner-review artifacts on this branch:
- `W4_TC0201_0205_SPEC_RECONCILIATION.md` records a blocking numbering/schema conflict between the uploaded specification and the existing validator/preflight contract. No contract was silently replaced.
- `infra/txcore/owner-approval-manifest.template.yaml` is an empty template. All approvals remain pending or not authorized; it contains no fabricated mappings.
- `W3_TC_ROLE_IDENTITY_CROSSWALK.md` documents the current W-3 role vocabulary, UUID compatibility limits, no-email-merge rule, and owner-review requirements.
- `TC-W4-001_SHARED_ENVIRONMENT_RUNBOOK.md` defines read-only preflight, backup evidence, controlled apply, verification and recovery gates. Shared-environment execution remains disabled.
- `TM_SAAS_ROUTE_INTEGRATION_GATE.md` documents route-level prerequisites and fail-closed acceptance. No pilot endpoint is selected and no SaaS route is wired.

### Remaining owner decisions / external inputs
1. Select the canonical TC-0201..TC-0205 package contract (Option A/B/C in the reconciliation document).
2. Supply an authorized sanitized legacy export and approve actual Tenant, Workspace, User and Membership mappings.
3. Approve W-3 → TC identity and role crosswalk with evidence references.
4. Approve the TC-W4-001 change plan for each named shared environment and separately authorize execution.
5. Provision TC schema, least-privilege runtime connection and TAC deployment key through approved channels before route integration.
6. Approve an exact SaaS route allowlist and test Tenant before any shadow/canary stage.

The documentation commits do not change application code, tests, SQL migrations, API contracts, runtime configuration, or UI. No test result is claimed from these documentation-only commits. PR #127 remains Draft and unmerged.

## Canonical TC data package v1 — Option C selected (2026-12-23)

The Product Owner selected Option C. The canonical versioned contract and templates are in `infra/txcore/contracts/tc0201_0205_v1/`.

- TC-0201 Tenant registry; TC-0202 Workspace registry; TC-0203 users; TC-0204 independent Platform/Tenant/Workspace memberships; TC-0205 relationship review JSON.
- Three-level hierarchy, Tenant/Workspace `generation_epoch`, membership `scope_generation_epoch`, explicit `PENDING_REVIEW`, and no default-workspace auto-approval are normative.
- Old A-format plan catalog and subscription seed are preserved as supplemental templates under `saas_plan_catalog.v1.csv` and `saas_subscription_seed.v1.csv`, subject to OAD-03.
- Offline validator and synthetic unit tests added. Workflow includes Python compile/unit-test step.
- No real sanitized export has been accepted or validated. Real owner-approved mapping rows, W-3 identity/role approvals, shared-environment migration approval, runtime credentials and route canary remain outstanding.

## Current correction — canonical TC package v1 (2026-12-23)

The earlier documentation above that described Option C as still undecided is superseded by the Product Owner's explicit selection of Option C. The earlier statement that the branch had no TC package validator tests is also superseded: a dedicated synthetic Python unittest suite and CI step have now been added.

Current state:
- Canonical contract: `aiws.tc-data-package@1.0.0`.
- Core files: TC-0201 Tenant registry; TC-0202 Workspace registry; TC-0203 Users; TC-0204 scoped memberships; TC-0205 relationship review JSON.
- Manifest carries `platform_generation_epoch`; Tenant/Workspace rows carry `generation_epoch`; memberships carry matching `scope_generation_epoch`.
- PENDING_REVIEW/REJECTED relationship records block approval of matching source rows. Default workspace aliases cannot be approved.
- Optional commercial extension retains plan catalog and subscription seed under separate filenames and validates them only when both are declared in the manifest; OAD-03 owner approval remains required.
- The A-format mapping document and root validator are marked legacy. New exports must use the v1 validator.
- Synthetic tests have been authored and wired into the W-4 workflow. Execution result is not yet available from GitHub Actions for the latest branch HEAD; therefore no PASS claim is made.
- No real sanitized export has been supplied or processed. No migration, staging/production access, runtime credential provisioning, route wiring, or cutover was performed.

## W-4.7 — Tenant Approval & Activation (2026-12-23)

Implemented on `saas/w4-product-foundation`:

- Contract-first API specification: `TENANT_APPROVAL_ACTIVATION_API_CONTRACT_V1.md`.
- New endpoint: `POST /api/platform/tenants/{tenantId}/activate`.
- New strict `guardStrictPlatformOperatorApi`: requires a configured authenticated session and an independently resolved active Platform Operator grant. It explicitly rejects open/demo mode and returns 503 when authorization is unconfigured or unavailable. Existing `guardPlatformOperatorApi` behavior for legacy system routes is preserved.
- New service: `web/lib/server/tenant-activation.ts`. It rechecks the operator grant under row lock inside the transaction, locks the pending Tenant and all its membership rows, requires at least one active Tenant Admin, increments Tenant `generation_epoch`, synchronizes all membership `scope_generation_epoch` values and versions, and writes mandatory `tenant.activated` audit in the same transaction.
- Repeated activation and non-pending states return conflict; missing Tenant returns 404. Request identity is never accepted from the body.
- Tests added for success, missing operator grant, missing Tenant, wrong Tenant state, missing active Tenant Admin, audit failure rollback, unsafe epoch, route inventory and strict guard static checks.
- API route inventory baseline updated from 121 to 122.
- No UI code, CSS, styling, or visual tests changed.

### W-4.7 gates still open

- New tests and full CI on the resulting HEAD are pending GitHub Actions.
- No Platform Operator grant is seeded or issued. A grant must be established through a separately authorized owner-controlled process.
- The endpoint is not deployed; no staging/production migration or DDL was run.
- Activation does not create a Workspace, publish a Free plan, create a subscription, enable billing/AI usage, or enable TAC/TM runtime.
- PR #127 remains Draft and unmerged; `main` is unchanged.

## W-4.7 follow-up — Platform Operator test isolation and Post-Deploy grant (2026-12-23)

### PostgreSQL 17 acceptance correction
- PR acceptance exposed a single PG17-only failure in the lost-COMMIT-acknowledgement recovery scenario: PostgreSQL rejected the TX-2 TAC context as exceeding the DB-side max TTL by a sub-second clock-boundary difference, so execution stopped with SQLSTATE `42501` before reaching COMMIT.
- TAC expiry calculation now reserves a 5-second clock-skew margin before flooring the epoch expiry. The configured key max TTL is not increased; signature, nonce, RLS, fencing and database-side TTL enforcement remain unchanged.
- Added a unit test for the expiry helper and the key max-TTL upper bound. Re-run of PG16/PG17 and full CI is pending for the correction HEAD.

### Safe local/test Platform Operator authority
- The application runtime still checks only the active PostgreSQL row in `saas_platform_operator_grants`; there is no open/demo fallback and no environment flag that grants platform authority.
- Added explicit in-memory fixtures under `web/tests/helpers` for unit tests. They are test-only, not imported by runtime code, and default to deny when the fixture is empty or a record is revoked.
- Existing activation service tests continue to use an injected/mocked transactional store; they do not seed the production grant table.

### Production Post-Deploy grant mechanism
- Added `web/scripts/grant-platform-operator.mjs`, which requires a separate approver and executor, approval and identity-verification evidence references, an explicit database identity, and dual production confirmation. Account identity is checked out-of-band against the encrypted global auth block because application accounts are file-backed, not SQL rows.
- The CLI requires recorded out-of-band active-account verification, refuses an existing grant (including revoked records), and inserts the grant plus `platform_operator.grant` audit event in one transaction. Audit failure rolls back the grant. It does not run DDL or migrations.
- Added [PLATFORM_OPERATOR_POST_DEPLOY_RUNBOOK.md](PLATFORM_OPERATOR_POST_DEPLOY_RUNBOOK.md) and a mandatory checklist section in root `DEPLOY.md`.
- Post-Deploy issuance remains NOT EXECUTED and blocked until the production DB is deployed, schema migrations are applied by the approved deployment process, and owner approval/evidence is available.

### Scope and gates
- No active grant or seed was added to any migration.
- No production/staging database, credentials, migrations, deployment, or grant operation was touched.
- No UI code, UI flags, or dev-mode UI mocks were added.
- PR #127 remains Draft and unmerged; `main` remains untouched.

- W-4 acceptance workflow now runs the Platform Operator in-memory fixture tests, activation service tests, TAC expiry unit tests, and CLI syntax validation before the PG16/PG17 database matrix.

## W-4.8 — Greenfield Tenant lifecycle PostgreSQL acceptance (2026-12-23)

Added `web/tests/tenant-lifecycle-postgres.integration.test.ts` and wired it into the W-4 PG16/PG17 workflow. The test uses only the workflow's disposable PostgreSQL cluster and unique synthetic identifiers.

Coverage:
- Greenfield self-registration creates a pending Tenant, active initial Tenant Admin membership, and registration audit.
- A Platform Operator grant is inserted only as a synthetic row in the disposable CI database; no migration/seed or production authority is created.
- Two concurrent activation attempts against the same pending Tenant result in exactly one successful activation; the losing attempt observes the non-pending state.
- Activation advances Tenant `generation_epoch` and synchronizes membership `scope_generation_epoch` and `version`.
- Tenant Admin can then provision the first Workspace; approved Tenant mapping, Workspace Admin membership, and audit are verified.
- A Tenant without an independent Platform Operator grant remains pending and activation is denied.

The test is executed after the schema is applied to the ephemeral PostgreSQL service and before the existing TAC/TX acceptance suite. It is not a staging/production test. CI result for the new test is pending on the resulting HEAD.

No API contract changed in W-4.8. No UI code, test flags, or UI mocks were added. No staging/production credentials, DDL, migrations, deployment, grant issuance, or cutover occurred.

## W-4.8 acceptance closure — verified on 2026-12-23

**Accepted code HEAD:** `f81840ed8c68f3f21ce89467d6518c60fcbcba61`  
**PR:** [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) (Draft, unmerged)  
**W-4 PG16/PG17 workflow:** [51300643267](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51300643267) — both jobs completed successfully.  
**General CI:** [51300643513](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51300643513) — quality/tests/build and security E2E jobs completed successfully.

The W-4.8 Tenant lifecycle PostgreSQL acceptance is now PASS on both PostgreSQL major versions. The test exercises the actual registration, activation and first Workspace provisioning services against disposable CI databases, including concurrent activation, generation fencing, membership synchronization, audit persistence and denial without an independent Platform Operator grant.

The same HEAD also passed W-3.1 PostgreSQL 16/17, W-0.1 migrations, Transactional Core security drift-check and the listed W-2/OFQ-1 contract workflows. UI audit was skipped by the configured `saas/**` exclusion; no UI source was changed.

### W-4.8 disposition
- Greenfield Tenant registration → activation → first Workspace provisioning: **accepted in disposable PG16/PG17 CI**.
- Tenant generation epoch and membership scope-generation synchronization: **accepted**.
- Concurrent duplicate activation: **accepted; exactly one activation succeeds**.
- Missing Platform Operator grant: **denied; Tenant remains pending**.
- No real Platform Operator grant was issued; CI grant rows are synthetic and disposable.
- No staging/production DDL, migrations, credentials, deployment, payments, enrollment or cutover occurred.

### Remaining W-4 product gates (not part of W-4.8 acceptance)
1. Owner-approved TC-0201..TC-0205 source mappings / sanitized export where applicable; Greenfield bootstrap remains an empty structural package, not a customer registry.
2. Production Post-Deploy issuance of Platform Operator grant, only after approved deployment and identity/evidence checks.
3. Approved TC schema deployment plan, dedicated least-privilege runtime connection and TAC deployment key; TC/TAC/TM must not be enabled by assumption.
4. Operational plan catalog values and commercial rules (OAD-03/OAD-08/OAD-10) require owner approval; no speculative Free/paid plan or subscription is published.
5. SaaS entitlement enforcement, AI reserve/settle ledger and payment/webhook integration remain non-operational contracts until their approved transactional boundary and required external controls are available.
6. No staging/production route canary or deployment has been authorized.

This acceptance closes the **W-4.8 implementation/test slice only**. It does not certify the complete W-4 Product Foundation as production-ready. PR #127 remains Draft and unmerged; `main` is unchanged.

## W-4.9 — Plan Catalog & Subscription Runtime (2026-12-23)

Implemented on `saas/w4-product-foundation`:

- Added additive PostgreSQL tables `saas_plan_catalog`, `saas_plan_versions`, and `saas_tenant_subscriptions`. Migrations create schema only; they seed no plan, price, entitlement, Free tier, subscription, payment or provider values.
- Plan versions use numbered `draft → published → retired` lifecycle. Publication requires explicit currency, amount in minor units, billing interval, all five numeric v1 entitlements, owner approval evidence and a distinct owner approver. No proposed numeric OAD-03 values are embedded.
- PostgreSQL CHECK constraints independently reject incomplete published versions. A database trigger prevents editing/deleting published and retired versions; a published version can only be retired, and a new numbered draft is used for commercial changes.
- Added transactional server services for creating/updating draft versions, publishing/retiring versions, assigning subscriptions, manually activating/cancelling subscriptions, and reading persisted entitlement decisions.
- All commercial mutations require an active independent Platform Operator grant under row lock and append a mandatory `saas_control_plane_audit` event in the same transaction.
- Subscription assignment requires an active Tenant and published plan version, records a unique Tenant-scoped idempotency key and creates only `pending_activation`. It does not charge or call a payment provider. Activation requires separate commercial owner approval evidence; it is not a webhook/payment callback.
- Subscription identity, selected plan version, period and idempotency identity are immutable in PostgreSQL. Status transitions and one-current-subscription-per-Tenant are enforced by database trigger/index.
- Persisted entitlement lookup fails closed unless Tenant is active, subscription is active, plan version is published, period is current and the requested explicit entitlement is valid. There is no legacy Workspace.plan or implicit Free fallback.
- Added PG16/PG17 disposable-database integration acceptance for publication gates, distinct approver, DB immutability, numbered version succession, pending activation denial, idempotent replay, manual approval activation, entitlement evaluation, cancellation denial and audit persistence.
- No public SaaS route or API contract changed; no UI source changed.

### W-4.9 acceptance status

Implementation and acceptance are committed to this branch. GitHub Actions for the W-4.9 integration and full CI must pass on the final code HEAD before this slice is marked accepted. No staging/production migration or deployment was run. No payment provider, checkout, charge, webhook, refund or payment credentials were enabled. The W-4.9 contract is documented in `W4_9_PLAN_CATALOG_SUBSCRIPTION_RUNTIME_CONTRACT.md`.

## W-4.9 acceptance closure — verified on 2026-12-23

**Final code HEAD:** `bdbc34abee087c91732e775cf0c1ceef3967cff3` on `saas/w4-product-foundation`.

GitHub Actions evidence for this exact HEAD:
- W-4 TC/TX PostgreSQL acceptance: [51317396834](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51317396834) — PostgreSQL 16 PASS and PostgreSQL 17 PASS. This includes the W-4.9 plan catalog/subscription runtime integration test.
- General CI: [51317396795](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51317396795) — quality/tests/production build PASS and security E2E PASS.
- W-0.1 migrations: [51317396917](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51317396917) — PostgreSQL 16 PASS and PostgreSQL 17 PASS.
- W-3.1 Tenant control-plane PostgreSQL integration: [51317396822](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51317396822) — PostgreSQL 16 PASS and PostgreSQL 17 PASS.
- Transactional Core security drift-check: [51317396860](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51317396860) — PostgreSQL 16 PASS and PostgreSQL 17 PASS.

**Disposition:** W-4.9 implementation and its defined disposable-PostgreSQL acceptance suite are verified on the stated code HEAD. This does not mean commercial rules are fully implemented or accepted, does not certify production readiness, and does not authorize publication of real plans or activation of payments. The catalog remains empty until owner-approved values and approval evidence are supplied. No staging/production migration, credentials, deployment, payment provider, checkout, charge, webhook, refund, or payment activation was performed.

**Next security/design gate before commercial API routes:** the current `OwnerApproval` service input carries approver identity, timestamp and reference as caller-supplied values. The database enforces completeness and distinct approver/publisher identities, but does not independently prove that the approval reference was issued through a controlled owner-approval process. This must be replaced with a durable, one-time, action- and terms-bound approval evidence record before exposing publication or subscription activation through HTTP routes.

## W-4.10 — Independent one-time commercial owner approval evidence

- Added `saas_commercial_owner_approvals`, binding action, target and canonical commercial terms digest to owner/issuer identity evidence and expiry.
- Evidence is immutable and retained; it permits only one-way `issued -> consumed` or `issued -> revoked` transitions.
- `publishPlanVersion` and `activateTenantSubscription` now require a persisted evidence UUID, recompute terms digest from locked database rows and consume evidence in the same transaction as the commercial mutation.
- Database triggers independently require matching consumed evidence for plan publication and subscription activation.
- Added Post-Deploy issuance CLI `web/scripts/issue-commercial-owner-approval.mjs`; requires an active Platform Operator issuer, separate owner/issuer identities, identity-evidence reference, exact terms file, expiry, expected DB and explicit confirmation.
- Human owner approval and identity remain independently verified out of band. The CLI records, but does not authenticate, the human approval.
- PG16/PG17 tests added for wrong-terms rejection and atomic one-time consumption. CI pending for the new HEAD.

**Not enabled:** no API routes expose publication/activation; no plan catalog entries seeded; no prices/quotas inferred; no payment provider or live payment flow; no staging/production migrations, credentials, deployment or issuance of real owner approvals.

<!-- CI rerun trigger for W-4.10 final code HEAD: 2026-12-23; no operational action authorized. -->

### W-4.10 acceptance result — 2026-12-23

**Code-bearing test HEAD:** `6212a1f2d307728464923f9d414a4e2101200afc`.

- Dedicated W-4 TC/TX PostgreSQL acceptance: [run 51327800275](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51327800275) — completed SUCCESS on the exact code-bearing HEAD; PG16 and PG17 both passed.
- The run completed the canonical TC package validation, CLI syntax check, Platform Operator/TAC unit tests, TC migrations on disposable PostgreSQL, Greenfield Tenant lifecycle integration, W-4.9 commercial runtime integration, and TAC/TX/RLS/W-3 identity bridge integration.
- The commercial runtime integration now exercises owner evidence issuance guard, issuer/executor separation, self-approval denial, terms-digest/snapshot mismatch denial, one-time consumption, and successful publication/subscription activation.
- The broader PR CI, W-0.1, W-3.1 PG17 and security drift-check runs were triggered on the same PR head and remained queued/in progress at this status update; do not treat them as accepted until their own conclusions are successful. W-3.1 PG16 completed success.
- The earlier run on parent SHA `519b4a9` exposed one stale test assertion from the former caller-supplied approval interface. That assertion was removed; the final code-bearing HEAD `6212a1f` passed W-4 PG16/PG17.

Runbook: [COMMERCIAL_OWNER_APPROVAL_POST_DEPLOY_RUNBOOK.md](./COMMERCIAL_OWNER_APPROVAL_POST_DEPLOY_RUNBOOK.md).

**Scope remains restricted:** no owner approval record was issued against a real database; no plan values seeded/published; no payment provider, checkout, webhook, charge or refund enabled; no staging/production migration, credential, deployment or cutover. PR #127 remains Draft and unmerged.

## W-4.11–W-4.14 — implementation block (2026-12-23)

- Synced owner decisions 25–28 from `main` into this working branch before implementation; the approved source documents are now present alongside 06, 13 and 16.
- W-4.11: added Tenant quota transaction helper, strict fail-closed evaluation and integration registry schema. It counts from Tenant-scoped sources and requires a current active subscription plus published-plan owner evidence. No quota numbers were invented. Route-wide enforcement is not complete.
- W-4.12: added AI credit lot/ledger/reservation/user-limit schema and pure policy contract for expiry order, admission, settlement and warnings. Provider-specific credit conversion and runtime stopping/settlement are not enabled because cost conversion, rounding and detailed stop semantics remain unresolved.
- W-4.13: added RBAC/ABAC schema and explicit permission/scope evaluator. No role assignments or permission grants are seeded; W-3 guards remain authoritative.
- W-4.14: added fail-closed route-integration gate. No SaaS business route was wired to TM because approved mappings, target rows, deployment TAC and environment migration authorization are still absent.
- Tests added for quota arithmetic, AI credit rules, permission/scope evaluation, route gate, and PostgreSQL schema/immutability on disposable CI.
- This block does not publish tariffs, seed commercial values, activate payments, issue AI credits, or authorize staging/production operations.

## Current verification refresh — 2026-12-25 (authoritative for HEAD)

**Verified branch HEAD:** `afb41055a7deddccf39488ba9a7103ddb39fe67b`  
**PR:** [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) — open, Draft, unmerged.  
**Working branch:** `saas/w4-product-foundation`.

The PostgreSQL append-only integration-test correction is accepted on the exact HEAD above:

- W-4 TC/TX PostgreSQL acceptance, push run [51743562047](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743562047): PostgreSQL 16 PASS and PostgreSQL 17 PASS.
- W-4 TC/TX PostgreSQL acceptance, PR run [51743566307](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566307): PostgreSQL 16 PASS and PostgreSQL 17 PASS.
- General CI [51743566221](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566221): SUCCESS.
- W-0.1 migrations [51743566382](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566382): SUCCESS.
- Transactional Core security drift-check [51743566282](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566282): SUCCESS.
- W-2.1.1a provisioning adapter matrix [51743566271](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566271) and W-2.1.1b provisioning tool matrix [51743566275](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566275): SUCCESS.
- W-2.1.1d/e TAC-09 static acceptance [51743566337](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566337): SUCCESS.
- OFQ-1 external audit provider recovery, Phase 0 trust/execution gate, FOUND ACK recovery, cursor orchestration/recovery and authenticated audit cursor contract workflows [51743566325](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566325), [51743566239](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566239), [51743566290](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566290), [51743566230](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566230), [51743566288](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566288), [51743566440](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566440): all SUCCESS.
- UI audit [51743566394](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51743566394): SKIPPED by the configured `saas/**` path exclusion; this is not UI acceptance evidence.

### Test correction detail

The integration test now expects:
- `P0001` for direct privileged UPDATE/DELETE attempts against the append-only AI ledger and for User deletion that would invoke `ON DELETE SET NULL` on the ledger.
- `23503` for Workspace/Tenant parent deletion where independent restrictive foreign keys (including existing operation references) prevent deletion before a ledger cascade can occur.

The test retains its post-attempt persistence assertion. It no longer incorrectly attributes Workspace/Tenant deletion rejection to the ledger trigger. No production schema or runtime behavior was changed by this correction.

### Current implementation boundary

- W-4.16 raw provider usage observation and W-4 credit-lot reserve/settle mechanics have dedicated tests, including disposable PostgreSQL acceptance. They are **not** the canonical TC provider accounting path and are not wired across all provider execution routes.
- W-4.17 product-block foundations and runtime APIs exist, but the documented deferred items remain open: durable per-user CRM tool grants, safe URL/sync ingestion, Support notification/SLA/uptime workers, any remaining import recovery edge cases, and Commercial provider/webhook/invoice/refund automation.
- The canonical accounting recommendation remains conditional. No provider route may be switched to TC, no dual-write may be introduced, and no token-to-credit conversion or unknown-estimate policy may be invented.
- External gates remain outstanding: real sanitized identity package and signed mappings/role crosswalk, environment-specific TC-W4-001 approval, runtime role/DSN/TAC provisioning, route allowlist, and owner-approved OQ-03-1/OAD-08/OAD-10 commercial rules.
- No staging/production DDL, credentials, deployment, enrollment/cutover, live payment, or critical OFQ-1 operation was performed.

**Disposition:** the code and tests on this HEAD pass the applicable non-UI CI workflows listed above. This does not certify complete W-4 production readiness or authorize rollout. PR #127 remains Draft/open/unmerged; `main` is unchanged.

## UI handoff — Commercial product-block GET authorization contract (2026-12-25)

**Contract changed:** `GET /api/saas/product-blocks/commercial`.

- Tenant Admin receives the full Tenant-scoped Commercial projection, including financial lifecycle records and Tenant-wide legal acceptance records.
- A Tenant member receives published legal documents, effective commercial terms, and only that member's own legal acceptance records.
- For Tenant members, financial response arrays remain present for backward-compatible response shape but are empty; financial records are not queried for that role.
- The runtime role `tenant_billing` is not granted access by this change because its identity/role crosswalk is not yet established.
- Mutation authorization is unchanged. No database schema, response key, payment-provider behavior, or UI source was changed.
- Contract specification: `docs/waves/w-4-saas-product-foundation/W4_17_RUNTIME_API_BLOCKS_11_14.md`.

**Required UI handoff notice:**

> [ДЛЯ РОЛИ UI]: изменён контракт доступа GET /api/saas/product-blocks/commercial: финансовые поля доступны только Tenant Admin, участник получает опубликованные документы и собственные подтверждения; после слияния в main потребуется адаптация.

This is a documentation handoff only. UI implementation remains outside CORE scope and should be handled after the branch is merged into `main`. PR #127 remains Draft and unmerged; no merge or readiness transition is authorized.


## Verification refresh — Commercial GET authorization handoff (2026-12-25)

**Verified HEAD:** `d2e297b1892124c6d23482333f217fac4dc3d401`.

The exact HEAD above completed the following GitHub Actions workflows successfully:
- W-4 TC/TX PostgreSQL push run [51745432267](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745432267) — PASS.
- W-4 TC/TX PostgreSQL PR run [51745439662](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439662) — PASS (PG16/PG17 matrix).
- General CI [51745439679](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439679) — SUCCESS.
- W-0.1 migrations [51745439721](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439721) — SUCCESS.
- Transactional Core security drift-check [51745439580](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439580) — SUCCESS.
- W-2.1.1a adapter matrix [51745439661](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439661), W-2.1.1b tool matrix [51745439649](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439649), and W-2.1.1d/e TAC-09 static acceptance [51745439655](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439655) — SUCCESS.
- Related OFQ-1 contract workflows [51745439657](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439657), [51745439630](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439630), [51745439646](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439646), [51745439697](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439697), [51745439709](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439709), [51745439632](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439632) — SUCCESS.
- UI audit [51745439663](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51745439663) — SKIPPED by the configured `saas/**` exclusion; not UI acceptance evidence.

This refresh verifies the Commercial GET contract fix and the documentation handoff on the stated HEAD. It does not certify complete W-4 production readiness or authorize rollout. PR #127 remains Draft/open/unmerged; `main` is unchanged.

## Next CORE audit finding — AI product-block read projection (2026-12-25)

At the time of this checkpoint, the AI assistant-version GET projection was Tenant-wide for all members. This finding was subsequently resolved on this branch: Tenant Admin retains the full Tenant-scoped projection, while a regular member receives versions only for assistants whose `owner_user_id` matches the authenticated actor. The response key and row shape remain unchanged; non-owned version rows are omitted. The route also checks assistant ownership before a non-admin can create a new version.

Regression coverage is present in `web/tests/saas-product-blocks-ai-route.test.ts` for the member owner-only SQL predicate and Tenant Admin full projection. The original finding is closed for assistant-version rows. A subsequent follow-up narrowed assistant metadata to active assistants plus the actor's own non-active assistants, and knowledge-source metadata to active sources allowed for that actor. This does not close the separate CRM grant / per-operation authorization deferral.


## UI handoff — onboarding authorization boundary (2026-12-25)

[ДЛЯ РОЛИ UI]: изменён контракт доступа GET /api/saas/product-blocks/onboarding и POST create_run/create_import в ветке saas/w4-product-foundation, после её слияния в main потребуется адаптация.

Изменение относится к `GET /api/saas/product-blocks/onboarding`: Tenant Admin получает Tenant-scoped `runs` и `importJobs`, обычный Tenant member получает те же ключи с пустыми массивами без выполнения Tenant-wide запросов. В `POST` действия `create_run` и `create_import` теперь доступны только Tenant Admin; member получает `403 Forbidden` до любых записей в БД. Контракт и регрессионные тесты находятся в ветке `saas/w4-product-foundation`. Проверки CI для текущего HEAD на момент фиксации ещё выполняются; успешное прохождение не заявляется.


## CORE audit finding and UI handoff — Support SLA policy GET (2026-12-25)

**Contract changed:** `GET /api/saas/product-blocks/support`.

- Tenant Admin continues to receive the full applicable `slaPolicies` projection.
- A Tenant member receives the same `slaPolicies` key with an empty array.
- The member's own ticket records still include computed SLA dates/breach state; policy loading is scoped to the plan codes of that member's visible tickets. Internal escalation-role targets are suppressed from member ticket projections.
- Ticket visibility and ticket-event scoping remain unchanged. No schema or response-key change was made.

[ДЛЯ РОЛИ UI]: изменён контракт доступа GET /api/saas/product-blocks/support: поле slaPolicies доступно только Tenant Admin; участник получает пустой массив, при этом SLA по собственным тикетам продолжает рассчитываться; после слияния в main потребуется адаптация.

The UI handoff is documentation-only. CORE does not change UI source. Route regression coverage is included in the W-4 PostgreSQL workflow; acceptance remains pending until CI completes on the resulting code/test commit.


## CORE audit checkpoint — CRM grants / RBAC-ABAC (2026-12-25)

Reviewed the current W-4.13 permission evaluator and W-4.17 AI product-block integration boundary.

- `web/lib/server/saas/permissions.ts` is a pure evaluator only; it is not a persistent grant registry and is not currently an operation-level CRM authorization adapter.
- Assistant `crmPermissions` are stored references, not executable grants.
- The evaluator's input does not carry a Tenant ID. Future consumers must load grants through a Tenant-scoped, fail-closed resolver before evaluating `own` / `team` / `org` scope. The evaluator alone must not be treated as Tenant isolation.
- No inferred role permissions or default grants are allowed. No CRM tool execution is enabled through this path.

**Decision:** retain the existing explicit deferral. Do not invent grant rows, role mappings, team membership semantics or permission names. Before implementation, require an approved identity/role crosswalk, durable per-user grant lifecycle (issue/approve/revoke/expiry), Tenant-bound resolver, operation catalogue, audit trail and negative authorization tests. No API/UI contract or runtime code changed in this checkpoint.


## CORE security correction — Commercial legal acceptance (2026-12-25)

The schema has a unique constraint on `(tenant_id, document_version_id)`, so legal acceptance is Tenant-level rather than per-member. The previous POST path allowed any member to attempt acceptance and returned the pre-existing row after a uniqueness conflict, regardless of signer.

Correction on this branch:
- `accept_legal_document` is Tenant Admin-only; members receive 403 before document lookup or database writes.
- New insert returns the inserted row's public projection only (no signer identity).
- Same-admin retries return 200 with the same acceptance projection.
- If a different Tenant Admin already accepted that document version, the route returns 409 and does not disclose the existing acceptance ID, timestamp or signer.
- The GET projection remains unchanged: Tenant Admin sees Tenant-wide acceptances; a member sees only any row attributed to that member.

[ДЛЯ РОЛИ UI]: изменён контракт POST /api/saas/product-blocks/commercial action accept_legal_document: подтверждать юридические документы может только Tenant Admin; обычный участник получает 403; повторное подтверждение тем же администратором идемпотентно, а запись другого администратора не раскрывается; после слияния в main потребуется адаптация.

No schema change was needed. Regression coverage is in `web/tests/saas-product-blocks-commercial-route.test.ts`; CI acceptance is pending for the resulting code/test HEAD.


## Verification refresh — latest security corrections (2026-12-25)

**Verified PR head:** `afd87f53a707ce317b193a0104180d9d37a75639` on `saas/w4-product-foundation`.

The following GitHub Actions workflows completed successfully for this exact PR head:
- W-4 TC/TX PostgreSQL acceptance (PG16/PG17): run [51752058885](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51752058885) — SUCCESS.
- General CI: run [51752058852](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51752058852) — SUCCESS.
- W-0.1 migrations (PG16/PG17): run [51752058931](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51752058931) — SUCCESS.
- Transactional Core security drift-check: run [51752059016](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51752059016) — SUCCESS.
- Related OFQ-1 and W-2.1.1 contract/acceptance workflows — SUCCESS.
- UI audit [51752059053](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51752059053) — SKIPPED by the configured `saas/**` path filter; this is not UI acceptance evidence.

This CI refresh includes the Commercial legal-acceptance authorization correction and its regression tests, as well as the earlier Commercial, AI assistant-version, Onboarding and Support read-boundary changes. It supersedes earlier statements in this document that CI was still pending for those commits. It does not certify full W-4 production readiness, authorize shared-environment DDL, or approve merge/deployment. PR #127 remains Draft/open/unmerged; `main` is unchanged.


## CORE security correction — Commercial terms acceptance (2026-12-25)

The schema has a unique constraint on `(tenant_id, terms_version_id)`, but the previous `accept_commercial_terms` action allowed any Tenant member to attempt acceptance and returned the existing acceptance row after a uniqueness conflict without checking the signer.

Correction on this branch:
- Only Tenant Admin may accept Tenant commercial terms; members receive 403 before terms lookup or database access.
- New insert returns only `id`, `accepted_at` and `accepted_sha256`; signer identity is never returned.
- Same-admin retries are idempotent (200).
- If another Tenant Admin already accepted the same version, the route returns 409 without disclosing the existing acceptance ID, timestamp or signer.
- No schema or response-key change.

Regression coverage adds four cases to `web/tests/saas-product-blocks-commercial-route.test.ts`: member denial before DB access, safe insert projection, cross-admin conflict without disclosure, and same-admin replay.

[ДЛЯ РОЛИ UI]: изменён контракт POST /api/saas/product-blocks/commercial action accept_commercial_terms: подтверждать коммерческие условия может только Tenant Admin; обычный участник получает 403; повторное подтверждение тем же администратором идемпотентно, а запись другого администратора не раскрывается; после слияния в main потребуется адаптация.

CI для code/test commits ожидает завершения на новом HEAD; успешное прохождение пока не заявляется.


## CORE security correction — AI metadata GET boundary (2026-12-25)

Follow-up audit found that regular Tenant members could still receive metadata for every assistant, including drafts/disabled assistants they did not own, and metadata for non-active knowledge sources. This was broader than the intended member projection.

Correction:
- Tenant Admin retains the full Tenant-scoped assistant and knowledge-source metadata.
- Regular members see active assistants plus any assistants they own (including their own non-active drafts).
- Regular members see only active knowledge sources that satisfy the existing user and active-assistant allowlists.
- Assistant-version rows remain owner-only for members.
- Response keys and row shapes are unchanged; no schema change.

Regression tests extend `web/tests/saas-product-blocks-ai-route.test.ts` to assert the member/admin SQL predicates and bindings.

[ДЛЯ РОЛИ UI]: изменён контракт доступа GET /api/saas/product-blocks/ai: участник видит только активных ассистентов и собственные неактивные ассистенты, а также только активные доступные ему источники знаний; Tenant Admin сохраняет полный Tenant-scoped список; после слияния в main потребуется адаптация.

CI для новых code/test commits ожидает завершения; успешное прохождение пока не заявляется.


## UI handoff consolidation — CORE authorization boundaries (2026-12-25)

This section consolidates the API behavior changes that the UI role must account for after PR #127 is merged. It does not authorize UI implementation in this CORE branch.

- GET /api/saas/product-blocks/commercial: Tenant Admin receives the Tenant-wide financial projection; a regular member receives published legal/commercial information and own acceptance data, while financial collections remain empty.
- POST /api/saas/product-blocks/commercial: accept_legal_document and accept_commercial_terms are Tenant Admin-only. Same-administrator retries are idempotent; another administrator's existing acceptance is not disclosed.
- GET /api/saas/product-blocks/ai: members see active assistants plus their own non-active assistants, only active knowledge sources allowed to them, and only versions of assistants they own. Tenant Admin retains the full Tenant-scoped projection.
- GET /api/saas/product-blocks/onboarding: regular members receive the existing response keys with empty runs/importJobs arrays; detailed import-row inspection is Tenant Admin-only.
- POST /api/saas/product-blocks/onboarding: create_run and create_import are Tenant Admin-only; members receive 403.
- GET /api/saas/product-blocks/support: slaPolicies is Tenant Admin-only; members receive an empty array while SLA projections for their own tickets remain available. Member escalationRoles remain empty.
- Commercial invoice, payment-attempt, cancellation and refund-request creation, as well as Commercial PATCH lifecycle/refund-decision actions, are Tenant Admin-only. Provider execution, invoice issuance/fiscalization and retry automation remain disabled; no Finance-role UI is implied.

[ДЛЯ РОЛИ UI]: актуализированы контракты GET/POST/PATCH блоков commercial, ai, onboarding и support в ветке saas/w4-product-foundation; после её слияния в main потребуется адаптация интерфейса и состояний доступа согласно пунктам выше. Не предполагать наличие Finance-роли, автоматического проведения платежей/возвратов или включённой выдачи счетов.


## CORE audit checkpoint — Support operations and AI usage accounting wiring (2026-12-25)

### Support API boundary

The Support product block is implemented inside `web/app/api/saas/product-blocks/[block]/route.ts`; a separate `web/app/api/support` route directory is not present on this branch. The current block exposes Tenant-scoped ticket reads and ticket events, public incident/status reads, per-user notification subscription/in-app notification reads, and SLA projections for visible tickets.

- Ticket visibility is Tenant Admin-wide; a regular member sees only tickets where `requester_user_id` is the current actor. Ticket events are fetched only for the already-visible ticket IDs.
- SLA policy rows are returned only to Tenant Admin. Members receive an empty `slaPolicies` array while their own ticket SLA projection remains computed; internal escalation-role targets are suppressed for members.
- Support mutation actions currently include `transition_ticket`, `toggle_notification_subscription`, `assign_ticket`, `set_priority`, `record_first_response`, and `add_comment`.
- Ticket transition, assignment, priority and first-response recording are Tenant Admin-only. Assignment validates that the assignee is an active member of the same Tenant. These changes append ticket events transactionally.
- A member may add a comment only to a ticket they requested; Tenant Admin may comment on any Tenant ticket. Notification-subscription updates are limited to the actor's own `recipient_ref` unless Tenant Admin.
- Notification subscription state is persisted, but the response explicitly reports `dispatchEnabled:false`; no notification dispatch worker is thereby established. Business-calendar SLA calculation is deferred when a business calendar is configured.

**Disposition:** the Support ticket API is not merely a GET-only placeholder; core administrative lifecycle and requester comment operations exist. It is still not a complete operational support service: automated notification dispatch and business-calendar SLA evaluation remain disabled/deferred. No new Support endpoint or response contract was changed in this audit.

### AI provider usage and credit accounting boundary

- `ai-credit-runtime.ts` contains transactional credit-lot issuance, reservation, settlement and release primitives. These functions are accounting building blocks; their presence alone does not establish integration with provider execution.
- `ai-provider-usage-runtime.ts` validates and persists tenant-scoped raw provider usage. It deliberately records `creditConversion: "not_configured"` and does not debit credits because no owner-approved token-to-credit conversion exists.
- The inspected STT route `web/app/api/ai/transcribe/route.ts` calls `recordAiProviderUsage` for confirmed character usage and records an unknown outcome when the provider result is ambiguous. Persistence failures are logged and do not replace the STT response/error.
- The inspected common LLM path `web/lib/server/ai/reply.ts` calls `runGateway`, but does not reserve or settle SaaS AI credits and does not call the raw usage recorder in this path. Its callers include `/api/ai/reply` and document summary; these inspected route handlers do not add SaaS credit reservation/settlement.
- Therefore W-4.12 credit primitives and W-4.16 raw usage observability must not be represented as end-to-end metering or billing for every LLM/STT operation. No token-to-credit rate, unknown-estimate policy, dual-write, or canonical TC accounting route is authorized by this audit.

**Disposition:** partial usage observability exists for STT; complete provider-to-reservation-to-settlement wiring is not established. Monetized AI execution remains deferred until the canonical accounting authority and owner rules are approved. No provider route behavior, API contract, schema, or production/staging configuration was changed.



## CORE audit checkpoint — AI knowledge ingestion / URL and sync safety (2026-12-25)

### Implemented boundary

The AI Product Block currently supports Tenant Admin-only source registration and document indexing.

- `create_knowledge_source` accepts `file`, `document`, `url`, and `sync`. New records start in `pending`; the response explicitly sets `remoteSyncEnabled:false`. `ingestionEnabled` is true only for `file` and `document`.
- URL registration validates parseability, HTTPS scheme, and absence of embedded username/password. It does not fetch the URL. No DNS/IP destination validation (loopback, private, link-local, metadata ranges), redirect policy, egress proxy, response-size cap, or content-type policy is implemented here. Because this route does not perform remote fetch and remote sync is disabled, this is a pre-enablement security requirement, not a currently demonstrated SSRF exploit.
- `sync` sources can be registered but there is no active synchronization worker/operation in this Product Block. They remain pending; do not present them as synchronized sources.
- `index_knowledge_document` is Tenant Admin-only. It accepts only enabled `file`/`document` sources, obtains the blob through the current Workspace store context, checks SHA-256 and extractable text, then writes a Tenant-scoped document version with the current Workspace ID. The source row is locked during version insertion; repeated identical digest is idempotent.
- Source lookup and document writes are scoped by `tenant_id`; assistant execution later rechecks source access, approved Tenant↔Workspace mapping, current member Workspace scope, blob digest, and extractable text before using indexed content.
- The inspected AI route test file covers GET assistant/source/version read authorization. It does not exercise the POST ingestion branches, including source registration, URL validation, source-kind restrictions, digest mismatch, missing blob, or cross-Tenant source IDs. Add dedicated POST tests before expanding ingestion capabilities.

### Security disposition / required gates before remote ingestion

1. Keep remote URL fetch and sync disabled until a dedicated ingestion service exists.
2. Before any outbound fetch: resolve and validate every A/AAAA result; reject loopback, private, link-local, multicast, reserved and cloud metadata destinations; revalidate after every redirect; pin the validated destination to prevent DNS rebinding; enforce HTTPS, strict redirect count, connection/read timeouts, response byte limits, MIME allowlist, and egress network policy.
3. Do not let arbitrary `sourceRef` or `storageRef` select a cross-Tenant or cross-Workspace object. Keep blob access under server-derived Workspace context and add explicit authorization tests for this invariant.
4. Add POST route tests for Tenant Admin/member boundaries, URL parsing and credential rejection, unsupported URL/sync indexing, Tenant-scoped source lookup, current-Workspace blob access, digest mismatch, extraction failure, idempotent reindex, and disabled-source rejection.
5. Keep remote sync state and last-sync timestamps truthful; do not mark a URL/sync source active until a verified ingestion job has completed and its indexed content is durably stored.

**Disposition:** local file/document indexing is implemented with Tenant/Workspace checks and digest verification. URL ingestion and remote sync are registration-only placeholders. No SSRF-capable fetch path was found in the inspected Product Block. This audit changed documentation only; no runtime, API contract, schema, or configuration was modified.



## CORE audit checkpoint — AI execution authorization (2026-12-25)

- `POST /api/ai/reply` is protected by `guardTenantApi`; SaaS assistant resolution is bound to the server-derived Tenant/user context and current assistant version. Knowledge-source authorization and Workspace/blob integrity are rechecked before prompt assembly.
- SaaS assistant execution does not activate the legacy booking tool. Preferred provider/model selection is constrained to configured Tenant gateway profiles.
- Gaps: only `maxInputChars`, `maxImages`, and `maxAttachments` are enforced from `assistantLimits`; `taskRules.maxCostMinor` and `quality` are not enforced; matching task rules are optional. `crmPermissions` remain references, not executable grants; no CRM tool operation was found in this AI reply path. These must not be represented as active CRM authorization/automation.
- The AI route test currently covers GET assistant/source/version projections, not POST execution authorization or task/limit enforcement. Add POST/integration coverage before expanding capabilities.
- End-to-end SaaS AI credit reservation/settlement remains absent; monetized provider execution and hard cost enforcement remain deferred.
- No runtime/API/schema/UI changes were made. See the detailed gates in `W4_17_RUNTIME_API_BLOCKS_11_14.md`.


### Legacy channel execution bypass found

- Mail AI (`/api/mail/[id]/ai`) and Telegram AI (`/api/telegram/[id]/ai`) are authenticated with `guardTenantApi` and load records in the current Workspace, but call `createAiProvider(...).complete()` directly instead of `runGateway`.
- These calls bypass common gateway quotas, profile routing/fallback, PII scrubbing, trace/usage persistence and SaaS credit reservation/settlement. This is a provider-cost/accounting and PII-policy consistency gap; it is not evidence of anonymous access.
- Do not claim all LLM paths are covered by W-4 metering. Before enabling monetized AI, route these channel paths through an approved common execution wrapper and add integration tests. No runtime change was made.


### AI provider call-site inventory update

- Common gateway paths confirmed: assistant/chat replies, document summary, and Telegram webhook/polling auto-reply use `aiReply` → `runGateway`.
- Direct provider paths confirmed: Mail AI, Telegram interactive AI, STT transcription, and the admin-only AI connectivity ping. STT persists raw usage outcomes but has no common gateway quota/PII/credit settlement; connectivity ping is real provider traffic outside common usage accounting.
- Configuration/status routes do not execute providers. No additional production direct LLM completion site was identified in the reviewed call-site inventory beyond the already documented Mail/Telegram routes and explicit admin ping.
- Existing TC AI usage reference v1.0.1 already schedules Mail, Telegram and STT centralization for W-8; this audit confirms that follow-up is still pending on W-4. Keep AI ping as an explicit diagnostic exception or separately account for it.
- No new anonymous or cross-Tenant finding was established. No runtime/API/schema/UI changes made.


### CORE checkpoint — AI accounting authority and provider retry semantics (2026-12-25)

- Confirmed the distinction between TC `app.usage_reservations/app.ai_usage_ledger` (token accounting) and W-4 `saas_ai_credit_*` (credit-lot accounting). The latter now has disposable PG16/PG17 acceptance, but remains a separate W-3-store implementation and is not connected to provider execution or TC. Do not dual-write or infer token-to-credit conversion.
- OAD-03 is accepted at architecture level; canonical runtime selection, numeric plan seed (OQ-03-1), overage (OAD-08) and payment/refund lifecycle (OAD-10) remain separate gates. The canonical-TC recommendation is not an owner-approved cutover.
- Additional pre-integration issue: W-4 reservation idempotent replay does not bind/compare `periodKey`, although that key determines the period usage snapshot at first admission. Bind period identity into the reservation contract before any provider adapter uses this runtime.
- `runGateway` can retry primary (up to 3 attempts) and fallback (up to 2). An ambiguous attempt followed by a successful retry is not recorded as a separate unknown provider attempt; raw-usage idempotency is per operation/provider/model/fallback, not per attempt. Telemetry cannot settle or reconcile this ambiguity.
- Workspace usage JSON counters, Tenant raw provider usage rows, W-4 credit ledger and TC token ledger remain separate accounting/observability surfaces.
- **Disposition: monetized SaaS AI BLOCKED.** No runtime/API/schema/tariff/provider/payment changes. Detailed findings and required gates are in `W4_17_RUNTIME_API_BLOCKS_11_14.md`.

**CI on the reviewed source-code head before these documentation-only commits (069971fa10d5e88c1a91da507392b8e124b48069):** general CI run [51757110454](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51757110454) — success; W-4 TC/TX PostgreSQL PG16/PG17 acceptance run [51757110473](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51757110473) — success; W-0.1 migrations [51757110503](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51757110503) and Transaction Core security drift-check [51757110458](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51757110458) — success. UI audit [51757110479](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51757110479) was skipped by design and is not UI acceptance evidence.


### CORE checkpoint — TC ledger / operation ID / RLS-FK integrity (2026-12-25)

- **Append-only:** `aiws_app` cannot UPDATE/DELETE `ai_usage_ledger` (42501); DB trigger rejects UPDATE/DELETE even from the privileged disposable test connection (P0001). Reservation delete is blocked by composite FK RESTRICT; user SET NULL is rejected by append-only trigger. Strong for ordinary DML, not a defense against DBA/migrator-controlled DDL or superuser bypass.
- **Uniqueness:** `usage_reservations.ai_operation_id` is globally UNIQUE. TC `operations.operation_id` is a separate UUID PK, but no FK bridges it to reservation AI ID. Ledger AI ID has only tuple uniqueness `(ai_operation_id,direction,source_operation_id)`, not global uniqueness or a TC-operation FK.
- **P1 integrity gap:** ledger `reservation_id` is nullable; when present, FK/trigger check Tenant and Workspace, but `fn_ledger_reservation_scope()` does not compare the ledger AI operation ID to the reservation AI operation ID. Thus DB does not guarantee every customer charge row is backed by the matching reservation. Existing integration test covers only matching positive path; negative cases are missing.
- **RLS/FK:** FORCE RLS is generated for all app tables; ledger and reservations inherit Tenant+Workspace membership policy. Runtime role is non-superuser/NOBYPASSRLS; helper BYPASSRLS is NOLOGIN and SELECT-only for ledger analytics. Cross-Tenant RLS test covers controls/outbox, not ledger directly. Composite Tenant/Workspace FKs and active-member user trigger provide real scope checks for non-NULL references.
- **Disposition:** append-only runtime DML PASS; global reservation ID uniqueness PASS; end-to-end TC operation → reservation → ledger binding NOT ENFORCED; strict reservation-backed customer charge NOT ENFORCED; ledger-specific cross-Tenant negative test missing. Monetized AI remains BLOCKED. No runtime/API/schema changes. Detailed closure plan is in `W4_17_RUNTIME_API_BLOCKS_11_14.md`.


### CORE implementation — TC-W4-002 AI operation identity bridge (2026-12-25)

- Added disposable-only additive extension `infra/txcore/w4/TC-W4-002-ai-usage-operation-integrity.sql`; immutable TC-0101..0108 and v1.5.1 reference DDL remain unchanged.
- Reservation and ledger now carry nullable TC operation IDs for backward-compatible historical rows. New charge rows must be reservation-backed and match Tenant, Workspace, AI operation ID and TC operation ID through composite FKs/checks.
- Linked reservation identity is immutable and requires the TC operation to be executing/committed. One reservation and one charge per TC operation are enforced by unique indexes.
- Added PG16/PG17 integration cases for missing/mismatched IDs, duplicate reservation/charge, cross-Tenant reservation scope, reservation identity mutation, registered-operation rejection and direct ledger RLS.
- Unreserved corrections/releases remain compatible; provider diagnostic probes are telemetry, not customer charge rows.
- **Validation pending:** W-4 PG16/PG17 workflow must pass both jobs. CHECK constraints remain NOT VALID for legacy preservation; FKs are validated. Extension is applied only in disposable CI, not shared/staging/production.
- No runtime/API/UI contract, provider path, tariff or live debit was changed.

## CORE checkpoint — AI reservation period identity (2026-12-25)

- Closed an idempotency gap in `reserveAiUsage()`: an existing `(tenant_id, operation_id)` reservation is now replayable only when its stored `period_key` exactly matches the incoming period, in addition to the existing user/category/estimate checks.
- Added nullable `period_key` to `saas_ai_usage_reservations` using additive `ADD COLUMN IF NOT EXISTS`; new reservations persist it. Existing rows are not backfilled or rewritten.
- Legacy rows with `period_key IS NULL` fail closed on replay with a reconciliation-required error. The runtime does not guess a period from `created_at`, nor create a replacement operation/reservation.
- Regression coverage added for matching replay, changed-period replay rejection, and legacy NULL-period rejection in unit and live-PostgreSQL integration tests.
- No API response shape, provider execution, token-to-credit conversion, tariff, live debit, staging/production DDL, or standard migration activation change. The additive SQL lives in `infra/saas/w4/W4-003-ai-reservation-period-identity.sql` and is applied only by the PG16/PG17 disposable acceptance workflow; `pg-migrations.ts` remains unchanged. The schema addition is deliberately excluded from the application startup schema initializer and is applied only to the workflow's disposable localhost PostgreSQL cluster; no production migration was executed.

## CORE checkpoint — AI settlement replay identity (2026-12-25)

- `settleAiUsage()` accepts an already-settled replay when `actual_credits` matches, even if the caller supplies a different `idempotencyKey`. Existing unit and PostgreSQL integration tests currently assert that behavior.
- Per-lot/overage ledger idempotency keys retain a prefixed form, but zero-credit settlements produce no ledger row; therefore a durable settlement identity must be stored independently and validated on replay. Legacy settled rows without that identity need explicit fail-closed/reconciliation treatment.
- Follow-up implementation is gated on an additive schema design and regression tests; no runtime behavior was changed in this checkpoint.
- W4-003 `period_key` is applied only by disposable PG16/PG17 CI. The application runtime must not be activated against a shared database until a separately approved migration plan applies the additive extension. No shared/staging/production DDL was performed.
- No API/UI contract, provider path, tariff, token-to-credit conversion or live debit changed. Monetized AI remains blocked.

## CORE checkpoint — AI settlement identity and release serialization (W4-004, 2026-12-25)

- Settlement replay now requires the original `idempotencyKey` and matching `actual_credits`; legacy settled rows without a key fail closed for reconciliation. The reservation stores the key so zero-credit settlements retain identity.
- Added additive nullable `settlement_idempotency_key` extension in `infra/saas/w4/W4-004-ai-settlement-idempotency.sql`; disposable PG16/PG17 workflow only, not the application startup migration registry.
- Settlement transition checks one-row finalization. Release takes the Tenant row lock shared with settlement; The disposable DB trigger also requires a key on every new reserved-to-settled transition; PG integration tests cover the concurrent release/settle race and the one-terminal-state invariant.
- Unknown estimates remain permitted as non-budgeted reservations; they are not hard pre-call spend protection. A policy decision and canonical accounting are still required before monetized provider execution.
- No API/UI/provider/tariff/conversion/live debit or shared-environment schema activation changed.


## CORE audit checkpoint — AI provider execution and monetization boundary (2026-12-25)

- Reviewed common LLM gateway and direct provider routes for Mail AI, Telegram AI, STT and administrative connectivity diagnostics.
- Assistant reply/document summary and Telegram automatic replies use `aiReply()` → `runGateway()`; the common gateway records raw Tenant usage where context exists but does not reserve/settle SaaS AI credits or connect to the TC canonical usage ledger.
- Mail AI and Telegram AI still call `provider.complete()` directly. They bypass common gateway policy and raw Tenant usage persistence.
- STT calls `provider.transcribe()` directly. It records confirmed character usage or an unknown outcome, but has no SaaS credit reservation/settlement, common gateway quota, or established pre-provider audio PII boundary.
- The admin-only AI connectivity check is diagnostic traffic, not ordinary billable end-user execution; keep its accounting classification separate.
- Gateway retryable timeout/network failures are ambiguous. The current gateway records an unknown raw-usage event after a provider retry sequence is exhausted; an ambiguous intermediate attempt followed by a successful retry on the same provider is not represented as its own durable attempt. Raw-usage idempotency is operation/provider/model/fallback-role scoped, not attempt scoped. It is observability, not a reconciliation ledger.
- `estimatedCredits: null` creates a reservation identity but reserves zero credits; it is not a hard pre-call budget.
- W4-003/W4-004 improve period and settlement identity in the W-4 credit primitives, but those primitives are not wired end-to-end to LLM, Mail, Telegram or STT execution. Raw usage conversion remains `not_configured`.
- **Monetized AI remains blocked** pending owner decisions on canonical ledger/cutover (OQ-03-1, OAD-08, OAD-10), token/character-to-credit conversion, estimate/unknown-outcome policy, provider idempotency guarantees and durable attempt reconciliation.
- Required gates: durable per-attempt identity; confirmed/unknown/reconciled states; Mail/Telegram shared execution boundary; explicit STT/audio privacy policy; separate diagnostic category; and integration coverage for reserve → attempts → settlement/reconciliation.
- Documentation-only audit checkpoint. No endpoint/API response, schema, runtime provider path, tariff, conversion, live debit, migration registry or UI was changed. No shared-environment DDL or production migration. No UI handoff required.


## CORE checkpoint — AI assistant execution identity boundary (2026-12-25)

- Closed a SaaS/legacy namespace fallback: UUID-shaped assistant references unresolved in the authenticated Tenant now fail closed with `forbidden` instead of being retried against the legacy Workspace agent store. Non-UUID legacy agent IDs keep their compatibility path.
- Existing runtime checks continue to enforce active assistant status and execution-time knowledge-source access (Tenant, status, allowlists, approved mapping, member Workspace, digest and extractable text).
- `assistantLimits` currently enforces only `maxInputChars`, `maxImages` and `maxAttachments`. Other keys and task-rule `maxCostMinor`/`quality` must not be presented as effective runtime ceilings.
- Added UUID/legacy namespace regression coverage. Full POST route/integration security matrix remains outstanding; no claim of complete Tenant isolation acceptance is made.
- No schema, provider, tariff, conversion, live debit or UI change; no shared-environment DDL. UI callers must not retry an unresolved SaaS UUID as a legacy ID.


## CORE checkpoint — AI assistant execution security tests (2026-12-25)

- Added a dedicated AI assistant execution security suite for POST authentication ordering, Tenant-bound assistant identity, missing Tenant context, inactive assistants, execution hard limits, knowledge-source Tenant/user/assistant ACLs, source active/indexed state, approved Workspace mapping, member Workspace boundary, blob digest and extractable text checks, task-rule provider/model forwarding, and Tenant-shared active assistant execution.
- UUID-shaped SaaS IDs that cannot be resolved in the authenticated Tenant fail closed; legacy non-UUID IDs retain compatibility. Active assistants are Tenant-shared for execution, while member configuration/version reads remain owner-scoped.
- `assistantLimits` runtime-enforced keys are exactly `maxInputChars`, `maxImages` and `maxAttachments`. Other numeric keys and task-rule `maxCostMinor`/`quality` are not effective limits.
- The new suite uses mocked runtime dependencies; a disposable PostgreSQL SaaS assistant execution fixture remains outstanding. Do not mark the entire security matrix production-accepted until that DB-level layer is added and CI passes on the current head.
- No API response/schema, UI, database schema, provider execution, tariff, conversion, live debit or shared-environment DDL changed. Monetized AI remains blocked.

 
## CORE checkpoint — PostgreSQL AI Assistant isolation and executable controls (2026-12-25)

- Added real PostgreSQL integration coverage to `web/tests/saas-foundation-postgres.integration.test.ts`, executed by the disposable PG16/PG17 acceptance workflow after the standard schema migrations. It creates two synthetic Tenants and verifies the production-shaped Tenant-bound assistant/version query returns the assistant only inside its owning Tenant.
- PostgreSQL composite foreign keys reject an assistant-version row that attempts to pair Tenant B with Tenant A's assistant UUID, and reject a knowledge-document row that pairs Tenant B with Tenant A's source UUID. Tenant-scoped source queries also return no cross-Tenant source. The fixture verifies persisted user and assistant allowlist JSON values. This is database/schema integration coverage; the runtime/service suite remains mocked and is not represented as a live end-to-end provider test.
- Tightened assistant definition validation: the only accepted execution limits are `maxInputChars`, `maxImages` and `maxAttachments`. The previous generic key validation accidentally rejected camelCase names used by the runtime and accepted unrelated numeric keys with no enforcement. The three supported keys now validate explicitly; unknown keys fail validation.
- Task-rule provider/model routing remains supported. `quality` and `maxCostMinor` are rejected on new assistant definitions because neither is enforced by the execution/billing system. Existing stored versions containing either field fail closed when that task is selected; duplicate task rules and invalid stored routing values also fail closed. No fictional cost ceiling or quality-selection behavior was added.
- Legacy stored assistant limit keys outside the three enforced keys fail closed at execution rather than being silently ignored. Zero remains a valid explicit limit.
- Updated contract and runtime regression tests cover the supported whitelist and fail-closed behavior. PG16/PG17 and overall CI must pass on the final commit before this checkpoint is considered accepted.
- UI handoff: the AI assistant definition editor must expose only the three enforced limit keys and provider/model task routing; it must not present `quality` or `maxCostMinor` as active controls. Existing values for these unsupported fields must be removed or clearly marked unavailable before saving a new version. No UI code was changed.
- No database schema, migration, API response shape, provider path, tariff, conversion, live debit or shared-environment DDL changed. Monetized AI remains blocked by canonical accounting and provider-attempt reconciliation gates.

 
## CORE checkpoint — AI assistant authorization race protection (2026-12-25)

- SaaS assistant execution now requires the PostgreSQL driver's transaction capability. It does not silently fall back to independent autocommit reads when transactional access is unavailable.
- The assistant row is locked with `FOR SHARE` while its active state and current version are resolved. Referenced knowledge-source rows are locked with `FOR SHARE` while status and user/assistant allowlists are checked. Approved Tenant↔Workspace mapping rows used by the referenced indexed documents are also locked with `FOR SHARE OF tw`.
- Locks remain held through indexed-document selection, Workspace-scope checks, Workspace-context blob reads, digest verification and text extraction. Concurrent changes that disable/revoke a source, change the assistant's current version, or revoke the approved Workspace mapping must wait until the in-flight authorized read finishes; later requests observe the new state. This intentionally serializes revocation against an already-started execution rather than claiming instantaneous cancellation of a provider call already authorized.
- Added a mocked runtime regression asserting the transaction and row-lock queries are used, plus a disposable PostgreSQL concurrency test: a source status update blocks behind an in-flight `FOR SHARE` authorization transaction and proceeds after commit.
- No endpoint/response shape, DB schema, migration, UI code, provider billing, tariffs or live debit changed. No shared-environment DDL.
- UI handoff: no additional UI change is required for this concurrency-hardening block. The previously documented editor contract remains in force: only `maxInputChars`, `maxImages`, `maxAttachments` and provider/model task routing are active; `quality` and `maxCostMinor` are not active controls.
- This checkpoint is not accepted until overall CI and both disposable PostgreSQL PG16/PG17 jobs pass on the final commit.

 
## CORE checkpoint — CRM permission references remain non-executable (2026-12-25)

- Corrected the SaaS assistant execution guard for CRM-class tasks (`crm_analysis`, `crm_enrichment`, `company_analytics`, `workflow_automation`). A non-empty `crmPermissions` reference list no longer passes merely because the Workspace role is not `viewer`; all actors fail closed with `forbidden` until a durable Tenant-scoped grant registry and operation-level authorization adapter exist.
- Added runtime regression coverage for both Tenant Admin-like and viewer contexts. No CRM data/tool was connected and no CRM mutation capability was introduced.
- UI handoff: the assistant editor must not represent `crmPermissions` references as active grants. CRM-class tasks configured with such references are currently unavailable at execution and return `forbidden`; present the capability as disabled/unavailable until a separate authorized CRM grant contract is delivered. Do not infer access from Workspace role labels.
- This is an execution-authorization behavior change, not a response-shape change. No database schema, API response shape, UI code, migration, tariff, conversion or live debit changed.
