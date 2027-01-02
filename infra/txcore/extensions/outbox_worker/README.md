# Transaction Core outbox worker extension

This is a separately versioned additive extension. It is not part of the immutable
TC-0101…TC-0108 W-1 registry and is never applied by the W-1 runner.

## Contents

- migrations/OX-0001-service-actor-outbox-rls.sql — per-Tenant service actor
  registry, permanent membership prohibition, audit triggers, outbox-only RLS,
  immutable event payload, and token-fenced SQL worker API.
- migrations/OX-0002-service-actor-membership-race-serialization.sql — shared
  per-identity row mutex serializing actor registration against tenant/workspace
  membership INSERT/UPDATE, closing the READ COMMITTED write-skew window.
- migrations/OX-0003-service-actor-admin-and-runtime-readiness.sql — narrow
  service-actor administrative role/API plus runtime readiness over exact OX manifest.
- migrations/OX-0004-audited-dead-letter-replay.sql — bounded, idempotent and
  audited replay of terminal dead letters; preserves event UUID and receiver dedup key.
- migrate.py — independent, checksummed, ordered, atomic migration runner.
- service_actor_admin.py — register/revoke CLI; calls only the OX-0003 API.
- outbox_replay_admin.py — OX-0004 replay CLI; calls only the audited replay API.
- test_migrate.py and test_service_actor_admin.py — migration registry and CLI unit tests.
- web/lib/server/workers/outbox-worker.ts — batch runtime plus graceful
  long-running loop; claims and transitions only through the SECURITY DEFINER
  functions, with AbortSignal propagation to delivery handlers.
- web/tests/txcore-outbox-worker.integration.test.ts — live PG integration.
- web/tests/txcore-outbox-actor-race.integration.test.ts — two-session race
  acceptance proving both possible lock winners reject the conflicting operation.

## Apply to a disposable database

Prerequisites: complete TC-0101…TC-0108 journal and the exact matching migration
files; aiws_app, aiws_rls_helper, and aiws_migrator; PostgreSQL 16 or 17.
Run as the isolated cluster administrator:

    python -m pip install "psycopg[binary]>=3.2,<4"
    python -m py_compile infra/txcore/extensions/outbox_worker/migrate.py infra/txcore/extensions/outbox_worker/service_actor_admin.py infra/txcore/extensions/outbox_worker/outbox_replay_admin.py
    python -m unittest discover -s infra/txcore/extensions/outbox_worker -p 'test_*.py' -v
    TXCORE_TEST_ADMIN_URL="$DISPOSABLE_PG_DSN" python infra/txcore/extensions/outbox_worker/migrate.py
    TXCORE_TEST_ADMIN_URL="$DISPOSABLE_PG_DSN" python infra/txcore/extensions/outbox_worker/migrate.py
    TXCORE_TEST_ADMIN_URL="$DISPOSABLE_PG_DSN" python infra/txcore/extensions/outbox_worker/migrate.py --list

The runner validates the TC migration file checksums against the database journal,
takes a separate advisory lock before bootstrapping its own journal, applies each
OX migration and its journal row in one transaction, and rejects unknown IDs,
gaps, checksum drift and non-transactional DDL. Re-running is a no-op. The OX
journal is txcore_extension.schema_migrations; W-1 remains unchanged.

Rollback is forward-only: an applied extension migration is never edited or
silently reversed. A correction must be a new ordered OX migration with a reviewed
compensating transition. The extension runner does not deploy to staging or
production.

## Service actor provisioning contract

1. Provision an active app.users identity through the separately approved
   administrative identity workflow. It must have no tenant or workspace
   membership in any Tenant.
2. No application, worker, or operator principal writes the registry directly.
   Registration and revocation are available only through the narrow OX-0003
   functions described below; the registry itself remains inaccessible.
3. A database administrator provisions a separate LOGIN deployment principal
   and grants it membership in the NOLOGIN group `aiws_service_actor_admin`.
   The principal must be non-superuser and NOBYPASSRLS. Grant CONNECT to the
   target database. Do not grant it membership in aiws_migrator or any broad
   application role. The group has EXECUTE only on the two audited admin APIs
   and USAGE on schema app; it has no direct registry DML or journal access.
4. Set `TXCORE_SERVICE_ACTOR_ADMIN_URL` to that principal's DSN and use:
   
       python infra/txcore/extensions/outbox_worker/service_actor_admin.py register \
         --tenant TENANT_UUID --actor ACTOR_UUID --created-by change-ticket-123
   
   The active `app.users` identity must already exist and have no Tenant or
   Workspace memberships. Registration is serialized against membership writes
   and audited in the same transaction. The CLI uses SET ROLE and calls only
   `fn_register_outbox_service_actor`; it never inserts directly.
