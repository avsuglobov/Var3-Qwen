# UI-INVENTORY-REVIEW-RESULT-20261226

**Роль проверяющего:** UI-FRONTEND  
**Дата проверки:** 2026-12-26  
**Тип:** независимый read-only аудит полноты реестров  
**Результат:** CORE_INVENTORY — PASS WITH GAPS; UI_INVENTORY — PASS WITH GAPS; MIGRATION_REGISTER — NOT READY.

## 1. Краткий вывод

Реестры хорошо описывают крупные функциональные области, границы ответственности CORE/UI и общие запреты на небезопасный перенос. Подсчёт UI-diff подтверждён. Однако документы пока не дают достаточной точности для безопасного старта миграции: в них не хватает route-to-consumer матрицы, точных DTO и role projections, списка тестов по пакетам, доказательств на конкретных SHA и разделения legacy UI от новых SaaS consumers.

**Решение по миграции: NO-GO.**  
Можно продолжать независимую подготовку UI и уточнять контракты. Начинать перенос пакетов по текущему MIGRATION_REGISTER преждевременно. Это не запрет на самостоятельную UI-разработку в UI-frontend.

Проверка не запускала тесты, workflow, браузерные E2E или fixture. CI evidence ниже получены чтением уже существующих GitHub Actions runs.

## 2. Проверенные refs и актуальность исходной точки

| Ref | Фактический HEAD на момент проверки |
|---|---|
| main | 2f3c312d6f779d6f13e76c212ec8cbb24e721d2f |
| UI-frontend | a424e2173cd90da873e426a7138dd3c6534d2456 |
| saas/w4-product-foundation | d9167b182e7834b15c46ec067194581534ce6164 |
| Coordination | adc622fb39da29314c27b554b3ec1705a9a84aaf |

PR #127: Open, Draft, base main, head saas/w4-product-foundation на SHA d9167b182e7834b15c46ec067194581534ce6164; не merged.

### Сопоставление с SHA, записанными в реестрах

- main совпадает с исходной точкой реестров.
- UI-frontend совпадает с записанным SHA a424e2173cd90da873e426a7138dd3c6534d2456.
- CORE в реестрах указан как acaf7d48f2aa0849d36476b96190964a3bf1edc4. Фактический HEAD — d9167b182e7834b15c46ec067194581534ce6164. Сравнение показало один дополнительный commit, который добавил только CORE-INVENTORY-REVIEW-RESULT-20261226.md; runtime-код после снимка реестра не изменился. Тем не менее SHA и число файлов в реестре устарели.
- Coordination в реестрах указан как 5375266de72ba65680b47da26b6d0b4b6f46ed5b. Текущий HEAD — adc622fb39da29314c27b554b3ec1705a9a84aaf; после исходной точки добавлены три inventory-документа и handoff-файлы, а также изменён README. Для следующих проверок использовать текущий SHA.

### Проверка diff

- main → UI-frontend: ahead 186 / behind 20; 75 изменённых файлов. Состав из UI_INVENTORY подтверждён: web/ — 61, docs/audits/ — 11, workflows — 2, AGENTS.md — 1.
- main → CORE current HEAD: ahead 914 / behind 309; 206 изменённых файлов. В CORE_INVENTORY записано 913 / 309 и 205 файлов. Расхождение ровно на один файл — новый CORE review result в Coordination handoff inbox.
- Следовательно, исходная оценка UI-diff верна, а CORE-метаданные нужно обновить. Изменения Coordination нельзя смешивать с product diff.

## 3. Оценки реестров

