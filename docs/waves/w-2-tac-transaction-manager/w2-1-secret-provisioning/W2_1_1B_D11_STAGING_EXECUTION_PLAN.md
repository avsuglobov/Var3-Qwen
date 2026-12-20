# W-2.1.1b D-11 — PostgreSQL LOGIN-Credential Readiness Plan

**Status:** proposed read-only staging-readiness plan; requires owner authorization and confirmation of actual staging resources.  
**Target platform:** Linux VPS + Docker Compose (owner-confirmed 2026-12-20).  
**Purpose:** verify that the eight PostgreSQL LOGIN accounts and their staging credentials are ready for the subsequent W-2.2 staging work.  
**Scope:** documentation only. This document does not authorize or perform role creation, password changes, grants, membership changes, migrations, staging deployment, or production operations.

## 1. Purpose and boundary

D-11 is a **read-only readiness gate** for eight PostgreSQL LOGIN accounts on isolated PostgreSQL 16 and PostgreSQL 17 staging contours.

The accounts, passwords, and grants must already have been prepared by the separately authorized database administrator through the approved credential-management process. D-11 verifies their presence, authentication, identity, attributes, memberships, grants, isolation, and evidence hygiene. If an account or grant is wrong or missing, D-11 reports the discrepancy and stops; it does not repair it.

D-11 is not:
- a role or password provisioning procedure;
- a TAC signing-keyring delivery test (that is OD-05);
- implementation or acceptance of the W-2.1.1b provisioning tool (PB-01…PB-49);
- implementation or execution of the OFQ-1(b) corrective SQL wave (PB-50…PB-62);
- the W-2.2 integration acceptance itself.

The eight role names below are sourced from `infra/txcore/migrations/TC-0108-security-layer.sql` at the pinned baseline. The exact commit SHA and migration checksum used for an actual D-11 run must be recorded. If the normative migration changes, the inventory must be reviewed again before execution.

## 2. Authoritative LOGIN-role inventory

TC-0108 defines eight LOGIN roles and nine functional-group membership pairs:

| PostgreSQL LOGIN role | Allowed functional-group membership |
|---|---|
| `app_login` | `aiws_app` |
| `op_login` | `aiws_operator` |
| `op2_login` | `aiws_operator` |
| `op3_login` | `aiws_operator`; `aiws_grant_admin` |
| `ro_login` | `aiws_readonly` |
| `bi_login` | `aiws_readonly` |
| `ga_login` | `aiws_grant_admin` |
| `ga2_login` | `aiws_grant_admin` |

This is eight LOGIN roles and nine membership pairs. `op3_login` has two allowed memberships. Tests must verify the exact membership set, including absence of unlisted or transitive memberships where prohibited by the pinned contract.

