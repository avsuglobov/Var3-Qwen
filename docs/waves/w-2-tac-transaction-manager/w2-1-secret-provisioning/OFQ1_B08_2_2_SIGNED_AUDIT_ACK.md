# OFQ-1 B-08.2.2 — Signed, Sequence-Bound External Audit Acknowledgement

**Status:** Implemented at the Python trust-library boundary; production audit provider and trusted cursor remain NOT IMPLEMENTED.  
**Scope:** Pure validation and cryptographic contract only.  
**No operational authorization:** No database, infrastructure, staging or production activity.

## Problem addressed

The earlier audit acknowledgement contract compared event identity, idempotency key, type, correlation, target and payload digest, and required adapter assertions for durability/authentication. Those booleans alone are not cryptographic evidence and did not prove the event's position in a tamper-evident sequence.

## Implemented

`SequencedAuditAcknowledgement` adds:
- positive, exact sequence number;
- digest of the immediately preceding event;
- digest of the immutable event envelope;
- signing key ID and Ed25519 signature;
- strict durable/authenticated adapter assertions.

`audit_ack_event_digest()` hashes a domain-separated canonical envelope containing event ID, idempotency key, event type, correlation ID, target identity, payload digest, sequence and predecessor digest.

`audit_ack_signing_bytes()` produces a separate domain-separated signing envelope binding the computed event digest, sequence and key ID.

`verify_sequenced_audit_ack()` checks:
1. exact request binding (event type, idempotency key, correlation, target and payload digest);
2. exact expected next sequence and expected predecessor digest;
3. strict boolean durable/authenticated assertions;
4. authenticated, fresh, unrevoked key-registry record with purpose `external-audit-ack`, expected signer identity and validity interval;
5. Ed25519 signature over the canonical acknowledgement envelope.

A gap, fork, stale cursor, altered event, invalid signature, wrong signer, unavailable registry or malformed evidence fails closed. The verifier returns the acknowledged event ID only after all checks pass.

## Trust boundary and limitations

This increment does **not** implement:
- a production append-only audit provider;
- durable atomic sequence allocation / compare-and-swap;
- an authenticated, durable cursor store for `expected_sequence` and `expected_previous_event_digest`;
- provider-side idempotency conflict handling and deduplication;
- externally verifiable retention, replication, backup or tamper-evidence guarantees;
- production key registry, key rotation/revocation propagation or signer identity provisioning;
- execution hold, HA fencing, SECURITY DEFINER routine, journal bootstrap or mutating runner.

The caller must source the expected sequence and predecessor digest from a separately authenticated and durable cursor. A caller-supplied or stale cursor is not a trust anchor. Adapter booleans remain assertions; the provider and cursor implementations require independent review and adversarial integration tests before they can be trusted.

The existing `require_durable_ack()` remains as a compatibility-level shape/binding check; it is not promoted to production security acceptance. A production runner must use the sequence-bound verifier and a reviewed provider/cursor adapter.

## Tests

Added tests cover valid Ed25519 acknowledgement, sequence gaps, predecessor mismatch, event-field/signature tampering, malformed sequence/digests, durability/authentication failure, wrong signer and revoked key. CI results must be evaluated against the exact PR HEAD.

## Explicit non-authorizations

No SQL/DDL, schema, journal, database, role/grant, secrets, runtime configuration, CI secret, staging or production change is included. This PR does not authorize live audit-provider setup or corrective-wave execution. Independent security review remains mandatory.
