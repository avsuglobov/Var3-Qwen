# CORE — генеральное задание: техническая готовность коммерческого SaaS и полный переход к тестированию

**Дата:** 2026-12-28  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Роль:** CORE — Architecture, Security, Database, Billing, Entitlements, API, AI Runtime and Operations  
**Объём:** ровно 180 обязательных этапов  
**Основная рабочая ветка:** `core/P0-tenant-isolation-preparation`  
**Среда исполнения:** GitHub Actions hosted runners

## 1. Конечная цель

Самостоятельно довести платформу до доказанной технической готовности к коммерческой SaaS-эксплуатации: архитектура, tenant isolation, безопасность, identity/RBAC, тарифы и entitlement, подписки и биллинг, AI consumption, квоты, customization, API/extensions, данные, интеграции, эксплуатация, восстановление и наблюдаемость. После устранения архитектурных и реализационных блокеров перейти к полному системному тестированию и оставить проверяемые доказательства.

Это не read-only аудит и не набор рекомендаций. Это сквозная инженерная миссия: live revalidation → root cause → implementation → regression tests → full CI → independent verification → evidence handoff.

## 2. Live baseline, известный на момент постановки

- Ветка `core/P0-tenant-isolation-preparation` имела HEAD `183c471348242412a2cc4e7b6b0aa481be29f7e3` после merge PR #161.
- Post-merge CI run `52222293940` на точном SHA `183c471...` завершился **SUCCESS, 4/4 jobs**: W-4 entitlement PG16, W-4 entitlement PG17, quality/full tests/eval:ai/prod build, security E2E R4/R4b/R5.
- PR #161 слит в целевую CORE-ветку; `main` не изменялась.
- PR #158 закрыт без merge; его старые результаты не заменяют проверки текущего интеграционного SHA.
- PR #136 остаётся открытым audit PR, не слитым в кодовую ветку. Его отчёт указывает на AUDIT-008 Critical и AUDIT-009 High на историческом SHA `main` `a3126226...`; эти findings обязательно перепроверить на текущем runtime и точной рабочей версии.
- Прежний handoff с SHA `845098c...` устарел после PR #161. Перечитывать его как историю, не использовать его refs как live state.
- Сразу перед работой повторно получить live refs и CI. Если HEAD изменился — вся работа должна основываться на новом точном SHA.

## 3. Обязательная продуктовая модель и решения владельца

- Рынок: Россия и СНГ; базовая архитектура — shared SaaS infrastructure с изоляцией клиентов.
- Монетизация: подписка организации плюс учёт дополнительного AI consumption.
- Тарифы задают разные уровни кастомизации; self-service направление включает visual constructor, API, extensions и scripts.
- Начальный набор модулей — собственные; архитектура должна допускать будущие сторонние модули, но не требует преждевременно включать marketplace.
- Starter: максимум 3 пользователя, включая владельца.
- CRM quota — общая на организацию, не отдельная для каждого Workspace.
- Архитектура квот должна поддерживать гибкие `plan_quotas`; API — monthly volume + rate limits; storage — total volume + per-file limit.
- AI credits: периодический сброс в начале оплаченного периода организации; остаток истекает в конце периода. При исчерпании не вводить автоматическую доплату или блокировку без дополнительного утверждённого решения; фактическое поведение сверить с согласованным решением и явно отметить неоднозначности.
- Начальный регион данных — РФ; предусмотреть расширяемость через `data_region`, если это соответствует текущему согласованному дизайну.
- RBAC/ABAC: атомарные permissions, роли и области own/team/org; базовые роли на старте, расширенные custom roles/hierarchy — как тарифная возможность.
- YooKassa относится к платежам Tenant со своими клиентами, а не автоматически к оплате платформенной подписки.
- Не заявлять соответствие 152-ФЗ/54-ФЗ без отдельной юридической и технической проверки.
- Не считать лицензию проекта или происхождение зависимостей подтверждёнными без проверки.

## 4. Важные ограничения и полномочия

