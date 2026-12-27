# DESIGN-PR137-PATCH-PROPOSALS-20261227

**Статус:** READ-ONLY PATCH PACKAGE / OWNER APPROVAL REQUIRED / NO IMPLEMENTATION AUTHORIZED  
**Дата проверки:** 2026-12-27  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Исходный prompt:** `docs/coordination/agent-prompts/DESIGN-PR137-UI-CI-PATCH-PACKAGE-20261227.md`  
**Live Coordination HEAD:** `789cdae202d3a51ecf8b9a1f6452888b1d3293c2`  
**Live main HEAD:** `bf9391cc7f2c772fd0f2587098a0793fb3f18394`  
**Live PR #137 HEAD:** `400b05fc196badbc473d77c95d5341b6069433db`  
**PR base SHA (PR API):** `a31262264c97db5b0fa04ea3b80563a5a239b660`  
**Merge base:** `a31262264c97db5b0fa04ea3b80563a5a239b660`

---

## 1. Итог для владельца

Подготовлены точные предложения изменений для:
1. очистки PR #137 до UI-002;
2. извлечения UI-002 keyboard acceptance из общего Shell E2E;
3. исправления трёх Shell E2E test/fixture defects;
4. независимого Security CI и UI Shell CI;
5. устранения дублирующего feature-push CI и исправления UI Audit path coverage.

**Ни один патч не применён.** Не менялись product code, tests, package scripts, workflows, branches, PR metadata, repository settings, DB или migrations. CI повторно не запускался. PR #137 оставлен OPEN / NOT MERGED.

### Ключевой результат текущего exact-head evidence

- UI-002 browser matrix: **48/48 assertions PASS** в PR CI run `52108240422`.
- Общий `e2e:shell`: **FAIL** по трём unrelated checks: Cyrillic font-face loaded-state, устаревшее Beta badge ожидание для `/team`, отсутствие поисковой fixture.
- R4 / R4b / R5: **SKIPPED**, так как Shell step стоял перед ними в том же job и завершился с ошибкой.
- Quality/tests и W-4 projection PG16/PG17: PASS.
- W-0.1 migrations PG16/PG17: PASS.
- UI Audit workflow: SUCCESS, но это P1 audit, не UI-002 browser acceptance.
- PR #137: OPEN, NOT MERGED, 12 commits, 4 files, +188/-10; live compare main...PR: 12 ahead / 2 behind, diverged.

**Рекомендация:** Strategy B — сохранить PR #137 и всю историю, после отдельных approvals добавить cleanup commits; Security CI и три Shell maintenance fix держать вне UI-002 PR.

---

## 2. Live baseline и governance

### 2.1 Текущие refs

Live GitHub branch reads:
- `main` = `bf9391cc7f2c772fd0f2587098a0793fb3f18394`;
- `Coordination` = `789cdae202d3a51ecf8b9a1f6452888b1d3293c2`;
- PR source `design/UI-002-skip-link-focus` = `400b05fc196badbc473d77c95d5341b6069433db`.

PR metadata:
- state OPEN; merged=false; mergeable=true;
- base `main`; head `design/UI-002-skip-link-focus`;
- 12 commits; 4 changed files; +188/-10;
- review submissions: 0; inline review threads: 0;
- PR body is stale: it still reports head `0e71e004...`, 3 commits ahead / 0 behind, 2 files, and no workflow changes.

Live compare:
- status `diverged`;
- ahead_by 12; behind_by 2;
- merge base `a31262264c97db5b0fa04ea3b80563a5a239b660`;
- changed files:
  - `.github/workflows/ci.yml` +7/-1;
  - `.github/workflows/ui-audit.yml` +5/0;
  - `web/e2e/shell.check.mjs` +174/-7;
  - `web/styles/globals.css` +2/-2.

### 2.2 Branch protection

Live branch metadata reports `main.protected=false`; repository rulesets endpoint returned an empty list. Detailed `/branches/main/protection` returned HTTP 403 (integration permission limitation). Organization/enterprise policy therefore remains UNKNOWN. Do not claim that all merge governance is absent. Owner/admin must confirm and configure required checks.

