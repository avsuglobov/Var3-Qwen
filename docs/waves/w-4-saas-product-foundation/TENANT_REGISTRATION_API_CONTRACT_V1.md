# Greenfield Tenant Registration API Contract v1

## Endpoint

`POST /api/tenants/register`

Authentication: required existing account session. The actor ID is derived only from
the verified server-side session; request-supplied actor, Tenant, Workspace, role,
status, or generation values are rejected by the strict request schema.

### Request

```json
{ "name": "Example Company" }
```

- `name`: required string, trimmed, 1–100 characters.
- Unknown properties are rejected.

### Success — 202 Accepted (new registration)

```json
{
  "ok": true,
  "tenant": {
    "id": "server-generated-uuid",
    "name": "Example Company",
    "status": "pending",
    "generationEpoch": 1
  },
  "membership": {
    "role": "tenant_admin",
    "status": "active",
    "scopeGenerationEpoch": 1
  },
  "nextAction": "platform_approval_required",
  "replayed": false
}
```

Creation of the Tenant, its first Tenant Admin membership and its audit record is
one PostgreSQL transaction. Tenant generation starts at 1; membership scope epoch
must match it. Per-account transaction advisory locking prevents concurrent duplicate
initial Tenant registrations.

### Errors

- `401 authentication_required`: no verified account session or PIN-migration session.
- `400 validation_error`: invalid body.
- `200 OK`: retry found the account's existing active Tenant Admin membership; returns the authoritative existing Tenant ID/status/epoch and `replayed: true`. The request body name is ignored for replay and never renames the Tenant.
- `409 tenant_registration_conflict`: multiple existing Tenant registrations make safe recovery ambiguous.
- `503`: PostgreSQL/control-plane transaction unavailable.

### Security and lifecycle

- Tenant status is always `pending`; registration never self-approves or activates.
- Tenant Admin membership is created at Tenant scope only. No Platform or Workspace
  role is created or inherited.
- No Workspace or `default` mapping is created by this endpoint.
- Workspace provisioning remains unavailable until a separately authorized
  platform operator activates the Tenant; then the Tenant Admin uses the additive
  session-only `POST /api/tenants/first-workspace` flow to create/select the first Workspace.
  Subsequent Workspace creation continues to use `POST /api/workspaces`.
- The endpoint does not create an account or credentials. Existing account bootstrap
  remains a separate authentication operation.
- No plan, subscription, payment method, AI quota or live billing is activated.

This is an additive API contract. It does not authorize applying migrations to
staging/production or deploying the endpoint.


## Retry response

A first registration returns `202` and `replayed: false`. A retry after a lost response returns `200` with the original Tenant ID, current lifecycle status, current generation epoch, and `replayed: true`. No second Tenant, membership, or audit event is created by a replay. Ambiguous multiple Tenant matches fail closed with `409 tenant_registration_conflict`.
