# DESIGN accessibility E2E — PostgreSQL workspace fixture correction — 2027-01-01

## Status

**IN PROGRESS — correction committed; CI/UI audit rerun evidence pending.** No PASS claim.

## Exact failure evidence

- Previous run: [UI audit #53093135262](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53093135262), tested DESIGN SHA `40cfa6a53d4d9ce7880b3561eb31393d0bdacce6`.
- Both PostgreSQL matrix jobs failed at `npm run e2e:system` before browser assertions:
  - PG16 job `164409064770`
  - PG17 job `164409064899`
- Both reported `api/data/demo → 503` from `web/e2e/lib/harness.mjs:119`, called by `web/e2e/system.check.mjs`.
- The earlier `ROOT` correction in `audit-fixture.mjs` did work: both jobs completed all visual phases P1a–P5 and uploaded their artifacts. This failure is a distinct fixture problem, not the previous path problem.

## Root cause

The UI audit safety reset intentionally truncates the disposable PostgreSQL database's `workspaces`, `saas_tenants`, and related control-plane tables. The legacy `system.check.mjs` then started Next.js and called the tenant-protected `POST /api/data/demo` without first recreating the default Workspace and its approved Tenant mapping. The newer application contract requires a durable Workspace↔Tenant context; the legacy test's comment assumed an open/demo mode was sufficient. The dedicated `a11y.check.mjs` already uses `provisionA11yTenant()` from `audit-fixture.mjs` to establish this guarded fixture correctly.

Relevant implementation contract: `POST /api/data/demo` uses `guardTenantApi(req, "admin")`; do not weaken that authorization boundary or introduce a test-only bypass.

## Correction

Commit: [c169d3c](https://github.com/avsuglobov/Var3-Qwen/commit/c169d3c8279a6e6a063fb5bd9a19a526c2ce273d)

Changed only `web/e2e/system.check.mjs`:
1. Reuse the existing `provisionA11yTenant(BASE)` guarded bootstrap helper after the isolated database reset and server readiness.
2. This recreates the default Workspace and approved disposable Tenant mapping, and seeds demo data using the actual admin session cookie.
3. Remove the local auth file after fixture provisioning so the legacy suite can still test its intentional open-mode behavior and its later auth migration scenarios.
4. Keep production route guards unchanged; no business or production data is touched.

## Rerun

- CI push run: [#53095587099](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095587099), exact SHA `c169d3c8279a6e6a063fb5bd9a19a526c2ce273d` — queued at report creation.
- UI audit workflow is configured to run on pushes to this assigned DESIGN branch; verify the new run and both PG matrix jobs separately. A queued workflow is not a pass.
- Next acceptance: inspect system E2E logs for both PG versions, then review retained artifacts for touch targets, responsive clipping and axe findings. Do not mark the task complete until the rerun and finding-level checks are verified.

## Scope and safety

No changes to product authorization, API routes, database schema, production/customer data, secrets, payments, `main`, merges, PRs or branch topology. Existing DESIGN branch only.

## Workflow IDs confirmed

After the report was first committed, the push triggered the full UI audit:
- [UI audit #53095587114](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095587114), exact SHA `c169d3c8279a6e6a063fb5bd9a19a526c2ce273d`; PG16 job `164416713935`, PG17 job `164416714190`. Both were still in progress at the latest poll; no failed steps had appeared.
- [CI #53095587099](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095587099), same exact SHA; security E2E job `164416713900` had started, remaining matrix/quality jobs were queued.

The rerun is active, not complete. The exact system E2E step and subsequent accessibility regressions still need log-level confirmation.


## Second rerun failure — 2027-01-01

The rerun [UI audit #53095587114](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095587114) completed **FAIL** on both PostgreSQL versions:
- PG16 job `164416713935`
- PG17 job `164416714190`

Both reached the final system E2E stage; the previous `/api/data/demo → 503` fixture failure is resolved. Both now fail identically at `web/e2e/system.check.mjs:772`: Playwright times out after 30 seconds waiting for `[data-testid=apikey-form]` to become visible. CI [#53095587099](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53095587099) completed **SUCCESS** across all 16 jobs, including security E2E, so this is isolated to the system browser scenario.

## Second root cause

The system test recreates the admin auth block and logs in, but login deliberately creates a session without an active Tenant Workspace. The test navigates straight to Settings → Channels and waits for the Open API form. The Open API settings call `GET /api/api-keys` is correctly protected by `guardTenantApi(req, "admin")` and also requires a non-default active Workspace; without switching, the API returns 403 and the component renders its error state rather than `[data-testid=apikey-form]`. The prior fixture setup created an approved Workspace, but the system test did not select it in this later, newly-created session. This is a test session-context omission, not a product authorization defect.

## Second correction

Commit [f28d636](https://github.com/avsuglobov/Var3-Qwen/commit/f28d63654fce21dd1b0147257cd83b680d159f4f) changes only `web/e2e/system.check.mjs`:
1. After the stage-28 admin login, call `GET /api/workspaces`.
2. Require an available approved Tenant Workspace and fail with an explicit diagnostic if absent.
3. Call `POST /api/workspaces/switch` and assert the returned active Workspace ID before navigating to Settings / testing API-key UI.
4. Keep `guardTenantApi`, API-key endpoints and UI behavior unchanged.

A new exact-SHA UI audit and CI push run must be checked. Status remains **IN PROGRESS** until both PG jobs pass and artifacts are reviewed for touch-target, clipping and axe findings.


## Second correction rerun IDs

The push for exact SHA `f28d63654fce21dd1b0147257cd83b680d159f4f` triggered:
- [UI audit #53098317810](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098317810) — queued at verification time.
- [CI #53098317845](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098317845) — queued at verification time.

These runs are not yet evidence of a pass. Inspect both PostgreSQL system browser jobs in the UI audit and exact-SHA CI before changing status.


## Third rerun failure and correction — 2027-01-01

The exact-SHA UI audit [#53098317810](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098317810), tested at `f28d63654fce21dd1b0147257cd83b680d159f4f`, failed on both PostgreSQL matrix jobs:
- PG16 job `164425277702`
- PG17 job `164425278000`

Both failed identically at stage 28 in `web/e2e/system.check.mjs:778`: admin login succeeded, but `GET /api/workspaces` returned no available Workspace, so the API-key E2E stopped with `нет доступного Tenant Workspace`. The visual audit phases P1a–P5 and post-processing completed on both PG versions. The separate exact-SHA CI [#53098317845](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098317845) completed successfully; all 16 jobs passed, including quality, security E2E and PostgreSQL integration suites.

### Third root cause

The previous correction selected a Workspace after stage-28 login, but assumed the Workspace provisioned at suite startup still existed. Stage 18 deliberately calls `POST /api/data/reset` to test first-admin bootstrap and the no-tenant/no-workspace privilege boundary. That destructive test reset removes the disposable Workspace/Tenant control-plane rows. Restarting Next.js clears the process-local login limiter but does not restore those database rows. Thus the stage-28 workspace discovery correctly found no Workspace. The test fixture lifecycle was wrong: it provisioned once before a later destructive reset and did not provision again afterward.

### Third correction

Commit [62730fe](https://github.com/avsuglobov/Var3-Qwen/commit/62730fe09de57bb6c09f27f4627b23f6f8ab3d5a) on the existing DESIGN branch changes only `web/e2e/system.check.mjs`:
1. Immediately after stage 18 verifies the restarted server is back in open mode, call the existing guarded `provisionA11yTenant(BASE)` helper again.
2. This recreates the disposable default Workspace and approved Tenant mapping after the destructive reset, and seeds demo data through the real bootstrap/session flow.
3. Remove the helper-created auth file afterward so subsequent legacy scenarios remain in the intended open mode; stage 28 then recreates auth and explicitly switches the fresh admin session to the approved Workspace.
4. No production authorization guard, API route, or tenant boundary is weakened.

### Verification state

- Exact new DESIGN commit: `62730fe09de57bb6c09f27f4627b23f6f8ab3d5a`.
- A commit-specific Actions lookup immediately after the commit returned no workflow runs. The available GitHub connection does not expose a workflow-dispatch action, so this correction has **not yet been tested** on Actions. Do not retry the old failed run: it would test the old SHA.
- The UI-audit workflow file supports manual `workflow_dispatch` with `mode=full`; the next verification must dispatch full mode on the exact new branch head, then inspect PG16 and PG17 system E2E logs and fresh artifacts. CI also needs an exact-SHA run.
- Status remains **IN PROGRESS — correction committed, exact-SHA rerun pending**. No PASS claim.


## Fourth rerun failure and correction — 2027-01-01

The full UI audit [#53100874417](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53100874417), exact SHA `62730fe09de57bb6c09f27f4627b23f6f8ab3d5a`, again failed on both PostgreSQL jobs (PG16 `164433375771`, PG17 `164433375541`) at stage 18 immediately after the restart. Both logs show:

```
e2e: сбой Error: a11y fixture expected exactly one admin Workspace
  at provisionAuditTenant (.../web/e2e/lib/audit-fixture.mjs:67:41)
  at provisionA11yTenant (.../web/e2e/lib/audit-fixture.mjs:137:26)
  at main (.../web/e2e/system.check.mjs:651:5)
```

### Fourth root cause

The prior diagnosis incorrectly assumed that `POST /api/data/reset` truncates SaaS control-plane tables. It resets business data only. The first-admin bootstrap in stage 18 calls `ensureUserWorkspace` and creates a new admin Workspace, while the initial suite fixture's Workspace remains in PostgreSQL. Re-running `provisionA11yTenant` therefore encounters more than one admin Workspace. This is a fixture-isolation issue; production behavior and authorization are not defective.

### Fourth correction

Commits on the same DESIGN branch:
- [ed3d8c7](https://github.com/avsuglobov/Var3-Qwen/commit/ed3d8c7ab22d9eb2c224d3be838c6ee996ed6807) exports a guarded `resetUiAuditControlPlane()` helper. It asserts the isolated audit PostgreSQL database before truncating only Workspace/Tenant/control-plane tables. Existing `resetUiAuditFixture()` reuses it and retains its separate workspace-local file cleanup.
- [2929ae7](https://github.com/avsuglobov/Var3-Qwen/commit/2929ae7ed49974e654e6953d249811a30160edfe) calls that control-plane-only reset after stage 18's isolated restart, before reprovisioning the next disposable admin/Tenant. It deliberately does not clear the whole `.data` directory or business fixture files at this later point.

No product route, authorization guard, production DB, customer data or secrets were changed.

### Exact-SHA verification

- Current DESIGN HEAD: `2929ae7ed49974e654e6953d249811a30160edfe`.
- UI audit [#53103630189](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53103630189) is pending at report update time; both PG matrix jobs must pass their system E2E stage.
- Exact-SHA CI run is also expected from the push and must be checked independently.
- Status remains **IN PROGRESS — fourth correction committed, verification pending**. No PASS claim.
