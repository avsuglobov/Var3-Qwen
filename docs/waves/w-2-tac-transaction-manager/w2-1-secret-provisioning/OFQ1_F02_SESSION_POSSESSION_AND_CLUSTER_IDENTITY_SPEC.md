# OFQ-1 F-02 — Session possession and PostgreSQL target identity

**Status:** DESIGN CLARIFICATION — HIGH audit blocker remains OPEN  
**Scope:** requirements and acceptance contract only. No driver adapter, PostgreSQL extension, provider integration, runner, SQL/DDL, database or infrastructure operation is implemented or authorized.

## 1. Finding and decision

The existing `BackendSession` dataclass and `backend_binding_digest()` are caller-provided values. Database name, role names, backend PID and timestamps are observations, not secrets or proof that the verifier observed the exact live connection. A signature over those values proves only that a signer signed the supplied values.

**Decision:** a future target attestor MUST NOT accept a free-standing `BackendSession` or caller-computed digest as proof of session possession. It must obtain evidence through a trusted adapter that owns and uses the exact live PostgreSQL connection being considered for the operation. The connection object, its backend observations and its attestation challenge remain in one trusted call path; callers cannot substitute a second connection or construct the evidence object.

F-02 remains HIGH/OPEN until the selected platform and connection topology provide an independently reviewed, testable mechanism for this property.

## 2. Separate identities — do not conflate

The implementation must distinguish:

1. **Logical target identity** — immutable owner-controlled registry ID (DB-DEV, DB-TEST, DB-STAGE, DB-PROD).
2. **Infrastructure resource identity** — provider/control-plane identity of the actual database service/resource serving the connection, including an incarnation/restore identity where the platform exposes one.
3. **PostgreSQL cluster identity** — PostgreSQL `system_identifier` obtained through a specifically reviewed privileged read-only interface, or equivalent provider-attested cluster identity.
4. **Database identity** — `current_database()`.
5. **Authenticated DB principal** — `session_user`; `current_user` must match the approved execution principal and role switching must be structurally unavailable.
6. **Live backend/session identity** — backend PID and backend start time observed on the exact connection, plus a connection-possession proof.
7. **HA lineage** — timeline/primary/fencing/replication evidence used for authoritative-write and COMMIT reconciliation. A timeline is not a substitute for resource identity.

No single value among DSN, DNS name, hostname, database name, PID, role, PostgreSQL system identifier, timeline, key ID or environment label is sufficient alone.

A physical clone/restore may retain the PostgreSQL system identifier. Therefore cluster system identifier alone MUST NOT distinguish an original target from a restored/cloned copy. Bind the logical target to the protected provider resource identity and an owner-controlled enrollment/incarnation record. A clone/PITR target is quarantined until independently re-enrolled.

## 3. Required connection-possession contract

A production-capable adapter must expose one indivisible operation conceptually equivalent to:

`attest_live_session(connection_handle, target_registry_entry, attempt_context)`

It must:

- accept a connection handle created from the protected target registry, not a DSN or session-evidence object from the caller;
- execute identity observations over that same connection and transaction context;
- obtain a fresh unpredictable challenge from an owner-controlled attestation service for this attempt;
- bind the challenge to the target registry revision, operation/attempt ID, workload identity, TLS peer identity, backend PID, backend start time, database, login/effective role, infrastructure resource identity and cluster identity;
- prove that the attestation service observed or cryptographically verified the challenge response from the same authenticated backend connection, not merely that the client submitted matching strings;
- bind evidence to the exact connection/channel using a selected, documented mechanism (direct authenticated TLS with reviewed channel-binding support, a trusted database-side proof mechanism, or a provider/proxy-signed frontend-to-backend connection mapping);
- reject a proxy/pooler if it cannot prove the frontend connection maps to the attested backend and target resource;
- consume the challenge once, with durable replay prevention, short expiry and explicit UNKNOWN handling;
- return a signed attestation that covers all bound fields, exact issuer/key purpose, registry revision, issue/expiry time, challenge ID and attempt ID;
- fail closed on reconnect, pool checkout to a different backend, transaction-pooling mode, failover, TLS renegotiation/identity change, or any mismatch. Re-attestation is mandatory on a new connection.

The caller must not be able to construct or replace the connection evidence between observation, attestation and mutation. The future runner must retain the exact connection handle and re-check backend identity immediately before the mutation transaction's protected phase.

### Explicitly rejected approaches

