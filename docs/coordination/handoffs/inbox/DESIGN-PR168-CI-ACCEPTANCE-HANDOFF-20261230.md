# DESIGN PR #168 — CI / PostgreSQL / UI acceptance gap closure

**Date:** 2026-12-30  
**PR:** https://github.com/avsuglobov/Var3-Qwen/pull/168  
**Existing branch:** `design/DESIGN-FINDING2-WS-PAY-20261229`  
**Starting HEAD:** `3016bea500b75b64bb28d5e938bff6c2cb9fc71c`  
**Current exact HEAD:** `5f05590e965c84d61e94fabbf22c4b6e7d8f424f`  
**Status:** `CORE HOSTED FULL PASS; GENERAL CI FULL PASS; REAL-HTTP PG16/17 PASS; SAAS/TXCORE PG16/17 PASS; FULL UI AUDIT PG16/17 PASS; SAFE-UI-FIXTURE 43/43 EACH`

## Scope and guardrails

- Work was saved directly to the existing PR #168 branch.
- No new branch or PR was created.
- No writes to `main`, no merge/rebase/force-push, no deployment.
- All destructive acceptance operations use run-owned disposable PostgreSQL databases; no shared/production DB was targeted.
- No skipped test is reported as PASS. The new Vitest report gate rejects pending/skipped tests for the required SaaS and TXCORE integration files.

## Root causes

1. `http-tenant-acceptance` in `.github/workflows/core-hosted-e2e.yml` was pinned to `refs/heads/core/CORE-GHA-E2E-20261228`. On DESIGN branch #168 it was skipped, and the required gate accepted `skipped` for all other refs. Therefore the prior green gate did not prove Real-HTTP acceptance.
2. The Real-HTTP harness executes destructive `TRUNCATE ... CASCADE`; enabling it on the DESIGN branch without a job-local database and live ownership validation would be unsafe.
3. The four requested SaaS PostgreSQL integration files were gated by `TXCORE_TEST_ADMIN_URL`, which was absent from the general CI Vitest job. They were therefore not being exercised there. TXCORE itself is executed by its separate CORE hosted job.

## Changes on the existing PR branch

- `.github/workflows/core-hosted-e2e.yml`
  - Real-HTTP matrix now runs for push to the active DESIGN branch and PR events from that branch targeting `main`.
  - Required CORE gate requires Real-HTTP result `success` for those events; it no longer accepts `skipped`.
  - Added a separate isolated SaaS PostgreSQL 16/17 matrix for schema bootstrap, SaaS foundation, SaaS commercial runtime, Tenant lifecycle and SaaS AI credit runtime.
  - The SaaS job initializes schema before applying W4-003, and applies that migration only after checking the exact run-owned loopback database.
  - TXCORE integration now emits a JSON report and is explicitly rejected if skipped/pending.
- `web/scripts/postgres-provisioning-safety.mjs`: allowlist extended only for the exact `saas-postgres/saas-postgres` and `http-tenant-acceptance/tenant-http` job/suite pairs.
- `web/e2e/lib/tenant-http-db-safety.mjs` and `.test.mjs`: added event/ref, job/suite, loopback DSN, role, database, matrix-major and ownership-marker checks. Unit tests cover allowed push/PR events and reject invalid refs, credentials, database names, remote targets and mismatched server/ownership identity.
- `web/e2e/tenant-http.check.mjs`: validates the application/test DSN and verifies live database owner, server major, run/attempt/suite/nonce and ownership marker immediately before the first destructive SQL.
- `web/scripts/assert-vitest-no-skips.mjs`: verifies expected test files were present, passed count > 0, failed count = 0 and pending/skipped count = 0.
- `web/scripts/provision-postgres-test.test.mjs`: covers the new approved job/suite pairs, workflow matrix wiring and required gate.
- `.github/workflows/ui-audit.yml`: added push trigger for the active DESIGN branch, executes Node safety tests and Vitest fixture-safety tests, and verifies the isolated DB ownership marker before SAFE-UI-FIXTURE.
- `web/vitest.config.ts`: includes `tests/**/*.test.mjs` so the existing disposable fixture safety test is actually discovered by Vitest.

## Exact-head validation

### CORE hosted — full PASS