### 2.3 Required process

Mandatory gate, roadmap, next steps, blockers, branch registry, owner decision, contracts and supporting Coordination docs were read. The live branch registry and several summary docs contain older snapshots; their SHA values are not current refs. Always re-read exact refs before a future write. The owner decision authorizes UI-002 only; this patch package explicitly does not authorize implementation of the proposed corrections.

---

## 3. Exact UI-002 cleanup patch proposal (W1)

### Final intended PR diff

Keep exactly these four paths in PR #137:
1. `web/styles/globals.css` — existing minimal skip-link CSS.
2. `web/e2e/ui-002.check.mjs` — new isolated UI-002 Playwright test.
3. `web/package.json` — new script `e2e:ui-002`.
4. `web/e2e/shell.check.mjs` — delete only the UI-002 assertions moved into the new test; retain all unrelated Shell assertions.

Do not leave workflow files, fonts, route code, search code, API/backend/DB/auth changes in PR #137.

### Patch A — preserve CSS

Keep the current CSS implementation in `globals.css` unchanged:

```css
.skip-link { position: fixed; left: 8px; top: 8px; z-index: 100; opacity: 0; pointer-events: none; padding: 8px 12px; background: var(--card); color: var(--foreground); border: 1px solid var(--border); border-radius: var(--radius-sm); }
.skip-link:focus-visible { opacity: 1; pointer-events: auto; }
```

No App Shell markup, `main#main`, global focus-ring token or UI-003 change.

### Patch B — extract test

Move the complete block beginning with:

`// ---------- UI-002: реальная видимость skip-link и переход к main в свежих контекстах`

and ending immediately after the `keyboardContext.close()` loop from `web/e2e/shell.check.mjs` into a dedicated `web/e2e/ui-002.check.mjs`.

The dedicated test must own its browser lifecycle and use the existing E2E harness:
- import `launch`, `startServer`, `waitReady`, `stopServer`, `reporter`, and `BASE` from `./lib/harness.mjs`;
- start a local test server, wait for `/overview`, launch Chromium;
- preserve the complete 2 themes × 3 viewports (375×800, 768×900, 1440×900) × 2 reduced-motion modes matrix;
- preserve all four assertions per context: first Tab reveals visible skip-link; Enter focuses `main#main`; next Tab retains visible focus ring; Shift+Tab retains visible focus ring;
- preserve onboarding completion in each fresh context before navigation;
- close every browser context and browser; stop server in `finally`;
- exit non-zero if any assertion fails.

This is still 48 assertions. Do not shrink the matrix or weaken visibility, bounds, focus-visible, outline, color or target checks.

### Patch C — package script

Add to `web/package.json` scripts:

```json
"e2e:ui-002": "node e2e/ui-002.check.mjs"
```

Do not replace or weaken `e2e:shell`.

### Patch D — remove duplicate assertions from broad Shell

Remove the extracted UI-002 loop from `shell.check.mjs`. Also remove only the two older keyboard assertions currently following the comment `// ---------- клавиатура: skip-link, фокус-кольцо`, because their behavior is covered by the dedicated 48-assertion matrix. Keep all other Shell regression checks.

### Patch E — workflow files out of PR

After an approved normal merge of current main into the existing task branch, restore:
- `.github/workflows/ci.yml`;
- `.github/workflows/ui-audit.yml`;

to the exact versions from the verified current main. Use additive commits only. Do not reset, rebase, force-push, cherry-pick or create a replacement PR. If conflicts make the intended UI-002 diff ambiguous, stop and ask the owner.

### W1 acceptance

- PR diff contains only the four intended paths above.
- The 48 UI-002 assertions run via `npm run e2e:ui-002`.
- Existing Shell checks remain present; only relocated duplicate UI-002 checks are removed.
- App Shell markup and `main#main` are unchanged.
- UI-003/API/backend/DB/auth/workflow files are absent from PR diff.
- Manual Tab/Shift+Tab/Enter and screen-reader smoke are recorded separately from Playwright.
- Run required CI only after separate authorization; no prior PASS is carried to the new SHA.

---

