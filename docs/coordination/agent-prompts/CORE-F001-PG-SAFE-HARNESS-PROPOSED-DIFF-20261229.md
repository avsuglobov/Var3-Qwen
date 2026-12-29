# CORE — F-001 PostgreSQL Safe Harness Remediation: Proposed Diff Prompt

**Task ID:** CORE-F001-PG-SAFE-HARNESS-PROPOSED-DIFF-20261229  
**Date:** 2026-12-29  
**Repository:** `avsuglobov/Var3-Qwen`  
**Mode:** `PLAN → PROPOSED DIFF / STRICT READ-ONLY`  
**Finding:** F-001 / HIGH  
**Owner status:** implementation is NOT AUTHORIZED by this prompt.

## 1. Objective

Prepare a complete, source-grounded proposed unified diff to remediate F-001: unsafe PostgreSQL test DSN selection, insufficient database identity validation, and destructive test cleanup that is not adequately confined to a proven disposable database.

This is a proposal-only task. Do not apply the diff. The independent AUDIT-008/009 review is still in progress; do not describe it as complete or infer its final verdict.

Scope is F-001 only. Do not implement or modify F-002, F-003, F-004 or F-005. Mention cross-finding dependencies only when they materially affect F-001.

## 2. Mandatory Coordination start gate

Before any analysis, planning, editing or verification, read `MASTER_DEVELOPMENT_ROADMAP.md` and execute `docs/coordination/AGENT_MANDATORY_GATE.md` from the live `Coordination` branch in full. Do not begin until the start reconciliation and blocker/approval check are recorded. If a document is unavailable or a requirement cannot be met, stop with BLOCKED.

Read the full current versions of:
- `docs/coordination/AGENT_MANDATORY_GATE.md`
- `docs/coordination/MASTER_DEVELOPMENT_ROADMAP.md`
- `docs/coordination/PROJECT_NEXT_STEPS.md`
- `docs/coordination/BRANCH_SYNC_MATRIX.md`
- `docs/coordination/README.md` (if present; if not, report exact absence)
- `docs/coordination/WORKSTREAMS.md`
- `docs/coordination/HANDOFF_REGISTER.md`
- `docs/coordination/DECISIONS.md`
- `docs/coordination/BLOCKERS.md`
- `docs/coordination/INTEGRATION_STATUS.md`
- `docs/coordination/INTEGRATION_CONTRACTS.md`
- `docs/coordination/BASELINE.md`
- `docs/coordination/MIGRATION_REGISTER.md`
- `docs/coordination/LIVE_BRANCH_REGISTRY.md`
- `docs/coordination/plans/CORE-AUDIT-008-009-REMEDIATION-PLAN-20261229.md`
- the latest relevant CORE AUDIT-008/009 remediation handoffs and owner decisions.

Record the live Coordination HEAD, live main HEAD, target branch HEAD (if it exists), PR state, exact-SHA CI evidence, relevant decisions, approvals and blockers. Do not copy historical SHA values from old documents as live facts.

## 3. Branch and authorization boundary

The intended working branch is:
`core/CORE-AUDIT-008-009-REMEDIATION-20261229`

The owner deleted `core/CORE-GHA-E2E-20261228`. Treat it as deleted: do not recreate it, restore it, or describe it as an existing branch. Do not use it as a target.

Verify the intended working branch and its exact live HEAD. If it is absent, unexpectedly changed, conflicts with the current branch registry/owner decisions, or its permitted base/scope is unclear, stop with BLOCKED. Do not create or move refs.

The existing remediation plan records historical branch/base arrangements and approval restrictions. Reconcile those against live refs and current owner decisions; do not treat the plan as blanket implementation permission.

## 4. Strict read-only restrictions

Allowed: read repository source/docs/workflows/manifests, inspect existing GitHub metadata and completed CI evidence, search PostgreSQL consumers, and produce textual analysis and a proposed unified diff.

Forbidden:
- applying patches or editing any repository file;
- creating/deleting/renaming files or branches;
- committing, pushing, updating refs or creating/updating PRs;
- running tests, builds, migrations, SQL or scripts;
- connecting to PostgreSQL for queries or other SQL activity;
- provisioning or deleting databases;
- executing `CREATE DATABASE`, `DROP DATABASE`, `TRUNCATE`, `DELETE`, `ALTER`, `UPDATE`, or destructive seeding/cleanup;
- dispatching GitHub Actions or changing workflows, secrets, variables, environments, permissions or branch protection;
- accessing production, staging, shared databases or customer/payment data.

No action in this prompt grants permission to implement or execute. Even a READY report is only for owner review.

