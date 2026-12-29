# DESIGN — owner-authorized clean split: UI-002 replacement and separate FINDING-2 / pay no-requisites task

**Task ID:** DESIGN-OWNER-AUTHORIZED-CLEAN-SPLIT-AND-FINDING2-STATUS-20261229  
**Date:** 2026-12-29 (UTC+07)  
**Repository:** avsuglobov/Var3-Qwen  
**Role:** DESIGN / UI implementation and evidence coordination  
**Owner authorization:** In chat on 2026-12-29 the owner explicitly authorized (1) a clean replacement branch/PR for UI-002 if needed to avoid workflow contamination without rewriting PR #137 history, and (2) treating WorkspaceSwitcher restoration plus public /pay/<token> browser acceptance as a separate DESIGN scope.

## 1. Start and live refs

- Coordination HEAD at preflight and immediately before this handoff commit: `7ad37eb2b6bfc712d334c9bebabafbd86c2a6bc7`.
- `main`: `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3` (unchanged at final verification).
- Existing DESIGN branch / PR #137: `design/UI-002-skip-link-focus@d38407f3c8e03b5cfd3fcddfd318354b06c1244b`; PR #137 OPEN / NOT MERGED, base main, 21 changed files.
- PR #137 diff still includes `.github/workflows/ci.yml` and `.github/workflows/ui-audit.yml`, plus broad E2E and WorkspaceSwitcher changes. Payment/billing contamination is absent from its current changed-file list. No attempt was made to rewrite or edit PR #137.
- Mandatory gate, live branch registry, owner decision, roadmap, next steps, blockers, decisions, branch sync matrix, integration status/contracts, baseline, migration register, DESIGN prompts and residual/FINDING-2 handoffs were consulted from live Coordination.

## 2. UI-002 clean replacement — IMPLEMENTED / CI IN PROGRESS

