# SECURITY PR #180 — CI failure remediation

Date: 2027-01-01  
Work branch: `security/ASYNC-TENANT-ISOLATION-20270101`  
PR: [#180](https://github.com/avsuglobov/Var3-Qwen/pull/180) (open, unmerged)  
Initial failing head: `1e646ba0cee7db8d862366cdc4e6b6f269cc3bbb`  
Remediation head: `de19c07cb9958882cb30db6503e4764655703e42`  
Status: **IN PROGRESS — fixes pushed; exact-SHA validation pending**

## Failure evidence and root causes

Inspected GitHub Actions job logs for the six requested checks.

1. **CI / quality, unit tests, eval:ai, production build** — run [#53135680635](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53135680635), job `164541855794`. TypeScript reported TS2339/TS2345 in `web/tests/txcore-outbox-worker.integration.test.ts`: `ReturnType<Pool["connect"]>` selected the callback overload and inferred `void`, making `client.query` unavailable and `PoolClient` arguments incompatible.
2. **UI W-4 static acceptance** — run [#53135680750](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53135680750), job `164541856353`. Same TypeScript errors plus ESLint `prefer-const` at `web/lib/server/workers/outbox-worker.ts:178`.
3. **CI / F-001 TXCORE cluster isolation PostgreSQL 17** — run [#53135680635](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53135680635), job `164541855978`. Eight outbox tests passed; the user-disable test failed with SQLSTATE 42501. SECURITY DEFINER trigger `fn_invalidate_outbox_claims_on_user_disable()` reads `created_at` in `GREATEST(clock_timestamp(),created_at)`, but `aiws_rls_helper` lacked column SELECT on `created_at`.
4. **W-3.1 Tenant control-plane PostgreSQL integration** — run [#53135680636](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53135680636), job `164541855801`. The test failed before executing assertions: `AIWS_PG_LIVE_REQUIRED=1, but AIWS_PG_MIGRATION_URL is missing`. Workflow used the old unprovisioned single-role service configuration, incompatible with the current isolated safe-harness contract.
5. **CI / security E2E R4/R4b/R5** — run [#53135680635](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53135680635), job `164541856111`. Production build compiled, then failed on the same ESLint `prefer-const` error; browser suites did not start.
6. **UI audit / full capture** — run [#53135680689](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53135680689), jobs `164541855994` and `164541856349`. Both failed at the same production-build ESLint error; the UI audit capture itself did not complete.

## Fixes pushed to SECURITY work branch

- `3b3591306c9950ff6fe028a5bae937639c7dfe53` — use explicit `PoolClient` type for integration-test helper.
- `5ee0e8daa07aa3bbc7424d7176cceb31170241ab` — initial timer lint adjustment.
- `a9efb09a25f6771cff18b75cba57f7ef3817aa74` — correct timer declaration order while retaining `const` and avoiding temporal-dead-zone access.
- `66ad68992f63305fa35e73ffaede1b64f76de1ee` — add `created_at` to helper's column-level SELECT grant required by the disable trigger.
- `bd06a0158980428e7026e53d884fa051b5cbd011` — provision W-3.1 database with isolated runtime/migrator roles using `provision-postgres-test.mjs`, and export the harness-generated DSNs/identity.
- `de19c07cb9958882cb30db6503e4764655703e42` — preserve `AIWS_PG_LIVE_REQUIRED=1` so W-3.1 cannot silently skip.

## Validation state

Exact-SHA Actions were triggered for the remediation commits. At the last check, workflows on `de19c07...` were queued/pending:
- [CI #53136630735](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630735)
- [W-3.1 Tenant PostgreSQL #53136630691](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630691)
- [UI W-4 static acceptance #53136630757](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630757)
- [UI audit #53136630693](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630693)
- [W-4 TC/TX acceptance #53136630682](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630682)
- [Security drift-check #53136630771](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53136630771)

The previous remediation SHA `bd06a015...` had CI/UI/W-3.1 jobs queued or in progress at last poll; the later `de19c07...` reruns are authoritative because they include the final W-3.1 fail-closed setting. No PASS is claimed until these jobs finish and logs are checked.

## Scope and next actions

- Changes are on the assigned SECURITY work branch only.
- PR #180 remains open and unmerged.
- No changes to `main`, no production database/data/secrets/payments, and no external delivery actions.
- Next: inspect the exact-`de19c07...` jobs, fix any newly exposed code/test failures on the same branch, and rerun until the six requested checks pass.
