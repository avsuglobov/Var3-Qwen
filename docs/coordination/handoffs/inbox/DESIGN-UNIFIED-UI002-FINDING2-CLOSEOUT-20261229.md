# DESIGN unified closeout — UI-002 / FINDING-2

**Task ID:** DESIGN-UNIFIED-UI002-FINDING2-CLOSEOUT-20261229  
**Date:** 2026-12-29  
**Role:** DESIGN / Frontend, Accessibility, Application Security  
**Overall:** NOT VERIFIED — residual blockers remain.  
**Safety:** No product code, PR branch, main, workflow or database was changed. No merge/deployment. PR #167/#168 remain OPEN / DRAFT.

## 1. Preflight snapshot

| Field | Verified value |
|---|---|
| Repository | `avsuglobov/Var3-Qwen` |
| Coordination HEAD at final preflight | `9bc6b7fd99a3d2ecbe4c67e5e7f24fce575e6e2b` |
| main HEAD | `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` |
| PR #167 | OPEN / DRAFT, base `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`, head `ce4f172d90d74f955b3f8e84a28e2bc25c1d9ae5` |
| PR #168 | OPEN / DRAFT, base `main@3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`, head `8c2be66623c31c54ff3075c7c89d124cd6e64c09` |
| PR #167 files | `web/styles/globals.css`, `web/e2e/shell.check.mjs` |
| PR #168 files | `web/app/pay/[id]/page.tsx`, `web/components/layout/sidebar-bottom.tsx`, `web/e2e/shell.check.mjs`, `web/lib/server/billing.ts`, `web/tests/pay-page-methods.test.ts` |
| Approvals | Existing PR scope/owner authorization is reflected in the PR bodies; no separate approval for destructive fixture execution, new workflow/harness changes or payment-provider/backend changes was found in the reviewed materials. |
| CORE | Explicitly out of scope. No CORE branch or PR was intentionally opened, changed, or run. See compliance note in §9. |

### Coordination documents

