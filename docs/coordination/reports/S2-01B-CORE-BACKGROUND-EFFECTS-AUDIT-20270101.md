# S2-01B-CORE — Background handlers and external-effects audit

**Date:** 2027-01-01  
**Branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`  
**Audit base:** `d6dfaa68b6ba39eccb0b43ddc398e51059a227e8`

## Scope

Reviewed calendar/CalDAV, IMAP mail ingestion, Telegram long polling and webhook ingestion, incoming generic webhooks, event bus (notifications, SMTP and outbound webhook), workflow automation, HTTP export and the durable outbound outbox. The audit distinguishes database writes from external network effects: a point-in-time lifecycle assertion is not a transaction fence, and an open DB transaction must not span an unbounded remote call.

## Fix included in this commit

- Calendar and Telegram poller throttle timestamps were process-global. Since `runTickAcrossWorkspaces` executes Workspace ticks sequentially, the first active Workspace could suppress all later Workspaces for the full configured interval.
- Added a Workspace-keyed interval claim helper and regression tests for cross-Workspace independence, per-Workspace throttling and exact interval boundaries.
- Calendar and Telegram pollers now use the active Workspace ID from AsyncLocalStorage. Default/legacy mode retains its own `default` key.

## Findings requiring follow-up implementation

| Area | Observed path | Finding / required control |
|---|---|---|
| Calendar | `calendar/poller.ts` → `syncAllAccounts` → `runCalendarSync` | CalDAV PUT/REPORT are remote effects/reads; event create/update and sync status writes occur after only a poller-level point check. Split into remote fetch/plan, fenced bounded DB apply, and durable outbound CalDAV PUT delivery. Account cursor/status updates must be workspace-scoped and revocation-aware. |
| Mail | `mail/poller.ts` and direct `POST /api/mail/poll` → `mailPollTick` | IMAP fetch is remote; lead/email writes, cursor advancement, lastOk/lastError and emitted events are separate writes. The exported ingest function can be called without going through the scheduler's assertion. Add fence at the ingest service boundary; atomically persist message/lead/idempotency and cursor; never advance cursor if protected writes fail. SMTP notifications must be durable, not point-check-then-send. |
| Telegram polling | `telegram/poller.ts`, direct `POST /api/telegram/poll` → `telegramPollTick` | Poller-level assertion does not cover direct route callers. Ingest, offset advancement, CSAT callback effects and lastOk/lastError need guarded persistence. |
| Telegram webhook | `POST /api/hook/telegram/[workspaceId]/[botId]` → `handleTelegramUpdate` | Route resolves identity before processing but does not revalidate lifecycle at the write boundary. Message/lead writes, callback answer/edit requests and automatic Bot API replies are not one durable workflow. Persist update-id dedup + inbox writes under lifecycle serialization; queue replies/callback effects durably. |
| Generic incoming webhook | `POST /api/hook/[id]` | Initial assertion precedes secret checks, routing, event publication and `touchHook`; lifecycle may change before the later writes. Hook delivery needs a durable idempotency record and fenced acceptance transaction; response must reflect durable acceptance. |
| Event bus | `emitEvent` | Notification creation and workflow actions use store APIs after a point check, not the transaction callback. Webhook delivery correctly enqueues a PostgreSQL outbox row. SMTP still calls `notifyEvent` directly after a second point check: migrate SMTP to durable delivery or fail closed for Tenant-bound PostgreSQL contexts. |
| Workflow automation | `runWorkflowRules` / `executeRule` and schedule worker | Create-lead/task/notification actions and run journal writes are direct store API calls. Event-triggered and scheduled execution need a transactionally fenced, idempotent action boundary; do not rely on `emitEvent`'s earlier assertion. |
| HTTP export | `sendOutboundExport` → `enqueueOutboxDelivery` → outbox worker | PostgreSQL HTTP export is durably enqueued and uses stable idempotency keys; worker lifecycle checks are present. Keep the request timeout bounded and test revoke-vs-claim/send/ack races. The legacy direct HTTP path must remain unavailable for PostgreSQL. |
| CSV/XLSX export | `GET /api/export/[collection]` | Read-only data exfiltration endpoint; authorization is checked at route entry, but long-running export can overlap revocation. Revalidate/serialize access for Tenant-bound export responses or explicitly define response-start as the authorization boundary. |
| Backups | `backups.ts` scheduled/manual paths | Audit global and Workspace backup scopes separately; scheduled backup must not accidentally snapshot cross-Tenant data or run after Tenant revocation. |

## Safety constraints for the next implementation slice

1. Do not wrap CalDAV/IMAP/Telegram/SMTP/HTTP network calls in a long-lived SQL transaction.
2. Use a short transaction to validate Tenant + mapping + relevant membership, persist inbound idempotency and protected DB mutations, and enqueue outbound effects atomically.
3. Outbound workers must claim durable rows with leases, revalidate Tenant/mapping at the send boundary, use stable idempotency keys, and fence acknowledgements against stale lease owners.
4. Inbound webhook acceptance must not return success until the update and its deduplication marker are durable.
5. Exercise revocation races and duplicate delivery on both PostgreSQL 16 and 17; unit tests alone do not prove row-lock semantics.

## Validation

- New unit regression coverage added for Workspace-keyed scheduler throttles.
- Exact-SHA GitHub Actions validation is required after this commit. No PostgreSQL 16/17 PASS claim is made by this report.
