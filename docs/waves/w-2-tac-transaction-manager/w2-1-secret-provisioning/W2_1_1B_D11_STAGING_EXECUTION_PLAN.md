# W-2.1.1b D-11 — Isolated Staging Execution Plan

**Status:** proposed staging plan; requires owner approval and confirmation of actual staging resources.  
**Target platform:** Linux VPS + Docker Compose (owner-confirmed 2026-12-20).  
**Scope:** documentation only. No staging host, database, credentials, Docker Compose, SQL, migration, CI, or production operation is changed or authorized by this document.

## 1. Purpose

Define prerequisites, isolation boundaries, execution sequence, evidence requirements, and acceptance criteria for future W-2 staging validation on PostgreSQL 16 and PostgreSQL 17.

Existing ephemeral CI PostgreSQL jobs are useful evidence for the tests they actually run. They are not, by themselves, proof that dedicated staging VPS resources, staging credentials, the full TAC runtime, or an operational keyring delivery process exist.

## 2. Scope and exclusions

In scope for this plan:
- readiness assessment of two isolated PostgreSQL test environments;
- role and credential inventory;
- synthetic/staging-only TAC key material;
- validation of the approved keyring delivery design;
- controlled execution of explicitly approved test cases;
- evidence collection and cleanup.

Out of scope:
- production deployment or production database access;
- live customer data;
- use of production credentials or production key material;
- corrective SQL wave or mutating OFQ-1 executor;
- W-2.1.1b/c/d/e implementation without separate authorization;
- treating CI success as staging acceptance;
- applying migrations to any shared environment.

## 3. Environment topology

Two independent environments are required:

| Property | Staging PG16 | Staging PG17 |
|---|---|---|
| Host/VM | Dedicated or explicitly isolated Linux VPS contour | Separate isolated contour |
| Compose project/network | Unique | Unique |
| PostgreSQL major | 16 | 17 |
| Database and data volume | Dedicated | Dedicated |
| DB credentials | Unique, environment-specific | Unique, environment-specific |
| TAC test keyring | Unique, staging-only | Unique, staging-only |
| App runtime identity | Verified UID/GID | Verified UID/GID |
| Host secret directory | Separate | Separate |
| Production connectivity | Denied | Denied |

The environments may share a physical VPS only if the owner accepts the residual risk and the isolation assessment proves separate Compose projects, networks, volumes, credentials, keyring directories, and resource ownership. Separate hosts are preferable for stronger failure-domain isolation.

The actual staging hosts and their availability have not been verified by this document. They must be recorded before execution.

## 4. Identity and credential inventory

The W-2 staging readiness record must inventory the eight required PostgreSQL LOGIN roles referenced by the applicable W-2 staging requirements, including:
- exact role name;
- purpose and least-privilege grants;
- environment (PG16 or PG17);
- credential source and delivery owner;
- rotation owner;
- whether the role is needed for the specific test;
- proof that it is not shared with production.

The authoritative role names and grants must be taken from the pinned normative W-1/W-2 documents and migration SQL. This plan intentionally does not invent the eight role names or passwords.

Requirements:
1. Each environment has unique credentials.
2. Credentials are not stored in Git, CI logs, command-line arguments, or unprotected artifacts.
3. No production credential is copied into staging.
4. Provisioning, delivery, runtime, and database-administration responsibilities are separated.
5. The test runner receives only the minimum credential required for its test.
6. Secret values are synthetic or specifically issued for staging and are never reused in production.
7. Secret cleanup and rotation are recorded without disclosing secret values.

## 5. TAC keyring staging

Each staging environment must have a distinct keyring and environment binding.

The staging keyring delivery mechanism must follow the separately reviewed OD-05 design. Before tests:
- verify host directory and file ownership/modes;
- verify the application runtime can read but cannot write;
- verify no other service/container receives the mount;
- verify the keyring is absent from image layers, Git, environment variables, argv, and logs;
- verify runtime load/reload behavior;
- verify that the PG16 keyring cannot be substituted into PG17 and vice versa.

Use only synthetic or staging-only key material. No production TAC signing key may be used.

## 6. Execution gates

Execution proceeds only after all applicable gates are explicitly satisfied:

| Gate | Required evidence | Failure disposition |
|---|---|---|
| G0 — Owner scope | Written authorization naming exact tests, environments, branch/commit, and allowed operations | Stop |
| G1 — Baseline | Pinned commit SHA, file/blob manifest, migration checksums | Stop on mismatch |
| G2 — Isolation | Network, volume, database, credential, and keyring separation evidence | Stop |
| G3 — Identity | Role inventory, grants, UID/GID, principal separation | Stop |
| G4 — Readiness | PostgreSQL health, backups/snapshots if applicable, cleanup plan | Stop |
| G5 — Test authorization | Explicitly approved test matrix and execution identity | Stop |
| G6 — Evidence | Reproducible logs/results with secret-hygiene checks | Acceptance blocked |
| G7 — Cleanup | Evidence that temporary resources and credentials were safely removed/retired | Acceptance blocked |

No gate is considered passed merely because a workflow completed successfully. The evidence must support the specific gate.

## 7. Proposed execution sequence

