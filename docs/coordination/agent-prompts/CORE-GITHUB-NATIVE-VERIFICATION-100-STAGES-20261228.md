# CORE — Architecture, Security, Database and System Verification — GitHub-native end-to-end verification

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
Только read-only аудит архитектуры, AST/TypeChecker evidence, Tenant Isolation, authorization, backend, database, security и CI; никаких исправлений продукта или инфраструктуры.

## Предыдущие материалы для чтения
- docs/coordination/agent-prompts/CORE-END-TO-END-AST-TENANT-SECURITY-REMEDIATION-20261228.md
- docs/coordination/handoffs/inbox/CORE-END-TO-END-AST-TENANT-SECURITY-REMEDIATION-HANDOFF-20261228.md
- docs/coordination/handoffs/inbox/CORE-AST-EXECUTION-ENVIRONMENT-READINESS-HANDOFF-20261228.md
- docs/coordination/handoffs/inbox/CORE-PORTABLE-AST-EXECUTION-PACKAGE-HANDOFF-20261228.md

## План — 100 обязательных этапов
### Блок 1: Фиксация исходного состояния
1. Прочитать предыдущие CORE prompts и все AST/security handoffs
2. Получить live SHA main и Coordination
3. Получить дерево main и проверить полноту ответа Git Trees API
4. Зафиксировать точный base SHA и tree SHA
5. Составить перечень существующих workflows
6. Сопоставить workflows с пакетами проверки из package.json
7. Проверить lockfile и требуемые версии runtime
8. Проверить действующие branch/PR refs и связанные PR
9. Создать evidence manifest с URL, SHA и временем получения
### Блок 2: Инвентаризация GitHub Actions
11. Получить последние workflow runs по main
12. Найти последний CI run для точного main SHA
13. Получить jobs каждого релевантного run
14. Получить step summaries и conclusion каждого job
15. Получить логи всех failed/cancelled jobs
16. Получить artifacts и проверить доступность каждого
17. Отделить текущие результаты от исторических baseline
18. Проверить обязательные checks и их имена
19. Отметить workflows, которые не запускались на текущем SHA
### Блок 3: Воспроизводимость CI
21. Проверить checkout ref каждого run
22. Проверить фактическую версию Node из логов
23. Проверить npm ci и использование lockfile
24. Проверить PostgreSQL service и health checks
25. Проверить версии PostgreSQL matrix 16/17
26. Проверить TypeScript compiler version из CI logs
27. Проверить build и production env
28. Проверить таймауты и скрытые continue-on-error
29. Проверить, что ни один обязательный suite не был skipped
### Блок 4: Статический анализ и TypeScript
31. Инвентаризировать TypeScript/JavaScript файлы по Git tree
32. Определить tsconfig и project references
33. Проверить scripts для typecheck и lint
34. Подтвердить запуск typecheck на exact SHA
35. Проверить полный вывод compiler diagnostics
36. Проверить TypeScript version совпадает с lockfile
37. Проверить наличие AST/Compiler API tooling
38. Проверить наличие TypeChecker-based анализов в workflows
39. Не выдавать grep/path inventory за AST/TypeChecker результат
### Блок 5: AST и граф вызовов
41. Определить все entrypoints приложения
42. Определить API route handlers и server actions
43. Проверить импорты и динамические imports
44. Проверить exports и re-exports
45. Проверить call graph tooling и конфигурацию
46. Проверить coverage анализатора на source tree
47. Проверить unresolved symbols и dynamic dispatch gaps
48. Проверить результаты AST отчётов в artifacts
49. Если AST не исполнялся через Actions, зафиксировать NOT RUN с причиной
### Блок 6: Tenant Isolation
51. Составить карту tenant/workspace identity flows
52. Проверить middleware и route guards
53. Проверить DB schema tenant keys и constraints
54. Проверить все tenant-scoped queries
55. Проверить repository/data access boundaries
56. Проверить background jobs и queue payload tenant context
57. Проверить cache keys и storage paths
58. Проверить exports/imports и file access tenant scope
59. Проверить cross-tenant negative tests
60. Сверить тесты с PostgreSQL live run logs
### Блок 7: Security и authorization
61. Инвентаризировать authn/authz middleware
62. Проверить RBAC/ABAC enforcement points
63. Проверить own/team/org scopes
64. Проверить privilege escalation negative tests
65. Проверить session/token lifecycle suites
66. Проверить secrets handling и keyring fail-closed logs
67. Проверить prompt injection и HTTP hygiene suites
68. Проверить audit logging и sensitive data exposure tests
69. Сверить AUDIT-008/009 evidence и текущие статусы
70. Не закрывать finding без exact SHA и passing proof
### Блок 8: Database и интеграционные проверки
71. Сопоставить все DB test scripts и suites
72. Проверить реальные PostgreSQL integration tests
73. Проверить migration execution logs
74. Проверить transaction/rollback tests
75. Проверить concurrency/deadlock handling tests
76. Проверить PostgreSQL 16 acceptance
77. Проверить PostgreSQL 17 acceptance
78. Проверить disposable DB cleanup
79. Проверить recovery/idempotency/replay tests
80. Отделить mocks/unit tests от live DB evidence
### Блок 9: Покрытие и целостность проверок
81. Проверить test discovery и suite counts
82. Сверить expected suites с фактически executed suites
83. Проверить coverage thresholds и отчёты
84. Найти skipped/todo/only tests и исключения
85. Проверить изменения конфигурации, скрывающие тесты
86. Проверить workflow path filters и trigger coverage
87. Проверить permissions и action pinning как наблюдения, без изменений
88. Проверить артефакты и retention
89. Сформировать gap matrix: PASS/FAIL/NOT RUN/BLOCKED
### Блок 10: Итоговая доказательная сдача
91. Сформировать findings с severity и точными путями/строками
92. Для каждого finding приложить источник и commit SHA
93. Составить tenant isolation verdict
94. Составить AST/typechecker verdict
95. Составить DB/security test verdict
96. Составить CI completeness verdict
97. Зафиксировать риски, которые нельзя подтвердить по Actions
98. Сохранить handoff в Coordination inbox
99. Проверить fetch handoff и все ссылки/SHA
100. Выдать один финальный отчёт без промежуточных сообщений

## Формат итогового handoff
Сохрани один файл в `docs/coordination/handoffs/inbox/` с именем `CORE-GITHUB-NATIVE-VERIFICATION-HANDOFF-20261228.md`.
В handoff включи: статус COMPLETE/BLOCKED; exact main/PR SHA; inventory проверок; таблицу workflow/run/job/step/conclusion; все run IDs и URL; ссылки на логи и artifacts; PASS/FAIL/NOT RUN/BLOCKED по каждому критерию; конкретные findings с путями и строками; список ограничений GitHub API; что именно осталось непроверенным; однозначный verdict по безопасности/merge readiness. Приложи evidence manifest и отметь каждый из 100 этапов.

**Критерий завершения:** завершённым считается только аудит с доказательствами выполнения всех применимых проверок на точном актуальном SHA. Если GitHub Actions не запускал нужную проверку, итоговый статус этой проверки — NOT RUN/BLOCKED, а общий handoff не может называться PASS.
