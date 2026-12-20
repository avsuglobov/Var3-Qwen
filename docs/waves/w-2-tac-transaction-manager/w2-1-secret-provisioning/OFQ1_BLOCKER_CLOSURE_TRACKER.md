# OFQ-1 — Blocker closure tracker

**Status:** design and implementation-readiness gates tracked separately  
**Baseline:** B-01 and B-02 design packages merged to main; B-03 proposal drafted in branch spec/ofq1-b03-runner-trust-model  
**Scope:** documentation only

## 1. Gate tracker

| ID | Blocker / deliverable | Required artifact | Acceptance condition | Status |
|---|---|---|---|---|
| B-01 | Target database topology | Target topology decision + future deployment-conformance record | Four distinct database targets defined now; actual deployment mapping independently verified before first TAC provisioning/corrective-wave execution | DESIGN DEFINED; DEPLOYMENT VERIFICATION DEFERRED |
| B-02 | Corrective journal architecture | OFQ1_B02_CORRECTIVE_JOURNAL_DESIGN.md | Separate pre-bootstrapped per-target journal; composite idempotency key; immutable checksum; session attribution; atomic DDL+success record; crash/COMMIT recovery | DESIGN PROPOSAL MERGED; INDEPENDENT ACCEPTANCE OPEN |
| B-03 | Runner trust model | OFQ1_B03_RUNNER_TRUST_MODEL.md | Signed immutable release; backend-bound target attestation; protected target registry; durable audit-event sequencing; structurally prohibited role switching; owner-controlled DDL identity; fail-closed negative tests | DESIGN REVISED; INDEPENDENT REVIEW OPEN |
| B-04 | Timeout policy | Config contract + PG16/17 measurements | Distinct table lock_timeout, statement_timeout and overall operation deadline; evidence-based values. No OFQ-1 PostgreSQL advisory-lock timeout because B-03 proposes removing that lock. Any non-PostgreSQL advisory mechanism must be separately identified and justified if later introduced. | OPEN |
| B-05 | Duplicate remediation | Owner-approved controlled procedure | No automatic mutation; backup, approval, execution, witness and verification defined | OPEN |
| B-06 | Independent security review | Sanitized report | No unresolved critical/high findings; residual risk accepted | OPEN |
| B-07 | Test acceptance | PG16/PG17 test matrix and run artifacts | All required tests pass on exact implementation HEAD | NOT STARTED |
| B-08 | Owner implementation authorization | Explicit approval referencing exact PR/scope | Separate written authorization after design/review gates | LIMITED INCREMENTS IMPLEMENTED AND MERGED; FURTHER IMPLEMENTATION AUTHORIZATION NOT GRANTED |
| R-01 | Journal uniqueness scope | Explicit composite idempotency key | target/operation/version uniqueness and checksum mismatch behavior specified | DESIGN SPECIFIED; REVIEW OPEN |
| R-02 | Executor attribution | Session identity capture specification | session_user/current_user captured; caller spoofing prevented; SET ROLE/RESET ROLE and role-switch/restore structurally prohibited or independently attested and negative-tested | DESIGN REVISED; REVIEW OPEN |
| R-03 | Advisory-lock contract | Explicit removal or deterministic contract | No advisory lock in OFQ-1 runner; table lock plus duplicate recheck is correctness boundary; PG16/17 concurrency evidence required | REMOVAL PROPOSED; REVIEW OPEN |
| R-04 | Trusted target identity | Trust-anchor and target-binding protocol + negative-test plan | Fresh, anti-replay provider/control-plane attestation bound to the actual backend session; TLS/proxy/pooler/failover semantics specified; independent reviewer accepts | DESIGN REVISED; PLATFORM EVIDENCE DEFERRED; REVIEW OPEN |

## 2. B-01 target topology decision

The platform is not launched and no database infrastructure has been provisioned. The target architecture defines four distinct PostgreSQL database targets: DB-DEV, DB-TEST, DB-STAGE and DB-PROD. Development and Test may share a non-production PostgreSQL cluster/instance only if they remain separate databases with separate database-level identities/credentials. Staging must be separate from both. Production must be a dedicated target and separate trust boundary; a separate PostgreSQL cluster/instance from non-production is the preferred target.

Actual deployment conformance is deferred until infrastructure exists. Before first TAC provisioning or corrective-wave execution in any deployed environment, an infrastructure owner must provide sanitized, revision-bound evidence for all four targets and an independent reviewer must confirm that they are distinct. See OFQ1_B01_DATABASE_TOPOLOGY_EVIDENCE_ASSESSMENT.md.

