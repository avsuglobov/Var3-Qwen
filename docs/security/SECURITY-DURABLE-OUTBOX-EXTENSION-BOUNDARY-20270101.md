# SECURITY — Durable outbox worker extension boundary

**Date:** 2027-01-01  
**Work branch:** `security/ASYNC-TENANT-ISOLATION-20270101`  
**Baseline HEAD:** `8b1844454a644ab8010fcfac2d08df5282dbcefe`  
**Status:** DESIGN / IMPLEMENTATION GATE — no DDL, migration, worker, or runtime wiring committed.

## 1. Decision from repository evidence

The existing W-1 migration runner is not an extension point:

- `infra/txcore/migrate.py::load_registry()` accepts exactly TC-0101…TC-0108 and rejects any additional migration ID.
- The runner validates an exact ordered-prefix journal and SHA-256 checksums, and applies each phase migration atomically.
- `infra/txcore/run-w1-matrix.sh` validates the immutable v1.5.1 reference slices and runs the 264-case reference matrix plus the W-1 suite.
- TC-0103 labels the app schema slice as verbatim v1.5.1; TC-0108 is the byte-exact security SQL reference. Neither is to be edited to smuggle in a worker extension.
- The W-2 decision register explicitly keeps the W-1 runner dedicated to TC-0101…TC-0108. TC-0301 provisioning is separately handled and must not be coupled to worker provisioning.

Therefore, do not append TC-0109/TC-0302 or another ID to the W-1 runner, edit TC-0108, or apply an unjournaled SQL file.

## 2. Existing extension precedent

The repository already has a separately versioned disposable commercial-outbox implementation under `infra/entitlements/`, with its own SQL, relay and tests. It demonstrates that a bounded subsystem can have a separate source schema, lease state, SECURITY DEFINER API, and test harness without changing the v1.5.1 reference artifacts.

This is a precedent for packaging and test isolation only. Its schema, role model, signature contract, and SQL must not be copied as if they were valid for `app.transactional_outbox`.

## 3. Proposed packaging boundary (requires design review)

Create a separately versioned extension package, not part of the TC-0101…TC-0108 registry:

- `infra/txcore/extensions/outbox-worker/<version>/` — immutable ordered SQL artifacts, manifest/checksums, runner and rollback/recovery notes.
- `infra/txcore/extensions/outbox-worker/tests/` — disposable PG16/PG17 integration suite and role/RLS negative tests.
- A separate extension journal/schema, with strict sequence, checksums, advisory lock, atomic apply+record, fail-closed unknown/gap detection, and repeat/drift verification.
- Explicit prerequisite check: the exact v1.5.1 TC schema/security baseline is present and unchanged.
- No automatic execution from W-1 runner, application startup, or production deploy. No production migration is authorized by this design note.

Before implementation, design review must settle extension ownership, lifecycle/versioning, rollback semantics, deploy principal, privileges, and how the extension's manifest is independently attested.

## 4. Authorization model to preserve

The latest TAC inspection found that `fn_actor_establish()` accepts active `app.users` actors with a valid signed Tenant-scope TAC and does not itself require ordinary Tenant membership. That permits reuse of the existing TAC cryptographic/session contract, but does not grant authorization.

Proposed narrow authorization model:

1. A separate per-Tenant service-actor registry references an active `app.users` identity and Tenant; it has active/revoked lifecycle, audit metadata, and uniqueness constraints.
2. Registered service actors are structurally prohibited from ordinary `tenant_memberships` and `workspace_memberships` (both existing rows and future INSERT/UPDATE paths).
3. A narrowly scoped SECURITY DEFINER predicate checks the current backend-bound TAC actor, exact Tenant, Tenant scope, NULL Workspace, and active registry row. It does not trust caller-controlled GUCs or payload actor IDs.
4. Only `transactional_outbox` receives worker-specific SELECT and constrained UPDATE authority. No SELECT on `users`, memberships, audit, inbox, control-plane, or business tables; no generic manager role; no BYPASSRLS.
5. Worker configuration binds one explicit service actor to one Tenant. It never enumerates Tenant IDs globally.
6. Claim, reclaim, retry, ACK and dead-letter operations are fenced by the current claim token. Direct UPDATE grants, if any, are column-limited; DELETE is denied.

