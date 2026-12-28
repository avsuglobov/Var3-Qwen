# DESIGN — полная доработка UI/E2E только в существующей ветке (120 этапов)

**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Роль:** DESIGN — UI, Shell, Operations, E2E, Accessibility, Visual QA, CI  
**Среда:** только GitHub-hosted Actions runners  
**Объём:** ровно 120 этапов

## Цель и baseline
Полностью устранить причины падений PR #137, выполнить весь UI/Shell/Operations/Security/accessibility/UI Audit набор и получить PASS на одном финальном SHA либо доказать внешний blocker.

На момент подготовки: PR [#137](https://github.com/avsuglobov/Var3-Qwen/pull/137) открыт и не объединён; base `main`; единственная рабочая ветка `design/UI-002-skip-link-focus`, HEAD `69f36b53c4be3ec4f402306139164c3c30d4264a`. CI [52207007486](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52207007486) завершился FAILURE: Shell, Operations и UI regression имели падения; Security R4/R4b/R5 и quality/build/PG entitlement jobs прошли. UI Audit [52207007546](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52207007546) завершился SUCCESS на том же SHA. Audit success не отменяет CI failure. Base SHA в PR-associated run: `a31262264c97db5b0fa04ea3b80563a5a239b660`. Все live refs и статусы перепроверить до изменений.

Главный handoff: `docs/coordination/handoffs/inbox/COORDINATOR-DESIGN-PR137-LIVE-REVALIDATION-AND-CORRECTION-BASELINE-20261228.md`. Также прочитать предыдущие DESIGN handoffs из его раздела 6 и прежний prompt `DESIGN-PR137-GITHUB-ACTIONS-END-TO-END-TEST-AND-REMEDIATION-120-STAGES-20261228.md`.

## ЖЁСТКИЕ ПРАВИЛА ВЕТОК
- Единственная разрешённая ветка checkout/commit/push: `design/UI-002-skip-link-focus`.
- Не менять целевую ветку PR #137: base остаётся `main`; не retarget PR.
- Не создавать вообще никаких новых веток: временных, feature/fix, backup, integration или fork.
- Не изменять `main`, `Coordination`, CORE refs и любые иные ветки.
- Не создавать дублирующий PR; продолжать PR #137.
- Не выполнять merge, close, deploy, release, reset, rebase, force-push, amend чужих коммитов или удаление истории.
- При конкурентном изменении HEAD остановить запись и сообщить blocker. Не создавать запасную ветку.
- Если требуется другой branch/base — остановиться и запросить отдельное разрешение.
- Изменения только в DESIGN/UI/E2E/accessibility и необходимой CI orchestration. Не менять backend/API/DB/Tenant/billing semantics без отдельного согласования CORE.

## Правила исполнения
Все install/build/test/browser/audit действия — только GitHub-hosted runners, `npm ci`, committed lockfile, фиксированные версии Node/Playwright/browser. Использовать synthetic isolated fixtures с cleanup. Shell, Operations, UI regression, Security R4/R4b/R5 и UI Audit должны запускаться независимо; aggregate gate fail-closed. Сохранять logs/screenshots/traces/videos/reports как artifacts. Не ослаблять проверки, не отключать тесты, не маскировать ошибки, не считать skipped/not-run PASS. Выполнять автономный цикл исправление → push в ту же ветку → Actions → анализ → полный повтор без промежуточных вопросов.

## 120 этапов

1. Перепроверь live PR #137: open, unmerged, base main.
2. Перепроверь ветку design/UI-002-skip-link-focus и её HEAD.
3. Сверь PR head SHA с branch HEAD; при расхождении останови запись.
4. Проверь CI run 52207007486, head SHA и failure.
5. Проверь UI Audit run 52207007546, head SHA и success.
6. Получить все job conclusions и artifacts обоих runs.
7. Прочитать актуальный DESIGN baseline handoff.
8. Прочитать прежние DESIGN handoffs из baseline.
9. Прочитать прежний 120-stage prompt и определить незакрытые задачи.
10. Зафиксировать live baseline SHA, diff и список файлов.
11. Проверить workflows, triggers, path filters и permissions.
12. Проверить package scripts, lockfile, Node и Playwright versions.
13. Проверить Shell, Operations, UI regression, Security и Audit suites.
14. Составить перечень каждого failed test с file:line и логом.
15. Классифицировать сбои: product, stale test, fixture, race, env или contamination.
16. Изучить все screenshots, traces, videos и browser logs.
17. Проверить GitHub-hosted runner и точный checkout SHA.
18. Проверить синтетические fixtures и гарантированный cleanup.
19. Составить матрицу обязательных jobs и acceptance criteria.
20. Не начинать изменения до фиксации baseline.
21. Единственная рабочая ветка — существующая design/UI-002-skip-link-focus.
22. Не создавать никаких новых веток, включая временные и backup.
23. Не менять base PR #137; base остаётся main.
24. Не менять refs main, Coordination, CORE и любые другие ветки.
25. Не создавать дублирующий PR; работать в PR #137.
26. Не выполнять merge, close, deploy, release или retarget.
27. Не делать reset, rebase, force-push, amend чужих коммитов.
28. При конкурентном изменении HEAD остановить запись и сообщить blocker.
29. Если нужен другой branch/base — запросить отдельное разрешение.
30. Commit/push разрешены только в существующую DESIGN ветку.
31. Ограничить изменения DESIGN/UI/E2E/accessibility и CI orchestration.
32. Не менять backend/API/DB/Tenant/billing semantics без CORE approval.
33. Все npm/build/test/browser/audit прогоны — только hosted Actions.
34. Использовать npm ci и committed lockfile.
35. Фиксировать версии Node, Playwright и browser binaries.
36. Сохранять logs, screenshots, traces и reports как artifacts.
37. Не использовать live customer data или paid AI calls.
38. Не отключать, не ослаблять и не пропускать тесты.
39. Не применять continue-on-error, skip, only или quarantine для green CI.
40. Не принимать skipped/not-run/manual-only за PASS.
41. Изучить полный Shell E2E log и точный test failure.
42. Исследовать font HTTP 304 и cache revalidation.
43. Проверить document.fonts.check/load для кириллических glyphs.
44. Проверить unicode-range и computed font-family.
45. Подтвердить реальную отрисовку Latin/Cyrillic текста.
46. Не принимать произвольный HTTP status как доказательство загрузки.
47. Изучить locator.click timeout по trace и DOM.
48. Исправить первопричину locator timeout без blind timeout increase.
49. Добавить регрессионные проверки исправлений Shell.
50. Запустить полный Shell suite на hosted runner.
51. Изучить Operations waitForFunction predicate и timeout.
52. Проверить API/network responses и page state.
53. Проверить console, fixture readiness и асинхронные переходы.
54. Найти первопричину, не увеличивая timeout вслепую.
55. Исправить только доказанный DESIGN/fixture defect.
56. Добавить regression coverage для Operations.
57. Запустить focused Operations test.
58. Запустить полный Operations suite.
59. Сохранить traces/screenshots/logs.
60. Сверить итог с первоначальным failure.
61. Изучить все падения UI regression по отдельности.
62. Проверить clean-start no-provider 503 contract.
63. Использовать deterministic provider absence; не делать live AI calls.
64. Сверить webhook valid/invalid secret с реальным контрактом.
65. Проверить malformed payload и unknown ID сценарии.
66. Проверить notification event и PATCH enable/disable.
67. Проверить disabled-hook 409 и idempotency.
68. Не менять backend webhook semantics ради stale test.
69. Исправить overview locator timeout через точное ready state.
70. Запустить полный overview suite.
71. Проверить agents knowledge-base mode/source/indexing fixtures.
72. Сделать selectors agents deterministic, без fixed sleeps.
73. Проверить dialogs WCAG AA contrast в обеих темах.
74. Проверить no-provider и vision error states dialogs.
75. Исправить docs waitForFunction по точному ready signal.
76. Проверить system key-dialog padding через computed styles.
77. Проверить design tokens и responsive behavior.
78. Проверить cross-suite contamination общих DB/files/localStorage.
79. Изолировать browser contexts и гарантировать cleanup.
80. Запустить полный UI regression suite после fixes.
81. Проверить light theme на ключевых экранах.
82. Проверить dark theme на ключевых экранах.
83. Проверить mobile 375x800.
84. Проверить tablet 768x900.
85. Проверить desktop 1440x900.
86. Проверить reduced-motion no-preference и reduce.
87. Проверить keyboard-only navigation.
88. Проверить Tab/Shift+Tab order и focus visibility.
89. Проверить skip link при первом Tab и Enter на main#main.
90. Проверить единственный main landmark и отсутствие focus trap.
91. Проверить dialog focus entry/containment/restoration.
92. Проверить menu/popover open/close/Escape/focus return.
93. Проверить accessible names, roles, labels, descriptions.
94. Проверить forms, validation и error announcements.
95. Проверить empty/loading/error/populated states.
96. Проверить длинные русские подписи и localization overflow.
97. Проверить browser console и unhandled exceptions.
98. Проверить failed network requests.
99. Запустить configured axe/accessibility suite.
100. Сохранить machine-readable report; manual screen reader не заявлять.
101. Запустить Security E2E R4 независимо от Shell.
102. Запустить Security E2E R4b независимо от Shell.
103. Запустить Security E2E R5 независимо от Shell.
104. Запустить полный web unit/Vitest suite.
105. Запустить TypeScript typecheck.
106. Запустить lint и formatting checks.
107. Запустить color/token checks.
108. Запустить AI eval dry-run без платных вызовов.
109. Запустить production build и необходимые integration tests.
110. Проверить PG16/PG17 jobs отдельно, не выдавая за UI acceptance.
111. Запустить UI Audit P1a на итоговом SHA.
112. Запустить UI Audit P1b на итоговом SHA.
113. Запустить UI Audit P2 на итоговом SHA.
114. Запустить UI Audit P3 на итоговом SHA.
115. Запустить UI Audit P4 на итоговом SHA.
116. Запустить UI Audit P5 на итоговом SHA.
117. Запустить keyboard/dialog/menu/mobile regressions.
118. Дождаться postprocessing и изучить findings summary.
119. Просмотреть audit artifacts и связать их с final SHA.
120. Проверить aggregate gate fail-closed для failed/skipped/missing jobs.

## Завершение и отчёт
Продолжать итерации до PASS всего обязательного набора на одном SHA или доказанного внешнего blocker. Перед каждым push повторно проверить, что remote HEAD соответствует ожидаемому HEAD существующей DESIGN ветки. После push перепроверить PR head/base и Actions через GitHub API. Финальный отчёт должен включать статусы всех 120 этапов, final SHA, commits/diff, все run/job URLs, test totals, artifacts, root causes, residual risks и ручные проверки, которые фактически не выполнялись. PASS возможен только при успехе всех обязательных jobs без skipped/missing checks и без ослабления тестов; иначе BLOCKED/PARTIAL с доказательствами. PR #137 оставить open/unmerged с base main. Evidence сохранять в существующем audit path этой же ветки либо в PR comment/workflow summary. Не писать в Coordination — handoff обновит координатор. Никакие другие ветки не создавать и не менять.
