# DESIGN-UI-002-003-PREPARATION-20261227 — точная подготовка UI-002 и UI-003

- **Дата:** 2026-12-27
- **Роль:** DESIGN — Frontend Architecture, SaaS UX, Browser E2E, Accessibility
- **Тип:** read-only preparation / implementation handoff
- **Статус:** READY FOR COORDINATOR REVIEW; implementation NOT AUTHORIZED
- **Task branch:** `design/UI-002-003-preparation`
- **Task branch HEAD at start/end of preparation:** `a31262264c97db5b0fa04ea3b80563a5a239b660` (identical to main; no product changes)
- **main HEAD:** `a31262264c97db5b0fa04ea3b80563a5a239b660`
- **Coordination HEAD read before work:** `753f5ce0ca7197aea3bee8b720229ca2523020d5`
- **PR #136:** OPEN / NOT MERGED; head `8127d799c07514acc0fac86b9ddf433fc116a1ef`
- **Owner scope:** prepare UI-002 and UI-003 only; do not change code, tests, workflow, DB, main or PRs.

## 1. Executive decision

UI-002 and UI-003 can be prepared as two bounded frontend-only implementation slices. Neither requires a new API, DTO, database migration, CORE behavior change or change to server authorization.

**Do not begin implementation until the owner separately approves the concrete implementation slice(s).** This report is not that approval.

A key correction to the original defect wording: relevant CSS and font-face declarations already exist on current main. The remaining work is not to blindly rewrite those rules. The browser evidence shows failures, but some existing E2E assertions do not provide enough diagnostic detail to distinguish a product defect from a test setup/measurement defect. The smallest safe implementation therefore begins with reproducing the current behavior and improving the precision of the browser evidence, then changes only the responsible selector/token/component.

The App Shell should be preserved. No broad theme redesign, global contrast-token replacement, font-family replacement or modal rewrite is proposed.

## 2. Mandatory start gate and exact refs

### Live refs checked

| Ref | SHA | Result |
|---|---|---|
| `main` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Product baseline |
| `Coordination` | `753f5ce0ca7197aea3bee8b720229ca2523020d5` | Current coordination baseline read |
| `design/UI-002-003-preparation` | `a31262264c97db5b0fa04ea3b80563a5a239b660` | Exists; identical to main |
| PR #136 head | `8127d799c07514acc0fac86b9ddf433fc116a1ef` | Open, unmerged |

Compare `main...design/UI-002-003-preparation`: identical, 0 ahead / 0 behind, no changed files.

Compare `main...Coordination`: diverged, Coordination 157 ahead / 1131 behind, merge base `749a4048ad5149a409767a757aa6336c1cc1f78d`. Coordination is documentation/governance only and is not a product-code base.

The Coordination branch advanced during the initial inspection. The live HEAD was re-read as `753f5ce0ca7197aea3bee8b720229ca2523020d5`; the mandatory documents below were then fetched from that exact ref before this report was prepared.

### Mandatory documents read from live Coordination

- `docs/coordination/AGENT_MANDATORY_GATE.md`
- `docs/coordination/MASTER_DEVELOPMENT_ROADMAP.md`
- `docs/coordination/PROJECT_NEXT_STEPS.md`
- `docs/coordination/BRANCH_SYNC_MATRIX.md`
- `docs/coordination/README.md`
- `docs/coordination/WORKSTREAMS.md`
- `docs/coordination/HANDOFF_REGISTER.md`
- `docs/coordination/DECISIONS.md`
- `docs/coordination/BLOCKERS.md`
- `docs/coordination/INTEGRATION_STATUS.md`
- `docs/coordination/INTEGRATION_CONTRACTS.md`
- `docs/coordination/BASELINE.md`
- `docs/coordination/MIGRATION_REGISTER.md`

Related handoffs and records reviewed:

- `handoffs/inbox/DESIGN-UI-BASELINE-20261227.md`
- `handoffs/inbox/CORE-P0-REPORT-20261227.md`
- `handoffs/inbox/CORE-UI-010.md`
- `decisions/OWNER-STORAGE-DECISIONS-001.md`
- `docs/audits/DEFECT_REGISTER.md` on main
- PR #136 description and run-003 report/reverification documents.

### Decisions and gates that apply

