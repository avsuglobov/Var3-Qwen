# Z.ai — независимая CORE-проверка после интеграции Tenant isolation

**Task ID:** CORE-POST-MERGE-READINESS-20261228  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Роль:** CORE — Architecture, Security, DB and System Changes  
**Тип:** read-only post-merge verification + next-work decomposition  
**Объём:** ровно 120 обязательных этапов  
**Целевая база:** live `main` на момент старта; SHA получить заново из GitHub  
**Координация:** live branch `Coordination`  
**Результат:** один полный handoff в `docs/coordination/handoffs/inbox/` в ветке `Coordination`.

## Цель задания
Провести независимую проверку текущего состояния CORE после объединения PR #164 в CORE integration branch и последующего merge PR #165 в `main`. Подтвердить фактическое состояние hosted Tenant acceptance, определить, какие гарантии Tenant/Workspace действительно подтверждены на текущем `main`, повторно оценить остаточные архитектурные риски CORE и предложить следующий ограниченный порядок работ с чёткими acceptance criteria.

Это не повтор PR #164 и не задание на исправление его старых ошибок. PR #164 закрыт и merged; исторические сведения о его первоначальных FAIL нельзя переносить на текущий main. Зелёный CI не является автоматическим доказательством полной SaaS/production готовности, закрытия AUDIT-008/AUDIT-009 или разрешением на customer-data admission.

## Обязательный стартовый шлюз
До любого анализа, планирования, редактирования или запуска проверок прочитай `MASTER_DEVELOPMENT_ROADMAP.md` и выполни `docs/coordination/AGENT_MANDATORY_GATE.md` в ветке `Coordination` целиком. Не начинай задачу до фиксации стартовой сверки и проверки blocker/approval. Если документ недоступен или требование невыполнимо — остановись со статусом BLOCKED.

Дополнительно обязательно прочитай live `LIVE_BRANCH_REGISTRY.md` и все документы, перечисленные в AGENT_MANDATORY_GATE.md. Не используй исторические branch names/SHA как текущие. Сверь live Coordination HEAD, main HEAD, актуальные handoffs, decisions, blockers и approval boundaries. Зафиксируй стартовый baseline до начала анализа.

## Полномочия и ограничения
- Это **read-only** архитектурная и evidence-проверка. Не изменяй продуктовый код, tests, workflows, SQL, migrations, infrastructure, configuration или repository settings.
- Разрешено читать GitHub source, diffs, PR metadata, workflow runs/jobs, safe logs и redacted artifacts.
- Не запускай тесты, SQL, DDL, миграции, fixture, backup/restore, deployment или подключение к любой БД. Не используй production/shared/staging credentials или данные.
- Единственное разрешённое создание — собственный handoff-файл в live ветке `Coordination`. Не редактируй общие registers/roadmaps.
- Не создавай ветки или PR; не меняй `main`; не merge/rebase/cherry-pick/force-push; не выполняй route admission, TM/TAC provisioning, payment/provider activation.
- Не ослабляй authentication, RBAC, Tenant/Workspace fencing, API-key guards, webhook admission или required checks.
- Не объявляй production/customer-data readiness только по зелёному CI. Не выдумывай owner approvals, Data Owner mappings, test identities, RPO/RTO, quotas или юридические подтверждения.
- Если evidence недоступно, укажи NOT RUN/BLOCKED и конкретную причину; не подменяй его предположениями или старым отчётом.

