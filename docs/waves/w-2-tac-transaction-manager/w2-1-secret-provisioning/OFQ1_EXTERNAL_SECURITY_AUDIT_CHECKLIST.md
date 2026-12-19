# OFQ-1 External Security Audit Checklist

Use this checklist against the exact pinned commits in `OFQ1_EXTERNAL_SECURITY_AUDIT_ASSIGNMENT_v3.md`. Mark each item PASS / FAIL / NEEDS EVIDENCE / NOT RUN / NOT APPLICABLE and cite the source, evidence label and reviewer note. A blank item is not a pass.

## A. Independence and baseline

- [ ] Reviewer did not author the reviewed PRs/design or preliminary review package.
- [ ] Qualifications cover PostgreSQL internals and database security.
- [ ] IAM/attestation/platform conclusions are reviewed by a qualified specialist.
- [ ] Conflict-of-interest declaration received.
- [ ] PR #76 HEAD independently matches `784c7d1dd06beda0f3763d5d9c00052f01d16d6f`.
- [ ] PR #77 HEAD independently matches `5dd2e85d209a19a407898f9d05a47ffd1d605937`.
- [ ] PR #78 HEAD independently matches `4220a91b875a3ddd4524a7c20d00d07167d7408d`.
- [ ] Source blob SHAs independently checked; drift recorded and resolved.
- [ ] Context documents and their exact revisions recorded.
- [ ] Current CI state checked separately from semantic review.

## B. Target identity and backend binding

- [ ] Logical target registry is owner-controlled, signed/versioned and not caller-editable.
- [ ] Caller cannot supply DSN, host, port, DB name, TLS mode, credentials, cluster ID or journal name.
- [ ] Attestation issuer, trust root, key rotation/revocation and signature validation are specified.
- [ ] Attestation is fresh, nonce-bound/anti-replay and bound to operation/request/workload identity.
- [ ] Attestation is bound to the actual authenticated PostgreSQL backend/session, not merely intended endpoint.
- [ ] TLS termination point is identified and included in trust chain.
- [ ] PgBouncer/proxy/pooler routing and session/transaction pooling semantics are addressed.
- [ ] Reconnect, failover, endpoint change and pool reuse force re-authentication/re-binding.
- [ ] Four logical targets are distinct; DB-DEV/TEST/STAGE/PROD credentials and execution authority cannot cross.
- [ ] Clone/restore/PITR targets are quarantined until external identity re-enrolment.
- [ ] current_database(), session_user and current_user are not misrepresented as cluster identity.

## C. COMMIT uncertainty and HA

- [ ] Former primary fencing and authoritative primary selection are defined.
- [ ] Timeline/cluster lineage and promotion semantics are defined.
- [ ] Replication mode and durability guarantees support any NOT_APPLIED conclusion.
- [ ] A lagging replica cannot be used to infer that a transaction did not commit.
- [ ] Journal and catalog are reconciled on the same verified authoritative target.
- [ ] Index validity/readiness/liveness/definition/predicate are checked.
- [ ] Unresolvable outcome remains UNKNOWN/STOP; no blind retry.
- [ ] Backup/PITR restores are reconciled against external audit history.

## D. Privilege model

- [ ] Model A full table-owner authority is enumerated (ALTER/DROP, grants, DML, index creation).
- [ ] Model A is not described as technically one-operation-only unless proven.
- [ ] Model B owner is non-login and narrowly privileged.
- [ ] PUBLIC EXECUTE is revoked and explicit routine ACLs verified.
- [ ] search_path is fixed safely; pg_temp and writable-schema shadowing are addressed.
- [ ] No caller-provided SQL or unsafe dynamic SQL exists.
- [ ] Arguments/identifiers are validated and safely quoted.
- [ ] Function owner, ACL, proconfig and routine definition are verified.
- [ ] No untrusted role can assume owner/executor role.
- [ ] SET ROLE/RESET ROLE and switch-then-restore are structurally impossible or reliably rejected.
- [ ] Positive and negative privileges are demonstrated on PG16 and PG17.

## E. Corrective journal/bootstrap