1. Работать в существующем CORE контуре. Основная целевая ветка — `core/P0-tenant-isolation-preparation`. Не создавать новые долгоживущие CORE-ветки. Если для review нужен source branch, использовать одну временную ветку от актуального target, затем интегрировать через PR обратно в target; не переписывать историю.
2. Запрещены любые commits/PR merges в `main`, изменение `Coordination` агентом, production deployment и работа с production/customer data.
3. Не активировать SaaS routes, не подключать TM и не менять внешние интеграции, secrets, GitHub environments, repository settings, rulesets или branch protection.
4. Не применять TC-W4-001 и не выполнять изменения, требующие внешнего Tenant–Workspace mapping/approval, пока соответствующие подписанные исходные данные и отдельное разрешение отсутствуют. Можно готовить безопасные тесты и документы, явно маркируя блокер.
5. Все сборки, миграции, тесты и скрипты выполнять только в GitHub Actions hosted runners. Не просить владельца запускать локальные команды.
6. Использовать synthetic fixtures. Запрещены реальные клиентские данные, production credentials и платные реальные AI/payment calls.
7. Разрешено изменять код, миграции, тесты и workflows в CORE scope, создавать commits и PR в целевую CORE-ветку. Сохранять историю и все ранее интегрированные изменения.
8. Не менять/не удалять тесты ради зелёного CI; не использовать `skip`, `only`, quarantine, `continue-on-error`, relaxed assertions или mocks вместо runtime boundary.
9. Если часть задачи требует решения владельца или внешнего approval, не угадывать. Изолировать её, зафиксировать точный blocker и продолжить независимую работу.
10. Не объявлять коммерческую или production readiness. Максимальный допустимый итог — техническая готовность к следующему pre-production тестовому этапу с перечислением непроверенных обязательств.

## 5. Исполнение и критерии завершения

- Выполни все 180 этапов последовательно; можешь объединять технические действия, но не пропускать этапы.
- Работай автономно: исследование → изменение → push → GitHub Actions → чтение логов/artifacts → root cause → исправление → повторный запуск.
- Каждый Critical/High defect должен иметь воспроизводящий тест, исправление и повторное подтверждение на финальном SHA.
- Все обязательные CI jobs должны завершиться SUCCESS на точном финальном SHA; skipped/unknown означает незавершённость.
- Tenant acceptance должна проверяться через реальные HTTP runtime paths и PostgreSQL 16 и 17.
- Успешный общий CI не закрывает автоматически AUDIT-008/009: нужны прямые adversarial доказательства.
- Не завершать миссию до PASS всех доступных обязательных тестов либо доказанного внешнего блокера с минимальным reproducer и ссылками.
- Все итоги сохранять в handoff/evidence документах; не отправлять владельцу промежуточные вопросы и не требовать локальной работы.
- Финальный handoff обязан отдельно сказать: что реализовано, что подтверждено тестами, что осталось заблокировано, и какой тестовый пакет следующий.

## 6. Обязательные этапы


## A. Восстановление контекста и фиксация базовой линии

1. Прочитай действующий handoff CORE и прежний 120-этапный промпт; извлеки требования, но считай их историческими до live-проверки.
2. Получить live HEAD веток main, Coordination и core/P0-tenant-isolation-preparation; записать SHA и время проверки.
3. Подтвердить, что PR #161 слит именно в core/P0-tenant-isolation-preparation, и зафиксировать merge SHA.
4. Проверить последний post-merge CI run на точном merge SHA и все jobs; не переносить PASS с другого SHA.
5. Проверить состояние PR #158 и связанных CORE PR; различать merged, closed-unmerged и open.
6. Проверить PR #136 и его AUDIT-008/009 как внешний audit evidence; не считать его кодом текущей ветки.
7. Найти все актуальные CORE handoffs, планы, defect registers и архитектурные документы в Coordination и репозитории.
8. Построить перечень действующих требований владельца: SaaS, РФ/СНГ, tenant isolation, тарифы, AI consumption, customization и эксплуатация.
9. Создать матрицу «требование — реализация — код — миграция — runtime-тест — доказательство — статус».
10. Зафиксировать baseline report с точными refs, известными рисками, внешними блокерами и границами полномочий.

## B. Архитектурная инвентаризация и целевая модель

