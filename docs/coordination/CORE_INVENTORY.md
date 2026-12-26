# CORE — инвентаризация серверной части

**Дата снимка:** 2026-12-26  
**Репозиторий:** `avsuglobov/Var3-Qwen`  
**Источник:** `saas/w4-product-foundation`  
**Проверенный HEAD источника:** `acaf7d48f2aa0849d36476b96190964a3bf1edc4`  
**База сравнения:** `main@2f3c312d6f779d6f13e76c212ec8cbb24e721d2f`  
**Merge base:** `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51`  
**Git divergence:** 913 ahead / 309 behind; 205 файлов в compare.

> Это структурная и функциональная инвентаризация изменений ветки, а не подтверждение production readiness. Файлы и тесты перечислены как обнаруженные артефакты. Их наличие само по себе не доказывает, что функциональность прошла актуальную проверку, безопасна для эксплуатации или должна переноситься в новую модель.

## 1. Краткий вывод

CORE содержит несколько крупных взаимосвязанных слоёв:

1. Tenant / Workspace lifecycle и изоляция.
2. SaaS-коммерция: тарифы, подписки, права, квоты и продуктовые блоки.
3. AI entitlement и учёт потребления.
4. Transaction Manager (TM), TAC и транзакционные гарантии.
5. Интеграция с внешним источником идентичностей и пакетами TC-0201…TC-0205.
6. Импорт CSV/XLSX, Support и Platform Operator API.
7. Тесты, CI/workflows, локальные audit fixtures и эксплуатационные runbooks.

Переносить CORE одной большой порцией нельзя. Нужна декомпозиция на функциональные пакеты с отдельными зависимостями, доказательствами, рисками и решением владельца.

## 2. Состав изменений

| Область | Файлов | Что обнаружено |
|---|---:|---|
| `web/` | 95 | API routes, серверные сервисы, SaaS runtime, импорт, auth, storage, TM/TAC |
| `infra/` | 40 | SQL, схемы/контракты TC, валидаторы, entitlement relay и тесты |
| `docs/` | 55 | W-4 спецификации/аудиты, owner-материалы, handoffs |
| `.github/workflows/` | 13 | CI, PostgreSQL, W-4/TXCore, UI audit и другие workflow |
| `AGENTS.md` | 1 | Инструкции для агентского потока |
| `DEPLOY.md` | 1 | Эксплуатационные/развёртывающие указания |
| **Всего** | **205** | По сравнению GitHub с указанным main |

Статистика — количество файлов по Git diff, а не оценка объёма или зрелости функциональности.

## 3. Реестр функциональных блоков CORE

### CORE-01. Tenant и Workspace lifecycle

**Назначение:** создание и жизненный цикл организации (Tenant), её активация, первый Workspace, членство и серверное определение контекста.

**Обнаруженные элементы:**
- `web/lib/server/tenant-registration.ts`
- `web/lib/server/tenant-activation.ts`
- `web/lib/server/tenant-first-workspace.ts`
- `web/lib/server/tenant-control-plane.ts`
- `web/lib/server/tenant-context-store.ts`
- `web/app/api/tenants/register/route.ts`
- `web/app/api/tenants/first-workspace/route.ts`
- `web/app/api/platform/tenants/pending/route.ts`
- `web/app/api/platform/tenants/[tenantId]/activate/route.ts`
- `web/app/api/workspaces/route.ts`
- соответствующие tenant/workspace unit и PostgreSQL integration tests.

**Зависимости:** authentication/session, membership, server-derived tenant context, role/permission checks, PostgreSQL schema и согласованные контракты UI.

**Критические вопросы:** корректность границ Tenant; отсутствие доверия к присланным клиентом tenantId/role; поведение при нескольких/отсутствующих Workspace; lifecycle projection; recovery и конкурентные запросы.

**Предварительное решение:** KEEP как ключевое направление, но переносить только после отдельной проверки authorization и полного lifecycle acceptance. Не считать все маршруты разрешёнными для production.