- New branch: `design/UI-002-clean-replacement-20261229`, created from exact `main@3efbb84e...`.
- Commit: `ce4f172d90d74f955b3f8e84a28e2bc25c1d9ae5`.
- Draft PR: [#167](https://github.com/avsuglobov/Var3-Qwen/pull/167).
- Exact compare: 1 commit ahead / 0 behind; exactly 2 files:
  - `web/styles/globals.css`: skip-link stays fixed, is hidden with opacity/pointer-events until `:focus-visible`, and is revealed for keyboard-visible focus.
  - `web/e2e/shell.check.mjs`: isolated UI-002 matrix for first Tab, visible focus ring, Enter to `main#main`, forward/reverse Tab, light/dark, 375/768/1440, reduced-motion no-preference/reduce.
- No workflow YAML, App Shell markup, payment/billing, WorkspaceSwitcher, API/backend, DB or migration changes.
- Push CI run [52460088803](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460088803): IN PROGRESS at last check (security and W-4 PG16/17 jobs had completed SUCCESS; quality job still running).
- PR CI [52460112373](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460112373) and CORE hosted E2E [52460112359](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460112359): IN PROGRESS. W-0.1 migrations [52460112338](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460112338): SUCCESS, PG16 and PG17.
- Dedicated Shell browser matrix and manual hardware keyboard review have not yet been verified to terminal PASS. No human screen-reader/device acceptance is claimed.
- PR #167 remains DRAFT / OPEN / NOT MERGED.

## 3. Separate WorkspaceSwitcher + public pay no-requisites scope — IMPLEMENTED / CI IN PROGRESS / PG BROWSER BLOCKED

- New branch: `design/DESIGN-FINDING2-WS-PAY-20261229`, created from exact `main@3efbb84e...`.
- Commit: `1feffa03243e7e3c33dd3c14788c16ef68b00183`.
- Draft PR: [#168](https://github.com/avsuglobov/Var3-Qwen/pull/168).
- Exact compare: 1 commit ahead / 0 behind; exactly 5 files:
  - `web/components/layout/sidebar-bottom.tsx`: mount the existing `WorkspaceSwitcher` in the historical expanded-sidebar footer position; component and server/API contracts unchanged.
  - `web/lib/server/billing.ts`: pure `payPageMethods` decision helper using existing `digitsOnly`.
  - `web/app/pay/[id]/page.tsx`: use the helper to show `pay-no-requisites` for `sent/claimed` invoices when neither card requisites nor online provider are configured; paid/cancelled remain status-only.
  - `web/tests/pay-page-methods.test.ts`: six focused unit cases.
  - `web/e2e/shell.check.mjs`: three shell mount/label/collapsed-mode guards.
- No backend/API/auth/DB/migration/security/payment-provider behavior, no workflow changes, no real payments, no customer data.
- Push CI [52460337413](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460337413): IN PROGRESS at last check.
- PR CI [52460365675](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460365675), CORE hosted E2E [52460365689](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460365689), UI audit [52460365692](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460365692), migrations [52460365826](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460365826): queued/in progress at last check. No terminal PASS claimed for this SHA.
- **PG16/PG17 real-browser acceptance: BLOCKED.** Live `docs/coordination/BLOCKERS.md` identifies `SAFE-UI-FIXTURE` as `BLOCKED / DO NOT RUN`: destructive UI audit fixture setup using `TRUNCATE ... CASCADE` requires a safe redesign and explicit safety approval. The owner authorization to implement the UI scope is not treated as permission to execute this destructive fixture. No PG browser fixture or destructive SQL was run.
- Historical PG16/PG17 browser evidence in the earlier handoff on branch SHA `8ac12059` is not carried forward as PASS to this new SHA.
- PR #168 remains DRAFT / OPEN / NOT MERGED.

## 4. PR #137 disposition and workflow conflict

- PR #137 remains OPEN / NOT MERGED / unchanged at `d38407f3c8e03b5cfd3fcddfd318354b06c1244b`.
- Its workflow YAML changes were not edited, reverted, rebased or removed. The clean UI-002 candidate is now isolated in PR #167, avoiding the need to rewrite PR #137 history or alter workflow definitions.
- PR #137's broad E2E / WorkspaceSwitcher changes are not copied into PR #167. The approved WorkspaceSwitcher/pay scope is isolated in PR #168.
- PR #137 is still not accepted: its existing 21-file diff and workflow changes remain for coordinator/owner disposition. No close, retarget, merge, or metadata update was performed.

## 5. Status ledger and next actions

| Area | Status | Evidence / next action |
|---|---|---|
| Clean UI-002 branch and draft PR | IMPLEMENTED | Branch + PR #167, exact 2-file diff |
| UI-002 push/PR CI | IN PROGRESS | Runs above; re-fetch exact SHA and terminal jobs |
| UI-002 dedicated browser acceptance | NOT RUN / NOT VERIFIED | Wait for CI, then execute only if an approved runner is available |
| WorkspaceSwitcher mount + shell guards | IMPLEMENTED | PR #168, exact 5-file diff; await CI |
| Pay no-requisites helper + unit tests | IMPLEMENTED | PR #168; await focused/hosted tests |
| PG16/PG17 real-browser acceptance | BLOCKED | SAFE-UI-FIXTURE DO NOT RUN; requires safe fixture redesign + explicit approval |
| Manual screen-reader / real device review | NOT RUN | Human reviewer required |
| PR #137 workflow conflict | MITIGATED FOR UI-002 | Clean replacement PR #167; original PR remains untouched and unresolved |
| Main / deployment / merge | NOT RUN | No main writes, merges or deployments |

No local test commands were run in this connector-only execution. GitHub Actions results are reported strictly as IN PROGRESS / SUCCESS at the observed time; no pending run is described as PASS.

## 6. Safety and ownership

- `main` unchanged; `Coordination` changed only by this unique handoff commit.
- PR #137 and its branch unchanged.
- No merge, rebase, reset, cherry-pick, force-push, retarget, close, deploy, production/shared DB access, migrations or payment-provider activation.
- No workflow definitions, triggers, permissions, required check names or aggregate gates modified.
- Shared `LIVE_BRANCH_REGISTRY.md`, `BRANCH_SYNC_MATRIX.md` and other registers were not edited; coordinator should register the two new task branches/PRs and update the status registers after review.
- Both replacement PRs are drafts and require coordinator review. No owner acceptance, merge readiness or deployment readiness is claimed.


---

## 7. Corrected-head update — 2026-12-29

After the first PR #168 CI runs, logs for the exact initial head `1feffa03243e7e3c33dd3c14788c16ef68b00183` showed a JSX syntax error in `web/app/pay/[id]/page.tsx:114`: the `methods.awaitingSetup` conditional was missing the terminal `: null` branch. This caused:
- Push CI [52460337413](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460337413) — FAIL (Next.js production build and typecheck).
- PR CI [52460365675](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460365675) — FAIL (same syntax error).
- Migration workflow [52460365826](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460365826) — SUCCESS (PG16/PG17 jobs); this does not override build failure.

The syntax issue was corrected in a normal follow-up commit:
- New PR #168 head: `8c2be66623c31c54ff3075c7c89d124cd6e64c09`.
- Commit message: `fix(design): close pay setup JSX conditional`.
- Diff remains exactly 5 files, 2 commits ahead / 0 behind main; no workflow files changed.
- Corrected-head runs: push CI [52460614469](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460614469), PR CI [52460620270](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460620270), UI audit [52460620265](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460620265), migrations [52460620223](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460620223) — QUEUED at last observation. No PASS claimed until exact-head runs reach terminal success.
- PR #168 description updated with the corrected SHA and honest failure history.
- SAFE-UI-FIXTURE remains BLOCKED / DO NOT RUN; no destructive PG fixture was executed.

PR #167 status at this update: push CI [52460088803] SUCCESS; CORE hosted E2E [52460112359] SUCCESS; W-0.1 migrations [52460112338] SUCCESS; PR CI [52460112373] still IN PROGRESS at last observation. No dedicated UI-002 Shell acceptance PASS or manual hardware review is claimed yet.


## 8. Exact-head status refresh — 2026-12-29

A fresh GitHub API read confirmed:
- `main` remains `3efbb84e6bdbc16fe462bb6733f855d74e3f23a3`.
- PR #137 remains OPEN / NOT MERGED, 21 changed files, same head `d38407f3c8e03b5cfd3fcddfd318354b06c1244b`.
- PR #167 remains DRAFT / OPEN / NOT MERGED, head `ce4f172d90d74f955b3f8e84a28e2bc25c1d9ae5`, exactly 2 files. All three PR-triggered workflows are terminal SUCCESS: CI [52460112373](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460112373), CORE hosted E2E [52460112359](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460112359), migrations [52460112338](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460112338). The quality job reports 136 Vitest files passed / 5 skipped; CORE reports both PG16/PG17 tenant acceptance jobs and the required gate SUCCESS. This does **not** establish dedicated UI-002 Playwright shell acceptance: that suite was not present in the observed CI job log, so Shell acceptance remains NOT RUN / NOT VERIFIED. Manual keyboard/screen-reader review also remains NOT RUN.
- PR #168 remains DRAFT / OPEN / NOT MERGED, corrected head `8c2be66623c31c54ff3075c7c89d124cd6e64c09`, exactly 5 files, 2 commits ahead / 0 behind main. The old-head build/typecheck failures remain recorded for `1feffa03`; they are not current-head results.
- On corrected PR #168 head, migrations [52460620223](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460620223) are SUCCESS for PG16 and PG17. Push CI [52460614469](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460614469), PR CI [52460620270](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460620270), UI audit [52460620265](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460620265), and CORE hosted E2E [52460620246](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52460620246) remain IN PROGRESS at this observation. No terminal PASS claimed for those runs.
- `SAFE-UI-FIXTURE` remains BLOCKED / DO NOT RUN; no destructive SQL or PG browser fixture was run.
- Coordination handoff from the previous update was published at commit `42faf3f38c282c7db0685ccd9cecbe5224b4bdb9`; this addendum is a docs-only update.
