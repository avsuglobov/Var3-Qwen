# DESIGN — PR #137 UI, E2E, Accessibility and CI Verification — GitHub-native end-to-end verification

Дата: 2026-12-28
Репозиторий: `avsuglobov/Var3-Qwen`
Рабочая ветка аудита: `Coordination` (только для handoff)

## Цель
Провести полный доказательный аудит исключительно через механизмы GitHub: GitHub repository/contents/commits/branches/PR API, GitHub Actions workflow runs, jobs, step summaries, logs и artifacts. Не считать локальное окружение агента обязательным. Не ограничиваться чтением исходников: все существующие CI-проверки должны быть сопоставлены с реальными Actions runs на точных SHA.

## Обязательные правила выполнения
1. Сначала прочитай предыдущие задания и handoffs, перечисленные в соответствующем блоке ниже.
2. Получи live refs и exact SHAs; не используй старые SHA как текущие без проверки.
3. Используй Actions как исполнительную среду только через уже существующие workflows и разрешённые GitHub triggers. Не предполагай наличие workflow-dispatch, если он не объявлен в YAML.
4. Не пытайся подменять Actions локальными тестами, grep, чтением package.json или историческими зелёными runs.
5. Если workflow запускается только push/PR, а у тебя нет разрешённого способа создать рабочую ветку/PR или вызвать trigger, не обходи ограничения и не заявляй PASS. Зафиксируй конкретный blocker и точный способ, которым GitHub должен запустить проверку.
6. Не создавай и не меняй workflows, исходники, тесты, migrations, ветки, PR, secrets, repository settings, rulesets или branch protection. Это задание read-only, кроме создания итогового handoff в Coordination.
7. Не перезапускай массово workflows и не запускай дорогие/необратимые операции без явного разрешения владельца. Разрешено читать существующие runs/logs/artifacts и использовать штатный rerun только если run уже failed, операция безопасна и права явно доступны.
8. Не объявляй успешным то, что skipped, neutral, cancelled, отсутствует, историческое или относится к другому SHA.
9. Не отправляй промежуточные сообщения владельцу. Продолжай до полного объёма анализа; затем один финальный handoff. Если внешняя блокировка неустранима — честный BLOCKED, не фиктивный PASS.
10. Все выводы должны иметь evidence: URL GitHub, run ID, job/step, exact SHA, blob SHA, log/artifact path. Разделяй факт, вывод и предположение.

## Границы
Только read-only аудит PR #137, UI, Shell E2E, accessibility, visual regression и CI; никаких исправлений продукта, тестов или workflows.

## Предыдущие материалы для чтения
- docs/coordination/agent-prompts/DESIGN-PR137-END-TO-END-REMEDIATION-ALL-TESTS-PASS-20261228.md
- docs/coordination/handoffs/inbox/DESIGN-PR137-PATCH-PROPOSAL-ACCEPTANCE-GATES-HANDOFF-20261228.md
- docs/coordination/handoffs/inbox/DESIGN-PR137-LIVE-FORENSIC-REVALIDATION-HANDOFF-20261228.md