### CORE-02. Tenant isolation и авторизация

**Назначение:** обеспечить изоляцию данных организаций и проверять полномочия на серверной стороне.

**Обнаруженные элементы:** `web/lib/server/auth.ts`, `tenant-context-store.ts`, `tenant-control-plane.ts`, route guard inventory и tenant/workspace tests.

**Зависимости:** идентичность пользователя, Tenant/Workspace membership, роли, permissions, server-side context и storage.

**Критические вопросы:** полный перечень маршрутов и их authorization; tenant scope на каждом запросе; различие Platform Operator и Tenant Admin; проверка негативных сценариев и межтенантного доступа.

**Предварительное решение:** KEEP как обязательный фундамент. Не переносить отдельные бизнес-маршруты раньше соответствующего security gate.

### CORE-03. Platform Operator и административные маршруты

**Назначение:** отдельные операции платформенного уровня, включая просмотр ожидающих активации Tenant и управление активацией.

**Обнаруженные элементы:** `web/app/api/platform/tenants/pending/route.ts`, `web/app/api/platform/tenants/[tenantId]/activate/route.ts`, `web/scripts/grant-platform-operator.mjs`, тесты grants и pending-tenants.

**Зависимости:** отдельная привилегированная идентичность/выдача полномочий, аудит, Tenant lifecycle.

**Критические вопросы:** provisioning оператора; отзыв/срок действия grant; невозможность получить эти полномочия через Tenant role или клиентские данные; audit trail.

**Предварительное решение:** REWORK/KEEP после независимого security review и проверки полного operator lifecycle.

### CORE-04. SaaS Product Blocks и API contracts

**Назначение:** общий API-контур продуктовых блоков, включая коммерческий, onboarding, support и AI сценарии.

**Обнаруженные элементы:**
- `web/app/api/saas/product-blocks/[block]/route.ts`
- `web/lib/server/saas/product-blocks-contract.ts`
- `web/lib/api/types.ts`
- `web/lib/api/error-catalog.ts`
- `web/lib/api/rest-adapter.ts`
- специализированные route/contract tests.

**Зависимости:** Tenant context, authorization, entitlement, опубликованные API DTO и общая UI error/retry semantics.

**Критические вопросы:** какие блоки реально доступны; какие routes admitted; фактические response DTO; единый error mapping; совместимость UI с конкретным SHA.

**Предварительное решение:** REWORK как контрактно-ориентированные пакеты. Нельзя считать все блоки включёнными только потому, что общий route или контракт существует.

### CORE-05. Тарифы, подписки и коммерческие права

**Назначение:** каталог тарифов, жизненный цикл подписки, коммерческие условия, entitlement и доступность функций.

**Обнаруженные элементы:**
- `web/lib/server/saas/billing-contract.ts`
- `subscription-contract.ts`
- `commercial-runtime.ts`
- `entitlements.ts`
- `permissions.ts`
- `quota-runtime.ts`
- `W4_9_PLAN_CATALOG_SUBSCRIPTION_RUNTIME_CONTRACT.md`
- `W4_17_PRODUCT_BLOCKS_11_14_FOUNDATION.md`
- `W4_17_RUNTIME_API_BLOCKS_11_14.md`
- owner-документы 25–28.

**Зависимости:** Tenant lifecycle, plan catalog, подписка, согласованные права и квоты, устойчивое хранение, аудит и UI projections.

**Критические вопросы:** какие коммерческие значения утверждены владельцем; какие лимиты пока не определены; кто является источником истины; как обеспечиваются изменения тарифа и периода подписки.

**Предварительное решение:** REWORK/DEFER по частям. Контракты и модель полезны для новой архитектуры; не активировать биллинг и не публиковать неутверждённые цены/лимиты.

### CORE-06. AI credits, entitlement и provider usage

**Назначение:** право на AI-функции, резервация/settlement потребления, учёт фактических вызовов провайдера и лимиты.

