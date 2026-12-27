# DESIGN-UI-002-PR137-SCOPE-AND-ACCEPTANCE-REVIEW-20261227

- Дата: 2026-12-27
- Роль: DESIGN — frontend/browser acceptance diagnostic
- PR: https://github.com/avsuglobov/Var3-Qwen/pull/137
- Branch: `design/UI-002-skip-link-focus`
- Обязательный / фактический PR HEAD: `400b05fc196badbc473d77c95d5341b6069433db`
- Стартовый / конечный PR HEAD: одинаковый; ветка и PR не изменялись.
- Статус: **UI-002 KEYBOARD MATRIX PASS IN CI / FULL SHELL E2E FAIL / B-DEFECT ROOT CAUSES PARTIALLY UNRESOLVED / WORKFLOW SCOPE REQUIRES OWNER-COORDINATOR DECISION / NO PRODUCT CHANGES**.

## 1. Свежий preflight и baseline

Live GitHub API:
- PR #137: OPEN, NOT MERGED, base `main`, head branch `design/UI-002-skip-link-focus`.
- PR head SHA: `400b05fc196badbc473d77c95d5341b6069433db`.
- PR base metadata SHA: `a31262264c97db5b0fa04ea3b80563a5a239b660`.
- live `main`: `bf9391cc7f2c772fd0f2587098a0793fb3f18394`.
- live `Coordination` before handoff: `1297ed44944ccbd666328e525126249201f8c6d3`.

Compare live main → PR HEAD:
- status `diverged`;
- ahead_by 12, behind_by 2;
- merge base `a31262264c97db5b0fa04ea3b80563a5a239b660`.

PR diff against current main contains exactly four files:
1. `.github/workflows/ci.yml` (+7/-1)
2. `.github/workflows/ui-audit.yml` (+5/0)
3. `web/e2e/shell.check.mjs` (+174/-7)
4. `web/styles/globals.css` (+2/-2)

No rebase, merge, branch update, force-push, PR metadata change or deployment was performed. No source, tests, workflows, backend, API, DB, SQL or migrations were edited in this review.

## 2. Current exact-SHA workflow evidence

Runs returned for exact commit `400b05fc196badbc473d77c95d5341b6069433db`:

| Workflow | Run | Conclusion |
|---|---:|---|
| CI, pull_request | [52108240422](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240422) | FAILURE |
| CI, push | [52108234358](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108234358) | FAILURE |
| W-0.1 Migrations PG16/PG17 | [52108240403](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240403) | SUCCESS |
| UI audit | [52108240437](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52108240437) | SUCCESS |

CI run `52108240422`, failing job `e2e-безопасность (R4 / R4b / R5)`, job ID `161124956306`:
- npm ci: SUCCESS;
- Playwright Chromium installation: SUCCESS;
- production build: SUCCESS;
- fail-closed TAC keyring guard: SUCCESS;
- ephemeral TAC test keyring provisioning: SUCCESS;
- `npm run e2e:shell`: FAILURE, exit code 1;
- security R4, R4b and R5 steps: SKIPPED because the preceding shell step failed;
- TAC keyring cleanup: SUCCESS.

The job steps API confirms the shell step failed and all three security steps were skipped. Run artifacts API returned an empty list: no screenshots or traces are available.

## 3. UI-002 keyboard matrix — separate result

The exact run log contains **48 successful UI-002 assertions**: 12 combinations × 4 checks.

Covered combinations:
- themes: light and dark;
- viewports: 375×800, 768×900, 1440×900;
- reduced motion: `no-preference` and `reduce`.

For every combination, the log reports PASS for:
1. First Tab focuses and visibly reveals the skip link inside the viewport.
2. Enter navigates to `#main` and moves focus to `main#main`.
3. Next Tab retains a visible focus ring.
4. Shift+Tab retains a visible focus ring.

