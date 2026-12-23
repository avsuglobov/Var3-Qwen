# W-4.7 Tenant Approval & Activation API Contract v1

Status: implementation contract for the Greenfield Tenant lifecycle.
Branch: `saas/w4-product-foundation`.
Scope: platform-operator approval of an existing pending Tenant. This contract does not grant operator privileges or authorize environment rollout.

## Endpoint

`POST /api/platform/tenants/{tenantId}/activate`

Requires an authenticated account session and an independently active row in `saas_platform_operator_grants`. The route must fail closed when authentication or the grant store is unavailable. Open/demo mode is not accepted for this operation.

Request body: empty JSON object only (`{}`); unknown properties are rejected. The Tenant identifier is taken only from the path.

## Success

HTTP `200`:

```json
{
  "ok": true,
  "tenant": {
    "id": "server-issued-uuid",
    "status": "active",
    "generationEpoch": 2
  }
}
```

Activation is allowed only from `pending` and only while at least one active `tenant_admin` membership exists. The transaction locks the Tenant and its membership rows, increments `generation_epoch`, synchronizes every Tenant membership's `scope_generation_epoch` to the new epoch (and increments membership versions), and inserts `tenant.activated` into `saas_control_plane_audit`. All changes commit or roll back together.

## Errors

- `401 authentication_required`: no valid account session.
- `403 platform_operator_required`: session exists but has no active independent platform-operator grant.
- `400 validation_error`: request body is not an empty object.
- `404 tenant_not_found`: Tenant does not exist.
- `409 tenant_not_pending`: Tenant is not in `pending`; repeated activation is not idempotent success.
- `409 tenant_admin_required`: no active Tenant Admin membership remains.
- `503 platform_authorization_unconfigured` / `platform_authorization_unavailable`: authentication or operator-grant authority is not configured or cannot be checked.
- `500 internal_error`: activation or mandatory audit failed; transaction must roll back.

## Security and lifecycle invariants

- Actor identity is read only from the verified server session; request data cannot select the actor.
- HTTP guard and service both independently require an active operator grant. The service rechecks it under row lock inside the mutation transaction.
- No global account role, Workspace admin role, Tenant Admin membership, or open/demo mode grants Platform Operator authority.
- The Tenant row and membership rows are locked before transition. At least one active Tenant Admin must remain. Concurrent activation attempts serialize; exactly one can transition `pending` to `active`.
- Membership epochs are advanced with the Tenant epoch in the same transaction. No stale membership remains active against the new Tenant generation.
- Audit insertion is mandatory and transactional. Audit failure aborts activation.
- No Workspace, plan, subscription, payment, quota, TAC/TM runtime enablement, or customer data is created by activation.
- No grant is seeded or issued by this endpoint.
- No staging/production migration, credentials, deployment, enrollment, or cutover is authorized.

## UI integration note

The platform operator interface may call this endpoint only after the backend contract is merged into `main`. Tenant registration remains a separate endpoint and continues to return `pending` until this operation succeeds.
