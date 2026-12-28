# CORE — EXECUTION ENVIRONMENT UNBLOCK AND AST READINESS ASSESSMENT — 20261228

**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Ветка хранения задания:** `Coordination`  
**Режим:** строго read-only по продукту; разрешена публикация только собственного handoff в Coordination.  
**Цель:** устранить повторяющуюся блокировку AST-аудита не изменяя продукт: найти доступный изолированный способ выполнить анализ или выдать точный минимальный ресурсный запрос владельцу.

## Обязательные правила

- Разрешено: read-only проверка репозитория/среды и создание одного handoff-файла в Coordination.
- Запрещено: product code, tests, package files, lockfiles, CI/workflows, DB/migrations, fixtures, branches, PRs, repository settings, merge, deploy, production access.
- Запрещено запускать CI, создавать runner/Codespace или изменять настройки доступа.
- Не повторяй прежний blocker report без новых проверок.
- Не используй глобальный TypeScript вместо версии lockfile.
- Не помечай неизвестные метрики нулями.
- Если среда не изменилась, прекрати бесполезные повторные попытки и подготовь конкретный resource specification.

## Этапы выполнения

### A. Повторный preflight и authority

1. Прочитай AGENT_MANDATORY_GATE.md и зафиксируй применимые ограничения.
2. Прочитай CORE-READONLY-AST-MAIN-APPROVAL-20261228.md целиком.
3. Прочитай CORE-READONLY-AST-MAIN-HANDOFF-20261228.md целиком.
4. Прочитай предыдущие CORE AST handoffs и remediation design, отделяя исторические результаты от текущих.
5. Проверь live main SHA и tree SHA через GitHub metadata.
6. Проверь live Coordination SHA и наличие текущего задания.
7. Подтверди, что единственная разрешённая цель анализа — точный main SHA.
8. Зафиксируй дату/время и используемые источники.
9. Составь перечень разрешённых и запрещённых операций.
10. При изменении main SHA остановись и пересогласуй target через новый handoff.
### B. Диагностика фактической среды

11. Зафиксируй рабочую директорию.
12. Проверь наличие git executable.
13. Проверь наличие Node.js и версию.
14. Проверь наличие npm и версию.
15. Проверь наличие TypeScript global и версию.
16. Проверь наличие локального node_modules/typescript.
17. Проверь npm cache без изменения исходников.
18. Проверь DNS для github.com.
19. Проверь DNS для registry.npmjs.org.
20. Проверь доступность GitHub HTTPS без передачи секретов.
21. Проверь доступность npm registry без установки пакетов.
22. Проверь наличие tar/unzip и допустимых средств распаковки.
23. Проверь наличие временного каталога вне репозитория.
24. Проверь возможность записи только во временный каталог.
25. Проверь наличие контейнерного runtime, не запускай контейнер.
26. Проверь доступные переменные окружения, не выводя секреты.
27. Зафиксируй каждую команду и безопасно отредактированный результат.
28. Не интерпретируй отсутствие инструмента как нулевое число файлов.
29. Сопоставь результаты с предыдущим CORE handoff.
30. Определи, изменилась ли среда с прошлого задания.
### C. Проверка доступных каналов получения исходников

31. Проверь GitHub connector capabilities, доступные именно в текущем агентском окружении.
32. Отдели read-only metadata/file fetch от shell/checkout capabilities.
33. Проверь, поддерживается ли скачивание точного commit archive в текущем окружении.
34. Проверь, можно ли получить tree/blob metadata точного main SHA.
35. Проверь, можно ли извлечь полный список файлов без checkout.
36. Оцени, достаточен ли API-only анализ для Compiler API; если нет, явно докажи почему.
37. Проверь наличие уже доступного локального зеркала репозитория.
38. Проверь наличие pre-provisioned source snapshot.
39. Проверь наличие существующего разрешённого Codespaces/runner resource.
40. Не создавай Codespace, runner, branch или workflow.
41. Проверь наличие уже существующего runner workflow, не запускай его.
42. Проверь наличие готового артефакта исходников от точного SHA.
43. Проверь происхождение, SHA и дату любого найденного артефакта.
44. Исключи артефакты от PR head или Coordination вместо main.
45. Составь матрицу каналов: доступен / недоступен / не проверяем.
46. Для каждого канала приложи фактическое доказательство.
47. Не считай публичность репозитория доказательством сетевого доступа.
48. Не считай наличие GitHub API connector доказательством доступа к файловой системе.
49. Определи минимальный набор ресурсов для исполняемого checkout.
50. Зафиксируй единственный наиболее реалистичный путь выполнения.
### D. Toolchain integrity

51. Повторно прочитай web/package.json на точном main SHA.
52. Повторно прочитай web/package-lock.json на точном main SHA.
53. Повторно прочитай web/tsconfig.json на точном main SHA.
54. Извлеки lockfile-resolved TypeScript version и integrity.
55. Подтверди точный Node engine constraint.
56. Подтверди lockfile version.
57. Проверь, существуют ли локально lockfile-resolved TypeScript bytes.
58. Не подменяй pinned TypeScript глобальной версией.
59. Не выполняй npm install, npm ci или lifecycle scripts.
60. Определи, какие зависимости нужны только для Compiler API.
61. Определи, какие зависимости нужны для полного project graph.
62. Раздели минимальный AST toolchain и полный web build toolchain.
63. Укажи, какие зависимости нельзя восстановить без сети или cache.
64. Сформируй toolchain manifest без секретов.
65. Зафиксируй checksum доступных бинарных файлов, если они есть.
### E. Безопасные альтернативы и ограничения