This confirms the automated UI-002 keyboard assertions on this exact SHA. It does **not** by itself establish manual human acceptance or overall Shell E2E success. Do not mark the entire UI-002 workstream ACCEPTED BY OWNER or VERIFIED solely from this matrix.

## 4. Three unrelated Shell failures — separate results

### 4.1 Cyrillic font-face assertion

Failing assertion:
`шрифты: у всех трёх семейств загружено кириллическое лицо (U+400-45F)`.

Source inspection on the PR HEAD:
- `web/styles/globals.css` declares two `@font-face` rules per family (AppSerif, AppSans, AppMono), with separate Latin and Cyrillic unicode ranges.
- The CSS references Cyrillic assets `source-serif-4-cyrillic.woff2`, `inter-cyrillic.woff2`, `geist-mono-cyrillic.woff2`.
- All three named files exist in `web/public/fonts/` on the exact branch; their GitHub contents entries were present.
- The same log shows the Latin-face assertion PASS.
- The adjacent `document.fonts.check(...)` assertion PASS is not conclusive proof that the requested glyph came from the intended downloaded font face; browser font fallback can satisfy text rendering checks.
- The test implementation first awaits `document.fonts.ready`, then inspects only faces with status `loaded`, and requires every family to have a loaded Cyrillic range. The CI failure output was truncated to the first 160 characters of the loaded-face list, beginning with AppSerif Latin only.

**Conclusion:** the failure is real at the level of the test's loaded-face inventory, but the available log does not establish whether the Cyrillic asset failed to load, was not requested before the inventory was taken, or was not actually used for the rendered glyph. No font HTTP status, response body, browser network trace, or full loaded-face inventory was captured. A visual Cyrillic rendering defect is therefore **not confirmed**. The font assertion itself must not be weakened. A properly scoped follow-up should record each Cyrillic face's `status`, `unicodeRange`, source URL and network response, and explicitly trigger a Cyrillic glyph for AppMono before asserting that face is loaded.

Files implicated for a separate follow-up: `web/styles/globals.css`, `web/e2e/shell.check.mjs`, and the three files under `web/public/fonts/` (assets currently exist). Minimal possible diagnostic/fix is to ensure each expected Cyrillic face is actually requested and loaded, then correct only the demonstrated loading or font declaration defect. Risk: typography/fallback regression across all pages. Separate coordinator/owner authorization required; outside UI-002.

### 4.2 Legacy route /team

Failing assertion:
`вкладки: /team редиректит на вкладку «Цепочки» AI-сотрудников (бейдж «Бета» в шапке раздела)`.

Source inspection:
- `web/lib/nav-redirects.ts` maps `/team` to `/agents?tab=team`.
- `web/app/(app)/agents/page.tsx` reads `searchParams.tab`, accepts `team`, renders the AI-employees heading, section tabs and Beta marker.
- The shell test's assertion checks all three conditions together: URL, H1 text and Beta marker. The CI log reports only that the combined assertion failed; it does not print the actual URL, heading or badge count.
- The test reaches this check in the same Playwright page/context after earlier shell route checks. The CI harness starts Next with `AIWS_ALLOW_OPEN_MODE=1` and a test master key; no authenticated user/session or explicit workspace identity is recorded in the failure output.

**Conclusion:** the intended redirect mapping and target page implementation are present in source. The actual redirect result and which sub-condition failed are not captured. Session/workspace state is not sufficiently logged to identify a cause. Do not infer a backend/session defect or claim the redirect actually went to a specific wrong URL.

Files for a separate follow-up: legacy route page(s) that call `legacyRedirect`, `web/lib/nav-redirects.ts`, `web/app/(app)/agents/page.tsx`, and `web/e2e/shell.check.mjs`. Minimal diagnostic is to log response URL, final URL, H1, Beta count, status and relevant session/workspace test context for this one route. Any route or backend change is outside UI-002 and requires separate approval. Risk: breaking legacy deep links and section navigation.

### 4.3 Command palette FTS search

