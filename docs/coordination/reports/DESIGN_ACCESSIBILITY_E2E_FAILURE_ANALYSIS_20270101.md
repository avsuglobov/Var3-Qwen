# DESIGN accessibility / E2E failure analysis and corrective implementation

- **Direction:** DESIGN — accessibility findings, touch targets, responsive behavior and browser E2E.
- **Date:** 2027-01-01 (UTC).
- **Status:** IN PROGRESS.
- **Working branch:** `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230`.
- **Starting reference HEAD:** `958b950fa5e55aaed59513e62fd72a1d029d4785` (the originally assigned baseline).
- **Previous observed HEAD:** `277eda7e9a76dceece1b2530a0c4807699f71d89`.
- **Current working HEAD:** `6316d01d5b67460859e4ca6de99427e8ea524c59`.

## Work completed

1. Inspected GitHub Actions run [53086562375](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086562375) and both full-audit matrix jobs, plus the paired CI run [53086562378](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086562378).
2. Confirmed P1a, P1b, P2, P3, P4, P5 and keyboard/accessibility checks completed successfully in both PostgreSQL jobs before the system E2E step.
3. Retrieved both job logs. PostgreSQL 16 job [164388239318](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086562375/job/164388239318) and PostgreSQL 17 job [164388239131](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086562375/job/164388239131) fail at `npm run e2e:system` with the same error: `api/data/demo → 503`, originating in `apiReset` at `web/e2e/lib/harness.mjs:119` and the initial `reset()` in `web/e2e/system.check.mjs`.
4. Traced the cause to fixture lifecycle: audit phases restore PostgreSQL snapshots containing an approved Tenant/Workspace mapping. The system suite deletes the local auth file and assumes open demo mode, but the database still has tenant context, so the protected demo reset correctly returns 503. This is a deterministic fixture-state conflict, not a PostgreSQL-version failure or browser flake.
5. Committed a workflow ordering improvement: system browser suite runs before the dedicated accessibility suite provisions its tenant fixture.
6. Added reusable `resetUiAuditFixture()` in `web/e2e/lib/audit-fixture.mjs`. It re-validates the disposable database ownership marker, truncates only the isolated UI audit Tenant/Workspace tables, and removes only the guarded workspace-local `.data` fixture. Kept `resetA11yFixture` as a compatibility alias.
7. Updated `web/e2e/system.check.mjs` to invoke the guarded fixture reset before starting Next.js, making the system suite independent of the preceding audit snapshot contents and test order.

## Commits and changed files

| Commit | Change | Files |
|---|---|---|
| [96932a4](https://github.com/avsuglobov/Var3-Qwen/commit/96932a436ecd060f9ce6a429ec5b0cbdcea5c09a) | Run system E2E before accessibility fixture provisioning | `.github/workflows/ui-audit.yml` |
| [d0424a6](https://github.com/avsuglobov/Var3-Qwen/commit/d0424a67a323e738e56f7ecea35ae664ca6e410b) | Share guarded disposable UI audit fixture reset | `web/e2e/lib/audit-fixture.mjs` |
| [6316d01](https://github.com/avsuglobov/Var3-Qwen/commit/6316d01d5b67460859e4ca6de99427e8ea524c59) | Reset isolated tenant fixture before open-mode system E2E | `web/e2e/system.check.mjs` |

Current branch HEAD was re-read through GitHub API and equals `6316d01d5b67460859e4ca6de99427e8ea524c59`.

## Tests and evidence

### Previous failing baseline run

- UI audit [53086562375](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086562375), exact SHA `277eda7e9a76dceece1b2530a0c4807699f71d89`: **FAIL**.
- PG16 job [164388239318](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086562375/job/164388239318): P1a–P5 and keyboard/a11y step passed; system browser step failed with `api/data/demo → 503`.
- PG17 job [164388239131](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086562375/job/164388239131): same phase results and same system E2E failure.
- CI [53086562378](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53086562378), same SHA: **SUCCESS**. This did not cover the failing UI system E2E and is not acceptance evidence for accessibility.

### Rerun after correction

The following runs were observed on exact current SHA `6316d01d5b67460859e4ca6de99427e8ea524c59`:

- CI [53090383769](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090383769): **PENDING** at time of report.
- Full UI audit [53090383839](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090383839): **QUEUED** at time of report; matrix PG16/PG17 must both complete.

Commands represented by the workflow: `npm ci`, `npm run build`, audit phases `node scripts/audit-phases.mjs p1a` through `p5`, `npm run e2e:system`, `npm run e2e:a11y`, and `python3 scripts/audit-post.py`. No local execution is claimed; the corrected run is pending on GitHub Actions.

## Findings and severity

- **High — deterministic system E2E fixture contamination:** resolved in code by resetting the verified disposable UI-audit DB and local fixture before system E2E. Awaiting rerun evidence.
- **High — acceptance still unverified:** the corrected PG16/PG17 full UI audit has not completed at report time.
- **High — residual accessibility findings:** touch-target scan, responsive clipping and per-finding review remain open until the corrected run artifacts are inspected. The previous report's global target counts cannot be treated as cleared by this fixture fix.
- **Medium — manual assistive technology validation:** NVDA/VoiceOver remains outside automated Playwright evidence and is not claimed complete.

## Unresolved findings / blockers

1. No PASS claim for the overall DESIGN accessibility workstream.
2. Need successful full UI audit on the current SHA, with both PostgreSQL matrix jobs passing including the system E2E step.
3. Need inspect fresh artifacts for touch targets, responsive clipping, axe violations and all per-route/overlay findings.
4. Need verify no test skips, swallowed errors, or non-blocking required checks remain.
5. Manual NVDA/VoiceOver validation remains outstanding.

## Next actions

1. Wait for and inspect CI [53090383769](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090383769) and UI audit [53090383839](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090383839) at exact SHA `6316d01...`.
2. If either PG matrix job fails, inspect the exact job log and correct the underlying fixture or product defect without weakening assertions.
3. Download and inspect both PG16/PG17 artifacts; report touch-target and responsive findings individually.
4. Re-run the complete workflows on the resulting latest DESIGN HEAD after every code change.
5. Publish a new dated Coordination report before claiming PASS.

## Safety / scope

No `main` changes, no new branches, no PRs, no merge, no force push, no production deployment, no customer data, no live payments and no secrets accessed or changed. Only the existing DESIGN branch and the existing Coordination reporting branch were modified.
