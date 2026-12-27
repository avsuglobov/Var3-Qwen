# DESIGN-UI-002-003-READINESS-20261227 — обновлённая подготовка и browser acceptance

- **Дата:** 2026-12-27
- **Роль:** DESIGN — Frontend Architecture, SaaS UX, Browser E2E, Accessibility
- **Тип:** read-only preparation / implementation-ready handoff
- **Статус:** READY FOR COORDINATOR REVIEW; implementation NOT AUTHORIZED
- **Репозиторий:** `avsuglobov/Var3-Qwen`
- **Стартовый live Coordination HEAD:** `a9441b3833df1cd535d2c5393a59860e6f1371cd`
- **Стартовый live main HEAD:** `a31262264c97db5b0fa04ea3b80563a5a239b660`
- **Сравнение main...Coordination:** diverged; Coordination ahead 172 / behind 1131; merge base `749a4048ad5149a409767a757aa6336c1cc1f78`
- **Preparation ref из LIVE_BRANCH_REGISTRY:** `design/UI-002-003-preparation` @ `a31262264c97db5b0fa04ea3b80563a5a239b660`; совпадает с main и не является implementation branch/разрешением. В этой задаче ref не использовался.
- **PR #136:** OPEN / NOT MERGED; head `8127d799c07514acc0fac86b9ddf433fc116a1ef`; не изменялся.

## 1. Итог для владельца

UI-002 и UI-003 остаются двумя ограниченными frontend-задачами P1. Они не требуют изменения API/CORE и могут быть реализованы отдельно после явного owner approval. Текущий App Shell сохраняем: нет доказательств, оправдывающих его переписывание.

**Рекомендация:** сначала выполнить UI-002 как узкий keyboard/focus fix, затем UI-003 как diagnostic-first font/contrast fix. Не объединять их в одну большую визуальную переработку. В UI-003 сначала определить фактический проблемный DOM-узел и только затем выбирать CSS/component fix.

Текущая подготовка не является implementation authorization. По LIVE_BRANCH_REGISTRY новую task branch можно создавать только по отдельному owner approval от точного live main SHA. Ветка подготовки не становится рабочей веткой реализации.

## 2. Обязательная сверка и актуальность

Прочитаны на live Coordination HEAD `a9441b3833df1cd535d2c5393a59860e6f1371cd`:
- `docs/coordination/LIVE_BRANCH_REGISTRY.md`
- `docs/coordination/AGENT_MANDATORY_GATE.md`
- `docs/coordination/MASTER_DEVELOPMENT_ROADMAP.md`
- `docs/coordination/PROJECT_NEXT_STEPS.md`
- `docs/coordination/BLOCKERS.md`
- `docs/coordination/README.md`
- `docs/coordination/WORKSTREAMS.md`
- `docs/coordination/HANDOFF_REGISTER.md`
- `docs/coordination/DECISIONS.md`
- `docs/coordination/BRANCH_SYNC_MATRIX.md`
- `docs/coordination/INTEGRATION_STATUS.md`
- `docs/coordination/INTEGRATION_CONTRACTS.md`
- `docs/coordination/BASELINE.md`
- `docs/coordination/MIGRATION_REGISTER.md`
- назначенные DESIGN/CORE handoffs, перечисленные ниже.

Ключевые актуальные правила:
1. `main` — единственная продуктовая база; `Coordination` — документы/handoffs/governance only.
2. CORE и DESIGN — роли, а не постоянные продуктовые ветки.
3. Task branch создаётся только под отдельный bounded Task ID и explicit owner approval, от проверенного live main.
4. Агент создаёт отдельный handoff в inbox; сводные реестры Coordination не редактирует.
5. Никаких merge/rebase/cherry-pick, main changes, PR #136 changes, migration/deployment или shared DB actions без отдельного разрешения.
6. CI/static checks не равны authenticated browser acceptance.
7. Destructive UI fixture остаётся DO NOT RUN до отдельного redesign и safety approval. Узкое разрешение на локальную disposable CORE fixture не переносится на UI fixture.

Roadmap/Next Steps ставят в приоритет P0 security/auth/tenant/storage/API gates и authenticated acceptance. UI-002/UI-003 указаны как ограниченные P1 frontend defects, которые можно подготовить отдельно; их исправление не снимает SaaS NO-GO и не смягчает P0 Tenant-isolation blockers.

## 3. Сверка исходного кода и source evidence

Точные файлы ниже повторно получены из `main@a31262264c97db5b0fa04ea3b80563a5a239b660`; SHA совпали с предыдущей подготовкой:

| Файл | Blob SHA | Роль |
|---|---|---|
| `web/components/layout/app-shell.tsx` | `e1d1c98c461539e09bd85e1f34f3a2a06f1d304c` | Skip link перед sidebar/topbar; target `main#main`, `tabIndex={-1}`. |
| `web/styles/globals.css` | `d02e9ecdc4d54f33e4108c1e5b0cfd4a692781d6` | Skip-link positioning, focus-visible tokens, темы, @font-face и unicode ranges. |
| `web/e2e/shell.check.mjs` | `915abe01d7fe45b279822b76e734640d8289b1be` | Shell keyboard/focus/font/reduced-motion browser checks. |
| `web/e2e/dialogs.check.mjs` | `9d2995de6b53f65a19848a8ec1665ff93044fce0` | Dialog page, responsive/theme/contrast checks. |
| `web/e2e/lib/contrast-probe.mjs` | `74128dc60356cef58f399581b9ae535dcd02ccaa` | WCAG contrast probe; недостаточная идентификация DOM target/opacity. |
| `web/components/ui/dialog.tsx` | `fa7c7c7069c6aa77a70bc8277561d8ab661d1327` | Shared Radix dialog frame; условный кандидат только при подтверждённом source node. |
| `web/public/fonts/source-serif-4-cyrillic.woff2` | `f6b8ceb697df7a95b57e38070f4ba181542b901d` | Cyrillic AppSerif asset. |
| `web/public/fonts/inter-cyrillic.woff2` | `83a6f10f229044962edd49683218d23f903ff32f` | Cyrillic AppSans asset. |
| `web/public/fonts/geist-mono-cyrillic.woff2` | `2fb7832f2fe964004e2bd9e0ecd24d659dce7775` | Cyrillic AppMono asset. |

Source-level observations:
- Skip link markup already precedes sidebar/topbar in the shell. Its target is a real `main#main` landmark with programmatic focusability.
- Global CSS already includes `:focus-visible` outline and a separate `:focus:not(:focus-visible)` reset. Skip link is intended to appear immediately on focus; existing comment explains that animation previously hid it on first Tab.
- AppSerif/AppSans/AppMono already declare separate Latin/Cyrillic faces and unicode ranges. The three local Cyrillic WOFF2 assets exist. Their presence does not itself prove successful browser loading or correct glyph rendering.
- Shell check waits for `document.fonts.ready`, then inspects loaded faces; historical loaded-face inventory and `document.fonts.check(..., Cyrillic sample)` disagreed. This points first to deterministic loading/assertion diagnostics, not an assumed missing font file.
- Contrast probe uses element opacity in its ratio calculation but reports raw computed foreground and an abbreviated class key. Current output cannot unambiguously identify the element/ancestor that caused the failure.
- The generic historical class `transition-ui` does not prove that shared Radix `DialogContent` is the defect source.

## 4. UI-002 — Skip-link and visible keyboard focus

**Priority:** P1. **Scope:** frontend keyboard interaction/accessibility. **API/CORE dependency:** none. **App Shell rewrite:** explicitly out of scope.

### Reproduction scenario (must be run only after implementation is separately approved)
1. Start the app using the repository's approved local E2E procedure and a safe local environment; use a genuinely fresh browser context with no prior focus state or open overlay.
2. Set viewport to 1440×900, navigate directly with hard navigation to `/overview`, wait for document readiness and fonts.
3. Do not click the page. Press Tab once. Capture `document.activeElement`, tag/id/class, accessible name, bounding box, viewport intersection, computed visibility/opacity, `:focus-visible`, outline, outline-offset, box-shadow and screenshot.
4. Press Enter. Verify fragment/target navigation to `#main`, active element becomes `main#main`, and the main landmark is visibly usable.
5. Continue Tab through the first visible interactive controls; record active element and bounds after each key. Repeat reverse navigation with Shift+Tab.
6. Repeat in light and dark theme, plus 375×800 and 768×900. Emulate reduced motion and repeat first-Tab visibility.

### Minimal file scope
1. **Primary:** `web/e2e/shell.check.mjs` — strengthen reproducible browser diagnostics/assertions. Do not weaken existing assertions, replace behavior checks with selector-presence checks, or introduce brittle assumptions about unrelated navigation.
2. **Conditional fix:** `web/styles/globals.css` — only the exact responsible skip-link/focus selector or token after browser reproduction. Preserve focus-visible semantics, theme contrast and reduced-motion behavior.
3. **Conditional markup:** `web/components/layout/app-shell.tsx` — only if the browser trace proves actual DOM order, focusability, target, stacking or clipping defect. Preserve current shell and main landmark.

