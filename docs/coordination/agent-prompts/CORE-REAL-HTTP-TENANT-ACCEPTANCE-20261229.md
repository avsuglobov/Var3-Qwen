# CORE — make Real-HTTP Tenant acceptance execute on the active integration refs

**Owner:** CORE implementation agent  
**Repository:** avsuglobov/Var3-Qwen  
**Work surface:** `.github/workflows/core-hosted-e2e.yml`, `web/e2e/tenant-http.check.mjs`, `web/e2e/lib/tenant-http-db-safety.mjs`, corresponding tests and evidence.  
**Authorization:** Coordinator authorizes code, tests, and workflow changes required to complete this task. No additional audit or approval cycle is a prerequisite.

## Problem confirmed
The workflow currently gates `http-tenant-acceptance` on the deleted ref `refs/heads/core/CORE-GHA-E2E-20261228`. The required gate explicitly accepts `skipped` on every other ref. The DB safety helper and its tests independently hard-code the same legacy ref. Consequently, the real HTTP acceptance cannot execute on the active integration branches even though the harness and npm script exist.

## Implement — do not stop at diagnosis
1. Inspect the live workflow triggers and identify the intended active integration refs. Preserve existing `main` coverage and current CORE integration branch coverage.
2. Update the job condition so Real-HTTP runs for the intended active CORE integration push/PR events. Handle GitHub Actions `push` and `pull_request` ref semantics correctly; do not compare a PR merge ref to a branch name.
3. Update `tenant-http-db-safety.mjs` and its tests to validate the actual allowed GitHub event/ref context (including PR base/head fields where applicable), repository identity, run identity, and the exact job-local disposable PostgreSQL service identity. Remove the deleted-branch pin without weakening the safety boundary.
4. Update `required-gate`: on every event where Real-HTTP is required, only `success` is accepted; `skipped`, `cancelled`, `failure`, or `neutral` must fail the gate. If a deliberately non-acceptance event remains supported, encode that policy explicitly and test it.
5. Keep PostgreSQL 16/17 matrix, production `next start`, actual TCP/HTTP requests, two-tenant adversarial assertions, evidence JSON, and cleanup. Do not replace HTTP with in-process service calls.
6. Add regression tests for allowed active branch push, allowed integration PR, unrelated PR/ref, missing GitHub context, wrong repository, remote DB, wrong database/user/password/port, unexpected PG version, non-empty DB, and stale/non-disposable server identity. Update tests to use representative current event contexts, not copied historical run IDs.
7. Keep workflow fail-closed. Never turn configuration errors into skips or loosen destructive-operation safeguards.

## Validation and completion
- Run the safety helper unit suite and `npm run e2e:tenant-http` where a local disposable PG is available.
- Run the affected workflow on PG16 and PG17; confirm the HTTP job actually executes, not merely that the aggregate workflow is green.
- Verify artifact JSON contains all checks and `passed === checks.length`; attach exact run links and head SHA.
- Confirm `required-gate` fails if the HTTP job is skipped on a required event (test this logic without weakening production gate behavior).
- Update the relevant evidence/handoff docs to reflect the new active-ref policy and actual result.

## Hard safety boundaries
- Only job-local ephemeral PostgreSQL service containers and generated disposable databases.
- Never target production, staging, shared, customer, or payment databases.
- No destructive SQL until connection URL and live server/database identity are positively verified.
- Never print credentials or include them in artifacts.
- No weakening tenant isolation assertions, no `continue-on-error`, no skip-based green status, no force-push or history rewrite.
- Do not merge without a separate explicit coordinator instruction.

## External permission contingency
If GitHub rejects the workflow-file write because the connected App lacks `workflows:write`, continue and commit all safe harness/test/evidence changes that can be completed. Then provide the exact remaining workflow diff and identify the single repository-owner permission/action required. Do not misreport the workflow as fixed or the acceptance as passed.

## Deliverables
A focused PR with implementation and regression tests; changed-file list; exact commit SHA; PG16/PG17 workflow run links; HTTP artifact evidence; and any genuinely external blocker stated precisely.