| Документ | Оценка | Обоснование |
|---|---|---|
| CORE_INVENTORY.md | **PASS WITH GAPS** | Основные 12 блоков, gates и ограничения отражены; не хватает точной route/DTO/role/test матрицы для UI consumers. SHA и число файлов отстают на один документный commit. |
| UI_INVENTORY.md | **PASS WITH GAPS** | 75 файлов и 13 областей учтены на высоком уровне; есть реальные пропуски в маршрутах, navigation, test coverage и разграничении legacy/SaaS. |
| MIGRATION_REGISTER.md | **NOT READY** | 24 пакета и последовательность заданы, но карточки пакетов не заполнены фактическими файлами, diff, тестами, run IDs, tested SHA и проверяемыми acceptance criteria. |

## 4. Подтверждённые замечания

### UI-FIND-01 — HIGH: Tenant registration ошибочно выглядит как реализованный UI-сценарий

UI-03 называется Tenant onboarding и Platform Operator Control Center, но фактические UI consumers различаются:

- WorkspaceSwitcher использует GET /api/workspaces, POST /api/workspaces/switch, POST /api/tenants/first-workspace и POST /api/workspaces.
- PendingTenantsView использует GET /api/platform/tenants/pending и POST /api/platform/tenants/{tenantId}/activate.
- CORE также предоставляет POST /api/tenants/register, но на UI-frontend не обнаружен экран или consumer этого endpoint.
- web/components/onboarding/onboarding-wizard.tsx — legacy мастер настройки AI-сотрудника, LLM и каналов; это не Tenant registration UI.

**Исправление реестра:** разделить «Tenant registration UI» (не реализован / DEFER) и «Platform Operator pending queue» (реализованный экран-кандидат с ограниченным набором действий). Не называть наличие API доказательством наличия пользовательского сценария.

### UI-FIND-02 — HIGH: новые Support и Platform Operator страницы не включены в основную навигацию

В UI-frontend существуют:
- web/app/(app)/support/page.tsx;
- web/app/(app)/platform/tenants/page.tsx.

Но NAV_GROUPS в web/lib/nav.ts не содержит support или platform/tenants. SidebarNav строится из этой конфигурации. Значит, наличие page route подтверждено, но наличие обычного пользовательского navigation entry не подтверждено; доступ по прямому URL не равен завершённому навигационному сценарию.

Для Platform Operator отдельная навигация может быть намеренно скрытой — это требует решения владельца. Для Support необходимо решить, где пользователь должен находить раздел.

**Исправление реестра:** добавить отдельное поле «route существует / entry в navigation / server guard / пользовательский сценарий». Зафиксировать отсутствие nav entry как факт, а не предполагать, что страница полностью интегрирована в App Shell.

### UI-FIND-03 — HIGH: новые страницы не покрыты текущим browser/a11y audit

Проверено по UI SHA:

- web/e2e/a11y.check.mjs сканирует 18 legacy routes в двух темах; /support и /platform/tenants в ROUTES отсутствуют.
- web/scripts/audit-phases.mjs использует SECTION_IDS, в котором нет support и platform/tenants.
- web/e2e/ops.check.mjs проверяет legacy Ops сценарии; вызов /platform/tenants или pending Tenant queue в нём не обнаружен.
- В UI-frontend нет отдельных UI component tests для SupportView и PendingTenantsView.
- web/tests/workspace-selection.test.ts покрывает helper resolveWorkspaceSelection: no active selection, valid selection, stale selection и legacy default. Это unit test, не authenticated browser test.
- web/tests/rest-adapter.test.ts изменён для REST error behavior. Отдельный web/tests/api-error-catalog.test.ts в UI branch отсутствует; такой файл есть на CORE branch.

**Исправление реестра:** добавить точные test paths и раздельные статусы «test exists / run / passed / authenticated E2E accepted». Добавить отдельные browser suites для Support и Platform Operator queue; включить эти маршруты в axe и responsive audit после решения вопроса безопасного fixture.

### UI-FIND-04 — BLOCKER: audit fixture содержит destructive SQL и synthetic provisioning