### Accessibility/browser acceptance
- First Tab from a fresh page focuses the skip link; accessible name is meaningful and localized.
- Focused skip link has non-zero bounds, is not clipped, is fully within viewport and is visually perceivable (not merely present in DOM).
- Enter moves to `main#main`; target receives focus and is reachable by keyboard.
- Tab/Shift+Tab order remains logical; no invisible, inert or offscreen focus stops unexpectedly precede primary controls.
- Focus indicator is clearly visible on skip link, sidebar/topbar links, buttons, inputs and menu triggers in light and dark themes. Validate computed outline/box-shadow and screenshot, not only CSS selector presence.
- Pointer interaction does not leave keyboard-only styling stuck in a misleading state.
- Test viewports: 375×800, 768×900, 1440×900.
- Reduced-motion mode preserves immediate visibility; no transition delays focus feedback.
- No horizontal shell overflow, hydration errors or new console errors.
- Manual keyboard review: Tab, Shift+Tab, Enter; Escape for any opened overlay/drawer. Screen-reader smoke test should verify skip-link name and main landmark where an approved environment is available.

## 5. UI-003 — Cyrillic fonts and dialog contrast

**Priority:** P1. **Scope:** local font loading/rendering and exact dialog text contrast. **API/CORE dependency:** none.

### A. Cyrillic font loading

**Reproduction scenario**
1. In a fresh local browser context, open a page that renders headings, body copy and monospaced/code text in Russian.
2. Capture network requests/responses for the three local Cyrillic font URLs; record status, content type and failures.
3. Explicitly call `document.fonts.load` for each expected family/weight with a real Cyrillic sample containing `А-Я`, `а-я`, `Ёё`, `№`; await each promise and `document.fonts.ready`.
4. Record returned FontFace family/status, `document.fonts.check` result, computed `font-family` for heading/body/mono targets, and screenshots at 100% zoom.
5. Compare Latin and Cyrillic glyph runs for fallback/mixed metrics; repeat light/dark theme. Confirm no external font request.

**Minimal files**
- `web/e2e/shell.check.mjs`: deterministic explicit font loading before inventory assertions; verify expected family and sample glyphs, local successful network responses and computed family. Keep Latin subset checks.
- `web/styles/globals.css`: only if evidence shows incorrect URL, family, weight, unicode-range or fallback order.
- Three WOFF2 assets: do not replace unless response/decoding or visual glyph evidence proves an asset invalid/incomplete.

**Acceptance**
- AppSerif, AppSans and AppMono Cyrillic faces load explicitly for actual sample text.
- Each expected local WOFF2 response succeeds; no fallback to external font service.
- Computed family maps headings/body/monospace to intended family; Latin behavior remains intact.
- Screenshots show `Ёё`, `№`, upper/lower Cyrillic without tofu, missing glyphs, accidental system fallback or visibly inconsistent mixed-run metrics.
- Check normal content in both themes and representative responsive widths.

### B. Dialog contrast

**Reproduction scenario**
1. Open `/dialogs` in a fresh local browser context; set light theme, then dark theme.
2. Open each relevant dialog through its real trigger (not by forcing a component into DOM). Capture screenshot and exact failing text node.
3. For each node record stable DOM path (tag, id, role, data-testid, classes, ancestor chain), accessible name/text sample, computed foreground, composited/effective background, font size/weight, own opacity and ancestor opacity.
4. Calculate contrast from effective rendered colors after opacity/compositing. Record whether text qualifies as large text using rendered size and weight.
5. Probe title, description, body, labels, buttons, helper text, validation/error text, placeholders and disabled states. Distinguish inactive/disabled exceptions from normal informational text; do not silently exclude readable content.
6. Repeat responsive sizes and relevant hover/focus/validation states; keep the exact screenshot and machine-readable result tied to commit SHA.

**Minimal files**
1. **Primary diagnostic:** `web/e2e/lib/contrast-probe.mjs` — add stable element identity, accessible text/name, own/ancestor opacity and effective foreground/background. Keep raw and effective values distinct.
2. **Primary assertion:** `web/e2e/dialogs.check.mjs` — preserve both themes and responsive checks; assert applicable WCAG thresholds and classify text size explicitly.
3. **Conditional CSS/component:** `web/styles/globals.css` or the exact owning component/token after diagnostic identifies the responsible node.
4. **Conditional shared dialog frame:** `web/components/ui/dialog.tsx` only if evidence locates the failing text/background in the shared Radix frame itself. If the failing node is a child, fix the narrow child style instead.
5. **Font binaries:** no change unless direct font evidence justifies it.

**Acceptance**
- Normal text contrast at least 4.5:1; large text at least 3:1, with font-size/weight evidence recorded.
- Effective foreground/background calculation includes element and ancestor opacity and composited backgrounds; raw CSS color alone is not accepted as evidence.
- Both light and dark themes; title, description, body, labels, actions, helper, validation and error text.
- Include normal, hover, keyboard focus, disabled and validation/error states. Document only legitimate WCAG exceptions (for example disabled controls); do not apply exception to ordinary readable content.
- No regression in focus trapping, Escape close, dialog title/description association, scroll behavior, responsive bounds or theme tokens.
- Capture screenshots and structured diagnostics for each failing/passing state, tied to exact tested SHA.

