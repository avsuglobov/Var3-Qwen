# OFQ-1 B-01 — Target database topology decision

**Decision date:** 2026-12-18  
**Assessment type:** repository-only architecture decision; no infrastructure exists or has been deployed  
**Result:** **TARGET DESIGN DEFINED — DEPLOYMENT VERIFICATION DEFERRED**  
**Scope:** documentation only; no live infrastructure or database access.

## 1. Owner clarification and corrected premise

The platform has not been launched and its database infrastructure has not yet been provisioned. There are no deployed Development, Test, Staging, or Production database targets to inventory or independently verify.

Accordingly, the previous request for an infrastructure-owner evidence package describing an existing environment-to-database mapping is premature and is withdrawn for the current pre-launch design stage. The absence of deployed infrastructure is not a failure and must not be represented as evidence that environments are shared.

B-01 is therefore handled as a **target architecture decision now**, with a separate mandatory deployment-conformance check before any environment is used for TAC provisioning or corrective-wave execution.

## 2. Target topology

The target architecture defines four distinct PostgreSQL database targets:

| Environment | Target identifier (logical) | Database boundary | Purpose |
|---|---|---|---|
| Development | DB-DEV | Dedicated database | Developer integration and local development |
| Test | DB-TEST | Dedicated database | Automated and manual test execution |
| Staging | DB-STAGE | Dedicated database | Release-candidate and pre-production validation |
| Production | DB-PROD | Dedicated database | Live customer workloads |

The identifiers above are logical labels, not deployed resource names or claims about existing infrastructure.

### 2.1 Isolation requirements

1. Each environment MUST connect to its own PostgreSQL database target. No two environments may resolve to the same database for TAC key provisioning.
2. Development and Test MAY share a non-production PostgreSQL cluster/instance for cost efficiency, provided they remain separate databases with separate database-level identities/credentials, independent data and lifecycle, and no cross-environment key provisioning.
3. Staging MUST use a database target isolated from Development and Test. A dedicated cluster/instance is preferred where operationally practical; at minimum it MUST be a separate database with separately controlled credentials and access.
4. Production MUST use a dedicated database target and a separate production trust boundary. Production SHOULD be placed on a separate PostgreSQL cluster/instance from all non-production environments, with independent credentials, network/access policy, backups, key management and operational authorization.
5. Production credentials and secrets MUST NOT be available to developer workstations, CI, Development, Test or Staging.
6. Environment names, key_id prefixes/suffixes, schemas, connection-pool labels, or caller-supplied DSNs are not isolation controls and MUST NOT be used as substitutes for database-target verification.

The accepted OFQ-1 invariant remains: at most one active TAC key per dedicated database target. The current W-2.1.1a adapter counts active keys database-wide; the proposed partial unique index therefore remains valid only under the distinct-database-target rule above.

## 3. Deployment-conformance evidence — deferred gate

No evidence package is required before infrastructure exists. When environments are provisioned, the infrastructure owner MUST produce a sanitized conformance record containing:

- one row for each of Development, Test, Staging and Production;
- opaque target identifiers proving that all four database targets are distinct;
- isolation boundary (database and cluster/instance separation as applicable);
- deployment/configuration revision and evidence collection timestamp;
- opaque reference to authoritative owner-controlled infrastructure evidence;
- independent reviewer role and recorded conclusion.

The reviewer MUST verify that the opaque identifiers correspond to distinct actual PostgreSQL database targets, not merely distinct labels. Raw hostnames, IP addresses, DSNs, database names, cloud resource IDs, credentials, secrets, fingerprints, raw configuration and privileged runbook details MUST remain outside GitHub.

This conformance check is a deployment prerequisite before enabling TAC provisioning or running the corrective wave against a real environment. It is not a reason to block documentation/design work while the platform is unlaunched.

## 4. Acceptance criteria

### 4.1 B-01 design acceptance — satisfied by this decision

- Four distinct logical database targets are specified.
- Database-level separation is mandatory across all four environments.
- Permitted cluster sharing is narrowly defined for Development and Test only, while their databases remain distinct.
- Production isolation and credential restrictions are explicit.
- A future evidence and independent-review procedure is defined.
- No claim is made that infrastructure already exists or that deployment conformance has been proven.

### 4.2 Deployment-conformance acceptance — not yet applicable

Before first TAC provisioning or corrective-wave execution in a deployed environment:

1. All four database targets must exist and be separately identifiable.
2. Sanitized, revision-bound evidence must establish that no two environments share a database target.
3. An independent reviewer must verify the evidence.
4. Production trust-boundary and credential-isolation requirements must be evidenced.
5. Any deviation requires a new explicit owner-approved architecture decision; do not infer environment identity from key_id.

If these conditions are not met, execution against the affected environment is STOPPED.

## 5. Status and scope boundary

**B-01 target design: DEFINED.**  
**Deployment conformance: DEFERRED until infrastructure provisioning.**

This decision does not close B-02/B-03 or R-01…R-04 and does not authorize implementation, database access, infrastructure provisioning, index creation, data changes, staging/production activity, or deployment.

No live DB or infrastructure endpoint was queried. No SQL/DDL, runner, journal, adapter, migration, test or runtime configuration was created or changed.
