# DESIGN accessibility E2E — fixture path correction and rerun

- Direction/task: DESIGN accessibility, touch targets, responsive and E2E — diagnose repeated system E2E failure.
- Date: 2027-01-01.
- Status: IN PROGRESS.
- Working branch: `design/DESIGN-ACCESSIBILITY-FOLLOWUP-20261230`.
- Baseline HEAD: `958b950fa5e55aaed59513e62fd72a1d029d4785`.
- Previous HEAD tested: `6316d01d5b67460859e4ca6de99427e8ea524c59`.
- Corrected current HEAD: `40cfa6a53d4d9ce7880b3561eb31393d0bdacce6`.

## Root cause

The full UI audit [53090383839](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090383839) failed on both PostgreSQL majors at the first `e2e:system` reset:

- PG16 job: [164400313994](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090383839/job/164400313994)
- PG17 job: [164400314311](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090383839/job/164400314311)

Both logs show `api/data/demo → 503` from `apiReset` in `web/e2e/lib/harness.mjs:119`, called by `system.check.mjs`. The previous attempted reset in `web/e2e/lib/audit-fixture.mjs` removed the wrong directory: its ROOT resolved to repository root (`web/e2e/lib/../../..`), while Next.js and system E2E use the `web` working directory and `web/.data/secrets.json`. Thus the authorization secrets file survived, and production-mode fail-closed auth correctly returned 503. The earlier hypothesis that residual PostgreSQL Tenant rows alone caused the 503 was incomplete.

## Code correction

- Commit [40cfa6a](https://github.com/avsuglobov/Var3-Qwen/commit/40cfa6a53d4d9ce7880b3561eb31393d0bdacce6).
- Changed file: `web/e2e/lib/audit-fixture.mjs`.
- Corrected ROOT from `../../..` to `../..`, so the guarded fixture cleanup now targets the same `web/.data` used by `system.check.mjs` and Next.js.
- Database cleanup remains guarded by `assertUiAuditDatabase(pool)`; file cleanup remains guarded by `assertUiAuditFileFixture`. No production/customer data is touched.
- Current working branch HEAD was verified via GitHub API as `40cfa6a53d4d9ce7880b3561eb31393d0bdacce6`.

## Testing

Previous attempt on SHA `6316d01...`:
- UI audit [53090383839](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090383839): **FAIL**.
- P1a, P1b, P2, P3, P4, P5 completed in both PG16/PG17 jobs; system E2E failed at 503.
- CI [53090383769](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53090383769): **SUCCESS**, but it does not replace full UI audit.

Rerun on exact corrected SHA `40cfa6a53d4d9ce7880b3561eb31393d0bdacce6`:
- Full UI audit [53093135262](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53093135262): queued/running at report time; PG16 and PG17 matrix jobs created.
- CI [53093135291](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53093135291): queued/running at report time.
- The reruns are push-triggered from the corrected commit; no manual local test execution is claimed.

## Remaining findings

- Touch-target <44px inventory and responsive clipping still require inspection of the corrected run artifacts.
- Both PG matrix system E2E jobs must pass before fixture issue is closed.
- Confirm all mandatory checks execute, no skips/continue-on-error mask failures.
- Manual NVDA/VoiceOver remains unverified.
- Overall workstream remains IN PROGRESS; no PASS claim.

## Next actions

1. Inspect both matrix job conclusions and logs for run 53093135262.
2. If system E2E passes, download and inspect fresh PG16/PG17 artifacts, then triage every remaining touch target, clipping and axe finding.
3. Fix real product defects and rerun full UI audit + CI at the new HEAD.
4. Publish a further dated report with exact evidence before changing status to PASS.

No main changes, branches, PRs or merges. No production deployment, live payment, customer data or secrets were accessed or modified.
