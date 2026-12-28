# DESIGN — GitHub-hosted end-to-end UI, Shell, Security and Accessibility execution

**Дата:** 2026-12-28  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Рабочая среда:** GitHub-hosted Actions runners only  
**Роль:** DESIGN — UI, Shell E2E, Accessibility, Visual QA and CI  
**Требуемый объём:** ровно 120 этапов

## Главная цель
Не повторять read-only аудит. Исправить подтверждённые причины падения Shell E2E, обеспечить независимый запуск Shell, Security E2E и полного UI Audit, выполнить все UI/accessibility/browser проверки в GitHub Actions и добиться PASS обязательных gates на точном финальном SHA PR #137. Никаких локальных запусков вместо GitHub Actions.

## Обязательная среда выполнения
- Все npm install/build/test/browser runs выполнять только в GitHub-hosted Actions runners.
- Использовать точный checkout SHA, Node 22.x и `npm ci` по committed lockfile.
- Playwright browser binaries устанавливать в runner согласно lockfile/config; фиксировать версии.
- Shell E2E, Security R4/R4b/R5 и UI Audit P1a/P1b/P2/P3/P4/P5 — независимые jobs; aggregate gate обязан падать при любом failed/skipped mandatory job.
- Сохранять screenshots, traces, videos, accessibility reports, logs и test reports как Actions artifacts.

## Полномочия и ограничения
Разрешено: продолжить существующую ветку PR #137 после проверки её live head; менять UI, Shell E2E, fixtures, accessibility tests и workflows в пределах DESIGN scope; создавать commits и запускать PR Actions. Если ветка PR #137 изменилась конкурентно, не перетирать чужие изменения — создать отдельную согласованную ветку от актуального PR head и сообщить в handoff.

Запрещено: commit в `main` или `Coordination`; создавать дублирующий PR для того же изменения без объективной необходимости; merge/close/deploy; менять secrets, environments, repository settings, rulesets или branch protection; использовать реальные данные; отключать/ослаблять тесты, делать mandatory jobs optional или маскировать ошибки.

## Исполнение без промежуточных отчётов
Не отправляй промежуточные статусы, вопросы «продолжать?» или частичные handoffs. Самостоятельно выполняй цикл: исправление → push → GitHub Actions → анализ логов/artifacts → root cause → исправление → повторный запуск. Продолжай до PASS обязательных проверок либо до доказанного внешнего блокера. Не засчитывай skipped/not-run/manual-only gates как PASS.

## Критерии завершения
1. Все три ранее найденных Shell E2E дефекта исправлены и подтверждены полным повторным прогоном.
2. UI Audit P1a/P1b/P2/P3/P4/P5 реально выполнен на финальном SHA.
3. Security E2E R4/R4b/R5 реально выполнен независимо от Shell E2E.
4. Accessibility/browser/unit/typecheck/lint/build checks реально выполнены и имеют доказательства.
5. Ни один тест не отключён, не ослаблен и не переведён в non-blocking.
6. PR #137 остаётся open/unmerged; итоговый handoff опубликован в Coordination.

## Предыдущие обязательные материалы
- `docs/coordination/agent-prompts/DESIGN-PR137-END-TO-END-REMEDIATION-ALL-TESTS-PASS-20261228.md`
- `docs/coordination/agent-prompts/DESIGN-PR137-GITHUB-NATIVE-VERIFICATION-100-STAGES-20261228.md`
- `docs/coordination/handoffs/inbox/DESIGN-PR137-GITHUB-NATIVE-VERIFICATION-HANDOFF-20261228.md`
- `docs/coordination/handoffs/inbox/DESIGN-PR137-PATCH-PROPOSAL-ACCEPTANCE-GATES-HANDOFF-20261228.md`

## 120 обязательных этапов