В web/scripts/audit-phases.mjs:
- resetAuditPostgres выполняет TRUNCATE workspaces, saas_tenants, saas_platform_operator_grants и saas_control_plane_audit с CASCADE;
- provisionAuditTenant напрямую вставляет synthetic Tenant, approved Workspace mapping, Tenant membership, Platform Operator grant и audit records;
- prepareEnvA вызывает resetAuditPostgres и provisionAuditTenant;
- phaseP1 вызывает prepareEnvA.

В web/e2e/lib/audit-fixture.mjs:
- resetA11yFixture выполняет аналогичный TRUNCATE ... CASCADE;
- provisionAuditTenant напрямую создаёт synthetic Tenant/mapping/membership/operator grant;
- resetA11yFixture удаляет локальное .data состояние.

В просмотренных функциях нет проверки allowlist host/database для DATABASE_URL и нет обязательного owner opt-in guard перед destructive SQL. Workflow ui-audit.yml в GitHub Actions задаёт отдельный локальный service PostgreSQL aiws_audit, что ограничивает штатный CI job его ephemeral service-контейнером. Однако сами scripts можно вызвать вне этого workflow с другим DATABASE_URL; это не защищено проверкой назначения базы.

Это не утверждение, что CI service использует shared DB. Это подтверждённый риск повторного использования scripts вне изолированного workflow.

**Исправление реестра:** UI-12 должен явно фиксировать destructive reset и synthetic direct-SQL fixture как BLOCKER для локального/shared использования до отдельного безопасного redesign. Нужны строгая allowlist проверки hostname/database, обязательные opt-in flags, fail-closed поведение и запрет broad TRUNCATE. Не запускать существующий fixture до устранения риска и отдельного разрешения владельца.

### UI-FIND-05 — HIGH: Support UI покрывает только часть имеющегося Support API

Подтверждённый consumer web/components/support/support-view.tsx:
- GET /api/saas/product-blocks/support;
- POST /api/saas/product-blocks/support для создания обращения с subject, description, priority и category;
- чтение списка обращений, событий, SLA projection, публичных инцидентов, status components, подписок и сохранённых in-app notifications.

CORE GET projection ограничивает список обращений: Tenant Admin видит обращения Tenant, member — только собственные. CORE возвращает notificationDispatchEnabled=false; UI корректно сообщает, что автоматическая доставка отключена. Business calendar calculation может быть deferred; UI это также отображает.

Но UI не использует существующие mutation actions Support API:
- transition_ticket;
- assign_ticket;
- set_priority;
- record_first_response;
- toggle_notification_subscription;
- subscribe_notifications;
- create_sla_policy.

UI показывает число подписок, но не предоставляет управление ими. UI не предоставляет ticket status/assignment/priority management и не имеет read/ack действия для Support notifications.

Отдельно: notification-bell.tsx использует legacy useEventsCenter/useMarkAllEventsRead и /api/events. Это legacy event center, а не consumer SaaS Support notification projection. Не объединять эти два механизма в одном описании без явной связи.

**Исправление реестра:** разделить Support ticket intake/list, ticket administration, public incidents/status, subscriptions/delivery и read/ack. В текущем UI статус — «создание обращения + read-only просмотр», а не полный Support lifecycle. Не обещать email/webhook или автоматическую доставку.

### UI-FIND-06 — HIGH: legacy Leads import не является SaaS Import consumer

web/components/leads/leads-view.tsx и web/components/leads/import-card.tsx реализуют существующий импорт Excel/CSV через parseFile, сопоставление колонок и useCreateLeads. REST adapter отправляет пакет лидов через /api/collections/leads/batch.

Это не SaaS import-job flow из CORE product block onboarding: /api/saas/product-blocks/onboarding с execute_import_csv / execute_import_xlsx и durable job/row outcome/recovery. В UI branch не найден consumer этого SaaS import flow.

