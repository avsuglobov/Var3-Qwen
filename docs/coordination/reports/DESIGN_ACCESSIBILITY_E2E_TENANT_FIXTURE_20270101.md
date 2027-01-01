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