1. **Inventory:** record actual VPS/VM identifiers in the restricted operational record, Compose version, OS, filesystem, network, volume, and PostgreSQL versions. Do not put sensitive host details or credentials in public repository documentation.
2. **Pin baseline:** record exact source commit and relevant migration checksums.
3. **Prepare isolation:** create separate Compose projects, networks, data volumes, and host secret directories for PG16 and PG17.
4. **Prepare identities:** provision only approved test roles with least privilege and distinct credentials.
5. **Prepare test keyrings:** create distinct staging keyrings and verify OD-05 file/mount requirements.
6. **Preflight:** verify the expected database identity, PostgreSQL major version, role grants, and environment marker.
7. **Execute authorized tests:** run only the explicitly approved matrix. Record each test as PASS, FAIL, BLOCKED, or NOT RUN with evidence.
8. **Negative tests:** attempt prohibited access, cross-environment substitution, wrong identity, missing key, invalid keyring, and recovery failure scenarios.
9. **Evidence review:** verify logs and artifacts contain no secret values, prohibited fingerprints, or unrelated environment data.
10. **Cleanup:** remove ephemeral resources and retire staging credentials/key material according to the approved retention policy.
11. **Independent acceptance:** have a reviewer who did not implement the tested component assess the evidence and residual risks.

## 8. Required test groups

The exact test IDs must be mapped to the approved W-2.1.0 and W-2.1.1b acceptance matrices. At minimum:

### 8.1 Platform and isolation
- PG16 and PG17 are independently identified.
- Staging app can connect only to its intended database.
- Cross-environment network and credential substitution are denied.
- Volumes and keyring directories are not shared unintentionally.
- No production endpoint or credential is reachable from the test runner.

### 8.2 PostgreSQL roles and security
- Expected LOGIN roles exist with exact approved attributes.
- Runtime roles do not have SUPERUSER, CREATEROLE, CREATEDB, REPLICATION, or BYPASSRLS unless a specifically reviewed exception applies.
- SECURITY DEFINER ownership, fixed search_path, and EXECUTE ACLs match the pinned migration contract.
- RLS behavior is tested for allowed, denied, and revoked membership cases.
- Session/actor context cannot be substituted or replayed across connections or environments.

### 8.3 Keyring delivery and recovery
- Read-only mount and runtime file access are verified.
- Invalid ownership, permissions, schema, environment binding, or key state are rejected.
- Interrupted publication preserves a known-good version.
- Runtime reload and rotation behavior are verified.
- Rollback and recovery are exercised using staging-only material.

### 8.4 TAC and transaction lifecycle
- Only implemented and authorized runtime paths are tested.
- Approval, attempt binding, nonce reservation, target identity, audit acknowledgement, cursor recovery, execution hold, and uncertain commit outcomes are tested end-to-end where adapters exist.
- Missing production adapters are marked BLOCKED/NOT IMPLEMENTED, not simulated as PASS.
- No test invokes a mutating production executor.

## 9. Evidence package

For each PG version, preserve:
- pinned source commit SHA and manifest;
- Compose and image identifiers (without secret interpolation values);
- PostgreSQL server version and environment identity;
- role/grant inventory with sensitive fields redacted;
- test IDs, command identity, timestamps, status, and safe output;
- relevant database catalog evidence;
- keyring permission/ownership evidence without key contents or reusable fingerprints;
- fault-injection and recovery outcomes;
- secret-hygiene scan result;
- cleanup result and outstanding residual resources.

Evidence must distinguish:
- **CI:** automated ephemeral workflow;
- **LOCAL DESIGN TEST:** local test of a design/helper;
- **STAGING ACCEPTANCE:** test on the dedicated staging contour;
- **OPERATIONAL VERIFICATION:** evidence from a real controlled operational process.

These categories are not interchangeable. Archive digests should be checked against downloaded artifacts where applicable. A GitHub artifact digest alone does not establish that the extracted contents were independently inspected.

## 10. PASS / FAIL / BLOCKED / NOT RUN

- **PASS:** exact acceptance criteria met and supporting evidence retained.
- **FAIL:** test executed and a required assertion failed.
- **BLOCKED:** test could not be meaningfully executed because a required runtime, adapter, environment, or prerequisite is absent.
- **NOT RUN:** test was not executed.
- A blocked or not-run test must never be represented as PASS.
- A design-level unit test does not prove a production adapter or end-to-end runtime behavior.

## 11. Stop conditions

Stop the affected environment/test immediately if:
- production connectivity or production credentials are detected;
- environment identity is ambiguous;
- baseline or migration checksum differs from the approved manifest;
- an unexpected privileged role or grant is present;
- keyring permissions, owner, or environment binding are incorrect;
- secret material appears in logs, argv, environment dumps, or artifacts;
- isolation between PG16 and PG17 cannot be demonstrated;
- a recovery action could overwrite the only known-good keyring;
- a test would perform an operation outside the exact owner authorization.

## 12. Owner authorization record

Before staging execution, record:
- exact staging hosts/VMs or approved isolated runner identities;
- exact Compose project names and database identities;
- PG16/PG17 resource owners;
- approved source commit and test matrix;
- identities permitted to provision, deliver, execute, and review;
- credentials/keyring lifecycle owner;
- allowed database operations;
- backup/restore and cleanup responsibilities;
- start/end window and stop authority;
- reviewer and acceptance authority.

This document does not authorize staging execution. Staging requires a separate explicit owner authorization naming the scope and allowed operations.

## 13. Non-authorization

This plan does not authorize:
- W-2.1.1b/c/d/e implementation;
- SQL/DDL or schema changes;
- mutating OFQ-1 execution, journal bootstrap, or corrective SQL;
- provisioning, rotation, or revocation in shared environments;
- staging database operations or deployment;
- production operations of any kind.

Any such action requires a separate explicit owner authorization after the applicable design, security, and acceptance gates.
