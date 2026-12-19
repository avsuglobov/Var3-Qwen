# OFQ-1 B-08.2.10 — Hold enforcement boundary and race analysis

**Status:** architecture decision record; no enforcement design selected or implemented.  
**Depends on:** B-08.2.9 external execution-hold contract.  
**Non-authorization:** no SQL/DDL, database access, role/grant/ownership change, journal bootstrap, provider integration, staging or production operation.

## 1. Problem statement

B-08.2.9 correctly requires an independently administered hold authority and also requires the actual mutation boundary to enforce the hold. These are separate properties. A hold service that reports ACTIVE does not prevent a caller with EXECUTE on the SECURITY DEFINER routine from invoking it unless the routine (or an unavoidable trusted component immediately in front of it) checks authenticated hold evidence.

A check performed only by the runner before opening the transaction is subject to a time-of-check/time-of-use race. A process-local flag, environment variable, session setting, caller-supplied boolean, or audit event is not enforcement.

The architecture must answer two questions independently:
1. How does the trusted hold authority record and authorize hold-state transitions?
2. How does the database mutation boundary obtain fresh, unforgeable, attempt-bound evidence and serialize it against concurrent hold transitions?

## 2. Candidate enforcement patterns

### Pattern A — Online hold-authority check from the database routine

The SECURITY DEFINER routine synchronously queries the hold authority immediately before DDL.

**Advantages:** potentially freshest state; one authoritative source.

**Blockers:** PostgreSQL cannot make an ordinary remote service call part of its local transaction without a separately selected and reviewed transport/extension; network failure and timeout behavior, identity propagation, TLS, response authenticity, retries, and transaction blocking would all need design. A remote check is not atomically committed with local DDL. It must not be simulated by caller-provided data.

**Status:** NOT SELECTED; no supported platform evidence or reviewed database-to-service transport exists.

### Pattern B — Short-lived signed execution capability

After all external gates pass, a trusted authority issues a signed, narrowly scoped capability bound to operation/version/checksum, target, attempt, approval, executor, backend attestation, policy version, nonce and short validity window. The SECURITY DEFINER routine verifies it against a pinned trust root and consumes its nonce transactionally with DDL+journal.

**Advantages:** no synchronous network call from PostgreSQL; cryptographic binding can prevent caller substitution; nonce consumption can share the DDL transaction.

**Limitations:** a capability already issued cannot necessarily be revoked immediately when an emergency hold is raised. Its maximum exposure is bounded by expiry only if clocks, key revocation, issuance and enforcement are trustworthy. A hold transition racing with a still-valid capability can therefore lose unless the policy explicitly accepts that bounded window or adds an online revocation mechanism. Backend binding must be proven rather than caller-asserted.

**Status:** NOT SELECTED; revocation semantics and acceptable emergency-stop latency are unresolved.

### Pattern C — Database-local enforcement mirror with serialized state

The hold authority remains the source of policy and release decisions. A narrowly privileged synchronizer publishes authenticated, monotonically versioned hold state to a dedicated database-local control record. The SECURITY DEFINER routine locks and validates that record inside the same transaction as the target DDL and journal write. Missing, stale, invalid, unknown or mismatched state denies execution. The synchronizer cannot grant execution by inventing a release; it can only apply a signed authority decision.

**Advantages:** the mutation boundary can check and serialize against a local state record in the same PostgreSQL transaction; no network call is required from the DDL routine; stale/missing state can fail closed.

**Limitations:** requires a carefully constrained synchronization identity, signed update envelope, monotonic revision/CAS, replay protection, durable retention, target binding and proof that runner cannot alter the mirror. Hold activation is serialized with a transaction already holding the enforcement lock: an in-flight transaction may finish before the activation update can commit. This pattern therefore prevents subsequent operations but cannot promise instantaneous cancellation of an already admitted PostgreSQL transaction. That residual risk must be explicitly accepted and bounded by transaction/statement deadlines and operational kill/escalation procedures. It must not silently claim immediate stop semantics.

**Status:** candidate for detailed feasibility review, not approved.

## 3. Mandatory race semantics

Any selected pattern must define and test these linearization points:

- **Hold activation:** the exact durable point after which no new mutation transaction can pass the enforcement check.
- **Execution admission:** the exact point at which one attempt is admitted to the DDL transaction.
- **DDL commit:** the atomic commit of target DDL and exactly one SUCCEEDED journal row.
- **Hold release:** the exact point at which an independently authorized release becomes enforceable for a closed attempt.

The design must specify what happens when activation races with admission, when release races with admission, and when COMMIT outcome is unknown. A response received before a transaction begins is not proof that the state remained unchanged at admission.

For a database-local serialized design, use a single well-defined lock order and transactionally read the exact hold revision after acquiring the lock. The DDL routine must fail closed if the record is missing, malformed, stale, has an unexpected revision/state, or does not bind the exact attempt and operation. The updater must use compare-and-swap and the same serialization boundary. Deadlock/lock timeout must deny execution, not bypass the hold check.

## 4. Invariants common to all patterns

- The runner login has no direct DDL or hold-record mutation privilege.
- Only the exact SECURITY DEFINER routine can mutate the allowlisted target; no general SQL/identifier input.
- The routine verifies target identity against trusted server-side evidence, not caller labels.
- Every execution is bound to a unique attempt and exact immutable operation checksum.
- The enforcement evidence is authenticated, fresh, replay-resistant and tied to the actual backend session or a separately proven execution identity.
- Missing provider, unavailable authority, stale mirror, invalid signature, key revocation uncertainty, clock uncertainty, revision conflict or audit uncertainty means STOP.
- DDL and exactly one success-journal row remain atomic in one transaction.
- No hold transition or audit ACK alone can substitute for journal/catalog/HA reconciliation.
- Hold release cannot authorize reuse of an old attempt or approval.
- No local unit-test fake may be selectable by a production entrypoint.

## 5. Required decisions/evidence before implementation

1. Platform owner selects the hold authority and its authenticated identity/key lifecycle.
2. Database/platform owner demonstrates which enforcement pattern PostgreSQL can support in the deployed topology.
3. Security reviewer approves emergency-stop latency and the admitted-transaction residual risk.
4. Define signed update/capability schema, freshness, replay and revocation semantics.
5. Define database-local control object ownership, privileges, RLS/trigger constraints, retention and tamper evidence if Pattern C is selected.
6. Prove the runner cannot bypass the enforcement routine or modify enforcement state.
7. Test admission/activation/release races, crash/restart, failover, stale replicas, timeouts, deadlocks and uncertain COMMIT on disposable PostgreSQL 16 and 17.
8. Obtain independent security acceptance of the pinned implementation and evidence.

## 6. Open architecture decision

No candidate is approved by this document. Pattern C is identified as a feasibility candidate because it can place the final enforcement check inside the PostgreSQL transaction, but its synchronization authority, ownership model, serialization behavior and residual in-flight transaction risk require proof. Do not implement any pattern or create database objects until the platform facts and independent review are available.

No staging/production action, database connection, SQL/DDL, role/grant/ownership change, journal bootstrap or mutation is authorized.