## 4. Exact Shell E2E corrections (W3, separate from UI-002)

These are test/fixture maintenance changes, not product changes. Keep each as its own small task/PR or separately approved commit group. Do not add a Beta badge, change font assets, or change search implementation just to satisfy stale tests.

### W3-A — Cyrillic font test

**Current faulty block:** `web/e2e/shell.check.mjs`, section `// ---------- шрифты`. It waits for `document.fonts.ready`, then inspects only faces already in `status === "loaded"`. The AppMono Cyrillic subset is not forced to load: the current AppMono check sample is Latin `"cv-1"`. The current test therefore treats “already loaded” as “available”.

**Exact correction proposal:**
1. Replace passive loaded-face enumeration as the primary availability proof with explicit calls to `document.fonts.load` for:
   - `14px "AppSerif"` using `"Тариф"`;
   - `14px "AppSans"` using `"Требует человека"`;
   - `12px "AppMono"` using `"Тариф"`.
2. For each family, require the returned FontFace list to contain the expected family, Cyrillic unicode range and `status === "loaded"`.
3. Call `document.fonts.check` with the same family and Cyrillic sample.
4. Add a `page.on("response")` collector for the three exact Cyrillic WOFF2 URLs and assert HTTP success for each requested asset.
5. Keep the existing local-only network assertion.
6. Do not use computed `font-family` alone as proof of the physical font used. Do not change CSS/assets unless this corrected test demonstrates a real missing glyph or fallback defect.

Representative browser-side logic (adapt variable names to the existing test file; keep assertions in the existing reporter):

```js
const cyrillicFaces = await page.evaluate(async () => {
  const cases = [
    { family: "AppSerif", css: '14px "AppSerif"', sample: "Тариф" },
    { family: "AppSans", css: '14px "AppSans"', sample: "Требует человека" },
    { family: "AppMono", css: '12px "AppMono"', sample: "Тариф" }
  ];
  const loaded = [];
  for (const item of cases) {
    const faces = await document.fonts.load(item.css, item.sample);
    loaded.push({
      family: item.family,
      faces: faces.map((face) => ({
        family: face.family.replaceAll('"', ""),
        unicodeRange: face.unicodeRange,
        status: face.status
      })),
      check: document.fonts.check(item.css, item.sample)
    });
  }
  return loaded;
});
```

The assertion must validate that each family has a returned loaded face whose `unicodeRange` covers U+0400–U+045F (browser serialization may normalize the range), and that `check === true`. Do not merely assert that some face with that family was previously in `document.fonts`.

**Acceptance:** each of the three Cyrillic font files is actually requested and returns success; each family has an explicitly loaded Cyrillic face; test fails if any asset is missing or fails to load. Product CSS/font files remain unchanged unless separate evidence proves a product regression.

### W3-B — /team navigation and stale Beta badge

**Current source facts:**
- `web/lib/nav-redirects.ts` maps `/team` to `/agents?tab=team`.
- `BETA_SECTION_IDS=[]`; `team` is not a Beta section.
- `web/tests/wip.test.ts` explicitly expects `isBetaSection("team") === false`.
- `web/e2e/shell.check.mjs` incorrectly requires `[data-testid=page-beta]`.
- `web/e2e/ops.check.mjs` contains a second stale assertion requiring the same Beta badge.

**Exact replacements:**

In `shell.check.mjs`, replace the composite assertion requiring the Beta badge with:

```js
check(
  "вкладки: /team редиректит на вкладку «Цепочки» AI-сотрудников",
  page.url().includes("/agents?tab=team") &&
    (await page.locator("h1").innerText()) === "AI-сотрудники" &&
    (await page.locator("[data-testid=section-tab][data-tab-id=team][aria-current=page]").count()) === 1
);
```

In `ops.check.mjs`, retain the existing active-tab assertion. Replace the next `page-beta` expectation with an explicit consistency assertion:

```js
check(
  "шапка: для обкатанной вкладки «Цепочки» бейдж «Бета» отсутствует",
  (await page.locator("[data-testid=page-beta]").count()) === 0
);
```

