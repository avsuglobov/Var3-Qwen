# W-2.1.1b OD-05 — Docker Compose TAC Keyring Delivery

**Status:** design proposal for owner/backend review. This document does not itself close OD-05, authorize W-2.1.1b implementation, or authorize staging/production operations.  
**Target platform:** Linux VPS + Docker Compose (owner-confirmed 2026-12-20).  
**Scope:** documentation only; no application, SQL, migration, CI, Compose, host, or database changes.

## 1. Purpose and boundaries

Define a safe delivery boundary for the TAC signing keyring to the AIWS application container on the confirmed deployment platform.

The TAC keyring is a separate security asset from:
- `AIWS_MASTER_KEY`, currently supplied to the production Compose app through the existing `.env` configuration and used for application secret encryption;
- PostgreSQL credentials;
- application authentication/session data stored under `/app/.data`.

This proposal must not repurpose, rename, or silently change any of those existing mechanisms.

The existing W-2.1.1a provisioning adapter provisions a TAC key into PostgreSQL. It does not by itself provide a complete runtime keyring delivery, loading, rotation, or revocation lifecycle. W-2.1.1b remains separately gated and not authorized by this document.

## 2. Delivery options — decision remains open

The confirmed platform is Linux VPS + Docker Compose. This platform fact does **not** select a TAC keyring delivery mechanism, mount type, or filesystem path. OD-05 remains OPEN until the alternatives below have been evaluated against the actual Compose version, host filesystem, application image, and runtime reload behavior.

Options to compare:

1. **Read-only directory bind mount.** The host-managed keyring directory is mounted read-only into the application container. Evaluate atomic replacement of files within the mounted directory, directory ownership/modes, visibility of newly published inodes, and whether staging/recovery files could be exposed to the container.
2. **Read-only single-file bind mount.** One host keyring file is mounted read-only at a container path. Specifically test whether host-side atomic replacement is visible through the existing container mount or whether container recreation is required; do not assume rename semantics.
3. **Docker Compose secrets.** Evaluate file-backed secret behavior on the actual Compose implementation, including UID/GID/mode handling, source-file replacement, update propagation, and container recreation requirements. Do not assume Swarm semantics apply to standalone Compose.
4. **Controlled startup injection or another host-managed mechanism.** Consider only if it can meet secret-hygiene, least-privilege, audit, recovery, and reload requirements without introducing an unapproved orchestrator or secret service.

No option is selected by this document. No exact host path, container path, filename, UID/GID, or mount mode is normative here. Any paths used in experiments must be clearly marked as disposable test values and must not be copied into production configuration by implication.

A read-only container mount, whichever form is selected, does not protect against VPS root, Docker daemon administrators, host compromise, or a privileged operator. Those remain trusted platform authorities and must be included in the threat model.

## 3. Principals and separation of duties

The implementation design must distinguish these identities:

| Principal | Allowed responsibility | Must not receive |
|---|---|---|
| Provisioning principal | Generate/provision key material through the approved provisioning path | Runtime DB superuser or unrestricted host administration |
| Delivery principal | Stage, validate, publish, and recover the host keyring file | Unnecessary application or database privileges |
| Runtime application identity | Read the mounted active keyring | Write access to host keyring or delivery directory |
| Database administrator | Manage PostgreSQL roles and database operations | Automatic access to host delivery secrets |
| Owner/approver | Approve sensitive provisioning and rotation operations | Implicit execution by approval alone |

Production provisioning and rotation should use dual control: an initiator and a distinct approver. Exact identity provider, authentication mechanism, and audit transport remain open design inputs; do not invent them.

## 4. File and mount security requirements

The implementation must demonstrate, rather than assume:

1. Keyring is outside the Git working tree, build context, and Docker image.
2. Keyring content is never placed in Compose interpolation variables or ordinary environment variables.
3. Active file has restrictive permissions (proposed `0600`) and an explicitly verified owner.
4. Parent directories have restrictive permissions and ownership; directory permissions must permit only the required principals.
5. Runtime UID/GID can read the mounted file but cannot modify the host file or directory.
6. Delivery identity can publish only within the designated TAC keyring directory.
7. No unrelated container receives the mount.
8. No keyring is copied between dev, test, staging, and production.
9. Backups and recovery copies are protected to at least the same standard as the active keyring.
10. Secret values, raw keyring contents, and reusable secret fingerprints are excluded from logs and CI artifacts.

The existing image is described as running the application as non-root. The actual numeric UID/GID and file access behavior must be obtained from the built image and verified in a controlled test; do not infer them from a username or assume a bind-mount will map ownership as intended.

## 5. Publication and recovery protocol

The delivery implementation must use a deterministic, single-writer protocol. The following is the required lifecycle contract, not an assertion that it is already implemented:

