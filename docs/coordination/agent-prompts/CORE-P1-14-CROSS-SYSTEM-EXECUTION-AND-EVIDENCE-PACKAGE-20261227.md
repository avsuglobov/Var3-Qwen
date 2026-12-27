# CORE — пункты 1–14: сквозная программа аудита, проектирования и доказательной готовности SaaS

**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Роль:** CORE — Architecture, Security, Database, Storage, API and System Changes  
**Базовая ветка:** `main`; обязательно получить live SHA перед началом  
**Рабочая ветка результатов:** только `Coordination`  
**Выход:** один актуальный handoff в `docs/coordination/handoffs/inbox/`, обновление существующего remediation ledger без создания лишних архивов  
**Объём:** 14 рабочих блоков, 170 обязательных этапов  
**Приоритет:** P0 Tenant Isolation → доказательства → безопасная последовательность дальнейшего SaaS remediation.

## Контекст и смысл задания

Это единое задание CORE по пунктам 1–14 сквозной программы: baseline и evidence; AST/call graph; Tenant context; Store и data-plane boundaries; миграция и lifecycle; API и внешние entrypoints; security findings; entitlements/quotas/billing; RBAC; integrations/SSRF/files; runtime verification; operational readiness; remediation sequencing; owner decision package. Не повторяй старые отчёты механически: перепроверь каждый факт на актуальном `main`, используй предыдущие handoffs как evidence history, а не как доказательство текущего состояния.

**Текущий известный baseline для ориентира, не считать актуальным без повторной проверки:** `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`. Предыдущий CORE handoff фиксировал AST BLOCKED (checkout отсутствовал, TypeScript Program/TypeChecker не созданы, 0 файлов разобрано), AUDIT-008/AUDIT-009 NOT VERIFIED, исторические сведения о default namespace fallback и cross-tenant read/write/delete не были воспроизведены на текущем runtime. До новых доказательств Tenant Isolation не PASS, SaaS data admission NO-GO.

## Жёсткие ограничения и полномочия

1. Разрешены read-only аудит репозитория, анализ истории/PR/Actions, архитектурное проектирование, подготовка точных patch proposals, тестовых планов, migration plans, rollback plans и документации в `Coordination`.
2. **Не разрешены без отдельного явного approval владельца:** изменения product source, tests, CI/workflows, SQL/DB/migrations, fixtures, создание веток, изменение PR, merge/close, deploy, GitHub settings и любые runtime mutations.
3. Само это задание не является разрешением на реализацию. Если исправление требует запрещённого изменения — подготовь точный patch package и остановись на approval gate.
4. Не выполняй команды на production и не используй production data/secrets. Любые runtime проверки описывай как план, если disposable environment фактически недоступен.
5. AST нельзя заменять grep. Source review, search results и исторические отчёты маркируй отдельно от Compiler API evidence.
6. UNKNOWN, NOT RUN, BLOCKED, INFERRED и HISTORICAL не равны PASS. Не заполняй неизвестные counts нулями.
7. Не ослабляй тесты, не удаляй assertions, не скрывай skipped jobs, не отключай security jobs и не меняй trigger semantics.
8. Не придумывай numeric quotas, тарифные ограничения, overage billing, hard-block поведение или public signup rules.
9. Не заявляй соответствие 152-ФЗ/54-ФЗ и другим стандартам без отдельного assessment.
10. В каждом этапе фиксируй `status | evidence | exact SHA/ref | file/line | blocker | next action`. Не завершай этап без ссылки на проверяемое доказательство либо явного BLOCKED.

## Источники, обязательные к чтению

- `docs/coordination/agent-prompts/CORE-REMEDIATION-PROGRAM-120-STAGES-20261227.md`
- `docs/coordination/agent-prompts/CORE-P0-IMPLEMENTATION-READY-PATCH-PACKAGE-20261227.md`
- `docs/coordination/handoffs/inbox/CORE-P0-TI-01-AST-CALLGRAPH-AND-REMEDIATION-DESIGN-20261227.md`
- `docs/audits/AUDIT_MASTER_REPORT.md`, `DEFECT_REGISTER.md`, `SAAS_READINESS_REPORT.md`, `TEST_ENVIRONMENT.md` — если существуют на проверяемом ref; если отсутствуют, отметить.
- `docs/recap/PROJECT_RECAP.md`, `ROADMAP.md`, `DEPLOY.md`, `MIGRATION.md`, `web/package.json`, lockfile и актуальные architecture/owner docs.
- PR #136, связанные audit runs и evidence; PR #137 — только для cross-cutting CI/security dependencies, не смешивать UI scope с CORE findings.
- Все свежие CORE handoffs, Actions run/job/log/artifact metadata и relevant commits, доступные через GitHub.

