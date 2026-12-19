# OFQ-1 B-08.2.5 — External Audit Provider Recovery Contract

**Status:** Signed lookup-response contract and pure verification tests implemented. No provider adapter or operational integration exists.  
**Scope:** Recovery after an uncertain append response; idempotency-key semantics; signed FOUND / ABSENT / UNKNOWN classification.  
**No operational authorization:** No mutating runner, SQL/DDL, database, staging or production activity.

## Contract

An append request is immutable and identified by the idempotency key, event type, correlation/attempt ID, target identity and payload digest.

The provider must durably enforce:
1. Same idempotency key plus same immutable request returns the same persisted event and event identity.
2. Same key plus a different immutable request is a permanent conflict; never overwrite or reinterpret.
3. Lookup is authenticated, linearizable with append, and excludes any in-flight append.
4. A signed lookup receipt binds the exact key, immutable request digest, target, lookup ID, observation time, coverage-through time, consistency position, result and provider signing key.
5. Receipt coverage includes the original append attempt start time.

## Recovery states

- **FOUND:** The event exists. Do not retry. Fetch the original sequenced signed ACK and verify its complete request binding, sequence and predecessor against the authenticated cursor before reconciling the cursor. A lookup receipt alone does not advance the cursor.
- **ABSENT:** Only a cryptographically valid, provider-authenticated, linearizable receipt that covers the original attempt and asserts no pending write returns RETRY_SAME_KEY_AND_IMMUTABLE_REQUEST. This permits consideration of a retry, never a changed event or new key.
- **UNKNOWN:** Stop, retain execution hold and reconcile later. Never retry based on timeout, transport failure, cache miss, stale replica or unsigned not-found.

The booleans and consistency-position string in the signed receipt are provider claims, not independent proof of provider behavior. The concrete service must demonstrate linearizability, append/lookup serialization, idempotency retention, replica/failover behavior, signature-key custody and authoritative coverage semantics under independent review. Without that evidence the adapter is not trusted and every lookup fails closed.

## Boundaries

This increment does not implement a provider, persistence, deduplication store, sequence allocator, ACK retrieval endpoint, cursor store, execution hold, cross-system transaction, HA/fencing, key registry adapter or production wiring. It does not claim atomicity between provider append and cursor advancement. FOUND requires the existing signed ACK verification path and fresh cursor reconciliation; this module does not advance either.

## Tests

Pure tests cover signed ABSENT authorization, UNKNOWN and FOUND fail-closed behavior, signature/field tampering, request/key/target mismatch, authority/linearizability/pending-write assertions, coverage interval, future observation and signer identity.

## Not included / not authorized

No SQL/DDL, journal/bootstrap, database, roles/grants, credentials, CI secrets, runtime config, external service, staging or production operations. Independent security acceptance remains OPEN.
