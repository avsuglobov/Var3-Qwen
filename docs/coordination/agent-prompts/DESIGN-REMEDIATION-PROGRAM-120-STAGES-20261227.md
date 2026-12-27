# DESIGN — Var3-Qwen: полное устранение UI, Accessibility, Shell E2E и CI orchestration проблем

**Роль:** DESIGN — UI/UX, Accessibility, Browser Testing and CI Coordination  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Основной объект:** PR #137 `design/UI-002-skip-link-focus`; связанные CI workflows и Shell E2E  
**Результаты:** ветка `Coordination`, handoff в `docs/coordination/handoffs/inbox/`  
**Формат:** единая программа 100+ этапов, каждый этап со статусом и evidence.

## Цель

Довести UI-002 до доказанного acceptance, устранить первопричины трёх Shell E2E failures, разделить UI и Security CI так, чтобы UI failure не пропускал security suites, исправить trigger topology и обеспечить прозрачные required checks. Сначала перепроверить PR #137 live: его текущее описание расходится с фактическими метаданными (12 commits / 4 files при старом описании на 3 commits / 2 files), поэтому любые решения строить только на exact HEAD.

## Правила исполнения

- Выполнить все этапы, вести `stage | status | evidence | exact SHA | blocker`.
- Не менять продукт, tests, workflows, PR, branch, rulesets, не запускать CI и не merge без отдельного owner approval.
- Запрос этого документа разрешает аудит, проектирование и handoff, но не является разрешением на implementation.
- Не ослаблять assertions, не скрывать skipped jobs, не использовать blind `always()`.
- Любой неполученный артефакт помечать NOT VERIFIED/BLOCKED.

## Обязательные исходные материалы

- Live PR #137 metadata, commits, files, patch, checks, reviews.
- `docs/coordination/handoffs/inbox/DESIGN-PR137-CLEAN-SPLIT-AND-CI-PLAN-20261227.md`.
- `docs/coordination/handoffs/inbox/DESIGN-PR137-FINAL-OWNER-DECISION-PACKAGE-20261227.md`.
- `docs/coordination/handoffs/inbox/DESIGN-PR137-COMPREHENSIVE-REMEDIATION-20261227.md`.
- `docs/coordination/agent-prompts/DESIGN-PR137-EXECUTION-READY-PLAN-20261227.md`.

## 100+ обязательных этапов

### BASELINE, PR FORENSICS, UI-002

1. Получить live SHA main, Coordination HEAD и точные PR #137 head/base SHA.
2. Получить PR #137 metadata, commits, files, patch, reviews, comments и exact-SHA check runs.
3. Сверить PR #137 description с фактическим diff и отметить устаревшие claims.
4. Проверить merge-base, ahead/behind и conflicts с текущим main.
5. Разметить каждый изменённый файл как UI-002, Shell E2E, CI, unrelated или mixed.
6. Разметить каждый commit по scope и риск потери работы при cleanup.
7. Составить безопасный commit/file preservation map.
8. Проверить PR #137 и PR #136 не были ли merged/closed после предыдущего handoff.
9. Зафиксировать branch protection/rulesets evidence и неизвестные org-level policies.
10. Не выполнять rebase/cherry-pick/reset/force-push/PR edits без approval.
11. Прочитать все предыдущие DESIGN handoffs и owner decisions.
12. Создать актуальный PR forensic ledger с exact SHA и links.
13. Восстановить UI-002 acceptance contract из design intent и actual code.
14. Проверить skip-link initial visibility and keyboard focus visibility.
15. Проверить first Tab target и focus order.
16. Проверить Shift+Tab reverse navigation.
17. Проверить Enter navigation и focus arrival at main#main.
18. Проверить focus ring visibility, thickness, contrast и theme tokens.
19. Проверить light theme and dark theme independently.
20. Проверить viewport 375x800, 768x900 и 1440x900 либо актуальный owner matrix.
21. Проверить reduced-motion preference no-preference и reduce.
22. Проверить browser contexts из реального test config и не приписывать непроверенные engines.
23. Отделить automated assertions от screenshots/traces.
24. Отделить manual keyboard review от automated assertions.
25. Отделить screen-reader smoke test и указать, если он не выполнен.
26. Перепроверить исторические 48/48 assertions на точном live HEAD.
27. Если тесты больше не совпадают с текущим diff, выполнить evidence-based re-baseline.
28. Не расширять UI scope до UI-003, fonts, dialogs или unrelated shell redesign.
29. Подготовить UI-002 acceptance report и residual accessibility gaps.

