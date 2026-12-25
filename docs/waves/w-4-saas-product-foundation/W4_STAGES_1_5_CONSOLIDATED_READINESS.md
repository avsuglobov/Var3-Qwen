# W-4 consolidated readiness — stages 1–5

**Working branch:** `saas/w4-product-foundation`  
**PR:** #127 (Draft; open; not merged)  
**Baseline HEAD:** `7fa521014f48a0f0e752fbc4aa2960f504f109a1`  
**Execution mode:** repository-only, synthetic acceptance and documentation. No staging/production access or operations.

This document consolidates the five authorized work stages. It does not convert missing external approvals or source data into assumed completion.

## Stage 1 — Baseline and architecture inventory

**Result: COMPLETE for repository evidence.**

- W-3.1 remains the first application authorization boundary.
- The TC Transaction Manager uses a separate `AIWS_TXCORE_DATABASE_URL` pool and a non-privileged `aiws_app` runtime role.
- Runtime remains disabled unless `AIWS_TXCORE_RUNTIME_ENABLED=true` and the schema, role, RLS and fence-policy gate passes.
- TC-0101..TC-0108 and additive TC-W4-001 remain separate from normal application migrations.
- Existing route inventory/gate confirms no SaaS route currently invokes `executeServerCommand`.

## Stage 2 — W-3 → TC identity bridge

**Result: IMPLEMENTATION PRESENT; synthetic negative coverage added in this block.**

- W-3 session and durable membership are re-resolved server-side before a TC context is produced.
- Request-body identity is not used.
- Actor, Tenant and Workspace identifiers must be UUID-compatible; arbitrary legacy TEXT identifiers are rejected rather than cast or guessed.
- W-3 and TC roles are not automatically translated or elevated.
- TC target rows and independent scoped memberships remain mandatory under TC RLS.
- Added focused tests for valid conversion, non-UUID actor/Tenant/Workspace rejection, invalid role rejection, Workspace-scope enforcement and canonical UUID enforcement.

**External dependency:** real identity and membership mappings still require the authorized sanitized source export and explicit owner approval. UUID syntax alone is not identity evidence.

## Stage 3 — TC-0201..TC-0205 data package

**Result: CANONICAL CONTRACT AND OFFLINE VALIDATORS PRESENT; REAL DATA INTAKE BLOCKED ON OWNER INPUT.**

- Canonical contract is `aiws.tc-data-package@1.0.0` (Option C).
- TC-0201 Tenant, TC-0202 Workspace, TC-0203 User, TC-0204 independent scoped memberships, TC-0205 relationship review.
- The offline validator and synthetic unit tests cover structure, references, scope roles, generation epochs, review states, default-workspace exclusion and approval evidence.
- Greenfield bootstrap is a separate empty package and cannot be used to fabricate customer mappings.
- No real sanitized export has been received, validated, approved or imported.

**Required external input:** immutable sanitized package via approved secure channel; Data Owner and Platform Owner approvals for the exact package digest and each effective mapping. No customer data belongs in Git, chat or CI artifacts.

## Stage 4 — TX-1/TX-2 and SaaS route integration gate

**Result: CORE ACCEPTANCE PRESENT; ROUTE CUTOVER NOT APPROVED.**

- TX-1/TX-2 implementation and disposable PostgreSQL integration cover idempotency, replay/conflict, rollback, concurrency, generation fencing, audit/outbox, unknown COMMIT acknowledgement and RLS.
- Dedicated PG16/PG17 acceptance uses ephemeral clusters and synthetic data.
- No pilot route is selected or wired. A route must have an approved target-table/read-write contract, owner-approved identities/memberships, route-specific authorization negatives and rollback/retry evidence.
- Billing, payments, AI consumption settlement, credential operations and critical OFQ-1 are excluded from pilot scope.

**External dependencies:** approved TC-W4-001 change plan for each named shared environment, runtime role/DSN and TAC key provisioning through controlled channels, and explicit route allowlist authorization.

## Stage 5 — Security, recovery and CI acceptance

**Result: TEST PLAN AND CI GATES PRESENT; FINAL RUNS REQUIRED AFTER THIS BLOCK'S COMMIT.**

Acceptance must run on the exact resulting branch HEAD:
- TypeScript typecheck and lint.
- All Vitest suites, including the restored PostgreSQL tenancy test and new identity bridge tests.
- Python TC-0201..TC-0205 validator and greenfield validator unittest suites.
- Main CI E2E security suite.
- W-0.1 PostgreSQL 16/17.
- W-4 TC/TX PostgreSQL 16/17.
- Applicable OFQ-1/TAC static and contract checks.

A skipped workflow is not a pass. A PostgreSQL matrix is accepted only when both versions complete successfully on the exact candidate SHA.

## Non-authorized actions and blockers

- No real export, owner mapping, role approval or production identity reconciliation was fabricated.
- No staging/production credentials, DDL, migrations, deployment, enrollment, shadow traffic, canary or cutover.
- No live payment or AI settlement activation.
- Critical OFQ-1 execution remains disabled until independent append-only/WORM audit and separately controlled execution-hold infrastructure are approved and verified.
- PR #127 remains Draft/open/unmerged; `main` is unchanged.

## Exit criteria for the next operational stage

The repository work can advance to route-design review only after the external data/approval package is complete, TC schema and runtime role are provisioned under an approved change plan, the TAC key is provisioned out-of-band, and an exact low-impact pilot route is explicitly approved. This document itself grants none of those permissions.


## Follow-up — external blocker clearance and controlled route admission

The next-stage coordination package is maintained in
[`W4_EXTERNAL_BLOCKER_CLEARANCE_AND_ROUTE_ADMISSION.md`](./W4_EXTERNAL_BLOCKER_CLEARANCE_AND_ROUTE_ADMISSION.md).
It contains the owner approval register, restricted data intake checklist,
environment-specific TC-W4-001 change-plan template, runtime provisioning gate,
route admission worksheet, ordered admission sequence and explicit stop conditions.

**Current decision remains HOLD:** no real sanitized package or signed owner
approvals have been received; TC-W4-001 is not authorized for a shared
environment; no SaaS route is selected or wired; no runtime enablement or
staging/production action is authorized.