- `main` is the only product-code source of truth.
- Coordination is the source of tasks, blockers, decisions, contracts and handoffs; do not merge/rebase it into main.
- One bounded task = one short-lived task branch from the verified main = one PR when implementation is separately approved.
- UI must not replace server authorization with hidden controls or client filtering.
- No changes to CORE/API/DB, no destructive fixture, no weakening of tests, no merge and no PR #136 state change.
- UI-002 and UI-003 are listed as P1 preparation candidates in Coordination; implementation is not authorized by their listing.
- AUDIT-008/009 remain Critical/NO-GO. These UI slices do not mitigate or close those backend isolation findings.
- Owner Storage decisions (single app instance, success only after PostgreSQL COMMIT, RF data region) remain unchanged; they are not in the scope of these two visual/accessibility tasks.

## 3. Current CI and audit evidence

On exact main SHA `a31262264c97db5b0fa04ea3b80563a5a239b660`:

- CI run [52049558970](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52049558970): completed, success.
- PG16/PG17 provisioning matrix run [52049558942](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52049558942): completed, success.

These are not browser acceptance for UI-002/UI-003.

PR #136 remains open and unmerged. Its run-003 evidence says the five-suite E2E subset was identical to run-002: CRM PASS; API, Overview and Clean-start FAIL; A11y BLOCKED. The complete 19-suite totals are 9 PASS / 9 FAIL / 1 BLOCKED. This is not a full browser run for UI-002/UI-003, and no new browser run was executed for this preparation.

Historical frontend evidence relevant to these tasks:

- `shell` E2E failed first-Tab skip-link behavior and the expected accent focus-ring color.
- `shell` E2E failed the loaded-Cyrillic-face inventory assertion for AppSerif/AppSans/AppMono, while its separate `document.fonts.check(..., Cyrillic sample)` assertion passed.
- `dialogs` E2E reported contrast ratios 3.35:1 (light) and 4.42:1 (dark), with the reported first class `transition-ui`.
- The old contrast output does not identify a unique DOM node, role, data-testid, own opacity or ancestor opacity. Therefore it is not sufficient evidence to select a global token or a specific modal component for correction.

Do not transfer these historical results to a new SHA without rerunning the relevant browser checks.

## 4. Source files and exact current blobs

All source files below were fetched from `main@a31262264c97db5b0fa04ea3b80563a5a239b660`.

| File | Blob SHA | Why it matters |
|---|---|---|
| `web/components/layout/app-shell.tsx` | `e1d1c98c461539e09bd85e1f34f3a2a06f1d304c` | Skip-link is the first child of the shell root; target is `main#main` with `tabIndex={-1}`. |
| `web/styles/globals.css` | `d02e9ecdc4d54f33e4108c1e5b0cfd4a692781d6` | Font faces, theme tokens, global `:focus-visible`, skip-link positioning. |
| `web/e2e/shell.check.mjs` | `915abe01d7fe45b279822b76e734640d8289b1be` | Existing first-Tab, focus-ring, font-load, reduced-motion and shell checks. |
| `web/e2e/a11y.check.mjs` | `64843fb12cb50640fd746db05257d8a8e10fc54c` | Broader keyboard/axe acceptance; uses a destructive isolated audit fixture. |
| `web/e2e/dialogs.check.mjs` | `9d2995de6b53f65a19848a8ec1665ff93044fce0` | Dialogs route responsive/contrast browser checks in both themes. |
| `web/e2e/lib/contrast-probe.mjs` | `74128dc60356cef58f399581b9ae535dcd02ccaa` | Shared contrast calculation; current diagnostic omits a unique element path and opacity metadata. |
| `web/components/ui/dialog.tsx` | `fa7c7c7069c6aa77a70bc8277561d8ab661d1327` | Shared Radix dialog frame; change only if new evidence identifies this frame or its children as the failing target. |
| `web/public/fonts/source-serif-4-cyrillic.woff2` | `f6b8ceb697df7a95b57e38070f4ba181542b901d` | Cyrillic AppSerif asset exists at current main. |
| `web/public/fonts/inter-cyrillic.woff2` | `83a6f10f229044962edd49683218d23f903ff32f` | Cyrillic AppSans asset exists at current main. |
| `web/public/fonts/geist-mono-cyrillic.woff2` | `2fb7832f2fe964004e2bd9e0ecd24d659dce7775` | Cyrillic AppMono asset exists at current main. |

### Relevant source-level observations

