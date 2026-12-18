# OFQ-1 — Corrective-wave runner and journal design

**Status:** design proposal; not implementation authorization  
**Parent design:** `OFQ1_CORRECTIVE_SQL_WAVE_SPEC.md`  
**Scope:** documentation only

## 1. Non-negotiable boundaries

- The W-1 runner `infra/txcore/migrate.py`, its exact TC-0101…TC-0108 allowlist/prefix contract, and `migration.schema_migrations` remain unchanged.
- The OFQ-1 corrective operation is a separately allowlisted operation with its own journal namespace/table and explicit target verification.
- No arbitrary SQL input, shell-provided SQL, dynamic migration discovery, or caller-selected journal/table names.
- No secrets in command arguments, environment variables, SQL text, journal rows, logs, artifacts, or repository files.
- This document does not create a runner, table, SQL file, or database object.

## 2. Proposed execution contract

The future runner should accept only a fixed operation identifier (for example `OFQ1_ACTOR_CONTEXT_SINGLE_ACTIVE_KEY_V1`) and a separately configured database target. It must reject:
- unknown operation identifiers;
- unexpected migration files or checksum mismatch;
- target identity not matching an explicit allowlist;
- a target whose environment/database identity cannot be established;
- unsupported PostgreSQL major versions;
- an already-recorded operation with a different checksum;
- a partially present or invalid index that cannot be safely reconciled.

The runner must not accept a free-form SQL path or connection string from an untrusted caller. Connection acquisition must use the approved secret-delivery mechanism and least-privilege identity; no credentials are persisted in the journal.

## 3. Journal responsibilities

The separate corrective journal is an audit/idempotency record, not a replacement for `migration.schema_migrations`.

Minimum logical fields (exact physical schema remains subject to review):

| Field | Requirement |
|---|---|
| operation_id | Fixed allowlisted identifier; primary key or unique key |
| operation_version | Immutable version label |
| checksum | Digest of the reviewed immutable operation definition |
| target_identity | Non-secret canonical database/environment identifier |
| status | Constrained lifecycle state |
| started_at / completed_at | Database timestamps |
| executor_identity | Authenticated DB/session principal, not caller-supplied text |
| runner_version | Immutable build/release identifier |
| outcome | Bounded enum/result code; no raw secrets or unbounded error dump |
| evidence_ref | Optional opaque reference to externally controlled evidence |

Do not store raw connection strings, passwords, TAC key material, fingerprints, private operational details, or full unredacted logs.

## 4. Transaction and state model

Preferred atomicity contract for this narrowly scoped transactional DDL operation:

1. Establish and verify the database target and runner version before any mutation.
2. Start a transaction with explicitly configured lock and statement timeouts.
3. Acquire the documented table lock.
4. Re-run the duplicate-active-key precondition while holding the lock.
5. If duplicates exist, abort without changing rows or creating an index.
6. Verify any same-name index state. A same-name object with a different definition or invalid state is a hard stop; never silently skip it.
7. Create the ordinary partial unique index (not `CONCURRENTLY`, not `IF NOT EXISTS`).
8. Verify catalog properties and normalized definition inside the transaction.
9. Insert the success journal record in the same transaction.
10. Commit once. DDL and success record therefore commit or roll back together.

A failed attempt must not leave a success journal record. A separately committed “started” record may be considered only if the design explicitly handles crash recovery and cannot misrepresent an uncommitted DDL result. Prefer an external append-only execution event or a two-phase journal state with a rigorously specified recovery algorithm; this choice is still OPEN and must be resolved before implementation.

## 5. Idempotency and recovery

- Re-running a completed operation with the same operation version, checksum, and target must verify the live catalog and report “already applied”; it must not blindly rerun DDL.
- A different checksum for the same operation/version is a hard stop.
- If the index exists and is valid with the exact expected definition but no journal row exists, stop for controlled reconciliation; do not auto-adopt it.
- If the index exists but is invalid, not ready, not live, or differs from the expected definition, stop and require a separately reviewed recovery procedure.
- A rolled-back transaction may be retried only after re-running all preconditions.
- No automated deletion of an index, disabling of keys, or remediation of duplicate rows.

## 6. Locking and timeout interaction