11. Составить карту приложений, сервисов, API, фоновых workers, интеграций, хранилищ и точек входа.
12. Построить карту зависимостей между frontend, backend, DB, очередями, AI-провайдерами и внешними системами.
13. Инвентаризировать все доменные сущности и определить владельца данных и tenant scope каждой.
14. Сопоставить фактическую архитектуру с целевой моделью shared SaaS infrastructure с изоляцией.
15. Проверить Tenant, Organization и Workspace: определения, связи, cardinality и фактическое использование.
16. Проверить, где tenant context создаётся, валидируется, передаётся, сохраняется и очищается.
17. Проверить наличие единого fail-closed контракта для отсутствующего или неоднозначного tenant context.
18. Инвентаризировать API маршруты, включая публичные, v1, внутренние, webhook и административные.
19. Инвентаризировать все точки чтения/записи БД, raw SQL, ORM, кеши, файлы, индексы и job payloads.
20. Сформировать список архитектурных расхождений и ранжировать их по угрозе клиентским данным и коммерческой эксплуатации.

## C. Мультитенантная безопасность и устранение критических дефектов

21. Проверить AUDIT-008 на текущем коде и runtime, не полагаясь на прежнее описание причины.
22. Проверить AUDIT-009 для v1 API keys и workspace mapping на текущем runtime.
23. Проверить все guards и middleware; доказать корректность async context propagation в фактическом Next.js/runtime.
24. Проверить использование AsyncLocalStorage и сравнить enterWith/runWithWorkspace на всех call paths.
25. Проверить невозможность подмены Tenant/Workspace через body, query, headers, cookies и route params.
26. Проверить прямое чтение по ID, списки, поиск, pagination, aggregate, export и bulk операции между tenant.
27. Проверить update/delete/upsert и nested relation операции на tenant predicate.
28. Проверить фоновые задания, retry, scheduled jobs и event consumers на сохранение tenant identity.
29. Проверить webhook signature, replay protection, tenant binding и поведение при неизвестном mapping.
30. Исправить подтверждённые дефекты минимальными изменениями и добавить регрессионные тесты до/вместе с фиксом.

## D. Данные, схема БД, миграции и восстановление

31. Инвентаризировать таблицы, ключи, индексы, constraints и миграции, относящиеся к tenant-owned данным.
32. Проверить tenant_id/workspace_id обязательность и запрет небезопасных default namespace для клиентских данных.
33. Проверить уникальность ключей с учётом tenant scope и отсутствие глобальных конфликтов.
34. Проверить foreign keys и невозможность связать записи разных tenant.
35. Проверить raw SQL, транзакции, isolation levels и rollback на границах tenant.
36. Проверить миграционный путь существующих default-пулов и безопасную классификацию legacy данных.
37. Не перемещать и не удалять данные без доказанного mapping и безопасного reversible migration plan.
38. Проверить миграции на PostgreSQL 16 и 17 с чистой БД и с upgrade из поддерживаемого состояния.
39. Проверить повторный запуск миграций, частичный сбой, rollback и recovery.
40. Подготовить DB evidence: schema snapshot, migration status, constraints, tenant partition proofs и результаты PG16/17.

## E. Identity, RBAC/ABAC и управление организацией

41. Проверить жизненный цикл пользователя, приглашения, membership, удаление и повторное приглашение.
42. Проверить привязку session/principal к Organization, Tenant и Workspace на каждом защищённом маршруте.
43. Проверить атомарные permissions в БД и отсутствие обходных проверок по строковым ролям.
44. Проверить роли и область видимости own/team/org на реальных read/write действиях.
45. Проверить privilege escalation, stale membership, revoked session и повторное использование идентификаторов.
46. Проверить разграничение владельца организации, администратора, менеджера и обычного пользователя.
47. Проверить лимит Starter: максимум 3 пользователя включая владельца, если он реализован в согласованном виде.
48. Проверить согласованность RBAC/ABAC между API, UI, background jobs и интеграциями.
49. Определить недостающие механизмы custom roles/hierarchy как тарифную возможность, не вводя неподтверждённые продуктовые правила.
50. Добавить adversarial tests на горизонтальное и вертикальное повышение привилегий.

## F. Тарифы, entitlement, квоты и AI consumption

