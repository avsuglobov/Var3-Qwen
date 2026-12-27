# CORE — Var3-Qwen: сквозное устранение Tenant Isolation, Security, DB и SaaS-readiness дефектов

**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Основная база:** актуальный live `main` SHA (обязательно получить перед началом)  
**Результаты:** ветка `Coordination`, handoff в `docs/coordination/handoffs/inbox/`  
**Формат:** единая программа из 120+ этапов; не пропускать этапы, фиксировать статус каждого.

## Цель и критический приоритет

Устранить и доказательно закрыть весь CORE defect surface, начиная с подтверждённого AUDIT-008 Critical и AUDIT-009 High. Исторический run-003 сообщал о межтенантном чтении/изменении/удалении данных и default namespace fallback; PR #136 содержит аудиторские доказательства, но пока не слит. Сначала перепроверь факты на live baseline. До подтверждения изоляции — **SaaS DATA ADMISSION NO-GO**.

## Обязательные правила

- Выполни все этапы ниже и веди таблицу `stage | status | evidence | commit SHA | blocker`.
- Не подменяй AST анализ grep; не объявляй непроверенное PASS; UNKNOWN не равно PASS.
- Никаких production данных/секретов. Runtime проверки — только disposable environment.
- Без отдельного явного owner approval запрещены product source/tests/CI/SQL/migrations/fixtures/branch/PR/merge/deploy/GitHub settings. Запрос этого документа разрешает анализ, проектирование и handoff; он сам по себе не разрешает реализацию.
- Если approval отсутствует, подготовь точные patch plans/diffs как документацию и остановись на gate; не делай скрытых изменений.
- Не меняй numeric limits, billing/overage policy, public signup или тарифные условия без owner decision.
- Каждый этап обязан иметь evidence; невозможность выполнения отмечается BLOCKED с причиной.

## Исходные материалы

1. `docs/audits/AUDIT_MASTER_REPORT.md`, `DEFECT_REGISTER.md`, `SAAS_READINESS_REPORT.md`, `TEST_ENVIRONMENT.md`.
2. PR #136 и его run-002/run-003 audit evidence; PR #137 только для зависимостей UI/CI, не смешивать scopes.
3. `docs/coordination/handoffs/inbox/CORE-P0-TI-00-AST-AND-ISOLATION-RESULT-20261227.md` и `CORE-P0-TI-01-AST-CALLGRAPH-AND-REMEDIATION-DESIGN-20261227.md`.
4. Утверждённая owner-концепция SaaS: shared infrastructure + strict tenant isolation, Россия/СНГ, RF data region как initial default, subscription + AI usage, tariff-based customization, visual builder/API/extensions/scripts, first-party modules initially.

## 120+ обязательных этапов

### BASELINE, OWNERSHIP, EVIDENCE

1. Зафиксировать live SHA main, Coordination HEAD, дату, PR #136/#137 HEAD и чистоту checkout.
2. Прочитать AUDIT_MASTER_REPORT, DEFECT_REGISTER, SAAS_READINESS_REPORT, TEST_ENVIRONMENT и README audits на точном baseline.
3. Прочитать run-002/run-003 RUN_REPORT и все материалы AUDIT-008/009, включая evidence и checksum manifests.
4. Сверить каждый дефект с текущим исходным кодом; отделить подтверждённое, устаревшее и непроверенное.
5. Составить defect-to-file-to-test карту с owner, severity, dependency и доказательством.
6. Сформировать список всех API routes, server actions, workers, schedulers, webhooks и callbacks.
7. Зафиксировать runtime, Node, package manager, TypeScript и DB versions по lockfiles.
8. Проверить существующие owner approvals и определить, какие изменения уже разрешены.
9. Не выполнять запрещённые изменения; при отсутствии approval подготовить patch plan и остановиться перед записью.
10. Создать в Coordination единый живой remediation ledger без копирования архивов.
11. Установить критерии STOP: любое доказательство cross-tenant read/write/delete блокирует SaaS admission.
12. Опубликовать baseline evidence index и exact commit references.

