# CORE — P0 Tenant Isolation: implementation-ready patch package и доказательная closure matrix

**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Программа:** следующий execution-ready пакет после комплексного remediation block  
**Результаты:** только ветка `Coordination`, handoff в `docs/coordination/handoffs/inbox/`  

## Цель

Подготовить точный, привязанный к текущему main SHA пакет исправлений для AUDIT-008/AUDIT-009 и остальных CORE findings. Главный приоритет — canonical awaited Workspace context boundary для cookie-session и API v1, запрет tenant-data fallback в default namespace, контролируемый system scope, migration safety и обязательная runtime A/B изоляция. Если AST runner недоступен, честно зафиксировать BLOCKED и использовать только явно обозначенный source-level evidence, не заявляя AST completion.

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

## Этапы выполнения (121)

1. Получить live refs main и Coordination, записать SHA и UTC timestamp.
2. Повторно получить PR #136 metadata и проверить state/head/base.
3. Прочитать PR #136 body и все доступные audit files из его head ref.
4. Прочитать CORE-P0-TI-01 handoff целиком и сохранить его ограничения.
5. Прочитать CORE 159-stage program целиком и определить незакрытые этапы.
6. Получить live inbox и проверить, появился ли ответ на 159-stage программу.
7. Если ответа нет, не выдавать предыдущий BLOCKED report за новый результат.
8. Определить доступный агенту checkout/runtime/runner и приложить воспроизводимое доказательство.
9. Если checkout недоступен, составить список конкретных недостающих capabilities и владельца их предоставления.
10. Не имитировать TypeScript AST анализ через grep или ручное чтение.
11. Если checkout доступен, проверить detached checkout exact main SHA.
12. Зафиксировать git status и убедиться, что checkout чистый.
13. Установить Node/npm версии и lockfile package manager.
14. Установить именно TypeScript 5.9.3 из lockfile.
15. Проверить integrity lockfile и отсутствие незакоммиченных package changes.
16. Построить Compiler API Program по всем app/server/worker tsconfig projects.
17. Построить TypeChecker и записать diagnostic counts.
18. Сформировать AST manifest Store/DB/search callsites.
19. Сформировать symbol-resolved caller/callee graph.
20. Разрешить aliases, barrel exports, re-exports и static dynamic imports.
21. Отдельно перечислить unresolved dynamic edges.
22. Разметить все route handlers, server actions, API v1 handlers и webhooks.
23. Проследить cookie-session guardApi цепочку до каждого Store call.
24. Проследить API key guardV1/withV1 цепочку до каждого Store call.
25. Для каждой цепочки зафиксировать все await boundaries.
26. Проверить ALS instance identity во всех server bundles.
27. Сопоставить enterWith и runWithWorkspace usages.
28. Проверить, что handler Promise исполняется внутри ALS.run scope.
29. Проверить nested promises и Promise.all propagation.
30. Проверить callbacks, timers, queue handlers и event listeners.
31. Проверить retries и error handlers на выход из tenant scope.
32. Проверить early return и throw paths.
33. Проверить request concurrency на отсутствие context bleed.
34. Проверить v1 handler invocation context.
35. Проверить durable resolver result binding to validated tenant/workspace.
36. Проверить, что клиентский workspace ID не считается доверенным.
37. Проверить revocation/expiry/disabled API key paths.
38. Проверить missing tenant mapping fail-closed behavior.
39. Инвентаризировать все Store facade methods.
40. Инвентаризировать raw driver и raw SQL callsites.
41. Классифицировать raw driver calls как control-plane или tenant-data.
42. Проверить каждый tenant-data call на explicit validated scope.
43. Проверить DEFAULT_WORKSPACE_ID fallback и все callers.
44. Разделить legitimate system namespace operations от tenant data operations.
45. Составить перечень callers, которым нужен system-scoped capability.
46. Проверить transaction callbacks и nested transactions.
47. Проверить bulk read/write/delete operations.
48. Проверить list/count/pagination/filter operations.
49. Проверить search index selection and result hydration.
50. Проверить notifications and unread counters.
51. Проверить file metadata, object storage paths and signed URLs.
52. Проверить caches and memoized loaders.
53. Проверить export/import and report generation.
54. Проверить scheduled jobs and workflow scheduler.
55. Проверить search restore/sync and index rebuild jobs.
56. Проверить public webhook handlers.
57. Проверить billing/payment callbacks and invoice records.
58. Проверить tenant provisioning and lifecycle flows.
59. Проверить operator/control-plane routes.
60. Сформировать data classification matrix.
61. Сформировать complete entrypoint-to-persistence graph.
62. Для AUDIT-008 сформировать root-cause proof chain по live source.
63. Для AUDIT-009 сформировать root-cause proof chain по live source.
64. Сопоставить AST graph с run-003 S1-S12 runtime evidence.
65. Отметить какие старые runtime claims не подтверждены на текущем SHA.
66. Сформировать exact minimal change set для guardApi boundary.
67. Сформировать exact minimal change set для guardV1/withV1 boundary.
68. Оценить API compatibility и behavior of unauthorized requests.
69. Определить как передавать Workspace context в background jobs.
70. Предложить API для явного system scope с least privilege.
71. Предложить fail-closed semantics для context-free Store access.
72. Предложить безопасное устранение silent default fallback.
73. Не ломать bootstrap/control-plane resolver до установки tenant scope.
74. Спроектировать безопасное разделение control-plane и tenant-data storage access.
75. Сформировать migration plan для default namespace.
76. Сформировать quarantine plan для records без proven owner.
77. Определить provenance rules для tenant ownership mapping.
78. Определить dry-run output schema и checksums.
79. Определить rollback and restore checkpoints.
80. Определить post-migration reconciliation invariants.
81. Сформировать patch sequence по независимым reviewable waves.
82. Для каждого файла указать exact current lines and proposed change.
83. Подготовить patch diff только как артефакт в Coordination, не применять к product branch.
84. Сформировать unit test plan для context boundary.
85. Сформировать integration test plan для cookie-session A/B.
86. Сформировать integration test plan для API key A/B.
87. Сформировать concurrent isolation test with barriers.
88. Сформировать CRUD cross-tenant negative tests.
89. Сформировать list/count/search isolation tests.
90. Сформировать notification isolation tests.
91. Сформировать storage/file isolation tests.
92. Сформировать background worker isolation tests.
93. Сформировать missing-context fail-closed tests.
94. Сформировать default namespace non-access tests.
95. Сформировать invalid/revoked key and mapping mismatch tests.
96. Сформировать production-built Next runtime test protocol.
97. Сформировать disposable PostgreSQL 16/17 test matrix.
98. Сформировать physical namespace SQL assertions.
99. Сформировать test fixture isolation and cleanup protocol.
100. Сформировать mutation/fault injection scenarios for lost ALS context.
101. Сформировать retry/idempotency/recovery tests for job execution.
102. Сформировать evidence format with exact SHA and artifact hashes.
103. Сформировать required CI checks for tenant isolation.
104. Проверить, что тесты запускаются на реальном HTTP server, не только direct function calls.
105. Проверить, что тестовый harness не использует shared demo fixtures.
106. Сформировать remediation matrix для AUDIT-002, 010, 011, 012.
107. Сформировать remediation matrix для entitlement and quota runtime gaps.
108. Отделить daily AI limit от subscription-period credits.
109. Не придумывать numeric quotas or overage behavior.
110. Сформировать SSRF validation plan для outbound URLs and AI baseUrl.
111. Сформировать security threat model shared SaaS tenancy.
112. Сформировать data flow map for PII, prompts, files and integrations.
113. Сформировать owner approvals required before each code/test/DB wave.
114. Сформировать rollback and kill-switch plan.
115. Сверить каждый finding с current main and mark fixed/open/not verified.
116. Подготовить residual risk register.
117. Подготовить owner-facing P0 implementation decision package.
118. Подготовить handoff с complete stage ledger и доказательствами.
119. Указать отдельно AST status, AUDIT-008, AUDIT-009 и overall SaaS admission verdict.
120. Не объявлять Tenant Isolation PASS без runtime A/B доказательств.
121. Не выполнять product, tests, CI, DB, migration, branch, PR или deploy mutations без отдельного approval.

## Условия завершения

Задание завершено только при наличии полного ledger всех 121 этапов, ссылок на источники, точных SHA, конкретных patch proposals, тестовой матрицы, rollback plan, owner approval gates и residual risks. В конце дать короткий verdict: что доказано, что исправлено (только если реально было разрешено и выполнено), что осталось BLOCKED/NOT VERIFIED и какое точное решение требуется от владельца. Все результаты сохранить в новом handoff документе в Coordination.
