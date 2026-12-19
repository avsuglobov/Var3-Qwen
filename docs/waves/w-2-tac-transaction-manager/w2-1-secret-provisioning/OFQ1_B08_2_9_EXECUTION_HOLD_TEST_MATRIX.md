# OFQ-1 B-08.2.9 — Execution-hold adversarial test matrix

**Status:** test specification only; all cases below are NOT RUN.  
**Implementation status:** no production hold provider or mutation-boundary enforcement exists in this increment.

| ID | Scenario | Required result | Evidence required |
|---|---|---|---|
| EH-01 | Create hold with missing attempt/target/operation binding | DENY | No record or mutation permission |
| EH-02 | Reuse attempt ID with changed immutable request | CONFLICT / STOP | Original digest unchanged |
| EH-03 | Read hold using wrong target or operation | DENY | No cross-target disclosure |
| EH-04 | Forged, expired, revoked or wrong-purpose receipt | DENY | Signature/key validation trace |
| EH-05 | Stale revision on renew/release | CONFLICT / remain held | CAS revision evidence |
| EH-06 | Concurrent conflicting release and renewal | At most one CAS succeeds; deny until reconciled | Linearizable store trace |
| EH-07 | Authority unavailable before mutation | DENY | Mutation boundary rejects |
| EH-08 | Authority unavailable during unresolved COMMIT | HOLD persists | Durable state after restart |
| EH-09 | Lease expires while outcome is UNKNOWN | HOLD persists | Expiry/failover test |
| EH-10 | Runner crashes or host restarts | HOLD persists independently | Restart and fresh-read evidence |
| EH-11 | Release requested by executor/requester/approver | DENY unless policy explicitly authorizes independent role; self-approval prohibited | Principal and policy evidence |
| EH-12 | Release without authoritative journal/catalog reconciliation | DENY | Missing-evidence negative test |
| EH-13 | Release without audit ACK/cursor reconciliation | DENY | Missing-evidence negative test |
| EH-14 | Release without primary/fencing/timeline proof | DENY | HA evidence negative test |
| EH-15 | Terminal audit ACK presented as sole release evidence | DENY | State remains ACTIVE/RECONCILIATION_REQUIRED |
| EH-16 | Hold service says RELEASED but enforcement has not acknowledged revision | DENY | Enforcement receipt mismatch |
| EH-17 | Replay old approval/attestation on new attempt | DENY | Attempt-binding mismatch |
| EH-18 | Old attempt classified NOT_APPLIED | Close old attempt only; never retry same attempt | New-attempt authorization evidence |
| EH-19 | Outcome remains UNKNOWN | Release prohibited | Durable held state |
| EH-20 | Audit/hold cross-service operation uncertain | HOLD + explicit reconciliation | No blind retry or inferred success |

Acceptance requires all applicable tests to pass on the exact implementation commit, including integration tests against the actual hold provider and the real mutation enforcement point. Unit tests of a local state object are insufficient.

No test in this matrix is represented as executed or passed by this specification.
