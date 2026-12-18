# OFQ-1 B-01 — Database topology evidence assessment

**Assessment date:** 2026-12-18  
**Assessment type:** repository-only, read-only evidence review  
**Baseline:** `main` at `98fb2413f096ef47c1e5515f6bdc04fcf1126771` (PR #73 merge)  
**Result:** **BLOCKED — topology not evidenced**  
**Scope:** documentation only; no live infrastructure or database access.

## 1. Decision required

The accepted OFQ-1 invariant is at most one active TAC key per dedicated database target/environment. The current W-2.1.1a adapter counts all enabled, non-retired keys in the connected database. Therefore, the proposed partial unique index is safe only if the database target connected by each environment is isolated from every other environment that may provision TAC keys.

The repository establishes this as a prerequisite, but the reviewed material does not prove the deployed mapping:

- Development → dedicated DB target;
- Test → dedicated DB target;
- Staging → dedicated DB target;
- Production → dedicated DB target.

No assumption of separation is made. A naming convention, environment variable, key_id suffix, separate credential, separate schema, or separate connection-pool label is not sufficient proof by itself.

## 2. Evidence reviewed

The following repository artifacts were reviewed on the stated baseline:

1. `OFQ1_CORRECTIVE_SQL_WAVE_SPEC.md` — §1–2 require separate DB targets and explicitly define STOP if environments share one database.
2. `OFQ1_CORRECTIVE_SQL_WAVE_DESIGN_REVIEW.md` — §1–3 record that topology evidence is still a pre-implementation blocker.
3. `OFQ1_BLOCKER_CLOSURE_TRACKER.md` — B-01 requires a sanitized topology matrix plus opaque evidence references and independent confirmation.
4. `infra/txcore/provision_tac_key.py` and the accepted W-2.1.1a contract, as described in the existing design review — active-key counting is database-wide, not partitioned by environment.

The reviewed documentation contains requirements and proposed controls, not an authoritative inventory of deployed database targets or evidence of non-sharing.

## 3. Evidence gap

| Required fact | Evidence visible in repository | Assessment |
|---|---|---|
| Development maps to a dedicated DB target | No authoritative sanitized deployment mapping located in reviewed OFQ-1 package | NOT EVIDENCED |
| Test maps to a dedicated DB target | No authoritative sanitized deployment mapping located in reviewed OFQ-1 package | NOT EVIDENCED |
| Staging maps to a dedicated DB target | No authoritative sanitized deployment mapping located in reviewed OFQ-1 package | NOT EVIDENCED |
| Production maps to a dedicated DB target | No authoritative sanitized deployment mapping located in reviewed OFQ-1 package | NOT EVIDENCED |
| No two environments resolve to the same database target | No independent comparison/evidence reference located | NOT EVIDENCED |
| Evidence is current and tied to a known deployment/config revision | No revision-bound evidence reference located | NOT EVIDENCED |

This is a statement about the evidence available in the repository review, not a claim that the environments currently share a database.

## 4. Safe evidence package required to close B-01

The infrastructure owner should produce a sanitized matrix with one row per environment and the following fields only:

- environment name;
- opaque target identifier (stable pseudonymous label, not hostname, IP, DSN, database name, cloud resource ID, or secret);
- isolation class and boundary (for example, separate PostgreSQL cluster/instance/database, with enough detail for a reviewer to distinguish actual database isolation from a naming convention);
- deployment/configuration revision or immutable evidence reference;
- evidence collection timestamp;
- reviewer identity/role recorded in the owner-controlled evidence system;
- conclusion whether any other environment resolves to the same database target.

The owner-controlled secure evidence store remains authoritative. GitHub may contain only the sanitized matrix, opaque evidence references, a sanitized conclusion, and a review record. Do not upload raw configuration, Terraform state, connection strings, credentials, private host/network details, fingerprints, secret values, or privileged runbook material.

A reviewer must independently verify that the opaque identifiers correspond to distinct actual database targets, not merely distinct labels. The evidence should be reproducible from the authoritative deployment inventory/configuration without disclosing sensitive values.

## 5. Acceptance criteria

B-01 may be marked CLOSED only when all of the following are true:

1. All four environments are represented.
2. Each environment maps to a distinct database target under the accepted isolation definition.
3. The mapping is tied to a specific deployed configuration/infrastructure revision and collection time.
4. The evidence source is authoritative and its opaque reference is resolvable by authorized reviewers.
5. An independent reviewer records the verification and confirms no target is shared.
6. No raw secrets or sensitive infrastructure details are placed in GitHub.

If any two environments share a target, or the target identity cannot be independently established, B-01 remains OPEN and the OFQ-1 global-per-database index design is **STOPPED**. Do not work around this by parsing the environment component from `key_id`. A shared database requires a separate owner-approved design for an explicit database-level environment discriminator and corresponding adapter/schema change; that is outside this scope.

## 6. Current status and prohibited inference

**B-01: BLOCKED — awaiting sanitized infrastructure evidence and independent verification.**

No live DB or infrastructure endpoint was queried. No database topology was inferred from environment names, credentials, key identifiers, repository branch names, or CI configuration. No SQL/DDL, runner, journal, adapter, migration, or runtime configuration was created or changed. No index was created and no data was read or modified.

This assessment does not authorize implementation, database access, staging/production activity, or any operational change.