66. Оцени точный GitHub source archive как вход для временного read-only checkout.
67. Оцени pre-provisioned runner с network egress disabled после загрузки артефакта.
68. Оцени заранее подготовленный dependency cache с lockfile integrity verification.
69. Оцени disposable VM с immutable source snapshot.
70. Оцени внешний агентский runner только при доказуемой изоляции.
71. Для каждого варианта укажи минимальные permissions.
72. Для каждого варианта укажи, какие данные могут покинуть runner.
73. Для каждого варианта укажи, как исключить production credentials.
74. Для каждого варианта укажи, как подтвердить точный commit SHA.
75. Для каждого варианта укажи, как подтвердить отсутствие source mutations.
76. Не предлагай добавление workflow в обход approval.
77. Не предлагай изменения package scripts или lockfile.
78. Не предлагай отключение security controls.
79. Не предлагай запуск анализа на PR head вместо main.
80. Выбери вариант с наименьшими правами и минимальной поверхностью риска.
### F. Подготовка исполнимого AST-плана

81. Определи точную команду/entrypoint будущего Compiler API scanner.
82. Определи конфигурацию проекта, которую scanner должен загрузить.
83. Определи правила исключения generated files и test-only code.
84. Определи сбор всех tsconfig projects в репозитории.
85. Определи необходимость Next.js generated types.
86. Определи метрики Program root files.
87. Определи метрики parsed source files.
88. Определи Store imports и direct callsites.
89. Определи raw driver imports и callsites.
90. Определи caller/callee symbol resolution.
91. Определи resolved и unresolved call edges.
92. Определи route-to-Store reachability.
93. Определи worker/job/timer/callback reachability.
94. Определи default namespace fallback paths.
95. Определи auth guard async boundary paths.
96. Определи API v1 handler async boundary paths.
97. Определи explicit runWithWorkspace coverage.
98. Определи fail-closed paths for missing context.
99. Определи control-plane exceptions и их обоснование.
100. Определи reproducibility format JSON/CSV/Markdown.
101. Определи source-tree before/after immutability proof.
102. Определи минимальный набор AST smoke assertions.
103. Определи критерии, при которых scanner обязан остановиться.
104. Не объявляй AST завершённым без Program, TypeChecker и машиночитаемого output.
### G. Риск-реестр и решение владельцу

105. Сведи блокеры в отдельную таблицу.
106. Раздели блокеры доступа, toolchain и методологии.
107. Укажи, какие блокеры устранимы в текущем окружении.
108. Укажи, какие требуют внешнего runner/resource.
109. Укажи, какие требуют отдельного owner approval.
110. Сохрани AUDIT-008 как OPEN / NOT VERIFIED.
111. Сохрани AUDIT-009 как OPEN / NOT VERIFIED.
112. Сохрани Tenant Isolation как NOT VERIFIED.
113. Сохрани SaaS customer-data admission как NO-GO.
114. Не понижай severity на основании отсутствия новых данных.
115. Сопоставь старые исторические runtime результаты с текущей неизвестностью.
116. Сформулируй минимальное действие, которое требуется от владельца.
117. Не проси владельца запускать shell commands.
118. Не перекладывай на владельца координацию технических шагов.
119. Сформируй однозначный go/no-go для повторного AST запуска.
### H. Проверка качества и публикация

120. Проверь, что каждый этап имеет статус и evidence pointer.
121. Проверь, что ни один PASS не основан только на намерении.
122. Проверь точность всех SHA и версий.
123. Проверь отсутствие секретов и персональных данных.
124. Проверь, что handoff не утверждает AST выполненным.
125. Проверь, что remediation предложения не выданы за применённые исправления.
126. Сохрани handoff только в docs/coordination/handoffs/inbox/.
127. Не редактируй shared registers.
128. Не меняй product source, tests, workflows, DB или migrations.
129. Не создавай ветки, PR, tags или releases.
130. Повторно fetch созданный handoff и проверь его полный текст.
131. Укажи точное количество этапов и статусов.
132. Укажи SHA handoff commit и URL.
133. Заверши коротким owner decision request без технического жаргона.

## Обязательный handoff

Создай `docs/coordination/handoffs/inbox/CORE-AST-EXECUTION-ENVIRONMENT-READINESS-HANDOFF-20261228.md`. Обязательно приложи точный список минимальных ресурсов/доступов, чтобы отдельный исполнитель мог выполнить исходное разрешённое read-only AST задание. Не меняй исходное задание и не считай AST выполненным.

**Итого:** 133 обязательных этапов. Каждый этап должен иметь статус PASS / PARTIAL / BLOCKED / NOT APPLICABLE и ссылку на доказательство; PASS без проверяемого артефакта запрещён.
