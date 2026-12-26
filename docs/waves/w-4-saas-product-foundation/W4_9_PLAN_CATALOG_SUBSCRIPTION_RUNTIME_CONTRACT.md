# W-4.9 — Plan Catalog & Subscription Runtime contract

**Branch:** `saas/w4-product-foundation`  
**Scope:** PostgreSQL persistence and server-side runtime services. No public API route or UI change.

## Commercial model

- `saas_plan_catalog` stores stable plan identity (`code`, display name).
- `saas_plan_versions` stores immutable numbered versions, draft/published/retired lifecycle, currency, amount in minor units, billing interval, JSONB entitlements and explicit owner approval evidence.
- `saas_tenant_subscriptions` stores Tenant-scoped subscription history, immutable plan/period/idempotency identity and controlled status transitions.
- No plan, price, quota, Free tier or subscription rows are seeded by migrations. A clean database starts with an empty commercial catalog.

## Publication gate

A version remains `draft` unless all of the following are present:
1. Explicit three-letter uppercase currency code; the commercial owner must approve the actual currency and its minor-unit convention.
2. Explicit non-negative integer `amount_minor` (zero is valid only when explicitly supplied).
3. Explicit `month` or `year` billing interval.
4. Explicit non-negative integer values for all five v1 numeric entitlements: `ai.period_tokens`, `workspaces.max`, `users.active.max`, `leads.max`, `integrations.max`.
5. Owner approval reference, approver identity distinct from the publisher, and approval timestamp.

The application validates these fields and PostgreSQL CHECK constraints independently. Published versions cannot be edited or deleted by the database trigger. A published version may only transition to `retired`; changes require a new numbered draft version. Retired versions remain immutable.

## Subscription lifecycle

- Assignment requires an active Tenant, a published plan version, an active independent Platform Operator grant, and a validated idempotency key.
- Assignment creates `pending_activation`; this state is deliberately denied by entitlement evaluation.
- Activation requires separate commercial owner approval evidence and a Platform Operator grant. The approver must differ from the activation actor; PostgreSQL requires and preserves the approval reference, approver, activation actor and timestamp. It is a manual control-plane action, not a payment callback. Direct insertion of an active subscription is rejected by a database trigger.
- Subscription identity, selected plan version, period and idempotency identity are immutable. PostgreSQL enforces permitted status transitions and at most one current subscription per Tenant.
- Cancelled subscriptions remain in history and do not grant entitlements.
- Repeating the same Tenant/idempotency key with identical commercial terms returns the existing subscription; conflicting terms are rejected.

## Fail-closed entitlement lookup

The persisted evaluator joins the current Tenant, subscription and plan version. Its `tenantId` must be derived by the calling server layer from trusted Tenant context, never accepted from an untrusted request body. It allows a quota only when the Tenant is active, the subscription is `active`, the plan version is `published`, the period contains the evaluation instant, and the requested entitlement exists and is a valid non-negative integer. Missing rows, pending/cancelled subscriptions, suspended/non-active Tenants, malformed values, missing entitlements and exhausted quotas deny access. It never falls back to legacy `workspaces.plan` or an implicit Free plan.

## Authorization and audit

All commercial mutations require an active row in `saas_platform_operator_grants`, rechecked under row lock inside the same transaction. Each mutation and its mandatory `saas_control_plane_audit` event commit or roll back together. Publication and subscription activation require an owner approver distinct from the executor and a durable evidence reference.

## Payment and rollout boundaries

- No payment provider, checkout, webhook, charge, refund or payment credential is configured or called.
- No automatic subscription activation occurs on assignment.
- No commercial values are supplied by defaults or seeded.
- No route is wired to this service in W-4.9; no public contract changed.
- PostgreSQL schema changes are additive application migrations. They are exercised only in disposable CI PostgreSQL clusters; no staging/production DDL or migration was executed.
- Operational SaaS usage/billing reserve-settle remains gated on the approved TC/TAC/TM transactional boundary and independent external controls.

## Acceptance

The W-4 workflow runs `saas-commercial-runtime-postgres.integration.test.ts` against disposable PostgreSQL 16 and 17. It covers empty catalog behavior, missing owner approval rejection, distinct approver, successful explicit publication, database-enforced immutability, next-version draft creation, pending subscription denial, manual approved activation, idempotent replay, active entitlement evaluation, cancellation denial and mandatory audit persistence.


## W-4.10 — Independent one-time commercial owner approval evidence

Publication and manual subscription activation no longer accept caller-supplied approver names, timestamps or references as proof. They require a persisted record in `saas_commercial_owner_approvals`, bound to an exact action, target, immutable JSONB terms snapshot and SHA-256 digest of canonical JSON commercial terms.

The issuance CLI requires an active Platform Operator grant for the issuer, distinct owner and issuer identities, an identity-evidence reference, terms file, expiry, exact database name and explicit confirmation. The owner identity and approval remain an out-of-band human control: the deployment owner must verify the human approval and preserve its evidence before issuing a record. The CLI records this evidence; it does not authenticate a human owner itself.

The runtime recomputes the digest from locked database rows and consumes the matching evidence in the same transaction as publication or activation. Evidence is retained, immutable and one-time; only `issued -> consumed` or `issued -> revoked` transitions are permitted. Wrong target, changed terms, expired, revoked, consumed or self-approved records fail closed. Database triggers independently require matching consumed evidence and compare the immutable terms snapshot with the actual plan/subscription row before permitting the published/active state.

Canonical terms file:
```json
{
  "actionType": "plan.publish",
  "targetId": "UUID",
  "terms": {
    "planId": "UUID",
    "version": 1,
    "currency": "RUB",
    "amountMinor": 10000,
    "billingInterval": "month",
    "entitlements": {
      "ai.period_tokens": 0,
      "workspaces.max": 0,
      "users.active.max": 0,
      "leads.max": 0,
      "integrations.max": 0
    }
  }
}
```
For subscription activation, `terms` contains exactly `tenantId`, `planVersionId`, `periodStart` and `periodEnd` as ISO-8601 UTC strings. Canonical JSON recursively sorts object keys and preserves array order. The CLI prints the evidence UUID for the guarded action.

No tariff values are seeded or published by this mechanism. It does not configure payment provider, checkout, payment webhooks, charges, refunds or automated collection.