## 6. Shared browser matrix and evidence requirements

For each task, report:
- exact product commit SHA, Playwright/browser version and command;
- local environment and safe fixture identity (no secrets);
- viewport, theme, reduced-motion and relevant interaction state;
- PASS/FAIL/BLOCKED/NOT RUN for every acceptance item;
- screenshots, browser console/network logs and diagnostic output;
- manual keyboard review results where applicable;
- any axe result only if run in an approved safe environment; axe is supplemental and does not replace manual keyboard/visual checks.

Suggested narrow suites after implementation approval and safe local setup:
- `cd web && npm run e2e:shell`
- `cd web && npm run e2e:dialogs`

Do **not** run `web/e2e/a11y.check.mjs` or any destructive fixture as part of this preparation. The audit fixture has destructive/reset behavior and remains DO NOT RUN absent separately approved redesigned fixture and safety authorization. Do not use shared, remote, staging or production DB. Do not invent test Tenant/Workspace/User/Operator identities or bypass auth.

## 7. Historical evidence — not a current acceptance result

Previous audit/run-003 material recorded:
- first-Tab skip-link behavior and visible focus-ring expectation failed;
- Cyrillic loaded-face inventory failed while separate Cyrillic `document.fonts.check` passed;
- dialog contrast was reported as 3.35:1 light and 4.42:1 dark;
- five-suite E2E subset: CRM PASS; API, Overview, Clean-start FAIL; A11y BLOCKED; the complete 19-suite report was 9 PASS / 9 FAIL / 1 BLOCKED.

These are historical findings from earlier browser runs, not newly reproduced in this task and not transferable as a fresh PASS/FAIL on a changed SHA. The old contrast report's generic `transition-ui` key is not enough to assign a responsible component.

## 8. Blockers, dependencies and residual risks

- `P0-UI-002` and `P0-UI-003` remain P1 frontend defects awaiting bounded implementation and browser evidence.
- `P0-UI-CONTRACT`: UI E2E expectations outside these tasks must wait for CORE confirmation of real API contracts. Do not bundle UI-001 expectation changes here.
- `P0-UI-WORKSPACE/AUTH`: Workspace race/AuthGate semantics require CORE confirmation; out of scope.
- `BL-004`: safe authenticated UI audit fixture not approved; do not run destructive UI fixture.
- `BL-019`: full authenticated SaaS UI acceptance remains open and depends on Auth/Session, Tenant fencing, Authorization and durable Storage gates.
- AUDIT-008/AUDIT-009 remain critical Tenant-isolation blockers. UI-002/UI-003 do not mitigate them and do not authorize customer-data use.
- Main CI PASS is not browser/visual/accessibility acceptance.
- Potential risk: a CSS focus token change could regress contrast across both themes; limit any change to evidence-backed selector/token and recheck all focus targets.
- Potential risk: font inventory may report preloaded-but-unused faces inconsistently; explicitly load actual glyph samples rather than changing valid assets speculatively.
- Potential risk: dialog contrast may be caused by child text, overlay, opacity, translucent background or compositing; do not assume shared DialogContent is responsible.

## 9. Action log and non-actions

**Performed**
- Read mandatory Coordination docs and current assigned reports at the exact live Coordination HEAD.
- Verified live Coordination and main refs.
- Re-fetched exact source files from live main and confirmed text-file blob SHAs listed above.
- Reviewed current blocker status and PR #136 state.
- Prepared reproducible scenarios, narrow file scope, accessibility and browser acceptance criteria.

**Not performed**
- No code, CSS, component, font, test, workflow, config or API/backend changes.
- No task branch created or switched to.
- No tests, build, typecheck, lint, Playwright/browser session, screenshot, axe or local DB operation executed.
- No fixture, Tenant, Workspace, User, membership or Platform Operator identity created.
- No branch merge/rebase/cherry-pick, PR edit/merge, main change or deployment.
- No claim of browser acceptance or visual pass.

## 10. Next step

Coordinator/owner reviews this handoff and separately authorizes one bounded task (UI-002 or UI-003) with an explicit Task ID and permission to create its short-lived branch from the then-current live `main`. Start with UI-002 unless the owner chooses otherwise. Before implementation, repeat mandatory gate and SHA preflight; after approval, make only the evidence-backed minimal frontend change and run the narrow suite in a safe local environment.

---
**Final status:** preparation completed; handoff awaits Coordinator review. Implementation and browser acceptance remain NOT RUN / NOT AUTHORIZED.