Do not change `BETA_SECTION_IDS`, `lib/wip.ts`, PageHeader or product UI to reintroduce a badge.

**Acceptance:** /team resolves to /agents?tab=team, heading is AI-сотрудники, team tab is active, and no Beta badge is required or rendered for this section.

### W3-C — deterministic Search fixture

**Current failure:** Shell test types `тариф` and waits 8 seconds for `[data-testid^=search-result]`. CI starts with an empty file-backed store; the test does not create an indexed record. Search API returns an empty list correctly when no records match. Do not load demo seed as a shortcut.

**Exact correction proposal:**
1. For the self-started Shell server, create a unique temporary directory using `fs.mkdtemp(path.join(os.tmpdir(), "aiws-shell-e2e-"))`.
2. Spawn `next start` with `AIWS_DB_DRIVER: "file"` and `AIWS_DATA_DIR: tempDataDir`, alongside the existing test-only environment. Never point the fixture at a shared DB.
3. Before opening the command palette search, create one synthetic Lead through the supported API `POST /api/collections/leads`. Use a unique ID and a name containing the search token, for example `Тариф E2E fixture <unique-suffix>`; include the schema-required fields `id`, `name`, `channel`, `stageId`, `funnelId`, `agentId`, and `events: []`. Use a supported channel value such as `site`.
4. Poll `GET /api/search?q=тариф` until the fixture ID appears (bounded timeout); assert the API result first.
5. Then fill the UI command-palette input with `тариф`, wait for the fixture's result marker, assert the result type is valid, click it and retain the existing “route opens / palette closes” assertion.
6. In `finally`, stop the locally spawned server and recursively remove only the exact temporary directory created by this test. Never call reset/truncate against a shared store.
7. If `BASE_URL` is supplied, do not write fixture data to it. Either fail closed with a clear message that this fixture requires a locally owned disposable store, or require a separately designed read-only external-server mode. Do not silently mutate an externally supplied server.

The API contract was source-checked: `POST /api/collections/[collection]` creates a schema-validated record and returns 201; the Lead schema requires the fields listed above. The search route reads the store search driver. The file-backed disposable-store pattern is already used by `clean-start.check.mjs`.

**Acceptance:** from a newly created empty temp store, API initially returns no matching fixture, test creates one Lead, API search finds its exact ID, UI displays and opens it, and the test deletes its own temporary directory even after a failure. No demo seed and no shared DB mutation.

---

## 5. Independent Security CI and UI Shell CI (W2)

### Current orchestration defect

In PR branch `ci.yml`, the UI Shell step was inserted inside `security-e2e`, after TAC keyring setup and immediately before R4/R4b/R5. Its ordinary implicit `success()` behavior means that any Shell failure skips all three Security suites. Exact PR run `52108240422` confirms:
- UI Shell step: FAILURE;
- R4: SKIPPED;
- R4b: SKIPPED;
- R5: SKIPPED;
- keyring cleanup: SUCCESS.

### Target job graph

Four independent top-level jobs:
1. `quality-and-tests`;
2. `w4-entitlement-projection` matrix PG16/PG17;
3. `security-e2e`;
4. `ui-shell-e2e`.

No `needs` dependency between `security-e2e` and `ui-shell-e2e`. A failure in either must not skip the other.

### Security job exact changes

- Keep checkout, Node, npm ci, Playwright Chromium install, production build.
- Keep fail-closed missing-TAC-keyring guard.
- Keep its own ephemeral keyring creation (directory 0700, key file 0600, cryptographically random test secret, job-local `AIWS_TAC_KEYRING_PATH`, `AIWS_TAC_ENV=test`).
- Immediately after successful keyring provisioning add:

```yaml
      - name: Security prerequisites ready
        id: security_ready
        run: echo "Security E2E prerequisites are ready"
```

- Remove the UI Shell step from this job.
- Add an explicit readiness-gated condition to each R4/R4b/R5 step:

```yaml
        if: ${{ !cancelled() && steps.security_ready.outcome == 'success' }}
```

