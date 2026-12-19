# OFQ-1 B-08.2.9 — External execution-hold contract

**Status:** design contract only; implementation and independent security acceptance remain OPEN.  
**Decision scope:** define the external hold authority and release boundary for one corrective-operation attempt.  
**Non-authorization:** this document does not implement an adapter, change the execution gate, create SQL/DDL, access a database, or authorize staging/production.

## 1. Security objective

An execution hold is an independently enforced deny state that prevents a corrective operation from entering or resuming its mutation boundary. It must remain effective when the runner process crashes, loses its database connection, restarts on another host, or cannot determine whether COMMIT succeeded.

The hold authority must not be the runner's in-memory ExecutionGate. The existing `ofq1_execution_gate.py` is a pure local state machine and is not an enforcement point. A caller-provided boolean, environment variable, process-local flag, database session variable, or successful audit acknowledgement is not proof that a hold is active or released.

## 2. Scope and immutable binding

Every hold record is bound to the complete immutable attempt context:

- operation ID and operation version;
- target identity from the trusted target registry;
- attempt ID;
- immutable operation checksum/release digest;
- approval ID and policy version;
- requester, approver and executor identities;
- originating authenticated backend binding (database, session_user/current_user, backend PID, backend start, server start and attestation reference);
- creation time, expiry policy and monotonically increasing hold revision.

No field may be rebound after creation. A retry is a new attempt and requires a new approval and new hold record. It must not inherit the previous attempt's approval, backend binding or release decision.

The authority must reject missing, duplicate, stale, malformed, cross-target, cross-operation, cross-version and replayed identifiers. Target labels supplied by the caller are not authoritative.

## 3. Authority and enforcement requirements

The hold service is external to the runner and independently administered from the DDL execution identity. It must provide:

1. authenticated, mutually authorized requests and responses;
2. durable, linearizable per-attempt state with monotonic revisions;
3. idempotent create/read/renew/release operations bound to immutable request digests;
4. fail-closed behavior on timeout, partition, stale read, signature failure, revision conflict or unavailable authority;
5. a queryable authenticated receipt proving the exact hold state and revision;
6. an enforcement integration at the actual mutation boundary, not merely a preflight check performed earlier;
7. append-only audit evidence for every state transition and denied request;
8. bounded lease/expiry semantics that cannot silently turn an unresolved attempt into an executable one.

A lease expiration MUST NOT release an unresolved hold. If the authority is unavailable or a lease cannot be renewed, the runner and all enforcement points deny execution. Recovery requires authenticated reconciliation and explicit release; elapsed time alone is never sufficient.

## 4. State model

Allowed states:

- `ABSENT`: no attempt hold exists; this is not permission to execute.
- `ACTIVE`: execution is denied for this exact attempt.
- `RECONCILIATION_REQUIRED`: outcome or evidence is uncertain; execution remains denied.
- `RELEASE_AUTHORIZED`: a valid independent release decision is recorded, but enforcement has not yet confirmed application.
- `RELEASED`: enforcement confirms the exact hold revision is no longer blocking; this state applies only to the closed attempt and never authorizes a new attempt.

Any unknown state, stale revision, missing receipt or contradictory evidence is treated as held.

Creation is allowed only after the attempt identity and approval context are authenticated. An uncertain COMMIT, uncertain audit append, cursor/CAS uncertainty, process loss during mutation, or inability to prove the terminal outcome transitions the attempt to `RECONCILIATION_REQUIRED` (or leaves it `ACTIVE` if that state is already stronger). No API may transition directly from ACTIVE/RECONCILIATION_REQUIRED to RELEASED.

## 5. Release authority and prerequisites

Release is a separate, dual-control operation. The executor, requester, approver, hold-service operator and release approver must satisfy the approved separation-of-duties policy; the executor/requester cannot approve their own release. The exact identities and policy version are part of the signed release decision.

A release decision requires all of the following:

- authenticated fresh read of the exact attempt and hold revision;
- authoritative reconciliation of the PostgreSQL journal and catalog on the trusted target;
- proof of the primary/fencing/timeline state sufficient to exclude a stale-primary or split-brain conclusion;
- verified original external-audit event/ACK and cursor state, with no pending or uncertain append/CAS operation;
- independently reviewed terminal classification (applied, not applied, or permanently abandoned) and documented residual risk;
- no unresolved critical/high security finding affecting the evidence chain;
- a distinct release authorization signed by the designated independent release authority.

A terminal audit event, successful cursor advance, a runner's local state, an owner/operator assertion, or a timeout is not by itself sufficient to release a hold.

For `APPLIED`, release may close the old attempt only after the DDL+journal atomic outcome and post-check are authoritatively proven. For `NOT_APPLIED`, release may close the old attempt only after authoritative proof that no mutation committed and the old attempt is permanently non-retryable. Any later execution requires a fresh attempt ID, approval, immutable request and complete gate sequence. For `UNKNOWN`, release is prohibited.

## 6. Atomicity, concurrency and recovery

Hold creation/renewal/release must use compare-and-swap on the exact prior revision. Concurrent conflicting transitions fail closed; no last-writer-wins behavior is allowed. Each accepted transition returns a signed receipt binding attempt, target, operation digest, prior/new revision, state, actor, policy version, timestamp and audit-event reference.

If a release request times out, the caller must perform a fresh authenticated read. It must not assume success, repeat a release with a changed request, or resume execution. If the read is unavailable or inconsistent, remain held. If release is confirmed but enforcement acknowledgement is missing, remain denied until enforcement confirms the exact revision.

Hold authority and audit authority are separate trust services. Their operations are not assumed to be transactionally atomic with PostgreSQL. Cross-system uncertainty always resolves to deny/hold and an explicit reconciliation workflow.

## 7. Mandatory adversarial acceptance tests

A future implementation must test at minimum:

- unauthenticated, forged, expired, revoked and wrong-purpose hold/release receipts;
- target, operation, version, checksum, attempt, approval, principal and policy substitution;
- stale revision, replay, duplicate idempotency key and same-key/different-request conflict;
- concurrent create/renew/release and CAS races;
- authority timeout, network partition, process crash and host restart at every transition;
- lease expiry during an unresolved COMMIT (hold must remain effective);
- stale read, replica lag, split brain and primary failover;
- release by executor/requester/approver or other unauthorized principal;
- release without journal/catalog reconciliation, without audit/cursor reconciliation, or without fencing proof;
- attempted execution while authority is unavailable, state is unknown, or enforcement has not acknowledged release;
- enforcement mismatch where the hold service says RELEASED but the mutation boundary still has an older ACTIVE revision;
- old attempt release followed by replay of old approval or backend attestation on a new attempt.

Tests must verify the actual enforcement point rejects mutation, not only that a Python object reports `hold_required=True`.

## 8. Required implementation evidence before acceptance

The platform must select and document the hold provider, trust roots, service identity, storage consistency model, HA/failover behavior, immutable attempt schema, retention, backup/restore, key rotation/revocation, enforcement integration and independent release workflow. Sanitized evidence must demonstrate that the hold survives runner and database-session loss and cannot be bypassed by direct access to the DDL routine.

The current repository does not establish a production hold provider or enforcement integration. The pure execution gate remains a contract-level local guard only.

## 9. Explicitly open items

- provider/platform selection and threat model;
- durable store and linearizable CAS implementation;
- authenticated receipt format and key lifecycle;
- enforcement point and bypass-resistant integration with the SECURITY DEFINER routine;
- independent release authority, identity proof and operational dual control;
- HA/fencing evidence and recovery runbook;
- retention, audit correlation and tamper evidence;
- independent security review and PG16/PG17 adversarial acceptance.

No staging/production operation, SQL/DDL, database access, role/grant/ownership change, journal bootstrap or mutation is authorized by this document.