### TENANT CONTEXT & STORE BOUNDARIES

13. Построить TypeScript Compiler API Program по реальному tsconfig graph.
14. Подтвердить версию TypeScript, совпадающую с lockfile, и записать toolchain proof.
15. Сгенерировать AST inventory всех Store, search, raw DB и workspace-context callsites.
16. Разрешить import aliases, re-exports, namespace/default imports и статически разрешимые dynamic imports.
17. Построить caller/callee graph от каждой внешней entrypoint до persistence.
18. Пометить unresolved dynamic edges и не считать их безопасными.
19. Классифицировать tenant business data, control plane, global registry, public resources и background work.
20. Для каждого callsite записать file:line, caller, callee, operation, context source и awaits.
21. Проверить, нет ли дублирующихся экземпляров AsyncLocalStorage в Next server bundles.
22. Проследить guardApi от authentication до фактического route handler.
23. Проверить каждую await boundary после guardApi и перед Store access.
24. Заменить проектный дизайн enterWith на единый awaited runWithWorkspace boundary.
25. Гарантировать, что весь handler Promise, включая nested awaits, исполняется внутри Workspace scope.
26. Проверить ошибки и early returns: context не должен протекать между запросами.
27. Проверить параллельные Promise.all branches на сохранение и изоляцию контекста.
28. Проверить callbacks, timers, event emitters, retries и deferred work.
29. Проверить server actions и route handlers на обход общего guard.
30. Проверить background jobs: Workspace должен передаваться явно и валидироваться при запуске.
31. Проследить guardV1 и withV1 от API key до полного handler Promise.
32. Обеспечить выполнение v1 handler внутри runWithWorkspace(key-bound workspace).
33. Проверить missing, malformed, expired, disabled и revoked API keys.
34. Проверить durable Tenant authorization и отсутствие доверия к клиентскому workspace ID.
35. Проверить смену Tenant/Workspace mapping после выдачи ключа.
36. Проверить cookie-session Workspace selection и hostile workspace switching.
37. Сделать tenant context обязательным для business Store операций.
38. Убрать silent fallback на DEFAULT_WORKSPACE_ID для tenant business data.
39. Ввести отдельный явно именованный system/control-plane Store API для легитимных глобальных операций.
40. Составить allowlist системных callers и доказать их назначение.
41. Запретить использование system Store API из обычных tenant routes.
42. Проверить raw SQL/driver access на обход namespace isolation.
43. Проверить search facade, index selection и search result hydration на tenant binding.
44. Проверить notifications, lists, exports, attachments и file metadata на tenant scoping.
45. Проверить cache keys, role cache и memoization на включение Tenant/Workspace identity.
46. Проверить object storage paths и signed URL authorization на tenant namespace.
47. Проверить logs, analytics и error payloads на межтенантную утечку.
48. Проверить global registry и provisioning paths на корректное разделение control plane/data plane.
49. Проверить public webhooks и payment callbacks на явную привязку к tenant context.
50. Проверить scheduler compatibility path при пустом registry и default workspace.
51. Проверить все Store methods, включая list/count/bulk/upsert/delete/transaction.
52. Проверить transaction callbacks и nested transaction context propagation.
53. Проверить поведение при context setup failure: запрос должен fail closed.
54. Проверить, что отсутствие context не приводит к чтению default namespace.
55. Добавить архитектурный контракт единственного canonical context boundary.

### DATA MIGRATION & TENANT LIFECYCLE