### SHELL E2E FAILURE ROOT CAUSE & FIX DESIGN

30. Получить raw logs для каждого Shell E2E failure на exact SHA.
31. Сопоставить logs с конкретными test source lines и fixtures.
32. Для font test проверить фактическую загрузку Cyrillic glyph subset.
33. Проверить sample string: тест обязан содержать Cyrillic glyph, а не только Latin.
34. Проверить document.fonts.check и computed font family/weight/style.
35. Проверить network response и font asset request status.
36. Проверить CSS @font-face unicode-range и actual subset selection.
37. Определить, является ли failure test-method defect или product font defect.
38. Не добавлять UI font assets или менять typography без доказанного product defect.
39. Для /team badge test найти источник BETA_SECTION_IDS и feature registry.
40. Сверить product contract: является ли team beta section в актуальной конфигурации.
41. Проверить unit tests и UI registry assertions на противоречия.
42. Определить, должен ли тест ожидать отсутствие badge или другой маршрут.
43. Не добавлять badge исключительно ради прохождения теста.
44. Для search test проверить чистоту CI environment и отсутствие demo seed.
45. Установить, создаёт ли тест собственный search fixture до поиска.
46. Определить минимальную изолированную fixture с уникальным идентификатором.
47. Обеспечить cleanup fixture даже при assertion failure.
48. Добавить/предложить empty-state assertion для пустого индекса.
49. Проверить search indexing latency и deterministic wait condition.
50. Проверить, что fixture не зависит от локальных/demo данных.
51. Составить по каждому failure root-cause confidence и доказательства.
52. Сформировать три независимых maintenance work items с отдельными acceptance criteria.
53. Проверить отсутствие скрытого product regression после предлагаемого test correction.

### CI SECURITY ISOLATION & WORKFLOW DESIGN

54. Инвентаризировать все workflow files, triggers, reusable workflows и composite actions.
55. Построить trigger matrix для pull_request, push, workflow_dispatch и paths filters.
56. Выявить дублирующие feature push и PR runs.
57. Проверить, достижимы ли все push-gated steps при объявленных triggers.
58. Проверить required check names и job-level conclusions.
59. Проверить, может ли Shell E2E failure пропускать Security R4/R4b/R5.
60. Спроектировать независимый security-e2e job без зависимости от UI Shell.
61. Спроектировать независимый ui-shell-e2e job.
62. Разделить quality-and-tests, PG16/PG17 matrix, security-e2e и ui-shell-e2e.
63. Определить точные needs dependencies, избегая ненужных success coupling.
64. Не использовать always() без явного анализа skipped/cancelled/prerequisite semantics.
65. Обеспечить fail-closed при checkout/setup/dependency/keyring provisioning failure.
66. Обеспечить Security job не может стать green при отсутствии обязательных suites.
67. Обеспечить отсутствующий check не трактуется как PASS.
68. Определить уникальные стабильные job/check names для branch protection.
69. Спроектировать job-local ephemeral TAC keyring.
70. Проверить создание, права доступа, срок жизни и гарантированное удаление keyring.
71. Исключить shared mutable secrets/artifacts между параллельными jobs.
72. Проверить least-privilege GITHUB_TOKEN permissions для каждого workflow.
73. Проверить pinning actions и supply-chain policy.
74. Проверить npm cache keys и lockfile consistency.
75. Проверить concurrency groups и cancel-in-progress semantics.
76. Определить workflow path filters без пропуска security-relevant changes.
77. Развести required и advisory UI Audit checks.
78. Исправить недостижимый UI Audit push step через корректный trigger/step design.
79. Проверить UI Audit на PR и direct push сценариях.
80. Определить exact-SHA artifact retention для screenshots/traces/logs.
81. Проверить отсутствие секретов и PII в artifacts.
82. Составить workflow dependency DAG и failure propagation matrix.
83. Смоделировать Shell fail, Security fail, setup fail, cancellation и missing job.
84. Определить правила, при которых overall CI обязан fail.
85. Подготовить implementation-ready workflow diff plan, не менять YAML до approval.

