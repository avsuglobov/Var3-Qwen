# CORE ↔ UI — первичная синхронизация W-4

**Дата проверки:** 2026-12-26  
**Роль:** CORE  
**Назначение:** первичная сверка Coordination, CORE и UI; ответы на UI-CORE-001…005.  
**Важно:** это отчёт синхронизации, не разрешение на интеграцию, merge, изменение PR или включение SaaS в общей среде.

## 1. Проверенные HEAD и состояние веток

| Ветка | HEAD SHA | Состояние / примечание |
|---|---|---|
| `saas/w4-product-foundation` | `f52d74bc3d7ed088dbb74e17dba83722e16c8915` | CORE; PR #127 открыт, Draft, unmerged |
| `UI-frontend` | `7a297a4c86716bef9a3bacc99c4aa0ece28be10c` | UI-ветка, отдельная история |
| `Coordination` | `dd4c49ebcfb3a7869e89c9afda7afd543b2e4646` | Общий координационный контур |

Сверка с `main` HEAD `749a4048ad5149a409767a757aa6336c1cc1f78d`:
- CORE: 834 ahead / 305 behind; 180 изменённых файлов; merge base `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.
- UI-frontend: 135 ahead / 16 behind; 62 изменённых файла; merge base `5adcc7090e6a0f963cb397783fe535b463f42b52`.

Сверка UI-frontend относительно CORE:
- 424 ahead / 834 behind; 195 файлов в сравнении; merge base `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`.
- Следовательно, текущая ветка `UI-frontend` **не является веткой, ответвлённой от текущего CORE HEAD**. Нельзя считать её stacked UI-веткой для PR #127 без отдельного согласованного интеграционного шага.

Отдельно обнаружен PR #130:
- [PR #130 — UI: W-4 Workspace selection and mobile accessibility](https://github.com/avsuglobov/Var3-Qwen/pull/130)
- head SHA `bab5a950287a75a60993ecb0aad02e4f324409f7`, base `saas/w4-product-foundation` на SHA `f52d74bc3d7ed088dbb74e17dba83722e16c8915`;
- PR закрыт, Draft, не слит;
- его head ref `ui/w4-core-f52d74b` отличается от `UI-frontend`; этот ref сейчас не разрешается как доступная ветка.
- Сверка PR #130 head с текущей `UI-frontend` также показывает diverged: 424 ahead / 847 behind. Не объединять эти истории автоматически.

## 2. Coordination прочитан

Прочитаны:
- `docs/coordination/README.md`
- `WORKSTREAMS.md`
- `INTEGRATION_CONTRACTS.md`
- `HANDOFF_REGISTER.md`
- `DECISIONS.md`
- `BLOCKERS.md`
- `INTEGRATION_STATUS.md`
- `BASELINE.md`
- `HANDOFF_TEMPLATE.md`

Blob SHA файлов Coordination:
- README `e52bbd77bf10604659d088f334742d5e5d872344`
- WORKSTREAMS `8421ab68c33680d67a1320267fd56b9b2d5c3d91`
- INTEGRATION_CONTRACTS `b599253193f3ea24d9ead6d65fb9099689536a26`
- HANDOFF_REGISTER `db03a03e0d00027bfaa10d2615643c04864e0739`
- DECISIONS `c572bfa9723a31c0f27fe02addd8f645258bc2d1`
- BLOCKERS `3df361d939a80f0d2f80432dbaa24cc4f139c855`
- INTEGRATION_STATUS `b386a98ff6428e2f7b3a91fbefabb469442efc46`
- BASELINE `33836c0b1f6a4c65515b47f927ac9caacf3cc14e`
- HANDOFF_TEMPLATE `32e3947b84127ec4e372c0ad15c4e82798c5e936`

Общие документы Coordination не изменялись. Сводные реестры не редактировались.

## 3. Ответы CORE на UI-CORE-001…005

### UI-CORE-001 — Tenant/Workspace lifecycle projection

**Решение: запрос обоснован; требуется отдельное аддитивное изменение CORE. Пока не реализовано.**

Фактический контракт на CORE SHA:
- `GET /api/workspaces` — `web/app/api/workspaces/route.ts`, возвращает только `workspaces`, `activeWorkspaceId`, `defaultWorkspaceId`.
- При отсутствии session context возвращается пустой список, `activeWorkspaceId: null` и default ID.
- `POST /api/workspaces/switch` — `web/app/api/workspaces/switch/route.ts`; сервер повторно разрешает Tenant/Workspace membership. Переданный браузером Workspace ID — только запрос выбора, не доказательство доступа.
- `POST /api/workspaces` — тот же `web/app/api/workspaces/route.ts`; Tenant Admin guard, тело строго `{ name }`, Tenant берётся из серверного контекста.
- `POST /api/tenants/register` — `web/app/api/tenants/register/route.ts`; создаёт pending Tenant и membership, ответ включает `nextAction: "platform_approval_required"`.
- `POST /api/tenants/first-workspace` — `web/app/api/tenants/first-workspace/route.ts`; session-only, Tenant/User/role определяются сервером, после успешного создания Workspace выбирается в сессии.
- `POST /api/platform/tenants/{tenantId}/activate` — `web/app/api/platform/tenants/[tenantId]/activate/route.ts`; строгая Platform Operator авторизация.

**Подтверждённый пробел:** GET не различает legacy/default compatibility, pending Tenant, active Tenant без Workspace, неоднозначный Tenant scope и выбранный Workspace. GET также не возвращает server-derived capabilities для показа действий создания Workspace.

**CORE-позиция:** подготовить отдельный точный контракт lifecycle projection, аддитивно к существующему GET либо отдельный authenticated read endpoint. Не принимать иллюстративный JSON из UI как финальную схему. Enum, правила неоднозначности, роль и capability semantics должны быть определены по серверному состоянию. Mutation endpoints сохраняют повторную авторизацию.

### UI-CORE-002 — Platform Operator pending-Tenant discovery

**Решение: запрос обоснован; endpoint не обнаружен и не реализован.**

Подтверждён только mutation endpoint:
- `POST /api/platform/tenants/{tenantId}/activate`
- строгий `guardStrictPlatformOperatorApi`;
- Tenant ID проверяется как UUID;
- тело запроса — пустой объект;
- ответы различают отсутствие Tenant, неподходящее состояние и недостаточные права.

Путь коллекции `web/app/api/platform/tenants/route.ts` в CORE-ветке отсутствует. Подтверждённого operator-authorized GET/list/search для pending Tenants не найдено.

**CORE-позиция:** нужен отдельный read contract с пагинацией, фильтрами и минимальным safe DTO; Platform Operator guard обязателен на сервере. До его реализации UI не должен строить очередь по ручным Tenant ID, данным браузера или Tenant-админским полномочиям. Новое API пока не создано.

### UI-CORE-003 — ApiErrorCode, HTTP mapping и retry semantics

**Решение: текущий экспортируемый union подтверждён, но полный API error contract не унифицирован. Запрос не закрыт.**

Файлы:
- `web/lib/api/types.ts`
- `web/lib/api/rest-adapter.ts`
- `web/lib/server/store.ts`

Текущий экспортируемый `ApiErrorCode`:
- `validation`
- `not_found`
- `duplicate`
- `forbidden`
- `conflict`
- `unavailable`
- `invalid_import`
- `rate_limit`

Текущий mapping в `STATUS_BY_CODE`:
- validation → 400
- not_found → 404
- duplicate → 409
- forbidden → 403
- conflict → 409
- invalid_import → 422
- unavailable → 503
- rate_limit → 429

REST adapter распознаёт только этот union. Для status fallback используются 400/403/404/409/422/429; 409 без явного известного `body.code` трактуется как legacy `duplicate`; прочие статусы дают `unavailable`.

**Несоответствие:** отдельные W-4 endpoints возвращают дополнительные raw codes вне `ApiErrorCode`, например `authentication_required`, `tenant_context_required`, `active_tenant_admin_required`, `first_workspace_conflict`, `tenant_not_pending`, `platform_operator_required`. Поэтому существующий union нельзя объявлять полным каталогом всех W-4 API ошибок. Retry/idempotency semantics также не определены единым каталогом по каждому endpoint.

**CORE-позиция:** не расширять union вслепую. Нужен inventory фактически возвращаемых кодов с endpoint, HTTP status, safe message/detail и retry guidance. До такого inventory UI использует известные коды и безопасный unknown-code fallback; не придумывает строки и не повторяет mutation автоматически после неоднозначного результата. Отдельная реализация пока не начата.

### UI-CORE-004 — безопасный authenticated UI audit fixture

**Решение: заблокировано до согласования владельцем тестового механизма; существующий прямой SQL fixture не принимается.**

UI audit report описывает путь `provisionAuditTenant`, который напрямую вставляет disposable Tenant, Workspace mapping, membership и audit rows. Такой путь противоречит границе доверия: UI acceptance не должна фабриковать идентичности или обходить штатную авторизацию.

По отчёту UI exploratory run остановился до этого шага из-за отсутствия bootstrap Workspace; синтетические Tenant/Workspace/User не создавались.

**CORE-позиция:**
- не использовать прямой SQL для создания тестовых идентичностей из UI audit;
- не добавлять скрытый auth bypass и не выдавать test-only данные за production;
- возможный безопасный вариант — изолированная disposable среда, отдельная тестовая identity и прохождение штатного lifecycle/authorization пути; конкретная схема provisioner/fixture требует отдельного owner approval;
- до утверждения fixture authenticated UI acceptance остаётся открытой. Никакой fixture API/SQL не добавлялся.

### UI-CORE-005 — sequencing при незлитых ветках

**Решение: UI может разрабатывать/собирать stacked-проверку против CORE branch как временной интеграционной базы, но это не делает контракт доступным в main и не является разрешением на merge. Текущие ветки требуют отдельного выравнивания.**

PR #127 остаётся Draft/open/unmerged. Поэтому backend-контракты, существующие только в CORE, — кандидаты для разработки/проверки на этой ветке, но не production-доступные контракты.

Текущая ветка `UI-frontend` имеет отдельную историю и не основана на CORE HEAD. PR #130 был создан отдельно с base CORE, но закрыт и не слит; его head SHA отличается от HEAD `UI-frontend`, а его head ref сейчас не доступен. Следовательно, нельзя считать, что UI-frontend уже содержит корректную stacked-интеграцию с CORE.

**CORE-позиция:** до начала совместной проверки владелец/координатор должен определить санкционированную схему: отдельная временная integration branch от точного CORE SHA либо иной явно названный target. Не делать merge рабочих веток, не переписывать историю и не переносить UI PR самостоятельно. Для текущей разработки UI может читать и проверять контракты CORE на точном SHA, явно маркируя их как Draft-branch dependencies.

## 4. Другие зависимости UI от CORE

По UI handoff register и текущим CORE-материалам обнаружены следующие зависимости. Наличие backend route не означает, что UI consumer уже реализован или что контракт доступен в main.

| Область | Backend evidence / статус | UI зависимость / ограничение |
|---|---|---|
| Support | В `GET /api/saas/product-blocks/support` есть recipient-scoped `inAppNotifications` и SLA projection; tenant/member read projection различается | UI: уведомления, read/unread, empty/loading/error; role-scoped SLA. Требуется consumer и точное подтверждение DTO |
| Onboarding imports | В dynamic `/api/saas/product-blocks/[block]` реализованы SaaS onboarding/import ветки; handoff описывает CSV/XLSX actions, `importJobId`, Base64 исходных байтов, SHA-256, `rowOutcomesPersisted`, paginated outcomes и reconciliation | UI должен сохранять исходные байты, показывать processing/created/replayed/rejected/failed и не обещать cross-store atomic rollback |
| Commercial | В dynamic product-block route есть commercial projection/read/write logic; exact role projection и write authorization должны быть привязаны к опубликованному контракту | Tenant Admin-only legal/commercial acceptance; не вводить Finance role или неутверждённые права |
| SaaS AI read | `GET /api/saas/product-blocks/ai` существует; возвращает `assistants`, `knowledgeSources`, `assistantVersions` с role-dependent SQL projection | Нужен отдельный SaaS AI consumer; legacy AgentDetailView/knowledge hooks используют другие legacy endpoints. Не считать их consumer этого SaaS GET |
| AI editor semantics | Runtime hard limits: только `maxInputChars`, `maxImages`, `maxAttachments`; task provider/model routing поддержан | Не показывать `quality`, `maxCostMinor`, `crmPermissions` как активные лимиты/права |
| AI assistant authorization | UUID SaaS assistant, не найденный в текущем Tenant, закрывается как forbidden; fallback в legacy Workspace lookup для UUID запрещён | UI не должен повторять SaaS UUID как legacy agent ID |
| AI monetization / source ingestion | TC entitlement projection/accounting и provider-attempt reconciliation остаются gated; URL/sync ingestion и monetized AI — Disabled/Deferred | Не показывать активное списание, token→credit conversion, платное превышение или активную синхронизацию источников |

Примечание: по `GET /api/saas/product-blocks/ai` CORE audit не подтвердил прямого UI consumer в просмотренных legacy hooks/adapters. Это означает «consumer не доказан», а не абсолютное отсутствие косвенного/динамического вызова.

## 5. CI и фактические проверки

### CORE, SHA `f52d74bc3d7ed088dbb74e17dba83722e16c8915`

По workflow runs для PR head:
- CI — success;
- W-4 TC/TX PostgreSQL acceptance PG16/PG17 — success;
- W-0.1 migrations PG16/PG17 — success;
- W-2.1.1a и W-2.1.1b provisioning matrices — success;
- security E2E и статические/drift checks — success;
- связанные OFQ-1 checks — success;
- UI audit — skipped, это не UI acceptance.

PR #127:
- open / Draft / unmerged;
- GitHub mergeable=true;
- review submissions API вернул пустой список;
- эти факты не дают разрешения на перевод в Ready или merge.

### UI, SHA `7a297a4c86716bef9a3bacc99c4aa0ece28be10c`

Для UI HEAD найден workflow `UI W-4 static acceptance` со статусом success. Это не доказывает прохождение полного браузерного, responsive, keyboard, screen-reader или authenticated UI acceptance.

UI audit report в ветке фиксирует:
- Workspace selection unit tests добавлены, но не запускались в проверенном окружении;
- TypeScript/lint/build на UI PR head не подтверждены;
- responsive automation, axe/keyboard/dialog, manual device и screen-reader checks не выполнены;
- Stage B/C — IN PROGRESS, NOT ACCEPTED.

PR #130 верификацию полного UI acceptance не подтверждает; он закрыт, не слит и не является текущей веткой `UI-frontend`.

### Что запускалось в этой синхронизации

Выполнены GitHub branch/ref, compare, file-content, PR metadata, review, workflow-run проверки и чтение исходников. Локальные npm/pytest/PG тесты из этой сессии не запускались. Не выдавать чтение кода за runtime-тестирование.

## 6. Итоговый статус

| Запрос | Решение CORE | Статус |
|---|---|---|
| UI-CORE-001 lifecycle projection | Нужен additive contract и реализация | Open — CORE dependency |
| UI-CORE-002 pending Tenant list | Endpoint не найден; нужен operator-guarded read contract | Open — CORE dependency |
| UI-CORE-003 ApiErrorCode | Union/mapping существуют, но W-4 raw codes и retry semantics не унифицированы | Open — contract inventory |
| UI-CORE-004 authenticated audit fixture | Прямой SQL fixture не допускается; нужен owner-approved isolated flow | Blocked — owner decision |
| UI-CORE-005 branch sequencing | Разработка против CORE возможна только как явно временная база; текущий UI-frontend не stacked | Open — coordination/owner decision |

## 7. Что не менялось

- UI-frontend не изменялась.
- Coordination не изменялась.
- main не изменялся.
- PR #127 не менялся: остаётся Draft/open/unmerged.
- PR #130 не менялся.
- API, DTO, SQL, RLS, миграции и серверная авторизация в рамках этой синхронизации не менялись.
- Новые runtime/production включения не выполнялись.

## 8. Следующие действия

1. Владелец/координатор определяет sanctioned integration target для параллельной проверки, поскольку `UI-frontend` и CORE разошлись.
2. CORE отдельно специфицирует UI-CORE-001 и UI-CORE-002; до этого UI сохраняет явные unresolved states.
3. CORE готовит полный endpoint error-code inventory для UI-CORE-003; не менять union без inventory.
4. Владелец утверждает безопасный authenticated test fixture для UI-CORE-004; до этого direct-SQL fixture остаётся запрещённым.
5. После согласования интеграционной базы CORE и UI повторяют проверку на точных HEAD SHA.

**Итог:** первичная синхронизация выполнена на указанных HEAD. Совместная интеграция не подтверждена; новая разработка CORE в рамках этой задачи не начиналась.