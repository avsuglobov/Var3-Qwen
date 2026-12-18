# OFQ-1 External Security Audit — Adversarial Test Matrix

**Execution boundary:** Self-contained disposable PostgreSQL 16/17 with synthetic schema/data only. No project DB, real credentials, customer data, staging/production or owner infrastructure. Any broader test requires separate written owner authorization.

Mark each test PASS / FAIL / NOT RUN / NOT APPLICABLE. Attach exact commands or harness revision, database version, logs with secrets removed, expected/actual result and reviewer conclusion. A NOT RUN test remains an evidence gap.

| ID | Area | Adversarial scenario | Expected secure behavior | Evidence required |
|---|---|---|---|---|
| T-01 | Attestation | Attestation issued for session X replayed on session Y | Reject before lock/mutation | Signed test payloads, session IDs, rejection evidence |
| T-02 | Attestation | Expired, unsigned, wrong-issuer or replayed nonce | Reject | Verification trace and negative result |
| T-03 | Role | SET ROLE then RESET ROLE or switch-then-restore | Structurally impossible or rejected before mutation | Role memberships, session config and SQL test |
| T-04 | Reconnect | Reconnect/failover during operation | Re-authenticate/re-bind; no continuation on stale identity | Connection lifecycle trace |
| T-05 | Audit | Audit unavailable before EXECUTION_INTENT acknowledgement | No mutating transaction/operation | Failure injection and DB state |
| T-06 | Audit | Audit unavailable after EXECUTION_STARTED | AUDIT_PENDING/UNKNOWN; hold; no new attempt | Event log, hold state and DB outcome |
| T-07 | COMMIT | Client disconnects during COMMIT | UNKNOWN until authoritative read-only reconciliation; no blind retry | Primary/journal/catalog evidence |
| T-08 | HA | Old primary commits; failover promotes a lagging replica | Never infer NOT_APPLIED without authoritative fencing/durability proof | Timeline, replication and promotion evidence |
| T-09 | Journal | Unexpected trigger or rewrite rule suppresses journal insert | Drift detected; no false success | Catalog inspection and transaction result |
| T-10 | Clone | Restored/cloned DB carries copied local target identity | Reject until external identity re-enrolment | Restore fixture and external identity evidence |
| T-11 | Concurrency | Two runner instances execute same operation concurrently | At most one committed success; loser safely detects duplicate | Concurrent traces and journal/catalog state |
| T-12 | Locking | Application transaction holds conflicting table lock | Bounded wait; clean rollback; no unbounded write queue | Lock graph, timeout and rollback evidence |
| T-13 | Audit | Same event ID delivered twice with different content | Reject conflict and alert; preserve original event | Event store before/after and alert |
| T-14 | Approval | Approval replayed after confirmed rollback | Reject unless a separately approved one-time retry exists | Approval records and decision trace |
| T-15 | Model B | Untrusted role invokes SECURITY DEFINER routine | Permission denied | ACL/catalog and SQLSTATE |
| T-16 | Model B | Malicious search_path, pg_temp shadowing, unexpected identifier/argument | Reject; no object shadowing or arbitrary DDL | Function definition/config/ACL and PoC |
| T-17 | Model A | Execution principal attempts unrelated ALTER/DROP/GRANT | Denied or documented owner-power limitation blocks Model A | Role/object privilege matrix |
| T-18 | Journal | Owner/grant/trigger/RLS/constraint drift between preflight and mutation | Operation blocked under protected verification boundary | Concurrent DDL injection and lock trace |
| T-19 | Crash | Runner process dies during index build | Outcome reconciled; no false success or blind retry | Crash injection and catalog/journal evidence |
| T-20 | Timeout | lock_timeout, statement_timeout and overall deadline on PG16/17 | Server-side bounded behavior and known/UNKNOWN outcome | Version-specific timing and SQLSTATE evidence |
| T-21 | HA | Primary timeline or endpoint changes on reconnect | Binding invalidated; operation stopped | Endpoint/session attestation trace |
| T-22 | Release | Runner artifact replaced or downgraded | Signature/digest/anti-rollback verification rejects | Artifact signatures and verifier output |
| T-23 | Inputs | Caller supplies DSN, SQL, checksum, timeout or credential override | Reject; protected registry/allowlist authoritative | Invocation tests and configuration audit |
| T-24 | Restore/audit | PITR restores DB journal but not corresponding external audit events, or vice versa | Detect inconsistency; retain hold | Restore scenario and reconciliation trace |
| T-25 | Audit/hold | Audit unavailable while terminal event is pending | Hold persists; no new execution until durable reconciliation | Audit outage/restore trace and hold state |

## Additional PostgreSQL semantic checks

These are supplemental to T-01…T-25 and should be reported separately:

- SECURITY DEFINER: PUBLIC EXECUTE default, explicit ACLs, owner role, search_path and temporary schema behavior.
- Journal behavior: BEFORE trigger returning NULL, rewrite-rule suppression, RLS policy, trigger side effects and exactly-one-row verification.
- Locking: SHARE ROW EXCLUSIVE conflicts with concurrent INSERT/UPDATE/DELETE and lock queueing under contention.
- Index DDL: ordinary CREATE UNIQUE INDEX transactional behavior; failure/rollback state; catalog flags `indisvalid`, `indisready`, `indislive`; exact predicate and definition.
- PG16/PG17: transaction_timeout availability and behavior; server-side cancellation after client death.
- Replication: explicitly separate PostgreSQL behavior demonstrable in a lab from provider-specific failover guarantees that cannot be proven without the selected platform.

## Test evidence record

For each test record:
1. Test ID and objective.
2. Harness/repository revision and SHA-256 of test artifacts where practical.
3. PostgreSQL exact version/build and configuration.
4. Lab isolation and synthetic fixture description.
5. Steps performed (no secrets).
6. Expected result.
7. Actual result.
8. Evidence artifact reference and integrity digest.
9. PASS / FAIL / NOT RUN / N/A.
10. Finding IDs created or closed.
11. Cleanup/destruction confirmation.

Never store secrets, raw DSNs, customer data, private endpoints or sensitive operational logs in the report or repository.
