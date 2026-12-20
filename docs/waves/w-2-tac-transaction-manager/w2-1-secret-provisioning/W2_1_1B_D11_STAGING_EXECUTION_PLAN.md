# W-2.1.1b D-11 — PostgreSQL LOGIN-Role Staging Plan

**Status:** proposed staging plan; requires owner approval and confirmation of actual staging resources.  
**Target platform:** Linux VPS + Docker Compose (owner-confirmed 2026-12-20).  
**Scope:** documentation only. No staging host, database, credentials, Docker Compose, SQL, migration, CI, or production operation is changed or authorized by this document.

## 1. Purpose

Define prerequisites, isolation boundaries, execution sequence, evidence requirements, and acceptance criteria for the W-2 staging workstream concerning the eight PostgreSQL LOGIN-role credentials and their least-privilege grants on PostgreSQL 16 and PostgreSQL 17.

D-11 is the **PostgreSQL LOGIN-role credential/staging contour**. It is not the TAC signing-keyring delivery plan. TAC keyring delivery, mount behavior, runtime loading, rotation, and recovery are governed separately by OD-05. The two workstreams have different secrets, principals, acceptance criteria, and authorization gates.

Existing ephemeral CI PostgreSQL jobs are evidence only for the tests they actually run. They do not prove that dedicated staging resources, staging credentials, or operational acceptance exist.

## 2. Scope and exclusions

In scope:
- readiness assessment of two isolated PostgreSQL environments, one PG16 and one PG17;
- authoritative inventory of the eight required PostgreSQL LOGIN roles;
- approved role attributes and least-privilege grants;
- unique, environment-specific staging credentials for those roles;
- separation of provisioning, delivery, runtime, DBA, CI, and review responsibilities;
- controlled execution of explicitly approved role/credential and database-security tests;
- evidence collection, credential rotation/retirement, and cleanup.

Out of scope:
- TAC signing key generation, provisioning, keyring files, keyring mounts, runtime key loading, TAC rotation/revocation, and OD-05 acceptance;
- W-2.1.1b provisioning-tool implementation or acceptance PB-01…PB-49;
- corrective SQL wave OFQ-1(b) implementation itself or execution of PB-50…PB-62 as part of D-11;
- mutating OFQ-1 executor or journal bootstrap;
- production deployment, production database access, live customer data, or production credentials;
- applying migrations to any shared environment.

The authoritative LOGIN-role contract in `infra/txcore/migrations/TC-0108-security-layer.sql` (section 1c, pinned baseline required for the test run) defines these eight LOGIN roles and nine functional-group memberships:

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

This is **eight LOGIN roles and nine role-membership pairs**. `op3_login` is the only listed LOGIN role with two functional-group memberships; the test must verify both, and must also verify that no unlisted membership remains.