## План — 100 обязательных этапов
### Блок 1: Фиксация PR и baseline
1. Прочитать предыдущие DESIGN prompts и handoffs
2. Получить live PR #137 metadata
3. Зафиксировать PR head SHA и base SHA
4. Получить полный PR diff
5. Получить PR commits и changed files
6. Проверить актуальные branch refs
7. Проверить связанные UI audit handoffs
8. Составить перечень обязательных acceptance criteria
9. Создать evidence manifest
### Блок 2: GitHub Actions runs
11. Найти все runs связанные с PR #137
12. Найти runs по exact head SHA
13. Получить jobs последнего UI audit run
14. Получить шаги и conclusion каждого job
15. Получить полные логи failed jobs
16. Получить artifacts последнего запуска
17. Проверить findings.md и coverage.md
18. Проверить manifest.csv и audit-index.pdf
19. Отделить текущие runs от исторических
### Блок 3: CI workflow и triggers
21. Прочитать ui-audit.yml с main и PR head
22. Проверить workflow_dispatch доступность
23. Проверить PR path filters
24. Проверить фактический trigger последнего run
25. Проверить условия job if
26. Проверить последовательность фаз p1a..p5
27. Проверить timeout каждого этапа
28. Проверить always/post-processing поведение
29. Проверить upload-artifact outcomes
30. Зафиксировать пропущенные фазы и причины
### Блок 4: Shell E2E
31. Инвентаризировать все Shell E2E тесты
32. Сопоставить тесты с последними run logs
33. Проверить prerequisites и readiness gates
34. Проверить browser/server startup logs
35. Проверить test data и seed assumptions
36. Проверить locale/Cyrillic font assertions
37. Проверить route redirects и active navigation
38. Проверить search fixture lifecycle
39. Проверить cleanup и isolation
40. Подтвердить каждый тест фактическим step result
### Блок 5: Security suites и CI independence
41. Прочитать CI workflow security-e2e job
42. Проверить R4 execution
43. Проверить R4b execution
44. Проверить R5 execution
45. Проверить их run SHA и logs
46. Проверить, что UI failure не скрывает security results
47. Проверить security job dependencies
48. Проверить fail-closed TAC keyring test
49. Проверить ephemeral keyring cleanup
50. Зафиксировать suites не запущенные на PR head
### Блок 6: UI audit phases
51. Проверить P1a artifacts
52. Проверить P1b artifacts
53. Проверить P2 artifacts
54. Проверить P3 artifacts
55. Проверить P4 artifacts
56. Проверить P5 artifacts
57. Сопоставить phase manifests с commit SHA
58. Проверить coverage completeness
59. Проверить findings classification
60. Не считать отсутствие артефакта успешным прохождением
### Блок 7: Accessibility
61. Проверить e2e:a11y script и фактический run
62. Проверить skip-link visibility
63. Проверить keyboard focus order
64. Проверить focus return после dialog
65. Проверить menu keyboard behavior
66. Проверить mobile viewport assertions
67. Проверить accessible names/roles
68. Проверить contrast and forced-colors evidence
69. Отделить автоматические проверки от manual acceptance
70. Сформировать непокрытые accessibility сценарии
### Блок 8: Visual quality и UI regression
71. Проверить screenshots и visual artifacts
72. Проверить responsive breakpoints
73. Проверить loading/empty/error states
74. Проверить Cyrillic typography/font loading
75. Проверить navigation states
76. Проверить localization strings
77. Проверить console errors и failed requests
78. Проверить flaky/retry patterns
79. Проверить test determinism
80. Сопоставить визуальные дефекты с конкретными файлами
### Блок 9: PR acceptance gates
81. Составить полный список required checks
82. Сверить check statuses с exact PR head
83. Проверить skipped/neutral/cancelled states
84. Проверить branch protection evidence если доступно
85. Проверить review comments и unresolved threads
86. Проверить mergeability отдельно от acceptance
87. Проверить отсутствие тестовых ослаблений
88. Проверить отсутствие product behavior hacks
89. Составить PASS/FAIL/NOT RUN/BLOCKED матрицу
90. Не выполнять merge и не менять PR
### Блок 10: Финальная сдача
91. Сформировать findings с severity
92. Для каждого finding указать путь/строку и доказательство
93. Указать exact PR head/base SHA
94. Указать все workflow run IDs и URLs
95. Указать артефакты и их доступность
96. Указать все неисполненные acceptance gates
97. Дать объективный merge-readiness verdict
98. Сохранить handoff в Coordination inbox
99. Повторно fetch и проверить handoff
100. Выдать один финальный отчёт без промежуточных сообщений

## Формат итогового handoff
Сохрани один файл в `docs/coordination/handoffs/inbox/` с именем `DESIGN-PR137-GITHUB-NATIVE-VERIFICATION-HANDOFF-20261228.md`.
В handoff включи: статус COMPLETE/BLOCKED; exact main/PR SHA; inventory проверок; таблицу workflow/run/job/step/conclusion; все run IDs и URL; ссылки на логи и artifacts; PASS/FAIL/NOT RUN/BLOCKED по каждому критерию; конкретные findings с путями и строками; список ограничений GitHub API; что именно осталось непроверенным; однозначный verdict по безопасности/merge readiness. Приложи evidence manifest и отметь каждый из 100 этапов.

**Критерий завершения:** завершённым считается только аудит с доказательствами выполнения всех применимых проверок на точном актуальном SHA. Если GitHub Actions не запускал нужную проверку, итоговый статус этой проверки — NOT RUN/BLOCKED, а общий handoff не может называться PASS.