For each LOGIN role, verify the normative role attributes from the pinned TC-0108 contract, including `LOGIN`, `INHERIT`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`, and `NOBYPASSRLS`, as applicable to the exact source version. Also verify the absence of unapproved direct privileges in schema `app` and the approved ownership/EXECUTE grant model.

The role names and memberships are identifiers, not credentials. This document does not contain or define passwords, secret values, or production credential material.

## 3. Scope and exclusions

In scope:
- non-mutating readiness assessment of two isolated PostgreSQL environments, one PG16 and one PG17;
- verification that the eight approved LOGIN accounts already exist;
- verification of approved role attributes, functional-group memberships, and grants;
- authentication checks using staging credentials already issued by the database administrator;
- verification that PG16 and PG17 use distinct, environment-specific credentials;
- verification of database identity, environment isolation, and production separation;
- evidence collection and secret-hygiene review.

Out of scope:
- `CREATE ROLE`, `ALTER ROLE`, password changes, credential generation, credential rotation, grants, revokes, or membership changes;
- TAC key generation, provisioning, keyring files, keyring mounts, runtime key loading, TAC rotation/revocation, and OD-05 acceptance;
- W-2.1.1b provisioning-tool implementation or PB-01…PB-49 acceptance;
- OFQ-1(b) corrective SQL implementation or PB-50…PB-62 execution;
- mutating OFQ-1 executor, journal bootstrap, schema changes, or migrations;
- production deployment, production database access, live customer data, or production credentials;
- automatic remediation of any failed readiness check.

## 4. Environment topology

Two independent staging environments are required:

| Property | Staging PG16 | Staging PG17 |
|---|---|---|
| Host/VM | Dedicated or explicitly isolated Linux VPS contour | Separate isolated contour |
| Compose project/network | Unique | Unique |
| PostgreSQL major | 16 | 17 |
| Database and data volume | Dedicated | Dedicated |
| LOGIN credentials | Unique to PG16 | Unique to PG17 |
| App/runtime identity | Verified UID/GID | Verified UID/GID |
| Production connectivity | Denied | Denied |

The environments may share a physical VPS only if the owner accepts the residual risk and the isolation assessment proves separate Compose projects, networks, volumes, databases, credentials, and resource ownership. Separate hosts provide stronger failure-domain isolation.

Actual staging hosts and availability have not been verified. Record infrastructure identifiers in a restricted operational record; do not publish sensitive host details or credentials in repository documentation.

## 5. Credential and responsibility model

The database administrator is responsible for creating the eight accounts, setting passwords, assigning the approved memberships/grants, and delivering staging credentials through a separately approved secure process. Those actions are prerequisites to D-11 and are not performed by D-11.

Requirements:
1. Each environment uses unique credentials; PG16 and PG17 must not share passwords.
2. No production credential may be copied into staging.
3. D-11 receives credentials only through an approved secret channel or runtime secret injection mechanism.
4. Passwords must not appear in Git, command-line arguments, logs, screenshots, environment dumps, or ordinary test artifacts.
5. The test runner receives only the minimum credential required for its specific check.
6. Credential values must not be printed, hashed into public reports, or otherwise exposed by diagnostic output.
7. D-11 must not rotate, reset, revoke, create, or modify any credential.
8. Any missing, expired, or invalid credential is reported as a failure or blocked prerequisite and referred to the database administrator.
9. Provisioning, credential delivery, runtime use, database administration, and independent review remain separate responsibilities.

## 6. Mandatory OFQ-1 precondition gate

**No D-11 staging authentication/readiness run or subsequent W-2.2 staging acceptance may begin until the applicable OFQ-1 database-level invariant has been implemented and verified on both PostgreSQL 16 and PostgreSQL 17, with independent review and the required owner decision recorded.**

This is a prerequisite gate, not authority to implement OFQ-1. The corrective SQL wave and any schema/index changes require their own explicit implementation authorization.

The gate must have reproducible evidence for each PostgreSQL major version demonstrating:
1. the approved OFQ-1 database-level invariant is present and valid;
2. the target partial unique index has the exact approved predicate for active TAC keys (`enabled = true AND retired_at IS NULL`);
3. pre-existing duplicate active keys were checked and handled only through the separately approved procedure before index creation;
4. attempts through every identified alternative key-creation/write path cannot bypass the invariant;
5. the approved OFQ-1 corrective-wave acceptance evidence, including applicable PB-50…PB-62 criteria or their explicitly approved successor, is complete for PG16 and PG17;
6. evidence is bound to the exact source commit, migration checksums, database versions, and test artifacts;
7. independent review and required owner acceptance are recorded.

A CI success badge, design-level test, document statement, or unverified claim that a migration was applied is insufficient. Missing, stale, or contradictory evidence means **BLOCKED**.

Permitted before this gate passes: document review and non-mutating inventory of proposed staging resources. Not permitted: staging role/credential changes, staging acceptance runs, schema changes, or shared-environment operations.

## 7. D-11 read-only test matrix

All checks below are proposed tests, not executed results. Each test must be marked `PASS`, `FAIL`, `BLOCKED`, or `NOT RUN` with evidence. Queries must be read-only and must not change role, password, grant, membership, schema, or data state.

| ID | Check | Expected result |
|---|---|---|
| D11-01 | Connect to the intended PG16 endpoint and verify server identity/version | Exact approved PG16 target |
| D11-02 | Connect to the intended PG17 endpoint and verify server identity/version | Exact approved PG17 target |
| D11-03 | Enumerate the eight LOGIN roles on PG16 | All eight present; no unexpected LOGIN role outside approved inventory |
| D11-04 | Enumerate the eight LOGIN roles on PG17 | All eight present; no unexpected LOGIN role outside approved inventory |
| D11-05 | Verify role attributes on both versions | Exact match to pinned TC-0108 contract |
| D11-06 | Verify `app_login` membership | Only `aiws_app` |
| D11-07 | Verify `op_login` and `op2_login` memberships | Each has only `aiws_operator` |
| D11-08 | Verify `op3_login` memberships | Exactly `aiws_operator` and `aiws_grant_admin` |
| D11-09 | Verify `ro_login` and `bi_login` memberships | Each has only `aiws_readonly` |
| D11-10 | Verify `ga_login` and `ga2_login` memberships | Each has only `aiws_grant_admin` |
| D11-11 | Verify direct and transitive privileges | No unapproved membership or direct privilege; matches pinned contract |
| D11-12 | Verify schema `app` relation/function privileges and ownership model | Exact approved grants; no unapproved direct grants |
| D11-13 | Authenticate each of the eight accounts against PG16 using its pre-issued staging credential | Authentication succeeds only for the intended PG16 account/endpoint |
| D11-14 | Authenticate each of the eight accounts against PG17 using its pre-issued staging credential | Authentication succeeds only for the intended PG17 account/endpoint |
| D11-15 | Verify credential/environment separation | PG16 credentials are not accepted as PG17 credentials and vice versa, where the authentication design permits this negative test without lockout risk |
| D11-16 | Verify production separation | No production endpoint, credential, or data source is used or reachable by the test runner |
| D11-17 | Verify test identity and principal separation | DB administrator, credential delivery, runtime/test runner, and reviewer identities are distinct as approved |
| D11-18 | Verify logs and artifacts | No passwords, secret values, connection strings with credentials, or sensitive environment dumps |
| D11-19 | Repeat read-only inventory and checks | Same expected role/grant state; no database security state changed by D-11 |
| D11-20 | Evidence completeness | Exact commit, migration checksum, DB version/identity, test status, and safe evidence retained |

If the negative cross-environment credential test could cause account lockout or otherwise mutate authentication state, mark it `BLOCKED` and use an independently approved non-locking verification method. Do not weaken authentication policy to make a test pass.

A discrepancy in roles, attributes, memberships, or grants is reported; D-11 does not fix it. The database administrator must handle any remediation under separate authorization, after which the affected read-only checks may be rerun.

## 8. Execution gates

| Gate | Required evidence | Failure disposition |
|---|---|---|
| G0 — Owner scope | Written authorization naming exact environments, checks, baseline, and allowed read-only operations | Stop |
| G1 — Baseline | Pinned commit SHA, file/blob manifest, TC-0108 migration checksum | Stop on mismatch |
| G2 — OFQ-1 | Complete evidence in §6 for PG16 and PG17, independently reviewed and owner-accepted | Stop; BLOCKED |
| G3 — Isolation | Network, volume, database, endpoint, and credential separation evidence | Stop |
| G4 — Account readiness | DB-admin attestation that eight accounts/credentials were prepared under approved process | Stop |
| G5 — Test readiness | Approved secret channel, test-runner identity, lockout-safe test procedure | Stop |
| G6 — Test authorization | Explicitly approved D-11 test matrix and execution identity | Stop |
| G7 — Evidence | Reproducible read-only results and secret-hygiene checks | Acceptance blocked |
| G8 — Review | Independent review of evidence and residual risks | Acceptance blocked |

No gate is considered passed merely because a workflow completed successfully. Evidence must support the specific gate.

## 9. Proposed execution sequence

1. **Non-mutating inventory:** record actual staging contour identifiers in the restricted operational record, Compose version, OS, filesystem, network, volume, and PostgreSQL versions.
2. **Pin baseline:** record exact source commit, TC-0108 blob SHA and migration checksum, and normative role/grant sources.
3. **Verify OFQ-1 gate:** independently verify and record every item in §6 for PG16 and PG17 before D-11 execution.
4. **DB-admin readiness attestation:** obtain confirmation that the eight accounts, grants, and staging credentials already exist and were prepared through the approved process. No secret values are included.
5. **Verify isolation:** confirm the two staging contours are separate and have no production connectivity or shared credentials.
6. **Run D-11 checks:** execute only the authorized read-only matrix using the approved credential channel.
7. **Record discrepancies:** mark failed or blocked checks; do not attempt automatic repair or credential reset.
8. **Evidence review:** verify output contains no passwords, credential-bearing connection strings, or unrelated environment data.
9. **Independent acceptance:** reviewer who did not prepare the tested configuration assesses evidence and residual risks.
10. **Handoff to W-2.2:** only after D-11 and all separate prerequisites are accepted may a separate W-2.2 staging authorization be considered.

## 10. Evidence package

For each PostgreSQL version, preserve:
- pinned source commit SHA, TC-0108 blob SHA, and migration checksum;
- Compose and image identifiers without secret interpolation values;
- PostgreSQL server version and verified environment identity;
- DB-admin readiness attestation without credential values;
- eight-role inventory, attributes, memberships, and grant evidence with sensitive fields redacted;
- authentication test IDs and results, without passwords or credential-bearing URIs;
- applicable OFQ-1 gate evidence;
- test-runner identity, timestamps, status, and safe output;
- secret-hygiene scan result;
- independent review and owner acceptance records.

Evidence must distinguish:
- **CI:** automated ephemeral workflow;
- **LOCAL DESIGN TEST:** local test of a design/helper;
- **STAGING READINESS:** read-only verification against the dedicated staging contour;
- **STAGING ACCEPTANCE:** separately authorized integration acceptance;
- **OPERATIONAL VERIFICATION:** evidence from a controlled real operational process.

These categories are not interchangeable. An artifact digest alone does not establish that extracted contents were independently inspected.

## 11. PASS / FAIL / BLOCKED / NOT RUN

- **PASS:** exact acceptance criteria met and supporting evidence retained.
- **FAIL:** test executed and a required assertion failed.
- **BLOCKED:** test could not meaningfully execute because a mandatory prerequisite, credential, runtime, environment, adapter, or authorization is absent.
- **NOT RUN:** test was not executed.
- A blocked or not-run test must never be represented as PASS.
- A design-level unit test does not prove a staging configuration or end-to-end runtime behavior.

## 12. Stop conditions

Stop the affected check immediately if:
- production connectivity or production credentials are detected;
- environment identity is ambiguous;
- baseline or migration checksum differs from the approved manifest;
- the OFQ-1 gate in §6 is incomplete, differs between PG16/PG17, or cannot be independently evidenced;
- an unexpected privileged role, membership, or grant is present;
- credentials appear in logs, argv, environment dumps, screenshots, or artifacts;
- isolation between PG16 and PG17 cannot be demonstrated;
- a check would modify roles, passwords, grants, memberships, schema, or data;
- a negative authentication check risks account lockout;
- a test would perform an operation outside the exact owner authorization.

## 13. Owner authorization record

Before D-11 execution, record:
- exact staging hosts/VMs or approved isolated runner identities;
- exact Compose project names and database identities;
- PG16/PG17 resource owners;
- approved source commit and D-11 test matrix;
- OFQ-1 evidence package and owner acceptance for both versions;
- DB administrator's readiness attestation for the eight accounts (without secret values);
- identities permitted to administer, deliver credentials, execute read-only checks, and review;
- approved secret-delivery method for the test runner;
- allowed read-only database operations;
- backup/restore and cleanup responsibilities for the staging contour;
- start/end window and stop authority;
- reviewer and acceptance authority.

This document does not authorize D-11 execution. D-11 requires a separate explicit owner authorization naming the scope, environments, and allowed read-only operations. Any role/credential remediation requires a separate DB-administrator authorization.

## 14. Non-authorization

This plan does not authorize:
- creation, alteration, deletion, password changes, rotation, or revocation of PostgreSQL roles or credentials;
- grant/revoke or membership changes;
- W-2.1.1b/c/d/e implementation;
- SQL/DDL or schema changes, including OFQ-1 implementation;
- mutating OFQ-1 execution, journal bootstrap, or corrective SQL;
- provisioning, rotation, or revocation in shared environments;
- staging deployment or database mutation;
- production operations of any kind.

Any such action requires a separate explicit owner authorization after the applicable design, security, and acceptance gates.