1. `app-shell.tsx` renders `<a href="#main" className="skip-link">` before the sidebar and topbar. The main target is `<main id="main" tabIndex={-1} ...>`.
2. `globals.css` already defines `:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }` and a separate `:focus:not(:focus-visible)` reset.
3. `globals.css` already makes the skip-link appear immediately on `:focus`; the comment explicitly records removal of transition because animated movement hid it during first Tab.
4. AppSerif/AppSans/AppMono each have Latin and Cyrillic `@font-face` declarations with separate `unicode-range` values. CSS references the three Cyrillic files listed above.
5. The shell E2E currently checks loaded font faces after `document.fonts.ready`, then separately calls `document.fonts.check`. The two assertions have disagreed in historical evidence. The loaded-face inventory can be made deterministic by explicitly requesting the Cyrillic faces with `document.fonts.load(..., sample)` before asserting; do not replace font assets merely to satisfy the old assertion.
6. The contrast probe computes a ratio using the element's own opacity, but its diagnostic key records the unmodified computed text color and only the first class token. This can make the report look contradictory and does not identify the actual element. Extend the diagnostic output before selecting a CSS fix.
7. `dialogs.check.mjs` probes the rendered `/dialogs` page in light and dark themes. The historical `transition-ui` class is generic and does not prove that the shared Radix `DialogContent` is the source. Do not change `dialog.tsx` speculatively.

## 5. DESIGN-UI-002 — Skip-link and visible focus

**Priority:** P1  
**Scope:** keyboard navigation and visible focus only.  
**Backend/API/CORE dependency:** none.  
**Current state:** source implementation exists; browser defect remains reported and needs precise reproduction.

### User-visible expected behavior

- On a fresh page load, the first keyboard Tab focuses the visible “Перейти к содержимому” skip-link.
- The link is visible inside the viewport while focused; it is not clipped by the shell's `overflow-hidden`.
- Enter activates the link, moves focus to `main#main` and makes the main content keyboard reachable.
- Subsequent Tab/Shift+Tab follows a stable logical order through visible controls.
- Keyboard focus is clearly visible on links, buttons, inputs, menu triggers and the skip-link in both light and dark themes.
- Mouse/pointer focus does not leave a misleading persistent keyboard ring after a click.
- The focus indicator is not obscured by sticky headers, sidebars, drawers or modal overlays.

### Smallest proposed file scope

1. **Primary, likely:** `web/e2e/shell.check.mjs`
   - Reproduce from a genuinely fresh document/focus state.
   - Capture the active element after each of the first several Tab presses, its accessible name, bounding box, visibility, `:focus-visible`, computed outline and box-shadow.
   - Check the skip-link's actual viewport intersection and Enter-to-main behavior.
   - Check at least one ordinary navigation link and one topbar action in both themes.
   - Do not simply weaken/remove the failing assertions or replace them with a selector-presence check.
2. **Conditional product fix:** `web/styles/globals.css`
   - Change only the responsible skip-link/focus selector or token use after reproduction.
   - Preserve the semantic focus-visible distinction and reduced-motion behavior.
   - Avoid broad reset changes and avoid changing `--ring` globally unless evidence proves the token itself is wrong.
3. **Conditional markup fix:** `web/components/layout/app-shell.tsx`
   - Touch only if the browser trace proves the link is not first in the effective tab order, its target is not focusable, or shell stacking/clipping prevents visibility.
   - Preserve the current App Shell structure and `main#main` landmark.

**Expected minimal diff:** one focused CSS adjustment plus a small targeted Playwright assertion/diagnostic update; `app-shell.tsx` only if a reproducible DOM/focus-order defect requires it. No navigation rewrite.

### Browser and keyboard acceptance

- Fresh browser context, no persisted focus or overlay; hard navigation to `/overview`.
- First Tab: active element is `a.skip-link`; link has non-zero bounds, is inside viewport and is visibly rendered.
- Enter: URL fragment is `#main` or browser-equivalent target navigation is observed; active element is `main#main`; main has visible/usable content.
- Tab sequence after main focus: no invisible, inert or off-screen focus target before the first visible interactive control.
- Focus ring: inspect computed outline/box-shadow and screenshot for keyboard focus on skip-link, sidebar/topbar links, buttons and inputs. Assert the visible accent treatment, not only a CSS class.
- Pointer click: no stuck keyboard-only focus decoration.
- Both themes: light and dark.
- Viewports: 375×800 and 1440×900 minimum; add 768×900 for tablet layout.
- Reduced motion: skip-link appears immediately; no animated transition delays focus visibility.
- Regression: shell remains free of horizontal overflow and no hydration/console errors are introduced.