**Обнаруженные элементы:**
- `ai-credit-contract.ts`
- `ai-credit-runtime.ts`
- `ai-provider-usage-runtime.ts`
- `W4_AI_ENTITLEMENT_RUNTIME_ADAPTER_DESIGN.md`
- `W4_16_AI_PROVIDER_USAGE_INTEGRATION.md`
- `W4_CANONICAL_AI_ACCOUNTING_AUTHORITY_RECOMMENDATION.md`
- тесты AI credits/provider usage и PostgreSQL integration tests.

**Зависимости:** коммерческие entitlement, подписочный период, единый источник учёта, провайдерские call sites, idempotency, outbox/TM и политика превышения.

**Критические вопросы:** все ли AI call paths проходят через учёт; нет ли обходов через legacy Mail/Telegram/STT; кто канонический источник баланса; как обрабатываются повторы и сбои между reserve и settlement.

**Предварительное решение:** DEFER до доказательства единого end-to-end accounting path. Отдельные контракты/адаптеры можно рассматривать как REWORK-кандидаты, но не как готовую монетизацию.

### CORE-07. Transaction Manager (TM), TX context и TAC

**Назначение:** общая модель транзакционного контекста, идентичности операции, fencing/idempotency и безопасной работы с транзакционным пулом.

**Обнаруженные элементы:**
- `web/lib/server/tx/context.ts`
- `tx/errors.ts`
- `tx/pool.ts`
- `tx/tm.ts`
- `web/lib/server/tac/canonical.ts`
- `tac/issuer.ts`
- `tac/pool-hygiene.ts`
- `infra/txcore/w4/TC-W4-001-tenant-control-fence-read-policy.sql`
- `infra/txcore/w4/TC-W4-002-ai-usage-operation-integrity.sql`
- `w4-txcore-postgres.yml` и соответствующие тесты.

**Зависимости:** PostgreSQL, tenant identity, transaction lifecycle, connection pool, schema/migrations, security policy и явно определённые route admission criteria.

**Критические вопросы:** доказательство fencing и idempotency на реальной БД; multi-instance semantics; поведение при частичном отказе; список маршрутов, действительно подключённых к TM; совместимость SQL и runtime.

**Предварительное решение:** DEFER как отдельный инфраструктурный пакет до независимой архитектурной и эксплуатационной приёмки. Наличие TM-кода не означает, что бизнес-маршруты уже подключены к нему.

### CORE-08. PostgreSQL storage, migrations и надёжность

**Назначение:** доступ к PostgreSQL, миграции, tenant storage, concurrency и восстановление после отказов.

**Обнаруженные элементы:** `web/lib/server/storage/postgres.ts`, `pg-migrations.ts`, `store.ts`, migration/reliability/tenancy/concurrency tests, SQL в `infra/`.

**Зависимости:** схема данных, миграционная политика, pool lifecycle, deployment topology и backup/recovery.

**Критические вопросы:** multi-process/multi-instance согласованность; write-behind/локальные зеркала; порядок миграций; совместимость PG16/PG17; безопасный rollout и rollback.

**Предварительное решение:** REWORK/DEFER. Storage — фундаментальный пакет, но переносить его нужно отдельно от бизнес-функций и только с архитектурной проверкой модели конкурентной записи.

### CORE-09. TC-0201…TC-0205: identity bridge и пакет данных

**Назначение:** контракты и проверка входящих данных Tenant, Workspace, Users, Memberships и relationship reviews.

**Обнаруженные элементы:**
- `infra/txcore/contracts/tc0201_0205_v1/`
- schemas, templates, greenfield package, CSV/JSON artifacts, validators и tests;
- `tc0201_0205_mapping_contract.md`, `tc0201_0205_preflight.sql`;
- `W3_TC_IDENTITY_BRIDGE_CONTRACT.md`, `W3_TC_ROLE_IDENTITY_CROSSWALK.md`;
- `W4_TC0201_0205_SPEC_RECONCILIATION.md`.

**Зависимости:** внешний Data Owner, утверждённые mappings, подписи/approval manifest, Tenant/Workspace crosswalk и безопасный import/preflight.