Read from Coordination, including the corrected roadmap location `docs/coordination/MASTER_DEVELOPMENT_ROADMAP.md`: mandatory gate, roadmap, next steps, branch sync matrix, README, workstreams, handoff register, decisions, blockers, integration status/contracts, baseline, migration register, live branch registry, owner decision and assigned prompt. The correction handoff is available at [PREFLIGHT-CORRECTION](https://github.com/avsuglobov/Var3-Qwen/blob/Coordination/docs/coordination/handoffs/inbox/DESIGN-CLOSEOUT-UI002-FINDING2-PREFLIGHT-CORRECTION-20261229.md).

The Coordination HEAD moved from `f289dd5aeccaf793d951684d9339c80f5795e9af` to `9bc6b7fd99a3d2ecbe4c67e5e7f24fce575e6e2b` during preflight because the correction commit was published. The complete required document set was then fetched again pinned to `9bc6b7fd99a3d2ecbe4c67e5e7f24fce575e6e2b`. This is the snapshot used below.

## 2. Workstream A — F-001 correction

**Disposition: NOT CONFIRMED.**

The correction file exists at the exact required path:
`docs/coordination/handoffs/inbox/DESIGN-CLOSEOUT-UI002-FINDING2-PREFLIGHT-CORRECTION-20261229.md`

- Commit: `9bc6b7fd99a3d2ecbe4c67e5e7f24fce575e6e2b`
- Blob: `094641c6f61303a961786979eda1cbd779f799ed`
- [File on Coordination](https://github.com/avsuglobov/Var3-Qwen/blob/Coordination/docs/coordination/handoffs/inbox/DESIGN-CLOSEOUT-UI002-FINDING2-PREFLIGHT-CORRECTION-20261229.md)
- The fetched blob SHA matches the supplied expected SHA exactly.

Cause of the original discrepancy: the earlier checker queried the repository-root path `MASTER_DEVELOPMENT_ROADMAP.md`, received 404, and incorrectly inferred the document was absent. The roadmap actually resides under `docs/coordination/`. The correction commit documents this. The available evidence establishes a path-resolution mistake; it does not establish which exact branch/SHA the independent auditor used. Auditor environment/ref is UNKNOWN because no auditor execution trace or pinned source snapshot was supplied in the materials inspected.

No duplicate handoff was created.

## 3. PR #167 — dedicated browser acceptance

**Status: BLOCKED / NOT RUN.**

- Exact head: `ce4f172d90d74f955b3f8e84a28e2bc25c1d9ae5`.
- Exact changed files: two, both in UI-002 scope.
- `web/package.json` declares `e2e:shell = node e2e/shell.check.mjs`; the documented dedicated invocation is `cd web && npm run build && npm run e2e:shell`.
- The PR patch adds a Playwright matrix for light/dark × 375/768/1440 widths × reduced-motion no-preference/reduce; checks first-Tab skip-link visibility, focus ring, Enter to `main#main`, then Tab/Shift+Tab focus visibility.

Exact-head Actions:
- [CI run 52460112373](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460112373) — SUCCESS. Its jobs cover typecheck, lint, Vitest, color checks, eval dry-run and production build. It does **not** invoke `e2e:shell`.
- [UI audit / CORE / migration runs are not used as evidence for dedicated shell acceptance.] No dedicated shell run exists in the exact-head workflow-run list obtained for this PR SHA.

No browser runtime/dispatch capability was available in this execution environment to invoke `npm run e2e:shell` directly or dispatch a new run. Therefore no new screenshots, traces, browser logs, Node/browser versions or exit code are claimed.

**Manual keyboard and screen-reader/device acceptance: NOT RUN.** A real human-operated browser and screen-reader operator were not available.

### Owner manual test script

1. On the exact PR #167 head, start the app in the approved test environment and open the overview page.
2. Reload; press Tab once. Confirm the skip link is visibly rendered in the viewport and has an obvious focus indicator.
3. Confirm its accessible name is meaningful and destination is `#main`; press Enter and confirm focus lands on `main#main`.
4. Press Tab, then Shift+Tab; verify visible focus and expected order. Continue through controls and confirm no keyboard trap.
5. Repeat in light and dark themes at 375×800, 768×900 and 1440×900.
6. Repeat with reduced motion enabled and disabled.
7. With a real screen reader, confirm skip-link announcement, name, reading order and main landmark transition. Record OS, browser and screen-reader versions and exact result for each scenario.
8. Save timestamped screenshots/logs where useful. Do not label this script as completed until an operator performs it.

## 4. PR #168 — WorkspaceSwitcher, Public Pay and billing semantics

**Code review result: UI-ONLY CHANGE CONFIRMED (static diff review); runtime Pay acceptance NOT VERIFIED.**

- Exact head: `8c2be66623c31c54ff3075c7c89d124cd6e64c09`.
- Compare against exact base `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`: two commits, five changed files, 0 behind.
- [PR #168](https://github.com/avsuglobov/Var3-Qwen/pull/168).

Observed changes:
- `sidebar-bottom.tsx`: imports and mounts existing `WorkspaceSwitcher` in expanded sidebar footer. No new server capability or API contract in this diff.
- `page.tsx`: replaces inline payment-method predicate with pure `payPageMethods` output and renders an honest `pay-no-requisites` explanation for sent/claimed invoices when neither card requisites nor online provider is configured.
- `billing.ts`: adds a pure helper only; existing payment token, invoice lookup, credential reading and provider integration code are not modified by the PR diff.
- `pay-page-methods.test.ts`: six focused unit cases for card, online, both methods, awaiting setup, paid/cancelled, whitespace and unknown status.
- `shell.check.mjs`: mount/label/collapsed-sidebar assertions for WorkspaceSwitcher.

Payment-semantics comparison:
- Existing payable status set remains `sent | claimed`.
- Card requisites remain gated by a non-empty normalized card-number string; online remains gated by the existing `onlineReady` value.
- The new helper does not create, execute, confirm or settle payments; it does not change webhook, invoice calculation, authorization or provider integration code in this diff.
- ClaimButton remains disabled unless invoice status is `sent`.
- `awaitingSetup` is true only for sent/claimed invoices with neither method configured, preventing an empty/false-ready payment panel.
- Because the page already strips non-digits from card data before calling the helper, the helper's `digitsOnly` normalization preserves the intended UI predicate.

This is a static patch review, not a full runtime proof. Conclusion is limited to the five-file diff against the stated base. No real payment/provider call was made.

Exact-head Actions:
- [CI run 52460620270](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460620270) — SUCCESS; jobs for typecheck, lint, Vitest, color check, eval dry-run, production build and PostgreSQL 16/17 entitlement tests all report success.
- [UI audit run 52460620265](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460620265) — SUCCESS for the configured fast P1 path only. Full P1a–P5 phases and keyboard/a11y job are skipped by the workflow condition for this pull_request run. This is not full UI audit or Pay browser acceptance.
- Pay browser journey: BLOCKED by unsafe fixture; NOT RUN.

## 5. SAFE-UI-FIXTURE design

**Status: BLOCKED — design proposal prepared, not implemented, not independently reviewed, no execution approval.**

Separate design review: [SAFE-UI-FIXTURE-DESIGN-REVIEW.md](SAFE-UI-FIXTURE-DESIGN-REVIEW-20261229.md).

Key finding from `web/e2e/lib/audit-fixture.mjs` at PR #168 HEAD:
- accepts `DATABASE_URL` if `AIWS_DB_DRIVER=postgres`;
- checks only that expected tables exist;
- issues `TRUNCATE TABLE ... CASCADE`;
- removes repository `.data` recursively;
- does not prove disposable hostname/database identity, marker, least-privilege role, ownership, privilege ceiling, run-specific database identity or teardown identity.
This is unsafe against an arbitrary DSN. Do not run it.

Proposed design requires a per-run/per-attempt database, explicit opt-in and dedicated DSN (no `DATABASE_URL` fallback), exact host/database allowlists, server-side identity + random disposable marker, least-privilege non-owner role, unique run nonce and concurrency lease, synthetic-only fixtures, revalidation before teardown, and fail-closed no-cleanup on any mismatch.

Negative matrix covers production-like host, staging/shared DB, missing marker, arbitrary external DSN, unknown DB, wrong/elevated role, cleanup against non-disposable DB, identity mismatch, concurrent-name collision, missing opt-in/DSN and path/symlink escape. Pure validator tests must assert rejection before the mutation callback is invoked.

No database was created/dropped, no migrations were run, and no SQL/cleanup was executed. No Pay browser journey was attempted.

## 6. Workstream D — manual accessibility

**Status: NOT RUN / OWNER ACTION REQUIRED.**

No real browser operator, OS/browser combination or screen-reader environment was available. Automated Playwright assertions in the PR patch are not manual acceptance. Use the script in §3 and record OS/browser/screen-reader versions and each step outcome. Do not mark the screen-reader result PASS based on static source or automated checks.

## 7. Workstream F — independent review

**Status: INDEPENDENT REVIEW PENDING.**

No independent reviewer was assigned or returned a report in this execution. PR author self-review and this agent's static inspection are not independent review. No review approval/request-changes action was submitted. Both PRs remain DRAFT.

Review pack:
- [PR #167](https://github.com/avsuglobov/Var3-Qwen/pull/167) — base `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`, head `ce4f172d90d74f955b3f8e84a28e2bc25c1d9ae5`.
- [PR #168](https://github.com/avsuglobov/Var3-Qwen/pull/168) — base `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`, head `8c2be66623c31c54ff3075c7c89d124cd6e64c09`.
- Changed-file lists and exact PR patches are available directly from GitHub PR pages.
- Prior audit: the exact independent audit report/ref used for the alleged F-001 discrepancy was not identifiable from the accessible Coordination handoffs reviewed; obtain the auditor's source SHA/report from the coordinator before claiming auditor disposition.
- Findings disposition: F-001 NOT CONFIRMED; dedicated browser/manual a11y NOT RUN; SAFE-UI-FIXTURE BLOCKED; Pay browser journey BLOCKED; static billing diff UI-only confirmed; independent review pending.

## 8. Exact-head evidence matrix

| Evidence | PR | Exact SHA | Run ID | Result |
|---|---|---|---|---|
| Generic CI | #167 | `ce4f172d90d74f955b3f8e84a28e2bc25c1d9ae5` | [52460112373](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460112373) | SUCCESS |
| Dedicated shell browser acceptance | #167 | same | — | NOT RUN / BLOCKED |
| Generic CI | #168 | `8c2be66623c31c54ff3075c7c89d124cd6e64c09` | [52460620270](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460620270) | SUCCESS |
| UI audit fast P1 | #168 | same | [52460620265](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460620265) | SUCCESS; full phases/a11y skipped |
| Pay browser journey | #168 | same | — | BLOCKED / NOT RUN |
| SAFE fixture negative tests | #168 | same | — | NOT IMPLEMENTED / NOT RUN |

No result is transferred between PRs or SHAs. CORE hosted workflow and migration evidence are intentionally excluded from this table and were not used for acceptance.

## 9. Scope and compliance note

No source code, tests, workflows, branch refs, PR metadata, main, database or production/staging resource was modified. No browser, Playwright, npm, SQL, migration, fixture setup, cleanup, merge or deployment was executed. No commits were added to either PR. PRs remain OPEN / DRAFT.

**Execution boundary incident disclosed:** while gathering exact-head Actions metadata, a broad workflow-run lookup returned metadata entries for a workflow named “CORE hosted end-to-end”; no CORE job details, logs, artifacts or tests were opened, and no CORE workflow was started or modified. A broad source-search result also exposed the filename/content of `web/e2e/tenant-http.check.mjs`; it was not run or edited. This exceeded the requested read boundary unintentionally. No further CORE resources were accessed after recognizing this. Coordinator/owner should record this scope deviation; it does not change product state.

## 10. Final status

| Gate | Status |
|---|---|
| F-001 | NOT CONFIRMED |
| PR #167 implementation scope | PASS — exact two UI-002 files |
| PR #167 dedicated browser acceptance | BLOCKED / NOT RUN |
| Manual keyboard accessibility | NOT RUN / OWNER ACTION REQUIRED |
| Screen reader/device | NOT RUN / OWNER ACTION REQUIRED |
| SAFE-UI-FIXTURE | BLOCKED — design proposal only |
| PR #168 billing semantics | UI-ONLY CHANGE CONFIRMED by static diff; runtime NOT VERIFIED |
| PR #168 Pay browser journey | BLOCKED / NOT RUN |
| Exact-head generic CI | PASS for both PRs |
| Independent review | INDEPENDENT REVIEW PENDING |
| Merge readiness | NOT READY |

**Overall closeout: NOT VERIFIED.** Required criteria 2, 3, 5, 6, 8 (dedicated browser evidence for both), and 9 are not satisfied. No unresolved Critical/High findings were independently assessed because independent review is pending.

## 11. Next actions

1. Owner/operator runs dedicated `cd web && npm run build && npm run e2e:shell` on PR #167 exact HEAD and attaches artifacts, or enables an approved dedicated CI invocation without changing workflow policy implicitly.
2. Owner/operator performs the manual keyboard and screen-reader/device script and records environment/version.
3. Owner reviews and explicitly approves the exact SAFE-UI-FIXTURE implementation/commands before any DB provisioning or destructive execution.
4. Implement and independently review fixture validator and negative tests; only then run Pay journey on per-run disposable PG16/PG17.
5. Assign an independent reviewer who did not author either PR; review both exact heads and this evidence pack.
6. Re-run all relevant checks on any changed SHA and publish a new follow-up handoff.

