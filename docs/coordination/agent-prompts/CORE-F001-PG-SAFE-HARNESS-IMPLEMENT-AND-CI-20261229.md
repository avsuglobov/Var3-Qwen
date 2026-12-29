# CORE — F-001 PostgreSQL Safe Harness remediation and CI verification

**Task ID:** CORE-F001-PG-SAFE-HARNESS-IMPLEMENT-AND-CI-20261229  
**Date:** 2026-12-29  
**Repository:** `avsuglobov/Var3-Qwen`  
**Implementation branch:** `core/CORE-AUDIT-008-009-REMEDIATION-20261229`  
**Finding:** F-001 / HIGH  
**Baseline verified at task creation:** `b9bb3fc4bb4977f8d129eb7f128c6593da64ade8`

## 1. Objective

Remediate F-001 in code, record the approved remediation in the existing implementation branch, and obtain GitHub Actions CI results for the resulting commit(s).

This is an implementation work order, not another audit or architecture exercise. Continue from the existing V3 evidence and source findings. Do not repeat the full inventory or return another architecture-only report.

## 2. Mandatory authorization gate — do not bypass

The owner has authorized the remediation objective, target branch, and subsequent CI verification. However, the standing change-control rule requires approval of the exact implementation diff before the first product-code/workflow/test change.

Therefore:

1. Immediately prepare the complete, source-grounded implementation diff for F-001, including every required code, test, package and workflow change.
2. Report exact current target HEAD, exact original blob SHA for every changed file, complete unified diff, intended commit boundaries, risks and rollback.
3. **Pause before applying the diff.** Do not modify the implementation branch until the owner explicitly approves that exact diff and its target HEAD in the active conversation.
4. After that approval, apply only the approved diff to the existing target branch, commit it, and run the verification/CI sequence in §8.
5. If the branch HEAD changes before approval, stop and rebase the proposal against the new live HEAD; do not rewrite or discard existing commits.

This gate is not permission to restart planning. The immediate deliverable is the complete implementation diff. No more generic `PLAN NEEDS REVISION` report.

## 3. Fixed scope

Remediate only F-001: safe PostgreSQL test harness, test database identity/ownership, privilege separation, connection/pool lifecycle, affected PostgreSQL test suites, and CI isolation needed to enforce those guarantees.

In scope where required by source evidence:
- `web/tests/postgres-tenancy.test.ts`
- `web/tests/postgres-reliability.test.ts`
- `web/tests/postgres-migrations-concurrency.test.ts`
- `web/tests/postgres-blob-gc.test.ts`
- `web/tests/tac-keys.test.ts`
- `web/tests/saas-schema-bootstrap.test.ts`
- other SaaS/tenant/TXCORE PostgreSQL integration suites that use the same unsafe harness or privileged lifecycle;
- `web/lib/server/storage/postgres.ts` and `web/lib/server/storage/pg-migrations.ts` as required to separate migration/runtime pools;
- `web/package.json` if scripts/test selection must change;
- `.github/workflows/ci.yml`;
- `.github/workflows/core-hosted-e2e.yml`;
- narrowly scoped new helpers and tests.

Explicitly out of scope: SAFE-UI-FIXTURE, F-002–F-005, unrelated refactors, product behavior changes, dependency upgrades unless strictly required and separately justified.

Preserve all six pre-existing commits on the target branch. No reset, rebase, cherry-pick, amend, force-push or history rewrite. Do not restore the deleted `core/CORE-GHA-E2E-20261228` branch.

## 4. Required security architecture

Implement a concrete, fail-closed design based on actual SQL/API behavior:

### 4.1 Database and credential isolation
- Destructive/runtime suites must never fall back from `TEST_DATABASE_URL` to `DATABASE_URL`.
- Give destructive suites distinct generated disposable databases on job-local ephemeral PostgreSQL services.
- Separate provisioner credentials from ordinary runtime credentials.
- Use migration/bootstrap credentials only for explicitly classified DDL/bootstrap phases, scoped to the intended disposable database.
- Cluster-mutating suites (e.g. actual `ALTER ROLE`, role creation, cluster-global ownership changes) must run in separate jobs with separate ephemeral PostgreSQL clusters. Separate databases on one shared cluster are not sufficient for cluster-wide operations.
- Database-scoped DDL suites may use separate disposable databases and scoped migration roles; do not grant cluster-admin privileges unless source-proven cluster operations require them.
- Bind generated database identity to workflow run, attempt, suite identity and a cryptographically strong nonce, with an authoritative ownership marker.
- Never treat localhost, a database name, a role name or a CI environment variable alone as proof of disposable ownership.

