# OFQ-1 B-08.2.3 — Authenticated Durable Audit Cursor Contract

**Status:** Python contract and pure verification tests implemented; production cursor store/provider NOT IMPLEMENTED.  
**Scope:** Signed cursor verification, ACK-to-cursor continuity, and strict CAS receipt validation.  
**No operational authorization:** No mutating runner, database, staging or production activity.

## Implemented

- A signed cursor binds stream, target, sequence, last event digest, monotonic revision, issue/expiry times and key ID.
- Cursor signatures use a separate domain and a trusted key purpose of `external-audit-cursor`.
- Verification rejects stale/expired/overlong cursors, target/stream substitution, bad signatures, untrusted/revoked/stale keys and unconfirmed durable/authenticated state.
- ACK-to-cursor validation requires the exact successor sequence and predecessor digest.
- A CAS adapter protocol defines atomic advance from an exact prior revision/sequence/digest to one successor.
- Receipt validation requires exact target, stream, previous revision, next sequence/digest, and strict durable/atomic/authenticated assertions.

## Critical trust boundary

The protocol is not an implementation. No production cursor store, linearizable CAS, provider transaction, HA/failover behavior, durable persistence, retention, authenticated read path or signed cursor issuance service is included. Receipt booleans are assertions and are not proof. Independent security review and adversarial integration tests of the concrete provider/store remain mandatory.

A production flow must not trust a caller-supplied cursor. It must load a fresh authenticated cursor from the reviewed store, verify it, append the idempotent audit event, verify the signed ACK against that cursor, then atomically advance the cursor with CAS. A conflict or unknown outcome is STOP/reconcile, never blind retry. ACK persistence and cursor advancement must have a documented crash/recovery contract; this increment does not claim atomicity across those systems.

## Tests

Pure tests cover signed cursor acceptance, field/signature tampering, stream/target/signer mismatch, expiry/lifetime, ACK sequence/predecessor binding, and strict CAS receipt validation.

## Not included / not authorized

No SQL/DDL, schema, journal bootstrap, database, role/grant, secrets, CI secrets, runtime config, external service, execution hold, HA fencing, SECURITY DEFINER routine or mutating runner. No staging/production actions. Independent security acceptance remains OPEN.