1. **Authorize:** verify the operation identity, target environment, key identifier, and approval policy.
2. **Preflight:** verify directory ownership, permissions, filesystem, available space, and absence of conflicting publication.
3. **Stage:** create a unique temporary file in the same filesystem and protected directory, with restrictive permissions established at creation.
4. **Write:** write the complete keyring without exposing its contents to stdout, stderr, argv, environment, or logs.
5. **Validate:** parse and validate schema, key identifiers, enabled/retired state, environment binding, and required key metadata. Never print secret values.
6. **Durability:** flush file contents and metadata as required; fsync the file.
7. **Preserve previous version:** retain a protected recovery copy of the last known-good version according to the approved retention policy.
8. **Publish:** use an atomic same-filesystem replacement; fsync the containing directory.
9. **Runtime verification:** cause the runtime to load the intended version using an explicitly implemented reload/restart contract, then verify successful key use without revealing secret material.
10. **Commit operation:** mark the delivery successful only after all post-publication checks pass.
11. **Recover:** on failure, restore the previous known-good version atomically and verify runtime recovery. If recovery cannot be proven, fail closed and require operator intervention.

A rename does not guarantee that an already-running process stops using an old file descriptor or cached key. Runtime reload behavior must be explicitly designed and tested. The design must also account for a bind mount of a single file: host-side atomic replacement can have mount/inode semantics that differ from replacing a file inside the container. A directory mount or controlled container recreation may be safer; this choice must be validated experimentally before finalizing the Compose contract.

## 6. Rotation, overlap, and revocation

Rotation design must specify:
- key identifiers and active/retired states;
- whether old and new keys overlap during rollout;
- which key signs new actor contexts;
- how previously issued contexts remain verifiable during their permitted TTL;
- the point at which the old key can be disabled or revoked;
- how all app replicas/containers observe the same version;
- rollback conditions and maximum recovery time;
- behavior when runtime reload or post-check fails.

Do not revoke the previous key merely because a new file was published. Revocation must respect token lifetime and the approved TAC protocol. If key state in PostgreSQL and the host keyring can become inconsistent, the implementation must fail closed and provide a deterministic reconciliation procedure.

## 7. Required failure and security tests

The W-2.1.1b acceptance suite must include at least:

| ID | Scenario | Required outcome |
|---|---|---|
| OD05-01 | Runtime attempts to write active keyring | Denied |
| OD05-02 | Runtime UID/GID cannot read file | Startup/operation fails closed; no fallback |
| OD05-03 | Wrong owner or permissive mode | Delivery rejected |
| OD05-04 | Symlink/path substitution during staging | Rejected; no unintended file accessed |
| OD05-05 | Disk full or short write | Active version unchanged |
| OD05-06 | Process killed before publication | Active version unchanged; safe retry |
| OD05-07 | Process killed after replacement, before post-check | Recovery determines actual state and restores or verifies a single known-good version |
| OD05-08 | Invalid keyring schema | Rejected before publication |
| OD05-09 | Runtime reload fails | Previous version restored or system remains fail-closed |
| OD05-10 | Concurrent delivery attempts | Serialized; no lost update or mixed state |
| OD05-11 | Host/container path mismatch | Detected before success |
| OD05-12 | Rotation with in-flight actor contexts | Old/new verification behavior matches the approved TTL policy |
| OD05-13 | Logs, argv, environment, artifacts scanned | No secret value or prohibited fingerprint |
| OD05-14 | Backup restore | Restored version validated and usable |
| OD05-15 | Cross-environment keyring substitution | Rejected |

All tests use synthetic keys in isolated environments. A test not run must be marked **NOT RUN**, never PASS.

## 8. Docker Compose-specific decisions still to verify

Before closing OD-05, run a controlled comparison on the actual target platform and record:
- exact Docker Engine and Docker Compose implementation/version;
- host filesystem type and relevant mount/rename semantics;
- actual application image UID/GID and effective access to mounted files;
- directory bind mount versus single-file bind mount behavior during atomic host-side replacement;
- whether an already-running container sees a replacement, retains an old inode, or requires recreation;
- Compose secrets behavior for file-backed secrets, including ownership/mode limitations and update propagation;
- startup injection feasibility and secret exposure surfaces, if retained as an option;
- permissions and mount behavior after container recreation and host reboot;
- backup/restore and crash-recovery behavior;
- whether delivery can be separated from the Compose deployment operator.

The comparison must include evidence for interrupted publication, rollback to a known-good version, runtime reload, and rotation with in-flight actor contexts. The result must identify the selected option and rejected alternatives, but that selection requires a separate explicit owner decision.

Do not assume Docker Compose file-backed secrets provide the required ownership/mode semantics. Do not assume a single-file bind mount observes host-side atomic replacement. Neither behavior is accepted without a reproducible test on the target version.

## 9. Decision record required to close OD-05

The owner/backend decision record must explicitly state:
- selected delivery mechanism and rejected alternatives;
- exact host and container paths;
- UID/GID and directory/file modes;
- identity responsible for provisioning and delivery;
- approval and dual-control process;
- atomic publication and recovery protocol;
- runtime reload strategy;
- rotation overlap and revocation policy;
- backup retention and recovery test;
- staging evidence required;
- residual risks and accountable owner.

Until that record is approved, OD-05 remains **OPEN**. This document is a proposal, not owner approval.

## 10. Non-authorization

This document does not authorize:
- W-2.1.1b/c/d/e implementation;
- changes to accepted W-2.1.1a files;
- code, SQL, schema, migration, CI, runtime configuration, or Docker Compose changes;
- provisioning, rotation, or revocation against shared environments;
- staging or production operations;
- any production key delivery.

Each such activity requires its own explicit owner authorization after the applicable design, security, and acceptance gates.
