# UI — инвентаризация интерфейсной части

**Дата снимка:** 2026-12-26  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Источник:** `UI-frontend`  
**Проверенный HEAD источника:** `a424e2173cd90da873e426a7138dd3c6534d2456`  
**База сравнения:** `main@2f3c312d6f779d6f13e76c212ec8cbb24e721d2f`  
**Merge base:** `5adcc7090e6a0f963cb397783fe535b463f42b52`  
**Git divergence:** 186 ahead / 20 behind; 75 файлов в compare.

> Это инвентаризация изменений ветки UI, а не подтверждение готовности всех экранов или полного интеграционного acceptance. Отдельный успешный статический аудит не доказывает прохождение authenticated Tenant E2E, всех responsive/device сценариев или совместимость с текущим CORE HEAD.

## 1. Краткий вывод

UI-ветка затрагивает:
- App shell, навигацию и Workspace selection;
- Tenant и Platform Operator UI;
- Support incidents и notifications;
- CRM, dialogs, documents, tasks, training, analytics;
- системные настройки и интеграционные карточки;
- accessibility, responsive/mobile и E2E harness;
- общие API types/error catalog/rest adapter и server store;
- audit scripts/workflows и документацию совместимости.

UI содержит 75 изменённых файлов. Большая часть относится к frontend и E2E, но несколько файлов являются общими с CORE и не могут переноситься независимо.

## 2. Состав изменений

| Область | Файлов | Что обнаружено |
|---|---:|---|
| `web/` | 61 | страницы, компоненты, API client/types, E2E, audit scripts и tests |
| `docs/audits/` | 11 | отчёты, remediation, compatibility и handoff registers |
| `.github/workflows/` | 2 | UI audit и UI W-4 acceptance |
| `AGENTS.md` | 1 | инструкции UI-агента |
| **Всего** | **75** | По сравнению GitHub с указанным main |

## 3. Реестр функциональных блоков UI

### UI-01. App shell, navigation и responsive layout

**Назначение:** основная оболочка приложения, навигация, topbar/sidebar, mobile tabbar, status/notification surfaces.

**Обнаруженные элементы:**
- `web/components/layout/app-shell.tsx`
- `topbar.tsx`
- `sidebar-bottom.tsx`
- `mobile-tabbar.tsx`
- `channel-status.tsx`
- `notification-bell.tsx`
- `web/app/layout.tsx`
- `web/styles/globals.css`

**Зависимости:** authentication/session, route map, navigation permissions, Workspace context, shared design tokens.

**Критерии:** корректная навигация при разных ролях и состояниях Workspace; keyboard/screen-reader usability; mobile breakpoints; отсутствие визуального отображения действий без серверного разрешения.

**Предварительное решение:** KEEP/REWORK после проверки на новой базе main и согласования общего app shell.

### UI-02. Workspace selector и выбор контекста

**Назначение:** выбор текущего Workspace, отображение доступных пространств и обновление пользовательского контекста.

**Обнаруженные элементы:**
- `web/components/layout/workspace-switcher.tsx`
- `web/lib/workspace-selection.ts`
- `web/tests/workspace-selection.test.ts`
- соответствующие изменения `web/lib/api/types.ts`, `rest-adapter.ts`, `server/store.ts`.

**Зависимости:** CORE Workspace lifecycle projection, memberships, session persistence, API contracts и role-aware visibility.

**Критические вопросы:** различие отсутствующего, pending и активного Workspace; поведение после смены Tenant/role; запрет локально выдумывать Workspace; корректность refresh/recovery.

**Предварительное решение:** KEEP как важный UI-пакет, но переносить после подтверждения точного CORE DTO и session semantics.

### UI-03. Tenant onboarding и Platform Operator Control Center

**Назначение:** пользовательские сценарии регистрации Tenant, отображение ожидающей активации и операторская обработка Tenant.

**Обнаруженные элементы:**
- `web/app/(app)/platform/tenants/page.tsx`
- `web/components/platform/pending-tenants-view.tsx`
- handoff/compatibility документы в `docs/audits/`.

**Зависимости:** Tenant registration/activation routes, Platform Operator grants, отдельная авторизация оператора, lifecycle projection.