## 120 обязательных этапов
1. Получить доступ к репозиторию; при недоступности остановиться BLOCKED.
2. Открыть live Coordination и зафиксировать HEAD SHA.
3. Полностью прочитать AGENT_MANDATORY_GATE.md.
4. Полностью прочитать MASTER_DEVELOPMENT_ROADMAP.md.
5. Прочитать PROJECT_NEXT_STEPS.md и BRANCH_SYNC_MATRIX.md.
6. Прочитать README.md, WORKSTREAMS.md и LIVE_BRANCH_REGISTRY.md.
7. Прочитать HANDOFF_REGISTER.md и HANDOFF_TEMPLATE.md.
8. Прочитать DECISIONS.md и BLOCKERS.md.
9. Прочитать INTEGRATION_STATUS.md, INTEGRATION_CONTRACTS.md, BASELINE.md и MIGRATION_REGISTER.md.
10. Прочитать все актуальные CORE handoffs по Tenant isolation и PR #164/#165.
11. Прочитать CORE-COMPREHENSIVE-REVIEW.md и установить SHA его выводов.
12. Прочитать CORE-P0-REPORT-20261227.md; отделить план от выполненной работы.
13. Проверить наличие последнего CORE mission report и не подменять его другим документом.
14. Получить live main HEAD SHA.
15. Проверить live PR #164 metadata и merge status.
16. Проверить live PR #165 metadata и merge status.
17. Подтвердить точные merge SHAs PR #164 и #165.
18. Проверить актуальные CORE branches и их назначение.
19. Сверить branch inventory с LIVE_BRANCH_REGISTRY.md.
20. Зафиксировать стартовый baseline: Task ID, Coordination SHA, main SHA, scope, approvals и blockers.
21. Получить workflow runs на точном main SHA.
22. Проверить, что run 52246874705 относится к integration SHA.
23. Проверить, что run 52246874732 относится к integration SHA.
24. Получить полный список jobs обоих runs.
25. Сверить conclusion каждого job, включая required gate и matrix jobs.
26. Проверить Tenant acceptance PostgreSQL 16.
27. Проверить Tenant acceptance PostgreSQL 17.
28. Проверить real-HTTP Tenant acceptance PostgreSQL 16.
29. Проверить real-HTTP Tenant acceptance PostgreSQL 17.
30. Проверить TypeScript Compiler API AST/call-graph job.
31. Проверить typecheck, lint, color checks и production build.
32. Проверить REST API E2E и полный test job, если он предусмотрен workflow.
33. Проверить W-4 entitlement PG16 и PG17.
34. Проверить security jobs R4, R4b и R5.
35. Проверить отсутствие skipped обязательных jobs и обходов continue-on-error.
36. Проверить доступность и срок хранения workflow artifacts.
37. Проверить tenant-http-pg16 и tenant-http-pg17 artifacts.
38. Проверить tenant-vitest-pg16, tenant-vitest-pg17 и core-ast artifacts.
39. Просматривать только redacted evidence; не раскрывать credentials.
40. Составить матрицу SHA → workflow → job → result → evidence URL.
41. Проверить diff PR #164 и список вошедших в main файлов.
42. Проверить diff PR #165 и список вошедших в main файлов.
43. Убедиться, что Tenant assertions не были отключены или сокращены.
44. Проверить, что real-HTTP matrix запускает production runtime на PG16/17.
45. Проверить зависимость required-gate от обеих real-HTTP jobs.
46. Проверить, что JSON artifacts создаются и не содержат секретов.
47. Отделить CI PASS от гарантий, которые он не доказывает.
48. Зафиксировать итог CI verdict и точные основания.
49. Не повторять старые FAIL PR #164 как текущий статус.
50. Не запускать тесты и не менять workflows в этом задании.
51. Найти CredentialsFile schema и authBlockSchema на текущем main.
52. Проверить envelope version, credentials и вложенный auth block.
53. Найти real-HTTP fixture generator и сверить его с schema.
54. Проверить, что fixture regression test валидирует schema.
55. Проследить secrets runtime read path и auth block loading.
56. Проверить обработку parsing/decryption failures и fallback behavior.
57. Проверить только synthetic identities и ephemeral secrets.
58. Проверить отсутствие credentials в logs/artifacts/reports.
59. Зафиксировать тесты, подтверждающие fixture/runtime contract.
60. Не менять authentication semantics и fixtures.
61. Проследить login, session creation и session lookup paths.
62. Проверить cookie attributes, expiry, logout и revocation contracts.
63. Установить место хранения account identity и session authority.
64. Проверить, доказана ли cross-instance session visibility.
65. Проверить конкурирующие read-modify-write риски для session state.
66. Найти auth guards и их порядок относительно Tenant resolution.
67. Составить список auth/session risks с file paths и exact SHA.
68. Разделить доказанные дефекты, гипотезы и неизвестное.
69. Не предлагать ослабление authentication/session checks.
70. Сформировать отдельную acceptance matrix Auth/Session.
71. Найти Tenant context resolver и все callers.
72. Проследить identity, Tenant, membership и Workspace validation order.
73. Проверить ALS context на всём async handler path.
74. Проверить поведение при отсутствующем ALS context.
75. Найти DEFAULT_WORKSPACE_ID fallback и все consumers.
76. Разделить customer data access и system/default access.
77. Проверить generation_epoch на protected request paths.
78. Проверить generation_epoch на Workspace switch paths.
79. Проверить generation_epoch на API-key paths.
80. Проверить epoch на first/additional Workspace provisioning.
81. Проверить stale/future/mismatched epoch handling.
82. Проверить membership revocation на следующем protected request.
83. Составить route × method × principal × Tenant/Workspace scope inventory.
84. Проверить полноту AST Store consumer inventory; grep не выдавать за AST.
85. Найти direct Store consumers, обходящие стандартные guards.
86. Проверить API v1 guard и Workspace binding API keys.
87. Проверить spoofed workspaceId в body/query/headers.
88. Проверить cross-Tenant read/update/delete и list/search/notification assertions.
89. Проверить response bodies и ownership, а не только HTTP status.
90. Проверить SQL evidence физического разделения данных из уже сохранённых artifacts.
91. Проверить параллельные A/B requests на context leakage по существующим evidence.
92. Проверить restart evidence и default-pool sentinel assertions.
93. Составить остаточную матрицу AUDIT-008/AUDIT-009.
94. Не объявлять AUDIT-008/009 закрытыми только из-за CI PASS.
95. Не выполнять SQL, DDL, migrations, fixture execution или DB connections.
96. Проверить Tenant/Workspace migrations и constraints по исходникам.
97. Проверить workspace_kv tenant/workspace keying и persistence design.
98. Проверить search_docs workspace scoping и rebuild contract.
99. Определить process-local Map/write-behind dependencies.
100. Проверить, доказан ли durable commit до успешного HTTP response.
101. Проверить concurrency/versioning и idempotency contracts.
102. Проверить наличие multi-process read-after-write/lost-update evidence.
103. Проверить backup/PITR scripts и наличие фактического restore evidence.
104. Не считать backup workflow доказательством restore readiness.
105. Составить P0-E Storage gap matrix без запуска операций.
106. Проверить связь AI provider usage capture с Tenant/Workspace.
107. Проверить вызовы credit reserve/settle/release из AI execution path.
108. Проверить provider-attempt reconciliation и unknown outcomes.
109. Проверить usage ledger attribution и idempotency.
110. Не выдумывать AI limits/exhaustion policy; зафиксировать owner decisions.
111. Проверить SaaS Import backend и подтверждённый UI consumer.
112. Проверить Support ticket create/read/ack и notification dispatch.
113. Не заявлять Support dispatch/SLA без evidence.
114. Проверить Platform Operator grant и privilege boundaries.
115. Проверить TM/TAC fail-closed behavior и route admission restrictions.
116. Проверить TC-W4-001/002 и TC-0201…TC-0205 approval status.
117. Не подменять signed Data Owner mappings synthetic fixtures.
118. Проверить, что shared DDL/provisioning остаются approval-gated.
119. Сверить выводы с owner decisions и blockers.
120. Составить CORE workstream matrix со статусами и evidence.

