# OX-0004 — Dead-letter replay contract and implementation acceptance

Date: 2027-01-02  
Status: **IMPLEMENTATION ACCEPTED / PG16-PG17 CI ACCEPTANCE PASS**  
Target branch: `security/ASYNC-TENANT-ISOLATION-20270101`  
Implementation HEAD at initial OX-0004 code: `e14e5858b8dc9a06defcf300f310f2e919a5a195` (subsequent checksum-pin commits follow)

## 1. Scope and non-goals

Define a narrowly authorized, auditable, bounded operator workflow for replaying an
Outbox event in terminal `dead` state. This document does not apply DDL, change
runtime behavior, enable a worker, or authorize staging/production operations.

Replay is a new delivery generation for the same immutable event. It is not a
claim reset, a direct UPDATE, a duplicate event insert, or a promise of exactly-once
external effects. Receivers must continue deduplicating on the original event UUID.

## 2. Existing invariants to preserve

- Event UUID, Tenant, Workspace, event type, payload and creation identity remain
  immutable; replay must not clone or rewrite the event.
- Only token-fenced worker APIs can claim, authorize, ACK and fail delivery.
- A dead row is terminal unless the reviewed OX-0004 replay function authorizes
  the transition. No app, worker, operator, or generic admin gets table UPDATE.
- Tenant and Tenant-control must be active; a live registered service actor and
  Tenant-scoped TAC are required for worker processing after replay.
- Replay never clears a live claim, bypasses lease/token fencing, or revives a
  revoked service actor.
- External side effects are at-least-once. Receiver deduplication uses the
  unchanged event UUID across all replay generations.

## 3. Proposed additive schema

OX-0004 should add:

1. `app.transactional_outbox.replay_count integer NOT NULL DEFAULT 0`, bounded
   by a small fixed ceiling (initial proposal: 3).
2. A private append-only `app.outbox_replay_audit` table containing:
   `replay_id` (UUID primary key / request idempotency key), `event_id`,
   `tenant_id`, prior attempt count, prior replay count, operator principal,
   non-empty change reference, non-empty reason, timestamp, and resulting
   generation number.
3. Unique constraint on `replay_id`; unique constraint on
   (`event_id`, generation) to prevent duplicate generation records.
4. Composite FK from audit (`tenant_id`, `event_id`) to the event's tenant/id
   identity, using a matching unique key if the current table does not expose one.

The audit table must be RLS enabled and forced, inaccessible to app/runtime/
readonly/operator roles, and writable only through the OX-0004 SECURITY DEFINER
function. No DELETE or UPDATE path is exposed to runtime or replay callers.

The replay function must reject a request if the audit idempotency key already
exists with different event, Tenant, operator, reason, or change reference.
An exact repeated request returns the already-created audit result and does not
increment replay_count or create another delivery generation.

## 4. Replay API and transaction

Proposed narrow API (names/signature subject to implementation review):

`fn_outbox_replay_dead(p_tenant, p_event, p_replay_id, p_change_ref, p_reason)`

One database transaction must:

1. Verify a backend-bound, authenticated operator/admin principal using the
   repository's established privileged-action mechanism; never trust caller
   GUCs or payload actor IDs.
2. Verify active Tenant and active Tenant-control fence.
3. Lock the target event row `FOR UPDATE`; require exact Tenant match,
   `status='dead'`, no claim token/lease/worker, and replay_count below ceiling.
4. Validate bounded printable change reference and reason.
5. Insert one immutable audit row under the unique replay id and next generation.
6. Move the same event row to `pending`, clear only terminal delivery error and
   delivery scheduling/claim fields, set attempts to zero for the new bounded
   generation, and increment replay_count. Preserve event UUID, payload,
   event type, Tenant/Workspace, original created_at and all producer metadata.
7. Commit audit and state transition atomically. Any failure rolls both back.

The audit row records the prior attempts and generation before the reset, so
attempt evidence is not discarded. The next worker claim increments attempts
normally and continues to use the original event UUID as idempotency key.

## 5. Authorization model

- Add a dedicated NOLOGIN role (proposed: `aiws_outbox_replay_admin`) with no
  BYPASSRLS, no table DML and no membership in migrator/helper/runtime roles.
- A separate DBA-provisioned LOGIN principal may receive membership only after
  independent approval. The role receives EXECUTE on the one replay function.
- Function owner is the established narrow helper owner only if its privilege
  model supports the authenticated operator check without broadening existing
  helper rights; otherwise introduce a dedicated NOLOGIN function owner with
  only the minimum column privileges.
- Record authenticated database principal, explicit operator identity/change
  reference, Tenant, event UUID, reason, prior attempts and replay generation.
- Service-actor authorization remains a separate runtime check. Replay admin
  authority does not confer worker delivery authority or registry access.

## 6. Required acceptance tests (PG16 and PG17)

Positive:
- One dead event replays atomically to pending with replay_count=1 and attempts=0.
- The same replay UUID + identical arguments is idempotent.
- Two concurrent distinct replay requests serialize; exactly one succeeds and
  the other observes non-dead state / a bounded conflict.
- A subsequent worker claims the same event UUID and uses the ordinary token
  fenced authorize/ACK/fail path.
- Audit row captures prior attempts, generation, principal, reason and change
  reference.

Negative / adversarial:
- pending, failed, delivering and delivered events cannot be replayed.
- Cross-Tenant event IDs, inactive Tenant/control, missing/forged operator
  identity, blank/oversized reason or change reference are rejected.
