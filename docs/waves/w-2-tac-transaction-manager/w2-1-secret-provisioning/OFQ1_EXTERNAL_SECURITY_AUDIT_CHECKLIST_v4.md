# OFQ-1 External Security Audit Checklist v4

**Baseline:** `main` commit `2f6c90e518281557ab94266bda596eee6d353602`.  
**Normative assignment:** `OFQ1_EXTERNAL_SECURITY_AUDIT_ASSIGNMENT_v4.md`.  
**Status:** Reviewer aid only. This checklist is not an audit verdict or authorization.

Use PASS / FAIL / NEEDS EVIDENCE / NOT RUN / NOT APPLICABLE. Every PASS requires exact evidence. Blank means not assessed. Keep documentation, code, lab and operational evidence separate.

## A. Independence and immutable baseline

- [ ] Reviewer did not author the reviewed design, PRs #76–#91, prior preliminary review, or this checklist.
- [ ] Reviewer is not repository owner and has disclosed professional, financial, personal and prior-contribution conflicts.
- [ ] Qualifications cover PostgreSQL internals, DDL, role security, transactions, HA/restore; platform/IAM/cryptography specialist added where needed.
- [ ] Exact baseline commit independently fetched and verified as `2f6c90e518281557ab94266bda596eee6d353602`.
- [ ] Exact merge commits and source blob SHAs recorded for all reviewed files; no mutable branch is treated as trust anchor.
- [ ] PR #81 supersession by #82 is understood; included content reviewed at the actual merged revision.
- [ ] Current CI state recorded separately; CI is not security acceptance.
- [ ] v3 preliminary findings PRE-01…PRE-13 and candidates P-01…P-13 each have explicit disposition.

## B. Normative consistency and authorization gates

- [ ] Exactly one DDL operation and exactly one SUCCEEDED journal row are committed atomically.
- [ ] No fallback to a second transaction, compensating write, or “best effort” journal success.
- [ ] Valid index with missing success row is STOP/reconciliation, never implicit success.
- [ ] Journal is pre-bootstrapped separately; runner cannot create, repair, adopt or self-heal it.
- [ ] Model B SECURITY DEFINER is the selected design; no silent Model A fallback.
- [ ] G0 documentation, G1 implementation authorization, G2 disposable tests, G3 staging, G4 production are distinct.
- [ ] B-06 independent security acceptance is not represented as complete without independent report and owner decision.
- [ ] All contradictions between B-02/B-03/F-11/B-08.2.x are recorded as findings.

## C. Target identity, backend attestation and topology

- [ ] Four logical DB targets DB-DEV/TEST/STAGE/PROD are distinct; actual topology evidence exists before provisioning.
- [ ] Target identity derives from protected registry/anchor, not caller DSN, label, key_id or environment parsing.
- [ ] Provider/control-plane attestation is signed, fresh, nonce-bound and anti-replay.
- [ ] Attestation binds to the actual authenticated PostgreSQL backend/session and exact operation/attempt.
- [ ] Issuer, trust root, key purpose, validity, rotation and revocation are verified.
- [ ] TLS termination, proxy/pooler, transaction/session pooling, reconnect and failover semantics are covered.
- [ ] `current_database()`, `session_user`, `current_user` are not treated as cluster identity.
- [ ] SET ROLE/RESET ROLE and switch-then-restore are structurally prohibited or proven rejected.
- [ ] Clone, restore and PITR targets are quarantined pending independent external re-enrolment.

## D. HA, COMMIT uncertainty and restore

- [ ] Authoritative primary identity is independently established.
- [ ] Former-primary fencing and promotion protocol are evidenced.
- [ ] Timeline/cluster lineage and replication durability support the proposed conclusions.
- [ ] Lagging replica cannot establish NOT_APPLIED.
- [ ] Journal and catalog reconciliation use the same verified authoritative target.
- [ ] UNKNOWN remains STOP; no blind retry or inferred absence.
- [ ] PITR/restore divergence between DB journal and external audit is detected and held.
- [ ] Failure cases cover process death, client cancellation, network loss and uncertain COMMIT.