## 6. DESIGN-UI-003 — Cyrillic font loading and dialog contrast

**Priority:** P1  
**Scope:** Cyrillic font-face verification and the specific text contrast failures on the dialogs UI.  
**Backend/API/CORE dependency:** none.  
**Current state:** font declarations/assets exist; old browser evidence shows a font-load assertion inconsistency and two contrast failures. The exact contrast DOM node is not yet identified.

### A. Cyrillic font subset

**Smallest proposed files:**

1. `web/e2e/shell.check.mjs`
   - Before checking the loaded faces, explicitly request the Cyrillic face for each family via `document.fonts.load` using real sample text (including `Ёё`, `№`, upper/lower Cyrillic).
   - Assert the returned loaded faces include the expected family and Cyrillic unicode range.
   - Verify font network responses are successful and local; no external font service.
   - Keep the existing Latin-face check.
2. `web/styles/globals.css`
   - Change only if browser network evidence or rendered glyph review proves a wrong URL, unicode range, family, weight or fallback ordering.
   - Current declaration already maps AppSerif, AppSans and AppMono to distinct Cyrillic assets; no wholesale font-family replacement is justified.
3. Font binaries under `web/public/fonts/`
   - Do not modify by default. Change an asset only if the browser reports a failed/invalid response or a visual glyph inspection proves the supplied subset is incomplete/corrupt.

**Cyrillic acceptance:**

- Force-load the actual Cyrillic faces for AppSerif, AppSans and AppMono with sample strings containing `А-Я`, `а-я`, `Ёё`, `№`.
- Confirm the three expected font files return HTTP 200 from the local application and the corresponding FontFace objects load.
- Confirm computed font-family for headings/body/monospace remains AppSerif/AppSans/AppMono respectively.
- Review screenshots of headings, ordinary body copy and IDs/code containing Cyrillic in light and dark themes; no unexpected system fallback, tofu or mixed Latin/Cyrillic metrics.
- Confirm Latin glyphs still render with the Latin subsets and no external font requests occur.

### B. Dialogs contrast

**Smallest proposed files:**

1. **Primary diagnostic:** `web/e2e/lib/contrast-probe.mjs`
   - Extend each failing record to include a stable DOM locator/path (tag, id, role, data-testid, relevant class list and short ancestor chain), accessible name/text sample, computed foreground, effective background, font size/weight, own opacity and ancestor opacity.
   - Report the effective foreground after opacity separately from the raw CSS color.
   - Preserve the existing WCAG calculation and thresholds; do not suppress a failure because the class name looks generic.
2. **Targeted browser coverage:** `web/e2e/dialogs.check.mjs`
   - Keep both light/dark scans and the 375/768/1280/1440/1920 overflow checks.
   - Add/retain a deterministic visible state for the failing text (list, conversation/thread and any actual modal/overlay that is part of the scope).
   - Assert no normal-size text below 4.5:1 and no large text below 3:1, with documented handling for genuinely inactive/disabled controls.
3. **Conditional product style:** `web/styles/globals.css` or the exact component file identified by the enhanced probe.
   - Fix only the responsible text token, opacity, disabled-state treatment or component class.
   - Do not globally darken/lighten `--foreground`, `--muted-foreground`, `--primary` or all dialog surfaces without evidence.
4. **Conditional modal frame:** `web/components/ui/dialog.tsx`
   - Include only if the failing element is actually inside the shared Radix dialog frame or its shared header/body/footer. The historical `transition-ui` key alone does not establish this.

**Expected minimal diff:** one contrast-probe diagnostic improvement, a targeted assertion in the existing dialogs browser suite, and one narrowly scoped CSS/component correction after the exact node is identified. No blanket color palette rewrite.

**Contrast acceptance:**

- Capture exact failing element identity and state before the fix.
- Calculate contrast from the effective rendered foreground/background, including element and ancestor opacity and composited backgrounds.
- Normal text: at least 4.5:1; large text: at least 3:1. Record the classification and font metrics used.
- Check both light and dark themes and all relevant states (normal, hover/focus, disabled if it is visually meaningful, validation/error).
- For a modal, open it through its real trigger and inspect title, description, body, labels, buttons and helper/error text; do not infer modal contrast from the standalone `/dialogs` route.
- Re-run the exact browser check after the patch and preserve machine-readable output plus screenshots of each formerly failing state.
- Confirm no regression to focus visibility, theme tokens, reduced motion or responsive layout.