1. Read the prior DESIGN end-to-end remediation prompt, PR #137 history and latest GitHub-native handoff.
2. Fetch live main, Coordination, PR #137 and branch refs; record exact base and head SHAs.
3. Confirm PR #137 remains open and identify its current head before any write.
4. Inventory all workflow files, triggers, path filters, permissions, dependencies and concurrency rules.
5. Inspect web package scripts, lockfiles, Playwright config, browser versions and test fixtures.
6. Inspect Shell E2E source and complete failure logs for the three reported assertions.
7. Inspect UI Audit P1a/P1b/P2/P3/P4/P5 definitions and current run coverage.
8. Inspect accessibility, visual regression, font-loading, responsive and theme test suites.
9. Map every required UI gate to an actual Actions workflow/job/step and exact SHA.
10. Create a baseline evidence record before modifying the PR branch.
11. Continue PR #137 on its existing branch only after re-fetching and verifying its live head SHA.
12. Do not create a duplicate PR for the same UI-002 change; append focused commits to the existing branch.
13. Use GitHub-hosted Actions runners for all npm, browser and test execution.
14. Use npm ci from the exact committed lockfile; do not use local machine results.
15. Pin a supported Node 22.x version and the browser/runtime versions used by Playwright.
16. Ensure checkout uses the event commit SHA and report it in every job summary.
17. Add or correct pull_request and push triggers so required UI checks run on the PR branch.
18. Use least-privilege permissions, safe concurrency and bounded job timeouts.
19. Separate Shell E2E, security E2E and UI Audit into independent jobs so one failure does not skip unrelated suites.
20. Keep an aggregate required gate that fails if any mandatory job fails or is skipped.
21. Reproduce the Shell E2E failure on the exact PR branch SHA in GitHub Actions.
22. Fix the Beta badge assertion to validate the actual approved route, heading and active navigation behavior.
23. Do not add a Beta badge or alter product semantics solely to satisfy a stale test expectation.
24. Make the Search E2E test create its own isolated synthetic Lead through the supported UI/API path.
25. Ensure Search E2E uses a temporary isolated file/database fixture and deterministic cleanup.
26. Add bounded polling for asynchronous indexing with useful failure diagnostics, not arbitrary long sleeps.
27. Ensure Shell tests are independent of onboarding modal state and use fresh browser contexts.
28. Fix Cyrillic font loading checks to use actual Cyrillic glyph samples for every required font family.
29. Verify document.fonts.load/check, unicode-range coverage and actual WOFF2 responses where applicable.
30. Run the complete Shell E2E suite and preserve screenshots, traces and videos on failure.
31. Run the UI-002 skip-link matrix across light and dark themes.
32. Run the skip-link matrix at 375x800, 768x900 and 1440x900 viewports.
33. Run reduced-motion no-preference and reduce settings.
34. Verify first-Tab focus reveals the skip link with visible bounds, opacity and contrast.
35. Verify focus-visible ring appearance and theme-specific token values.
36. Verify Enter activates the skip link and moves focus to main#main.
37. Verify forward and reverse Tab navigation and no focus trap.
38. Verify the main landmark exists exactly once and has stable target behavior.
39. Verify zoom and responsive reflow do not hide or clip the skip link.
40. Keep UI-002 assertions isolated from onboarding, network timing and unrelated state.
41. Run UI Audit P1a and P1b as separate visible Actions jobs or steps.
42. Run UI Audit P2 with deterministic synthetic data and isolated state.
43. Run UI Audit P3 across supported routes and user states.
44. Run UI Audit P4 for visual and responsive regressions.
45. Run UI Audit P5 for remaining interaction and accessibility acceptance.
46. Run the full browser suite across supported Chromium/Firefox/WebKit targets where configured.
47. Run keyboard-only navigation for all critical flows.
48. Verify focus order, focus visibility, skip navigation and modal focus management.
49. Verify accessible names, roles, labels, descriptions and error announcements.
50. Verify reduced motion, forced colors and high-contrast behavior.
51. Test screen-reader semantics using available automated accessibility tooling in GitHub Actions.
52. Run axe or the repository's configured accessibility engine and preserve machine-readable results.
53. Test color contrast for light/dark themes and interactive states.
54. Test font loading for Cyrillic and Latin glyph subsets and fallback behavior.
55. Test dialogs, menus, popovers and onboarding interactions for keyboard and focus restoration.
56. Test form validation, error summaries and accessible announcements.
57. Test empty, loading, error and populated states for major screens.
58. Test localization overflow and long Russian labels at mobile and desktop widths.
59. Test browser console errors, failed network requests and unhandled page exceptions.
60. Do not claim manual screen-reader acceptance from automated axe output; label manual checks separately.
61. Run the existing security Playwright R4, R4b and R5 suites independently of Shell E2E.
62. Run all existing web unit and component tests.
63. Run lint, formatting, TypeScript typecheck and production web build.
64. Run all existing visual/color checks and UI audit workflows.
65. Run the complete E2E suite on the exact final PR SHA.
66. Run API contract and integration tests required by the UI flows.
67. Verify PostgreSQL-backed UI integration paths where configured without conflating them with migration-only checks.
68. Verify all required checks are attached to PR #137 and the exact head SHA.
69. Inspect every skipped job and determine whether it is legitimately optional or a workflow dependency defect.
70. Retain logs, screenshots, traces, videos and reports as GitHub Actions artifacts.
71. Fix Shell test harness defects without weakening expected user-visible behavior.
72. Fix workflow orchestration so Shell failure cannot prevent Security E2E or UI Audit from running.
73. Fix path filters and event triggers so required UI-002 checks cannot become unreachable.
74. Fix flaky tests with deterministic fixtures, isolated contexts and bounded retries only for genuine async behavior.
75. Do not use continue-on-error, skip, quarantine or reduced assertions to force green CI.
76. Do not mock the browser behavior that the acceptance test is intended to verify.
77. Where a real UI defect is confirmed, implement the smallest scoped fix on the existing PR branch.
78. Add regression coverage for every corrected failure.
79. After each fix rerun the focused test, then all affected UI jobs.
80. Continue until all required UI, Shell, Security and accessibility automation passes or a genuine blocker is evidenced.
81. Verify GitHub Actions workflow YAML and action references on the branch.
82. Verify every job checks out the exact PR commit and prints the SHA in its summary.
83. Verify browser installation is reproducible and uses supported Playwright browser binaries.
84. Verify test fixtures are synthetic and cleaned up even after failure.
85. Verify artifacts upload on both success and failure without changing the job conclusion.
86. Verify screenshots and traces correspond to the final PR SHA and correct browser matrix.
87. Verify no secrets, tokens, customer data or private records appear in logs or artifacts.
88. Verify aggregate required gate fails for any failed, skipped or missing mandatory job.
89. Verify security and UI Audit jobs run even if Shell E2E fails.
90. Verify reruns create new attempts and do not erase or mislabel the original failed evidence.
91. Run a clean complete CI cycle on the final PR #137 head SHA.
92. Run Shell E2E in full with screenshots/traces and verify all assertions pass.
93. Run all UI Audit gates P1a through P5 on the same final PR head.
94. Run security R4/R4b/R5 on the same final PR head.
95. Run the full web unit, typecheck, lint, build and visual/color test suites.
96. Run the accessibility automation matrix and publish exact totals and artifact links.
97. Verify the final run has no required skipped, neutral, cancelled or missing jobs.
98. Compare final results against the initial three Shell failures and document each resolution.
99. Re-fetch PR metadata and verify the PR remains open, unmerged and based on current main ancestry.
100. Do not merge or deploy; report merge readiness separately from test success.
101. Prepare a complete DESIGN handoff with exact base/head SHA and PR URL.
102. List all 120 stages with PASS, FAIL, BLOCKED or NOT APPLICABLE and evidence.
103. Include workflow run IDs, job IDs, step conclusions and exact test totals.
104. Include Shell E2E matrix, screenshots, traces and video artifact links.
105. Include UI Audit P1a/P1b/P2/P3/P4/P5 outcomes separately.
106. Include security R4/R4b/R5 outcomes separately from Shell E2E.
107. Include accessibility automation results and explicitly separate unperformed manual checks.
108. List all changed files, blob SHAs, commits and rationale.
109. Record remaining defects and why each is or is not merge-blocking.
110. State final verdict accurately: PASS only if all required automation passed on the exact final SHA.
111. Re-fetch final PR metadata, branch head, commit comparison and all Actions runs through GitHub API.
112. Cross-check each cited run head_sha against the final PR head SHA.
113. Cross-check no mandatory workflow was skipped, disabled, filtered out or made optional.
114. Cross-check the patch did not add stale expectations, fake data success or test bypasses.
115. Cross-check no unrelated backend, DB, secrets, repository settings or production changes occurred.
116. Confirm PR #137 is still open and unmerged.
117. Upload the final handoff and evidence index to the Coordination inbox path.
118. Fetch the uploaded handoff back and verify the complete content and all 120 numbered stages.
119. Send one final owner-facing report after all work; no interim status messages.
120. Stop only after all required GitHub Actions checks pass or a precisely evidenced external blocker remains.

## Путь итогового handoff
`docs/coordination/handoffs/inbox/DESIGN-PR137-GITHUB-ACTIONS-END-TO-END-TEST-AND-REMEDIATION-HANDOFF-20261228.md`

В handoff включить: точные base/head SHA; все 120 этапов и статусы; PR/ветку; изменённые файлы и commit/blob SHA; все Actions run/job/step URLs; полные test totals; Shell matrix; UI Audit P1a–P5; Security R4/R4b/R5; accessibility results; screenshots/traces/videos; остаточные риски; честный итог PASS/PARTIAL/BLOCKED. Manual checks отделять от автоматизированных и не выдавать за выполненные.