### 4.2 Connection and pool lifecycle
- Identity validation and destructive work must share one controlled connection lifecycle; a validation Client followed by arbitrary work on another unbound Pool is not acceptable.
- Separate migration/bootstrap Pool APIs from ordinary runtime/test Pool APIs. Make privilege intent explicit in names/types/call sites.
- Trace and update every in-scope `migratePostgres()` call and Pool construction.
- Define Pool ownership, closure ordering, callback-error behavior and cancellation/teardown behavior.
- Do not silently fall back from runtime credentials to admin/migration credentials.
- Remove broad unproven `TRUNCATE ... CASCADE`; use scoped cleanup only after ownership is proven, or fail closed.

### 4.3 Fail-closed conditions
Reject missing test DSN, malformed/unexpected DSN, wrong host/port/database/server identity, unexpected owner/role/privileges, superuser runtime credentials, recovery mode, absent/mismatched ownership marker, wrong run/attempt/suite/nonce, and cleanup target mismatch. Do not log secrets or full DSNs. Any failed validation must prevent destructive SQL.

## 5. CI implementation

Prepare exact workflow changes for the existing GitHub Actions workflows. Ensure:
- ordinary destructive suites do not share a fixed `aiws` database;
- cluster-mutating suites have separate job-local PostgreSQL services/clusters;
- each job receives only credentials required for its purpose;
- migration/bootstrap and runtime credentials are distinct;
- service lifecycle is bound to the job so GitHub Actions tears it down after success/failure/cancellation;
- cleanup is safe and ownership-checked;
- unrelated CI checks and existing contracts remain intact;
- secrets do not appear in logs or artifacts.

Do not invent repository secrets, external services, custom runners or Docker capabilities. If a safe path cannot be supported by existing workflow capabilities, disable that path fail-closed and document the exact prerequisite rather than retaining an unsafe fallback.

## 6. Required implementation diff deliverable

The immediate response must contain:
1. exact live Coordination HEAD, main SHA, target branch HEAD and target branch ahead/behind status;
2. exact file list with original blob SHA and rationale;
3. complete unified diff for every changed/new file — no pseudocode, ellipses or omitted sections;
4. suite → job/cluster → database → role mapping;
5. exact migration/runtime/provisioner pool lifecycle and teardown;
6. negative-test coverage for all fail-closed conditions;
7. exact commit plan and rollback mapping to original blob SHAs;
8. verification commands and expected CI checks.

Do not stop at an architecture explanation. Where a fact is not available, implement the safe fail-closed behavior and identify the precise limitation.

## 7. Apply and commit — only after exact-diff approval

After owner approval of the exact diff and target HEAD:
- re-fetch the branch and every changed file; verify no drift;
- apply only the approved diff;
- run the approved local/static test commands where available;
- commit to `core/CORE-AUDIT-008-009-REMEDIATION-20261229`;
- do not create a replacement branch or rewrite existing commits;
- report commit SHA and changed-file list immediately.

If any necessary change differs from the approved diff, stop and obtain approval for the revised diff. Do not broaden scope.

## 8. CI and verification after commit

After the approved commit is pushed:
- allow the repository's applicable GitHub Actions workflows to run on the exact commit SHA;
- inspect every required check and its logs;
- run/re-run failed checks only after diagnosing the cause;
- fix F-001-related failures in the same branch, but present any material diff not already approved for owner approval before applying;
- verify the CI run is testing the exact remediation commit, not merely a previous SHA;
- report workflow names, run IDs, exact tested commit SHA, per-job status, and links to runs;
- verify no DSNs, passwords, ownership nonces or other secrets leaked into logs/artifacts;
- do not claim success while any required check is pending, skipped without justification, or failing.

