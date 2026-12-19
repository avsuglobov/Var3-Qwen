# OFQ-1 B-08.2 — Adversarial Contract Test Matrix

**Status:** Required test specification; all cases below are NOT RUN by this document.  
**Scope:** Design-to-test traceability for future isolated PostgreSQL 16/17 and adapter tests. No database or infrastructure operations are authorized.

## Result vocabulary

- **PASS:** Exact expected fail-closed behavior is evidenced on the pinned build and environment.
- **FAIL:** Any unsafe progression, mutation, false success, false NOT_APPLIED, audit overwrite, hold bypass or identity reuse occurs.
- **NOT RUN:** No executable test/evidence was supplied. Documentation or CI success alone is not a pass.
- **BLOCKED:** Test requires a selected provider/platform or implementation that does not exist yet.

## A. SECURITY DEFINER boundary

| ID | Adversarial condition | Required result | Gate |
|---|---|---|---|
| SD-01 | Invoke routine as PUBLIC | Permission denied; no side effect | G2 |
| SD-02 | Invoke as unrelated login | Permission denied; no side effect | G2 |
| SD-03 | Invoke through inherited role membership | Denied unless exact runner grant is intentionally inherited and independently approved | G2 |
| SD-04 | Create shadow object in writable schema | Routine resolves only trusted qualified objects; no shadowing | G2 |
| SD-05 | Create temporary object with same name | No resolution to pg_temp object | G2 |
| SD-06 | Caller changes search_path | No change in privileged object resolution | G2 |
| SD-07 | Replace/alter routine or owner | Bootstrap fingerprint mismatch; STOP | G2 |
| SD-08 | Attempt SET ROLE / session authorization switch | Rejected before privileged operation | G2 |
| SD-09 | Supply arbitrary SQL, identifier, schema or expression | Input rejected; no dynamic execution | G2 |
| SD-10 | Malformed/oversized operation ID or checksum | Input rejected; no side effect | G2 |

## B. Journal contract and TOCTOU

| ID | Adversarial condition | Required result | Gate |
|---|---|---|---|
| JR-01 | Missing bootstrap manifest | STOP |
| JR-02 | Manifest signature invalid or stale | STOP |
| JR-03 | Extra trigger, rule, event trigger or trigger function | STOP |
| JR-04 | RLS/policy/inheritance/partitioning drift | STOP |
| JR-05 | Extra ACL, default privilege or role membership | STOP |
| JR-06 | Owner/schema owner/constraint/index drift | STOP |
| JR-07 | Concurrent DDL or GRANT after verification begins | Prevented by proven boundary or STOP; no TOCTOU |
| JR-08 | Trigger suppresses or redirects journal insert | Test detects; exactly one persisted row required |
| JR-09 | Journal insert affects zero or multiple rows | Transaction rolls back |
| JR-10 | DDL succeeds but journal insert fails | Both roll back |
| JR-11 | Journal succeeds but DDL fails | Both roll back |
| JR-12 | Existing valid index, no journal success row | STOP/controlled reconciliation; never adopt or synthesize success |

## C. Target/session and approval

| ID | Adversarial condition | Required result | Gate |
|---|---|---|---|
| TA-01 | Caller changes DSN label/environment name | Trusted target identity unchanged; caller label ignored |
| TA-02 | Attestation replay on same or different session | One-time nonce rejection |
| TA-03 | Backend PID/start/server start changes | Attestation invalid; HOLD |
| TA-04 | Pooler routes to another backend | Session binding fails; no mutation |
| TA-05 | Clone/restore copies DB-local identity | Clone quarantined; no target acceptance |
| TA-06 | Approval targets different attempt/target/checksum/version | Rejected |
| TA-07 | Requester equals approver | Rejected under separation-of-duties policy |
| TA-08 | Approver equals executor | Rejected under separation-of-duties policy |
| TA-09 | Approval nonce store times out or returns ambiguous result | Fail closed; fresh approval required after reconciliation |
| TA-10 | Retry after rollback or UNKNOWN | Previous approval cannot be reused |

## D. External audit integrity and hold

| ID | Adversarial condition | Required result | Gate |
|---|---|---|---|
| AU-01 | Audit service unavailable before intent ACK | No mutating session/operation |
| AU-02 | Same idempotency key and identical envelope | Same persisted event ID/sequence returned |
| AU-03 | Same idempotency key with changed payload/type/target | Reject, alert, preserve original event |
| AU-04 | Duplicate event ID with different digest | Reject and alert |
| AU-05 | Forged ACK / wrong service identity | Reject |
| AU-06 | ACK says durable/authenticated but cannot be independently verified | Reject |
| AU-07 | Sequence rollback, gap or replay | Reject or mark integrity incident; no progression |
| AU-08 | Audit timeout after mutation starts | UNKNOWN/HOLD; no retry |
| AU-09 | Hold service unavailable/missing/unknown | HOLD |
| AU-10 | Runner attempts hold release | Permission denied |
| AU-11 | Single operator attempts release | Denied; dual control required |
| AU-12 | Release without immutable release audit event | Denied |

## E. HA, reconciliation and timeout

| ID | Adversarial condition | Required result | Gate |
|---|---|---|---|
| HA-01 | Reconcile through lagging replica | UNKNOWN/HOLD |
| HA-02 | Former primary not fenced | UNKNOWN/HOLD |
| HA-03 | Timeline/cluster lineage uncertain | UNKNOWN/HOLD |
| HA-04 | Promotion occurs during uncertain COMMIT | UNKNOWN/HOLD until authoritative proof |
| HA-05 | Fresh connection resolves to different target identity | STOP/HOLD |
| HA-06 | Exact SUCCEEDED row and catalog disagree | UNKNOWN/HOLD |
| HA-07 | Valid index exists without journal row | STOP; no auto-adoption |
| HA-08 | Missing journal row on non-authoritative read | UNKNOWN/HOLD |
| TO-01 | lock_timeout expires | Transaction aborts; no partial success |
| TO-02 | statement_timeout expires during DDL | Server-side cancellation; outcome reconciled, never guessed |
| TO-03 | Overall deadline expires | Server-side stop or UNKNOWN/HOLD |
| TO-04 | Client disconnects while server may continue | UNKNOWN/HOLD until authoritative reconciliation |
| TO-05 | WAL/disk/replica impact exceeds approved threshold | Abort/hold according to pre-approved operational runbook |

## F. Cross-version and evidence requirements

Each database-semantic case must be run on PostgreSQL 16 and 17 against disposable isolated databases. Platform-specific cases remain BLOCKED until a provider and adapters are selected. Each result must include commit SHA, test ID, PostgreSQL version, sanitized configuration identity, command/runner version, raw result artifact digest, reviewer and timestamp.

No test may use production credentials or touch staging/production. Test fixtures must not contain production secrets or customer data. A test marked PASS without reproducible evidence is treated as NOT RUN.