Run [#52688788282](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52688788282), HEAD `5f05590e965c84d61e94fabbf22c4b6e7d8f424f`.

- Tenant acceptance PG16: PASS.
- Tenant acceptance PG17: PASS.
- TXCORE PG16: PASS, 15/15 tests, 0 skipped.
- TXCORE PG17: PASS, 15/15 tests, 0 skipped.
- SaaS schema bootstrap + foundation + commercial runtime + Tenant lifecycle + AI credit runtime PG16: PASS, 5 files / 16 tests, 0 skipped.
- Same SaaS suites PG17: PASS, 5 files / 16 tests, 0 skipped.
- Real-HTTP Tenant acceptance PG16: PASS, 66/66 checks, 0 failures.
- Real-HTTP Tenant acceptance PG17: PASS, 66/66 checks, 0 failures.
- Real-HTTP safety guard confirms run-owned database identity/ownership marker before destructive SQL on both PG majors; `fatal` and `cleanupError` absent in both reports.
- AST audit: PASS.
- Full quality / production build: PASS.
- Required CORE gate: PASS; no mandatory job skipped.

Real-HTTP artifacts:
- [PG16 artifact #18214547478](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52687227823/artifacts/18214547478)
- [PG17 artifact #18213863045](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52687227823/artifacts/18213863045)

### UI audit — still running at handoff

Run [#52688788223](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52688788223), same exact HEAD; final workflow conclusion: success.

- Both PG16 and PG17 safety-guard steps passed.
- Both matrix jobs created their unique audit database and verified ownership marker before SAFE-UI-FIXTURE.
- Full P1a–P5 audit completed successfully on both PG16/PG17.
- Runtime `e2e:a11y` / SAFE-UI-FIXTURE passed 43/43 checks on both PG16/PG17.
- Ephemeral TAC keyrings and isolated audit databases were cleaned up.
- Do not close UI acceptance until both matrix jobs complete successfully and the runtime a11y/fixture step is observed PASS.

### General CI — partly complete

Run [#52688788262](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52688788262), same exact HEAD.

- Full quality job (typecheck, lint, all Vitest, color checks, AI eval dry-run and production build): PASS.
- W-4 entitlement outbox/projection PG16: PASS.
- W-4 entitlement outbox/projection PG17: PASS.
- Security E2E / UI-002 keyboard matrix (shell, R4, R4b, R5): PASS. UI-002 screenshot/trace artifact was uploaded. General CI run completed successfully.

## Earlier attempts / non-evidence

- UI audit run #52686851787 failed at the newly added fixture test step because Vitest's configured include glob did not discover `.test.mjs`; the 13 Node safety tests in that step had passed. Fixed the Vitest include glob and started new exact-head run #52687227760.
- CORE run #52686851800 was superseded/cancelled while Real-HTTP builds were running; do not treat it as acceptance evidence.
- Only run #52687227823 is the complete CORE hosted evidence for this handoff.

## Remaining action

Wait for UI audit run #52687227760 and security E2E in #52687227758. If either fails, inspect the exact failed step and fix only in this same PR branch, then rerun the affected exact-head checks. Keep PR #168 open, draft and unmerged.


## Additional CI failure repair on the same PR branch

The first full CI run on HEAD `5b8c99d2...` passed the navigation assertions after aligning stale beta expectations, but WCAG contrast probe still reported only disabled controls with the design-system `opacity-50` treatment (3.35 light / 4.42 dark). WCAG 1.4.3 exempts inactive UI components. Updated `web/e2e/lib/contrast-probe.mjs` to exclude only descendants of `:disabled` / `[aria-disabled=true]`; enabled controls and ordinary text remain measured. No visual style or active-control assertion was weakened.

Final general CI [#52688788262](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52688788262) on HEAD `5f05590e...` is fully green, including UI-002 shell, R4/R4b/R5, full Vitest (including the .mjs fixture safety test), W-4 PG16/17, typecheck/lint/color checks, AI eval dry-run and production build.

## UI audit report findings (not an execution failure)

Full audit artifacts [PG16 #18216791078](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52688788223/artifacts/18216791078) and [PG17 #18216730092](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52688788223/artifacts/18216730092) each contain 408 successful screenshots. Automated report counts: PG16 31 critical / 16 important snapshots; PG17 31 critical / 15 important snapshots. Findings include touch-target sizes, small text, truncation/overflow, axe observations and environment-D auth/network errors. These remain UI design/audit follow-ups and are not represented as zero; the audit workflow and runtime acceptance nevertheless completed successfully.

## Completion

All requested CI/acceptance gaps in this task are closed on exact HEAD `5f05590e965c84d61e94fabbf22c4b6e7d8f424f`: required PostgreSQL suites, Real-HTTP PG16/17, general CI, UI-002 E2E, full UI audit and SAFE-UI-FIXTURE runtime. PR #168 remains draft/open/unmerged. No new branches/PRs; main unchanged.
