# OFQ-1 — Design review and readiness audit

**Review type:** second-pass technical review of the proposed design; not an external independent security sign-off.  
**Reviewed baseline:** PR #72 design package, updated by owner-accepted direction on 2026-12-18.  
**Status:** architecture direction recorded; NOT READY FOR IMPLEMENTATION.

## 1. Evidence reviewed

- Accepted OFQ-1 owner decision in PR #71.
- F08 index rollout safety design.
- `infra/txcore/migrate.py` on main: strict registry limited to TC-0101…TC-0108 and exact-prefix validation of `migration.schema_migrations`.
- `infra/txcore/provision_tac_key.py` on main: `key_id` convention `tac-<yyyymm>-<env>-<N>`; env allowlist dev/test/staging/production; `SQL_ENABLED_COUNT` currently counts all enabled, non-retired keys in the connected database.
- Existing D-02 requirement for distinct environment secrets/keyrings and separation of production from dev/CI/staging.

## 2. Review findings and disposition

### DR-01 — global-per-table vs per-environment uniqueness

**Finding:** the adapter currently enforces a global active-key count within the connected database. The accepted partial index on `(enabled)` with predicate `enabled AND retired_at IS NULL` matches that behavior. A per-environment index cannot be introduced merely by parsing the env substring from `key_id`; it would change the DB invariant and adapter contract.

**Disposition:** resolved as design direction: one active TAC key per dedicated DB target/environment, not one key across the whole SaaS platform. Before implementation, deployment evidence must prove dev/test/staging/production use separate DB targets (or equivalent hard isolation) and do not mix environment keys in one DB. If not, STOP and open a separate owner-approved schema+adapter change with explicit environment discriminator.

### DR-02 — migration runner/journal contradiction

**Finding:** W-1 runner refuses migration IDs outside TC-0101…TC-0108 and validates an exact prefix. Extending it ad hoc would violate accepted W-1 contract.

**Disposition:** resolved as design direction: separate allowlisted corrective-wave runner and separate transactional journal. The runner must be narrowly allowlisted, checksum-pinned, target-verified, and must commit the index DDL and journal record atomically. W-1 runner and `migration.schema_migrations` remain unchanged. Exact journal schema/bootstrap and recovery semantics still require detailed implementation design review.

### DR-03 — TOCTOU / duplicate insertion

**Finding:** a read-only preflight alone cannot prevent a concurrent insert before DDL.

**Disposition:** retained as mandatory acceptance: lock table in the DDL transaction, repeat duplicate check under lock, then create the ordinary partial unique index. Duplicate remediation is never automatic.

### DR-04 — invalid same-name index

**Finding:** `IF NOT EXISTS` does not prove a pre-existing index is valid or semantically identical.

**Disposition:** retained: catalog verification of definition and `indisvalid/indisready/indislive`; mismatch or invalid index => STOP, no automatic DROP/REINDEX.

### DR-05 — timeout values

**Finding:** OFQ-2 did not approve universal 30s. Advisory lock wait, PostgreSQL `lock_timeout`, `statement_timeout`, and overall operation timeout are distinct controls.

**Disposition:** no numerical defaults approved. Implementation spec must expose separate configuration and fail-closed handling; values require measured evidence and owner approval.

## 3. Remaining blockers before implementation

1. **Topology evidence:** sanitized proof that each environment maps to a separate DB target and the active-key invariant is per database. Do not include DSNs, passwords, fingerprints or secret-bearing config.
2. **Corrective journal design:** exact table schema, permissions, bootstrap, uniqueness/idempotency keys, checksum fields, transaction semantics and recovery from catalog/journal mismatch.
3. **Runner threat model:** fixed allowlist, no arbitrary SQL execution, no shell interpolation, DB identity verification, least-privilege execution and audit events.
4. **Timeout policy:** separate configurable lock/advisory/statement/operation timeouts with evidence-based defaults and tests.
5. **Duplicate remediation protocol:** owner-selected retained key, explicit dual-control and separate operation; no automated cleanup.
6. **Independent reviewer:** obtain a separate reviewer/security sign-off before authorizing implementation.

## 4. Explicit non-scope

This review did not execute SQL, inspect live databases, connect to staging/production, provision or rotate keys, create an index, change W-1 runner/journal, or modify W-2.1.1a adapter/tests. No tests for the future corrective wave have been run. Existing W-2.1.1a CI results do not count as OFQ-1 acceptance evidence.

## 5. Recommendation

Proceed only with a docs-only refinement of the implementation specification and a separate review of the runner/journal threat model. Do not authorize code/SQL yet. Once blockers 1–5 have repository-backed evidence and blocker 6 has a recorded independent sign-off, request a distinct owner authorization for implementation. Applying the index to any shared environment requires another separate approval with target, window, operator/approver and rollback/recovery plan.
