# CORE inbound delivery foundation — 2027-01-01

Branch: `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`
Exact HEAD: `6a139d67e2089ca55c5abb4e24380a34f11cfb00`

## Implemented in this slice

- PostgreSQL schema version advanced to 10.
- Added `inbound_delivery_inbox`, uniquely scoped by Workspace + provider + source ID, with payload SHA-256 and receipt/processed timestamps.
- Added `inbound_source_cursors` with a monotonic numeric cursor order so a delayed concurrent worker cannot regress an IMAP UID / Telegram offset.
- Added `withInboundDeliveryTransaction()`: inserts the unique receipt, calls a caller-supplied SQL transaction callback, advances the cursor, and marks the receipt processed under the existing Tenant lifecycle fence and one PostgreSQL transaction. A repeated key with a different payload is rejected.

## Critical limits — not complete

- The existing Store API is a synchronous snapshot adapter backed by PostgreSQL write-behind. This slice does **not** make its `messages/leads/events` methods transaction-client-aware.
- IMAP, Telegram poll/webhook and generic inbound webhook handlers are **not yet migrated** to `withInboundDeliveryTransaction()`; their message/lead/event writes and provider cursor updates are therefore not yet proven atomic.
- Existing Outbox runtime still dispatches only `webhook` and `export`. SMTP, Telegram and CalDAV durable adapters are not implemented.
- No PG16/PG17 integration tests for concurrent provider delivery, crash/replay, cursor monotonicity, revoke races or recovery have been added in this slice.

## Verification

CORE hosted E2E run #569 (`53105187443`) for exact SHA `6a139d6...` was **pending** when this report was written. No PASS claim is made. CI and PG16/PG17 evidence must be recorded against this exact SHA or a later exact HEAD.

## Next implementation order

1. Introduce a transaction-scoped PostgreSQL Store API so message, lead, event and cursor mutations all use the same supplied client; avoid the current write-behind queue inside transactional ingestion.
2. Port IMAP by account/folder/UID and Message-ID, Telegram by update_id and chat/message_id, and webhook by provider delivery ID. Keep remote fetch/normalization outside the DB transaction; perform receipt + relational mutations + cursor advancement inside it.
3. Extend the encrypted Outbox with typed SMTP, Telegram and CalDAV payload adapters. Keep network calls outside DB transactions, stable provider idempotency keys, lease-owner/token fenced ACK, bounded retries and dead-letter handling.
4. Add PG16/PG17 concurrent duplicate, crash-after-remote-accept-before-ACK, stale-ACK, revoke-vs-in-flight, cursor regression and restart-recovery tests.

**Readiness: NO-GO.** This is an additive foundation, not completed inbound/outbound delivery migration. No production rollout, deployment, merge or customer-data admission.