## 140 обязательных этапов

### Блок 1. Live baseline, ownership и evidence integrity

1. Получи live `main` SHA, `Coordination` HEAD и время проверки; приложи точные refs.
2. Получи актуальные metadata PR #136 и #137: state, base/head SHA, merge state, changed files, commits.
3. Проверь, какие из известных handoffs и prompt files реально существуют на текущей Coordination.
4. Прочитай обязательные audit/owner/architecture docs на exact ref; для отсутствующих файлов укажи NOT FOUND.
5. Составь перечень всех ранее заявленных CORE findings с исходным severity и ссылкой на первичный evidence.
6. Для каждого finding определи статус: reproduced, fixed-and-verified, stale, not reproduced, unknown или blocked.
7. Отдели historical run evidence от текущих source/runtime/CI доказательств.
8. Проверь exact SHA, к которому относится каждый тест, скриншот, лог, artifact и handoff.
9. Проверь доступность инструментария: checkout, package registry, Node, npm, Git, DB runtime, AST runner.
10. Сформируй evidence index с происхождением, временем, SHA, checksum (если доступен) и ограничениями.
 
### Блок 2. TypeScript AST и полный call graph

11. Установи точную версию TypeScript из lockfile и не подменяй её глобальной версией.
12. Определи реальный tsconfig/project-reference graph для серверного приложения.
13. Зафиксируй, доступен ли контролируемый checkout точного main SHA; если нет — BLOCKED.
14. Если checkout доступен, проверь clean state и точный HEAD до запуска анализатора.
15. Определи способ создания Compiler API Program без изменения tracked product files.
16. Создай TypeChecker только при фактической доступности корректного toolchain.
17. Инвентаризируй все source files, реально переданные в Program; запиши count и exclusions.
18. Найди Store facade, search facade, raw DB/driver/SQL и namespace/context symbols через AST.
19. Найди все импорты этих symbols, включая aliases, namespace imports и re-exports.
20. Разреши статически разрешимые dynamic imports и зафиксируй unresolved imports.
21. Построй caller/callee graph от API routes и server actions до persistence.
22. Добавь workers, schedulers, timers, webhooks, callbacks, retries и event handlers.
23. Для каждого edge зафиксируй file:line:column, symbol, operation и confidence.
24. Отметь unresolved dynamic dispatch, reflection и runtime-only edges.
25. Экспортируй machine-readable AST inventory и краткий индекс в handoff; если AST не выполнен — не создавай фиктивный inventory.

### Блок 3. Canonical Tenant context boundary

26. Проследи cookie-session путь от входящего запроса до полной Promise-цепочки route handler.
27. Перепроверь AUDIT-008 на текущем main, включая точные file:line и await boundaries.
28. Установи, где и когда проверяется durable Tenant membership и Workspace mapping.
29. Определи, используется ли `enterWith` для передачи контекста через guard/caller boundary.
30. Докажи или опровергни, что весь handler Promise выполняется внутри единого awaited `runWithWorkspace`.
31. Проследи API v1 путь от API-key authentication до полного handler Promise.
32. Перепроверь AUDIT-009, включая все `withV1` registrations и nested services.
33. Проверь, что Workspace identity берётся из durable key binding, а не из payload/header/query.
34. Проверь revoked, expired, disabled, malformed и missing API-key paths.
35. Определи immutable validated context contract: Tenant, Workspace, actor, auth source, mapping/grant epoch.
36. Проверь контекст на await, Promise.all, rejection, cancellation и nested async functions.
37. Проверь timers, event emitters, callbacks, retries и deferred work на потерю ALS scope.
38. Проверь независимость ALS instances в Next server bundles и отсутствие split-context.
39. Подготовь точный canonical boundary patch proposal для cookie-session и API v1.
40. Составь список entrypoints, которые обходят canonical boundary, и запрети считать их безопасными без доказательств.

### Блок 4. Store, search и физическая tenant isolation

