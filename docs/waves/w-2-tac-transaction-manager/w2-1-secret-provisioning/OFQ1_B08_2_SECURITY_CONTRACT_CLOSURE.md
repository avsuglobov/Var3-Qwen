# OFQ-1 B-08.2 — Security Contract Closure

**Status:** Proposed normative contract for independent review.  
**Branch:** `security/ofq1-b08-2-contract-closure`  
**Scope:** Design and test-contract closure only. This document does not authorize an executor, SQL/DDL, journal bootstrap, database access, infrastructure changes, staging, or production.

## 1. Decision and non-goals

B-08.2 closes the design-level ambiguities identified in the preliminary review v3. It does not claim that provider adapters exist or that the design has passed an independent security review.

The selected DDL privilege direction is **Model B: SECURITY DEFINER**. Model A (table-owner login) is not an interchangeable fallback. If Model B cannot meet every control below, execution remains disabled and the design must return for review; do not silently fall back to Model A.

The following remain prohibited in this increment:
- DDL executor or mutating runner implementation;
- corrective-journal bootstrap or repair;
- database connections, catalog changes, grants, role changes or migrations;
- staging/production provisioning or operations;
- CI secrets, runtime configuration or deployment changes.

## 2. Normative invariant: DDL and journal atomicity

A corrective operation is valid only when the exact allowlisted DDL and exactly one matching `SUCCEEDED` row in the pre-bootstrapped corrective journal commit in the **same PostgreSQL transaction**.

The transaction must contain no journal creation, repair, adoption, bootstrap, unrelated DDL, or second success-recording transaction. The journal row must be inserted only after the operation's required catalog postconditions have been checked within the transaction, and the affected-row count must be exactly one.

If the chosen PostgreSQL mechanism, privilege model, or platform cannot provide this atomicity, the operation MUST STOP and the design must be revised. No compensating protocol, second transaction, asynchronous event, or inferred catalog state may simulate atomicity.

The journal is immutable for a given `(target_identity, operation_id, operation_version)`. A checksum mismatch is a hard stop. A pre-existing exact success record may be treated as idempotent only after the full journal and catalog contract has been verified. **No journal row plus an existing valid index is always STOP / controlled reconciliation**; the runner must never synthesize success, adopt the index, or automatically continue.

## 3. SECURITY DEFINER privilege contract (Model B)

The privileged routine must be narrowly scoped to the one reviewed operation and satisfy all of the following:

1. Owner is a dedicated `NOLOGIN` role, not the application role, runner login, schema owner, superuser, or a broadly reused migration role.
2. The routine accepts only typed, bounded operation identifiers and values from a closed allowlist. It accepts no caller-supplied SQL, expression, schema/table/index identifier, search path, role, DSN, checksum override, or target override.
3. No dynamic SQL is permitted unless a future independent review proves it unavoidable; if used, identifiers must come only from immutable constants and be quoted with PostgreSQL identifier-quoting primitives. Values must be bound, never interpolated.
4. The routine has a fixed, explicitly declared safe `search_path` containing only trusted non-writable schemas. `pg_temp` must not be usable for object resolution; explicitly qualify every referenced object.
5. Revoke `EXECUTE` on the routine from `PUBLIC`; grant execution only to the dedicated runner principal. Verify the effective ACL, including inherited role memberships and default privileges.
6. No untrusted principal may create, replace, own, or alter objects in any schema on the routine's resolution path. No untrusted role may alter the routine, its owner, or its dependencies.
7. No `SET ROLE`, `SET SESSION AUTHORIZATION`, role-changing connection option, or pooler behavior that changes effective identity is allowed. At every privileged boundary, require `session_user = current_user = dedicated_runner_login`.
8. The routine must not expose arbitrary table mutation, grant management, ownership changes, extension loading, filesystem/network access, or generic SQL execution.
9. Bootstrap evidence must pin routine identity, owner, language, security-definer flag, `proconfig`, source/definition digest, ACL, schema ownership/writability, dependencies and role memberships. Any drift or inability to inspect is a hard stop.
10. Negative tests must exercise PUBLIC, unrelated login, inherited role, writable schema, temporary-object shadowing, altered search path, routine replacement, role switching, malformed arguments, unexpected operation IDs and checksum mismatch.

The database-specific bootstrap and verification design must be reviewed against PostgreSQL 16 and 17 before any implementation authorization.

## 4. Corrective-journal physical contract and TOCTOU

The journal remains separately pre-bootstrapped per target database by a controlled process outside the runner. The runner is read/verify/use only and MUST NOT create, prepare, modify, recover, repair, or adopt the journal.

The verifier must compare a canonical, signed bootstrap manifest with live catalog evidence. At minimum the evidence covers:
- database and schema identity, relation OID and relation kind;
- exact columns, types, nullability, defaults and generated/identity attributes;
- owner, schema owner, schema CREATE/USAGE privileges and effective role memberships;
- primary/unique/check/foreign-key constraints and all indexes, including predicates and validity/readiness;
- triggers and trigger functions, rewrite rules and event triggers;
- RLS enable/force flags, policies, inheritance/partitioning and relevant parent/child relations;
- table, column, sequence, schema and routine ACLs; default privileges;
- dependencies, ownership, extension membership and relevant object definitions;
- immutable target identity anchor and manifest version/digest.

