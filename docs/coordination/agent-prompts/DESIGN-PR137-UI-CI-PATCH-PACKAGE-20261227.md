# DESIGN — PR #137: UI-002 extraction, independent Security CI и Shell E2E patch package

**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Роль:** DESIGN — UI/UX, Accessibility, Browser Testing and CI Coordination  
**Программа:** следующий execution-ready пакет после комплексного remediation block  
**Результаты:** только ветка `Coordination`, handoff в `docs/coordination/handoffs/inbox/`  

## Цель

Подготовить точные patch proposals для очистки PR #137 до узкого UI-002 scope, вынесения UI-002 в отдельный тест, независимого Security CI и исправления трёх Shell E2E root causes. Сохранить историю и все проверки; не переписывать PR и не менять workflow без отдельного owner approval.

## Обязательные правила

- Выполнить каждый этап и вести таблицу `stage | status | evidence | exact SHA | blocker`.
- UNKNOWN/NOT RUN/BLOCKED не обозначать как PASS; не выдавать план за исполнение.
- Сначала проверить live refs и текущие handoffs; не использовать устаревшие SHA.
- Запрос разрешает read-only аудит, подготовку точных patch proposals и документацию в Coordination. Он **не разрешает** изменения product code, tests, CI, DB, migrations, branches, PR, repository settings, merge или deploy.
- Не ослаблять тесты, не удалять coverage, не скрывать skipped jobs и не подменять runtime evidence source review.
- Если требуется отдельное owner approval, подготовить точный пакет для согласования и остановиться перед изменением.

## Входные материалы

- `docs/coordination/agent-prompts/CORE-REMEDIATION-PROGRAM-120-STAGES-20261227.md`
- `docs/coordination/agent-prompts/DESIGN-REMEDIATION-PROGRAM-120-STAGES-20261227.md`
- Предыдущие CORE/DESIGN handoffs в `docs/coordination/handoffs/inbox/`
- Live main, PR #136, PR #137 и текущие workflow runs.

## Этапы выполнения (118)

