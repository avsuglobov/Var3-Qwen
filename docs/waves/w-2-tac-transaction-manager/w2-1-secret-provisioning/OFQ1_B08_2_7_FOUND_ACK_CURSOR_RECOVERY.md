# OFQ-1 B-08.2.7 — FOUND ACK cursor recovery classification

Status: implementation increment; contract-level only.

## Purpose

After a signed external lookup returns FOUND and the original signed ACK is
retrieved, classify a freshly loaded, signed cursor without appending another
audit event or blindly repeating a cursor CAS.

## Implemented

- Re-verifies the immutable append request binding, signed FOUND lookup receipt,
  original ACK signature, event ID/digest, sequence, and predecessor.
- Independently verifies cursor signature, stream, target, signer, freshness,
  durability and authenticated assertions.
- Returns `ALREADY_ADVANCED` only when the cursor head is exactly the ACK's
  sequence and event digest. No CAS base is returned.
- Returns `NOT_ADVANCED` only when the cursor is exactly the ACK predecessor.
  The decision carries the verified revision/sequence/digest as the sole
  one-shot CAS base.
- Any divergent, later, stale, unauthenticated, or mismatched state is STOP.

## Explicit non-goals and remaining gates

This helper does not fetch the cursor, retrieve the ACK, append an audit event,
perform CAS, or reconcile an uncertain CAS. The caller must load a fresh cursor
from the future authenticated linearizable store. For NOT_ADVANCED, the caller
may make one call to the existing `advance_cursor_once()`; an uncertain result
must go through `reconcile_cursor_advance()` with a fresh authenticated read.
For ALREADY_ADVANCED, it must not call CAS. No second audit append is allowed.

No production cursor store/provider, CAS persistence, audit provider adapter,
execution hold, HA fencing, SECURITY DEFINER journal, mutating runner, SQL/DDL,
database, staging, or production operation is included. Adapter booleans remain
claims, not independent proof. Independent security acceptance remains OPEN.