A partial catalog view is not a pass. Unknown catalog state, unsupported PostgreSQL version, missing manifest, manifest signature failure, extra object, unexpected owner/grant, or fingerprint drift means STOP.

Verification must remain valid through the success insert and commit. The selected design must demonstrate a database-enforced ownership/locking boundary that prevents concurrent DDL, ACL, role-membership, trigger, policy or schema changes from invalidating the verified contract during the operation. The independent review must validate the exact lock set and PostgreSQL 16/17 semantics. If the boundary cannot be proven, STOP; do not rely on a time-of-check-only fingerprint.

## 5. Target identity and backend-session binding

A caller-provided environment name, DSN label, hostname, database name, key ID, or connection string is not a trusted target identity.

The trusted target attestation must be signed by a separately administered trust domain and bind, at minimum:
- immutable target identity and environment identity;
- database identity and cluster/instance lineage;
- backend binding digest for the exact live session (database name, session user, backend PID, backend start, server start);
- attestation ID, key ID, issuance/expiry, unique nonce and protocol version.

The verifier must obtain backend facts from the same authenticated PostgreSQL connection that would be used for the operation, then verify the signed attestation and consume its nonce using a durable atomic one-time store. The session must be pinned: reconnect, pool checkout change, backend PID/start change, server restart, role change, or proxy reroute invalidates the attestation and returns the gate to HOLD/STOP. No attestation may be transferred to a new connection.

The target registry and signing keys must be outside the target database and outside runner control. Restore/clone events must quarantine the clone until an independently administered control plane issues a new target identity. Copied in-database metadata is never sufficient.

## 6. Approval and retry semantics

An approval must be a signed, one-time authorization for one immutable execution attempt, not merely for a reusable operation description. Its signed payload must bind:
- unique `attempt_id` and approval ID;
- operation ID and version;
- target identity and environment;
- exact canonical SQL/operation checksum;
- requester, approver and executor identities;
- approval issue/expiry window and nonce;
- required separation-of-duties policy version.

Requester and approver must be distinct; approver and executor must be distinct unless a separately documented, explicitly approved emergency policy applies. The approval service must use an authoritative, monitored clock. The nonce reservation must be durable and atomic with one-time consumption. Any timeout or ambiguous nonce-store response is FAIL-CLOSED and requires a fresh approval after state reconciliation.

A new attempt always requires a new approval. A rolled-back attempt, expired attempt, changed target/session, changed checksum, or uncertain COMMIT cannot reuse the previous approval. There is no generic retry token in this design.

The current in-memory `Approval` shape does not yet include `attempt_id`, requester/executor separation evidence, or policy version. Those are implementation gaps; do not treat the current verifier as satisfying this contract.

## 7. External audit event contract

The external audit channel is a separate trust domain, not a database table or runner-owned log. It must provide append-only durable storage, authenticated transport and acknowledgements, independent administration, retention, integrity verification and key lifecycle controls.

Each immutable event envelope must bind:
- unique event ID and idempotency key;
- operation ID, operation version, attempt ID and event type;
- target identity and environment;
- correlation ID and strictly ordered per-attempt sequence number;
- canonical payload digest and schema/version;
- producer identity, service identity, timestamp and signing/key ID.

The service must enforce:
1. Same idempotency key + byte-equivalent canonical immutable envelope returns the same persisted event ID and sequence.
2. Same idempotency key + any different field or digest is rejected, emits a security alert, and never overwrites the original.
3. Event IDs are globally unique within the service trust domain; sequence numbers are monotonic per attempt and cannot be supplied or reset by the runner.
4. The ACK is authenticated by the service (for example, signed response or mutually authenticated channel with verifiable server identity), and is bound to the exact persisted event ID, key, sequence, type, correlation, target and digest.
5. A boolean `authenticated=true` or `durable=true` supplied by an adapter is not cryptographic evidence by itself. The adapter must verify the service's authenticated response and persistence semantics before returning an ACK.
6. Audit outage, timeout, malformed ACK, duplicate conflict, integrity failure, or uncertain persistence means no progression to the next lifecycle phase. Before mutation it means no mutation; after mutation begins it means UNKNOWN/HOLD and reconciliation.
7. Audit records are tamper-evident (for example, signed records plus a verifiable hash chain or equivalent immutable storage controls), with documented retention, export, key rotation/revocation and independent read access.

The present `AuditAcknowledgement` data class and `require_durable_ack` helper validate field equality and boolean assertions; they do not themselves authenticate a remote service or prove tamper-evident persistence. A concrete adapter must supply that proof and be independently reviewed.

## 8. Execution hold and release

The hold service must be authoritative, durable, independently administered and outside runner credentials and control. The runner may acquire or request retention but must have no permission or API to release a hold.

