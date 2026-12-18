# OFQ-1 — Database topology evidence and independent security review

**Status:** evidence template and review checklist; evidence NOT PROVIDED / review NOT PERFORMED  
**Scope:** documentation only

## 1. Database topology evidence

The accepted design direction is one active TAC key per dedicated database/environment target. This is safe only if Development, Test, Staging and Production are demonstrably separate database targets for the operation.

Do not infer isolation from key_id prefixes, deployment labels, separate application processes, or separate schemas. The current provisioning adapter counts all active, non-retired keys in the connected database. Therefore a shared database would make a global per-database uniqueness index semantically wrong for per-environment uniqueness.

### 1.1 Required sanitized evidence

An infrastructure owner must provide a sanitized matrix with one row per environment:

| Environment | Logical DB target ID | PostgreSQL cluster identity (sanitized) | Database name (sanitized) | App/runtime principal class | TAC provisioning principal class | Dedicated target? | Evidence reference |
|---|---|---|---|---|---|---|---|
| Development | NOT PROVIDED | NOT PROVIDED | NOT PROVIDED | NOT PROVIDED | NOT PROVIDED | UNVERIFIED | — |
| Test | NOT PROVIDED | NOT PROVIDED | NOT PROVIDED | NOT PROVIDED | NOT PROVIDED | UNVERIFIED | — |
| Staging | NOT PROVIDED | NOT PROVIDED | NOT PROVIDED | NOT PROVIDED | NOT PROVIDED | UNVERIFIED | — |
| Production | NOT PROVIDED | NOT PROVIDED | NOT PROVIDED | NOT PROVIDED | NOT PROVIDED | UNVERIFIED | — |

Do not put hostnames, IP addresses, DSNs, usernames, credentials, key material, fingerprints, private topology diagrams or security-sensitive network details in this public repository. Use opaque target IDs and sanitized attestations. Sensitive raw evidence belongs in an owner-controlled secure evidence store; repository documents may contain only an opaque evidence reference, reviewer, date, and conclusion.

### 1.2 Proof criteria

For every environment, the owner must establish:
- distinct database target and non-shared database identity;
- no cross-environment application connection path using the same target;
- provisioning adapter target selection is explicit and fail-closed;
- deployment configuration cannot silently redirect a runner to another environment;
- runtime and provisioning identities are environment-scoped;
- backup/restore and disaster-recovery procedures preserve the same isolation boundary;
- independent reviewer can validate the evidence without receiving secrets.

If any two environments share the same database target, mark this gate BLOCKED. Do not proceed with the proposed index until a separately reviewed design introduces an explicit normalized environment discriminator in the data model and adapter; do not parse environment names from key_id.

## 2. Independent security review — required scope

The reviewer must be independent of the author and implementer, have access to the sanitized design/evidence, and record conflicts of interest. Review is not satisfied by CI passing or by the design author reviewing their own work.

### 2.1 Threat model and trust boundaries

- Who can invoke the corrective runner?
- How is the operation allowlist protected from modification?
- How is the target identity verified independently of user-supplied labels?
- Can a caller substitute another database, schema, journal, index name or SQL file?
- Can untrusted application/runtime identities create, alter, or spoof the journal/index?
- Can a concurrent writer bypass runner advisory locks?
- Are all secrets excluded from argv, environment, SQL, journal, logs and artifacts?
- Are logs and evidence references protected from tampering and unauthorized disclosure?

### 2.2 Privileges and execution

- Verify least-privilege grants and object ownership.
- Verify no superuser is used by default.
- Verify journal owner and writer/reader roles.
- Verify trusted bootstrap and checksum verification.
- Verify the runner has no generic SQL execution mode.
- Verify target/environment mismatch fails before mutation.
- Verify operational emergency/dual-control procedure and audit trail.

### 2.3 Transaction, recovery and idempotency

- Duplicate check is repeated while holding the table lock.
- DDL and success journal record have the documented atomicity.
- Unknown COMMIT outcome has a deterministic reconciliation procedure.
- Existing invalid or mismatched same-name index causes hard stop.
- Re-run of a valid completed operation verifies catalog and checksum.
- No automatic duplicate-row remediation.
- Failure and crash paths do not falsely record success.

### 2.4 Review deliverable

Persist in GitHub only a sanitized review report:
- reviewer role/independence declaration (no personal sensitive data);
- commit SHA and document versions reviewed;
- threat model scope;
- findings with severity, affected requirement and remediation;
- evidence references (opaque IDs only);
- explicit PASS / CONDITIONAL PASS / FAIL per gate;
- residual risks and owner decisions required.

Do not publish secrets, fingerprints, closed runbook steps, host/network topology, raw logs or exploit-enabling operational details.

## 3. Gate status

| Gate | Current status | Owner |
|---|---|---|
| Separate DB target proof for all environments | BLOCKED — evidence not supplied | Infrastructure owner |
| Runner target allowlist and threat model | DESIGN REQUIRED | Technical owner |
| Corrective journal schema/bootstrap/permissions/recovery | DESIGN REQUIRED | Database owner |
| Timeout measurements and approved values | OPEN | Database + operations owners |
| Duplicate remediation procedure | OPEN — no mutation without approval | Data owner |
| Independent security review | NOT PERFORMED | Independent reviewer |
| OFQ-1 implementation authorization | NOT GRANTED | Project owner |

No live environment has been inspected by this document. No evidence is fabricated or inferred.