**Критические вопросы:** Platform Operator не должен выводиться из Tenant role/email/client field; UI не является границей авторизации; должны быть разные состояния pending/active/forbidden/error.

**Предварительное решение:** REWORK/DEFER до подтверждения API и security acceptance на новом интеграционном baseline.

### UI-04. Support и incident notifications

**Назначение:** пользовательский интерфейс обращений/инцидентов и уведомлений.

**Обнаруженные элементы:**
- `web/app/(app)/support/page.tsx`
- `web/components/support/support-view.tsx`
- изменения `notification-bell.tsx`
- `docs/audits/UI_SUPPORT_COMPATIBILITY_20261226.md`.

**Зависимости:** Support API, tenant-recipient scope, read/unread/ack semantics, каналы доставки и permission projection.

**Критические вопросы:** что реально поддерживается API; кто видит incident; read/ack semantics; нельзя отображать email/webhook delivery как активную без подтверждения backend.

**Предварительное решение:** KEEP/REWORK после согласования CORE DTO и проверки role-safe поведения.

### UI-05. CRM и leads

**Назначение:** CRM view, Kanban, создание и работа с лидами.

**Обнаруженные элементы:** `web/components/crm/crm-kanban.tsx`, `crm-view.tsx`, `new-lead-dialog.tsx`, `web/components/system/crm-card.tsx`, E2E CRM/leads.

**Зависимости:** существующие CRM APIs, tenant scoping, Workspace context, permissions, import pipeline.

**Критические вопросы:** tenant isolation; общая организация vs отдельный Workspace; поведение при лимитах/ошибках; отсутствие UI-only success.

**Предварительное решение:** KEEP как кандидат, но сверить с новой базой main и актуальными CORE API. Не считать новые CRM endpoints частью UI-инвентаризации, если они не присутствуют в UI diff.

### UI-06. Dialogs, chat и widget

**Назначение:** диалоги, контекст чата, chat thread и widget interaction.

**Обнаруженные элементы:**
- `web/components/dialogs/chat-context-card.tsx`
- `chat-thread.tsx`
- `web/components/ui/dialog.tsx`
- `web/components/widget/widget-chat.tsx`.

**Зависимости:** AI/API contracts, accessible dialog primitives, message/thread state, permissions.

**Критические вопросы:** modal focus management, escape/close behavior, keyboard navigation, loading/error states, безопасная передача AI context.

**Предварительное решение:** KEEP/REWORK; отдельно проверить accessibility и backend AI task/usage semantics.

### UI-07. Agents, AI traces и AI surfaces

**Назначение:** интерфейс тестирования агента, просмотр AI traces и доступные AI controls.

**Обнаруженные элементы:** `web/components/agents/agent-test-chat-card.tsx`, `ai-traces-card.tsx`, AI-related E2E и audit records.

**Зависимости:** AI gateway, task discriminator, permissions, AI accounting/usage, data minimization.

**Критические вопросы:** не смешивать legacy AI endpoints с SaaS AI product-block API; отображать реальные права/usage; не раскрывать чужие assistant versions или traces.

**Предварительное решение:** REWORK/DEFER для monetized SaaS AI UI до подтверждения CORE accounting и safe read DTO.

### UI-08. Documents, tasks и training

**Назначение:** диалоги создания документов, задач и курсов; пользовательские операции соответствующих разделов.

**Обнаруженные элементы:** `create-document-dialog.tsx`, `create-task-dialog.tsx`, `create-course-dialog.tsx`, соответствующие E2E.

**Зависимости:** существующие backend routes, validation, permissions, Workspace context.

**Критические вопросы:** определить фактический scope изменений; отделить косметические правки от новых сценариев; подтвердить сохранение и ошибочные состояния.

**Предварительное решение:** KEEP/REWORK по отдельным компонентам после функционального diff review.

### UI-09. System settings и integration cards

**Назначение:** системные настройки и UI-карточки интеграций (Avito, Mail, STT, Telegram, VK, CRM).

**Обнаруженные элементы:**
- `web/components/system/settings-view.tsx`
- `avito-card.tsx`
- `mail-settings-tab.tsx`
- `stt-card.tsx`
- `telegram-settings-tab.tsx`
- `vk-card.tsx`
- `crm-card.tsx`.

**Зависимости:** backend integration contracts, credentials lifecycle, provider availability, permission checks.

