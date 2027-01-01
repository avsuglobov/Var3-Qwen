# SECURITY — durable delivery: existing TAC reuse and migration boundary

**Date:** 2027-01-01  
**Status:** IN PROGRESS (DESIGN REFINED; WORKER NOT IMPLEMENTED)  
**Work branch:** `security/ASYNC-TENANT-ISOLATION-20270101`  
**Work branch HEAD:** `8b1844454a644ab8010fcfac2d08df5282dbcefe` (unchanged in this investigation)

## New verified finding

The prior report correctly identified that `fn_actor_establish` accepts only active `app.users` actors, but its implication needs precision:

- `fn_actor_establish` validates that `p_actor` is an active user, validates signed Tenant/workspace scope, HMAC, TTL and single-use nonce.
- It deliberately does NOT require tenant membership at establishment time; its source comment explains that each RLS policy independently anchors authorization to durable rows.
- Therefore, a service actor can reuse the existing signed Tenant TAC without changing the TAC payload, HMAC, nonce, session binding, or pool hygiene, provided it has an active service identity in `app.users`.
- The least-privilege boundary must be provided by a dedicated per-Tenant registry and a new SECURITY DEFINER predicate used only by dedicated outbox SELECT/UPDATE policies.
- Service actors must be structurally prevented from acquiring ordinary `tenant_memberships` or `workspace_memberships`; otherwise the existing generic membership policies could expose broader data.

## Required additive extension

A separate additive migration (not an edit to TC-0108) must:
1. Create a per-Tenant service-actor registry with active/revoked lifecycle, audit metadata and FK to `app.users`/Tenant.
2. Reject registry enrollment if the actor already has tenant/workspace memberships; reject later membership inserts/updates for registered service actors.
3. Add a SECURITY DEFINER `fn_actor_is_tenant_worker(tenant_id)` predicate checking the current backend-bound TAC actor, exact Tenant, `scope='tenant'`, NULL workspace and active registry row.
4. Add outbox-only SELECT and UPDATE policies for `aiws_app`; keep registry unreadable by runtime. Limit UPDATE grants to claim/lease/retry/ACK columns and deny DELETE.
5. Keep all other tenant/business tables under their existing policies; do not add membership or manager privileges to the service actor.

The worker must be configured with one explicit actor/Tenant pair and must never enumerate Tenant IDs globally. Its DB claim path remains fenced by per-row `claim_token`; external effects run outside transactions; stale ACKs update zero rows.

## Migration/test boundary

The existing TC-0108 file labels itself a test artifact, not a repository migration. The canonical architecture also restricts edits to the v1.5.1 SQL baseline and requires separate additive design/migration review for extensions. The current repository search did not establish a safe, exact migration-runner integration path for a new worker extension. Do not silently patch the canonical baseline or claim CI coverage without adding the migration to the correct disposable PG16/PG17 harness.

## Acceptance tests still required

- Service actor Tenant TAC succeeds only with active registry row; revoked actor is denied by outbox policies immediately.
- No tenant/workspace membership can be granted to a registered service actor (both insertion and actor-id update paths).
- Tenant A worker cannot see/claim/update Tenant B rows, including forged tenant/workspace payloads.
- Worker cannot read/write users, memberships, audit, inbox, control-plane or business tables.
- Concurrent claim uses SKIP LOCKED; lease expiry reclaims with a new token; stale token ACK affects zero rows.
- Simulated crash after external side effect but before ACK causes replay; receiver deduplicates by stable outbox event UUID.
- Retry/backoff/dead-letter and restart behavior; run all relevant tests on PostgreSQL 16 and 17.

## Current disposition

No worker implementation or migration was committed in this block because the safe extension must be wired into the correct TXCore migration and REPEAT acceptance harness first. Existing TAC can be reused; the unresolved work is registry/RLS/migration integration, then worker and bounded TX-2 producer wiring. No production database, customer data, secrets, or payments were touched. PR #180 remains open and unmerged.