41. Инвентаризируй все Store methods: get, list, count, filter, upsert, bulk, transaction, delete.
42. Найди все default namespace / DEFAULT_WORKSPACE_ID fallbacks и условия их активации.
43. Перепроверь исторический fallback в текущем коде и укажи точный callsite.
44. Классифицируй каждый Store caller как tenant business, control plane, global registry, provisioning или public resource.
45. Определи, какие callers могут обращаться к Store без validated Workspace context.
46. Проверь, допускается ли silent fallback при missing/invalid/stale context.
47. Инвентаризируй raw driver, raw SQL и прямые DB imports в обход scoped facade.
48. Для каждого raw access укажи владельца, цель, разрешённый keyspace и authorization boundary.
49. Проверь search query, index selection, result hydration и reindex jobs на tenant scoping.
50. Проверь blobs, attachments, object paths, download routes и signed URLs на Workspace binding.
51. Проверь cache keys, memoization, role caches и request deduplication на Tenant/Workspace identity.
52. Проверь exports, notifications, reports, analytics и bulk operations на scoping.
53. Проверь list/count/pagination/filter semantics: отсутствие cross-tenant leakage через totals и metadata.
54. Спроектируй fail-closed Tenant repository API без blanket-блокировки legitimate system callers.
55. Подготовь классифицированную матрицу Store/search/raw-driver patch proposals и migration dependencies.

### Блок 5. Default namespace, data migration и Tenant lifecycle

56. Определи физические storage modes и namespaces на актуальном baseline.
57. Не подключаясь к production, опиши безопасный read-only способ inventory default namespace.
58. Раздели системные metadata, legacy business records, tenant-owned records и orphaned records.
59. Определи доказуемый provenance для назначения каждой legacy записи Tenant/Workspace.
60. Запрети автоматическую миграцию записей с неоднозначным owner.
61. Подготовь dry-run report schema: counts, checksums, mapping confidence, unresolved ownership.
62. Подготовь idempotent migration proposal с deterministic IDs и uniqueness invariants.
63. Определи backup/restore point, transactional boundary и rollback до cutover.
64. Определи quarantine path для orphaned/ambiguous records.
65. Определи read/write compatibility window и критерии запрета legacy writes.
66. Проверь Tenant provisioning transactionality и partial-failure recovery.
67. Проверь create/activate/suspend/close/delete lifecycle authorization.
68. Проверь повторный provisioning, idempotency keys и duplicate mapping.
69. Определи audit trail для Tenant–Workspace mapping changes.
70. Определи последствия mapping change для сессий, API keys, caches, jobs и object paths.

### Блок 6. API, public routes, webhooks и background jobs

71. Составь актуальный inventory всех API routes, server actions и public entrypoints.
72. Проверь каждый tenant data route на общий auth/tenant boundary.
73. Проверь public booking или другие slug-based endpoints на approved mapping.
74. Проверь incoming webhooks: signature/token validation до любого tenant data access.
75. Проверь payment callbacks и внешние integration callbacks на однозначную Tenant binding.
76. Проверь API v1 endpoints и все wrapper registrations.
77. Проверь public resource access: token scope, expiry, revocation и object ownership.
78. Проверь scheduler jobs на explicit Workspace identity при enqueue и execution.
79. Проверь retries: Workspace scope заново устанавливается для каждой попытки.
80. Проверь empty-registry/default compatibility paths на доступ к tenant business data.
81. Проверь search sync, exports и periodic maintenance jobs на безопасное поведение при пустом registry.
82. Подготовь entrypoint-by-entrypoint patch/test matrix с negative cases.

### Блок 7. Security findings и threat model

83. Перепроверь AUDIT-002/TAC keyring lifecycle, startup behavior и fail-closed semantics.
84. Проверь секреты и ключи в logs, artifacts, error payloads и documentation.
85. Перепроверь AUDIT-010 public webhook DB-mode behavior.
86. Перепроверь AUDIT-011 authorized mode и file/SQLite compatibility.
87. Перепроверь AUDIT-012 signup decision; не включай public signup без owner approval.
88. Проверь SSRF в outbound URLs, AI baseUrl и integration endpoints.
89. Оцени DNS rebinding, redirects, private IP ranges, IPv6, schemes и URL parser ambiguities.
90. Проверь file upload/download, content-type validation, archive expansion и path traversal.
91. Проверь authentication, session rotation, CSRF, rate limiting и account lockout.
92. Проверь audit logging и security event coverage для tenant-sensitive операций.
93. Построй threat model shared SaaS: trust boundaries, attacker goals, abuse cases, mitigations.
94. Составь data-flow map PII, credentials, AI prompts, files, webhooks и integrations.