## E. SECURITY DEFINER and privilege boundary

- [ ] Dedicated non-login owner; exact minimal object privileges; no superuser/runtime ownership.
- [ ] PUBLIC EXECUTE revoked; explicit routine ACLs and role memberships verified.
- [ ] Fixed safe search_path; pg_temp and writable-schema shadowing handled.
- [ ] Function owner, definition, proconfig, ACL and dependencies are verified against immutable manifest.
- [ ] No untrusted role can assume owner/executor role.
- [ ] No caller-provided SQL; identifiers/arguments validated; dynamic SQL absent or rigorously constrained.
- [ ] Routine cannot perform unrelated DDL, grants, ownership changes or arbitrary target operations.
- [ ] Positive and negative privilege tests independently run on PG16 and PG17.

## F. Corrective journal, bootstrap, TOCTOU and atomicity

- [ ] Separate controlled/versioned bootstrap exists as a prerequisite (or explicitly remains not implemented).
- [ ] Exact journal relation/schema/owner/columns/types/constraints/indexes/grants/default privileges verified.
- [ ] Triggers/functions, rules, RLS/policies, inheritance/partitioning, event triggers and object replacement assessed.
- [ ] Bootstrap manifest and trusted target binding cannot be caller-controlled.
- [ ] Verification-to-commit TOCTOU is prevented by a demonstrated locking/ownership boundary.
- [ ] Journal row cannot be suppressed, redirected, duplicated or forged.
- [ ] Exactly one SUCCEEDED row and target DDL share one transaction.
- [ ] No committed STARTED row; attempt lifecycle remains in external append-only audit.
- [ ] Checksum mismatch, journal drift, missing journal or unexpected catalog state hard-stop.

## G. Approval, audit ACK and cursor recovery

- [ ] Approval binds exact attempt, requester, approver, executor, target, operation, checksum/artifact and policy version.
- [ ] Separation of duties is enforced; approver cannot be requester/executor as required.
- [ ] One-time nonce/consumption is durable, atomic and replay-resistant.
- [ ] Retry after rollback/uncertain outcome has an explicit, safe authorization policy.
- [ ] Audit event identity and immutable idempotency request are deterministic and conflict-safe.
- [ ] Signed ACK binds event id/type/request digest/target/sequence/predecessor/key.
- [ ] Key registry purpose, signer identity, validity and revocation are verified.
- [ ] Signed cursor is fresh, authenticated, durable and target/stream-bound.
- [ ] Cursor CAS is linearizable; revision/sequence/digest predecessor are checked.
- [ ] FOUND/ABSENT/UNKNOWN lookup semantics are authoritative and signed; UNKNOWN stops.
- [ ] Recovery reauthenticates cached and freshly loaded state, including cross-process recovery.
- [ ] ALREADY_ADVANCED performs no CAS; NOT_ADVANCED permits one CAS only; uncertain CAS reconciles without blind retry.
- [ ] Provider deduplication, persistence, retention, replication, backup, tamper evidence and key lifecycle are not assumed from protocols/booleans.

## H. Execution hold and release boundary

- [ ] Hold authority is independently administered and bound to exact attempt/target/operation/approval/executor.
- [ ] Missing, stale, conflicting or unknown hold state means held.
- [ ] Actual enforcement point is identified; contract documentation is not mistaken for executable enforcement.
- [ ] Activation/admission/release serialization is analyzed under concurrent/in-flight transactions.
- [ ] No claim of instantaneous cancellation without evidence; admitted transaction race is explicit.
- [ ] Runner cannot alter hold state or bypass hold checks.
- [ ] Release requires independent authorization, fresh journal/catalog reconciliation, HA proof and audit/cursor reconciliation.
- [ ] Lease expiry, timeout, process restart or loss of provider connectivity cannot auto-release a hold.
- [ ] Release is durable, dual-controlled, auditable and bound to the exact attempt.

## I. SQL, locking, timeouts and operational impact