## 3. B-02 corrective journal design

See OFQ1_B02_CORRECTIVE_JOURNAL_DESIGN.md. The merged proposal specifies a separate pre-bootstrapped journal local to each verified target; uniqueness on (target_identity, operation_id, operation_version); immutable checksum conflict handling; PostgreSQL-authenticated session_user and current_user; atomic commit of index and success record; and UNKNOWN/STOP recovery when COMMIT outcome cannot be established. No separate committed STARTED row is proposed; failed-attempt events belong in a protected external append-only audit channel.

The document is merged as a design proposal; independent security acceptance remains open pending B-03 and review.

## 4. B-03 runner trust model

See OFQ1_B03_RUNNER_TRUST_MODEL.md. The proposal requires a signed immutable runner release; protected owner-controlled target registry; no caller-supplied DSN/credentials/SQL/checksum; combined TLS, infrastructure-control-plane and database-observed target identity; per-target credentials and execution principals; journal ownership/grant verification; dual-control authorization for critical production actions; and fail-closed handling of uncertain target/COMMIT state.

R-03 proposes removing PostgreSQL advisory locking from the corrective runner. The table lock plus duplicate recheck remains the correctness boundary. This is a proposal pending independent review and PG16/17 concurrency tests. B-04 therefore excludes a PostgreSQL advisory-lock timeout unless a different advisory-lock mechanism is separately introduced and justified. R-04 remains open until the actual platform trust anchor, fresh anti-replay attestation and actual-backend connection-routing guarantees are selected and evidenced. B-03 also defines a fail-closed external audit-channel policy, structural prohibition of role switching, and an owner-controlled DDL execution arrangement as requirements; these are not yet implemented or operationally proven.

## 5. Evidence and repository policy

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

## 6. Sequence and stop conditions

1. Complete B-03 design and independent review, including R-03/R-04.
2. Complete B-04 using representative PG16/PG17 measurements before fixing numerical defaults.
3. Complete B-05; no duplicate row is changed before separate approval.
4. Complete B-06 independent review against a pinned commit.
5. Finalize B-07 test plan before implementation.
6. Close R-01…R-04 in the runner/journal design and test plan; independent reviewer accepts each finding.
7. Obtain explicit B-08 owner authorization for a precisely scoped implementation.
8. Before first TAC provisioning or corrective-wave execution against any deployed environment, satisfy B-01 deployment-conformance gate and verify production trust-boundary controls.

Stop if target identity is ambiguous, two environments resolve to the same database, journal/runner ownership is unresolved, duplicate active rows exist without approved remediation, a timeout outcome is ambiguous, an index is invalid/mismatched, or independent review has unresolved critical/high findings.

## 7. Explicit non-authorization

This tracker does not authorize:
- implementation of SQL, DDL, runner, journal or CI workflow;
- changes to W-1 migrate.py, TC-0101…TC-0108, or migration.schema_migrations;
- changes to accepted W-2.1.1a adapter/tests;
- connecting to or inspecting live databases;
- creating an index, changing TAC rows, or executing a migration;
- provisioning infrastructure or deploying to staging/production.

Each implementation, database operation and deployment requires its own explicit owner authorization. Documentation PR merge does not authorize implementation or operational execution.


## 1.1 B-08 implementation and merge provenance reconciliation (2026-12-20)

The initial B-08 authorization recorded in `OFQ1_B08_IMPLEMENTATION_STATUS.md` permitted a limited implementation in a separate branch and explicitly excluded merge and staging/production operations. The repository history now records PRs #80–#102 as merged into `main`; the checked PR metadata identifies the repository owner account `avsuglobov` as merger. PR #80 states that it does not request or authorize merge.

This tracker records the merge as a historical repository fact. The reviewed repository materials did not establish a separate prior written authorization for those merges. This is a provenance gap, not a finding that an unauthorized person performed the merges; an out-of-band owner decision may exist.

This historical integration does not grant prospective permission. B-08 is only partially satisfied as to the limited increments already merged. Further implementation—including a mutating runner, SQL/DDL, journal bootstrap or CI/runtime changes—requires a new, explicit owner authorization naming the precise scope. Database access, staging and production actions require their own separate authorization and all applicable gates.

B-06 remains OPEN. B-07 remains NOT STARTED unless and until the required acceptance matrix and artifacts are recorded against the exact implementation HEAD. G1/G2/G4 remain in the states defined by the B-08.2 security contract.