This overrides the default implicit `success()` after a previous suite fails, allowing R4b/R5 to execute after R4 failure, while ensuring none of the suites run if checkout/setup/build/keyring/readiness failed or the workflow was cancelled.
- Do not use `continue-on-error`, `always()` for test suites, or a soft-fail wrapper.
- Keep keyring cleanup as `if: always()`; cleanup is best effort if runner is still alive. Do not upload key material or share it with another job.

### Independent UI Shell job

Add a top-level `ui-shell-e2e` job with its own:
- checkout;
- Node 22 + npm cache keyed by `web/package-lock.json`;
- `npm ci`;
- Playwright Chromium install;
- production build;
- separate ephemeral TAC keyring (same security properties, generated independently);
- `ui_ready` marker after prerequisites/keyring setup;
- focused `npm run e2e:ui-002` step guarded by:

```yaml
        if: ${{ !cancelled() && steps.ui_ready.outcome == 'success' }}
```

- own `if: always()` keyring cleanup.

Do not transfer files, keyring secrets, `GITHUB_ENV`, artifacts or workspace state between jobs. Jobs use independent runners. UI Shell failure must not change Security result; Security failure must not skip UI Shell.

### Required-check policy

If `ui-shell-e2e` is intended as a globally required check, it must run on every PR (not only `design/*`). If it runs only for DESIGN PRs, do not configure it as a universal required check without a separately validated fail-closed policy gate. Security E2E must run on every PR and be required. Do not add path filters to universally required CI jobs. Do not add an aggregate status job that can go green while Security is skipped/missing.

### W2 acceptance matrix

| Injected condition | Security suites | UI Shell | Job result |
|---|---|---|---|
| UI test fails | R4/R4b/R5 all execute | fails | Security unaffected |
| R4 fails | R4, R4b, R5 all execute | independent | Security FAILURE |
| TAC keyring missing/invalid | all Security suites blocked by readiness | independent | Security FAILURE |
| Security suite fails | all other eligible Security suites still execute | independent | Security FAILURE |
| UI setup fails | Security runs normally | UI tests blocked | UI FAILURE |
| workflow cancelled | no test step forced by `always()` | no test step forced | cancelled |
| checkout/build fails | readiness marker skipped; no Security suite executes | independent | Security FAILURE |

Do not report a green Security gate unless all required suites actually executed and passed.

---

## 6. CI trigger and UI Audit corrections (W4)

### Core CI triggers

Recommended trigger block:

```yaml
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
  workflow_dispatch:
```

This removes full CI from every feature-branch push, avoiding duplicate feature push + PR runs, while preserving PR checks and main push checks. Manual dispatch is diagnostic only and does not replace PR-required checks.

Do not path-filter core required CI jobs.

### UI Audit

Current main `.github/workflows/ui-audit.yml` has PR paths for app/components/lib navigation/config/audit scripts/package files, but omits:
- `web/styles/**`;
- `web/e2e/**`.

Add these paths if CSS and browser test-only PRs must trigger the advisory UI Audit workflow. Keep package and lock paths.

The PR #137 branch added a Shell step with `if: github.event_name == 'push'`, but current workflow triggers are only `pull_request` and `workflow_dispatch`; that step is unreachable. It must not be used as UI-002 evidence. W1 restores the current-main workflow file, so this unreachable step disappears from PR #137. Do not re-add it in W4.

Keep UI Audit advisory unless the owner explicitly approves promotion to a required check. Its P1 SUCCESS is not a substitute for UI-002 browser acceptance or Security E2E.

---

## 7. Recommended work sequencing and approval gates

| Order | Work | Scope | Approval needed |
|---:|---|---|---|
| 0 | Fresh preflight | Re-read live refs, blockers, owner decisions, PR and workflow runs | None; read-only |
| 1 | W1 UI-002 cleanup | Existing PR #137; additive merge + cleanup commits | Explicit owner approval for branch update, merge-main-into-branch and commits |
| 2 | W2 independent CI | Separate CI infrastructure task/PR; do not mix into UI-002 | Separate owner approval |
| 3 | W3-A font test | Shell test only | Separate owner approval |
| 4 | W3-B /team expectation | Shell + ops test only | Separate owner approval |
| 5 | W3-C search fixture | Shell test fixture, temp file store, API/UI assertions | Separate owner approval |
| 6 | W4 triggers/UI Audit | CI workflow only | Separate owner approval |
| 7 | W5 governance | Owner/admin configure required checks and negative merge-blocking test | Owner/admin action |
| 8 | Final acceptance | exact final SHA, CI evidence, manual keyboard + screen-reader review | Separate CI-run approval and coordinator review |
| 9 | Merge/deploy | Not included | Separate explicit owner approval |

