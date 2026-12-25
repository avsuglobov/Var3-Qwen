# UI Frontend Remediation Plan — External Audit 2026-12-24

**Target branch:** `UI-frontend`  
**Base:** `main`  
**Source:** `Var3-Qwen-MASTER-AUDIT-REPORT.md`, dated 2026-12-24  
**Scope:** UI, UX, accessibility, and frontend integration only.  
**Status:** Implementation in progress; see execution log below.

## Working rules

- Keep all frontend work on `UI-frontend`; do not mix it with SaaS backend/architecture work.
- Preserve existing API contracts and server-side authorization/security boundaries.
- Do not modify the W-4 branch.
- Do not merge this branch or change any PR state without explicit owner approval.
- Backend-dependent UI must wait for the required API behavior/contracts to be available and merged into `main`.
- Treat audit findings as items to reproduce and verify against the current branch before changing code.

## Stage A — Immediate UI defects

1. **UI-001 — WCAG 2.2 scrollable-region keyboard access**
   - Reproduce the reported `scrollable-region-focusable` findings on `/agents` and `/analytics`.
   - Add keyboard focusability and accessible naming only to the affected scroll containers.
   - Verify keyboard scrolling and focus behavior; enable `wcag22aa` in the relevant a11y scan.
2. **UI-002 — AI agent test-chat duplicate submission**
   - Prevent duplicate sends while a request is pending.
   - Expose pending state with `aria-busy` and a clear visual state.
   - Verify a rapid double activation results in one request.
3. **UI-003 — Workspace creation dialogs**
   - Replace `window.prompt/alert` with an accessible Radix dialog and inline validation.
   - Handle server `409` duplicate-name responses when the backend contract supports them.
   - Do not implement server-side uniqueness in the frontend.
4. **UI-004 — Message streams and form semantics**
   - Add suitable log/live-region semantics to chat message streams without repeatedly announcing the entire history.
   - Add `aria-invalid` / `aria-describedby` to AuthGate fields where validation errors are shown.
   - Give the widget feedback textarea a persistent accessible label.
5. Remove the misleading Trial badge and its UI-only 14-day claim. Do not display a Trial status or duration until a real server-backed lifecycle exists.

**Stage A acceptance:** targeted regressions pass; keyboard and screen-reader behavior is checked; no duplicate AI request; no unsupported Trial claim remains.

## Stage B — Mobile accessibility and visual UX

1. Improve touch targets toward 44×44 px for coarse-pointer devices without unnecessarily enlarging desktop controls.
2. Improve contrast of placeholders and secondary text in both themes; make primary actions visually clear.
3. Improve mobile navigation and modal scrims.
4. Add bottom safe spacing so content is not obscured by the fixed tab bar.
5. Add a clear horizontal-scroll affordance to the CRM Kanban.
6. Improve distinction between customer and AI messages and consistency of status badges.
7. Recheck the dialogs and right-hand conversation panel at mobile/tablet sizes.

**Stage B acceptance:** responsive screenshots at 390/768/1440, light/dark; contrast and touch-target checks; no horizontal overflow or content hidden behind fixed navigation.

## Stage C — Workspace selection and after-login UX

1. Replace the post-login wall of repeated errors with an explicit “Select a Workspace” empty state when the server confirms there is no active Workspace.
2. Provide a clear next action based only on available server capabilities.
3. Deduplicate repeated notifications for the same underlying failure.
4. Distinguish missing active Workspace from genuine authorization, network, and server errors; never suppress all 403 responses or convert arbitrary failures into empty states.
5. Integrate duplicate-name `409` handling only after the backend guarantees the corresponding contract.

**Stage C acceptance:** clean-login flow has a clear Workspace-selection state; genuine errors remain visible and actionable; no false success or hidden authorization failures.

## Stage D — Re-audit and acceptance

1. Run the full responsive UI suite for desktop, tablet, and mobile, in light and dark themes.
2. Run axe with WCAG 2.1 A/AA and WCAG 2.2 AA tags.
3. Verify keyboard navigation, skip-link, visible focus, dialogs, focus traps, Escape behavior, and scrollable-region keyboard access.
4. Check screen-reader semantics for forms, chat streams, and dynamic status updates.
5. Re-run contrast, touch-target, and overflow diagnostics.
6. Reconcile e2e selectors/assertions with the current UI and ensure scanner failures cannot be reported as a clean pass.
7. Preserve screenshots, machine-readable reports, and a concise defect/acceptance register in the audit artifacts.

**Stage D acceptance:** all critical UI findings are either fixed and verified or explicitly documented with a reproducible blocker; audit artifacts are retained; no WCAG certification claim is made unless formally supported.

## CORE findings — recorded, explicitly OUT OF SCOPE for UI implementation

The following external-audit findings are tracked for visibility only. They are not assigned to the UI role and must not be “fixed” through frontend work:

- **CORE-001 (P0):** production-bundle AsyncLocalStorage module duplication causes cross-tenant data isolation failure.
- **CORE-002:** Node.js 24 runtime compatibility / tenant-context propagation and missing upper version pin.
- **CORE-003:** AI credit reserve/settle/release runtime is not connected to the AI gateway.
- **CORE-004:** SMTP digest recipient selection can expose one tenant’s metrics to admins of another tenant.
- **CORE-005:** RBAC/ABAC and own/team data isolation are not integrated into routes.
- **CORE-006:** SSRF through user-configurable provider baseURL.
- **CORE-007 (backend lifecycle):** Trial eligibility, expiry, read-only behavior, retention, and anti-retrial lifecycle do not exist; UI scope is limited to removing the misleading badge.
- **CORE-008:** Telegram/Mail AI paths bypass the central AI gateway and related safeguards.
- **CORE-009 (shared dependency):** backend does not provide a reliable active-Workspace selection/registration flow; UI handles only the truthful empty/error states described in Stage C.
- **CORE-010:** RLS is not enabled on active main-schema tables.
- **CORE-011:** spoofable X-Forwarded-For affects lockout/rate limiting.
- **CORE-012:** login enumeration through mentions.
- **CORE-013:** master-key rotation is absent.
- **CORE-014:** audit logging coverage is incomplete.
- **CORE-015:** payment webhook concurrency/idempotency race.
- **CORE-016:** daily quota TOCTOU and missing circuit breaker.
- **CORE-017:** expired AI reservations are not swept/released by production runtime.
- **CORE-018:** incomplete escaping of untrusted prompt data.
- **CORE-019:** production open-mode can be enabled by an environment flag.
- **CORE-020:** background schedulers do not honor tenant suspension state.
- **CORE-021:** Workspace provisioning is not atomic; duplicate-name behavior is incomplete.
- **CORE-022:** W-4 SaaS layer is not integrated into application routes.
- **CORE-023:** test infrastructure is not fully self-reproducible.
- **CORE-024:** authentication/API-key/input-hardening issues (password hashing parameters, key expiry, error disclosure, body limits, setup token handling, mutable legacy audit).
- **CORE-025:** AI metering categories, thresholds, STT/web-search and related commercial rules are incomplete.
- **CORE-026:** widget conversation rate limiting/Origin checks and payment webhook workspace consistency need backend review.

**Boundary:** CORE items remain unassigned to UI and are not implementation tasks in this branch. Any frontend integration depending on them is blocked until the responsible backend/security owners provide an approved, working contract.

## Initial status

- [x] Stage A started
- [x] Stage B started
- [x] Stage C started
- [x] Stage D started
- [x] External-audit findings transcribed into this frontend plan
- [x] CORE findings explicitly listed as out of UI scope
- [x] UI application changes committed on `UI-frontend`


## Execution log — 2026-12-24