Failing assertion:
- test line: `web/e2e/shell.check.mjs:309:14`;
- waits up to 8,000 ms for `[data-testid^=search-result]` to become visible;
- Playwright reports `TimeoutError: Timeout 8000ms exceeded`.

Observed sequence in CI log:
- Ctrl+K opens palette and focuses input: PASS;
- local navigation search for «задач»: PASS;
- input is filled with «тариф»;
- no visible `search-result` appears before timeout.

Source inspection:
- `web/components/layout/command-palette.tsx` starts a debounced (250 ms) request to `GET /api/search?q=...` for queries of at least two characters.
- Results are rendered only when `hits.length > 0`; the test IDs are attached to those result items.
- Non-abort fetch errors are caught and converted to an empty result list; response status and error details are not surfaced in this component.
- `web/app/api/search/route.ts` calls `guardTenantApi`, then `getServerStore().driverSearch()`; if no search driver is available it returns an empty result array. It also returns empty results for short queries.

**Conclusion:** the immediate reason for the timeout is that no visible search-result item appeared. The current evidence cannot distinguish an empty/unseeded search index, unavailable search driver, authorization response, server error swallowed by the component, or another request/runtime issue. The CI log contains no captured `/api/search` response status/body, request timing, console error, or server error. No root cause is confirmed and no network/console error should be invented.

Files for a separate follow-up: `web/components/layout/command-palette.tsx`, `web/app/api/search/route.ts`, `web/lib/server/search*` / store search driver and the fixture/setup for this E2E. Minimal diagnostic: capture request/response status and safe response shape, server-side driver availability/result count, and fixture/index readiness for query «тариф»; do not add sleeps or change the assertion. Risk: search UX/data visibility and tenant authorization. Separate approval required; outside UI-002.

## 5. CI/workflow scope — separate result

The PR description's original two-file UI-002 scope does not include workflows. The exact current diff contains two workflow changes.

### `.github/workflows/ci.yml`
1. Push trigger changed from `branches: [main]` to `branches: ['**']`. CI now runs for pushes to all branches, in addition to the retained pull_request trigger targeting main. This increases CI execution frequency and Actions consumption on work branches.
2. Added `npm run e2e:shell` in the security job for `design/*` branches, after TAC keyring setup and before security R4/R4b/R5.

Actual consequence: these security tests are sequential in one job. When `e2e:shell` fails, the later security steps are skipped by default GitHub Actions step conditions. This occurred in run `52108240422`: R4/R4b/R5 all SKIPPED. Thus the change does not permanently delete the security checks, but it couples their execution to the outcome of the broader Shell E2E suite and lets unrelated UI failures prevent security tests from running. This is a material change to security-gate orchestration.

### `.github/workflows/ui-audit.yml`
- Adds `npm run e2e:shell` under `if: github.event_name == 'push'`.
- The workflow's configured events are `pull_request` and `workflow_dispatch`; there is no push trigger.
- Therefore the new step is unreachable under the current event configuration: false for both configured event types. It did not provide PR browser acceptance in run `52108240437`.

**Authorization:** the owner-approved UI-002 scope described in the PR and coordination task was the two frontend files `web/styles/globals.css` and `web/e2e/shell.check.mjs`. No separate owner authorization for CI/workflow/security-gate changes was identified in the reviewed owner-scope record. Treat both workflow modifications as out-of-scope pending explicit coordinator/owner decision. Do not remove, add, or rewrite them in this task.

Potential minimal future resolution: decide a dedicated browser-acceptance invocation that does not gate security R4/R4b/R5 on the unrelated full shell suite; make the audit workflow trigger/condition coherent if it is intended to run there. This is a workflow policy change and needs explicit approval. Risk: CI cost, event coverage and security-gate reliability.

## 6. Scope classification and disposition