1. Получить live main и Coordination SHA, сохранить timestamp.
2. Получить PR #137 metadata и проверить state/head/base.
3. Получить PR #137 current diff and per-file patches.
4. Получить PR #137 commit list и классифицировать все 12 commits.
5. Проверить, изменился ли PR после последнего DESIGN handoff.
6. Прочитать DESIGN 132-stage program и отметить незакрытые этапы.
7. Проверить inbox на ответ агента по 132-stage программе.
8. Если ответа нет, не представлять старый plan как выполненную работу.
9. Получить exact-head CI run IDs, conclusions and job-level results.
10. Получить logs каждого failed/skipped job для exact current PR head.
11. Проверить UI Audit run and its actual executed/skipped steps.
12. Проверить PG16/PG17 migration run conclusions.
13. Проверить branch protection/rulesets status and limitations.
14. Проверить stale PR body against exact live metadata and diff.
15. Сформировать commit-to-file-to-scope provenance map.
16. Сформировать preserve map для каждого существующего commit.
17. Не переписывать branch history без owner approval.
18. Не закрывать PR и не создавать альтернативный PR без approval.
19. Проверить текущий UI-002 CSS behavior на exact head source.
20. Проверить dedicated UI-002 assertions source and coverage.
21. Определить, где UI-002 checks смешаны с legacy shell suite.
22. Спроектировать отдельный web/e2e/ui-002.check.mjs.
23. Спроектировать отдельный package script для UI-002.
24. Определить минимальные изменения shell.check.mjs для переноса assertions.
25. Сохранить все unrelated Shell assertions без потери coverage.
26. Проверить theme matrix light/dark.
27. Проверить viewport matrix and breakpoints.
28. Проверить reduced-motion matrix.
29. Проверить Tab, Shift+Tab and Enter behavior.
30. Проверить skip-link focus visibility and target focus.
31. Проверить keyboard focus ring computed style and contrast.
32. Разделить automated browser evidence and manual review.
33. Определить screenshot/trace artifacts and retention.
34. Подготовить manual keyboard acceptance checklist.
35. Подготовить screen-reader smoke test checklist.
36. Сформировать UI-002 acceptance criteria без расширения UI scope.
37. Получить font failure raw log and source line.
38. Проверить font test fixture actual glyph content.
39. Проверить, загружен ли Cyrillic subset в браузере.
40. Проверить @font-face unicode-range and asset responses.
41. Проверить computed font family, weight and font loading state.
42. Определить test bug vs real font regression with evidence.
43. Подготовить изолированный patch proposal для font test.
44. Не менять font assets unless product defect proven.
45. Получить /team beta failure raw log and source.
46. Проверить BETA_SECTION_IDS current source and unit expectations.
47. Проверить product contract for /team beta status.
48. Определить correct route assertion and expected badge behavior.
49. Подготовить isolated test correction proposal.
50. Не добавлять Beta badge solely to satisfy stale test.
51. Получить search timeout raw log and source.
52. Проверить clean CI data state and demo seed assumptions.
53. Проверить whether test creates its own search fixture.
54. Спроектировать unique deterministic search fixture.
55. Спроектировать fixture cleanup even after failure.
56. Спроектировать explicit empty-index assertion.
57. Определить deterministic indexing wait condition.
58. Подготовить isolated search test patch proposal.
59. Не включать demo seed in CI as a test shortcut.
60. Сформировать root-cause dossier для всех трёх Shell failures.
61. Инвентаризировать workflow triggers across repository.
62. Проверить pull_request/push/workflow_dispatch trigger coverage.
63. Проверить whether ui-audit push-only step is reachable.
64. Проверить duplicate feature push and PR CI runs.
65. Проверить path filters for security-relevant changes.
66. Проверить job names and required-check stability.
67. Проверить current security job step ordering.
68. Подтвердить whether Shell failure skips R4/R4b/R5.
69. Спроектировать independent security-e2e job.
70. Спроектировать independent ui-shell-e2e job.
71. Спроектировать dedicated ui-002-e2e job.
72. Спроектировать quality-and-tests job.
73. Спроектировать PG16/PG17 matrix job.
74. Сформировать workflow DAG with explicit dependencies.
75. Определить fail-closed behavior for checkout/setup/provisioning failure.
76. Определить security job behavior if UI job fails.
77. Определить UI job behavior if Security job fails.
78. Не применять blind always() without prerequisite analysis.
79. Определить correct semantics for skipped, cancelled and timed-out jobs.
80. Определить TAC keyring lifecycle per security job.
81. Проверить ephemeral keyring creation, permissions and cleanup.
82. Исключить shared mutable keyring across parallel jobs.
83. Проверить least-privilege GITHUB_TOKEN permissions.
84. Проверить third-party action pinning and supply-chain policy.
85. Проверить npm cache keys and lockfile consistency.
86. Определить concurrency groups and cancellation semantics.
87. Определить required checks vs advisory checks.
88. Определить how missing security suite becomes a failed gate.
89. Сформировать failure propagation truth table.
90. Смоделировать Shell failure while Security suites pass.
91. Смоделировать Security failure while Shell passes.
92. Смоделировать provisioning failure.
93. Смоделировать workflow cancellation.
94. Смоделировать missing required job.
95. Смоделировать direct push and pull request events.
96. Подготовить exact workflow diff proposal in Coordination only.
97. Подготовить exact UI test diff proposal in Coordination only.
98. Подготовить updated PR body draft from verified facts.
99. Подготовить staged W0 forensic, W1 UI split, W2 CI isolation.
100. Подготовить W3-A font, W3-B beta, W3-C search independent tasks.
101. Подготовить W4 trigger correction and W5 governance verification.
102. Для каждой wave указать files, expected diff, tests, rollback and approval.
103. Проверить merge-base and base freshness before final acceptance.
104. Определить owner/admin actions required for branch protection.
105. Подготовить CI acceptance checklist where every required job executed.
106. Подготовить accessibility acceptance checklist automated plus manual.
107. Подготовить artifact evidence bundle structure.
108. Подготовить rollback plan for workflow modifications.
109. Подготовить triage runbook for skipped/failed required checks.
110. Сформировать residual accessibility and browser coverage risks.
111. Проверить, что Security coverage не зависит от Shell E2E result.
112. Проверить, что UI-002 PR не содержит CI architecture changes.
113. Проверить, что Shell maintenance не меняет product behavior.
114. Подготовить independent review checklist for workflow diff.
115. Подготовить final exact-HEAD merge readiness verdict.
116. Оставить PR open and do not merge/deploy.
117. Сохранить handoff with all evidence links and exact SHAs.
118. Не изменять workflows, tests, product, PR, branch, rulesets or trigger CI without explicit owner approval.

## Условия завершения

Задание завершено только при наличии полного ledger всех 118 этапов, ссылок на источники, точных SHA, конкретных patch proposals, тестовой матрицы, rollback plan, owner approval gates и residual risks. В конце дать короткий verdict: что доказано, что исправлено (только если реально было разрешено и выполнено), что осталось BLOCKED/NOT VERIFIED и какое точное решение требуется от владельца. Все результаты сохранить в новом handoff документе в Coordination.