Strategy B remains recommended: preserve PR #137 and its 12 commits, do not close it or create a second PR. The merge of current main into the task branch and all additive cleanup commits remain blocked until explicit approval.

---

## 8. Exact evidence links

- PR #137: https://github.com/avsuglobov/Var3-Qwen/pull/137
- PR files: https://github.com/avsuglobov/Var3-Qwen/pull/137/files
- PR commits: https://github.com/avsuglobov/Var3-Qwen/pull/137/commits
- Exact PR CI run: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422
- Exact push CI run: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358
- UI Audit run: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437
- W-0.1 migrations PG16/PG17: https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240403
- Current main CI workflow: https://github.com/avsuglobov/Var3-Qwen/blob/main/.github/workflows/ci.yml
- Current main UI Audit workflow: https://github.com/avsuglobov/Var3-Qwen/blob/main/.github/workflows/ui-audit.yml
- Shell E2E at PR HEAD: https://github.com/avsuglobov/Var3-Qwen/blob/400b05fc196badbc473d77c95d5341b6069433db/web/e2e/shell.check.mjs
- Current main `/team` redirect: https://github.com/avsuglobov/Var3-Qwen/blob/main/web/lib/nav-redirects.ts
- Current main WIP/Beta registry test: https://github.com/avsuglobov/Var3-Qwen/blob/main/web/tests/wip.test.ts
- Current main collections API: https://github.com/avsuglobov/Var3-Qwen/blob/main/web/app/api/collections/%5Bcollection%5D/route.ts
- Current main clean-start disposable store pattern: https://github.com/avsuglobov/Var3-Qwen/blob/main/web/e2e/clean-start.check.mjs

---

## 9. 118-stage ledger

Legend: **VERIFIED** = source/API evidence inspected; **PARTIAL** = evidence incomplete or exact runtime proof missing; **PROPOSAL** = exact design prepared, not implemented; **NOT RUN** = no operation/test performed.

