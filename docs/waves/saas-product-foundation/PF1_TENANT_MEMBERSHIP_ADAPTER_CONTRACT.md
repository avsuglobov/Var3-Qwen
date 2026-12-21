# PF-1 — Tenant membership adapter contract

**Status:** implementation contract only; no production provider and no route integration.  
**Branch:** `saas/product-foundation`

## 1. Why this boundary exists

The application currently authenticates against the legacy auth block and resolves roles through the legacy `Workspace` registry. That registry uses `workspaces/workspace_members` or file/SQLite KV records, accepts non-UUID IDs such as `ws-…`, and retains a `default` compatibility scope. It is not the Transactional Core identity model and cannot prove membership in a target Tenant.

The target identity model is TC-0102:

- `app.users` must be active;
- `app.tenants` must be active;
- `app.tenant_memberships` must be active and provide `tenant_admin | manager | viewer`;
- `app.workspaces` must be active and belong to the requested Tenant;
- `app.workspace_memberships` must be active, reference the same Tenant membership and provide `admin | manager | viewer`;
- `app.tenant_control` and `app.workspace_control` must both be `active`.

The composite foreign keys in TC-0102 are part of the ownership guarantee; an adapter must not replace them with independent ID lookups.

## 2. Transaction requirement — no preflight authorization

A membership SELECT followed by a separate business transaction is not sufficient. Membership may be revoked or the Tenant/Workspace quarantined between the check and the write (TOCTOU).

The only acceptable provider contract is `TenantMembershipRepository.withVerifiedMembership`:

1. It is called only after the application has authenticated the user session.
2. The provider establishes the approved TAC actor/Tenant/Workspace context.
3. It reads membership and control state through TC-0102 under the approved RLS/security contract.
4. It invokes the supplied callback inside the same approved Transaction Manager TX-2 transaction.
5. The callback runs with the matching AsyncLocalStorage Tenant context.
6. Missing, inactive, mismatched, ambiguous or unavailable state aborts the operation. No fallback to legacy Workspace/default access is permitted.

The provider must not use `getServerStore()`, `workspace_members`, `workspace_kv`, local JSON, or the legacy write-behind PostgreSQL driver as an authorization source.

## 3. Application policy

`web/lib/server/tenant/membership.ts` implements only the product-side policy seam:

- validates that all three requested identifiers are UUIDs before invoking the provider;
- requires exact equality between requested and returned Tenant/Workspace/User IDs;
- requires every identity, membership and control status to be active;
- computes the effective role as the least privilege granted by both membership layers;
- installs Tenant AsyncLocalStorage only around the callback supplied to the provider;
- propagates provider/database failures rather than falling back.

Role intersection:

| Tenant membership | Workspace membership | Effective role |
|---|---|---|
| tenant_admin | admin | admin |
| tenant_admin | manager | manager |
| tenant_admin | viewer | viewer |
| manager | admin | manager |
| viewer | admin | viewer |

This is a deny-by-default policy contract, not a new role or schema definition.

## 4. Explicit non-claims

The current code does **not**:

- implement the PostgreSQL provider;
- establish TAC or invoke Transaction Manager;
- prove that TC-0102 migrations are applied to any live database;
- authenticate a legacy session as an `app.users` principal;
- map existing Workspace IDs to Tenant IDs;
- wire any API route, worker, webhook, export, file or scheduler to Tenant authorization.

The tests use synthetic in-memory repository fixtures. They verify the application policy and callback scope only; they do not prove RLS, TAC, PostgreSQL, concurrency or cross-tenant database isolation.

## 5. Required gates before route integration

1. Obtain the separate owner authorization for the remaining W-2.1.1 implementation scope. W2 readiness records W-2.1.1 as not started and not authorized by acceptance of W-2.1.0.
2. Complete and accept the approved TAC provider work, including environment-isolated secret provisioning and fail-closed behavior.
3. Complete and accept the TAC + Transaction Manager integration required for the callback to execute inside TX-2.
4. Provide a real, reproducible PostgreSQL 16/17 test provider with positive, negative, revocation, quarantine, concurrency and pool-reuse cases.
5. Produce the owner-approved OAD-01 Workspace → Tenant mapping from actual customer data before any migration or legacy cutover. No mapping may be inferred from names, slugs, or IDs.
6. Only then wire this boundary to new SaaS-owned routes, preserving legacy compatibility without treating it as Tenant authorization.

Until all applicable gates pass, this module remains unused by routes and Tenant isolation must not be reported as operational.
