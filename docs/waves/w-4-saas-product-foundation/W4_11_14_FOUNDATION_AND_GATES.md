# W-4.11–W-4.14 — Foundation implementation and acceptance gates

**Branch:** `saas/w4-product-foundation`  
**Status:** architecture and persistence foundations implemented; runtime activation remains gated.

## W-4.11 — Resource quota foundation
- Added strict quota arithmetic and a PostgreSQL transaction helper that locks the active Tenant, counts Tenant-scoped workspaces, active memberships, CRM leads and registered active integrations, and evaluates only a current active subscription backed by a published plan and consumed owner evidence.
- The helper must be called inside the same transaction as the resource mutation. No default plan, fallback quota, or inferred numeric limit exists.
- Integration records have a Tenant-scoped registry. Legacy integration records are not automatically imported into it.
- **Not yet wired into every legacy resource creation route.** No CRM/integration route was selected for enforcement because their complete tenant-scoped read/write sets and approved TC mappings have not been established. Workspace/member mutation wiring remains part of route-specific follow-up.

## W-4.12 — AI credit accounting foundation
- Added immutable credit-lot and append-only ledger schemas, reservation lifecycle, and per-user/category limit storage.
- Added pure policy functions for expiring-lot-first spending, organization negative-balance admission, personal-limit overrun for already-started work, hard category cap, and owner-approved 70/85/95/100 warning thresholds.
- AI credits remain an accounting unit. No model-cost-to-credit conversion, rounding rule, purchase package, price, or automatic purchase is invented.
- Unknown estimates are represented as `null`, never fabricated. Provider runtime integration, streaming stop control, settlement allocation across lots, expiry job, and confirmed-error correction workflow remain future work.

## W-4.13 — RBAC/ABAC foundation
- Added Tenant-scoped role, permission, role-permission and assignment tables.
- Added atomic permission/scope evaluator with no implicit role inheritance.
- Permission vocabulary is seeded; no roles, grants, or user assignments are seeded. Existing W-3 authorization remains authoritative until a reviewed migration/crosswalk and route-by-route adoption are approved.
- Team hierarchy, ownership transfer, financial delegation workflows and full audit-before/after are not claimed as implemented.

## W-4.14 — Transaction Manager route integration
- Added a fail-closed route-specific gate contract requiring approved Tenant/Workspace mappings, identity/role crosswalk, TC target rows, deployment TAC material, approved migration, verified dedicated pool, explicit runtime enablement, reviewed API contract and negative tests.
- **No business route was wired to Transaction Manager.** Current route-integration inventory says no route has the full approved mapping and deployment prerequisites. Wiring now would bypass the documented owner/security gates.
- Existing TC/TX acceptance remains a disposable PostgreSQL test only; it is not production authorization.

## Verification boundary
The W-4 workflow runs PostgreSQL 16 and 17 disposable-cluster acceptance. Unit tests cover quota, AI-credit, RBAC/ABAC and route-gate contracts. Passing these tests will prove only the implemented contracts and schema in disposable CI, not production readiness.

No numeric plan values were populated, no plan was published, no real AI credits were issued, no payment provider or charge was enabled, no live route was moved to TC/TM, and no staging/production DDL, credentials, deployment or cutover was performed.