**Критические вопросы:** подтверждены ли источники данных; согласованы ли идентификаторы и роли; является ли пакет только шаблоном или утверждённым экспортом; разрешено ли применение в конкретной среде.

**Предварительное решение:** DEFER до внешнего approval и проверки mapping. Шаблоны и валидаторы не являются разрешением импортировать данные в shared DB.

### CORE-10. Import CSV/XLSX и восстановление результатов

**Назначение:** загрузка файлов, регистрация import job, выполнение импорта и просмотр результатов по строкам.

**Обнаруженные элементы:** `web/lib/importer/server-csv.ts`, `server-xlsx.ts`, `xlsx.ts`, onboarding route, importer tests и import-related sections W-4 docs.

**Зависимости:** Tenant-scoped authorization, durable job identity, storage, idempotency, row outcomes и API pagination.

**Критические вопросы:** точные байты/хэш; recovery после сбоя; replay completed job; устойчивое хранение row outcomes; отсутствие ложного сообщения об атомарном rollback.

**Предварительное решение:** KEEP/REWORK как отдельный бизнес-пакет после подтверждения end-to-end recovery и UI response contract.

### CORE-11. Support incidents и notifications

**Назначение:** platform incidents, tenant-recipient scoped notifications, read/ack и SLA-related state.

**Обнаруженные элементы:** `web/app/api/platform/support/incidents/route.ts`, `[incidentId]/route.ts`, `W4_SUPPORT_NOTIFICATION_DELIVERY_READ_ACK_AND_SLA_DESIGN.md`, route tests.

**Зависимости:** platform operator, Tenant recipient scope, notification subscription, persistence, UI states.

**Критические вопросы:** фактически активные каналы; delivery workers; read/ack semantics; tenant isolation; SLA lifecycle.

**Предварительное решение:** REWORK/KEEP после сверки реального runtime с проектным документом. Не показывать email/webhook как активные, если доставка не реализована и не принята.

### CORE-12. Audit fixtures, scripts и эксплуатационные runbooks

**Назначение:** локальная проверка UI lifecycle, provisioning operator/owner approvals и операционные инструкции.

**Обнаруженные элементы:** `web/scripts/ui-audit-fixture.mjs`, `grant-platform-operator.mjs`, `issue-commercial-owner-approval.mjs`, `web/scripts/UI_AUDIT_FIXTURE.md`, W-4 runbooks.

**Зависимости:** disposable local DB, explicit opt-in, безопасная выдача grants, отсутствие доступа к shared/staging/production.

**Критические вопросы:** allowlist host/database; очистка fixture; минимальные полномочия; запрет широких destructive SQL; доказательство, что сценарий не затрагивает внешнюю среду.

**Предварительное решение:** DEFER для CI/shared/staging/production. Локальный disposable-only сценарий отдельно проверяется и не переносится как обычная production-функция.

## 4. Сквозные зависимости

Рекомендуемая зависимость функциональных пакетов:

```mermaid
flowchart TD
  A["Authentication / Session"] --> B["Tenant identity & lifecycle"]
  B --> C["Workspace / Membership / Context"]
  C --> D["Authorization / Permissions"]
  D --> E["Product API contracts"]
  E --> F["CRM / Support / Import / AI consumers"]
  B --> G["Plan / Subscription / Entitlements"]
  G --> H["Quotas / AI credits"]
  H --> I["Provider usage accounting"]
  J["PostgreSQL / Migrations"] --> B
  J --> G
  J --> H
  K["TX / TM / TAC"] -. "только после route admission" .-> F
  L["TC-0201..0205 approvals"] -. "после external mapping" .-> B
```

Схема отражает предполагаемые зависимости для планирования, а не подтверждённую runtime wiring-карту каждого маршрута.

## 5. Особые технические ворота

