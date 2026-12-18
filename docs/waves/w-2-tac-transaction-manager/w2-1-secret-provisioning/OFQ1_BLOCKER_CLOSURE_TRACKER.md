# OFQ-1 — Blocker closure tracker

**Status:** design and implementation-readiness gates tracked separately  
**Baseline:** B-01 target topology merged; B-02 corrective journal design drafted in branch `spec/ofq1-b02-corrective-journal`  
**Scope:** documentation only

## 1. Gate tracker

| ID | Blocker / deliverable | Required artifact | Acceptance condition | Status |
|---|---|---|---|---|
| B-01 | Target database topology | Target topology decision + future deployment-conformance record | Four distinct database targets defined now; actual deployment mapping independently verified before first TAC provisioning/corrective-wave execution | DESIGN DEFINED; DEPLOYMENT VERIFICATION DEFERRED |
| B-02 | Corrective journal architecture | `OFQ1_B02_CORRECTIVE_JOURNAL_DESIGN.md` | Separate pre-bootstrapped per-target journal; composite idempotency key; immutable checksum; session attribution; atomic DDL+success record; crash/COMMIT recovery; independent review | DESIGN DRAFTED; REVIEW OPEN |
| B-03 | Runner trust model | Allowlist, target binding, checksum, least-privilege and threat model | No arbitrary SQL/target override; negative tests specified | OPEN |
| B-04 | Timeout policy | Config contract + PG16/17 measurements | Distinct lock/advisory/statement/operation limits, evidence-based values | OPEN |
| B-05 | Duplicate remediation | Owner-approved controlled procedure | No automatic mutation; backup, approval, execution, witness and verification defined | OPEN |
| B-06 | Independent security review | Sanitized report | No unresolved critical/high findings; residual risk accepted | OPEN |
| B-07 | Test acceptance | PG16/PG17 test matrix and run artifacts | All required tests pass on exact implementation HEAD | NOT STARTED |
| B-08 | Owner implementation authorization | Explicit approval referencing exact PR/scope | Separate written authorization after design/review gates | NOT GRANTED |
| R-01 | Journal uniqueness scope | Explicit composite idempotency key or per-target journal justification | Target/operation/version uniqueness and checksum mismatch behavior specified | DESIGN SPECIFIED; REVIEW OPEN |
| R-02 | Executor attribution | Session identity capture specification | session_user and current_user captured where role switching is possible; caller spoofing prevented | DESIGN SPECIFIED; REVIEW OPEN |
| R-03 | Advisory-lock contract | Deterministic namespace/key, lock order and timeout spec, or explicit removal | No ambiguous optional lock behavior; table lock remains correctness boundary | OPEN |
| R-04 | Trusted target identity | Trust-anchor and target-binding protocol + negative-test plan | Caller cannot substitute environment label/DSN/target; independent reviewer accepts | OPEN |

## 2. B-01 target topology decision

The platform is not launched and no database infrastructure has been provisioned. The target architecture defines four distinct PostgreSQL database targets: DB-DEV, DB-TEST, DB-STAGE and DB-PROD. Development and Test may share a non-production PostgreSQL cluster/instance only if they remain separate databases with separate database-level identities/credentials. Staging must be separate from both. Production must be a dedicated target and separate trust boundary; a separate PostgreSQL cluster/instance from non-production is the preferred target.

Actual deployment conformance is deferred until infrastructure exists. Before first TAC provisioning or corrective-wave execution in any deployed environment, an infrastructure owner must provide sanitized, revision-bound evidence for all four targets and an independent reviewer must confirm that they are distinct. See `OFQ1_B01_DATABASE_TOPOLOGY_EVIDENCE_ASSESSMENT.md`.

## 3. B-02 corrective journal design

See `OFQ1_B02_CORRECTIVE_JOURNAL_DESIGN.md`. The proposal specifies a separate pre-bootstrapped journal local to each verified target; uniqueness on `(target_identity, operation_id, operation_version)`; immutable checksum conflict handling; PostgreSQL-authenticated `session_user` and `current_user`; atomic commit of the index and success record; and UNKNOWN/STOP recovery when COMMIT outcome cannot be established. No separate committed STARTED row is proposed; failed-attempt events belong in a protected external append-only audit channel.

B-02 remains subject to independent review and B-03 least-privilege/target-trust design. No journal schema or database object has been created.

## 4. Evidence and repository policy

Persist in this repository:
- architecture/specifications, decision records, sanitized audit reports;
- test definitions, acceptance matrices, file manifests and reproducible test instructions;
- sanitized CI outcomes and opaque references to controlled evidence.

Never persist in GitHub, CI logs/artifacts or commit history:
- actual secrets, passwords, private keys, TAC key values or fingerprints;
- secret-bearing deployment files;
- raw DSNs, private network topology, host/IP details;
- closed operational runbooks, privileged access procedures or sensitive raw logs.

The owner-controlled secure evidence store is authoritative for sensitive operational evidence. The repository may record only opaque references and sanitized conclusions.

## 5. Sequence and stop conditions

1. Complete B-02 and B-03 design, including journal and trusted runner architecture.
2. Complete B-04 using representative PG16/PG17 measurements before fixing numerical defaults.
3. Complete B-05; no duplicate row is changed before separate approval.
4. Complete B-06 independent review against a pinned commit.
5. Finalize B-07 test plan before implementation.
6. Close R-01…R-04 in the runner/journal design and test plan; independent reviewer accepts each finding.
7. Obtain explicit B-08 owner authorization for a precisely scoped implementation.
8. Before first TAC provisioning or corrective-wave execution against any deployed environment, satisfy the B-01 deployment-conformance gate and verify production trust-boundary controls.

Stop if target identity is ambiguous, two environments resolve to the same database, journal/runner ownership is unresolved, duplicate active rows exist without approved remediation, a timeout outcome is ambiguous, an index is invalid/mismatched, or independent review has unresolved critical/high findings.

## 6. Explicit non-authorization

This tracker does not authorize:
- implementation of SQL, DDL, runner, journal or CI workflow;
- changes to W-1 migrate.py, TC-0101…TC-0108, or migration.schema_migrations;
- changes to accepted W-2.1.1a adapter/tests;
- connecting to or inspecting live databases;
- creating an index, changing TAC rows, or executing a migration;
- provisioning infrastructure or deploying to staging/production.

Each implementation, database operation and deployment requires its own explicit owner authorization. Documentation PR merge does not authorize implementation or operational execution.