The runner must distinguish:
- the transaction-scoped advisory lock (if retained for runner serialization);
- PostgreSQL `lock_timeout` for waiting on heavyweight locks;
- PostgreSQL `statement_timeout` for each statement;
- an overall operation deadline enforced by the caller/orchestrator.

These are not interchangeable. The table lock and duplicate recheck are the correctness boundary; an advisory lock alone does not prevent unrelated writers unless every writer participates in the same advisory-lock protocol. Numerical values and retry policy are intentionally not fixed here; see `OFQ1_TIMEOUT_AND_DUPLICATE_REMEDIATION_POLICY.md`.

## 7. Least privilege and audit

The execution principal must have only the permissions needed to inspect the target, acquire the lock, create the specific index, and write the dedicated journal record. Do not grant broad superuser or schema-owner access by default. If PostgreSQL ownership rules make narrower grants impractical, document the exact owner-controlled execution path and independent controls.

The runner records authenticated principal, operation/checksum, target identity, start/end, result code, and correlation ID. Logs must be structured and bounded; redact DSNs and all credential-bearing values.

## 8. Required design decisions before implementation

- Physical journal schema, owner, grants, bootstrap and upgrade path.
- Whether a “started” state is stored transactionally or in an external event channel.
- Canonical target identity and proof that each environment uses a dedicated DB target.
- Exact runner packaging, trusted invocation path, allowlist and release integrity.
- Locking and timeout values based on measurements.
- Recovery for same-name invalid/mismatched index and crash between execution and evidence publication.
- Independent security review and owner acceptance.

**Implementation status:** NOT AUTHORIZED. No SQL, runner, journal table, CI workflow, or database operation is included in this change.


## 9. Review findings R-01…R-04 — mandatory design gates

These findings were recorded in the independent technical review of PR #73. They do not block merging this documentation package, but must be resolved and independently checked before any implementation authorization.

### R-01 — Journal uniqueness scope (P2)

Define the journal's idempotency key explicitly. Preferred logical uniqueness is `(target_identity, operation_id, operation_version)`, with checksum compared as immutable content identity. If the journal is physically created separately inside each target database, document why a narrower key is sufficient and how cross-target reporting remains unambiguous. A checksum mismatch for the same logical operation/version/target is a hard stop, never an update-in-place. The physical key, constraints, and upgrade behavior remain OPEN pending journal schema design.

### R-02 — Authenticated executor attribution (P2)

Do not accept executor identity from CLI arguments, environment variables, config labels, or caller-supplied journal fields. Capture PostgreSQL-authenticated identity from the session: record `session_user`; also record `current_user` when `SET ROLE` or role switching is possible, and document their distinction. The runner must not allow an untrusted caller to spoof either value. If an external orchestrator identity is also recorded, treat it as a separate authenticated attestation with a defined trust source, not a replacement for database session identity.

### R-03 — Advisory-lock contract (P2; conditional)

If advisory locking is retained, specify a stable namespace and deterministic key derivation bound to the verified target identity and fixed operation ID/version. Define lock acquisition order relative to the table lock (one order for all runner versions), collision properties, timeout behavior, and release semantics. Advisory locking is supplemental serialization only; the table lock plus duplicate recheck remains the database correctness boundary because ordinary application writers may not participate in advisory locking. If no advisory lock is needed, explicitly remove it from the future runner contract and test plan rather than leaving ambiguous optional behavior.

### R-04 — Trusted target identity (P1 implementation gate)

Define a trust anchor independent of caller-supplied environment labels. The target-verification design must combine authenticated connection routing/configuration controlled by the trusted deployment boundary with database-observed identity (for example, database name and stable cluster/system identity where available), and compare the result to an owner-controlled allowlist. Explain how the allowlist is protected, how credentials are bound to the intended target, and how DNS/proxy/connection-pool redirection or a substituted DSN is detected or constrained. `current_database()` or a free-form environment label alone is insufficient. No mutating runner mode is permitted until this protocol is implemented, negative-tested, and independently reviewed.

### Required closure evidence

For each R-01…R-04, publish a sanitized design update, test requirements, named accountable role (not a personal secret), reviewer conclusion, and opaque reference to any sensitive evidence held outside GitHub. All four remain OPEN until accepted. These review findings do not authorize live DB inspection, SQL/DDL, runner implementation, or staging/production access.