| Gate | Что должно быть доказано | До закрытия нельзя |
|---|---|---|
| G-CORE-01 Tenant isolation | Полный route authorization inventory и негативные межтенантные тесты | Переносить бизнес-маршруты как безопасные по умолчанию |
| G-CORE-02 Storage consistency | Модель конкурентной записи и multi-instance behavior | Считать локальные зеркала/очереди эквивалентом общей транзакционной БД |
| G-CORE-03 TM/TAC | Реальная PG-проверка fencing/idempotency/recovery | Подключать произвольные routes к TM |
| G-CORE-04 AI accounting | Полный список provider call sites и единый durable accounting path | Включать платное AI-потребление |
| G-CORE-05 TC identity | Внешние approvals и подписанные mappings | Применять TC пакеты к общей БД |
| G-CORE-06 Audit fixture | Disposable-only isolation и подтверждённая безопасная очистка | Запускать fixture в CI/shared/staging/production |
| G-CORE-07 SaaS routes | Route-by-route contract, auth, data and transaction review | Объявлять product-block routes admitted/production-ready |

## 6. Правила переноса CORE

1. Один пакет = одна законченная бизнес-возможность с понятным владельцем и контрактом.
2. Тесты и доказательства переносятся вместе с пакетом; тесты не заменяют архитектурную проверку.
3. SQL, миграции, workflow и scripts рассматриваются отдельными типами артефактов и требуют отдельного решения.
4. Не переносить общие файлы `types.ts`, `error-catalog.ts`, `store.ts`, API adapters и auth отдельно от согласованного контракта.
5. Для каждого пакета фиксировать исходный SHA, файлы, зависимости, тестовые evidence, риск, решение и критерии приёмки.
6. Если реализация существует только в CORE, UI не должен выдумывать API/DTO или имитировать успешную работу.
7. Никакие данные/миграции не применять в shared DB только на основании присутствия SQL или runbook.

## 7. Что ещё требуется для завершения инвентаризации

- Построчно сопоставить ключевые runtime файлы с тестами и API consumers.
- Получить от CORE подтверждение полноты функциональных блоков и зависимостей.
- Уточнить текущие workflow runs именно на source SHA выше; эта инвентаризация их не запускает и не подтверждает.
- Проверить PR #127 и актуальные acceptance records отдельно от старых результатов.
- Зафиксировать точные исходные SHA/файловые наборы для каждого будущего пакета переноса.
- Отделить завершённую функциональность от экспериментальной, документационной и подготовительной.

## 8. Источники для независимой проверки

Ветка CORE `saas/w4-product-foundation`:
- `docs/waves/w-4-saas-product-foundation/W4_IMPLEMENTATION_STATUS.md`
- `W4_SAAS_ROUTE_CANDIDATE_INVENTORY.md`
- `W4_ONBOARDING_END_TO_END_SECURITY_REVIEW.md`
- `W4_11_14_FOUNDATION_AND_GATES.md`
- `W4_16_AI_PROVIDER_USAGE_INTEGRATION.md`
- `W4_17_PRODUCT_BLOCKS_11_14_FOUNDATION.md`
- `W4_17_RUNTIME_API_BLOCKS_11_14.md`
- `W4_AI_PRODUCT_BLOCKS_CONSUMER_AUDIT_AND_TC0201_0205_VALIDATION_MATRIX.md`
- `W4_CORE_UI_CONTRACT_RESPONSE_20261226.md`
- `W4_EXTERNAL_BLOCKER_CLEARANCE_AND_ROUTE_ADMISSION.md`
- `W4_TRANSACTION_CORE_AND_AI_CREDIT_RUNTIME_BOUNDARY_REVIEW.md`
- `infra/txcore/contracts/tc0201_0205_v1/`
- `web/lib/server/`, `web/app/api/`, `web/tests/`

**Статус документа:** первичная инвентаризация подготовлена; ожидает независимой проверки CORE и сверки с UI.


## 10. Результаты независимой проверки CORE и UI (2026-12-26)

**Итоговая оценка:** PASS WITH GAPS. Инвентаризация охватывает основные серверные области, но до переноса требует декомпозиции и точной runtime-карты.