56. Инвентаризировать все существующие записи default namespace без доступа к production данным.
57. Определить владельца каждой default-записи по доказуемому provenance.
58. Разделить tenant-owned data, system data, legacy data и orphaned records.
59. Не мигрировать неоднозначные записи автоматически.
60. Спроектировать dry-run migration report с counts, checksums и unresolved ownership.
61. Спроектировать идемпотентную миграцию default data в approved Workspace namespaces.
62. Определить backup, restore point и rollback strategy до любой миграции.
63. Определить dual-read/dual-write необходимость и исключить неатомарную утечку.
64. Определить запрет записи в legacy default namespace после cutover.
65. Спроектировать quarantine для записей без доказуемого Tenant owner.
66. Определить reconciliation invariants до и после миграции.
67. Проверить tenant provisioning transaction boundaries.
68. Проверить lifecycle create/activate/suspend/close/delete и их authorization.
69. Подготовить дизайн suspend/close маршрутов только если это подтверждённый owner scope.
70. Проверить, что suspended/closed Tenant не получает доступ к business data.
71. Проверить восстановление после частично выполненного provisioning.
72. Проверить повторный запуск provisioning и idempotency keys.
73. Определить audit trail для Tenant–Workspace mapping changes.
74. Определить процедуру ротации/отзыва API keys при изменении mapping.
75. Проверить role crosswalk: tenant role не может расширять platform operator privileges.

### AUDIT DEFECTS & SAAS CONTROLS

76. Закрыть AUDIT-002: описать TAC keyring lifecycle, required secrets, startup fail-closed и recovery.
77. Сверить TAC keyring configuration между local, CI, staging и deployment manifests.
78. Проверить отсутствие секретов в logs, test artifacts и documentation.
79. Закрыть AUDIT-010 design: определить supported DB modes для public webhooks и корректный fail-closed response.
80. Закрыть AUDIT-011 design: устранить тупиковое сочетание authorized mode и file/sqlite либо явно запретить режим.
81. Проверить AUDIT-012 signup decision; не включать публичную регистрацию без owner product approval.
82. Проверить entitlement gate coverage по всем tenant data routes.
83. Подтвердить реальные imports/consumers quota and entitlement runtime, не ограничиваться наличием таблиц.
84. Разделить daily AI limits и subscription-period AI credit ledger.
85. Спроектировать paid-period credit reset, expiry и reserve/settle только по утверждённым правилам.
86. Не вводить numeric quotas, overage billing или hard-block поведение без owner decision.
87. Проверить Starter user cap и shared organization-wide CRM quota как утверждённые правила.
88. Проверить API monthly volume и rate-limit enforcement.
89. Проверить storage total quota и per-file limit enforcement.
90. Проверить RF data-region defaults и будущую data_region extensibility без заявления о 152-ФЗ compliance.
91. Проверить RBAC atomic permissions и own/team/org scopes.
92. Проверить custom roles и higher-tier role hierarchy только как тарифную capability, не как launch dependency.
93. Проверить billing boundary: YooKassa tenant-to-customer invoices не считать SaaS platform subscriptions.
94. Подготовить отдельный design для SaaS subscription payment lifecycle, invoices, retries и reconciliation.
95. Проверить SSRF surface в outbound URLs и AI baseUrl; составить allowlist/denylist design.
96. Проверить URL parsing, DNS rebinding, redirects, private IP ranges и scheme restrictions.
97. Проверить file upload/download authorization и content-type/path traversal boundaries.
98. Проверить rate limiting и abuse controls на public endpoints.
99. Проверить audit logging для security-sensitive tenant operations.
100. Составить threat model для shared SaaS infrastructure.
101. Составить data-flow map для PII, credentials, AI prompts, files и integrations.
102. Не заявлять соответствие 152-ФЗ/54-ФЗ без отдельного юридического и технического assessment.

### REMEDIATION IMPLEMENTATION WAVES & VALIDATION