51. Инвентаризировать модели тарифов, plan_quotas, subscription periods, entitlements и их фактические consumers.
52. Проверить, что entitlement проверяется на серверной границе, а не только скрывает UI.
53. Проверить изоляцию тарифов и квот между организациями и невозможность менять чужой план.
54. Проверить лимиты пользователей и CRM на уровне организации, а не случайно на уровне Workspace.
55. Проверить API monthly volume и rate limits; определить атомарность учёта при параллельных запросах.
56. Проверить storage total quota и per-file limit на upload, replace, copy и restore.
57. Проверить AI credits: начисление/сброс в начале оплаченного периода и истечение остатка в конце периода.
58. Проверить выбранное поведение при исчерпании AI credits; не вводить автоматическую доплату или блокировку без подтверждённого решения.
59. Проверить entitlement outbox/projection, идемпотентность, порядок событий и восстановление проекций на PG16/17.
60. Создать тестовую матрицу plan × entitlement × quota × tenant × time boundary и сохранить результаты.

## G. Подписки, биллинг и финансовые инварианты

61. Разделить подписку платформы для организации и платежи клиентов самого Tenant; не смешивать денежные потоки.
62. Проверить модель subscription, invoice, payment, refund, adjustment и billing period на уровне схемы и кода.
63. Проверить, что YooKassa используется для счетов/платежей Tenant своим клиентам, а не автоматически для платформенной подписки.
64. Проверить платёжные webhooks: подпись, идемпотентность, replay, порядок и повторную доставку.
65. Проверить согласованность payment state, invoice state, entitlement state и audit trail.
66. Проверить конкурентные webhook events и повторную обработку без двойного начисления/списания.
67. Проверить периоды подписки, timezone, границы периода, grace period только если он явно задан.
68. Проверить отмену, истечение, приостановку и возобновление подписки; не выдумывать политику при отсутствии решения.
69. Проверить, что клиентский API не может изменить цены, суммы, статус оплаты или subscription owner.
70. Подготовить отдельный перечень неутверждённых коммерческих правил и не реализовывать их самовольно.

## H. Кастомизация, конструктор, API и расширения

71. Инвентаризировать существующие механизмы customization и тарифные ограничения на них.
72. Проверить архитектурную возможность visual constructor без обхода серверных permission checks.
73. Проверить API customization: authentication, scopes, quotas, versioning и tenant binding.
74. Проверить собственные модули как исходный поддерживаемый набор расширений.
75. Проверить архитектурные границы для будущих third-party modules без преждевременного включения marketplace.
76. Проверить sandbox/permissions для extensions и scripts; запретить произвольный доступ к секретам и соседним tenant.
77. Проверить versioning, compatibility, enable/disable, rollback и миграции конфигураций модулей.
78. Проверить аудит изменений конфигурации и возможность восстановления предыдущего состояния.
79. Проверить, что UI тарифные ограничения дублируются серверными entitlement checks.
80. Зафиксировать реализованные возможности и gap list по тарифным уровням, не изобретая коммерческую матрицу.

## I. API, интеграции, секреты и защита периметра

81. Составить полный inventory API с методами, auth mode, tenant scope и rate-limit policy.
82. Проверить authentication, authorization, CSRF, CORS, cookie flags и session rotation.
83. Проверить API key lifecycle: issuance, hashing, scopes, rotation, revocation и tenant binding.
84. Проверить SSRF в outbound URLs, AI base URLs, webhook destinations и интеграционных настройках.
85. Проверить allowlist/denylist, DNS rebinding, redirects, private IP и metadata endpoints для outbound requests.
86. Проверить защиту от injection, path traversal, unsafe deserialization и mass assignment.
87. Проверить upload/download, MIME sniffing, filename handling, size limits и storage isolation.
88. Проверить rate limiting и abuse controls на auth, AI, API, search и expensive operations.
89. Проверить secret handling: отсутствие секретов в логах, artifacts, errors и client bundles.
90. Составить безопасную матрицу внешних интеграций и обозначить те, которые требуют отдельного одобрения владельца.

## J. AI runtime, расходы и контроль потребления