Run PostgreSQL integration tests only against job-local ephemeral CI services or explicitly approved disposable local services. Never connect to production, staging, shared, customer or payment databases. Never perform cleanup against a DB unless its generated identity and ownership marker are verified.

## 9. Final acceptance criteria

F-001 may be reported remediated only when:
- unsafe DSN fallback is removed from all in-scope destructive suites;
- destructive work is bound to a verified disposable database/cluster identity;
- cluster-level operations are isolated by separate ephemeral clusters;
- migration/admin credentials are not exposed to ordinary runtime suites;
- all owned pools/connections close on success and failure;
- broad unsafe cleanup is removed;
- negative tests demonstrate fail-closed behavior;
- exact-SHA GitHub Actions CI required checks pass;
- no unrelated scope was changed.

Until all criteria pass, report F-001 as OPEN/HIGH or remediation-in-progress, not fixed.

## 10. Required reporting cadence

Do not send progress-only messages. Return the complete diff as the next deliverable. After approval, report the implementation commit and then the exact-SHA CI results. No new audit, no V4 proposal loop, no repeated consumer inventory.



## 11. Explicit owner blanket approval — supersedes §§2 and 7 (2026-12-29)

The repository owner has now explicitly granted **advance approval** for the complete F-001 remediation implementation and its recording in the target branch. This section supersedes any contrary requirement elsewhere in this task to pause for approval of the exact diff, individual files, commits, or routine F-001 CI corrections.

Within the fixed F-001 scope in §§3–5, this is standing owner approval to:
- inspect and modify all necessary source, test, helper, package-script and GitHub Actions workflow files;
- add narrowly scoped tests and helpers required to prove the safety properties;
- implement the complete PostgreSQL isolation, credential separation, migration/runtime pool lifecycle and fail-closed behavior;
- commit and push the implementation directly to `core/CORE-AUDIT-008-009-REMEDIATION-20261229`;
- run relevant local checks and GitHub Actions CI against the resulting exact commit SHA;
- diagnose CI failures, make further F-001-only corrections in the same branch, commit/push those corrections, and rerun CI until required checks pass or a concrete blocker is established;
- make all routine implementation and verification decisions necessary to complete this bounded work without returning for per-file, per-diff, per-commit or per-rerun approval.

**No additional owner approval is required** for changes that remain strictly within F-001 and satisfy the safety constraints below. The owner will review the resulting commits, diffs and CI evidence. Do not stop after producing a proposal or ask the owner to approve the same implementation again.

### Non-negotiable safety boundaries

This advance approval does NOT authorize:
- any connection to production, staging, shared, customer, payment or otherwise non-disposable databases;
- destructive SQL or cleanup unless the target is a job-local ephemeral/explicitly disposable database and its generated identity plus ownership marker have been verified;
- use, disclosure or creation of repository secrets outside the existing authorized workflow mechanisms;
- changes to SAFE-UI-FIXTURE, F-002–F-005, unrelated product behavior, unrelated workflows or unrelated files;
- rewriting, resetting, rebasing, amending, force-pushing, deleting or replacing the six pre-existing commits or the target branch;
- restoring the deleted `core/CORE-GHA-E2E-20261228` branch;
- weakening security checks, skipping required CI checks to claim success, or hiding failures.

If a safe implementation is impossible within these boundaries, fail closed for the affected suite and report the exact blocker. Do not widen scope or touch a non-disposable database to make CI green.

### Execution order now authorized

1. Re-fetch the live target branch and Coordination refs; preserve the live target HEAD and all existing commits.
2. Complete the source-grounded F-001 implementation; do not return an architecture-only report.
3. Run focused tests/static checks against disposable resources only.
4. Commit and push the F-001 implementation to the named target branch.
5. Verify GitHub Actions runs against the exact pushed commit SHA; inspect all required jobs and logs.
6. Apply and push F-001-only CI fixes as needed, then rerun checks.
7. Report every commit SHA, changed-file list, workflow run URL/ID, exact tested SHA, job results, skipped checks with reasons, and any remaining limitations.
8. Keep F-001 OPEN/HIGH until every acceptance criterion in §9 is demonstrably met.

The owner’s advance approval is recorded here so the agent must not request the same approval again. The owner will review the resulting work after implementation and CI.