- Revoked service actor cannot deliver after replay; replay does not reactivate it.
- Replay count ceiling is enforced under concurrency.
- Duplicate replay UUID with altered arguments is rejected.
- App, worker, readonly, operator and PUBLIC cannot read/write audit table or
  mutate event state directly.
- A forced exception between audit insert and event transition rolls back both.
- Event identity/payload immutability and receiver UUID dedup remain intact.
- Migration re-run is a no-op; checksum drift/gaps fail closed.

## 7. Rollout boundary

OX-0004 is additive and forward-only, registered after OX-0003 in the independent
extension manifest. It must be tested only on disposable PG16/PG17 databases.
No production/staging DDL, operator principal provisioning, event replay, external
adapter, or worker activation is included. Implementation begins only after the
API owner/authentication path and the exact audit identity source are verified
against the repository's existing administrative control-plane contract.

## 8. Open implementation gates

- Confirm the canonical authenticated operator identity source and privileged
  action audit convention; do not invent an identity from a CLI flag.
- Confirm the exact composite event key/FK and existing outbox column constraints.
- Confirm whether the helper role can safely own the replay function or a
  dedicated function owner is required.
- Confirm a safe operator CLI invocation model, dry-run output and idempotency
  key generation without storing secrets in arguments/logs.

Until these gates are closed, this is a design contract only; dead-letter rows
remain terminal and no replay path exists.


## 9. Repository-grounded implementation refinements

Review of OX-0003 and TC-0103 closes several design questions:

- The canonical administrative identity pattern is already implemented by
  `fn_register_outbox_service_actor` / `fn_revoke_outbox_service_actor`:
  check `pg_has_role(session_user, '<dedicated NOLOGIN role>', 'member')`,
  capture `session_user` inside SECURITY DEFINER, and prefix the supplied
  change reference with that database principal. OX-0004 should follow this
  pattern with a separate `aiws_outbox_replay_admin` role. The CLI must never
  accept an arbitrary operator UUID as proof of identity.
- `app.transactional_outbox.id` is the immutable UUID primary key. A direct
  audit FK to `event_id` is sufficient for referential integrity; tenant
  equality must additionally be enforced inside the locked replay function.
  If a composite FK is desired for defense in depth, add a unique
  `(tenant_id,id)` key in OX-0004 before referencing it. Do not edit TC-0103.
- OX-0003 uses the `aiws_rls_helper` owner for narrowly checked
  SECURITY DEFINER APIs, while checking the invoker through `session_user`.
  OX-0004 may use this owner only after proving the current helper's
  column-level outbox UPDATE grants are exactly sufficient and adding no
  unrelated rights. The replay audit table must remain private and the admin
  role must receive EXECUTE only.
- The extension runner discovers contiguous `OX-0001..OX-N` files
  automatically, but OX-0003 readiness currently hard-codes an exact
  three-migration manifest. OX-0004 must therefore update the readiness
  manifest in the same migration and worker compiled manifest in the same
  release; otherwise the fail-closed worker will stop. This is a mandatory
  coordinated change, not a follow-up cleanup.

The canonical admin principal and immutable event key are now repository-
grounded. Before writing OX-0004 SQL, the implementation must still verify the
exact helper table grants, audit-table RLS/ownership conventions, migration
readiness manifest call sites, and test harness setup. No migration has been
created or applied by this design update.

## 10. Implementation record

Initial implementation is now present on the target branch:

- `migrations/OX-0004-audited-dead-letter-replay.sql` adds the bounded
  `replay_count`, forced-RLS append-only audit, dedicated
  `aiws_outbox_replay_admin` role, audited replay SECURITY DEFINER API, and
  the narrowly audited terminal-state trigger exception.
- `outbox_replay_admin.py` invokes only the replay API and derives operator
  identity from the authenticated database `session_user`.
- Both runtime entrypoints pin the OX-0004 migration checksum in their
  fail-closed readiness manifest.
- The migration registry and PostgreSQL integration suite now include initial
  OX-0004 positive/idempotency and negative cross-Tenant/non-dead cases.

This was the implementation status at the time of the initial commit. It is superseded by the exact-head acceptance record in section 11 below. No production/staging migration, replay-role provisioning, event replay, or worker activation is authorized.


## 11. Final implementation and PostgreSQL acceptance — 2027-01-02

**Accepted in disposable CI on implementation SHA `655625191a3823f18291eb2c9f09c721fa9985a7`.**

- The main CI run completed successfully: https://github.com/avsuglobov/Var3-Qwen/actions/runs/53269406412.
- Its TXCORE cluster isolation jobs completed successfully on PostgreSQL 16 and PostgreSQL 17. Logs show OX service-actor authorization, direct DML denial, cross-Tenant denial, replay-admin role separation, replay audit privacy, and bounded replay negative controls being exercised.
- W-4 TC/TX acceptance completed successfully: https://github.com/avsuglobov/Var3-Qwen/actions/runs/53269406402.
- The extension remains forward-only and independently checksummed. The worker's exact OX-0001..0004 manifest is pinned in runtime readiness.
- Receiver-side semantics remain at-least-once. Stable event UUID is the receiver idempotency key; exactly-once external side effects are not claimed.

No staging/production database was migrated; no replay admin LOGIN, service actor, TAC secret, worker, or external adapter was provisioned or activated.