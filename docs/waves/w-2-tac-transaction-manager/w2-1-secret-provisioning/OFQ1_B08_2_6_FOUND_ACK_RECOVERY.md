# OFQ-1 B-08.2.6 — FOUND ACK Retrieval and Verification

**Status:** Read-only retrieval protocol and verification contract implemented; no provider adapter or cursor mutation.

## Required flow

1. Verify the signed lookup receipt under the external-audit-lookup key purpose and exact request digest.
2. Require status FOUND. ABSENT and UNKNOWN cannot enter this path.
3. Fetch the original ACK by the immutable event ID from the lookup receipt. Do not synthesize a replacement ACK or accept a newly appended event as a substitute.
4. Verify the ACK signature, signer purpose/identity, idempotency key, event type, correlation ID, target, payload digest, sequence and predecessor digest.
5. Require ACK event ID and event digest to equal the signed FOUND receipt.
6. Load a fresh signed cursor and verify it; require the ACK to be exactly its next sequence and extend its last event digest.

Only after these checks may a later, separately authorized workflow call the existing one-shot cursor CAS. This increment itself is read-only and does not advance the cursor. An uncertain cursor CAS must use the existing fresh-cursor reconciliation path; never append the audit event again merely because cursor advancement was uncertain.

## Failure behavior

Missing ACK, provider timeout, mismatched event identity/digest, invalid signature/key, stale or wrong cursor, sequence gap, predecessor mismatch, or any unavailable trust dependency is a hard stop. Retain the execution hold and reconcile; no fallback ACK, blind append, or cursor advancement.

## Boundaries

The protocol defines a read-only fetch_original_ack(event_id) operation only. It does not implement a provider, transport, persistence, ACK retention policy, cursor store, execution hold, mutating runner, cross-system transaction or HA fencing. Provider evidence must establish immutable event-ID lookup, retention, read-after-write behavior and signed response authenticity under independent review.

No SQL/DDL, database, credentials, CI secrets, staging or production operations. Independent security acceptance remains OPEN.