91. Инвентаризировать AI providers, model routing, prompts, tool calls и server-side execution boundaries.
92. Проверить tenant attribution каждого AI request и каждого usage record.
93. Проверить точность учёта tokens/credits при streaming, timeout, retry, cancellation и provider errors.
94. Проверить, что клиент не может подменить usage, provider cost, model price или tenant attribution.
95. Проверить лимиты параллельных AI операций и защиту от повторного списания.
96. Проверить хранение AI outputs и контекстов на предмет tenant leakage.
97. Проверить retention, redaction и logging AI inputs/outputs с учётом минимизации данных.
98. Проверить fallback при недоступности AI provider без обхода entitlement/quota controls.
99. Проверить тестовые режимы AI eval и убедиться, что они не обращаются к платным/боевым endpoints.
100. Сформировать AI usage reconciliation report с точностью до request ID, tenant и периода.

## K. Хранение файлов, поиск, кеши и асинхронность

101. Инвентаризировать файловые backend, object keys, metadata tables и download routes.
102. Доказать tenant isolation для upload, list, preview, download, delete и signed URLs.
103. Проверить cache keys на tenant dimension и отсутствие cross-tenant cache poisoning.
104. Проверить поисковые индексы, filters, document metadata и rebuild pipelines.
105. Проверить очереди, dead-letter queues и повторную обработку tenant-scoped jobs.
106. Проверить, что job payload не является доверенным источником tenant identity без верификации.
107. Проверить cleanup jobs, retention jobs и scheduled exports на tenant scope.
108. Проверить импорт/экспорт: partial failure, checkpoint, rerun и duplicate prevention.
109. Проверить consistency между DB, search index, cache и object storage после сбоев.
110. Добавить интеграционные тесты на перезапуск процесса и восстановление после промежуточного отказа.

## L. Privacy, аудит, соответствие и data region

111. Проверить персональные данные, классификацию полей и доступ к чувствительным данным.
112. Проверить audit logging для security-sensitive действий и неизменяемость критичных событий.
113. Проверить удаление/экспорт данных организации и отсутствие воздействия на соседние tenant.
114. Проверить настройки retention и backup с учётом tenant ownership.
115. Проверить начальную целевую data region РФ и будущий data_region как архитектурное поле, если это уже согласовано.
116. Не заявлять соответствие 152-ФЗ/54-ФЗ без отдельного юридического и технического подтверждения.
117. Проверить, какие реальные данные и сервисы покидают предполагаемый регион обработки.
118. Проверить минимизацию логов, аналитики, crash reports и telemetry.
119. Проверить privacy boundaries в AI providers и внешних integrations.
120. Подготовить compliance gap register с доказательствами, не выдавая технический тест за юридическую сертификацию.

## M. Надёжность, эксплуатация и disaster recovery

121. Проверить health/readiness/liveness endpoints и их корректность при деградации зависимостей.
122. Проверить structured logs, correlation IDs и отсутствие секретов/чужих данных в логах.
123. Проверить metrics и alerting для DB, queue, API, AI usage, billing и tenant isolation.
124. Проверить backup policy, фактическое создание backup и restore drill в изолированной среде.
125. Проверить RPO/RTO только по реально измеренным результатам, не назначая целевые значения самовольно.
126. Проверить graceful shutdown, connection draining и восстановление фоновых workers.
127. Проверить rate/timeout/retry budgets и отсутствие retry storms.
128. Проверить миграционный deployment order и совместимость старой/новой версии приложения.
129. Проверить disaster recovery сценарии для потери DB, очереди, object storage и внешнего провайдера.
130. Составить operational readiness register: подтверждено, частично, отсутствует, внешний блокер.

## N. Тестовая стратегия и adversarial acceptance

131. Построить карту тестов: unit, integration, API runtime, browser E2E, migration, security и recovery.
132. Отделить тесты функций от настоящих HTTP runtime тестов через реальный серверный маршрут.
133. Создать синтетические Tenant A/B с независимыми пользователями, Workspace и sentinel records.
134. Проверить cross-tenant read/write/delete/list/search/export и direct-ID access.
135. Проверить forged tenant headers, query params, body fields, stale sessions и revoked membership.
136. Проверить параллельные запросы A/B и отсутствие утечки async context между запросами.
137. Проверить process restart persistence, billing projection, search consistency и import recovery.
138. Проверить PG16 и PG17 на одном и том же acceptance contract.
139. Добавить property-based/fuzz tests для tenant selectors и authorization boundary, если инфраструктура поддерживает их.
140. Зафиксировать критерии PASS/FAIL/BLOCKED и обязательные suites; ни один mandatory test не может быть skipped.

