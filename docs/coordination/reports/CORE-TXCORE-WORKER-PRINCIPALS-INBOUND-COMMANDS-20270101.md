# CORE TXCORE Workspace Worker Principals and Inbound Commands — 2027-01-01

## Status

**IMPLEMENTED IN CORE SOURCE / ACCEPTANCE PENDING / REAL ROUTE AND READ CUTOVER NOT ENABLED.**

CORE branch: `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`  
Exact source HEAD: `d814101f3e31a24db3391139d72f6f4f6f479d4a`

This supersedes the earlier “blocked before source changes” assessment for the worker identity and command foundation. It does **not** certify CI, provision a real service principal, switch the current IMAP/Telegram consumers, or enable TXCORE runtime.

## Implemented

### 1. Workspace-scoped worker/webhook identity

Additive migration: `infra/txcore/w4/TC-W4-003-worker-principals.sql`.

- New `app.worker_principals` registry. A principal has one immutable UUID, one exact Tenant, one exact Workspace, one type (`worker` or `webhook`), one unique dedicated TAC key ID, an expiry, status, revocation timestamp and generation.
- Principal UUIDs are rejected if they already exist in `app.users`. No synthetic users, tenant-admin memberships, workspace memberships or global service actor are created.
- Worker and webhook key IDs use distinct namespaces (`tac-YYYYMM-inbound-worker-N` and `tac-YYYYMM-inbound-webhook-N`). A key ID registered to a service principal is reserved from user TAC authentication.
- `fn_actor_establish` accepts a worker/webhook only when actor UUID, Tenant, Workspace and dedicated key ID match the active DB grant. Actor type is resolved from the DB, not caller input.
- The existing TAC v1 canonical byte contract is unchanged. The application issuer has a typed worker assertion path and checks that the supplied key ID matches the grant.
- DBA-only `fn_worker_principal_create` and `fn_worker_principal_revoke` require `session_user = 'postgres'`. Creation is limited to active Tenant/Workspace scopes and a maximum 90-day expiry.
- Revocation is terminal: active → revoked only, generation increments, identity/scope/key binding cannot be edited, records cannot be deleted, and the dedicated signing key is disabled/retired in the same DB transaction.
- TX-1/TX-2 establish the service TAC and hold a share lock on the principal and key. Revocation waits behind an in-flight operation; after commit, new assertions fail.

The new Workspace inbound principals are intentionally **distinct** from SECURITY OX-0001's Tenant-scoped Outbox delivery actors. They do not claim, read or deliver Outbox rows. OX-0001/OX-0002 and the SECURITY branch were not modified.

### 2. Least-privilege RLS

The migration creates a fixed allowlist for the inbound operation protocol and domain tables only.

- SELECT/INSERT/UPDATE policies are separate; there is no worker DELETE policy.
- Audit is INSERT-only for the service actor.
- Transactional Outbox is INSERT-only for the inbound producer. It cannot read, update, claim or deliver Outbox rows.
- Provider cursors have a separate worker-only policy. Webhook principals cannot read or advance polling cursors.
- Tenant and Workspace control rows must remain active. RLS predicates fail closed for inactive scopes.
- Unrelated tables (including users, memberships, tasks, agents, documents and workspace settings) are not in the worker policy allowlist.

The migration also adds the Telegram chat identity uniqueness rule and a TC-owned provider cursor table. Cursor order cannot regress; an IMAP UIDVALIDITY epoch change is rejected until an explicit reset.

### 3. Provisioning/configuration support

- `infra/txcore/manage_worker_principal.py` is a DBA-only create/revoke utility. It reads `TXCORE_WORKER_ADMIN_DSN` from the approved environment; the DSN is not accepted on argv or printed.
- `trustedWorkerGrantFromEnvironment()` reads the immutable principal, Tenant, Workspace, type and dedicated TAC key ID from deployment-injected configuration.
- No real principal, TAC key, DSN or credential was provisioned or committed.

### 4. Transactional IMAP and Telegram commands

New module: `web/lib/server/tx/commands/inbound.ts`.