103. Подготовить минимальный patch sequence для canonical runWithWorkspace boundary.
104. Подготовить тестовую стратегию для cookie-session Tenant A/B.
105. Подготовить тестовую стратегию для API-key Tenant A/B.
106. Подготовить конкурентную матрицу запросов A/B с barriers.
107. Подготовить CRUD isolation checks: read, create, update, delete.
108. Подготовить list/count/filter/pagination isolation checks.
109. Подготовить search isolation checks и проверить индекс + hydration.
110. Подготовить notifications isolation checks.
111. Подготовить file/object storage isolation checks.
112. Подготовить cache isolation checks.
113. Подготовить background job/callback isolation checks.
114. Подготовить hostile Workspace switch negative checks.
115. Подготовить missing-context fail-closed checks.
116. Подготовить invalid mapping, revoked key, expired key и suspended tenant checks.
117. Подготовить assertions физического namespace в PostgreSQL.
118. Подготовить production-built Next runtime test plan, не только unit tests.
119. Подготовить PostgreSQL 16/17 matrix и disposable database lifecycle.
120. Определить test cleanup и гарантии отсутствия shared fixtures.
121. Определить evidence artifacts: request/response, DB namespace, logs, SHA, test report.
122. Определить критерии 0 cross-tenant leakage и 0 default fallback.
123. Определить security regression suite как required CI check.
124. Определить mutation/fault injection coverage для context loss и transaction interruption.
125. Определить recovery test после записи Lead до сохранения job result.
126. Проверить rerun уже завершённой job на идемпотентность.
127. Проверить concurrent job starts и duplicate delivery.
128. Подготовить rollout stages: internal disposable → staging synthetic → owner-approved limited pilot.
129. Определить kill switch и rollback trigger.
130. Определить metrics/alerts: missing context, default namespace access, mapping mismatch.
131. Определить incident response при обнаружении cross-tenant access.
132. Составить per-wave acceptance criteria и owner approval gates.
133. Подготовить patch review checklist: no unrelated refactor, no weakened tests.
134. Подготовить migration review checklist и data-owner sign-off.
135. Подготовить security review checklist для raw SQL и control-plane APIs.
136. Составить complete defect closure matrix AUDIT-001..012 and IND-001..009.
137. Повторно проверить все FIXED findings на текущем main, не полагаясь на исторический статус.
138. Подготовить final evidence package на exact commit SHA.
139. Обновить AUDIT_MASTER_REPORT и DEFECT_REGISTER только после доказанного closure.
140. Сформировать residual risks и explicit NOT VERIFIED inventory.
141. Проверить отсутствие production credentials/data в evidence.
142. Получить owner approval перед каждым product/test/DB/CI change wave.
143. Выполнять только явно одобренную волну, отдельным reviewable change set.
144. После каждой волны выполнить typecheck/lint/unit/build и указанные integration tests.
145. После каждой волны проверить git diff и исключить незапланированные файлы.
146. Запустить Tenant A/B runtime matrix только в disposable approved environment.
147. Сопоставить результаты с физическими namespace assertions.
148. Провести independent security review remediation diff.
149. Проверить rollback на disposable environment.
150. Проверить operational runbook и on-call diagnostics.
151. Подготовить owner-facing release decision с GO/NO-GO.
152. Не включать SaaS customer data до закрытия P0/P1 и подписанных mappings.
153. Оставить PR #136 открытым до owner review; не merge автоматически.
154. Не считать документацию или unit tests доказательством runtime isolation.
155. Публиковать итоговый handoff в Coordination с exact SHA, links и evidence.

## Финальная приёмка CORE

Задание считается завершённым только при наличии полного stage ledger, AST call graph, доказательной closure matrix по всем CORE findings, implementation-ready patch plan, runtime validation plan и residual-risk register. Для AUDIT-008/009 closure требуется реальный production-built Next runtime на disposable PostgreSQL, Tenant A/B concurrency matrix, физические namespace assertions и отсутствие cross-tenant read/write/delete. Итоговый verdict отдельно указывает: AST COMPLETE/BLOCKED; AUDIT-008 PASS/FAIL/NOT VERIFIED; AUDIT-009 PASS/FAIL/NOT VERIFIED; остальные findings; Tenant Isolation VERIFIED/NOT VERIFIED; SaaS DATA ADMISSION GO/NO-GO. Никакой GO по одному source review.