- Signing a caller-supplied `BackendSession` or `backend_binding_digest`.
- Treating a random nonce in a Python object as proof that PostgreSQL received it.
- Treating `pg_backend_pid()`, `backend_start`, `current_database()`, `session_user` or `current_user` as secrets.
- Matching only a DSN, DNS name, hostname, certificate common name, database name or environment label.
- Treating `system_identifier` alone as clone-proof target identity.
- Trusting a generic boolean such as `authenticated=True`, `fresh=True` or `bound=True` without independently reviewed adapter/provider evidence.
- Reusing an attestation after reconnect or across pooled backend sessions.

## 4. Cluster and infrastructure identity contract

The selected platform must supply a protected mapping:

`logical_target_id -> provider_resource_id + enrollment_incarnation + PostgreSQL_cluster_identity + approved_endpoint/TLS_identity`

The mapping must be owner-controlled, signed/versioned, non-caller-editable and independently retrievable. The attestor must establish that the exact live backend belongs to the resource currently mapped to the logical target.

Where available, capture PostgreSQL `system_identifier` and timeline/LSN as separate facts. The design must document the privilege required to read them, how the values are bound to the exact connection, and how failover, restore, clone and PITR affect them. Do not grant broad superuser access to the runner merely to read control data. If a safe supported read-only interface is unavailable, the selected provider/control plane must attest equivalent facts; otherwise implementation remains blocked.

A failover to a new primary is accepted only when the owner-controlled platform attests that it is an authorized member of the same logical target and HA lineage, and that former-primary fencing/authoritative-primary semantics are established. A restore/clone with changed resource/incarnation identity is a new quarantined target, even if database name and system identifier match.

## 5. Required negative tests

The implementation review must demonstrate rejection of:

1. Caller supplies a fabricated BackendSession with copied PID/timestamps.
2. Attestation for connection A is presented while operation uses connection B.
3. Challenge is replayed, expired, used for another attempt or another target.
4. Attestation is validly signed but bound to a different TLS peer, backend PID/start, DB, login role, cluster or provider resource.
5. Client reads identity from connection A and then silently switches to connection B before mutation.
6. Pool returns a different backend or multiplexes different logical targets.
7. Proxy cannot provide authenticated frontend-to-backend mapping.
8. DNS/endpoint redirects to a different resource with matching database/role names.
9. PostgreSQL clone/restore retains system_identifier but has a different provider resource/incarnation.
10. Target resource ID matches but cluster identity or TLS peer does not.
11. PostgreSQL cluster identity matches but target resource/incarnation is not enrolled.
12. Failover occurs after attestation; stale attestation cannot be reused.
13. SET ROLE/RESET ROLE or role switch followed by restoration is attempted.
14. Attestation/key registry unavailable, stale, revoked, ambiguous or returns UNKNOWN.
15. Challenge reservation outcome is uncertain; no second challenge or mutation is inferred safe without reconciliation.

Run tests against the selected direct-connection and proxy/pooler topology on disposable infrastructure only after a separately approved implementation plan. Tests must include the actual driver, TLS configuration, pool mode and provider APIs selected for deployment.

## 6. Required evidence and gate criteria

Before F-02 can close, retain:

- selected platform/provider and topology decision;
- exact adapter source/blob hashes and dependency versions;
- documented trust roots, issuer identities, key purpose/rotation/revocation and registry revision controls;
- protocol sequence and threat model reviewed by an independent PostgreSQL/platform-security reviewer;
- proof the attestor binds the challenge to the exact live backend and exact connection used for mutation;
- clone/restore/failover/pooler semantics and negative-test evidence;
- PG16 and PG17 tests for database-observed fields and role-switch prohibition, plus provider-specific integration tests;
- evidence that a reconnect always invalidates prior binding;
- exact CI results and immutable commit SHA.

Evidence labels must remain distinct: design text is DOC-VERIFIED; a protocol with no selected adapter is PAPER-ONLY; code tests are IMPLEMENTED-VERIFIED only after independent inspection; live provider/target proof is OPERATIONALLY-VERIFIED only after approved operations.

## 7. Non-authorization

This specification does not authorize implementation of a database extension, privileged identity query, connection adapter, target attestor, runner, SQL/DDL, journal bootstrap, database access, infrastructure provisioning, staging or production operations. No production trust mechanism is selected here.

**Disposition:** F-02 HIGH remains OPEN. G1/G2/G3/G4 remain blocked until the above evidence exists and independent review accepts it.