**Критические вопросы:** какие интеграции реально подключены; как показывается disconnected/error state; не раскрываются ли secrets; не подразумевает ли UI доступность функций, отключённых на backend.

**Предварительное решение:** KEEP/REWORK после сверки по каждой интеграции. Не считать карточку доказательством работающей интеграции.

### UI-10. Analytics

**Назначение:** отображение аналитики и показателей.

**Обнаруженные элементы:** `web/components/analytics/analytics-view.tsx`.

**Зависимости:** analytics API, tenant scope, data freshness и permission projection.

**Критические вопросы:** происхождение показателей, tenant scope, пустые/частичные данные, понятное указание периода и актуальности.

**Предварительное решение:** REWORK после проверки источников данных и бизнес-семантики метрик.

### UI-11. Accessibility и UX quality

**Назначение:** доступность интерфейса, keyboard navigation, focus, semantic roles, contrast и mobile behavior.

**Обнаруженные элементы:**
- `web/e2e/a11y.check.mjs`
- `web/e2e/lib/harness.mjs`
- `web/components/ui/dialog.tsx`
- `web/styles/globals.css`
- audit/remediation reports.

**Зависимости:** все основные UI-компоненты и реальный браузерный сценарий.

**Критические вопросы:** статические проверки не заменяют ручную проверку устройств/assistive technology; нужны реальные authenticated screens и корректный test fixture.

**Предварительное решение:** KEEP как сквозное acceptance-требование, а не отдельный переносимый экран. Тесты переносить вместе с компонентами и harness.

### UI-12. E2E harness и audit tooling

**Назначение:** запуск и организация UI audit фаз, подготовка fixture и проверка экранов.

**Обнаруженные элементы:** `web/e2e/*.check.mjs`, `web/e2e/lib/audit-fixture.mjs`, `harness.mjs`, `web/scripts/audit-phases.mjs`, `audit-post.py`, `audit-screens.mjs`.

**Зависимости:** disposable test environment, safe fixture, auth grants, API contracts, browser/runtime.

**Критические вопросы:** безопасность очистки; отсутствие destructive SQL в shared DB; authenticated execution; корректность report artifacts; воспроизводимость.

**Предварительное решение:** DEFER до отдельной проверки fixture safety и CI workflow. Не переносить workflow и fixture автоматически.

### UI-13. Общие API types, error catalog, adapter и store

**Назначение:** согласованный контрактный слой между UI и сервером.

**Обнаруженные элементы:**
- `web/lib/api/error-catalog.ts`
- `web/lib/api/rest-adapter.ts`
- `web/lib/api/types.ts`
- `web/lib/server/store.ts`
- соответствующие tests.

**Зависимости:** CORE API schema, error codes, HTTP mapping, retry semantics, shared data models.

**Критические вопросы:** эти файлы пересекаются с CORE; нужна единая версия и один согласованный владелец изменений; нельзя брать UI-копию или CORE-копию отдельно без сравнения.

**Предварительное решение:** REWORK как единый контрактный пакет CORE↔UI. Требуется отдельный diff и двустороннее согласование.

## 4. Сквозные UI-зависимости

```mermaid
flowchart TD
  A["Authentication / Session"] --> B["Tenant & Workspace context"]
  B --> C["App shell / Workspace selector"]
  B --> D["Role / Permission projection"]
  D --> E["Navigation and screen visibility"]
  D --> F["Tenant / Platform Operator screens"]
  G["CORE API contracts"] --> H["API types / error catalog / adapter"]
  H --> I["CRM / Support / Import / AI UI"]
  J["Accessibility & responsive primitives"] --> C
  J --> I
  K["Safe authenticated E2E fixture"] --> L["Browser acceptance"]
  L --> M["Combined CORE + UI acceptance"]
```

Схема — плановая зависимость. Она не доказывает, что каждый компонент уже подключён к соответствующему CORE route.

## 5. Особые ворота при переносе UI