Источники:
- [Независимый отчёт CORE](https://github.com/avsuglobov/Var3-Qwen/blob/saas/w4-product-foundation/docs/coordination/handoffs/inbox/CORE-INVENTORY-REVIEW-RESULT-20261226.md)
- [Независимый отчёт UI](handoffs/inbox/UI-INVENTORY-REVIEW-RESULT-20261226.md)

### Подтверждённые дополнения к серверной карте

1. **Authentication/session/identity — отдельный домен.** Не объединять аутентификацию и жизненный цикл с Tenant authorization. Инвентаризировать session create/refresh/expiry/logout/revocation, identity mapping, legacy Workspace compatibility, guards и негативные тесты.
2. **Generation fencing — открытый security gate.** Lifecycle projection сравнивает `scope_generation_epoch` и `generation_epoch`; `resolveTenantRequestContext()` в `web/lib/server/tenant-context.ts` такого сравнения не содержит. Это подтверждённое расхождение путей, но не доказанная эксплуатационная уязвимость. Требуются route call graph и negative/race tests для stale/future epoch, revoked membership, inactive Tenant, unapproved mapping и cross-Tenant Workspace.
3. **Storage — разделить на пакеты.** Отдельно описать relational persistence/migrations, legacy snapshot adapter, blob/attachments, search/indexing, backup/recovery. Process-local singleton, local mirror/write-behind и debounced indexing не доказывают межпроцессную согласованность. Нужны concurrent multi-process, crash/replay, restart и stale-write проверки.
4. **AI usage не равен списанию кредитов.** Разделить entitlement/reservation, provider call-site instrumentation, raw usage capture, unknown-outcome reconciliation, durable ledger/settlement и owner-approved conversion/overage policy. До доказательства полного пути монетизированный AI accounting остаётся DEFER.
5. **Product blocks разделить по бизнес-доменам:** onboarding/import jobs; commercial/legal acceptance; Support; AI assistants/versions/knowledge sources/actions; общий API contract/error adapter. Общий route `[block]` не доказывает одинаковую зрелость модулей.
6. **TM/TAC — нужна runtime wiring matrix.** Для каждого route указать mutation path, Tenant/Workspace context, TAC, idempotency, outbox/audit, DB constraints, тест и admission status. Наличие TM-кода не доказывает, что route его использует.
7. **Import разделить:** upload/digest; durable job/idempotency; CSV/XLSX parsing; row outcomes/pagination; crash recovery/replay; UI progress/result contract.
8. **Support runtime отделить от целевого дизайна.** Не учитывать general dispatcher, recipient read/ack и business-calendar SLA как реализованные, если подтверждены только design docs. Разделить ticket/incident runtime, delivery, acknowledgement, SLA и escalation.
9. **Fixtures и workflows различать.** CORE local disposable fixture и UI browser fixture — разные артефакты. UI fixture содержит прямой SQL provisioning и destructive `TRUNCATE ... CASCADE`; не запускать на shared/staging/production и не считать общим CI acceptance до безопасного redesign.
10. **Добавить явные домены:** search/index lifecycle; blob/attachment authorization and retention; provider credentials encryption/rotation and scope; external integration adapters; observability/audit/runbooks.

### Уточнение исходного SHA

Первоначальный inventory snapshot CORE: `acaf7d48f2aa0849d36476b96190964a3bf1edc4`. UI review зафиксировал более поздний HEAD `d9167b182e7834b15c46ec067194581534ce6164`. Сравнение этих SHA подтвердило один дополнительный commit, добавивший только CORE review report; продуктовый код не изменён. Поэтому исходный кодовый снимок остаётся `acaf7d48...`, а более поздний HEAD учитывается как документная история. На более позднем HEAD Git diff к main показывает 914 ahead / 309 behind и 206 файлов, из которых один — только отчёт проверки.

**Gate:** ни один CORE package не объявлен готовым к переносу только по результатам этой инвентаризации.