- **Stage A (partial):** added keyboard focus and accessible region names to the four audited horizontal-scroll regions across AI Traces and Analytics (the Analytics review table has two mutually exclusive markup branches); added a synchronous in-flight guard, disabled submit state, and `aria-busy` to the AI employee test chat; replaced the Workspace creation prompt/alert with an accessible Radix dialog and inline validation/server error feedback; removed the unbacked Trial duration/status badge from the sidebar.
- **Stage B (partial):** the scroll-region keyboard affordance is included in the changes above. Existing shell already provides bottom content padding and mobile navigation; remaining touch-target, contrast, scrim, Kanban affordance, and visual differentiation checks still require implementation and responsive verification.
- **Stage C (blocked pending backend contract):** no explicit server response was verified that distinguishes “no active Workspace” from authorization or other failures. No empty-state substitution or 403 suppression was introduced. Workspace create dialog now displays server-provided errors without assuming a 409 contract.
- **Stage D (attempted; acceptance blocked):** full UI audit Run [#51497415198](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51497415198) ran on this branch at `d34c61b0f16a0e47f9aee44336419b402065885c`. The run captured 219 screenshots, but axe failed to initialize on all 219 (`window.axe.run is not a function`), so no WCAG result can be claimed. Geometry reported no horizontal overflow and no small touch targets, but mobile coverage was only 18 snapshots and the touch-target scanner output is not sufficient to close UI-005. P5 then crashed because the billing fixture returned fewer than three invoice items and the script dereferenced `inv.id`; the run did not complete the P5/auth/public-payment scenarios. The 219 “important” snapshot findings are dominated by environment 401/403 responses and truncation; they are not a substitute for accessibility findings.
- **Scope:** no backend/API/DB/CORE files changed; no W-4 changes; no PR created or merged.


## Audit follow-up — 2026-12-24

- Fixed axe-core loading in `web/scripts/audit-screens.mjs`: execute the UMD bundle in the page global, then explicitly validate `window.axe.run` before scanning. Commit: `06901251d3eea61644d92d268a4c30c76b38d130`.
- Hardened P5 billing setup in `web/scripts/audit-phases.mjs`: capture each invoice POST status/body and the list GET status/body; when fewer than three invoices are returned, emit an actionable failed check instead of crashing on `undefined.id`, and continue the remaining phase where possible. Commit: `0538d54c0952b9a5ec25384945b48661f1b9795e`.
- These are audit-harness fixes only; no backend/API/DB or product behavior changed. A fresh full run on the new branch HEAD is required to validate axe and obtain the P5 HTTP diagnostics. Stage D remains incomplete until that run and manual keyboard/screen-reader checks are reviewed.


## Follow-up implementation — 2026-12-24 (after Run #51504422734)

- **Contrast:** replaced destructive-color utility classes with the established high-contrast `text-critical-text` token for visible error messages and error feedback in `settings-view.tsx`. This is a targeted error-text change; destructive buttons, borders, and backgrounds were not changed. The exact seven axe contrast nodes still need confirmation in a fresh run; this is a likely fix based on the reported billing/settings error rendering, not a claimed audit pass.
- **UI-004 — chat semantics:** added named `role="log"` polite live regions with `aria-relevant="additions text"` and `aria-atomic="false"` to the internal conversation stream and public widget chat stream, so new messages can be announced without treating the whole history as one atomic update.
- **UI-004 — widget rating:** added a persistent screen-reader label to the optional rating-comment textarea.
- **Mobile touch:** enlarged the five widget rating controls to 44×44 CSS px. This is one targeted correction, not closure of the external audit's full 49-control inventory.
- **CRM Kanban:** made the horizontal stage scroller a named, keyboard-focusable region with a visible focus outline. Existing drag-and-drop and keyboard stage-selection behavior are unchanged.
- **AuthGate field validation:** no `aria-invalid` flags were added because the current API exposes a single generic login/bootstrap error and does not reliably identify a specific invalid field. Marking both fields invalid for network/server/auth errors would be misleading. A field-level contract is needed before adding that state.
- **Stage C:** remains blocked. The billing audit returned 403 with a human-readable “no active Workspace” message, but this run did not establish a stable structured response contract distinct from ordinary authorization failures. No generic 403 is converted to an empty state.
- **Stage D:** Run [#51504422734](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51504422734) completed successfully as a workflow, with 232 snapshots and axe active. It reported seven snapshots with color-contrast findings (11 nodes), 12 snapshots each for `landmark-one-main` and `page-has-heading-one`, and zero recorded overflow. Only 18 snapshots were mobile d390, so mobile/touch acceptance remains open. P5 billing setup was blocked by the no-active-Workspace 403; TOTP setup did not complete because the environment did not provide the required secret. Workflow success is not equivalent to full audit acceptance or WCAG conformance.
- **Remaining:** obtain a full responsive run with materially greater d390 coverage; review the exact contrast nodes and remaining landmark/heading findings in context; complete keyboard and screen-reader checks; verify the 49 audited touch targets and remaining Stage B visual items. CORE/backend issues remain out of scope.


## Expanded responsive audit configuration — 2026-12-24

- P1 section/state screenshots now default to both desktop 1440×900 and mobile 390×844, so the complete P1 route/state matrix is represented at a mobile width in both test environments where those states exist.
- P3 keeps the 1024×768 tablet pass and now checks key screens at 360×800, 390×844, and 430×932 to cover narrow, common, and wide phones.
- Added viewport keys `d360` and `d430` to the shared audit screen runner. This increases the full run's screenshot count and runtime; the 90-minute workflow timeout remains unchanged and must be monitored.
- Latest audit code changes: `e6991950d10fab3057bccf5117a0512d928c3e6d` (viewport definitions) and `d843406b8ad35df9f7aef28662c0fcacf2ea843e` (P1/P3 coverage).
- The current GitHub Actions integration available in this session can read runs and artifacts but does not expose `workflow_dispatch`. Therefore the full run has not been started from this session. Start **Actions → UI-аудит → Run workflow → branch UI-frontend → mode full** on the latest branch HEAD. Review d360/d390/d430 counts, axe findings, overflow, tap targets, and P5 diagnostic results before accepting the stage.


## Run #51527916934 review and follow-up — 2026-12-24

- Full workflow completed on the then-current `UI-frontend` HEAD `81fa82fecbbc77dd03d55d93fe7dcb8d1f3f10bd`. The run recorded 376 screenshots: 198 at 1440×900, 16 at 1024×768, 130 at 390×844, 16 at 360×800, and 16 at 430×932. No overflow, small-target, or small-text findings were recorded by the current scanner. The 360/430 samples remain a targeted key-screen matrix, not every route/state.
- axe reported `color-contrast` in four snapshots (11 affected nodes), plus `landmark-one-main` and `page-has-heading-one` in 12 snapshots each. The 12 landmark/heading cases coincide with modal/menu/validation states; they are not to be “fixed” by inserting dummy landmarks or headings. Manual accessibility-tree and focus review is still required before closure.
- P5 remains blocked by the backend/test fixture: invoice creation/listing receives 403 because no active Workspace is selected; TOTP secret is unavailable. No frontend suppression of 403 or fake payment result is permitted.
- Follow-up contrast correction: changed only error/status text color utilities from `text-destructive` to `text-critical-text` in STT, CRM, Avito, VK, Mail, and Telegram settings cards/tabs. Destructive buttons, borders, and backgrounds were not changed. This targets the remaining error text contrast issue; a fresh axe run is required to verify the four previous snapshots are clean.
- No backend/API/DB/CORE/W-4 files changed. No PR created or merged.


### Context review of the 12 landmark/heading snapshots

The 12 snapshots are exactly six modal validation/menu states in both light and dark themes: CRM lead creation, document creation, training creation, task creation, the shell “Create” dropdown, and the profile menu. The state manifest marks each as `modal: true`; axe reports `html` as the failing sample while the snapshot metadata still records `h1: 1`. The active focus order is inside the open dialog/menu. This is consistent with the background document being isolated from the accessibility tree while a modal surface is open, not with a missing page-level `main` or `h1` in the underlying route. Do not add dummy landmarks/headings or weaken dialog semantics. Keep these 12 findings documented as modal-context scanner false positives pending a dedicated axe scan that excludes background page-level rules while preserving dialog/menu checks and a manual screen-reader/focus check.

### Pre-rerun readiness

- Error-text contrast utilities have been updated in the six integration/settings components listed above; no destructive control, border, or background styling was changed.
- The 12 landmark/heading results have been reconciled against the machine-readable state manifests and classified as modal-context false positives; no unsafe ARIA workaround was applied.
- Responsive coverage from Run #51527916934 is 130 snapshots at 390 px, plus 16 each at 360 px and 430 px. The scanner recorded zero small-target and zero overflow findings across the run. The two extra viewport sizes remain targeted key-screen coverage.
- Stage D is ready for a fresh full workflow run on the new HEAD. This session does not expose a GitHub workflow-dispatch action, so the owner must start Actions → UI-аудит → branch `UI-frontend` → mode `full`. The fresh run must confirm that `color-contrast` is cleared and retain the same responsive matrix. P5 remains an explicitly tracked backend/test-fixture blocker, not a UI acceptance failure that can be hidden in the frontend.


## Full responsive audit review — Run #51535248840 — 2026-12-24

- **Run:** [#51535248840](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51535248840), workflow dispatch, mode `full`, branch `UI-frontend`.
- **Tested commit:** `896271ee9985be285ebf4cdb677365dfa8546011` (the expected HEAD for this run). Workflow conclusion: **SUCCESS**; build and all workflow steps completed. This confirms the build/audit pipeline ran to completion, not that every scenario passed or that the product is WCAG-certified.
- **Responsive coverage:** 376 successful snapshots — 198 at 1440×900, 16 at 1024×768, 130 at 390×844, 16 at 360×800, and 16 at 430×932; 193 light-theme and 183 dark-theme snapshots.
- **Automated geometry checks:** zero overflow findings, zero small-target findings, and zero small-text findings across the 376-row manifest.
- **Contrast:** no `color-contrast` findings in this run. The previously reported contrast issue is therefore cleared by this automated run for the captured states.
- **Remaining axe output:** 12 snapshot rows, each reporting `landmark-one-main` and `page-has-heading-one` (Moderate), in six modal/validation contexts in both themes: CRM lead validation, Docs validation, Training validation, Tasks validation, shell Create dropdown, and profile dropdown. These are consistent with the previously reviewed Radix modal/menu isolation contexts. Do not add dummy page landmarks/headings or weaken dialog semantics. Keep them as context-qualified scanner findings pending a dedicated accessibility-tree and manual keyboard/screen-reader verification; do not claim formal WCAG conformance.
- **P5 functional checks:** 3 passed / 5 failed. Billing invoice create/list and related payment scenarios are blocked by HTTP 403 because the test account has no active Workspace; dependent payment steps cannot proceed without an invoice/token. First-run onboarding returned 503 in the test environment. TOTP setup/login could not complete because the required secret was not available. These are environment/backend prerequisites, not reasons to suppress errors or simulate success in the UI.
- **P1 environment limitation:** employee-card coverage in environment B remains a known fixture/data limitation from earlier runs; workflow-step success alone does not establish that every P1 scenario was functionally exercised.
- **Artifacts:** main artifact ID `17748950981`; phase artifacts P1a `17746937832`, P1b `17746439730`, P2 `17748631048`, P3 `17748236979`, P4 `17749200479`, P5 `17747974098`. The main ZIP contains manifests, state JSON, findings, coverage, and PDF index; it does not contain PNG screenshots.
- **Stage A/B:** the implemented fixes are supported by the successful build and the run's responsive/geometry evidence. The 44×44 widget rating controls are only a targeted subset of the external audit's full touch-target inventory. Remaining visual UX items and manual keyboard/screen-reader checks are still open.
- **Stage C:** blocked pending a reliable backend contract that distinguishes “no active Workspace” from authorization and other failures. No generic 403 suppression or fabricated empty state was introduced.
- **Stage D:** full automated run completed; automated responsive/geometry checks are clean and contrast findings are absent. Accessibility-context findings and manual checks remain open, while P5 remains blocked by test-environment/backend prerequisites. **Stage D is not fully accepted/closed.**
- **Scope and Git state:** no backend/API/DB/CORE/W-4 changes; no PR created; no merge performed. Branch remains isolated as `UI-frontend`.



## Accessibility and responsive follow-up — 2026-12-24

- **Overlay axe review:** the earlier 12 findings remain recorded; they are not filtered out or called clean. The capture manifest now records whether each scan ran on a normal page, modal dialog, or dropdown menu, and whether the only findings in an overlay context were the page-level `landmark-one-main` / `page-has-heading-one` rules. Full axe output remains in the manifest. The audit now also requests WCAG 2.2 A/AA tags.
- **Keyboard regression coverage added to `web/e2e/a11y.check.mjs`:** all four create dialogs (CRM, Docs, Training, Tasks) are checked for modal semantics, accessible title and description, initial focus, Tab/Shift+Tab containment, Escape closure, and trigger focus restoration. The open dialogs and both shell menus are scanned with axe; any overlay finding other than the two previously observed page-level rules fails the regression. Dialog scrim coverage is also asserted.
- **Page keyboard coverage added:** first-Tab skip-link visibility and Enter-to-main behavior; focus/name of the Analytics horizontal table region and ArrowRight scrolling when overflow exists; focus/name/tabIndex of the Agents trace region when demo trace rows exist. Missing trace fixture is reported as SKIP, not as a pass. The dialog conversation context panel is checked for section headings and a labelled status selector; the channel-status popover is checked for a named dialog, text-backed status rows, Escape closure, and trigger focus restoration.
- **Touch-target inventory expanded:** each screenshot now records visible interactive target count, every target below 44px (first 25 samples), and exact count. Inert/aria-hidden background controls are excluded. The 44px metric is advisory, not represented as a universal WCAG 2.2 AA requirement; the strict under-24px metric remains separate. `audit-post.py` exports these fields to `manifest.csv` and summarizes coverage.
- **Mobile safe area:** enabled `viewport-fit=cover`; the fixed bottom tabbar now includes `env(safe-area-inset-bottom)`, and the main content bottom padding grows by the same inset. The mobile E2E assertion checks tabbar size, five navigation targets, viewport fit, and content padding.
- **Additional touch and UX adjustments:** CRM view selectors, chat status selector, channel-status trigger, and dialog close control are enlarged on mobile. Conversation bubbles now show explicit author labels (“Клиент”, “ИИ”, “Менеджер”) in addition to their existing distinct visual treatments.
- **Workflow integration:** the full `UI-аудит` workflow now runs `npm run e2e:a11y` after P5, using a short-lived TAC test keyring created with restrictive permissions and removed in an `always()` cleanup step. This makes the new keyboard/overlay/mobile checks part of the next full run.
- **Validation performed in this session:** JavaScript syntax checks passed for the newly added keyboard-test and scanner fragments; Python AST parsing passed for the added audit-post reporting block; the workflow YAML fragment parsed; the TAC keyring shell fragment passed `bash -n`, and an execution check confirmed the ephemeral keyring schema, 0600 permissions, and exported environment variables. These are targeted fragment/infrastructure checks only. The repository build, full TypeScript/lint/unit/e2e suite, browser execution, and complete responsive workflow have **not** been run from this session because there is no checked-out project/dependency environment here and the connected GitHub integration exposes workflow-run reads/retries but not workflow dispatch.
- **Still required:** manually start **Actions → UI-аудит → Run workflow → branch `UI-frontend` → mode `full`**. Confirm the new keyboard/a11y E2E step, build, responsive snapshots, 44px target inventory, overlay-context axe output, contrast and overflow. A real screen-reader pass (NVDA/VoiceOver) remains manual and is not simulated by Playwright. Do not mark Stage D accepted until these results are reviewed.
- **Scope:** only frontend components, frontend audit scripts, frontend E2E tests, and the dedicated UI audit workflow changed. No backend/API/DB/CORE/W-4 files changed. No PR was created and no merge was performed.


### Дополнение: устранение сбоя старта a11y E2E (2026-12-24)
- Причина, установленная по коду: процессы `next start` могли оставлять дочерний `next-server` после завершения CLI; ожидание освобождения порта не завершалось ошибкой при занятом порте, а E2E harness скрывал диагностику запуска.
- В `web/scripts/audit-screens.mjs` и `web/e2e/lib/harness.mjs` запуск выполняется в отдельной process group (на POSIX), остановка завершает всю группу; добавлена проверка преждевременного выхода и строгая проверка освобождения порта.
- Все E2E-наборы, использующие общий harness, а также самостоятельные `shell.check.mjs` и `clean-start.check.mjs` переведены на общую остановку process group.
- `a11y.check.mjs` использует общий helper; startup errors теперь сообщают нормализованный код причины, не раскрывая сырые логи.
- Изменения только в E2E/audit harness; продуктовый UI, backend, API, DB, CORE и W-4 не менялись.
- **Проверка GitHub Actions ещё требуется:** запустить полный UI-аудит на актуальном HEAD `UI-frontend`. До успешного выполнения браузерного шага исправление считается внесённым, но не подтверждённым runtime.

- Follow-up по run #756 (`51562249172`, HEAD `51f39b5c8aafe533bd2f33a73410ac93d602269a`): P1a остановился на проверке освобождения порта с `ECONNRESET`; сборка прошла, P1a assertions и последующие фазы не запускались. Это показало, что во время завершения старого listener возможен временный TCP reset. Обе проверки порта теперь повторяют probe при `ECONNRESET` и продолжают считать порт занятым; при `ECONNREFUSED` считают его свободным, а при истечении таймаута завершаются с явной ошибкой. Runtime-подтверждение этой корректировки требуется отдельным полным запуском.

### 2026-12-24 — run #51563664761: a11y server startup failure

- Tested branch: `UI-frontend`; tested HEAD: `e6b7b56279b77c93fb81717b8fed53cff81e919a` (matched branch HEAD at inspection).
- Full build and audit phases P1a–P5 completed as workflow steps; post-processing and artifact upload also completed.
- The dedicated `npm run e2e:a11y` step failed before any accessibility assertions: `Next.js завершился до readiness probe (exit:code=1:signal=none)`.
- The shared E2E harness previously used `stdio: "ignore"`, so the actual Next.js startup error was hidden. This run does not establish an accessibility regression or a pass.
- Narrow diagnostic patch on 2026-12-24: `web/e2e/lib/harness.mjs` now captures bounded stdout/stderr from the spawned Next.js process and includes the tail in the early-exit error. No server/API/DB behavior changed.
- Next action: rerun the full UI audit on the updated `UI-frontend` HEAD; inspect the captured Next.js startup output before making any further runtime change.
- Run artifact: `ui-audit-51563664761` (376 valid snapshots; 183 theme pairs). Artifact link: https://github.com/avsuglobov/Var3-Qwen/actions/runs/51563664761/artifacts/17761220199


### Run #51578505838 — исправление fixture для a11y E2E (2026-12-24)

- Ошибка: шаг `npm run e2e:a11y` завершился на `api/data/demo → 503` до запуска браузерных assertions.
- Причина по коду подтверждена: `a11y.check.mjs` вызывал защищённый `POST /api/data/demo` через `apiReset()` без admin session cookie и без подготовки активного Tenant/Workspace. Endpoint штатно проходит через `guardTenantApi(req, "admin")`; обходить или ослаблять эту проверку нельзя.
- Исправление в тестовом слое: добавлен `web/e2e/lib/audit-fixture.mjs`. Он очищает только изолированное audit PostgreSQL и локальное `.data` состояние перед стартом тестового Next.js, создаёт admin bootstrap session, создаёт disposable Tenant mapping и membership, выдаёт отдельный fixture-only platform-operator grant с append-only control-plane audit entries, переключает Workspace с admin cookie и вызывает demo seed с тем же cookie.
- `web/e2e/a11y.check.mjs` теперь подготавливает fixture до старта локального сервера и не вызывает общий unauthenticated `apiReset()`. Для этого набора `BASE_URL` явно запрещён: он работает только с локальным сервером и изолированным PostgreSQL service, чтобы исключить случайное изменение внешней/production базы. Проверка наличия PostgreSQL и схемы выполняется до очистки `.data`.
- Изменены только E2E fixture и a11y test harness. Backend/API/security guard, DB schema/migrations, production data, CORE/W-4 и UI runtime behavior не менялись.
- Ограничение проверки: GitHub connector не предоставляет локальный checkout/dependency runtime и workflow_dispatch. Требуется новый полный запуск **Actions → UI-аудит → branch UI-frontend → mode full**. До него исправление является внесённым, но runtime не подтверждён; keyboard/axe assertions ещё не имеют нового результата.
- Сохранён актуальный HEAD пользователя на момент работы: исходный HEAD `cbeb33bc96c1ede6a37af32a799c5cf326b8f9c6` (включая его TAC key ID commit). PR не создан, merge не выполнялся, `main` не изменялась.


### Run #51596033374 — разделение проверки командной палитры (2026-12-24)

- Tested HEAD: `6afa7085bd86bc673cf0aebcf6a215e6cf0ca5c3`.
- Ошибка `npm run e2e:a11y`: ожидание видимого `[role="dialog"]` завершилось таймаутом 30 секунд.
- Точная точка: overlay-проверка командной палитры на `/overview`, сразу после `page.keyboard.press("Control+k")`; тест ещё не дошёл до проверок меню темы, drawer и create-dialog.
- Исходный сценарий смешивал две независимые проверки: открытие самого Dialog и работу глобального keyboard shortcut. По одному таймауту нельзя было определить, какая из них не сработала.
- Исправление в `web/e2e/a11y.check.mjs`: сначала палитра открывается видимым триггером в Topbar и проверяется axe; после закрытия отдельным assertion проверяется `Ctrl+K` с фокусом страницы. Для shortcut используется короткое целевое ожидание 5 секунд и явный результат проверки, вместо общего 30-секундного падения.
- Это уточнение диагностики, а не заявление о подтверждённой работоспособности shortcut. Новый полный Actions run обязателен; если shortcut assertion не пройдёт, следующий лог локализует уже конкретную клавиатурную регрессию.
- Commit: `7c59194864d364b97da8e12c2d12218218036ae9`. Изменён только UI E2E test; продуктовый компонент, backend/API/DB/CORE/W-4 не затронуты. PR не создан, merge не выполнялся.


### Run #51603468604 — исправление locator командной палитры (2026-12-24)

- Tested branch HEAD: `eac08a8a04a2209248495518a96da3bfdb32df5e`.
- Axe: 18 маршрутов × 2 темы, нарушений не обнаружено.
- Full audit P1a–P5 завершился на уровне workflow steps; E2E accessibility step упал до overlay assertions.
- Ошибка: ожидание видимости `header button[aria-label*="открыть палитру команд"]` (30 секунд).
- В Topbar trigger — нативный `button` с динамическим `aria-label`, содержащим локализованный текст поиска и suffix, плюс `kbd[data-key]`. Проверка по локализованной подстроке оказалась хрупкой.
- Исправлено: trigger выбирается по структурному признаку `header button:has(kbd[data-key])`, затем отдельно проверяется, что фактическое accessible name содержит «палитру команд». Это сохраняет accessibility assertion и убирает зависимость поиска элемента от локализованного CSS substring.
- Commit: `4ea436205179bb3864047111aabdc134ef741ffe`. Изменён только UI E2E тест; продуктовый компонент и backend/API/DB/CORE/W-4 не затронуты. Требуется новый Actions run для runtime подтверждения.


### Run #51691141820 — исправление сессионной фикстуры a11y E2E (2026-12-25)

- Tested branch: `UI-frontend`; tested HEAD: `416e7cf35363addaead390f37a038d31784cf977`.
- Full build and audit phases P1a–P5 completed as workflow steps; axe reported zero violations on 18 routes × 2 themes, but this was a false-positive coverage condition: the standalone Playwright browser had no authenticated session and scanned the AuthGate login screen.
- Confirmed root cause: `provisionA11yTenant()` bootstrapped an admin session and provisioned an active Workspace, but discarded the session cookie and did not transfer it to the independent Playwright browser context. `AuthGate` correctly withheld the application shell, so the Command Palette trigger did not exist.
- Fix: the fixture now returns the bootstrap/session and workspace-switch cookies; the browser context installs them before navigation. The E2E suite explicitly fails early if `[data-testid="auth-gate"]` is present, preventing future scans of the login screen from being reported as application accessibility coverage. The Command Palette trigger now has a dedicated stable test ID, separate from its accessible-name assertion.
- Scope: isolated E2E fixture, UI E2E selector, and a test-only identifier on the existing Topbar button. No auth behavior, backend/API, DB schema, security guard, CORE, or W-4 changes. No PR or merge; `main` remains untouched.
- The fixture-session preflight now runs before the first axe scan and requires both the absence of `[data-testid="auth-gate"]` and visibility of the real Command Palette trigger. This prevents a login-page scan from being counted as application accessibility coverage.
- Fix commits: `d144bf8f9120f68131f69b03194ade01e55e6bd0` (fixture cookie propagation), `7c952ee0fc8e6a365a5e5b0f38c19bb1084efecc` (stable Topbar test ID), `7fe797eea2a25118792748b9eb3ef0fc58c065b7` and `48c6db70bba2fef47686c8c39325a2a06cb1f6ee` (authenticated browser and fail-fast assertions), `fc47de06329bba6bbd4c56ce725acc2bdb93689f` (deduplicate rotated cookies).
- Runtime confirmation is pending a fresh full Actions run on the updated `UI-frontend` HEAD. The GitHub Actions run in this session cannot be dispatched by the connected integration.


### Run #51696770197 — corrections for chat and create-dialog keyboard checks (2026-12-25)

- **Chat E2E root cause:** the `/dialogs` view can render multiple ChatThread instances for responsive layouts. The previous global `[data-testid="chat-msg"]` locator matched four elements; `waitForSelector` waited on the first match, which was not guaranteed to be visible. The test now scopes to visible `[data-testid="chat-thread"]` containers and visible messages within them, then validates author labels only in the rendered conversation.
- **Create-dialog semantics:** the four controlled create dialogs are now explicitly configured with Radix `modal={true}`. The E2E assertion remains strict: `aria-modal="true"` must be present, alongside accessible title/description, initial focus, and visible scrim. This is not a suppressed or weakened assertion.
- **Focus restoration:** these dialogs are opened by external page buttons rather than Radix `DialogTrigger`, so Radix cannot infer the original trigger for automatic focus restoration. The shared `DialogContent` now captures the active element at open autofocus and restores focus to that connected element on close, unless a caller explicitly prevents the close-autofocus event.
- **Escape behavior:** the existing E2E test still waits for the dialog to become hidden after Escape and then checks that focus is on the original trigger. No Escape assertion was removed.
- **P5 billing/TOTP:** run #51696770197 recorded invoice create/list HTTP 403 because no active Workspace was available in that P5 test session. The dependent payment transitions consequently lacked invoice/token data; they are not independent payment UI failures. TOTP secret acquisition remains a separate fixture prerequisite. No authorization guard, tenant isolation, billing endpoint, or security behavior was changed to force these scenarios to pass. These P5 items remain blocked pending a valid isolated test fixture/session and secret provisioning.
- **Validation boundary:** changes are committed to `UI-frontend` only. This session has no checked-out dependency/browser runtime, so JavaScript/TypeScript build and Playwright runtime results are not claimed. A new full GitHub Actions run is required. Manual NVDA/VoiceOver verification remains outstanding.
- **Scope:** frontend E2E selector, shared UI Dialog focus handling, and four create-dialog modal declarations; audit plan documentation. No backend/API/DB/CORE/W-4 or security-guard changes. No PR, merge, or rebase.


### P5 fixture follow-up — active Workspace preflight (2026-12-25)

- Source review of run #51696770197 traced the billing 403 to a gap in `adminSession(page)`: `GET /api/workspaces` returns `activeWorkspaceId: null` for a valid session that has not selected a Workspace, but the fixture only attempted a switch when the value was the literal `"default"`. A null active Workspace therefore bypassed the switch and subsequent billing calls correctly returned 403.
- Corrected only the audit browser fixture: when the active Workspace is missing or is the legacy default, select the first Workspace returned by the tenant-bounded discovery API. If no approved Workspace is available, fail the fixture immediately with a clear setup error instead of proceeding into billing and producing dependent invoice/token failures. The protected billing API and tenant guards remain unchanged.
- The three payment-transition failures remain downstream of invoice creation and are expected to disappear only if the fixture successfully selects a valid Workspace and invoice creation then succeeds. This has not yet been runtime-verified.
- TOTP secret acquisition is a separate P5 issue. The TOTP endpoint is session-scoped rather than Workspace-scoped; the current evidence does not establish why the setup secret was absent. Keep it open and capture the UI/API error in a new run rather than assuming it shares the Workspace cause.

- Added P5 TOTP diagnostics without recording the generated secret: the audit captures only POST response status and non-secret error message, plus up to three visible alert messages when the secret is not rendered. This distinguishes a missing click/request, an API rejection, and a UI rendering failure on the next run; it does not weaken the TOTP checks.


## Mandatory W-4 freshness check — standing UI rule

Before every UI planning, implementation, review, audit, or release task that can depend on SaaS functionality, fetch the current `saas/w4-product-foundation` HEAD and inspect changes since the last recorded source SHA. Review changed/added/removed files, explicit `[ДЛЯ РОЛИ UI]` handoffs, API/schema/permission/response changes, relevant PR #127 comments and CI for the exact HEAD. Compare findings with [the W-4 → UI handoff register](UI_W4_HANDOFF_REGISTER.md), update its source SHA/date and UI work states, and record even a “no UI impact” result.

Do not treat a Draft/unmerged W-4 branch as an available contract for `UI-frontend`: before backend-dependent integration, verify the required contract is present in `main` or another explicitly authorized integration target. Keep UI code on `UI-frontend`; do not modify the W-4 branch or change PR #127 state without explicit owner approval. Re-check affected contracts if W-4 changes during an active UI task. This is mandatory for every future UI task, not a one-time check.

## Combined Stage B + Stage C implementation — 2026-12-25

**Implementation branch:** `UI-frontend`  
**W-4 source checked before this work:** `5e508720bd8c40ff50dcd99637d56a2c327df472`; rechecked during the active task at `069971fa10d5e88c1a91da507392b8e124b48069` (PR #127 remains Draft/unmerged).

### Stage B — mobile accessibility and responsive UX

- Raised the mobile topbar menu trigger and notification-bell trigger to explicit 44×44 CSS px minimum hit areas on mobile; desktop sizing remains compact.
- Set an explicit 44 px minimum height for each mobile tabbar link/action. The bar retains its safe-area-aware 56 px layout and the app shell retains bottom content padding.
- Enabled horizontal touch panning on the CRM Kanban scroll region and added an explicit horizontal-scroll instruction alongside the existing keyboard alternative.
- Existing dialog scrim/focus handling, responsive conversation detail sheet and safe-area layout were reviewed and retained; no blanket redesign or theme-token changes were made.
- **Not yet accepted:** complete 390/768/1440 light/dark responsive screenshot matrix, full 49-target inventory, contrast re-scan and manual device/screen-reader checks. These require a fresh responsive audit and manual verification.

### Stage C — Workspace selection and after-login behavior

- Reworked `WorkspaceSwitcher` to represent loading, discovery failure, explicit selection-required, selected and stale-selection states using the server response.
- When the server returns one or more Tenant Workspaces but `activeWorkspaceId` is null, the UI now shows “Выберите Workspace” and does not silently select the first Workspace or the legacy `default`.
- Switching now displays the server's error message (including authorization/service failures) or a network error; the page reload occurs only after the server confirms success.
- A stale active Workspace is surfaced instead of silently falling back. Collapsed navigation now opens an accessible selection dialog instead of silently switching to the first row.
- Removed the unsupported “Создать компанию” action from this selector: the current `POST /api/workspaces` deliberately returns `409 tenant_provisioning_unavailable`; the UI must not offer an action known to fail.
- Added pure state-resolution tests for no-active-with-available-rows, valid active selection, stale active ID and empty discovery/legacy compatibility.

### Contract limitation — no unsafe global Workspace gate

The current `GET /api/workspaces` response provides `workspaces` and nullable `activeWorkspaceId`, but an empty list plus null active ID does not distinguish a legacy/default session from a Tenant that has no approved Workspace yet. Therefore this UI change only asks for an explicit selection when the server actually returns available Tenant Workspaces. It does **not** globally block the authenticated application, reinterpret a generic 401/403, or claim that a missing Tenant Workspace is confirmed when the API does not provide that distinction. A dedicated structured lifecycle state is still required for a full post-login onboarding gate.

### Validation status

- Added `web/tests/workspace-selection.test.ts`; test execution is pending.
- Implementation commit: `fbb740cc05b23cd749b9d1c5f3583851038a50a9`.
- No build, typecheck, unit test, Playwright, or responsive screenshot run is claimed from this commit. No GitHub Actions run was associated with this pushed SHA at the time of review; a fresh UI audit/CI run is required.
- No backend/API/DB/CORE/security guard/W-4 files changed. No W-4 branch, PR #127 state, or `main` was changed. No PR was opened or merged.



## Full UI audit acceptance — Run #51763294988 — 2026-12-25

- Full mode workflow [#51763294988](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51763294988) completed **SUCCESS** on `UI-frontend` HEAD `5050e45eab039ec781b88089bb0388fc4f1c903b`.
- Production build and audit phases P1a–P5 all passed: 4/4, 4/4, 2/2, 1/1, 2/2 and 4/4 respectively; zero phase failures.
- axe WCAG 2.1 A/AA reported zero violations across 18 routes × 2 themes. Overlay checks, dialog semantics/focus/Escape restoration, keyboard/menu regressions and mobile safe-area checks passed.
- Responsive screenshot runner exercised desktop, tablet and mobile viewport variants, including d360/d390/d430, d768/d1024 and d1440. The exact run evidence and all seven artifact links are in [UI_AUDIT_RUN_51763294988.md](UI_AUDIT_RUN_51763294988.md).
- This closes the automated full UI audit for the tested commit; it is not formal WCAG certification and does not replace manual VoiceOver/physical-device review.
- Important distinction: this was the full **UI audit workflow**, not a separate repository-wide CI workflow. The workflow did not establish that the standalone `web/tests/workspace-selection.test.ts` unit test was run.
- Stage B/C implementation remains as described above. No backend-dependent onboarding contract was invented; the empty-list/null-active Workspace ambiguity remains open. Manual device/screen-reader checks and independent execution of the new workspace-selection unit test remain outstanding.
- W-4 was rechecked at `069971fa10d5e88c1a91da507392b8e124b48069`; PR #127 remained Draft/unmerged and no new UI contract became available.


## Stage B/C final verification status — 2026-12-25

- Final verification record: [UI_STAGE_BC_FINAL_STATUS_20261225.md](UI_STAGE_BC_FINAL_STATUS_20261225.md).
- Stage B/C implementation remains present. Full automated UI workflow #51763294988 passed on tested code ancestor `5050e45eab039ec781b88089bb0388fc4f1c903b`; current branch HEAD before this documentation update was `f6fd191a9a7703a7db6cd8a2926050cc52930b5d`.
- Responsive viewport runner and keyboard/dialog/menu/mobile accessibility E2E passed; axe reported zero WCAG 2.1 A/AA violations on 18 routes × 2 themes. Physical-device and VoiceOver/NVDA manual checks remain outstanding.
- `web/tests/workspace-selection.test.ts` contains four cases and `web/package.json` defines `npm test` (Vitest), but the standalone test was not run or confirmed by the full UI audit. The connected GitHub integration in this session exposes read operations but no workflow dispatch/command execution; no PASS is claimed.
- Stage C remains contract-limited: empty Workspace discovery plus null active ID cannot distinguish legacy/default from Tenant-without-Workspace. No generic auth error is reinterpreted and no global gate was added.
- W-4 PR #127 was rechecked at HEAD `ba52d129913061d9e43e71ec50696ff1d46667c4`, still Draft/unmerged. The 21-commit delta from `069971fa10d5e88c1a91da507392b8e124b48069` adds TC-W4-002 integrity work and docs/tests, but no frontend/API/UI contract change. See the final status report for details.
- **Disposition:** implementation complete; automated UI audit accepted; Stage B/C not fully closed until the standalone unit test, manual device/screen-reader review, and structured backend Workspace lifecycle state are addressed.