| Gate | Что подтвердить | До закрытия нельзя |
|---|---|---|
| G-UI-01 Workspace context | Точный DTO и session behavior CORE | Использовать mock/local context как рабочую истину |
| G-UI-02 Platform Operator | Отдельный server-side grant и lifecycle | Показывать/разрешать operator action обычному Tenant пользователю |
| G-UI-03 API contracts | Точные request/response/error/retry semantics | Подменять отсутствующие endpoints или придумывать DTO |
| G-UI-04 SaaS AI | Safe read DTO, role scope и durable accounting | Показывать monetized AI функции как доступные |
| G-UI-05 Support | Реальные notification channels и read/ack semantics | Обещать недоступную доставку |
| G-UI-06 E2E fixture | Disposable DB, safe isolation, authenticated flow | Запускать audit с broad destructive reset в shared среде |
| G-UI-07 Accessibility | Keyboard/screen-reader/device acceptance | Считать static checks полной UX приёмкой |

## 6. Правила переноса UI

1. Переносить пользовательские возможности, а не просто папки/компоненты.
2. У каждого пакета должны быть пользовательский сценарий, API contract, role scope, loading/empty/error states и acceptance evidence.
3. Общие файлы API types/error catalog/adapter/store не переносить независимо от CORE.
4. E2E tests и fixture — только после отдельной проверки безопасности и тестовой среды.
5. Не считать статический UI acceptance эквивалентом authenticated end-to-end acceptance.
6. Не отображать тариф, AI credits, доступность интеграции или Marketplace как активные без server-derived entitlement.
7. UI visibility не является authorization boundary; сервер остаётся источником истины.

## 7. Предварительная очередность UI-пакетов

1. Общие контракты: API types, errors, retry, Workspace projection.
2. App shell и Workspace selector.
3. Tenant onboarding и Platform Operator UI после security gate.
4. CRM / Documents / Tasks / Training — по подтверждённым API и пользовательским сценариям.
5. Support incidents и notifications после read/ack contract.
6. Import UI и reconciliation после durable backend results.
7. SaaS AI surfaces после safe DTO и end-to-end accounting.
8. Commercial/tariff/entitlement UI после утверждения значений владельцем.
9. Customization builder, extensions и Marketplace — отдельные будущие пакеты, не считать текущей реализацией.

Это плановая рекомендация; не разрешение начать разработку или публикацию функций.

## 8. Что ещё требуется для завершения инвентаризации

- Разобрать каждый из 61 изменённого файла web по фактическому diff и пользовательскому сценарию.
- Подтвердить, какие изменения функциональны, а какие косметические/технические.
- Сопоставить UI calls с точными CORE route/DTO на source SHA.
- Проверить все общие файлы с CORE.
- Подтвердить, какие E2E suites запускались на точном UI HEAD и что они реально покрывают.
- Отдельно подтвердить authenticated Tenant E2E, responsive/device review и assistive technology coverage.
- Получить от UI независимое заключение о полноте этой карты.

## 9. Источники для независимой проверки

Ветка UI `UI-frontend`:
- `docs/audits/UI_W4_FRONTEND_AUDIT_20261226.md`
- `UI_W4_FRONTEND_AUDIT_CORE_BASE_20261226.md`
- `UI_CORE_COMPATIBILITY_20261226.md`
- `UI_SUPPORT_COMPATIBILITY_20261226.md`
- `UI_W4_HANDOFF_REGISTER.md`
- `UI_W4_CORE_REQUESTS_20261226.md`
- `UI_FRONTEND_REMEDIATION_PLAN.md`
- `UI_STAGE_BC_FINAL_STATUS_20261225.md`
- `UI_AUDIT_RUN_51753323799.md`
- `UI_AUDIT_RUN_51763294988.md`
- `web/components/`, `web/app/`, `web/e2e/`, `web/lib/api/`

**Статус документа:** первичная инвентаризация подготовлена; ожидает независимой проверки UI и сверки с CORE.


## 10. Результаты независимой проверки CORE и UI (2026-12-26)

**Итоговая оценка:** PASS WITH GAPS. Обзорные 13 областей сохраняются, но наличие страницы или компонента нельзя считать доказательством законченного пользовательского сценария.

Источники:
- [Независимый отчёт UI](handoffs/inbox/UI-INVENTORY-REVIEW-RESULT-20261226.md)
- [Независимый отчёт CORE](handoffs/inbox/CORE-INVENTORY-REVIEW-RESULT-20261226.md)

### Подтверждённые уточнения UI

