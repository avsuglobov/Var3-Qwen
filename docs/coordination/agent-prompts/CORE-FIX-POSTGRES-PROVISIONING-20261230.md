# CORE — исправить provisioning: отсутствует provision-postgres-test.mjs

**Owner:** CORE implementation agent  
**Repository:** avsuglobov/Var3-Qwen  
**Target:** PR #168 / CORE hosted end-to-end workflow  
**Scope:** CORE workflow provisioning step, PostgreSQL test bootstrap scripts, package scripts and regression tests.  
**Authorization:** Implement and commit the repair. No additional audit/review cycle is a prerequisite. Do not merge.

## Confirmed failure
CORE hosted end-to-end run [52552941295](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52552941295) fails in both PostgreSQL 16 and 17 before the live integration suite starts. Provisioning invokes Node with `web/scripts/provision-postgres-test.mjs`, but the checked-out source does not contain that module at the referenced path; Node exits with `MODULE_NOT_FOUND`.

This prevents the workflow from reaching the PostgreSQL integration tests and mandatory CORE gate. It is not an acceptable skip and must not be papered over.

## Required implementation
1. Inspect the exact failing workflow log and repository tree at the failed run's HEAD. Identify the intended provisioning implementation and all references to the missing module.
2. Resolve the mismatch properly:
   - preferably restore/create the intended script at the exact referenced path if that is the canonical interface; or
   - update every workflow/package/test reference to the existing canonical script if the implementation already exists elsewhere.
   Do not add a dummy/no-op script merely to make the step green.
3. Ensure provisioning is idempotent for a fresh job-local PostgreSQL 16/17 service and fails closed on wrong host, wrong database, unsupported server version, or non-disposable target.
4. Preserve migration order and required schema/bootstrap behavior used by the Tenant integration suite. Do not insert fixtures or mutate a non-local database during provisioning.
5. Add regression coverage proving the workflow's provisioning entrypoint resolves and actually initializes the expected schema on PG16 and PG17. Include a negative test for a disallowed remote/non-disposable target where applicable.
6. Inspect subsequent workflow steps for stale paths or assumptions exposed after provisioning is fixed. Fix concrete blockers encountered; do not stop after making the missing-module error disappear.
7. Keep the required gate strict: mandatory PostgreSQL jobs must execute and succeed; no `skipped`, `continue-on-error`, or fallback that reports success without running the live tests.

## Validation / completion
- Run the provisioning script against disposable local PostgreSQL.
- Run the Tenant live integration suite and the full relevant CORE hosted workflow on PG16 and PG17.
- Confirm the required gate is green because all mandatory jobs succeeded, not because a job was skipped.
- Report exact branch/PR, changed files, commit SHA, workflow run URL, matrix results, and evidence artifacts.
- If repository workflow permissions prevent a necessary workflow edit, complete safe code/test changes and report the exact permission blocker and remaining diff. Do not claim completion.

## Safety constraints
Only job-local ephemeral PostgreSQL or explicitly disposable local test databases. Never target production, staging, shared, customer, or payment databases. No credentials in logs/artifacts. No force-push, no history rewrite, no weakened tenant isolation assertions, and no merge.
