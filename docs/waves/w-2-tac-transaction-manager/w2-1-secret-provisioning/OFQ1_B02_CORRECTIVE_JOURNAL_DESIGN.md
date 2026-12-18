# OFQ-1 B-02 — Corrective journal schema, atomicity and recovery design

**Status:** DESIGN PROPOSAL — independent review required  
**Baseline:** B-01 target topology decision merged in `8d5cbfb292bb32ed6359e20f7db082c2c87350d6`  
**Scope:** documentation only; no SQL/DDL, journal table, runner, database connection or operational execution.

## 1. Purpose and non-negotiable boundaries

The corrective journal records the committed outcome of the separately allowlisted OFQ-1 corrective operation and provides idempotency/reconciliation evidence. It is not a replacement for, extension of, or compatibility layer around the W-1 migration journal.

The following remain unchanged:
- `infra/txcore/migrate.py`;
- the exact W-1 migration allowlist TC-0101…TC-0108;
- `migration.schema_migrations`;
- the accepted W-2.1.1a TAC provisioning adapter and its tests.

The corrective journal MUST be a separate, pre-bootstrapped object in a dedicated operational schema (proposed name: `ops.corrective_wave_journal`; final schema/name/ownership require B-03 security review). It MUST NOT be dynamically created by an untrusted runner during the corrective operation.

No secret, credential, TAC key value, fingerprint, DSN, private host/network detail, or unredacted error payload may be stored in the journal.

## 2. Journal placement and bootstrap contract

### 2.1 Placement

The journal is local to each verified target database. B-01 defines four distinct DB targets. Each target has its own journal table, while every row also carries a canonical `target_identity` so records remain unambiguous when exported or centrally aggregated.

The identity value MUST be obtained from the trusted target-verification mechanism defined by B-03/R-04. It MUST NOT be accepted as an arbitrary CLI argument, environment label, DSN fragment, key_id component, schema name, or caller-provided journal value.

The physical journal is therefore per-database, but its uniqueness contract is explicitly composite to preserve portability and cross-target audit semantics.

### 2.2 Bootstrap

Bootstrap is a separate, controlled, versioned prerequisite—not part of the OFQ-1 index transaction and not an implicit side effect of the runner.

Before the first corrective operation on a target:
1. an owner-controlled bootstrap artifact creates the dedicated schema/table and required constraints;
2. schema/table ownership is assigned to a non-login or tightly controlled owner principal;
3. the execution principal receives only the minimum required SELECT and INSERT rights plus the exact target-table DDL/lock capability required by the approved runner design;
4. UPDATE/DELETE/TRUNCATE and schema alteration rights on the journal are not granted to the ordinary execution principal;
5. the bootstrap version and checksum are recorded in an owner-controlled deployment record;
6. an independent check verifies the installed journal definition, owner, grants and constraints against the reviewed bootstrap artifact.

Bootstrap failure or drift is a hard stop. The runner MUST NOT self-heal, recreate, alter, or silently adopt a missing/mismatched journal table.

The exact PostgreSQL role/ownership arrangement is a B-03 least-privilege design gate. If PostgreSQL ownership rules require a narrowly controlled owner-executed function or deployment identity, that path must be specified and independently reviewed before implementation.

## 3. Logical record and constraints

The following is a logical schema contract, not executable DDL. Names and physical types are provisional until B-03 review.

| Field | Logical type / constraint | Purpose |
|---|---|---|
| target_identity | bounded opaque text; NOT NULL | Canonical trusted identity for the actual DB target |
| operation_id | bounded text; NOT NULL | Fixed allowlisted operation identifier |
| operation_version | bounded text; NOT NULL | Immutable operation contract version |
| checksum_algorithm | constrained value; NOT NULL | Digest algorithm identifier |
| checksum | fixed-length digest; NOT NULL | Content identity of reviewed immutable operation artifact |
| outcome | constrained enum; NOT NULL | Only `SUCCEEDED` is a committed journal outcome |
| started_at | timestamptz; NOT NULL | DB timestamp captured inside the operation transaction |
| completed_at | timestamptz; NOT NULL | DB timestamp captured inside the operation transaction |
| session_user_name | bounded text; NOT NULL | PostgreSQL-authenticated login identity from `session_user` |
| current_user_name | bounded text; NOT NULL | Effective PostgreSQL role from `current_user` at the defined capture point |
| runner_version | bounded immutable identifier; NOT NULL | Exact runner release/build identity |
| evidence_ref | bounded nullable opaque reference | Pointer to owner-controlled external operational evidence |
| correlation_id | bounded opaque identifier; NOT NULL | Cross-system event correlation, not an identity credential |

