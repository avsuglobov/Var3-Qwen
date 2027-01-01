# CORE inbound domain transaction integration — implementation gate assessment (2027-01-01)

## Request

Implement a transaction-aware domain-write API and connect real IMAP and Telegram consumers without claiming atomicity where none exists.

## Existing foundations confirmed on CORE

- `web/lib/server/tx/tm.ts` already implements the TX-1/TX-2 command protocol: durable operation registration, payload hash/idempotency, conditional execution claim, Tenant/Workspace generation fences, receipt, audit and transactional Outbox in the same TX-2.
- `web/lib/server/tx/pool.ts` exposes the dedicated `aiws_app` pool and intentionally fails closed unless `AIWS_TXCORE_RUNTIME_ENABLED=true`, `AIWS_TXCORE_DATABASE_URL`, required TC relations/functions, RLS policies and least-privilege role are present.
- `web/lib/server/tx/context.ts` only derives a user principal after successful W-3.1 request authorization. It rejects non-UUID actor/tenant/workspace IDs; no identity is guessed.
- `web/lib/server/tac/canonical.ts` supports only tenant/workspace scope and requires UUID actor/tenant IDs.
- `TC-0103` defines durable `app.transactional_inbox` and `app.audit_events`; audit actor types include `user|operator|system|webhook|worker`.
- `TC-0104` defines normalized `app.leads`, `app.contacts`, `app.conversations`, `app.messages`, `app.email_messages` and `app.channel_messages`. These are the correct transactional write targets; the legacy application snapshot is not.
- Existing `web/lib/server/inbound-delivery.ts` writes to legacy `public.inbound_delivery_inbox` and invokes a caller callback on the legacy Postgres pool. It is not the TC Inbox and does not make legacy Store mutations atomic.
- Existing `mail/ingest.ts` and `telegram/handle.ts` write through `getServerStore().api` (synchronous snapshot API over PostgreSQL write-behind), then fire-and-forget `emitEvent`. Neither uses TX-2.

## Hard blockers to safe consumer wiring

1. **No trusted worker TAC issuance path.** `executeServerCommand(req,...)` requires an authenticated user HTTP request. IMAP/Telegram pollers have no Request. Telegram webhook is intentionally an anonymous/public route. Reusing the user request resolver or inventing actor identity would be a privilege escalation.
2. **TAC's database trust model currently requires an active `app.users` actor.** `app.fn_actor_establish` rejects any actor not present as an active user. Merely changing audit `actor_type` to `worker` is insufficient: the actor establishment and RLS membership policies still need a scoped service-principal contract.
3. **No approved per-Tenant service-principal mapping/policy is present in runtime code.** A synthetic user with tenant_admin membership would overgrant. A global worker context would cross Tenant boundaries. This needs an explicit least-privilege design and owner-approved identity/provisioning contract.
4. **Legacy IDs are not universally proven TC UUIDs.** The current bridge rejects non-UUID actor/tenant/workspace identifiers. The worker must resolve each Workspace through an approved durable W-3→TC mapping; never cast or infer IDs.
5. **The TC schema/runtime is separate from the legacy Store.** TC writes cannot be mirrored into the legacy snapshot by a second write and still be called atomic. The correct cutover is a single authoritative TC write plus a read adapter/projection, not dual-write. The app's current channel UI still reads the snapshot collections.
6. **External effects must leave TX-2.** IMAP fetch, Telegram getUpdates/webhook parsing/media download, STT/LLM and Bot API sends must not be held inside the DB transaction. TX-2 should atomically write inbox application state, leads/contacts/conversation/message rows, audit and outbox; outbox workers perform remote effects after commit.

## Safe implementation sequence

### Gate A — approve worker identity contract
- Define a distinct service actor model with immutable service identity, per-Tenant/per-Workspace grant scope, revocation generation and audit actor type `worker` or `webhook`.
- Extend TAC issuance and DB `fn_actor_establish`/RLS in a reviewed, additive migration while preserving byte-identical v1.5.1 reference slices; do not make a service actor a tenant_admin user.
- Provision keys and service principals outside source control, under the existing owner approval and attestation workflow. Do not put key material or DSNs in GitHub files.

### Gate B — implement provider command handlers on existing TX-1/TX-2
- Add `channel.mail.ingest` and `channel.telegram.ingest` command namespaces, each with canonical payload hashes and stable provider idempotency keys.
- Within TX-2: insert/claim `app.transactional_inbox`; upsert/resolve `app.contacts`; create or link `app.leads`; create/link `app.conversations`; insert `app.email_messages` or `app.channel_messages`; insert `app.audit_events`; enqueue `app.transactional_outbox`; mark inbox applied with `applied_by_operation`.
- Preserve provider-specific uniqueness constraints and return replay receipts. Cursor advancement must be monotonic and tied to the same committed operation (using `app.integration_cursors` only after a stable tenant_integration mapping exists).
- Keep STT, LLM and Telegram sends outside TX-2; enqueue any reply/notification request to Outbox.

### Gate C — route and read migration
- Pollers/webhook validate provider credentials and persist raw normalized inbox payload before acknowledging. A worker claims/leases the event, applies the domain command, then conditionally marks it applied using claim token.
- Add a TC-backed read adapter for mail/Telegram collections before enabling TC writes for live tenants. Do not dual-write TC and `workspace_kv`.
- Keep legacy routes in read-only compatibility until parity and cutover checks pass.

### Gate D — acceptance
- PG16 + PG17: duplicate/reordered deliveries, same key/different hash, concurrent same event, rollback, crash before/after commit, unknown COMMIT acknowledgement, cursor regression, stale claim token, Tenant/Workspace revoke race, cross-Tenant denial, restart recovery.
- Verify API/read parity before feature-gate enablement. Runtime remains fail-closed by default.

## Decision / current action

No source code or migration was changed in this assessment. The implementation was stopped before unsafe worker wiring because no scoped service-principal contract exists, and the current request-only user TAC path cannot authorize background pollers or anonymous Telegram webhooks. This is a security prerequisite, not a test failure.

The owner request authorizes implementation work in the CORE branch, but does not supply or approve a worker principal identity model, production/staging credentials, TAC key provisioning, or schema deployment. Do not enable `AIWS_TXCORE_RUNTIME_ENABLED`, apply migrations to shared databases, or use legacy Store writes as a substitute.

Next smallest safe code change after Gate A approval: implement and test the service-principal TAC path plus worker-only `executeSystemCommand`/tenant-scoped command entrypoint; only then add the two domain command handlers and provider adapters.
