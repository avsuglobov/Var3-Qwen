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

### Success — 202 Accepted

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
  "nextAction": "platform_approval_required"
}
```

Creation of the Tenant, its first Tenant Admin membership and its audit record is
one PostgreSQL transaction. Tenant generation starts at 1; membership scope epoch
must match it. Per-account transaction advisory locking prevents concurrent duplicate
initial Tenant registrations.

### Errors

- `401 authentication_required`: no verified account session or PIN-migration session.
- `400 validation_error`: invalid body.
- `409 tenant_already_registered`: account already owns a pending/active/suspended Tenant.
- `503`: PostgreSQL/control-plane transaction unavailable.

### Security and lifecycle

- Tenant status is always `pending`; registration never self-approves or activates.
- Tenant Admin membership is created at Tenant scope only. No Platform or Workspace
  role is created or inherited.
- No Workspace or `default` mapping is created by this endpoint.
- Workspace provisioning remains unavailable until a separately authorized
  platform operator activates the Tenant; then the Tenant Admin uses the existing
  atomic `POST /api/workspaces` flow.
- The endpoint does not create an account or credentials. Existing account bootstrap
  remains a separate authentication operation.
- No plan, subscription, payment method, AI quota or live billing is activated.

This is an additive API contract. It does not authorize applying migrations to
staging/production or deploying the endpoint.