**Исправление реестра:** явно выделить legacy Leads import (уже существует в main) и отдельный будущий SaaS Import UI. Для SaaS Import UI решение — DEFER до согласования upload, mapping, job status, pagination, replay/recovery и Tenant Admin permissions. Не считать M-11 реализованным UI сценарием.

### UI-FIND-07 — HIGH: generation epoch проверяется в lifecycle projection, но не в request resolver

В CORE:
- resolveRuntimeTenantLifecycle в web/lib/server/tenant-context-store.ts сравнивает membership scope_generation_epoch с Tenant generation_epoch и при несовпадении возвращает tenant_unavailable.
- resolveRuntimeTenantRequestContext вызывает resolveTenantRequestContext.
- resolveTenantRequestContext в web/lib/server/tenant-context.ts проверяет active Tenant, active membership, approved Workspace mapping и Workspace role, но SQL не сравнивает scope_generation_epoch с generation_epoch.

Тесты:
- web/tests/tenant-lifecycle-projection.test.ts проверяет stale membership generation для lifecycle projection.
- web/tests/tenant-context.test.ts не содержит epoch case.
- web/tests/tenant-authorization-guard.test.ts не содержит epoch case.
- web/tests/tenant-lifecycle-postgres.integration.test.ts проверяет увеличение и синхронизацию epoch в lifecycle, но это не заменяет negative test самого request resolver/guard.

Это подтверждённое расхождение двух server paths, но само по себе не доказывает эксплуатационную уязвимость. До закрытия вопроса нельзя считать Tenant authorization acceptance завершённой. UI не должен пытаться компенсировать этот guard на клиенте.

**Требование к CORE:** добавить/предоставить доказательства для stale lower epoch, future epoch, revoked membership, inactive Tenant, unapproved mapping, cross-Tenant Workspace и повторного запроса той же session после lifecycle transition. Либо доказать инвариант, который исключает stale membership на момент authorization.

### UI-FIND-08 — MEDIUM: API error fallback 409 трактует неизвестный конфликт как duplicate

В web/lib/api/error-catalog.ts API_ERROR_FALLBACK_BY_HTTP_STATUS задаёт 409 → duplicate. Если сервер вернул неизвестный/отсутствующий body.code при 409, UI классифицирует любой конфликт как duplicate, хотя это может быть другой доменный конфликт.

rest-adapter.ts сохраняет известный body.code независимо от HTTP status и не проверяет соответствие кода каноническому status из API_ERROR_HTTP_STATUS. Это может скрыть несогласованность response envelope.

**Исправление реестра:** зафиксировать этот риск в API contract package; согласовать с CORE нейтральный fallback для неизвестного 409 и поведение при code/status mismatch. Не менять контракт односторонне в рамках этого аудита.

### UI-FIND-09 — MEDIUM: Workspace selector требует дополнительных race/contract tests

WorkspaceSwitcher соответствует текущей форме GET /api/workspaces: workspaces, activeWorkspaceId, defaultWorkspaceId, context.kind, tenantStatus, tenantRole и capabilities. UI использует capability flags только как подсказку; server mutation routes повторно проверяют полномочия.

Однако load path не имеет request sequence/abort guard, аналогичного PendingTenantsView. Также legacyDefault допускает вывод о legacy mode при отсутствии context и пустом списке, хотя текущий CORE endpoint возвращает явный context.kind. Это не доказанная эксплуатационная ошибка, но контрактная регрессия или поздний ответ при смене контекста могут оставить UI в неверном состоянии.

**Исправление реестра:** добавить tests для отсутствующего/неизвестного context, смены Workspace во время запроса, позднего ответа старого контекста и очистки прежних данных. Рассмотреть fail-closed для отсутствующего lifecycle projection.

### UI-FIND-10 — HIGH: функциональные пакеты UI слишком крупные для переноса