## 7. Test and environment safety

Recommended acceptance commands after implementation approval (not run in this preparation):

- In `web/`: `npm run e2e:shell`
- In `web/`: `npm run e2e:dialogs`
- In `web/`: `npm run e2e:a11y` only after a separately approved isolated disposable PostgreSQL fixture is available.

**Important fixture restriction:** `web/e2e/a11y.check.mjs` calls `resetA11yFixture()` before starting the server and provisions its own Tenant/Workspace test context. It must not be run against shared, remote, staging or production data. No synthetic Tenant/user/operator identities or destructive fixture may be created without explicit owner-approved environment and authorization. The narrower shell/dialogs suites must also be run only in the isolated local audit environment appropriate to their harness/reset behavior.

For final browser acceptance, record:
- exact tested commit SHA;
- browser and Playwright version;
- viewport and theme for each run;
- command and exit status;
- screenshots and machine-readable result files;
- failures, skips and environmental blockers;
- manual keyboard review (Tab/Shift+Tab/Enter/Escape);
- axe result only if the approved isolated fixture actually completed.

A green TypeScript/lint/build or generic CI run does not replace these browser checks.

## 8. Proposed implementation sequencing

1. Owner approves UI-002 and UI-003 individually or as a bounded pair.
2. Create separate short-lived implementation branches from the then-live main:
   - `design/UI-002-skip-link-focus`
   - `design/UI-003-cyrillic-dialog-contrast`
3. UI-002: reproduce first-Tab/focus behavior, make the smallest confirmed correction, run keyboard/browser acceptance.
4. UI-003: make font loading assertion deterministic; identify exact contrast node; correct only the responsible style; run both-theme contrast/browser acceptance.
5. Each task gets its own reviewable PR. Do not merge either PR without separate owner approval.
6. Re-check live main, Coordination and PR state before implementation and again before final acceptance; do not carry historical PASS to a new SHA.

## 9. CORE boundary and external blockers

- No API, DTO, route, auth/session, Tenant/Workspace, permission, storage, DB or migration changes are required by UI-002/UI-003.
- AUDIT-008/009 remain critical and must be fixed by CORE; these visual/accessibility tasks do not make SaaS safe for customer data.
- The P0 authenticated SaaS browser acceptance remains blocked by CORE isolation/auth/epoch and approved test-identity/environment gates.
- Do not use frontend filtering, hidden controls or visual states as a substitute for server-side authorization.
- No dependency on unresolved SaaS AI, Import, membership, billing or provider contracts.

## 10. Actions performed and not performed

### Performed
- Read mandatory Coordination gate and roadmap plus the required Coordination plans, registers and baseline documents at live Coordination SHA `753f5ce0ca7197aea3bee8b720229ca2523020d5`.
- Read the current UI baseline handoff, CORE P0 preparation, CORE-UI-010, owner Storage decisions and current defect register.
- Verified live main, Coordination and task-branch refs; checked task branch comparison with main.
- Checked PR #136 status and latest push workflow runs on exact main SHA.
- Inspected exact source blobs and the relevant historical browser evidence.
- Prepared implementation boundaries, minimal file scope, browser/keyboard criteria and safety conditions.

### Not performed
- No product code, CSS, font binary, component, test, workflow, configuration, documentation on main or database was changed.
- No tests, Playwright/browser sessions, screenshots, axe scans, build, typecheck or lint were run.
- No fixture, PostgreSQL, Tenant, Workspace, user, membership or Platform Operator grant was created or modified.
- No API/CORE change, migration, deployment, merge, rebase, cherry-pick or PR was performed.
- Preparation branch remains identical to main at `a31262264c97db5b0fa04ea3b80563a5a239b660`.

## 11. Handoff conclusion

**UI-002:** READY FOR OWNER REVIEW. Existing skip-link and focus CSS are present, but historical browser assertions still fail. Reproduce the actual focus order and computed focus style before changing markup/CSS. Keep the patch to the shell CSS and shell browser test unless evidence requires the app-shell markup.

**UI-003:** READY FOR OWNER REVIEW. Cyrillic font declarations and assets already exist. Make font loading verification deterministic, and improve contrast diagnostics to identify the exact node and effective opacity before changing a component/token. Do not modify the shared dialog frame or global palette speculatively.

**Overall:** preparation complete; implementation NOT STARTED / NOT AUTHORIZED. SaaS readiness remains NO-GO while AUDIT-008/009 are open.