Required uniqueness:
`UNIQUE (target_identity, operation_id, operation_version)`.

The checksum is deliberately NOT part of the uniqueness key. It is compared against the immutable existing row. If the same target/operation/version is encountered with a different algorithm or checksum, the runner MUST stop with a checksum-conflict result; it MUST NOT UPDATE or replace the row.

No free-form SQL, raw exception dump, arbitrary metadata JSON, secret-bearing values, or caller-authored executor identity is permitted in the record. Any additional fields require explicit schema versioning and review.

## 4. Operation identity and checksum contract (R-01)

- `operation_id` is selected from a compiled, fixed allowlist; for this wave the logical identifier is `OFQ1_ACTOR_CONTEXT_SINGLE_ACTIVE_KEY`.
- `operation_version` is immutable once published. A semantic change requires a new version, not mutation of a previously released artifact.
- The checksum is computed over a canonical, immutable operation package defined by the release process. The package boundary must include every executable SQL statement and any behavior-affecting manifest/configuration, while excluding secrets and environment-specific credentials.
- The canonicalization algorithm, digest algorithm (SHA-256 proposed), encoding, line-ending policy, manifest format and signature/release provenance are B-03 runner-integrity requirements; implementation must not improvise them.
- Repeating the same target/operation/version with the same checksum is eligible for read-only reconciliation.
- Repeating it with a different checksum, missing checksum metadata, unknown algorithm, or malformed release identity is a hard stop.
- A new operation version is not an automatic permission to execute; it requires a separately reviewed artifact and owner authorization.

## 5. Authenticated executor attribution (R-02)

The runner MUST obtain database identity from the authenticated PostgreSQL session, not from caller input.

At the beginning of the transaction and again immediately before journal insertion, capture and compare:
- `session_user`: login principal authenticated by PostgreSQL;
- `current_user`: effective role at that point.

If role switching is possible, both values are mandatory and any unexpected change is a hard stop. The journal stores both values. If the execution design prohibits role switching, that restriction must be enforced and negative-tested; still capture both fields for audit clarity.

A separate orchestrator/operator identity may be recorded only as a distinct attestation from an authenticated, owner-approved identity provider or signed execution envelope. It MUST NOT replace PostgreSQL session identity and MUST NOT be accepted as an unverified CLI/environment string. The exact attestation mechanism is B-03 scope.

The runner MUST NOT allow caller-supplied values to override the database-observed identity. Database role names are identifiers, not proof that the human/operator approval process was satisfied.

## 6. Transaction and journal atomicity

The journal bootstrap exists before execution. The corrective operation then uses one PostgreSQL transaction for:
1. trusted target verification and immutable operation/checksum validation before mutation;
2. configured lock acquisition and duplicate-active-key precondition recheck under the agreed table lock;
3. exact catalog precondition checks;
4. ordinary partial unique index creation;
5. catalog verification of the created index;
6. insertion of exactly one `SUCCEEDED` journal row with database-captured timestamps and session identities;
7. COMMIT.

The index DDL and success row MUST commit or roll back together. No success record may be committed before the index. No success record may be written in a second transaction after the DDL.

The execution principal MUST NOT update or delete an existing success row. A correction to journal metadata is not an in-place edit; it requires a separately approved, append-only reconciliation/supersession procedure designed and reviewed under a new scope.

## 7. Crash and uncertain-COMMIT recovery

The journal intentionally does not persist a separately committed `STARTED` row. A separate start record would create a second transaction and introduce false states (for example, STARTED without knowing whether DDL committed). Start/attempt telemetry belongs in a protected external append-only execution event channel, not in the authoritative transactional success journal.

Recovery rules:

| Observed state from a fresh authenticated connection to the same verified target | Required action |
|---|---|
| Journal row exists; target/operation/version/checksum match; index is valid and exactly matches expected definition | Report already applied; do not rerun DDL |
| Journal row exists but checksum/algorithm/target/identity or catalog definition differs | STOP; integrity/reconciliation incident |
| No journal row; index absent; prior transaction outcome is confirmed rolled back or no transaction committed | Re-run full preflight only after cause is understood and all gates still pass |
| No journal row; exact valid index exists | STOP for controlled reconciliation; never auto-adopt or synthesize success row |
| No journal row; invalid, not-ready, not-live, or mismatched index exists | STOP; use separately approved recovery procedure |
| Journal row cannot be read because target/connectivity/identity is uncertain | State is UNKNOWN; do not retry or target another DB |
| Client lost connection during COMMIT and cannot establish authoritative state | State is UNKNOWN until a fresh trusted connection resolves both journal and catalog atomically |

Because PostgreSQL commits the DDL and journal insertion in the same transaction, a committed transaction should expose both after reconnect; a rolled-back transaction should expose neither. The runner MUST treat inability to establish this fact as UNKNOWN/STOP, not as permission to retry.

A successful reconciliation is read-only. It verifies the journal row, checksum and live catalog definition. It does not repair mismatches.

## 8. Failure recording and audit evidence

The journal is authoritative only for committed success. Failed attempts, preflight rejections, timeout events, process crashes and uncertain connection outcomes are recorded in a protected append-only external audit channel controlled by the platform owner.

The external channel must correlate to `correlation_id`, target identity, operation/version/checksum, runner version, timestamps, authenticated DB session identity where available, and bounded result code. Sensitive payloads are excluded. The precise event-channel provider, integrity guarantees, retention and access policy are B-03/OD-03 security-review items.

If the external event channel is unavailable, the runner must follow a fail-closed policy defined by B-03. It must not weaken target verification, journal atomicity or secret hygiene to preserve telemetry.

## 9. Required tests before implementation acceptance

The future test plan must cover at minimum:

1. First valid execution commits both index and success row.
2. Forced failure before DDL leaves neither index nor journal success row.
3. Forced failure after DDL but before journal insert rolls back both.
4. Forced failure after journal insert but before COMMIT rolls back both.
5. Successful COMMIT followed by simulated client disconnect is reconciled as already applied.
6. Simulated uncertain COMMIT with unavailable reconnect remains UNKNOWN/STOP and never retries.
7. Same target/operation/version/checksum is read-only idempotent.
8. Same target/operation/version with changed checksum is rejected without modifying journal/catalog.
9. Same operation/version on a different verified target is a distinct journal key.
10. Duplicate journal insertion is rejected by the composite uniqueness constraint.
11. Journal table missing, altered, wrong owner, missing constraint or overbroad grants causes fail-closed rejection.
12. Caller-supplied executor identity is ignored/rejected; journal values match PostgreSQL `session_user` and `current_user`.
13. Role switching between identity capture and journal insertion is detected.
14. Executor cannot UPDATE/DELETE/TRUNCATE journal rows or alter journal schema.
15. Runtime application roles cannot read/write the journal or perform DDL.
16. Journal row contains no secrets, fingerprints, DSNs or unbounded error text.

Run the required matrix on disposable PostgreSQL 16 and 17 instances only after implementation is separately authorized. These are acceptance requirements, NOT tests run by this documentation PR.

## 10. Decision and open dependencies

This B-02 proposal resolves the logical direction for:
- a separate, per-target, pre-bootstrapped corrective journal;
- composite uniqueness `(target_identity, operation_id, operation_version)`;
- immutable checksum conflict behavior;
- database-authenticated executor attribution using both `session_user` and `current_user`;
- atomic DDL plus success-row commit;
- no separately committed STARTED row;
- UNKNOWN/STOP handling for unresolved COMMIT;
- external append-only audit events for failed/attempt lifecycle.

Still OPEN and not closed by this document:
- B-03 physical schema/ownership/grants and trusted runner identity/target-binding details;
- R-03 advisory lock decision and lock order;
- R-04 trust anchor, routing/DNS/proxy controls and independent negative review;
- B-04 numerical timeout values and PG16/17 measurements;
- B-05 duplicate remediation;
- B-06 independent security review and B-07 test acceptance;
- B-08 explicit implementation authorization.

**No implementation is authorized.** This document does not create SQL/DDL, journal schema, runner, CI workflow or database objects; does not access any DB; does not modify data; and does not authorize staging/production activity.