### ACCESSIBILITY, GOVERNANCE, RELEASE & HANDOFF

86. Определить минимальный manual keyboard checklist для UI-002.
87. Проверить focus order на главной shell навигации.
88. Проверить видимость focus indicator в обеих темах.
89. Проверить zoom/reflow и отсутствие focus clipping.
90. Проверить skip link при sticky header и overlays.
91. Проверить prefers-reduced-motion без отключения функционального focus behavior.
92. Определить screen-reader smoke path и ожидаемые announcements.
93. Подготовить reproducible screenshots/traces naming convention.
94. Определить accessibility evidence required для merge.
95. Проверить test isolation и независимые browser contexts.
96. Проверить test cleanup при browser crash/timeout.
97. Проверить отсутствие demo seed assumptions в shell tests.
98. Определить fixture ownership, uniqueness и cleanup guarantees.
99. Определить retry policy без маскировки flaky failures.
100. Проверить, что retries не превращают fail в silent pass.
101. Подготовить flake classification и quarantine policy без удаления coverage.
102. Сформировать proposed PR #137 cleanup strategy: additive preservation first.
103. Определить conditions, при которых cleanup текущей ветки небезопасен.
104. Сравнить additive cleanup, split PR и close/recreate по рискам.
105. Не закрывать PR и не создавать новую ветку без owner approval.
106. Сформировать последовательность W0 forensic baseline, W1 UI scope cleanup, W2 CI separation.
107. Сформировать W3-A font, W3-B beta badge, W3-C search fixture как независимые задачи.
108. Сформировать W4 trigger/UI Audit correction.
109. Сформировать W5 governance, exact-SHA verification и release readiness.
110. Для каждой волны определить prerequisites, files, expected diff, tests и rollback.
111. Определить порядок merge prerequisites и не допустить блокировки Security.
112. Проверить PR #137 description template against live diff.
113. Подготовить обновлённый PR description draft, но не публиковать без approval.
114. Определить обязательные status checks и подтверждение repo admin.
115. Отделить repository-level branch protection от org/enterprise policies.
116. Составить owner approval checklist по каждой волне.
117. Определить final CI acceptance: все обязательные jobs executed, not skipped.
118. Определить final UI acceptance: automated + manual evidence complete.
119. Определить final security acceptance: R4/R4b/R5 independently executed.
120. Определить evidence package с commit SHA, workflow run IDs и artifacts.
121. Проверить PR base freshness перед финальным review.
122. Проверить exact diff после каждой разрешённой волны.
123. Проверить, что UI-002 scope не загрязнён CI maintenance.
124. Проверить, что Security coverage не зависит от UI Shell status.
125. Подготовить rollback plan для workflow changes.
126. Подготовить operational notes для triage failed required checks.
127. Подготовить residual risk register для accessibility и browser support.
128. Провести независимый review всех proposed workflow conditions.
129. Подготовить финальную merge-readiness decision на exact HEAD.
130. Не merge и не deploy; выдать GO/NO-GO recommendation владельцу.
131. Сохранить полный handoff, test matrix и implementation plans в Coordination.
132. Сверить все этапы со stage ledger и доказать отсутствие пропусков.

## Финальная приёмка DESIGN

Завершение требует полного stage ledger, PR forensic map, UI-002 acceptance report, доказательных root causes трёх Shell failures, независимой Security/UI CI DAG, trigger matrix, branch-protection/required-checks status, implementation waves W0–W5, rollback plan и owner approval checklist. Merge-ready допускается только если все обязательные jobs на одном exact HEAD выполнены (не skipped), UI automated + manual evidence complete, Security R4/R4b/R5 независимо PASS, required checks подтверждены repo admin, а PR diff соответствует заявленному scope. Финальный verdict: UI-002 PASS/NOT VERIFIED; Shell E2E PASS/FAIL; Security suites PASS/FAIL/SKIPPED; CI governance VERIFIED/NOT VERIFIED; PR #137 MERGE-READY/NOT MERGE-READY. Не merge и не deploy.
