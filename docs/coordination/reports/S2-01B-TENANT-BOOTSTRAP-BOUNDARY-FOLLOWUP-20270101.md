# S2-01B Tenant Lifecycle — PostgreSQL bootstrap boundary follow-up

- **Direction / task:** CORE — close the legacy first-admin bootstrap writer that created an unmapped Workspace in PostgreSQL Tenant deployments; add a negative integration test.
- **Date:** 2027-01-01 (UTC).
- **Status:** **IN PROGRESS**. Implementation and regression test are committed to the assigned CORE branch. Exact-SHA CI and hosted E2E have been created and are queued/pending; no PASS is claimed yet.
- **Working branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`.
- **Initial HEAD for this slice:** `3a48768c714984e618c27dd6c58ff6dbe88aa1c6`.
- **Intermediate implementation commit:** `755fd4f3ecaf76967bab2ca222676f0a23721071`.
- **Current HEAD:** `86f421c25f8f3267b518f59376e2745fab6189af`.

## Finding and change

The previous writer audit identified that `POST /api/auth/bootstrap` unconditionally called `ensureUserWorkspace`. On PostgreSQL, this created a row in `workspaces` and `workspace_members` without a `saas_tenant_workspaces` mapping. Tenant resolution rejected this unmapped Workspace, so it was not a demonstrated Tenant authorization bypass; however, it left an orphan legacy Workspace and blurred the intended first-admin → Tenant registration/approval → first Workspace lifecycle.

Changed `web/app/api/auth/bootstrap/route.ts`:
- PostgreSQL bootstrap no longer calls `ensureUserWorkspace`.
- PostgreSQL Workspace creation remains exclusively in the transactional Tenant control-plane onboarding/provisioning path.
- File/SQLite compatibility deployments retain the historical `ensureUserWorkspace` behavior.
- Bootstrap session behavior and one-time setup-code/password validation are otherwise unchanged.

Added a PostgreSQL integration negative test in `web/tests/tenant-lifecycle-postgres.integration.test.ts`:
- Executes the real bootstrap route against the isolated PostgreSQL-backed application store with an empty synthetic auth block.
- Asserts successful first-admin creation.
- Asserts no legacy `workspace_members` row and no premature `saas_tenant_memberships` row are created for that account.
- Test uses the disposable CI database and synthetic account only; no customer or production data.

## Changed files and commits

- [755fd4f](https://github.com/avsuglobov/Var3-Qwen/commit/755fd4f3ecaf76967bab2ca222676f0a23721071)
  - `web/app/api/auth/bootstrap/route.ts`
- [86f421c](https://github.com/avsuglobov/Var3-Qwen/commit/86f421c25f8f3267b518f59376e2745fab6189af)
  - `web/tests/tenant-lifecycle-postgres.integration.test.ts`

## Tests and Actions evidence

- **Exact latest SHA:** `86f421c25f8f3267b518f59376e2745fab6189af`.
- [CI #53095601222](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095601222) — 16 jobs; all queued at last check, no failures reported.
- [CORE hosted E2E #53095601245](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095601245) — 10 jobs; all queued at last check, no failures reported.
- The previous exact-SHA replay after the audit-test expectation fix passed: [CI #53093154818](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53093154818), 16/16 jobs successful; [CORE hosted E2E #53093154779](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53093154779), 11/11 jobs successful. This validates SHA `3a48768`, not the new bootstrap change at `86f421c`.
- No local shell command output is claimed; execution is delegated to the repository's hosted workflows.

## Remaining findings

- **MEDIUM / OPEN — legacy direct Workspace helpers:** `createWorkspace`, `addMember`, and `ensureUserWorkspace` remain exported compatibility helpers. The current public `POST /api/workspaces` route uses `guardTenantApi` and transactional `provisionTenantWorkspace`; bootstrap's PostgreSQL call site is now fenced. Continue inventorying any non-route/internal writer call sites before removing legacy helpers.
- **MEDIUM / OPEN — generic lifecycle event identity:** registration advisory locking and state-based membership replay protect the tested operations, but no universal event-ID inbox/receipt contract has yet been proven for every lifecycle consumer, CDC replay, failover epoch or external writer.
- **HIGH / OPEN — in-flight revoke/admission race and TC deny fence:** the request resolver read is not held through the protected side effect; a zero-window revoke guarantee remains unproven. W-3/TC physical topology and synchronous deny-fence evidence remain unavailable.
- R1–R4 and AUDIT-008/009 remain open. Customer-data admission remains **NO-GO**.

## Safety and next actions

- No changes to `main`, no merge, no PR, no new branch, no production/staging/shared DDL, no deployment, no customer-data access, no payment action and no secret access.
- Next: wait for both exact-SHA workflows on `86f421c`; inspect any failing job logs, patch only in the same CORE branch, and rerun. Then continue the generic lifecycle event identity/deduplication inventory and the in-flight revoke/admission race work.
