# CORE — background handlers and external-effects audit

**Date:** 2027-01-01  
**Assigned branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`  
**Exact CORE HEAD:** `fe9941efce223d3061ca45c57a30464509e0227d`  
**Status:** IMPLEMENTED (workspace poller throttle fix) / IN PROGRESS (remaining effect boundaries).

## Implemented

- Calendar and Telegram poller timestamps were global to the process. Since `runTickAcrossWorkspaces` iterates active Workspaces sequentially, the first Workspace could suppress all later Workspaces for the full configured interval.
- Added Workspace-keyed interval claims in `web/lib/server/workspace-poller-state.ts`; both pollers use the active ALS Workspace ID and retain a separate `default` key for legacy mode.
- Added `web/tests/workspace-poller-state.test.ts`: cross-Workspace independence, independent intervals and exact boundary behavior.
- CORE commit: [fe9941e](https://github.com/avsuglobov/Var3-Qwen/commit/fe9941efce223d3061ca45c57a30464509e0227d).

## Audit findings / next implementation gates

| Area | Finding | Required next control |
|---|---|---|
| Calendar / CalDAV | Remote PUT/REPORT, followed by direct calendar event writes and secrets status updates. Poller-only point check does not serialize writes with lifecycle revoke. | Separate remote plan/fetch from short fenced DB apply; durable CalDAV PUT outbox; only advance sync status after durable apply. |
| Mail / IMAP | Direct `mailPollTick` callers bypass poller assertion. Lead/email writes, cursor advancement, status and event fan-out are not one idempotent fenced unit. SMTP is point-check-then-send. | Service-boundary lifecycle validation; atomic message dedup + lead/email/cursor + outbound enqueue; durable SMTP delivery. |
| Telegram polling | Direct API route invokes ingest without scheduler assertion. Ingest and offset/status writes are not transactionally serialized. | Fenced update-id dedup + inbox/lead/offset writes; durable Bot API replies/callback effects. |
| Telegram webhook | Path identity is resolved before processing; update writes and Bot API reply/CSAT callbacks can race revoke. | Fenced durable acceptance and update-id dedup before 200; queue outbound effects. |
| Generic incoming webhook | Initial assertion precedes route processing and `touchHook`; no atomic durable idempotency + event acceptance boundary. | One short acceptance transaction and dedup record, with success only after durable commit. |
| Event bus | PostgreSQL webhooks already enqueue durable Outbox. Notification and workflow writes remain store-API operations after point check; SMTP calls directly after another point check. | Fence local writes at their actual service boundary; durable SMTP outbox; idempotent workflow action journal. |
| Workflows | Event/schedule actions create leads/tasks/notifications and update run journal directly. | Transactional idempotency + fence around action and journal; schedule lease/dedup. |
| HTTP export | PostgreSQL path durably enqueues export with stable key; legacy direct HTTP path is rejected for PostgreSQL. Outbox worker has lifecycle/lease fencing and bounded request timeout. | Retain revoke-vs-claim/send/ack crash tests on PG16/17; verify no stale lease acknowledgement. |
| CSV/XLSX export | Read endpoint checks role at entry; response generation may overlap membership/lifecycle revocation. | Define response-start authorization boundary or serialize Tenant-scoped export generation. |
| Backups | Global and per-Workspace backup paths need independent scope/revocation verification. | Prove scheduled backup cannot cross Tenant boundary or execute for revoked mapping. |

## Constraints

Do not hold a DB transaction open across IMAP/CalDAV/Telegram/SMTP/HTTP calls. Fetch externally, then use a short transaction for lifecycle/membership validation, idempotency, protected DB mutations and durable outbound enqueue. A point-in-time assertion is not a substitute for a row-lock fence. Exercise duplicate delivery, revoke races, lease expiry and stale ACK on PostgreSQL 16 and 17.

## CI

- Exact SHA `fe9941efce223d3061ca45c57a30464509e0227d`: CI #53104392671 — queued at report time.
- No PG16/PG17 PASS is claimed until exact-SHA jobs complete.