- [ ] One-active-key uniqueness is per dedicated DB target; topology evidence supports this.
- [ ] Duplicate preflight and locked duplicate recheck are mandatory.
- [ ] Ordinary CREATE UNIQUE INDEX is used; no CONCURRENTLY/IF NOT EXISTS substitution.
- [ ] Lock mode/order, deadlocks, write blocking and queue behavior are measured.
- [ ] WAL, disk, checkpoints, replica lag, backup/PITR and failover impacts are measured.
- [ ] lock_timeout, statement_timeout and overall deadline are distinct and server-enforced.
- [ ] PG16/PG17 transaction_timeout differences are correctly tested.
- [ ] Numeric limits are evidence-based and owner-approved, not arbitrary.
- [ ] Client death/cancellation produces proven rollback or UNKNOWN/STOP.

## J. Adversarial code and test review

- [ ] Canonical signing, domain separation, field binding and malformed-input/type-confusion cases tested.
- [ ] Boolean-as-integer, timezone, expiry, key validity/revocation/rotation edge cases tested.
- [ ] Replay, duplicate, changed payload, sequence gap, predecessor mismatch and rollback cases tested.
- [ ] Stale cursor, cursor rollback, concurrent CAS and uncertain append/CAS recovery tested.
- [ ] FOUND/ABSENT/UNKNOWN and one-shot orchestration ordering tested.
- [ ] Cached original cursor is reauthenticated during recovery in another process.
- [ ] Execution hold is tested at the real enforcement point (if implemented); otherwise mark PAPER-ONLY/NOT IMPLEMENTED.
- [ ] Tests reject insecure implementations and cover negative/adversarial paths, not only happy paths.
- [ ] Exact commands, dependency versions, outputs and artifact digests recorded; unrun tests remain NOT RUN.

## K. PG16/PG17 disposable lab

- [ ] Lab uses isolated disposable instances and synthetic data only.
- [ ] No project DB, real credentials, customer data, shared CI, staging/production or owner infrastructure touched.
- [ ] SECURITY DEFINER ACL/search_path/pg_temp behavior tested.
- [ ] Trigger suppression, rewrite rules, RLS, journal exact-row behavior tested.
- [ ] Table-lock conflicts and ordinary CREATE UNIQUE INDEX transaction semantics tested.
- [ ] Timeout and client-death behavior tested per version.
- [ ] PostgreSQL semantics are distinguished from provider-specific HA guarantees.
- [ ] Setup, commands, version/build, outputs and cleanup/destruction evidence preserved.

## L. Evidence, findings and verdict

- [ ] Each PRE/P/T item is CLOSED / PARTIALLY ADDRESSED / OPEN / NOT APPLICABLE with evidence.
- [ ] Every finding has severity, exploit scenario, impact, exact source/blob, evidence label, remediation, owner and blocked gate.
- [ ] DOC-VERIFIED proves only documentary text; PAPER-ONLY means no implementation proof.
- [ ] IMPLEMENTED-VERIFIED requires independent code/test evidence at exact commit.
- [ ] OPERATIONALLY-VERIFIED requires selected live platform evidence under approved controls.
- [ ] Critical/High findings block G1; no severity downgrading to permit progress.
- [ ] Verdict is ACCEPT / ACCEPT WITH CONDITIONS / REJECT / INSUFFICIENT EVIDENCE and names exact gate.
- [ ] Conditions are objectively testable with named owner, due date and required evidence.
- [ ] Re-review scope and immutable addendum baseline are explicit.
- [ ] Report does not authorize implementation, database access, staging/production or deployment.

## Evidence labels

- **DOC-VERIFIED:** exact source text says this; no inference of implementation.
- **PAPER-ONLY:** requirement/design exists without executable/operational proof.
- **REQUIRES-TEST:** reproducible lab or platform evidence is still required.
- **IMPLEMENTED-VERIFIED:** code and relevant behavior independently inspected/tested at exact commit.
- **OPERATIONALLY-VERIFIED:** selected live target/platform configuration and operation independently evidenced under authorization.