The following states all mean HOLD:
- hold service unavailable or read timeout;
- missing, malformed, expired, conflicting or unknown hold record;
- unknown COMMIT outcome;
- incomplete journal/catalog read;
- non-authoritative primary, missing fencing proof or timeline uncertainty;
- audit persistence uncertainty;
- target/session identity mismatch.

Release requires a separate control-plane workflow with dual control, fresh authenticated target and journal/catalog evidence, a reason code, an immutable release event and independent authorization. Release must be impossible using the runner identity, database role, or same approval used for the original operation. Failure to read release state means HOLD remains active.

## 9. HA, COMMIT uncertainty and reconciliation

A fresh connection to a logical endpoint is not proof of the authoritative primary. A NOT_APPLIED conclusion is prohibited unless a selected platform-specific adapter proves all of:
- authoritative current primary identity;
- former-primary fencing (no possibility of continued writes);
- cluster lineage and timeline continuity, including promotion history;
- synchronous/durability contract covering the original commit acknowledgement boundary;
- read-after-write consistency for the exact journal and catalog reads;
- absence of a stale/lagging replica or split-brain route;
- same immutable target identity, independently attested.

If any signal is missing, inconsistent, delayed or unavailable, the result remains UNKNOWN and the hold remains active. A missing journal row on a lagging replica can never prove non-commit. The present classifier has only trusted boolean inputs and is not a platform verifier; production evidence must be generated by an independently reviewed adapter, not caller assertions.

For this design, reconciliation may confirm SUCCESS only from one exact immutable SUCCEEDED journal row plus the expected valid catalog state on the authoritative, fenced primary, with exact target/operation/version/checksum/session binding. A valid index with no matching journal row is STOP/controlled reconciliation. This contract does not define or authorize automatic retry after UNKNOWN.

## 10. Timeout and operational impact contract

Every future executor must enforce all three controls:
- PostgreSQL `lock_timeout` (server-side);
- PostgreSQL `statement_timeout` (server-side);
- an overall server-enforced operation deadline covering lock wait, DDL, journal write and commit.

A client-side timeout alone is insufficient. On client disconnect or timeout, server-side work must be cancelled or its outcome treated as UNKNOWN/HOLD until authoritative reconciliation. Numeric limits remain OPEN pending measured evidence; they must not be guessed.

Before any non-production DDL test, measure on representative PostgreSQL 16/17 targets: lock queueing and write blocking, table size and index build behavior, WAL generation, disk headroom, checkpoint pressure, replication lag, cancellation behavior, failover behavior and recovery time. Define an explicit abort threshold and operational owner. No staging/production measurement or operation is authorized by this document.

## 11. Gate status and required evidence

| Gate | Required evidence | Status after this document |
|---|---|---|
| G0 — Document consistency | Cross-document invariants; no atomicity fallback; STOP semantics | Proposed; independent confirmation required |
| G1 — Design security acceptance | Independent review of privilege, target, approval, audit, hold, HA, journal and timeout contracts | OPEN |
| G2 — Implementation verification | Concrete adapters, routine/bootstrap implementation, PG16/17 adversarial tests | NOT IMPLEMENTED |
| G3 — Platform verification | Selected provider/IAM/KMS/HA/audit/hold configuration and failover/fencing proof | NOT SELECTED |
| G4 — Operational authorization | Owner approval, maintenance window, rollback/reconciliation runbook, independent sign-off | NOT AUTHORIZED |

A reviewer-authored report is required to close G1. Owner review, AI review, passing CI, documentation completion or a self-authored checklist cannot be represented as independent acceptance.

## 12. Explicit non-authorizations

This contract does not authorize:
- execution of any corrective SQL or index DDL;
- creation or modification of the corrective journal;
- any change to W-1 migration files or journal;
- changes to DB roles, grants, ownership or schemas;
- staging or production provisioning, testing or operations;
- deployment or use of a mutating runner.

**Current disposition: design contract proposed; independent security acceptance and all implementation/platform gates remain open.**


## 13. Historical repository integration — B-08.3 reconciliation (2026-12-20)

The repository history records the limited OFQ-1 increments in PRs #80–#102 as merged into `main`. The checked GitHub PR metadata identifies the repository owner account `avsuglobov` as the merger. PR #80 explicitly states that it does not request or authorize merge. The repository materials reviewed for this reconciliation did not establish a separate prior written merge authorization; an out-of-band owner decision cannot be ruled out.

This section records historical integration only. It does not change the gate states above and does not convert merged code, passing CI, owner merge activity or documentation completion into independent security acceptance.

- G1 remains OPEN pending a reviewer-authored independent security report.
- G2 remains NOT IMPLEMENTED / not accepted as a production implementation; the merged helpers and pure gates are not a mutating executor or concrete production trust-service stack.
- G4 remains NOT AUTHORIZED.
- No corrective SQL/DDL, journal bootstrap/repair, live database operation, staging/production provisioning or deployment is authorized by this historical reconciliation.

Further implementation and any operational action require separate, explicit owner authorization after the applicable design, independent review and test gates.
