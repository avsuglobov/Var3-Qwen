# OFQ-1 B-08 implementation status — increment 1

**Owner authorization:** Explicitly granted in ChatGPT conversation on 2026-12-18 for B-08 implementation in a separate branch, with no merge and no staging/production operations.  
**Branch:** `implementation/ofq1-b08-core`  
**Base:** `a5d76c4e78b829cea2566eae3828acf0085c1305`  
**Current scope:** Read-only PostgreSQL preflight foundation and disposable PG16/PG17 tests.

## 1. Implemented in this increment

- `infra/txcore/ofq1_preflight.py` — read-only inspector for an already-open, fresh PostgreSQL connection.
- `infra/txcore/ofq1_preflight_tests.py` — integration tests that refuse to reset a non-local/non-postgres target and use synthetic data only.
- An additive `ofq1-preflight` job in `.github/workflows/w2-1-1a-provision-matrix.yml` — isolated PostgreSQL 16/17 service matrix; existing W-2.1.1a jobs remain unchanged.

The inspector:
- requires an idle connection and starts a READ ONLY transaction;
- records PostgreSQL-observed database/session/backend/version facts;
- checks for the TAC table, duplicate active keys and the expected index catalog state;
- checks basic corrective-journal relation shape and flags user triggers, rewrite rules, RLS and partitioning;
- never reads the TAC `secret` column or prints connection details;
- always reports target identity as unverified and explicitly states that approval, external audit and execution hold are not connected.

This is a preflight foundation, not a corrective-wave executor. Its status `READ_ONLY_PREFLIGHT_ONLY` is not a readiness or acceptance verdict.

## 2. Deliberately not implemented

No mutating runner, journal bootstrap, SQL DDL, target-attestation verifier, approval provider, external audit channel, execution-hold service, or secret-delivery integration is included yet.

These are not safe to invent from the current repository because the required contracts are still open:
- R-04 trusted target identity and binding to the actual PostgreSQL backend;
- B-03 privilege/ownership model (Model A vs Model B);
- B-02 final physical journal schema, owner, grants and bootstrap;
- B-04 signed/approved timeout configuration and measured bounds;
- R-03 advisory-lock decision (retain with a fully specified contract or remove);
- external audit event identity, durable acknowledgement and idempotency;
- external hold authority and dual-control release;
- one-time approval authority and separation-of-duties contract;
- HA primary/fencing/timeline proof for any NOT_APPLIED conclusion.

The implementation must use deny-by-default adapters until each trust service has a selected and reviewed implementation. A local test verifier must never be selectable by a production entrypoint.

## 3. Safety boundary

- No DSN/target label is accepted by the inspector as proof of identity.
- No connection is opened by the inspector.
- No SQL/DDL or journal write is executed.
- No TAC row is read beyond aggregate count; secret values are never selected.
- No automatic duplicate remediation, index adoption, journal repair or retry.
- A valid index with no matching journal record remains a manual STOP/reconciliation case.
- No changes to W-1 `migrate.py`, TC-0101…TC-0108, `migration.schema_migrations`, or W-2.1.1a adapter/tests.
- No database outside the disposable CI service is used.

## 4. Verification status

The workflow is intended to run the integration suite against disposable PostgreSQL 16 and 17 services. Until GitHub Actions reports completed green runs on the exact branch HEAD, tests are **NOT RUN / NOT VERIFIED**. No local execution is claimed.

## 5. Next implementation increments

1. Complete preflight catalog checks and adversarial tests.
2. Resolve and document privilege/ownership model and physical journal bootstrap contract.
3. Implement a transaction engine behind mandatory target-verification, approval, audit and hold interfaces; default adapters must refuse execution.
4. Add PG16/PG17 tests for atomic DDL+journal behavior, concurrency, rollback, invalid index, duplicate rows and uncertain COMMIT handling.
5. Implement a production-capable target verifier/audit/hold adapter only after the actual platform and trust contracts are selected and independently reviewed.

Passing CI on this increment does not close B-03/B-04/B-06/B-07, does not authorize staging/production, and does not authorize PR merge.
