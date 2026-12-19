# OFQ-1 B-08.2.1 — Attempt-Bound Approval Contract

**Status:** Implemented at the Python trust-library boundary; production authorization remains disabled.  
**Branch:** `security/ofq1-b08-2-1-approval-audit`

## Implemented

The `Approval` signed envelope now includes four mandatory authorization dimensions:

- `attempt_id`: unique immutable execution-attempt identity;
- `requester_identity`: principal requesting the operation;
- `executor_identity`: principal that would execute the operation;
- `policy_version`: immutable version of the separation-of-duties policy applied.

All four fields are included in `approval_signing_bytes()`. Altering any field invalidates the Ed25519 signature. Validation rejects missing, empty, padded or malformed values. Requester and approver must differ; executor and approver must differ.

`Ed25519ApprovalVerifier.consume_once()` now requires the expected attempt and all three principal/policy values from its caller, compares them exactly with the signed approval, enforces separation of duties again at consumption time, and only then proceeds to signature verification and one-time nonce reservation.

The `ApprovalVerifier` protocol and deny-by-default implementation signature were aligned with the stronger contract. Tests cover missing attempt/policy data, requester/approver and executor/approver collisions, attempt/principal/policy substitution, and signature invalidation through the canonical signing envelope.

## Security boundary

This change closes the library-level gap where an approval could authorize an operation tuple but was not cryptographically bound to one execution attempt and the relevant principals.

It does **not** implement:
- a production approval issuance or policy service;
- authoritative identity proof for requester, approver or executor;
- independent dual-control workflow or emergency exception governance;
- production key registry or durable nonce-store adapter;
- external audit ACK cryptographic verification, sequencing or tamper-evident persistence;
- execution hold, HA fencing, PostgreSQL DDL routine, journal bootstrap or a mutating runner.

A caller cannot make identities trustworthy merely by passing strings. Concrete identity and policy adapters must establish those principals independently and be reviewed. No execution entrypoint currently consumes this verifier.

## Explicit non-authorizations

No SQL/DDL, database, journal, role/grant/ownership, CI secret, runtime configuration, staging or production operation is included or authorized. Independent security review remains mandatory. All platform-dependent cases remain BLOCKED until providers are selected and concrete adapters exist.