- UI-08 объединяет Documents, Tasks и Training — три самостоятельных сценария и набора API.
- UI-04 объединяет ticket lifecycle, public incident status, notifications, delivery и SLA.
- UI-05 объединяет CRM и Leads, хотя Leads import остаётся отдельным legacy flow.
- UI-07 смешивает legacy Agents/AI traces и будущий SaaS AI product-block UI.
- UI-09 объединяет независимые provider integrations с разными credential lifecycle и error states.

**Исправление реестра:** сохранить обзорные группы, но добавить дочерние package IDs и отдельные acceptance criteria. Не переносить все компоненты группы одной транзакцией только потому, что они находятся в одном разделе инвентаризации.

### UI-FIND-11 — MEDIUM: UI inventory не содержит полной baseline route/navigation карты

Текущий nav.ts описывает семь основных пунктов и группу «Ещё», legacy redirects для /leads, /docs, /calendar и /team, а также размещение Help в личном меню. UI_INVENTORY перечисляет изменённые UI-пакеты, но не даёт полного списка существующих в main страниц и aliases с явной пометкой «уже существует / не требует переноса».

**Исправление реестра:** добавить baseline route map и отделить новые страницы от существующих. Отдельно указать public routes и redirects. Это позволит не планировать повторный перенос существующих CRM, Leads, Docs, Calendar, Tasks, Team, Integrations, Settings и других страниц.

## 5. Подтверждённая UI ↔ CORE endpoint/DTO матрица

| UI consumer | Endpoint | Подтверждённый контракт / статус |
|---|---|---|
| WorkspaceSwitcher | GET /api/workspaces | workspaces, activeWorkspaceId, defaultWorkspaceId, context.kind, tenantStatus, tenantRole, capabilities.canProvisionFirstWorkspace/canCreateWorkspace |
| WorkspaceSwitcher | POST /api/workspaces/switch | принимает workspaceId; сервер повторно проверяет durable Tenant membership и approved mapping |
| WorkspaceSwitcher | POST /api/tenants/first-workspace | создаёт первый Workspace и назначает его активным; UI consumer существует |
| WorkspaceSwitcher | POST /api/workspaces | Tenant Admin-only создание дополнительного Workspace; UI consumer существует |
| Tenant registration | POST /api/tenants/register | CORE API существует; UI consumer не найден |
| PendingTenantsView | GET /api/platform/tenants/pending | items[{id,name,status,createdAt,generationEpoch:string}], nextCursor, hasMore; strict Platform Operator guard |
| PendingTenantsView | POST /api/platform/tenants/{tenantId}/activate | UI ожидает подтверждение tenant.status=active; CORE возвращает status и generationEpoch |
| SupportView | GET /api/saas/product-blocks/support | tickets, ticketEvents, slaPolicies, incidents, components, incidentUpdates, notificationSubscriptions, inAppNotifications, notificationDispatchEnabled |
| SupportView | POST /api/saas/product-blocks/support | создание обращения; UI ожидает HTTP 201 и {id,status:"open"} |
| SaaS AI UI | GET /api/saas/product-blocks/ai | API существует, но SaaS AI UI consumer в проверенных entry points не обнаружен |
| SaaS Import UI | POST /api/saas/product-blocks/onboarding | API/job flow существует; текущий Leads import его не использует |

Дополнительные факты:
- PendingTenantsView DTO совпадает с listRuntimePendingTenants: generationEpoch представлен decimal string.
- Support GET role projection разделяет Tenant Admin и member scope; автоматическая доставка отключена.
- SaaS AI GET возвращает assistants, knowledgeSources, assistantVersions, top-level capabilities.canCreateAssistant и per-assistant canCreateVersion/canPublish/canDisable. Это guidance для UI, не замена server authorization.
- В API error union 27 кодов. Retry-After парсится в миллисекунды, но автоматический retry не запускается.
- Legacy NotificationBell использует /api/events, а legacy Leads import — /api/collections/leads/batch. Их нельзя выдавать за SaaS Support notifications или SaaS Import jobs.