| Group | Confirmed result / cause | Minimal next step | Risk | Separate approval |
|---|---|---|---|---|
| A — UI-002 | 48/48 keyboard assertions PASS on exact HEAD; no UI-002 keyboard failure in this run | Preserve assertions; coordinator review and any manual acceptance decision | False acceptance if full Shell failure is conflated with keyboard matrix | Coordinator/owner acceptance |
| B1 — fonts | Cyrillic loaded-face assertion FAIL; actual asset/rendering cause not established | Instrument per-face load/network and glyph use; then fix only demonstrated cause | Typography/fallback regression | Yes |
| B2 — /team | Combined redirect/page assertion FAIL; mapping and target page exist; actual sub-condition unknown | Capture final URL, H1, beta marker and session/workspace state | Legacy routing/deep links | Yes |
| B3 — search | 8s result selector timeout; UI hides fetch errors and API can return [] | Capture API status/body shape, driver and fixture/index readiness | Search behavior and authorization | Yes |
| C — workflows | CI push scope widened; shell step blocks subsequent security tests; UI-audit step unreachable | Owner/coordinator decide intended event topology and security isolation | CI cost and security gates | Yes |

No B or C fix was attempted. No UI-002 assertion was changed, removed or weakened.

## 7. Commands, artifacts and execution limits

This review used GitHub API source inspection and existing Actions evidence. It did not have a local checkout of the exact PR tree or a live authenticated browser session.

| Check | Result |
|---|---|
| GitHub PR/branch metadata and diff | READ / PASS |
| Exact-SHA CI run metadata and job steps | READ / PASS |
| `npm ci` in this review session | NOT RUN — no exact local checkout |
| `npm run build` in this review session | NOT RUN locally; CI run on exact SHA PASS |
| `npm run e2e:shell` in this review session | NOT RUN locally; CI run on exact SHA FAIL |
| UI-002 keyboard assertions in CI | PASS, 48 assertions |
| Entire Shell E2E in CI | FAIL, 3 unrelated assertions |
| Manual browser acceptance | NOT RUN |
| Browser network/console diagnosis for B | BLOCKED / NOT CAPTURED |
| Screenshots / Playwright traces | NOT AVAILABLE; run artifacts API returned [] |

Do not present historical CI as a new local execution. CI logs are the evidence for the 48 UI-002 assertions and three Shell failures. No browser artifacts were generated or available.

## 8. Registers and governance

The current `AGENT_MANDATORY_GATE.md` explicitly states:
- agents must create a unique handoff in `docs/coordination/handoffs/inbox/`;
- agents must not edit shared summary documents/registers;
- the coordinator updates `HANDOFF_REGISTER.md`, `PROJECT_NEXT_STEPS.md`, `INTEGRATION_STATUS.md`, `BLOCKERS.md`, `DECISIONS.md` and/or roadmap based on verified handoffs.

Therefore this DESIGN agent did **not** edit:
- `docs/coordination/HANDOFF_REGISTER.md`;
- `docs/coordination/SAAS_LAUNCH_READINESS_REGISTER.md`.

Coordinator action requested:
1. Register this handoff in HANDOFF_REGISTER.
2. Update the UI-002 entry in SAAS_LAUNCH_READINESS_REGISTER to distinguish keyboard matrix PASS from full Shell E2E FAIL; do not mark UI-002 fully VERIFIED/accepted based only on the matrix.
3. Record B font/route/search diagnostics as unresolved and out-of-scope.
4. Record CI workflow/security-gate scope as requiring explicit owner decision.
5. Keep PR #137 OPEN / NOT MERGED pending review.

## 9. Final state

- PR #137 remains OPEN / NOT MERGED at `400b05fc196badbc473d77c95d5341b6069433db`.
- Live `main` remains `bf9391cc7f2c772fd0f2587098a0793fb3f18394`.
- Live `Coordination` before this handoff commit was `1297ed44944ccbd666328e525126249201f8c6d3`.
- Product code, tests, workflows, backend/API/DB/SQL/migrations, PR metadata and branches were not modified by this review.
- No merge, rebase, branch update or deployment was performed.
- Await coordinator/owner review and stop. No implementation is authorized by this report.