The existing signed TAC/HMAC, nonce, backend binding, session clear and pool hygiene remain unchanged.

## 5. Required state machine and delivery contract

- Claim pending/eligible failed rows using row locking and SKIP LOCKED; issue a fresh random claim token and bounded lease.
- External side effects execute outside the database transaction.
- ACK/fail is conditional on event ID, delivering state and the exact claim token. A stale worker updates zero rows.
- Expired leases are reclaimable with a new token.
- Retry is bounded with explicit backoff; exhaustion becomes durable dead-letter state.
- Stable event UUID is included in every external delivery envelope; receivers must deduplicate. Delivery is at-least-once; exactly-once external effects are not claimed.
- Producer integration is separate from worker delivery: a producer may be migrated only when its domain write and outbox insert share the same TX-2. Do not mark legacy fire-and-forget producers as covered.

## 6. Mandatory disposable PG16/PG17 acceptance

### Principal and RLS negatives
- Active registered actor with exact Tenant TAC can claim only that Tenant's outbox rows.
- Revoked actor cannot claim, reclaim, ACK or mutate.
- Actor cannot gain either ordinary membership; attempted INSERT and UPDATE fail.
- Tenant A actor cannot read/claim Tenant B rows even with forged payload/GUC context.
- Actor cannot read or mutate users, memberships, inbox, audit, operations, receipts, control-plane or business tables.
- No BYPASSRLS, role inheritance, broad table grants, PUBLIC function execution, unsafe search_path or dynamic SQL.

### Concurrency and fencing
- Concurrent workers never own the same live claim token.
- Lease expiry permits a new claim with a different token.
- Old token ACK/fail after reclaim affects zero rows.
- Crash after external side effect but before ACK causes replay; receiver dedupes the stable event UUID.
- Process restart preserves pending/retry/dead state.
- Retry exhaustion is bounded and durably dead-lettered.

### Atomic producer integration
- TX-2 rollback leaves neither domain mutation nor outbox event.
- TX-2 commit leaves exactly one domain mutation and one outbox event.
- Crash after commit but before worker start is recovered after restart.
- Duplicate producer invocation is controlled by operation/event idempotency, not an in-memory Set.
- Each migrated producer is named and tested independently; unconverted producers remain explicitly legacy.

### Regression
- v1.5.1 reference slices and TC-0108 remain byte-identical.
- Existing W-1 264/264 and W-1 suite remain green on PG16 and PG17.
- Extension apply/reapply, checksum tamper, journal gap/unknown ID, interrupted apply rollback, concurrent runner and rollback/recovery tests pass on both versions.

## 7. Explicit non-goals / gates

- No changes to TC-0101…TC-0108, `txcore_schema.sql`, `txcore_security.sql`, or W-1 runner registry.
- No production/staging DDL, migration, service account provisioning, external email/webhook dispatch, or customer data.
- No claim that legacy `emitEvent` producers are transactionally covered.
- No exactly-once delivery claim.
- This document does not itself approve the extension DDL or deploy lifecycle. Design review and a separately versioned implementation/test package are required first.

## 8. Next implementation sequence

1. Review and approve the extension packaging/journal/rollback contract.
2. Implement the per-Tenant service actor registry and outbox-only authorization in the isolated extension package.
3. Build the disposable PG16/PG17 harness and pass all principal/RLS negatives before adding worker DML.
4. Implement claim/lease/token-fenced ACK/retry/dead-letter and crash/replay tests.
5. Migrate one bounded producer end-to-end in TX-2; expand producer coverage incrementally.
6. Publish exact-SHA workflow evidence and a separate Coordination milestone report.

**Current result:** repository boundary and acceptance contract are now explicit; implementation has not started because no compliant extension migration lifecycle exists in the current W-1 runner.