## 6. Что добавить в UI_INVENTORY.md

### Файлы/компоненты и route ownership

Добавить точные ссылки на:
- web/app/(app)/support/page.tsx и web/components/support/support-view.tsx;
- web/app/(app)/platform/tenants/page.tsx и web/components/platform/pending-tenants-view.tsx;
- web/components/layout/workspace-switcher.tsx и web/lib/workspace-selection.ts;
- web/lib/nav.ts и web/components/layout/sidebar-nav.tsx;
- web/components/layout/notification-bell.tsx как legacy event center;
- web/components/leads/leads-view.tsx и web/components/leads/import-card.tsx как legacy import;
- web/components/onboarding/onboarding-wizard.tsx как legacy AI onboarding;
- web/lib/api/types.ts, web/lib/api/error-catalog.ts, web/lib/api/rest-adapter.ts, web/lib/server/store.ts;
- AGENTS.md;
- .github/workflows/ui-audit.yml и .github/workflows/ui-w4-acceptance.yml;
- web/e2e/a11y.check.mjs, web/e2e/lib/audit-fixture.mjs, web/e2e/lib/harness.mjs;
- web/scripts/audit-phases.mjs, web/scripts/audit-screens.mjs, web/scripts/audit-post.py;
- web/tests/workspace-selection.test.ts и web/tests/rest-adapter.test.ts.

### Тесты, которых не хватает для UI acceptance

Предлагаемые тестовые файлы/сценарии — это требования к будущей работе, не утверждение, что они уже существуют:
- web/tests/support-view.test.tsx — loading/error/empty, member/admin projection, create ticket, dispatch disabled, unknown DTO;
- web/tests/pending-tenants-view.test.tsx — 401/403, malformed DTO, cursor/search, activation conflict/success;
- web/tests/workspace-switcher.test.tsx — lifecycle states, unknown/missing context, late response after context switch;
- web/tests/api-error-catalog.test.ts — 409 fallback and code/status mismatch;
- web/e2e/support.check.mjs — authenticated ticket intake/list and role isolation;
- web/e2e/platform-tenants.check.mjs — strict operator guard, queue pagination/search, activation and conflict;
- web/e2e/workspace-selection.check.mjs — explicit selection, first Workspace, additional Workspace, stale/revoked context;
- расширить web/e2e/a11y.check.mjs и web/scripts/audit-phases.mjs маршрутами Support и Platform Operator queue;
- SaaS import/registration E2E создавать только после появления соответствующих UI consumers и утверждения fixture strategy.

## 7. Что добавить/уточнить в CORE_INVENTORY.md

1. Route-to-consumer таблицу для Workspace lifecycle, Tenant registration, Platform Operator queue/activation, SaaS Support, SaaS AI и SaaS Import.
2. Для каждого endpoint: HTTP method, request DTO, response DTO, canonical error code/status, role projection, Tenant/Workspace scope, mutation/idempotency semantics, связанные route tests.
3. Для Support указать не только platform incident routes, но и dynamic product-block route GET/POST /api/saas/product-blocks/support; перечислить ticket actions и notificationDispatchEnabled=false.
4. Для AI указать additive capability projection и явно отметить отсутствие Tenant-scoped provider/model catalog и UI consumer.
5. Для Import указать, что current Leads UI использует legacy /api/collections/leads/batch, а SaaS onboarding import endpoint не имеет UI consumer.
6. Отдельно отразить generation epoch discrepancy: lifecycle projection проверяет epoch equality, а resolveTenantRequestContext в web/lib/server/tenant-context.ts — нет. Сослаться на соответствующие negative tests, когда они будут добавлены.
7. Обновить CORE source HEAD и changed-file count до текущих значений.

## 8. Рекомендации по KEEP / REWORK / DEFER / DROP