## 5. Initial files to inspect

At minimum inspect:
1. `web/tests/postgres-tenancy.test.ts`
2. `web/tests/postgres-reliability.test.ts`
3. `web/tests/postgres-migrations-concurrency.test.ts`
4. `web/tests/postgres-blob-gc.test.ts`
5. `web/e2e/lib/tenant-http-db-safety.mjs`
6. `web/e2e/tenant-http.check.mjs`
7. `.github/workflows/ci.yml`
8. `.github/workflows/core-hosted-e2e.yml`
9. `web/package.json`

Do not assume this list is exhaustive. Search all tests, fixtures, scripts, package scripts and workflows for:
`DATABASE_URL`, `TEST_DATABASE_URL`, `TRUNCATE`, `DROP DATABASE`, `CREATE DATABASE`, `pg`, `new Client`, `Pool`, PostgreSQL cleanup/provisioning functions.

For every relevant file report path, live source SHA/blob SHA, exact line/function, behavior, risk and whether it belongs in the proposed diff. Do not omit additional consumers discovered by search.

## 6. Required security analysis and architecture

The reported F-001 pattern is a fallback from `TEST_DATABASE_URL` to `DATABASE_URL`, TCP-only readiness checking, and destructive `TRUNCATE ... CASCADE` without sufficient disposable identity proof. Independently verify the exact live source and every call site; distinguish confirmed facts from reported history.

Evaluate a common helper such as `web/tests/lib/pg-safety.mjs` if compatible with project conventions. The proposed design must satisfy:

- `TEST_DATABASE_URL` is the only DSN source for destructive PostgreSQL test suites; never fall back to `DATABASE_URL`.
- Missing or malformed DSN fails closed for required PG CI suites before any connection or SQL.
- Preserve non-PostgreSQL local tests; distinguish optional local skip from mandatory CI failure.
- Never print credentials or full connection strings.
- Localhost, a database name, a role name, a hostname string, `GITHUB_ACTIONS`, or `GITHUB_RUN_ID` alone is not proof of disposable ownership.
- Prefer a uniquely provisioned disposable DB per destructive suite/test scope, created from `template0` on an explicitly isolated PostgreSQL service/cluster.
- Use cryptographically strong unique identifiers/nonces and exact generated database identifiers; prove ownership through a verified lifecycle marker/record and authoritative DB identity.
- Separate provisioning/teardown privileges from the least-privilege test role. Do not give the test role unnecessary superuser or cluster-wide authority.
- Validate expected host/service identity, port, database name, actual DB owner, test role, privileges, server identity, recovery mode, lifecycle ownership and suite/run nonce. Explain which checks are available and authoritative on the actual PostgreSQL version.
- Do not use `user_table_count === 0` as a universal post-migration safety test.
- Separate initial-empty-database validation, identity validation immediately before destructive operations, and ownership validation before cleanup.
- Identity validation and destructive operation must use one controlled connection lifecycle. No pool/DSN substitution, arbitrary database switching in callbacks, or time-of-check/time-of-use gap.
- Close connections in `finally`; callback errors must not skip closure.
- Any failed identity check prevents destructive SQL and prevents teardown of an unowned database.
- Prefer dropping only the generated disposable database over broad `TRUNCATE ... CASCADE`. If destructive SQL remains, prove the exact target and every affected object are confined to the disposable DB.
- Avoid arbitrary external DSN connections: unsafe inputs must be rejected before attempting network connection.

Explicitly compare:
A. strict explicit `TEST_DATABASE_URL` plus complete identity validation;
B. per-suite disposable DB provisioning on an isolated local PostgreSQL service;
C. separate provisioning/admin role and least-privilege test role.

Recommend only an architecture supported by actual source/workflow evidence. Explain limitations and unresolved questions rather than inventing infrastructure.

### Reconcile the two harnesses

Do not conflate:
- `web/tests/postgres-tenancy.test.ts` and neighboring Vitest suites; and
- `web/e2e/tenant-http.check.mjs` plus `web/e2e/lib/tenant-http-db-safety.mjs`.

The HTTP harness may use a generated disposable database, but that does not prove Vitest harness safety. Inspect the complete provisioning, identity, teardown, cancellation and failure lifecycle before recommending reuse/refactoring.

## 7. CI design requirements

Inspect `.github/workflows/ci.yml` and `.github/workflows/core-hosted-e2e.yml` as they exist on the live source branch.

