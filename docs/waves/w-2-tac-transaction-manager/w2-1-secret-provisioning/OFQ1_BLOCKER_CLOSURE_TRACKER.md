# OFQ-1 — Blocker closure tracker

**Status:** tracking template; all gates remain open until evidence is attached and accepted  
**Baseline:** main after PR #72 merge  
**Scope:** documentation only

## 1. Gate tracker

| ID | Blocker / deliverable | Required artifact | Acceptance condition | Status |
|---|---|---|---|---|
| B-01 | Prove dedicated DB target per environment | Sanitized topology matrix + opaque evidence refs | Independent reviewer confirms no environment shares a target | BLOCKED — evidence not present; see `OFQ1_B01_DATABASE_TOPOLOGY_EVIDENCE_ASSESSMENT.md` |
| B-02 | Corrective journal architecture | Schema/ownership/bootstrap/idempotency/recovery specification | DDL/journal atomicity and crash/COMMIT recovery fully specified | OPEN |
| B-03 | Runner trust model | Allowlist, target binding, checksum, least-privilege and threat model | No arbitrary SQL/target override; negative tests specified | OPEN |
| B-04 | Timeout policy | Config contract + PG16/17 measurements | Distinct lock/advisory/statement/operation limits, evidence-based values | OPEN |
| B-05 | Duplicate remediation | Owner-approved controlled procedure | No automatic mutation; backup, approval, execution, witness and verification defined | OPEN |
| B-06 | Independent security review | Sanitized report | No unresolved critical/high findings; residual risk accepted | OPEN |
| B-07 | Test acceptance | PG16/PG17 test matrix and run artifacts | All required tests pass on exact implementation HEAD | NOT STARTED |
| B-08 | Owner implementation authorization | Explicit approval referencing exact PR/scope | Separate written authorization after design/review gates | NOT GRANTED |
| R-01 | Journal uniqueness scope | Explicit composite idempotency key or per-target journal justification | Target/operation/version uniqueness and checksum mismatch behavior specified | OPEN |
| R-02 | Executor attribution | Session identity capture specification | session_user and current_user captured where role switching is possible; caller spoofing prevented | OPEN |
| R-03 | Advisory-lock contract | Deterministic namespace/key, lock order and timeout spec, or explicit removal | No ambiguous optional lock behavior; table lock remains correctness boundary | OPEN |
| R-04 | Trusted target identity | Trust-anchor and target-binding protocol + negative-test plan | Caller cannot substitute environment label/DSN/target; independent reviewer accepts | OPEN |

## 2. Evidence and repository policy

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

## 3. Sequence and stop conditions

1. Infrastructure owner completes B-01 using sanitized evidence.
2. Database/technical owners complete B-02 and B-03.
3. Operations/database owners complete B-04 using representative PG16/PG17 measurements.
4. Data owner prepares B-05; no duplicate row is changed before separate approval.
5. Independent reviewer completes B-06 against a pinned commit.
6. Test plan is finalized (B-07) before implementation.
7. Close R-01…R-04 in the runner/journal design and test plan; independent reviewer accepts each finding.
8. Owner explicitly authorizes implementation scope (B-08).

Stop if target topology is ambiguous, journal/runner ownership is unresolved, duplicate active rows exist without approved remediation, a timeout outcome is ambiguous, an index is invalid/mismatched, or independent review has unresolved critical/high findings.

## 4. Review findings R-01…R-04

The independent review of PR #73 recorded four additional mandatory pre-implementation gates. Detailed requirements are in `OFQ1_CORRECTIVE_WAVE_RUNNER_AND_JOURNAL_DESIGN.md` §9. All remain OPEN: R-01 journal uniqueness scope; R-02 authenticated executor attribution; R-03 advisory-lock contract (if used); R-04 trusted target identity (P1). These findings do not block merging the documentation-only package, but they block implementation readiness.

## 5. Explicit non-authorization

This tracker does not authorize:
- implementation of SQL, DDL, runner, journal or CI workflow;
- changes to W-1 `migrate.py`, TC-0101…TC-0108, or `migration.schema_migrations`;
- changes to accepted W-2.1.1a adapter/tests;
- connecting to or inspecting live databases;
- creating an index, changing TAC rows, or executing a migration;
- staging/production provisioning, migration or deployment.

Each implementation, merge, database operation and deployment requires its own explicit owner authorization.
