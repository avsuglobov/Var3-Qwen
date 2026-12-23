# Transaction Manager → SaaS route integration gate

**Status:** adapter implemented and gated; route cutover NOT APPROVED.
No route was changed by this plan.

## Current verified boundary
- W-3.1 remains the application authorization boundary.
- TC Transaction Manager adapter uses a separate pool configured by `AIWS_TXCORE_DATABASE_URL`.
- Runtime activation requires `AIWS_TXCORE_RUNTIME_ENABLED=true` and schema/role/RLS/fence checks.
- Trusted identity is re-resolved server-side; request-body identity is not accepted.
- No current SaaS API route calls `executeServerCommand`.
- Normal startup does not provision TC shared-environment schema or runtime credentials.

## Canonical data contract
The Product Owner selected Option C. The canonical package is `aiws.tc-data-package@1.0.0` at `infra/txcore/contracts/tc0201_0205_v1/`. It defines Platform → Tenant → Workspace, independent scoped memberships, generation epochs and PENDING_REVIEW. The schema decision is no longer an open blocker; real sanitized source data and owner-approved mappings remain outstanding.

## Route inventory and pilot selection
Do not choose a route based on its name alone. Before selecting a pilot, inventory every candidate route:
- HTTP method and path;
- current guard and required W-3 role;
- data stores and side effects;
- read-only or mutating behavior;
- idempotency key semantics and request payload hash;
- entity identifier compatibility with TC UUID columns;
- TC target tables and required memberships;
- audit/outbox requirements;
- rollback/retry behavior;
- API contract compatibility impact.

A safe pilot is a narrow, tenant-scoped, low-impact operation whose complete read/write set is represented in TC and whose target identities/memberships are owner-approved. Do not pilot billing, payment, AI consumption settlement, credential, or critical OFQ-1 operations.

No pilot endpoint is selected because current evidence does not establish a complete approved TC mapping and target-table write contract for any SaaS route.

## Mandatory gates before route code is wired
1. Accept and use the canonical TC v1.0.0 package; do not ingest legacy A-format files directly.
2. Obtain authorized sanitized export and owner-approved Tenant, Workspace, User and Membership mappings.
3. Provision and verify corresponding TC rows in an approved environment through a separately approved process.
4. Approve W-3 → TC v1 identity and role crosswalk.
5. Provision deployment TAC key material through an approved secret channel and matching key metadata row out-of-band.
6. Approve and apply TC schema plus TC-W4-001 in the named environment under change control.
7. Configure separate least-privilege TC runtime pool; verify runtime gate and pool cleanup.
8. Complete route-specific contract-first API review and negative tests.

## Route-level acceptance
- No identity or role accepted from request body or caller-controlled headers.
- W-3 guard runs before TM call.
- TC independently checks actor, Tenant and Workspace membership under RLS.
- Foreign Tenant/Workspace reads and writes fail closed.
- Stale Platform/Tenant/Workspace generation is rejected.
- Missing mapping, TC row, key, pool, schema or disabled runtime yields denial/503, never legacy fallback.
- Same idempotency key and same payload replays safely; same key and different payload conflicts.
- Unknown COMMIT outcome is reconciled without duplicate side effects.
- Audit/outbox receipt is transactionally bound to operation.
- Retry and rollback tests pass on PG16 and PG17.

## Future rollout stages
- Shadow: validate route/context and emit non-sensitive diagnostics without allowing TM to authorize or mutate production traffic.
- Single-Tenant canary: named owner-approved non-default test Tenant with complete target rows and explicit route allowlist.
- Controlled rollout: expand only after measured RLS/fencing/idempotency and recovery acceptance.

Each stage requires environment-specific authorization. This plan authorizes neither shadow traffic nor canary nor rollout.

## Non-actions
No SaaS route was wired or switched. No endpoint contract changed. No runtime credential, TAC key, schema, deployment, staging/production environment, payment or critical OFQ-1 operation was activated.