### Блок 8. Entitlements, quotas, AI credits и billing boundaries

95. Найди фактические runtime consumers entitlement checks; не считай таблицу/тип доказательством enforcement.
96. Сопоставь тарифные feature flags с реальными API и UI entrypoints.
97. Проверь Starter cap: максимум 3 пользователя включая owner, если правило уже отражено в утверждённых docs.
98. Проверь shared organization-wide CRM record limit, не per-Workspace.
99. Проверь API monthly volume и rate-limit enforcement paths.
100. Проверь storage total quota и per-file size enforcement.
101. Раздели daily AI limits и subscription-period AI credit ledger.
102. Проследи reserve/settle/refund/reset/expiry lifecycle AI credits и его реальные consumers.
103. Не придумывай numeric quotas, overage fees, auto top-up или hard-block policy.
104. Отдельно укажи owner decision gaps по поведению после исчерпания AI credits.
105. Не смешивай YooKassa tenant-to-customer invoices с SaaS platform subscription billing.
106. Подготовь subscription payment lifecycle design: invoice, payment, retry, cancellation, reconciliation, audit.
107. Проверь идемпотентность и конкурентность quota consumption; предложи тестовую матрицу.

### Блок 9. RBAC, ABAC и role crosswalk

108. Инвентаризируй роли, permissions, scopes и фактические enforcement callsites.
109. Проверь atomic permission model и separation of duties.
110. Проверь own/team/org visibility scopes на backend, а не только UI.
111. Проверь viewer read-only ограничения на каждой mutation route.
112. Проверь manager/admin boundaries и privileged operations.
113. Проверь, что tenant role не расширяет platform operator/system privileges.
114. Подготовь role crosswalk для внешнего Tenant–Workspace mapping package; неизвестные соответствия пометь unresolved.
115. Проверь permission cache invalidation после изменения membership/role/epoch.
116. Раздели launch roles и custom roles/hierarchy как будущую тарифную capability, не как неподтверждённое требование запуска.

### Блок 10. Integrations, AI gateway и data-region controls

117. Инвентаризируй outbound integration adapters, webhooks и credential storage.
118. Проверь secret encryption, masking, rotation, revocation и access boundaries.
119. Проверь AI gateway provider/baseUrl/model selection на SSRF и tenant credential isolation.
120. Проверь prompt/data leakage между tenants через shared caches, logs и provider request reuse.
121. Проверь integrations sync jobs на explicit tenant binding и idempotency.
122. Проверь импорт/экспорт данных на tenant ownership и quotas.
123. Проверь RF data-region default и будущую `data_region` extensibility как архитектурные требования.
124. Не заявляй 152-ФЗ/54-ФЗ compliance; перечисли отдельные technical/legal assessments.
125. Подготовь data residency decision matrix без выбора неподтверждённых провайдеров или регионов.

### Блок 11. Runtime isolation verification design

126. Подготовь disposable PostgreSQL 16/17 test environment plan с lifecycle и cleanup.
127. Подготовь production-built Next HTTP runtime plan; direct function tests не считать достаточными.
128. Определи synthetic Tenant A/B, Workspace A/B, actors, sessions и API keys.
129. Подготовь cookie-session A→A allow и A→B deny CRUD cases.
130. Подготовь API-key A→A allow и A→B deny cases.
131. Подготовь concurrent A/B barriers на await boundaries и Promise.all.
132. Подготовь read/write/update/delete, list/count/filter/pagination и search isolation checks.
133. Подготовь physical namespace assertions и proof, что B records не изменились после denied request.
134. Подготовь missing-context, invalid mapping, stale epoch, revoked key и suspended tenant tests.
135. Подготовь worker/retry/callback/search-index/blob/cache isolation tests.
136. Укажи, какие проверки реально запускались, а какие только спроектированы; приложи exact logs/artifacts/SHA.

### Блок 12. CI, observability, operations и recovery

