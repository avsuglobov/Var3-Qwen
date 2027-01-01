# SECURITY — durable event delivery: per-Tenant actor authorization refinement

**Date:** 2027-01-01  
**Status:** BLOCKED (TECHNICAL — SECURITY CONTRACT EXTENSION REQUIRED)  
**Work branch:** `security/ASYNC-TENANT-ISOLATION-20270101`  
**Initial work HEAD:** `8b1844454a644ab8010fcfac2d08df5282dbcefe`  
**Current work HEAD:** `8b1844454a644ab8010fcfac2d08df5282dbcefe`  
**Implementation commits:** none; no worker code or database migration was applied.

## Owner approval and scope

The owner approved a separate service actor per Tenant, with explicit membership and Tenant-scoped TAC. This report treats that approval as authorization to design and implement the bounded per-Tenant principal, but not to widen access to ordinary tenant data or change the approved TC security contract silently.

OAD-05 option 1 remains limited to null-Tenant system operations. It does not authorize claims on Tenant-owned outbox rows.

## New critical finding from RLS source inspection

The existing RLS contract makes a naïve implementation unsafe:

- `fn_actor_establish` accepts only an active `app.users` actor; it has no service-actor principal path.
- `fn_actor_is_tenant_member` recognizes only `app.tenant_memberships`.
- Generic Tenant-scoped policies permit a Tenant-scope TAC only when `fn_actor_has_tenant_role(..., 'manager')` is true.
- Therefore, representing a worker as a normal Tenant member with the manager role would satisfy generic Tenant-scope RLS across many business tables, granting much broader read/write access than an outbox worker needs.
- A viewer role does not satisfy the generic Tenant-scope manager predicate, so it cannot be used as a safe substitute.
- Outbox and inbox rows have `tenant_id NOT NULL`; the null-Tenant `app.system_op` exception cannot apply.

This is a security boundary, not a missing implementation detail. Do not impersonate a manager, add a broad tenant policy, or enable worker access to all tenant-owned rows.

## Safe implementation shape

The approved per-Tenant actor model can be implemented with a narrower additive security layer:

1. Add a dedicated `app.tenant_service_actors` registry, keyed by actor and Tenant, with explicit active/revoked state and audit metadata. Runtime app role cannot provision or enumerate this registry.
2. Extend TAC establishment to accept either an active human user or an active registered service actor. Preserve HMAC verification, nonce single-use, backend-PID binding, TTL and pool clearing unchanged.
3. Add a SECURITY DEFINER predicate `fn_actor_is_tenant_worker(actor, tenant)` that checks the current TAC actor, Tenant and `scope='tenant'` against the dedicated registry.
4. Add narrowly scoped SELECT and UPDATE RLS policies for `transactional_outbox` only. Do not make service actors tenant members and do not alter the generic `tenant_workspace_app` predicate. No SELECT on business tables, inbox, memberships, users, audit or secrets is granted by this path.
5. Provision each actor through the trusted provisioning boundary and deliver its actor/Tenant pair through trusted worker configuration. A worker invocation processes one configured Tenant only; it does not enumerate Tenant IDs through the database.
6. Implement claim/reclaim/ACK/retry/dead-letter operations using one Tenant-bound TAC and conditional `claim_token` fencing. External calls stay outside database transactions.
7. Wire only domain commands already using `executeCommand().outbox()`; do not retrofit post-commit `emitEvent` calls as if they were transactional. Legacy bus producers remain explicitly best-effort until their domain writes are migrated into TX-2.

## Required acceptance tests

- Service actor can establish Tenant TAC only while its registry row is active; revocation blocks the next establishment.
- A service actor cannot establish a different Tenant context even when its actor UUID and request payload are forged.
- Service actor sees and claims only its own Tenant's outbox rows.
- Service actor cannot SELECT or mutate `operations`, `users`, `tenant_memberships`, `workspace_memberships`, `transactional_inbox`, `audit_events`, or any business table.
- Ordinary user and operator access remains unchanged.
- Concurrent workers: one live claim per row; lease expiry allows re-claim; stale token ACK affects zero rows.
- Crash after external effect but before ACK causes replay; receiver deduplicates by stable event UUID.
- Retry/backoff is bounded; max attempts moves event to dead-letter.
- All RLS and lifecycle tests run on PostgreSQL 16 and 17, including the existing REPEAT/security suite.

## Why implementation did not proceed in this block

The current TC-0108 security migration is the active source of the actor establishment and RLS contract. A safe worker principal therefore requires a new additive migration and new security-specific integration fixtures, not a TypeScript-only worker. The available repository integration path must be inspected and the new migration must be included in the exact-SHA PG16/PG17 acceptance run before this can be reported as implemented. No safe claim can be made without those tests.

## Changed files / evidence

- No changes on the SECURITY work branch; current HEAD remains `8b1844454a644ab8010fcfac2d08df5282dbcefe`.
- No migration was applied to any database.
- No production data, secrets, customer data or payments touched.
- PR #180 remains open and unmerged.
- Previous parent-stage exact-SHA workflows remain regression evidence only; they do not test this worker stage.

## Next action

Implement the additive tenant-service-actor security migration and negative RLS integration tests first; only after those pass, add the outbox worker and migrate bounded TX-2 producers. Do not use the normal manager membership path or global worker scan.