For each listed LOGIN role, the staging test must verify the normative attributes (`LOGIN`, `INHERIT`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`, `NOBYPASSRLS`), exact allowed membership set, absence of transitive/unapproved memberships, and absence of direct privileges in schema `app`, in accordance with the pinned TC-0108 contract. The exact source commit and migration checksum must be recorded with the evidence. If the normative migration changes before execution, re-review this inventory and update the test baseline rather than silently using a stale list.

The role names and memberships above are normative identifiers, not credentials. This plan intentionally does not specify or invent passwords, secret values, or production credential material.

## 3. Environment topology

Two independent environments are required:

| Property | Staging PG16 | Staging PG17 |
|---|---|---|
| Host/VM | Dedicated or explicitly isolated Linux VPS contour | Separate isolated contour |
| Compose project/network | Unique | Unique |
| PostgreSQL major | 16 | 17 |
| Database and data volume | Dedicated | Dedicated |
| LOGIN-role credentials | Unique, environment-specific | Unique, environment-specific |
| App/runtime identity | Verified UID/GID | Verified UID/GID |
| Production connectivity | Denied | Denied |

The environments may share a physical VPS only if the owner accepts the residual risk and the isolation assessment proves separate Compose projects, networks, volumes, databases, credentials, and resource ownership. Separate hosts are preferable for stronger failure-domain isolation.

Actual staging hosts and availability have not been verified. Record them in a restricted operational record; do not publish sensitive host details or credentials in repository documentation.

## 4. LOGIN-role and credential inventory

For each of the eight authoritative PostgreSQL LOGIN roles, record:
- exact role name and normative source;
- purpose and approved least-privilege attributes/grants;
- environment (PG16 or PG17);
- credential source and delivery owner;
- rotation and retirement owner;
- which approved test requires the role;
- proof that credentials are unique to the environment and not shared with production.

Requirements:
1. Role names, attributes, and grants must match the pinned normative specification and migration contract.
2. Each environment has unique credentials; PG16 and PG17 must not share passwords.
3. No production credential is copied into staging.
4. Credentials are not stored in Git, CI logs, command-line arguments, unprotected artifacts, or ordinary environment dumps.
5. Provisioning, credential delivery, runtime use, and database administration responsibilities are separated according to the approved principal matrix.
6. The test runner receives only the minimum credential required for its specific test.
7. Secret values are synthetic or specifically issued for staging and are never reused in production.
8. Rotation, retirement, and cleanup are recorded without disclosing secret values.

## 5. Mandatory OFQ-1 precondition gate

**No D-11 staging database role provisioning, credential delivery, or W-2 staging acceptance test may begin until OFQ-1 has been implemented and verified for both PostgreSQL 16 and PostgreSQL 17.**

This is a mandatory owner-approved prerequisite, not a task delegated to D-11. The corrective SQL wave and any schema/index changes require their own explicit implementation authorization and must not be performed under this plan.

The gate must have reproducible evidence for each target PostgreSQL major version demonstrating:
1. the approved OFQ-1 database-level invariant is present and valid;
2. the target partial unique index has the exact approved predicate for active TAC keys (enabled = true AND retired_at IS NULL);
3. pre-existing duplicate active keys were checked and handled only through the separately approved procedure before index creation;
4. attempts through every identified alternative key-creation/write path cannot bypass the invariant;
5. the approved OFQ-1 corrective-wave acceptance evidence (including the applicable PB-50…PB-62 criteria or their explicitly approved successor) is complete for PG16 and PG17;
6. the evidence is bound to the exact source commit, migration checksums, database versions, and test artifacts;
7. independent review and the required owner decision are recorded.

A CI success badge, design-level test, document statement, or unverified claim that the migration was applied is not sufficient. Missing, stale, or contradictory evidence means **BLOCKED**. PB-50…PB-62 belong to the separate OFQ-1(b) corrective SQL wave; they are not reclassified as W-2.1.1b tests.

Permitted before this gate passes: documentation review and non-mutating inventory of proposed staging resources. Not permitted: staging database mutations, role/credential provisioning, W-2 staging tests, or any shared-environment operation.

## 6. Execution gates

Execution proceeds only after all applicable gates are explicitly satisfied:

| Gate | Required evidence | Failure disposition |
|---|---|---|
| G0 — Owner scope | Written authorization naming exact tests, environments, branch/commit, and allowed operations | Stop |
| G1 — Baseline | Pinned commit SHA, file/blob manifest, migration checksums | Stop on mismatch |
| G2 — OFQ-1 | Mandatory evidence in §5 for both PG16 and PG17, independently reviewed and owner-accepted | Stop; BLOCKED |
| G3 — Isolation | Network, volume, database, and credential separation evidence | Stop |
| G4 — Identity | Eight-role inventory, grants, UID/GID, and principal separation | Stop |
| G5 — Readiness | PostgreSQL health, backups/snapshots if applicable, cleanup plan | Stop |
| G6 — Test authorization | Explicitly approved D-11 test matrix and execution identity | Stop |
| G7 — Evidence | Reproducible logs/results with secret-hygiene checks | Acceptance blocked |
| G8 — Cleanup | Evidence that temporary resources and credentials were safely removed/retired | Acceptance blocked |

No gate is considered passed merely because a workflow completed successfully. Evidence must support the specific gate.

## 7. Proposed execution sequence

1. **Non-mutating inventory:** record actual VPS/VM identifiers in the restricted operational record, Compose version, OS, filesystem, network, volume, and PostgreSQL versions.
2. **Pin baseline:** record exact source commit, normative role/grant sources, and relevant migration checksums.
3. **Prepare isolation:** after the applicable authorization, create separate Compose projects, networks, data volumes, and databases for PG16 and PG17.
4. **Verify OFQ-1 gate:** independently verify and record every item in §5 before role/credential changes or D-11 tests.
5. **Prepare identities:** provision only the eight approved test roles with exact approved attributes/grants and distinct credentials.
6. **Preflight:** verify expected database identity, PostgreSQL major version, role attributes/grants, and environment marker.
7. **Execute authorized tests:** run only the explicitly approved D-11 matrix. Record each test as PASS, FAIL, BLOCKED, or NOT RUN with evidence.
8. **Negative tests:** attempt prohibited privilege escalation, cross-environment credential substitution, unauthorized role use, and access outside approved grants.
9. **Evidence review:** verify logs and artifacts contain no secret values or unrelated environment data.
10. **Cleanup:** retire ephemeral resources and staging credentials according to the approved retention policy.
11. **Independent acceptance:** have a reviewer who did not implement the tested component assess the evidence and residual risks.

## 8. Required test groups

Exact test IDs must be mapped to the approved W-1/W-2 role and database-security acceptance matrices. At minimum:

### 8.1 Platform and isolation
- PG16 and PG17 are independently identified.
- Staging app can connect only to its intended database.
- Cross-environment network and credential substitution are denied.
- Databases, volumes, and credentials are not shared unintentionally.
- No production endpoint or credential is reachable from the test runner.

### 8.2 PostgreSQL LOGIN roles and security
- Exactly the expected eight LOGIN roles exist with approved attributes.
- Grants match the pinned least-privilege contract.
- Runtime roles do not have SUPERUSER, CREATEROLE, CREATEDB, REPLICATION, or BYPASSRLS unless a specifically reviewed exception applies.
- SECURITY DEFINER ownership, fixed search_path, and EXECUTE ACLs match the pinned migration contract.
- RLS behavior is tested for allowed, denied, and revoked membership cases.
- Session/actor context cannot be substituted or replayed across connections or environments.

### 8.3 Credential lifecycle and hygiene
- PG16 and PG17 credentials are distinct and environment-bound.
- Unauthorized principals cannot retrieve or replace credentials.
- Rotation and retirement follow the approved procedure.
- Interrupted delivery or cleanup does not leave an untracked usable credential.
- Logs, argv, environment dumps, and artifacts contain no credential values.

### 8.4 TAC and transaction lifecycle boundary
- D-11 does not claim to validate TAC keyring delivery or the complete TAC runtime.
- Any TAC runtime checks are performed only under their own approved scope and after the applicable OFQ-1 gate.
- Missing production adapters are marked BLOCKED/NOT IMPLEMENTED, not simulated as PASS.
- No test invokes a mutating production executor.

## 9. Evidence package

For each PostgreSQL version, preserve:
- pinned source commit SHA and file/blob manifest;
- Compose and image identifiers without secret interpolation values;
- PostgreSQL server version and environment identity;
- eight-role inventory and grant evidence with sensitive fields redacted;
- test IDs, command identity, timestamps, status, and safe output;
- relevant database catalog evidence, including OFQ-1 gate evidence;
- secret-hygiene scan result;
- cleanup result and outstanding residual resources;
- independent review and owner acceptance records.

Evidence must distinguish:
- **CI:** automated ephemeral workflow;
- **LOCAL DESIGN TEST:** local test of a design/helper;
- **STAGING ACCEPTANCE:** test on the dedicated staging contour;
- **OPERATIONAL VERIFICATION:** evidence from a real controlled operational process.

These categories are not interchangeable. An artifact digest alone does not establish that extracted contents were independently inspected.

## 10. PASS / FAIL / BLOCKED / NOT RUN

- **PASS:** exact acceptance criteria met and supporting evidence retained.
- **FAIL:** test executed and a required assertion failed.
- **BLOCKED:** test could not meaningfully execute because a mandatory prerequisite, runtime, adapter, environment, or authorization is absent.
- **NOT RUN:** test was not executed.
- A blocked or not-run test must never be represented as PASS.
- A design-level unit test does not prove a production adapter or end-to-end runtime behavior.

## 11. Stop conditions

Stop the affected environment/test immediately if:
- production connectivity or production credentials are detected;
- environment identity is ambiguous;
- baseline or migration checksum differs from the approved manifest;
- the OFQ-1 gate in §5 is incomplete, differs between PG16/PG17, or cannot be independently evidenced;
- an unexpected privileged role or grant is present;
- credentials appear in logs, argv, environment dumps, or artifacts;
- isolation between PG16 and PG17 cannot be demonstrated;
- a recovery action could destroy the only known-good credential set;
- a test would perform an operation outside the exact owner authorization.

## 12. Owner authorization record

Before staging execution, record:
- exact staging hosts/VMs or approved isolated runner identities;
- exact Compose project names and database identities;
- PG16/PG17 resource owners;
- approved source commit and D-11 test matrix;
- OFQ-1 evidence package and owner acceptance for both versions;
- identities permitted to provision, deliver, execute, and review;
- credential lifecycle owner;
- allowed database operations;
- backup/restore and cleanup responsibilities;
- start/end window and stop authority;
- reviewer and acceptance authority.

This document does not authorize staging execution. Staging requires a separate explicit owner authorization naming the scope and allowed operations.

## 13. Non-authorization

This plan does not authorize:
- W-2.1.1b/c/d/e implementation;
- SQL/DDL or schema changes, including OFQ-1 implementation;
- mutating OFQ-1 execution, journal bootstrap, or corrective SQL;
- provisioning, rotation, or revocation in shared environments;
- staging database operations or deployment;
- production operations of any kind.

Any such action requires a separate explicit owner authorization after the applicable design, security, and acceptance gates.