- `executeInboundMailCommand` accepts a worker grant only.
- `executeInboundTelegramCommand` accepts a worker or webhook grant; webhook deliveries cannot advance the polling cursor.
- In one TX-2 transaction, each accepted event writes/claims TC Inbox, resolves/creates Contact + Lead + Conversation, writes the provider record and normalized Message, appends Audit, enqueues Outbox, advances the provider cursor where applicable, and marks Inbox applied.
- Provider identities and payload hashes are stable. Same-key/different-payload deliveries conflict; replays are idempotent; provider-level duplicates do not create a second normalized message; conflicting stored content fails closed.
- Cursor updates are monotonic. A changed IMAP UIDVALIDITY epoch is rejected instead of silently resetting or regressing.
- External IMAP fetches, Telegram API calls, media downloads, STT/LLM and outbound sends remain outside TX-2. Only durable intent is written to Outbox.

### 5. TC-backed read adapter

New module: `web/lib/server/tx/read-inbound.ts`.

- Reads normalized Leads, Conversations, Messages, Email Messages and Telegram Messages from TC under a fresh TAC/RLS context.
- TAC establishment occurs in a short setup transaction; domain reads run in a separate `READ ONLY` transaction.
- The adapter does not read or write the legacy snapshot Store and is exposed both for an authenticated W-3.1 request context and for an explicitly supplied pool in integration tests.

## Not yet switched on

The current `web/lib/server/mail/ingest.ts` and `web/lib/server/telegram/handle.ts` still use the legacy snapshot Store. Existing UI/API reads also still use the legacy Store contract. They have **not** been dual-written and have **not** been cut over.

The remaining integration gate is explicit W-3→TC scope mapping and deployment configuration. Legacy identifiers are not universally proven to be TC UUIDs; no ID is cast or guessed. The runtime grant loader is ready, but no per-Workspace principal/key/config has been provisioned. The read adapter exists, but existing UI/API routes have not yet been switched to it.

Therefore:
- Do not enable `AIWS_TXCORE_RUNTIME_ENABLED`.
- Do not run TC-W4-003 against staging/production without a separate approved migration plan.
- Do not wire real pollers/webhooks until the exact Workspace mapping and grant are provisioned.
- Do not add a legacy Store dual-write. The cutover must be TC-only for the affected read/write path.

## Tests and CI

The W-4 PostgreSQL integration suite was extended to cover:
- service identity vs user identity and dedicated TAC key reservation;
- exact Tenant/Workspace isolation and RLS allowlist;
- no Outbox read/delivery and no worker deletes;
- webhook audit type and webhook cursor denial;
- IMAP/Telegram atomic records, replay, same-key/different-payload conflict, provider duplicate handling, monotonic cursors and UIDVALIDITY fail-closed behavior;
- TC read adapter scoping;
- revocation waiting for in-flight TX-2, retiring the key, and denying subsequent assertions.

The W-4 workflow now applies TC-W4-003 and syntax-compiles the provisioning utility. **These tests have been added but were not run in this task.** Exact HEAD `d814101f3e31a24db3391139d72f6f4f6f479d4a` has no push or pull-request Actions runs. No green result is claimed.

No shared/production migration, external provider call, customer data, secret or runtime activation was performed.

## Next safe sequence

1. Approve and provision the explicit legacy W-3→TC Tenant/Workspace mapping and one dedicated inbound worker/webhook key per principal.
2. Provision exact-scope grants using the DBA utility; inject grant/key metadata through the approved deployment configuration.
3. Wire IMAP polling and Telegram polling/webhook to the TC commands only—no legacy dual-write.
4. Switch the corresponding UI/API reads to the TC read adapter and verify read parity before enabling writes.
5. Run the exact-SHA W-4 acceptance matrix on PostgreSQL 16 and 17, including replay, crash, rollback, revoke-race and cross-Workspace denial. Enable runtime only after green evidence and owner approval.

**Readiness remains NO-GO for real-route activation and production use until steps 1–5 are completed.**
