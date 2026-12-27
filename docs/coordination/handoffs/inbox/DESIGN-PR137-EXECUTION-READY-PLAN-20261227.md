# DESIGN-PR137-EXECUTION-READY-PLAN-20261227

**Статус:** PLAN COMPLETE — READ-ONLY DIAGNOSTIC; IMPLEMENTATION NOT AUTHORIZED  
**Дата live-проверки:** 2026-12-27  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**PR:** [#137 — UI-002 skip-link focus](https://github.com/avsuglobov/Var3-Qwen/pull/137)  
**Live main HEAD:** `bf9391cc7f2c772fd0f2587098a0793fb3f18394`  
**Live PR HEAD:** `400b05fc196badbc473d77c95d5341b6069433db`  
**PR state:** OPEN / NOT MERGED; mergeable=true  
**Compare main...PR:** diverged; 12 commits ahead / 2 behind; merge base `a31262264c97db5b0fa04ea3b80563a5a239b660`  
**Diff:** 4 files, +188 / -10  
**Coordination HEAD перед публикацией:** `e3a3996fa6a6e657319605fd8a7473d0c916de6f`

## 1. Итоговое решение

Рекомендуется **сохранить PR #137 и его существующую ветку** (Strategy B), очистить конечный diff до UI-002 additive commits и не создавать второй PR без необходимости. Не переписывать историю: не делать rebase, cherry-pick, reset или force-push.

Security CI нужно отделить от UI Shell отдельными независимыми jobs. UI-002 acceptance должна стать отдельным узким тестом, а не запускать весь legacy `shell.check.mjs`. Три legacy Shell failures исправлять в отдельных test-maintenance задачах; не менять продуктовые шрифты, маршрутизацию, Beta registry или поиск ради старых assertions без доказанного product defect.

**В этом задании выполнены только чтение GitHub и подготовка этого handoff.** Не менялись PR, ветки, code, tests, package scripts, workflows, branch protection; CI не запускался и не перезапускался; merge/deploy не выполнялись.

## 2. Live forensic snapshot

### 2.1 PR и refs

GitHub live API подтвердил:
- PR #137 открыт, не merged, mergeable=true;
- head branch: `design/UI-002-skip-link-focus`;
- head SHA: `400b05fc196badbc473d77c95d5341b6069433db`;
- live main SHA: `bf9391cc7f2c772fd0f2587098a0793fb3f18394`;
- 12 commits, 4 changed files, +188/-10;
- compare: 12 ahead / 2 behind, diverged; merge base `a31262264c97db5b0fa04ea3b80563a5a239b660`;
- inline review threads: 0.

PR description stale: it describes base `a312622...`, head `0e71e004...`, 3 commits ahead / 0 behind, 2 files, and no workflow changes. It must be rewritten only after owner authorizes PR metadata changes and after the final clean diff/checks are known.

### 2.2 Exact changed files

| File | Live diff | Classification | Recommendation |
|---|---:|---|---|
| `.github/workflows/ci.yml` | +7/-1 | CI trigger + UI Shell step inserted into Security job | Restore to current main in UI-002 PR; handle CI architecture separately |
| `.github/workflows/ui-audit.yml` | +5/0 | UI Audit infrastructure; added push-only step with no push trigger | Restore to current main in UI-002 PR; fix separately |
| `web/e2e/shell.check.mjs` | +174/-7 | UI-002 matrix mixed into broad legacy Shell regression | Move focused UI-002 assertions into a dedicated script; keep unrelated Shell checks |
| `web/styles/globals.css` | +2/-2 | Actual skip-link CSS implementation | Keep as UI-002 product change |

The intended final UI-002 PR should contain only:
1. `web/styles/globals.css` — minimal skip-link visibility/focus behavior;
2. `web/e2e/ui-002.check.mjs` — dedicated keyboard acceptance;
3. `web/package.json` — one focused script entry, e.g. `e2e:ui-002`;
4. `web/e2e/shell.check.mjs` — only removal of the UI-002 assertions that were moved, with all unrelated Shell checks preserved.

No API/backend/DB/auth/route/font/search/product changes belong in UI-002.

### 2.3 Exact-head workflow evidence

Runs for PR HEAD `400b05fc...`:
- [PR CI 52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422) — FAILURE;
- [push CI 52108234358](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358) — FAILURE;
- [UI Audit 52108240437](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437) — SUCCESS, but keyboard Shell step SKIPPED;
- [W-0.1 migrations PG16/PG17 52108240403](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240403) — both jobs SUCCESS.

Both CI runs show:
- quality-and-tests: SUCCESS;
- W-4 projection PG16: SUCCESS;
- W-4 projection PG17: SUCCESS;
- security-e2e: FAILURE;
- R4, R4b, R5: SKIPPED;
- TAC cleanup: SUCCESS.

The job logs were read directly. All **48/48 UI-002 assertions passed in each CI run**: 2 themes × 3 viewport sizes (375×800, 768×900, 1440×900) × 2 reduced-motion settings × 4 keyboard assertions. This is automated browser evidence only; it is not manual keyboard or screen-reader acceptance.

The broad Shell command still failed later on three unrelated checks:
1. Cyrillic font-face loaded-state assertion;
2. `/team` navigation assertion requiring a Beta badge;
3. Search result timeout waiting for `[data-testid^=search-result]`.

Thus the exact log interpretation is: focused UI-002 assertions pass, but the **combined Shell regression command fails**. Since that command is placed before R4/R4b/R5 in the same job, GitHub's default step condition skips all three Security suites after Shell failure. This is a real CI orchestration defect; it does not mean Security passed or failed on its own.

The UI Audit run is not UI-002 acceptance: it ran P1 and its push-only Shell step was skipped because the workflow has no push trigger. The W-0.1 migration workflow passed PG16 and PG17.

### 2.4 PR commit history

There are 12 commits on the current PR head. Preserve this history. Before changing the branch, map every commit to UI-002, CI, Shell diagnostics or mixed work using the PR commits endpoint and retain the commit/run links in the updated PR description. Do not selectively cherry-pick or rewrite commits as a shortcut.

## 3. Step-by-step execution plan

### W0 — Owner authorization and fresh preflight

**Purpose:** establish a safe execution boundary before any mutation.

1. Obtain explicit owner approval for each separately bounded work item below:
   - W1: clean PR #137 and isolate UI-002 browser test;
   - W2: independent Security/UI CI jobs;
   - W3: three Shell test-maintenance fixes;
   - W4: trigger and UI Audit corrections;
   - W5: required-check/branch-governance configuration.
2. Re-read live Coordination `AGENT_MANDATORY_GATE.md`, `LIVE_BRANCH_REGISTRY.md`, `MASTER_DEVELOPMENT_ROADMAP.md`, `PROJECT_NEXT_STEPS.md`, `BLOCKERS.md`, owner decisions and relevant handoffs.
3. Re-query live `main`, `Coordination`, PR #137 head/base, commits, compare, changed files, review threads, exact-head Actions runs/jobs/logs, workflow source and branch protection/rulesets.
4. Confirm the branch is still the intended task branch and the PR remains open. If main or PR head moved, recalculate the plan from the new SHAs. Never reuse the SHAs in this report as permission to act later.
5. Record a before-state snapshot and verify that no other agent is concurrently modifying PR #137 or its branch.

**Stop conditions:** missing owner approval; branch/head mismatch; concurrent writer; ambiguous commit ownership; inaccessible required Coordination docs. Report BLOCKED rather than improvising.

### W1 — Clean PR #137 to UI-002 only

**Target:** existing `design/UI-002-skip-link-focus` branch and PR #137.

1. After approval, update the existing branch from current live main using a normal merge of main into the task branch. Do not rebase or force-push. Resolve conflicts only where the intended UI-002 change is unambiguous; otherwise stop for owner decision.
2. Restore `.github/workflows/ci.yml` and `.github/workflows/ui-audit.yml` to the exact current-main versions in a normal additive commit. This removes CI infrastructure changes from the final UI-002 diff without rewriting the earlier history.
3. Extract the UI-002 keyboard matrix from `web/e2e/shell.check.mjs` into `web/e2e/ui-002.check.mjs`. Preserve the same assertions and coverage; do not reduce assertions or matrix.
4. Add a dedicated `e2e:ui-002` script in `web/package.json`, invoking only the focused test.
5. Remove only the relocated UI-002 block from `shell.check.mjs`. Keep all unrelated Shell regression tests intact.
6. Keep the skip-link CSS in `web/styles/globals.css`.
7. Inspect final diff and commit history. Confirm no workflow files, unrelated product files, font styles, route code, search code, API/backend/DB files remain changed.
8. Update PR title/body only after explicit approval. The description must use final base/head SHAs, final changed-file list, exact checks, browser evidence and all NOT RUN items.

**W1 acceptance:**
- Final diff is limited to the four intended UI-002 paths above.
- UI-002 assertions are unchanged in meaning and coverage; all 48 assertions run through the dedicated command.
- Existing broad Shell suite remains available and its unrelated checks are not weakened or deleted.
- App Shell markup and `main#main` remain unchanged.
- No UI-003, API/backend/DB/auth, workflow or trigger changes in this PR.
- Exact final SHA is recorded; focused test and all required checks run against that SHA after W2/W4 are approved and implemented.
- Manual Tab/Shift+Tab/Enter review and screen-reader smoke are recorded separately; do not infer them from Playwright.

**Rollback:** revert only the W1 additive cleanup commits on the task branch if extraction breaks the suite; preserve original commits and CSS. Do not reset or force-push.

### W2 — Separate Security CI from UI Shell CI

**Target:** separate owner-approved CI infrastructure PR/task, not mixed into UI-002.

Reshape the main CI workflow into logically independent jobs:
1. `quality-and-tests`;
2. `w4-entitlement-projection` matrix PG16/PG17;
3. `security-e2e`;
4. `ui-shell-e2e` (focused UI-002 browser test).

No `needs` dependency or success condition should couple `security-e2e` and `ui-shell-e2e`. A failure in either job must not skip the other.

**Security job lifecycle:**
1. Checkout, Node setup, npm ci, Playwright Chromium install and production build are owned by the Security job.
2. Keep the fail-closed missing-TAC-keyring guard.
3. Provision a job-local ephemeral TAC keyring only after prerequisites pass: directory mode 0700, key file mode 0600, cryptographically random test secret, path and `AIWS_TAC_ENV=test` in that job's environment.
4. Add an explicit readiness step/marker (for example `security_ready`) after all setup and keyring provisioning have succeeded.
5. Run R4, R4b and R5 independently with a readiness-gated condition such as `if: ${{ !cancelled() && steps.security_ready.outcome == 'success' }}`. This intentionally overrides the default implicit `success()` so R4b/R5 still run if a previous suite fails, but never run when setup/keyring prerequisites did not succeed.
6. Do not use `continue-on-error`, unconditional `always()` for test suites, or a soft-fail wrapper. Any failing suite must keep the Security job red.
7. Keep cleanup as best-effort `if: always()`; remove the keyring file and directory. A hard runner loss can prevent cleanup, so keep secrets ephemeral and runner-local.

**UI Shell job lifecycle:**
1. Own its own checkout, Node/npm setup, Playwright install and build.
2. Provision its own ephemeral TAC keyring if required by the app startup path. Do not read or reuse Security job environment or key material.
3. Add a UI readiness marker after prerequisites/keyring are successful.
4. Run only the focused UI-002 acceptance command for this PR scope; do not put the broad legacy Shell regression in this required UI-002 gate.
5. Cleanup its own keyring with `if: always()`.
6. UI failure must not change Security result; Security failure must not skip UI acceptance.

**Isolation rules:**
- Each job runs on its own runner and owns its own environment.
- Do not transfer keyring files, secrets, `GITHUB_ENV`, cache entries or artifacts between jobs.
- Do not upload key material or credentials.
- No shared workspace or implicit cross-job filesystem assumptions.

**W2 acceptance:**
- Injected UI test failure leaves Security suites executing.
- Injected R4 failure still allows R4b and R5 to execute, while Security job concludes FAILURE.
- Missing/invalid keyring or setup failure prevents all R4/R4b/R5 execution and Security job concludes FAILURE.
- Security failure does not skip UI job; UI failure does not skip Security.
- No `continue-on-error`; no false green aggregate; logs prove each suite's actual execution.
- Cleanup succeeds in normal completion and cancellation paths where the runner remains alive.
- Full required CI on exact PR SHA shows all expected job conclusions, with no unexplained skipped required check.

### W3 — Fix the three Shell test-maintenance failures separately

These are test/fixture maintenance tasks, not UI-002 and not a reason to change product code without evidence. Keep them in separate small PRs or explicitly separated tasks.

**W3-A: Cyrillic font test**
- Current assertion treats already-loaded FontFace entries as proof that the Cyrillic subset is available. AppMono is probed with Latin sample `cv-1`, which does not force its Cyrillic face to load.
- Proposed correction: use `document.fonts.load` for each family with a Cyrillic sample; await completion; verify returned faces/status and `document.fonts.check` with the same sample; observe expected WOFF2 network response; verify a rendered Cyrillic glyph. Do not rely on computed `font-family` alone to identify the physical font. Do not change font assets/CSS unless the corrected test proves a real fallback/product defect.
- Acceptance: each of AppSerif, AppSans and AppMono has an exercised Cyrillic subset and the test fails if the subset is missing or request fails.

**W3-B: /team navigation**
- Current composite assertion requires URL `/agents?tab=team`, heading `AI-сотрудники` and `[data-testid=page-beta]`.
- Current source registry has `BETA_SECTION_IDS=[]`; `team` is not a Beta section. Existing `wip.test.ts` expects this.
- Correct the test to assert the redirect URL, heading and active team tab (for example `[data-testid=section-tab][data-tab-id=team][aria-current=page]`). Remove stale Beta badge expectation; do not reintroduce a Beta badge in product UI.
- Check and separately update stale related expectations in `web/e2e/ops.check.mjs` only if they assert the same obsolete contract.
- Acceptance: route and active tab verified without requiring a badge absent from current registry.

**W3-C: Search fixture**
- Current test waits for `[data-testid^=search-result]` after typing `тариф`, but clean CI start has no deterministic search record.
- Use an isolated disposable store for this test, e.g. supported `AIWS_DB_DRIVER=file` and a unique temporary `AIWS_DATA_DIR`; create a deterministic synthetic record containing the search term through a supported fixture/API; wait for indexing; assert the API response and then the UI result.
- Add a negative empty-state assertion before inserting the fixture if useful to prove the test is not passing from ambient data.
- Cleanup only the unique disposable store created by the test. Never reset, truncate, migrate or seed a shared/remote/staging/production DB.
- Acceptance: test passes from a clean empty store, finds the seeded record, and cleans up its own temporary data.

### W4 — Trigger policy and UI Audit correctness

**Core CI triggers recommendation:**
```yaml
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
  workflow_dispatch:
```

- Remove full CI trigger on every feature branch push to avoid duplicate push + PR full CI runs.
- Keep CI on PRs to main and pushes to main.
- Keep optional `workflow_dispatch` for diagnosis; it does not replace PR-required checks.
- Do not add path filters to universally required core CI jobs, or GitHub may see required checks as missing/skipped.
- If the owner chooses not to run UI Shell on every PR, do not claim its check is a universal required check; alternatively run it on every PR or introduce a fail-closed policy gate with carefully tested semantics.

**UI Audit workflow:**
- Remove the Shell step conditioned on `github.event_name == 'push'` because current workflow has no push trigger; current exact-head UI Audit job showed that step SKIPPED.
- If CSS/UI-002 visual audit is expected on CSS-only changes, add relevant paths including `web/styles/**`, `web/e2e/**`, and package manifest/lock changes to the UI Audit PR path filter.
- Keep UI Audit advisory unless the owner explicitly approves promotion to a required check. Do not conflate its P1 success with UI-002 browser acceptance or Security E2E.

**W4 acceptance:**
- One PR update produces one core PR CI run, not a feature-push duplicate plus PR run.
- Main push still runs CI.
- Manual dispatch works for diagnostics.
- CSS-only UI changes trigger the intended UI Audit path.
- No required core check is silently skipped by a path filter.

### W5 — Required checks, governance and final readiness

1. Re-query branch protection and repository rulesets using an authorized owner/admin context. Previous available API evidence reported `protected=false`, no repository rulesets and a 403 on detailed branch-protection read; organization/enterprise rules were not excluded.
2. Owner/admin decides and configures required checks. Candidate contexts:
   - `quality-and-tests`;
   - `w4-entitlement-projection (16)`;
   - `w4-entitlement-projection (17)`;
   - `security-e2e`;
   - `ui-shell-e2e` only if it runs on every PR (or is guarded by a separately validated fail-closed policy).
3. Include W-0.1 PG16/PG17 migration checks as required only if owner chooses them universally or if the repository has a reliable policy that makes them present for relevant migration changes.
4. UI Audit remains advisory unless explicitly promoted.
5. Verify exact check context names from the first new run; do not guess names from job display labels.
6. Perform a non-merge negative governance test: demonstrate that a PR missing/failed Security check is blocked. Do not merge the test PR.
7. Re-run all relevant workflows on exact final SHAs. Review changed files, commits, CI conclusions, artifacts and manual accessibility evidence.
8. Coordinator review and a separate owner merge approval are required before merge. No deployment is implied.

## 4. Recommended execution order and dependencies

| Order | Work | Dependency | Output |
|---:|---|---|---|
| 0 | Owner approvals + live preflight | None | Approved bounded scopes and immutable starting SHAs |
| 1 | W1 clean UI-002 PR | W0 | UI-only PR #137 diff and isolated test |
| 2 | W2 independent Security/UI jobs | W0; can be separate CI PR | Security cannot be skipped by UI failure |
| 3 | W3-A/B/C Shell maintenance | W0; separate from W1/W2 | Deterministic, correct broad Shell regression |
| 4 | W4 triggers/UI Audit | W0; preferably same separate CI-infra task as W2 only if reviewable | No duplicate feature-push CI; correct UI Audit behavior |
| 5 | W5 governance + final review | W1-W4 | Verified required checks and merge-ready evidence |

W2 and W3 should not be bundled into the UI-002 product PR. W2 and W4 may be one separately approved CI-infrastructure task if the owner accepts the combined review scope. W3-A/B/C remain three independent maintenance tasks.

## 5. PR strategy comparison

- **A — leave PR untouched:** safest in the immediate sense, but not merge-ready: mixed product/CI scope, broad Shell failure, skipped Security suites, stale description, and two commits behind main.
- **B — keep PR #137 and clean it additively (RECOMMENDED):** preserves the 12-commit history, proven UI-002 assertions and review continuity; no force-push or new PR; requires careful main merge and cleanup commits.
- **C — close and create a new PR:** cleaner baseline but loses continuity and duplicates review/CI; only choose if additive cleanup proves unsafe or conflicts cannot be resolved. Requires separate owner approval to close/create PR and branch.

## 6. Branch protection and merge readiness

Prior live branch metadata exposed `protected=false`, repository rulesets `[]`, and detailed branch-protection endpoint 403. This is insufficient to exclude organization/enterprise rules. Do not state that all governance is absent; obtain owner/admin confirmation.

PR #137 is **NOT MERGE-READY** now. Reasons:
- current diff contains CI changes outside UI-002;
- combined Shell suite fails;
- R4/R4b/R5 are skipped;
- PR description is stale;
- PR is 2 commits behind live main;
- branch protection/required checks are not fully verified;
- manual keyboard/screen-reader evidence is not established by the automated 48/48.

## 7. Exact evidence links

- PR: https://github.com/avsuglobov/Var3-Qwen/pull/137
- PR files: https://github.com/avsuglobov/Var3-Qwen/pull/137/files
- PR commits: https://github.com/avsuglobov/Var3-Qwen/pull/137/commits
- Push CI: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358
- PR CI: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422
- UI Audit: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437
- W-0.1 PG16/PG17: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240403
- Prior clean-split/CI handoff: https://github.com/avsuglobov/Var3-Qwen/blob/Coordination/docs/coordination/handoffs/inbox/DESIGN-PR137-CLEAN-SPLIT-AND-CI-PLAN-20261227.md
- Prior final owner package: https://github.com/avsuglobov/Var3-Qwen/blob/Coordination/docs/coordination/handoffs/inbox/DESIGN-PR137-FINAL-OWNER-DECISION-PACKAGE-20261227.md
- Prior comprehensive diagnostic: https://github.com/avsuglobov/Var3-Qwen/blob/Coordination/docs/coordination/handoffs/inbox/DESIGN-PR137-COMPREHENSIVE-REMEDIATION-20261227.md
- Owner decision: https://github.com/avsuglobov/Var3-Qwen/blob/Coordination/docs/coordination/OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md

## 8. Owner approvals required

1. Approve W1 cleanup of existing PR #137 using Strategy B; explicitly authorize merging current main into the task branch and additive cleanup commits.
2. Approve W2 separate Security CI architecture and job-local TAC keyrings.
3. Approve W3-A font test correction, W3-B /team assertion correction, W3-C isolated search fixture.
4. Approve W4 trigger changes and UI Audit path/step corrections.
5. Ask repository owner/admin to confirm and configure required checks/branch protection; this is not available as a DESIGN-side implementation shortcut.
6. Separately approve CI runs and, later, PR merge. No merge/deploy authorization is implied.

**Final verdict:** UI-002 automated assertions PASS 48/48 on the current PR HEAD within both broad Shell runs; broad Shell regression FAILS on three unrelated test/fixture expectations; Security R4/R4b/R5 are SKIPPED and therefore NOT ACCEPTED; PR #137 remains OPEN / NOT MERGED and NOT MERGE-READY. Recommended path: W1 clean the existing PR additively, W2 isolate Security and UI jobs, W3 repair three Shell checks independently, W4 remove duplicate triggers/fix UI Audit, W5 verify governance and exact-SHA evidence.