137. Проверь, существуют ли обязательные tenant isolation checks в CI и действительно ли они запускаются для PR/push.
138. Проверь skipped jobs, default success() semantics, required checks и ложноположительные зелёные статусы.
139. Проверь CI PostgreSQL matrix, artifact retention, cleanup и secret exposure.
140. Определи structured telemetry для missing scope, invalid mapping, fallback attempt и cross-tenant denial.
141. Определи безопасные opaque identifiers и запрет логирования PII/secrets/tokens.
142. Подготовь operational alert thresholds как предложения, не меняя production settings.
143. Подготовь backup/restore and disaster recovery test design.
144. Подготовь incident containment playbook при подтверждённом cross-tenant access.
145. Подготовь rollback/kill-switch design, который не возвращает silent default tenant fallback.

### Блок 13. Remediation sequencing и patch packages

146. Разбей remediation на независимые минимальные patch waves с dependency graph.
147. Для каждой wave укажи точные файлы, symbols, callsites и ожидаемые diff boundaries.
148. Для каждого изменения опиши threat addressed, regression risk и compatibility impact.
149. Подготовь unit/integration/e2e/runtime test changes как proposals, не внося их.
150. Подготовь migration proposal отдельно от application code patch.
151. Подготовь rollout/feature-flag strategy и measurable rollback triggers.
152. Определи обязательные CI checks и критерии, когда failure блокирует merge.
153. Сформируй список owner approvals для каждого кода, теста, CI, DB и deployment этапа.
154. Укажи минимальный безопасный порядок: AST → source classification → boundary design → approval → implementation → runtime proof → admission decision.

### Блок 14. Owner decision package и итоговый handoff

155. Сверь все 170 этапов и не оставляй неотмеченных пунктов; этапы 141–155 этого блока добавлены как завершающие контрольные действия.
156. Подготовь executive summary: доказанные риски, закрытые findings, unresolved и blocked.
157. Подготовь defect register delta с точными refs и не дублируй исторические findings.
158. Подготовь remediation ledger: stage, status, evidence, SHA, owner, blocker, next action.
159. Подготовь exact patch package index и test matrix index.
160. Подготовь migration/rollback/operational package index.
161. Отдельно зафиксируй AST status: Program, TypeChecker, parsed files, callsites, unresolved edges.
162. Отдельно зафиксируй AUDIT-008 и AUDIT-009 verdict и evidence.
163. Отдельно зафиксируй default namespace status и наличие/отсутствие runtime fallback proof.
164. Отдельно зафиксируй Tenant Isolation verdict: PASS только после runtime A/B доказательств.
165. Отдельно зафиксируй SaaS data admission verdict; при UNKNOWN/NOT VERIFIED — NO-GO.
166. Перечисли все решения, которые должен принять владелец, без скрытых допущений.
167. Создай или обнови один handoff в `docs/coordination/handoffs/inbox/` и обнови существующий ledger на Coordination.
168. Не создавай дополнительные dated copies, если действующий документ можно обновить.
169. Проверь публикацию handoff повторным fetch и убедись, что содержимое читается полностью.
170. Заверши кратким итогом: что реально проверено, что BLOCKED, какие approvals требуются и один следующий безопасный шаг.

## Обязательный формат итогового handoff

1. Baseline refs и время проверки.
2. Executive verdict.
3. Таблица всех этапов 1–170 со статусом и evidence.
4. AST execution proof или честный BLOCKED report.
5. AUDIT-008/AUDIT-009 source/runtime evidence.
6. Store/default namespace/callsite inventory.
7. Tenant lifecycle и migration proposal.
8. Security, entitlement, quota, billing, RBAC и integration findings.
9. Runtime A/B test matrix с чётким разделением executed/planned.
10. Patch wave sequence с exact files/symbols и diff intent.
11. Rollback, CI, observability и operational readiness.
12. Owner approvals и residual risk register.
13. Итоговый SaaS data admission verdict.

## Definition of Done

Задание завершено только когда handoff содержит полный ledger всех этапов 1–170, exact refs/SHA, доказательства или корректный BLOCKED для каждого пункта, конкретные patch proposals, runtime test matrix, migration/rollback design и owner approval gates. Нельзя объявлять Tenant Isolation PASS или SaaS GO на основании одного source review, unit tests, успешного CI без нужных jobs или исторического отчёта. Никаких product/tests/CI/DB/PR mutations без отдельного письменного owner approval.
