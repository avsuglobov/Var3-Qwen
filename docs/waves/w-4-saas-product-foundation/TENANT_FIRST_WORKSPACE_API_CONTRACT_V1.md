# Tenant first Workspace provisioning API contract v1

**Status:** implemented additive API contract; CI validation pending  
**Branch:** `saas/w4-product-foundation`  
**Compatibility:** additive; existing `POST /api/workspaces` remains unchanged.

## Endpoint

`POST /api/tenants/first-workspace`

Requires an existing verified account session. It is intentionally session-only and does not require an already selected Workspace.

Request body (strict):
```json
{ "name": "Customer Workspace" }
```

No Tenant ID, Workspace ID, actor ID, role, plan, subscription, or approval flag is accepted from the client. The actor is derived from the session. The server resolves exactly one active Tenant for which that actor has an active `tenant_admin` membership. Zero matches is denied; multiple matches is denied as ambiguous.

## Authorization and transaction

The PostgreSQL service must, in one transaction:
1. Lock and resolve the actor's active Tenant Admin membership and active Tenant row.
2. Require the membership scope generation epoch to equal the current Tenant generation epoch.
3. Reject a pending, suspended, closed, missing, or ambiguous Tenant.
4. If the Tenant already has its first approved Workspace, return that existing Workspace for safe retry recovery; do not create a second Workspace.
5. Otherwise create a server-generated Workspace, its initial Workspace Admin membership, approved Tenant mapping, and audit event atomically.
6. Never read or map the compatibility `default` Workspace.

The route then persists the newly created/recovered Workspace ID into the caller's existing session using the global auth store outside Workspace ALS context. The switch is not trusted as authorization: subsequent Tenant API guards independently re-resolve active Tenant, membership, mapping, and role from PostgreSQL.

## Responses

- `201`: first Workspace created; `{ ok, workspace: { id, name, slug }, activeWorkspaceId }`.
- `200`: prior successful first-Workspace provisioning recovered; same response shape.
- `401`: no verified account session.
- `403`: no active Tenant Admin membership / Tenant is not active.
- `409`: ambiguous active Tenant or incompatible existing Workspace state.
- `400`: strict body validation failure.
- `503`: PostgreSQL/control-plane unavailable.

The response must not expose internal database errors.

## Security properties

- Existing login/bootstrap session only; no new account or credential provisioning.
- No use of legacy `default` as a Tenant context.
- No client-controlled Tenant scope or role.
- Pending Tenant cannot provision or access a Workspace.
- Workspace + membership + mapping + audit commit/rollback together.
- Retry after lost response returns the already-created first Workspace rather than creating a duplicate.
- No subscription, published plan, payment method, AI quota, or AI credit is created or activated.
- The legacy `workspaces.plan='free'` compatibility field is not a SaaS subscription or entitlement.

## Registration retry contract

`POST /api/tenants/register` remains session-only and accepts only `name`. If the account already has an active Tenant Admin membership in a pending, active, or suspended Tenant, the route returns that existing Tenant (HTTP 200, `replayed: true`) rather than creating a duplicate or returning an unrecoverable conflict. The existing Tenant name/status/epoch are authoritative; a retry body name does not rename it. A first successful registration remains HTTP 202 with `replayed: false`.

## Test requirements

- no session, migration PIN session, or open-mode-only context cannot provision;
- pending Tenant, missing membership, inactive membership, or multiple active Tenants denied;
- `default` is never selected or mapped;
- one transaction writes Workspace, Workspace Admin membership, approved mapping, and audit;
- concurrent/repeated first-Workspace requests produce exactly one Workspace and recover the same ID;
- route writes the selected Workspace into the same authenticated session;
- Tenant routes still independently deny pre-activation and cross-Tenant access;
- registration retry returns original Tenant ID/status/epoch and creates no second Tenant;
- registration audit failure rolls back Tenant and membership;
- no plan/subscription/AI quota/payment/credit writes occur.