| Область | Рекомендация | Причина |
|---|---|---|
| Existing App Shell / CRM / Leads / Docs / Tasks / Training / Analytics / integrations | KEEP baseline; переносить только фактический UI diff | Основные страницы уже есть в main; повторный перенос не нужен |
| Workspace selector | KEEP / REWORK | API projection подтверждена; нужны race/unknown-context tests и auth E2E |
| Platform pending queue | REWORK | UI route и CORE API существуют; nav entry и browser acceptance отсутствуют |
| Tenant registration screen | DEFER | CORE endpoint есть, UI consumer не найден |
| Support ticket intake/read | KEEP / REWORK | GET/POST consumer существует; ticket management actions не подключены |
| Support notifications/read-ack/delivery | DEFER / REWORK | dispatch disabled; legacy event center — отдельная система |
| Legacy Leads import | KEEP baseline | Работает через legacy batch endpoint; не является SaaS import consumer |
| SaaS Import UI | DEFER | Нет UI consumer для durable import job lifecycle |
| Legacy Agents/AI traces | KEEP baseline, не переименовывать в SaaS AI | Используют legacy AI client/API |
| SaaS AI product-block UI | DEFER | Нет consumer; provider/model catalog и accounting gates не закрыты |
| Docs / Tasks / Training dialogs | REWORK и разделить на отдельные пакеты | Независимые пользовательские сценарии и acceptance |
| Provider integration cards | REWORK по каждому провайдеру | Не считать наличие карточки доказательством рабочего connector/credential lifecycle |
| Accessibility/responsive | KEEP как cross-cutting gate, REWORK coverage | Новые маршруты не включены в существующие route lists |
| Audit fixture/workflows | DEFER | Destructive SQL и synthetic direct-SQL provisioning требуют безопасного redesign |
| Commercial/quotas UI | DEFER | Не обнаружено подтверждённого UI consumer/published values в текущем UI slice |
| Customization builder / marketplace | DEFER | Roadmap/architecture, не подтверждённые готовые UI функции |
| DROP | Сейчас не рекомендую | Недостаточно доказательств, что какой-либо существующий пользовательский сценарий надо удалять |

## 9. Требования к responsive, accessibility и authenticated E2E

### Responsive
Для каждого нового экрана Support и Platform Operator queue зафиксировать:
- 390 px: отсутствие горизонтального overflow, читаемые формы/карточки, доступные pagination и dialog controls;
- 768/1024 px: корректная перестройка колонок, фильтров и форм;
- 1440 px: desktop layout, читаемые таблицы/карточки;
- проверку длинных названий Tenant, больших ticket subjects, пустых/ошибочных состояний и узких диалогов.

### Keyboard / screen reader
- tab order, видимый focus, skip link;
- открытие/закрытие Dialog через Enter/Space/Escape;
- focus trap и возврат фокуса после закрытия;
- доступные labels для search, pagination, priority, status и activation;
- aria-live/role=status для loading/success и role=alert для ошибок;
- axe WCAG 2.1/2.2 A/AA по новым маршрутам и обеим темам;
- отдельная ручная проверка VoiceOver и NVDA. Автоматический axe не заменяет screen-reader review.

### Authenticated E2E
Только на отдельно разрешённом безопасном окружении и без synthetic identity/authorization bypass:
- Platform Operator: очередь доступна только при strict grant; Tenant Admin/member получают отказ;
- pending queue: поиск, cursor pagination, stale cursor, refresh, activation, concurrent state change;
- Workspace: legacy default, pending Tenant, active Tenant без Workspace, selection required, selected, stale/revoked membership;
- Support: member видит только собственные обращения, Tenant Admin — Tenant scope; create ticket, error/ambiguous result, dispatch disabled;
- проверка смены Tenant/Workspace во время in-flight request и отсутствие отображения старых данных.

До отдельного решения владельца не использовать текущие destructive audit fixture scripts для authenticated acceptance.

## 10. CORE independent follow-up