5. Supply the actor ID, exactly one Tenant ID, and a dedicated worker-only TAC
   key ID through the approved secret/configuration channel. Load that key only
   into the isolated worker process keyring, not the web application process.
   The worker uses the existing signed Tenant TAC protocol. It never enumerates
   Tenants or receives raw signing-key bytes through task payloads.
6. Revoke with:
   
       python infra/txcore/extensions/outbox_worker/service_actor_admin.py revoke \
         --tenant TENANT_UUID --actor ACTOR_UUID --revoked-by change-ticket-456
   
   Revocation is audited, immediately removes RLS/function authorization, and
   the identity can never receive ordinary membership or be reactivated. Use a
   new service identity for replacement.

The runtime role does not read or mutate the registry. OX-0003 adds only a
NOLOGIN/NOBYPASSRLS admin group; a separately managed LOGIN principal must be
authorized by deployment policy. No runtime LOGIN role, BYPASSRLS role, manager
membership, or broad business-table grant is introduced. Before every batch the
worker calls `fn_outbox_worker_readiness` with the compiled SHA-256 manifest;
the helper verifies exact OX-0001..OX-0004 journal IDs/names/checksums, worker
function owners and EXECUTE grants, non-privileged app role, and the exact
active actor/Tenant bound to the current Tenant-scope TAC. The runtime cannot
read the journal or registry directly.

## Authorization and delivery semantics

- Ordinary application actors retain INSERT-only outbox producer authority.
- Registered service actors receive SELECT through a row policy only when the
  backend-bound TAC is Tenant-scoped, has NULL Workspace, matches the exact
  Tenant and active registry row, and both Tenant and Tenant control fence are
  active. A disabled user or revoked actor is denied.
- Runtime UPDATE is revoked. Claim, pre-delivery authorization, ACK and failure
  are exposed only as fn_outbox_claim, fn_outbox_authorize_delivery,
  fn_outbox_ack, and fn_outbox_fail; their SECURITY DEFINER owner is the
  existing aiws_rls_helper, with column-limited table grants and an explicit
  active service-actor predicate.
- Service-actor revocation, service-user disable, Tenant suspension/closure,
  and Tenant-control deactivation atomically invalidate outstanding claims
  for the affected Tenant, clear tokens and return rows to failed/dead state.
  Disabling the service user's app.users identity also permanently revokes its
  registry row (with audit); re-enabling the user does not reactivate the actor.
  The worker checks the claim token and actor/Tenant status again immediately
  before invoking a handler.
  An external side effect already in progress cannot be retroactively cancelled;
  its stable event UUID is therefore still required for receiver deduplication.
- Claims use FOR UPDATE SKIP LOCKED, increment attempts once, and issue a
  fresh claim token and lease. ACK/fail require the exact current token. Expired
  leases can be reclaimed; stale ACK/fail returns no state change.
- Backoff is exponential from 30 seconds, capped at 15 minutes. Exhausted rows
  become durable dead rows. Delivered/dead are terminal.
- The event UUID is the outbox primary key and is passed as the receiver
  idempotency key. Delivery is at-least-once, never exactly-once. A callback
  must deduplicate by that stable UUID.
- External delivery runs outside database transactions. The worker loop
  supports idle/error backoff and graceful shutdown: it stops new claims,
  releases not-yet-dispatched claims for retry, and passes AbortSignal to active
  handlers. A process crash after the side effect but before ACK can cause replay;
  receiver deduplication is mandatory.

## Producer vertical slice

createContactWithOutbox() is the first migrated producer. It writes the
contact, audit event, outbox event (caller-stable UUID), operation receipt and
committed operation state in one existing TX-2. The same Idempotency-Key replays
the receipt without a second contact or event. An abort rolls back contact,
audit and outbox together. This does not migrate legacy emitEvent call sites;
they remain explicitly legacy until each is moved into its own TX-2 boundary.

## Disposable worker process and crash/replay acceptance

`web/scripts/outbox-worker-disposable.mjs` is a separate process entrypoint
for isolated PostgreSQL integration tests only. It fails closed unless both
`AIWS_OUTBOX_DISPOSABLE=1` and `AIWS_TAC_ENV=test` are set, loads one
owner-only 0600 TAC keyring file, and establishes a fresh Tenant TAC for each
database transaction. It accepts only `contact.created` and writes the
receiver receipt to the fixed disposable table
`public.txcore_outbox_receiver_dedup_test`. It contains no SMTP, webhook,
Telegram, workflow, or production adapter.

