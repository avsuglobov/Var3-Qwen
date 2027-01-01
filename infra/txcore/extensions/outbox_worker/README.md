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
- migrate.py — independent, checksummed, ordered, atomic migration runner.
- test_migrate.py — migration registry unit tests.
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
    python -m py_compile infra/txcore/extensions/outbox_worker/migrate.py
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
2. An authorized deployment principal inserts one row into
   app.outbox_service_actors(tenant_id, actor_id, created_by). The trigger
   rejects inactive users and any existing membership; registration is audited
   in app.audit_events.
3. Supply the actor ID, exactly one Tenant ID, and a dedicated worker-only TAC
   key ID through the approved secret/configuration channel. Load that key only
   into the isolated worker process keyring, not the web application process.
   The worker uses the existing signed Tenant TAC protocol. It never enumerates
   Tenants or receives raw signing-key bytes through task payloads.
4. Revoke with the one-way active -> revoked update and an administrative
   revoked_by value. Revocation is audited, immediately removes RLS/function
   authorization, and the identity can never receive ordinary membership or be
   reactivated. Use a new service identity for replacement.

The runtime role does not read or mutate the registry. No new LOGIN role,
BYPASSRLS role, manager membership, or broad business-table grant is introduced.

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
