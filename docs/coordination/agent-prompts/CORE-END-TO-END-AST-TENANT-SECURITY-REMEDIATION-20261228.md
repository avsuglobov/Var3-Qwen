# CORE — End-to-End AST, Tenant Isolation, Security и Backend Remediation

Дата задания: 2026-12-28
Репозиторий: `avsuglobov/Var3-Qwen`
Исходная ветка аудита: `main`
Известный baseline main SHA: `bf9391cc7f2c772fd0f2587098a0793fb3f18394` — обязательно перепроверь live перед началом.
Предыдущая Coordination HEAD: `257ea987e7ab8a5dcf71c9fbde35d5890131e035` — справочно, перепроверь.
Прочитай перед работой:
- `docs/coordination/agent-prompts/CORE-PORTABLE-AST-EXECUTION-PACKAGE-20261228.md`
- `docs/coordination/handoffs/inbox/CORE-PORTABLE-AST-EXECUTION-PACKAGE-HANDOFF-20261228.md`
- `docs/coordination/handoffs/inbox/CORE-AST-EXECUTION-ENVIRONMENT-READINESS-HANDOFF-20261228.md`
- связанные CORE audit registers и предыдущие handoffs.

## Цель
Не повторять подготовительный инвентаризационный отчёт. Выполнить реальный воспроизводимый TypeScript Compiler API / AST / TypeChecker / call-graph аудит всего exact main snapshot, доказать Tenant Isolation и authorization boundaries, устранить подтверждённые дефекты в отдельной ветке и довести весь обязательный набор backend/security/DB тестов до PASS. Предыдущие попытки не создали Program/TypeChecker/call graph; Tenant Isolation остаётся NOT VERIFIED, SaaS customer-data admission — NO-GO. Эти статусы нельзя менять без фактических доказательств.

# ОБЯЗАТЕЛЬНЫЙ РЕЖИМ ВЫПОЛНЕНИЯ — БЕЗ ПРОМЕЖУТОЧНЫХ ОТЧЁТОВ

Это законченная задача с ответственностью за результат. Не превращай её в серию мелких поручений и не останавливайся после диагностики.

**Запрет на промежуточную коммуникацию:** не отправляй владельцу промежуточные отчёты, проценты готовности, перечни выполненных этапов, вопросы «продолжать ли?» или handoff с незавершённой работой. Выполняй все этапы последовательно самостоятельно. После каждого сбоя анализируй первопричину, исправляй её и продолжай. Отчёт владельцу — только один, финальный, после завершения всего объёма.

**Обязательное условие качества:** все применимые обязательные тесты и проверки должны завершиться PASS на exact итоговом commit SHA. Запрещено объявлять завершение при красных, skipped, cancelled, neutral или не запущенных обязательных проверках. Запрещено отключать тесты, удалять assertions, снижать coverage/порог, подменять интеграционные проверки unit mocks, использовать continue-on-error для сокрытия ошибок, маркировать недоступную проверку как PASS или менять продуктовую семантику ради зелёного CI.

**Цикл до результата:** полный запуск → сбор всех логов → root-cause analysis → исправление → повтор проблемного теста → повтор всего затронутого набора → повтор полного набора. Повторять цикл без ограничения числа итераций, пока всё не станет PASS. Если причина внешняя (недоступный runner, DNS, credentials, права, зависимость вне контроля), исчерпай безопасные альтернативы и диагностику; только тогда остановись с BLOCKED, приложив конкретное доказательство. Не выдавай такой результат за завершённый.

**Изменения и границы полномочий:** работай только в отдельной рабочей ветке, не изменяй main напрямую. В рамках этой задачи разрешены необходимые изменения исходного кода, тестов и CI в пределах своей роли, а также создание/обновление рабочих веток и draft PR для проверки. Запрещены merge, deploy, production actions, изменение GitHub repository/org settings, secrets, branch protection/rulesets и необратимые операции с данными. Изменения схемы БД допускаются только если необходимы для подтверждённого дефекта; сначала подготовь migration и тесты в отдельной ветке, не применяй к production. Не расширяй scope без технической необходимости.

**Финальная сдача:** один доказательный Markdown handoff в `docs/coordination/handoffs/inbox/`; обнови/создай необходимые audit artifacts в своей зоне. Укажи baseline и итоговый SHA, ветку/PR, полный список изменённых файлов, причины каждого изменения, все команды/версии, ссылки на каждый workflow run и artifact, результаты каждого обязательного теста, подтверждение отсутствия skipped checks, known limitations и точный BLOCKED перечень (если он есть). Приложи логи или ссылки на них. В handoff не называй работу завершённой, если хотя бы один обязательный gate не PASS.