1. **Tenant registration UI отсутствует.** CORE endpoint `POST /api/tenants/register` существует, но UI consumer не найден. Не путать его с legacy `onboarding-wizard.tsx` (настройка AI-сотрудника) или с Platform Operator pending queue. Регистрация UI — DEFER.
2. **Pending Tenant queue существует как отдельный экран-кандидат**, но наличие route не доказывает интеграцию в основную навигацию. `/support` и `/platform/tenants` отсутствуют в `NAV_GROUPS`; для Support нужно решение о размещении, для Platform Operator допустимость скрытой навигации должна быть осознанной.
3. **Browser/a11y coverage новых страниц отсутствует в текущем audit scope.** Support и Platform Tenants не включены в текущие route lists; отдельных component tests для соответствующих views не обнаружено. Требуются отдельные browser suites и keyboard/axe/responsive coverage после решения fixture safety.
4. **Support UI — ограниченный сценарий:** создание обращения и read-only просмотр. Ticket transition/assignment/priority/first-response, subscription management и notification read/ack не подключены. `notification-bell.tsx` использует legacy `/api/events`, а не SaaS Support notification projection. Автоматическая доставка отключена (`notificationDispatchEnabled=false)); не обещать email/webhook.
5. **Legacy Leads import не является SaaS Import.** Текущий UI использует `/api/collections/leads/batch`; SaaS onboarding import-job endpoint не имеет UI consumer. SaaS Import UI — DEFER до согласования upload, mapping, job status, pagination, replay/recovery и Tenant Admin permissions.
6. **Legacy AI UI не является SaaS AI consumer.** Не подтверждён UI consumer для `GET /api/saas/product-blocks/ai`; legacy Agents/Knowledge/trace поверхности нужно описывать отдельно от будущего SaaS AI editor.
7. **API error contract:** неизвестный HTTP 409 сейчас может fallback-классифицироваться как duplicate; отдельно согласовать нейтральный fallback и поведение при несовпадении `body.code` с HTTP status. Односторонне контракт не менять.
8. **Workspace selector:** DTO текущего CORE endpoint подтверждён, но нужны tests для отсутствующего/неизвестного context, смены Workspace во время запроса, позднего ответа старого контекста и очистки прежних данных.
9. **Большие UI-пакеты декомпозировать:** Support lifecycle; CRM и Leads import; legacy AI и SaaS AI; Documents/Tasks/Training; интеграции по каждому provider. Обзорные блоки можно сохранить, но не переносить их одним пакетом.
10. **Добавить baseline route/navigation map.** Явно различать существующие в main страницы/aliases и новые UI изменения, чтобы не планировать повторный перенос уже имеющихся CRM, Leads, Docs, Calendar, Tasks, Team, Integrations и Settings.

### Route-to-consumer baseline

| UI surface | Фактический consumer / endpoint | Ограничение |
|---|---|---|
| WorkspaceSwitcher | `GET /api/workspaces`, switch/create/first-workspace mutations | Нужны race/unknown-context tests и authenticated acceptance |
| Tenant registration | `POST /api/tenants/register` | API есть; UI consumer не найден |
| PendingTenantsView | `GET /api/platform/tenants/pending`, activate POST | Экран есть; навигация и browser acceptance не подтверждены |
| SupportView | GET/POST `/api/saas/product-blocks/support` | Intake + read-only view; admin actions/read-ack не подключены |
| SaaS AI UI | `GET /api/saas/product-blocks/ai` | Consumer не найден |
| SaaS Import UI | onboarding import-job API | Consumer не найден; legacy Leads import — другой API |

### Fixture и acceptance safety

UI fixture/scripts содержат `TRUNCATE ... CASCADE` и прямое создание synthetic Tenant, approved Workspace mapping, membership и Platform Operator grant. В рассмотренных scripts не обнаружены обязательная allowlist проверки host/database и fail-closed owner opt-in до destructive SQL. Workflow использует отдельный ephemeral PostgreSQL service, но это не защищает ручной запуск scripts с другим `DATABASE_URL`. До redesign не запускать fixture на shared/non-disposable окружениях. Статический UI run не закрывает authenticated E2E, responsive/device, VoiceOver/NVDA.

**Gate:** наличие компонента, API или static CI PASS не является доказательством полного пользовательского сценария и не разрешает перенос.