The process test starts the executable as a child process, commits the receiver
dedup row, and terminates with exit code 86 before Outbox ACK. It then expires
the lease, starts a new process, and verifies that the second delivery is
deduplicated by event UUID and ACKs the event. The final assertion requires
two Outbox attempts but exactly one receiver-side row and a delivered event.
This exercises a real process boundary and crash-before-ACK window, not merely
an in-process callback pause.

Run the PostgreSQL-backed test through the existing CI matrix. For a manually
provisioned disposable test harness, the integration suite sets the required
environment and invokes the executable directly; do not point this runner at
staging or production. The npm command `npm run outbox:disposable` is exposed
for controlled test invocation and remains guarded by the two mandatory
environment flags.

## Acceptance

The CI TXCORE cluster matrix runs this extension on disposable PostgreSQL 16
and 17 after the exact TC baseline. It verifies migration re-run/no-op and
registry unit tests, then live tests for service actor active/revoked access,
cross-Tenant denial, membership prohibition, unrelated business-table denial,
registry secrecy, immutable event payload, TX-2 producer commit/replay/rollback,
concurrent SKIP LOCKED claims, lease expiry/reclaim, stale token fencing,
bounded retry and dead-letter, and audit history.

No production/staging DDL, service identity provisioning, email/webhook dispatch,
or customer data is part of CI or this implementation.


## Adapter contract and bounded delivery

The worker accepts an adapter with the following contract:

- Each invocation receives the immutable event identity/type/payload and
  `idempotencyKey` equal to the stable Outbox event UUID.
- Each invocation receives an AbortSignal composed from worker shutdown and a
  per-delivery deadline. The default deadline is 30 seconds; deployments may
  choose 100..300000 ms.
- A successful adapter promise permits token-fenced ACK. A thrown error,
  rejected promise, or timeout is recorded through the existing token-fenced
  failure API and follows the OX retry/backoff/dead-letter policy.
- Adapters must stop local work when aborted where possible and MUST make
  receiver effects idempotent by the supplied UUID. Abort/timeout cannot undo
  a remote side effect that has already committed.
- Shutdown prevents another claim cycle, aborts the active adapter, and the
  failed claim remains retryable unless the OX attempt limit has been reached.
  A stale completion cannot ACK a later claim because ACK remains fenced by
  the claim token.

`web/lib/server/workers/outbox-adapter.ts` defines the typed contract and
`deliverWithTimeout` enforces the deadline. Unit tests cover successful
invocation, stable idempotency key propagation, timeout abort, shutdown
propagation, already-aborted shutdown, and invalid timeout rejection.

This is still an adapter boundary only: no SMTP, webhook, Telegram, or other
production transport is implemented or enabled by this change. The disposable
receiver remains the only executable receiver in the acceptance harness.

## OX-0004 audited dead-letter replay

A terminal `dead` event can be replayed only through
`app.fn_outbox_replay_dead`. A separately provisioned non-superuser LOGIN
principal must be a member of the NOLOGIN/NOBYPASSRLS role
`aiws_outbox_replay_admin`; the role has EXECUTE only and no outbox or audit
table DML. The CLI uses `TXCORE_OUTBOX_REPLAY_ADMIN_URL`, checks the database
principal and role membership, and invokes the function under
`SET LOCAL ROLE aiws_outbox_replay_admin`.

Example (the replay UUID is the caller's stable idempotency key):

    python infra/txcore/extensions/outbox_worker/outbox_replay_admin.py \
      --tenant TENANT_UUID --event EVENT_UUID --replay-id REPLAY_UUID \
      --change-ref change-ticket-789 --reason "Corrected downstream configuration"

The function captures `session_user` as operator identity; CLI-supplied values
are not authentication. It requires an active Tenant and Tenant-control row,
locks the event, accepts only an unclaimed `dead` row, and caps replay at three
generations. Audit insertion and transition to `pending` are atomic. Prior
attempt count and generation remain in the append-only, forced-RLS audit table.
An identical replay UUID and identical arguments return the prior generation;
reuse with altered arguments is rejected. Event UUID, payload, Tenant,
Workspace and producer metadata remain unchanged, so receivers MUST continue
deduplicating on the original event UUID.

This capability is not provisioned or invoked in staging/production by this
repository change. The new role remains NOLOGIN until separately approved.


## Graceful loop shutdown acceptance

The PostgreSQL integration suite also exercises the long-running
`runOutboxWorkerLoop` lifecycle. It starts a bounded batch, aborts the process
signal while one adapter is active, verifies the adapter receives cancellation,
and verifies both the active delivery and not-yet-dispatched claims are returned
through the token-fenced failure API. The fixture first clears only its own
Tenant's prior retryable test rows so the two shutdown claims are deterministic.
This is disposable acceptance only; it does not create or enable a production
worker process.