## Обязательный объём — 110 этапов
### Контроль исходного состояния
1. Зафиксировать дату и время аудита.
2. Получить exact SHA ветки main.
3. Получить exact SHA ветки Coordination.
4. Проверить историю последних CORE handoff.
5. Сверить portable AST package и readiness handoff.
6. Проверить существующие audit registers.
7. Проверить текущие GitHub Actions runs.
8. Проверить доступные окружения и ограничения.
9. Сформировать immutable baseline manifest.
10. Зафиксировать все неизвестные без предположений.
### Воспроизводимое окружение
11. Определить требуемую версию Node.js.
12. Подтвердить Node >=22.12.
13. Подтвердить TypeScript 5.9.3 из lockfile.
14. Получить exact source snapshot main SHA.
15. Получить lockfile и dependency graph.
16. Подготовить offline package при доступности источников.
17. Проверить integrity каждого пакета.
18. Вычислить SHA-256 исходных файлов.
19. Сверить Git blob SHA и raw SHA-256.
20. Зафиксировать воспроизводимую инструкцию запуска.
### Полноценный TypeScript AST
21. Создать TypeScript Program по полному проекту.
22. Включить все workspace и project references.
23. Проверить compiler options.
24. Построить TypeChecker.
25. Собрать полный SourceFile inventory.
26. Проверить parse diagnostics.
27. Проверить semantic diagnostics.
28. Построить symbol index.
29. Построить import/export graph.
30. Сохранить машиночитаемые результаты AST.
### Call graph и точки входа
31. Найти все API route handlers.
32. Разобрать middleware цепочки.
33. Построить route-to-handler graph.
34. Найти store и repository callsites.
35. Найти прямые DB driver callsites.
36. Найти raw SQL и dynamic SQL.
37. Найти фоновые jobs и очереди.
38. Найти server actions и RPC entrypoints.
39. Связать entrypoints с data sinks.
40. Проверить полноту графа на контрольных выборках.
### Tenant isolation
41. Инвентаризировать tenant identity sources.
42. Проследить Tenant context от входа до БД.
43. Проследить Workspace context.
44. Проверить tenant-scoped reads.
45. Проверить tenant-scoped writes.
46. Проверить update/delete predicates.
47. Проверить joins и subqueries.
48. Проверить raw driver обходы.
49. Проверить cache keys и cache invalidation.
50. Проверить background jobs и async context.
### Авторизация и безопасность
51. Проверить authentication boundaries.
52. Проверить RBAC permission checks.
53. Проверить ABAC и own/team/org scopes.
54. Проверить object-level authorization.
55. Проверить IDOR/BOLA сценарии.
56. Проверить mass assignment.
57. Проверить validation и parsing boundaries.
58. Проверить secrets и credential handling.
59. Проверить logging и sensitive data exposure.
60. Проверить SSRF/path traversal/injection surfaces.
### Доказательные тесты
61. Сопоставить findings с существующими тестами.
62. Проверить unit coverage критических boundary.
63. Проверить integration coverage.
64. Проверить PostgreSQL 16.
65. Проверить PostgreSQL 17.
66. Добавить regression tests для подтверждённых дефектов.
67. Добавить adversarial cross-tenant tests.
68. Добавить negative authorization tests.
69. Запустить тесты без пропуска suite.
70. Сохранить raw logs и artifacts.
### Исправления
71. Ранжировать подтверждённые findings по риску.
72. Подготовить минимальные безопасные patches.
73. Вносить исправления только в отдельной рабочей ветке.
74. Не менять публичные контракты без обоснования.
75. Не ослаблять tenant predicates.
76. Не обходить типизацию и lint.
77. Не отключать security checks.
78. Не скрывать failures через retries без причины.
79. Добавлять regression test на каждый исправленный дефект.
80. Проверять diff после каждого логического пакета.
### Полный цикл проверок
81. Запустить typecheck.
82. Запустить lint.
83. Запустить полный unit test suite.
84. Запустить integration test suite.
85. Запустить DB migration tests PG16.
86. Запустить DB migration tests PG17.
87. Запустить API route tests.
88. Запустить security tests.
89. Запустить build.
90. Запустить полный CI-equivalent pipeline.
### Повторная верификация и hardening
91. Разобрать каждый failing test по первопричине.
92. Исправить первопричину каждого сбоя.
93. Повторить упавший тест изолированно.
94. Повторить весь suite после исправления.
95. Проверить отсутствие skipped tests.
96. Проверить отсутствие quarantined tests.
97. Проверить отсутствие test.only и аналогов.
98. Проверить отсутствие фиктивных mocks на security boundary.
99. Проверить diff на регрессии.
100. Повторить полный CI-equivalent pipeline до полного PASS.
### Итоговая фиксация
101. Сформировать findings register с evidence.
102. Обновить AST inventory и graph artifacts.
103. Обновить tenant isolation matrix.
104. Обновить audit status и residual risk.
105. Указать точный tested SHA.
106. Указать все команды и версии инструментов.
107. Приложить ссылки на CI runs и artifacts.
108. Указать PASS/FAIL для каждого обязательного suite.
109. Создать handoff с точным перечнем изменений.
110. Сделать финальную независимую проверку handoff.

## Дополнительные критерии приёмки
1. Реальный TypeScript Program и TypeChecker должны быть созданы из exact source snapshot и lockfile-resolved TypeScript 5.9.3; один manifest файлов или Git blob SHA не заменяет AST аудит.
2. AST/call graph должен связывать внешние entrypoints, middleware, auth context, tenant/workspace identity, repositories/stores, SQL/driver sinks и side effects.
3. Tenant Isolation проверяется позитивными и негативными тестами минимум для cross-tenant read/write/update/delete, nested relations, joins, raw driver, cache, jobs и async execution.
4. Для каждого finding — файл/строка/symbol, путь достижимости, exploit preconditions, impact, тест воспроизведения, patch и regression evidence.
5. Если runner или зависимости недоступны, не подменяй фактическое исполнение статическим анализом. Документируй exact blocker и использованные альтернативы.
6. В финале отдельно укажи решение по Tenant Isolation и SaaS customer-data admission. До доказанного полного прохождения всех security gates статус NO-GO сохраняется.

## Финальный handoff
Имя: `CORE-END-TO-END-AST-TENANT-SECURITY-REMEDIATION-HANDOFF-20261228.md`
Путь: `docs/coordination/handoffs/inbox/CORE-END-TO-END-AST-TENANT-SECURITY-REMEDIATION-HANDOFF-20261228.md`
Промежуточные отчёты владельцу запрещены. Единственная допустимая сдача — финальный handoff после полного цикла либо доказанного внешнего BLOCKED.