| Stage(s) | Status | Evidence / note |
|---|---|---|
| 1–5 | VERIFIED | Live Coordination/main/PR refs, docs, baseline, approvals and blockers reviewed. |
| 6–8 | PARTIAL | New 118-stage package read; older 132-stage program and every related inbox response were not re-audited in this pass. |
| 9 | VERIFIED | Exact-head PR CI, UI Audit and migration run IDs fetched. |
| 10 | PARTIAL | PR security job steps and failed-job log read; not every failed/skipped log from every run re-fetched. |
| 11–12 | VERIFIED | UI Audit source/trigger semantics and W-0.1 PG16/PG17 run conclusions inspected. |
| 13 | PARTIAL | Rulesets empty; branch metadata protected=false; detailed protection endpoint 403. Org/enterprise rules UNKNOWN. |
| 14–15 | VERIFIED | Stale PR body compared with live refs/diff; four-file scope map prepared. |
| 16 | PARTIAL | 12-commit list preserved; full commit-to-file provenance for every commit not independently expanded. |
| 17–18 | VERIFIED | No history rewrite, close, replacement PR or branch mutation performed. |
| 19–21 | VERIFIED | Current CSS, keyboard block and mixed Shell script inspected. |
| 22–24 | PROPOSAL | Dedicated UI-002 test, npm script and extraction/removal patch specified. |
| 25–32 | VERIFIED | 48 assertion coverage and theme/viewport/reduced-motion/keyboard matrix confirmed from exact-head logs. |
| 33–35 | PROPOSAL | Screenshot/trace and manual keyboard/screen-reader checklist still need separate acceptance. |
| 36 | VERIFIED | UI-002 scope remains skip-link/focus only; UI-003 excluded. |
| 37–42 | PARTIAL | Font failure log/source/CSS assets and incorrect AppMono Latin sample inspected; actual network face rendering not re-run. |
| 43 | PROPOSAL | Font test correction specified; no product font changes proposed. |
| 44 | VERIFIED | No font assets/CSS changed. |
| 45–48 | VERIFIED | /team redirect, empty Beta registry and unit test expectations inspected; Shell and ops stale expectations found. |
| 49 | PROPOSAL | Exact Shell/ops test assertion replacements specified. |
| 50 | VERIFIED | No Beta badge/product registry change proposed. |
| 51–53 | VERIFIED | Search timeout, clean-start data assumptions and absence of deterministic Shell fixture confirmed from source/log. |
| 54–58 | PROPOSAL | Isolated temp store, API-created synthetic Lead, API polling, UI assertion and cleanup specified. |
| 59–60 | VERIFIED | No demo seed shortcut proposed; three root-cause dossier prepared. |
| 61–68 | VERIFIED | CI triggers, unreachable UI Audit push step, duplicate push/PR runs and Security skip order inspected. |
| 69–79 | PROPOSAL | Independent job graph, readiness gates, failure/cancellation semantics and acceptance truth table specified. |
| 80–81 | VERIFIED | Existing ephemeral TAC keyring setup, file/dir permissions and cleanup inspected. |
| 82 | PROPOSAL | Separate job-local keyrings and no artifact/key transfer specified. |
| 83–86 | PARTIAL | Least-privilege permissions, third-party pinning, cache optimization and concurrency policy not fully audited. |
| 87–89 | PARTIAL | Required-check options and missing-check risk documented; admin configuration not verified. |
| 90–96 | PROPOSAL | Failure injection, readiness, cancellation, missing-job and event acceptance cases specified; not executed. |
| 97–102 | PROPOSAL | UI/workflow patch packages, staged tasks, rollback and approval boundaries specified. |
| 103 | VERIFIED | Live merge base and behind count checked. |
| 104 | PARTIAL | Owner/admin governance action identified; organization rules not readable. |
| 105–109 | PROPOSAL | Required CI, accessibility, artifact, rollback and triage checklists specified. |
| 110 | PARTIAL | Residual accessibility/governance risks identified; manual evidence remains absent. |
| 111–113 | VERIFIED | Security/UI coupling defect confirmed; UI-002 mixed scope and unrelated Shell checks identified. |
| 114 | PROPOSAL | Independent workflow review checklist is part of W2 acceptance. |
| 115–116 | VERIFIED | Verdict: NOT MERGE-READY; PR remains OPEN / NOT MERGED. |
| 117 | VERIFIED | This handoff is being published on Coordination. |
| 118 | VERIFIED | No product/tests/CI/branch/PR/settings mutation, CI rerun, merge or deployment performed. |

---

## 10. Final verdict and next decision

**Proven:** UI-002 48/48 automated assertions pass on the inspected PR HEAD; the broad Shell E2E fails for three independent test/fixture reasons; Security R4/R4b/R5 are skipped because Shell is in the same job; CI and UI Audit changes are outside UI-002 scope.

**Prepared:** exact file-level patch proposals and acceptance criteria for W1, W2, W3-A/B/C and W4.

**Not implemented / not tested:** every proposed patch; no CI rerun; no manual keyboard or screen-reader acceptance; no organization-level branch policy verification.

**PR #137 remains OPEN / NOT MERGED / NOT MERGE-READY.**

### Owner approval required

1. W1: explicitly authorize merge of current live main into the existing PR task branch and additive cleanup commits to PR #137.
2. W2: separately authorize independent Security/UI CI jobs and job-local TAC keyrings in a separate CI task/PR.
3. W3-A/B/C: separately authorize the three Shell test/fixture corrections.
4. W4: separately authorize CI trigger and UI Audit path corrections.
5. W5: owner/admin confirms required checks and performs a non-merge negative merge-blocking test.
6. CI reruns and PR merge require separate explicit approvals.

Until those approvals are given, this package remains proposals only.