## Формат итогового handoff
Создай `docs/coordination/handoffs/inbox/CORE-POST-MERGE-READINESS-20261228.md`. Если путь уже занят — используй новый уникальный суффикс, не перезаписывай чужой файл.

Включи:
1. Executive summary для владельца: подтверждённое, неподтверждённое и общий CORE verdict.
2. Start/end Coordination SHA, exact main SHA и PR #164/#165 merge SHAs.
3. Workflow run IDs, tested SHA, job-by-job PASS/FAIL/SKIPPED/NOT RUN и ссылки на evidence.
4. Матрицу workstreams: Auth/Session, Tenant/Workspace, Authorization, API contracts, Storage, AI accounting, Import, Support, Platform Operator, TM/TAC, migrations/DR.
5. Остаточный статус AUDIT-008 и AUDIT-009; не закрывай их без достаточного независимого evidence.
6. Таблицу архитектурных рисков: доказанный факт / гипотеза / неизвестное, влияние, evidence и следующий тест.
7. Owner decisions и внешние approvals, реально блокирующие дальнейшие действия.
8. Очередь следующих CORE tasks: Task ID, узкий scope, зависимости, acceptance criteria, независимый reviewer и требуемое owner approval.
9. Подтверждение, что код/tests/workflows/DB/infrastructure не менялись и запрещённые операции не выполнялись.
10. Точные GitHub permalinks, PR, runs, jobs и artifacts; все выводы привязать к SHA.

## Definition of Done
- Все 120 этапов пройдены либо каждый невыполненный этап помечен BLOCKED/NOT RUN с конкретной причиной.
- Текущий main и Coordination проверены live; исторические статусы отделены от текущих.
- PR #164/#165 и hosted evidence проверены на точных SHA.
- Остаточные Tenant/Workspace, Storage, Auth/Session и AI risks не скрыты за CI PASS.
- Подготовлен следующий bounded CORE work order без самовольного старта реализации.
- Handoff сохранён и повторно fetched из live Coordination; до подтверждения fetch статус не выше READY FOR COORDINATOR REVIEW.
- Никаких изменений продуктового кода, тестов, CI, БД или инфраструктуры не выполнено.