CORE должен независимо проверить:
1. Generation epoch equality в request authorization resolver и добавить негативные tests на stale/future epoch. Текущий lifecycle projection test не покрывает request guard.
2. Tenant registration и first-workspace authorization, включая session continuity после активации и повторного входа.
3. Полный route authorization inventory для Support, Platform Operator, AI и onboarding/import.
4. Support mutation contract: ticket status/assignment/priority/first response, subscription actions, отсутствие notification delivery и read/ack.
5. API error envelope consistency: unknown 409, known code + mismatched HTTP status.
6. Storage multi-instance consistency и ограничения process-local mirror/write-behind; не считать UI static CI подтверждением этой части.
7. Обновить source SHA CORE_INVENTORY и exact endpoint/DTO/test matrix.

## 11. CI и фактические доказательства

### UI
GitHub Actions run 51915488002 — UI W-4 static acceptance, completed/success, head SHA a424e2173cd90da873e426a7138dd3c6534d2456.

Workflow включает:
- npm ci;
- TypeScript;
- ESLint;
- полный Vitest suite;
- focused Workspace selection tests;
- color-token checks;
- production build.

Workflow summary прямо отмечает как outstanding:
- responsive screenshots и authenticated Tenant/Workspace E2E;
- physical-device review;
- VoiceOver/NVDA checks.

Поэтому результат подтверждает static/unit/build acceptance на указанном SHA, но не visual/a11y/authenticated acceptance.

### CORE
GitHub Actions run 51943963388 — W-4 TC/TX PostgreSQL acceptance (PG16/PG17), completed/success, head SHA d9167b182e7834b15c46ec067194581534ce6164.

В PR #127 run 51943971694 UI-аудит имеет conclusion skipped. Это ожидаемое разделение workflow, но не UI acceptance evidence.

### Ограничение аудита
Никакие tests/workflows/fixtures в рамках настоящего review не запускались. Никаких изменений product code, tests, workflows, AGENTS или трёх inventory docs не сделано.

## 12. Вопросы владельцу

1. Должен ли Support быть видимым пунктом основной навигации для Tenant users?
2. Нужен ли отдельный Platform Operator navigation entry, или прямой URL при строгом server guard является сознательным решением?
3. Входит ли Tenant registration UI в ближайший UI scope, или пока достаточно CORE API и first-workspace selector?
4. Какие Support actions должны быть доступны в UI: только создание/просмотр или также статус, назначение, priority, SLA и подписки?
5. Подтверждается ли сохранение legacy Leads import до отдельного SaaS Import UI?
6. Какой безопасный fixture strategy владелец разрешает для authenticated E2E без synthetic Tenant/Workspace/User?
7. Согласны ли разделить M-09, M-10 и M-21 на самостоятельные package IDs?

## 13. Итоговые решения

- CORE_INVENTORY: **PASS WITH GAPS** — сохранить структуру, добавить точную UI dependency/DTO/test матрицу и обновить SHA/count.
- UI_INVENTORY: **PASS WITH GAPS** — сохранить 13 обзорных областей, исправить Tenant registration claim, отделить legacy consumers, добавить navigation/baseline map, exact tests, fixture risk и coverage gaps.
- MIGRATION_REGISTER: **NOT READY** — заполнить package cards для каждого пакета фактическими файлами, diff, endpoints/DTO, tests, workflow run URLs, tested SHA, risks, owner и acceptance. Разделить слишком крупные пакеты.
- Общий migration gate: **NO-GO** до заполнения карточек и закрытия BLOCKER/HIGH.
- Самостоятельная UI-разработка в UI-frontend может продолжаться в пределах подтверждённых API/DTO; отсутствующие server capabilities оформлять через handoff.
- PR #127 не сливать; main и CORE не изменять в рамках этого review.

**Проверяющий:** UI-FRONTEND  
**Отчёт подготовлен по фактическим refs и source files, указанным в разделе 2.**
