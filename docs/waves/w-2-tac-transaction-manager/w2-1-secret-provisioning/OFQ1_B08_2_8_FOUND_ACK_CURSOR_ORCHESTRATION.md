# OFQ-1 B-08.2.8 — FOUND ACK cursor recovery orchestration

Status: implementation increment; contract-level only.

## Flow

1. Load one fresh cursor from the authenticated cursor store.
2. Verify FOUND lookup receipt, original ACK, immutable append request and cursor.
3. If cursor is already exactly at the ACK head, return `ALREADY_ADVANCED`; do not CAS.
4. If cursor is exactly at the ACK predecessor, call the existing `advance_cursor_once()` exactly once.
5. On a valid receipt, return `ADVANCED`.
6. If CAS outcome or receipt is uncertain, load a fresh cursor and call
   `reconcile_cursor_advance()`. Return `RECONCILED_ADVANCED` only for the exact
   successor. If the prior cursor remains, return `STOP_NOT_ADVANCED`; this
   orchestrator does not retry.

Any divergence, untrusted evidence, failed fresh read, or unsupported result is
a hard stop. No second external audit append is performed.

## Boundaries

This composes existing trust contracts; it does not implement a production
cursor store/provider, ACK retrieval transport, approval provider, external
audit persistence, execution hold, HA fencing, SECURITY DEFINER journal,
mutating DDL runner, or secret delivery. Adapter flags are not independent
proof. No SQL/DDL, database, staging, or production operation is included.
Independent security acceptance remains OPEN.