Propose, without applying:
- isolated PostgreSQL service/job boundaries;
- separate disposable DB per destructive suite, or a rigorously proven equivalent isolation scope;
- safe provisioning and teardown steps;
- narrowly scoped delivery of `TEST_DATABASE_URL`;
- separation and minimization of admin DSN privileges;
- behavior on test failure, job cancellation and workflow cancellation;
- prevention of collisions across suites, jobs and concurrent workflow runs;
- no shared fixed `aiws` database for destructive suites.

Do not assume sequential execution or `--no-file-parallelism` guarantees data isolation. Do not introduce DB-per-workflow-run unless evidence shows it is necessary. Document the isolation proof and residual risks.

## 8. Required negative test matrix

Design tests proving unsafe inputs are rejected and no destructive SQL is sent:

1. missing `TEST_DATABASE_URL`;
2. only `DATABASE_URL` is set;
3. malformed DSN;
4. disallowed/remote/production-like host;
5. disallowed port;
6. unexpected database name;
7. unexpected actual database owner;
8. unexpected test role;
9. unexpected superuser privilege;
10. recovery mode;
11. missing ownership marker;
12. wrong run/suite nonce or marker;
13. connection/server/database identity mismatch;
14. failed validation causes zero destructive SQL calls;
15. cleanup refuses a DB without verified ownership;
16. generated-name/teardown identifier mismatch;
17. unexpected DSN options/query parameters;
18. callback failure still closes the connection.

Use mocks/stubs for unit-level negative tests. Any proposed integration test must target only a disposable PostgreSQL service after separate approval. Do not run any test now. Specify how tests prove that no external connection or destructive SQL occurs after failed validation.

## 9. Proposed diff requirements

Provide a complete unified diff for every required file, not snippets or a high-level outline.

For each changed file include:
- path;
- exact original blob SHA;
- reason for change;
- concise description of the proposed change;
- local developer impact;
- CI impact;
- security invariant established.

Include helper, all affected suite adaptations, negative tests, package scripts and CI provisioning/cleanup changes where necessary. Avoid cosmetic refactors and unrelated business logic changes. Do not touch F-002 through F-005.

If the full diff cannot be produced safely from current evidence, report the exact missing source/evidence and mark the proposal incomplete; do not fabricate code or assumptions.

## 10. Verification plan — commands must NOT be run

List exact commands for:
- static checks;
- helper/negative unit tests;
- PostgreSQL integration tests;
- PG16/PG17 matrix where applicable;
- artifact collection and sanitization.

Mark every command `NOT EXECUTED`. No test/build/SQL/DB operation is authorized in this task.

Specify evidence expected after separate approval: JUnit/JSON, sanitized logs, provisioning/identity/cleanup evidence, exact workflow run IDs and HEAD SHA, artifact IDs, and SHA-256 manifest. Do not claim evidence exists before it is generated and inspected.

## 11. Rollback plan

Describe:
- exact restoration of every changed file to its original blob;
- restoration of workflow configuration;
- deletion only of databases created by the approved lifecycle and only after re-verifying ownership;
- no force-push or history rewrite;
- post-rollback branch/ref verification;
- abort behavior if cleanup identity is uncertain.

No rollback action is to be executed now.

## 12. Final report format

Return the report in this order:

1. Coordination Gate: PASS/BLOCKED, live Coordination/main/target SHA, documents read.
2. Branch and PR State.
3. F-001 Current Source Evidence.
4. Complete PostgreSQL Consumer Inventory.
5. Security Architecture and alternatives.
6. Exact Changed Files with original blob SHAs.
7. Complete Proposed Unified Diff.
8. CI Provisioning, Isolation and Cleanup Design.
9. Negative Test Matrix and no-destructive-SQL proof.
10. Verification Commands — all marked NOT EXECUTED.
11. Rollback Plan.
12. Risks, Unknowns and Limitations.
13. Owner Approval Checklist.
14. Final Verdict.

Allowed final verdicts:
- `READY FOR OWNER REVIEW`
- `PLAN NEEDS REVISION`
- `BLOCKED — INSUFFICIENT LIVE EVIDENCE`

Use precise statuses: CONFIRMED, REPORTED, PROPOSED, UNKNOWN, NOT RUN, BLOCKED. Tie claims to exact source paths, line ranges, blob SHAs, workflow IDs and artifact hashes when available.

**Final authorization statement:** explicitly confirm whether any file, branch, PR, workflow, test, database or external system was changed or executed. In this task the expected answer is NO.

F-001 remains OPEN / HIGH until an approved fix is implemented and independently verified on its exact new SHA. AUDIT-008/009 and real customer-data admission remain NO-GO pending independent audit and explicit owner acceptance. Stop after the report and wait for the owner.