- [ ] Bootstrap is a separate, controlled, versioned prerequisite.
- [ ] Runner cannot create, repair, modify, recover, adopt or self-heal the journal.
- [ ] Journal target identity comes from a trusted source, not caller input.
- [ ] Exact schema/table/relation kind/owner/columns/types/constraints/indexes are verified.
- [ ] Grants, role memberships and default privileges are checked.
- [ ] Triggers/functions, rewrite rules, RLS/policies, inheritance/partitioning and event triggers are assessed.
- [ ] Journal verification is protected from concurrent DDL/grant changes (TOCTOU).
- [ ] Exactly one SUCCEEDED row is inserted; suppression/redirect behavior is prevented or detected.
- [ ] DDL and SUCCEEDED journal row commit/rollback atomically.
- [ ] No separately committed STARTED row exists in the DB journal.
- [ ] No journal row + valid index is treated as success; it remains controlled reconciliation/STOP per B-02.
- [ ] Checksum mismatch is a hard stop; existing journal row is immutable.

## F. External audit, hold and approvals

- [ ] EXECUTION_INTENT is durably acknowledged before mutation transaction.
- [ ] EXECUTION_STARTED is durably acknowledged before lock/DDL.
- [ ] Event IDs are deterministic/unique and bound to request, attempt, type and sequence.
- [ ] Identical duplicate delivery is safely deduplicated.
- [ ] Same event ID with different content is rejected and alerted.
- [ ] Append-only/tamper-evident properties, retention, access separation and key lifecycle are defined.
- [ ] Audit outage before intent blocks operation.
- [ ] Audit outage after mutation begins produces AUDIT_PENDING/UNKNOWN and execution hold.
- [ ] Hold authority is external to runner; missing/unknown hold state is treated as held.
- [ ] Only separately authorized owner-controlled process can release hold.
- [ ] Approval is one-time, expiring and bound to target/operation/version/artifact digest/window.
- [ ] Requester, approver(s), executor and policy evaluator are distinct as required.
- [ ] Retry after rollback requires new approval or a narrowly defined one-time retry authorization.

## G. SQL/index/locking/timeout behavior

- [ ] One-active-key scope is per dedicated DB target, not global SaaS.
- [ ] Duplicate preflight and recheck under table lock are mandatory.
- [ ] Lock mode and lock order are technically correct and deadlock risks assessed.
- [ ] Ordinary CREATE UNIQUE INDEX is used; CONCURRENTLY/IF NOT EXISTS are not substituted.
- [ ] Write blocking, lock queueing and maintenance window are quantified.
- [ ] WAL, disk headroom, checkpoints, replica lag and failover impact are assessed.
- [ ] lock_timeout, statement_timeout and overall deadline are distinct and server-enforced.
- [ ] PG16/PG17 transaction_timeout differences are handled correctly.
- [ ] Client death/cancellation/connection loss leads to a known or UNKNOWN outcome, never an unsafe retry.
- [ ] Numeric timeout values are evidence-based and owner-approved; no arbitrary default is invented.

## H. W-1 and implementation boundary

- [ ] W-1 migrate.py, TC-0101…TC-0108 and migration.schema_migrations remain outside the corrective-wave design.
- [ ] Accepted W-2.1.1a adapter/tests remain unchanged by these documentation PRs.
- [ ] No claim is made that CI success proves security acceptance.
- [ ] No claim is made that design requirements are implemented or operationally verified.
- [ ] G0/G1/G2/G3/G4 are treated as separate authorization gates.

## I. Evidence and verdict

- [ ] Every material conclusion has evidence label and exact source reference.
- [ ] DOC-VERIFIED is not conflated with PAPER-ONLY.
- [ ] REQUIRES-TEST items are explicitly NOT RUN until evidence exists.
- [ ] Every Critical/High finding blocks the appropriate gate.
- [ ] ACCEPT WITH CONDITIONS has named owner, due date, objective evidence and blocked gate per condition.
- [ ] Re-review scope is defined for all remediations.
- [ ] Residual risks have accountable owners and acceptance authority.
- [ ] Final verdict is one of ACCEPT / ACCEPT WITH CONDITIONS / REJECT / INSUFFICIENT EVIDENCE and names the exact gate.

## Evidence labels

- **DOC-VERIFIED:** present in exact source document; proves only the text says it.
- **PAPER-ONLY:** requirement is described but no implementation/operational evidence exists.
- **REQUIRES-TEST:** needs reproducible lab test, PoC or platform evidence.
- **IMPLEMENTED-VERIFIED:** implementation inspected and independently validated at exact commit.
- **OPERATIONALLY-VERIFIED:** selected live platform/target evidence validated under approved controls.