## O. CI/CD и воспроизводимость GitHub Actions

141. Инвентаризировать все workflows, triggers, path filters, permissions, concurrency и required gates.
142. Убедиться, что checkout выполняется на точном event SHA и версии Node/dependencies зафиксированы.
143. Использовать npm ci и committed lockfile; не подменять зависимости глобальными пакетами.
144. Запускать PostgreSQL 16 и 17 в отдельных проверяемых matrix jobs с health checks.
145. Обеспечить запуск всех обязательных тестов даже если независимый анализатор падает; общий gate обязан fail.
146. Запретить continue-on-error, quarantine и skip для обязательных тестов без отдельного документированного решения.
147. Проверить least-privilege permissions и отсутствие ненужных write permissions.
148. Проверить workflow artifacts: test reports, logs, AST results, migration output и security evidence.
149. Проверить retention и доступность artifacts; не сохранять production secrets или клиентские данные.
150. Проверить, что итоговый required gate отражает все обязательные jobs и не допускает ложный PASS.

## P. Исправление, интеграция и регрессионный цикл

151. Сформировать приоритизированный backlog по подтверждённым дефектам: Critical, High, Medium, Low.
152. Для каждого дефекта зафиксировать root cause, воспроизводимость, affected surfaces и expected behavior.
153. Исправлять сначала tenant isolation, authorization, data corruption и billing integrity.
154. Добавлять регрессионный тест до или одновременно с исправлением каждого подтверждённого дефекта.
155. Не ослаблять assertion, не менять ожидаемое поведение без требования и не подменять runtime mock-ом.
156. После каждого фикса запускать узкий тест, затем затронутую матрицу, затем полный mandatory CI.
157. Сравнивать результаты PG16/PG17 и расследовать любую недетерминированность.
158. Сохранять историю изменений; не force-push, не переписывать историю и не терять уже интегрированные commits.
159. Интегрировать завершённые исправления обратно только в core/P0-tenant-isolation-preparation через reviewable PR.
160. Не считать PR merged или работу завершённой до проверки фактического merge SHA и post-merge CI.

## Q. Финальная независимая проверка и решение о готовности

161. Повторно выполнить полный архитектурный gap analysis на финальном SHA.
162. Повторно проверить все Critical/High findings на runtime, а не только статическим поиском.
163. Выполнить полный tenant isolation acceptance matrix на PostgreSQL 16.
164. Выполнить тот же полный acceptance matrix на PostgreSQL 17.
165. Выполнить полные существующие CORE unit/integration/API/security suites на финальном SHA.
166. Выполнить typecheck, lint, formatting, production build и migration validation.
167. Выполнить billing, entitlement, quota, AI usage, storage и customization suites.
168. Проверить, что все mandatory jobs completed success на точном финальном SHA.
169. Составить остаточный список рисков, непроверенных областей и внешних approvals.
170. Вынести один из вердиктов: TECHNICALLY READY FOR PRE-PRODUCTION TESTING / NOT READY / BLOCKED WITH EVIDENCE.

## R. Документация, handoff и переход к следующему тестовому этапу

171. Обновить единый CORE status/handoff в Coordination с фактическим финальным SHA и ссылками.
172. Сохранить defect register с исходным статусом, доказательством исправления и регрессионным тестом.
173. Сохранить architecture map и requirement traceability matrix с ссылками на код и тесты.
174. Сохранить полный CI matrix: workflow run, job, conclusion, test totals и artifacts.
175. Сохранить PG16/PG17 результаты и логи tenant acceptance.
176. Сохранить отдельные отчёты по security, billing/entitlement, AI consumption и operations.
177. Сохранить перечень внешних блокеров, включая Tenant–Workspace source mappings и TC-W4-001 approval boundary.
178. Подготовить конкретный test-entry plan следующего этапа с последовательностью, входными критериями и expected evidence.
179. Не запускать production deployment, реальные клиентские данные, реальные платежи или закрытые SaaS routes.
180. Завершить handoff короткой командой: что готово, что не готово, какие тесты уже выполнены и какой следующий тестовый пакет запускать.
