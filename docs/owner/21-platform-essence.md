# 21. Общая сущность платформы Var3-Qwen

## Фактический статус платформы — 2026-12-26 21:32 UTC+07

### Код, который теперь находится в main
- Tenant Control Plane W-3.1 и W-4 provisioning/context/entitlement contracts.
- Transaction Core/TAC/TX-1/TX-2, RLS/fencing, idempotency, audit/outbox и commercial entitlement projection.
- Plan/subscription/quota/AI-credit contracts; UI Workspace/Tenant lifecycle consumers, API error catalog и Support read-only view.
- CORE/W-4 вошёл через PR #127; UI — через PR #131/#132. Code tree snapshot ee76655f; текущий docs-only main HEAD на момент анализа bdf5fdc2.

### Целевая концепция и реализованное — не смешивать
Целевая модель остаётся: multi-tenant SaaS для России и СНГ, общая инфраструктура с изоляцией клиентов, тарифы и уровни кастомизации, API/расширения/скрипты, собственные модули с архитектурной возможностью будущего marketplace.

Реализованный кодовый фундамент не равен полной коммерческой платформе. Реальная Tenant→TC mapping, production migrations/cutover, multi-instance storage durability, authenticated end-to-end acceptance, live payment/AI provider activation и operational runbooks ещё не подтверждены.

### Текущие ворота
1. P0-E Storage topology/durability ADR и runtime acceptance.
2. P0-D API contracts и consumer tests.
3. P0-A session/auth, P0-B Tenant fencing, P0-C authorization.
4. P0-UI 53 authenticated CORE+UI scenarios.
5. Только затем — SaaS vertical journeys и commercial activation по owner approvals.

Support UI остаётся read-only: dispatch выключен, read/ack contract отсутствует/не подтверждён. Полная SaaS-готовность — NO-GO.


## Текущая граница реализации — 2026-12-25 15:03 UTC

Продуктовая концепция не менялась. В main последняя подтверждённая application-code точка — `5adcc709`; текущий main HEAD до owner-doc refresh — `201388c8`, содержащий только owner-documentation commits после этой точки.

Ветка W-4 содержит новый disposable vertical slice: source commercial outbox, relay, TC inbox/receipt, entitlement projection, freshness и emergency deny-only. Он использует synthetic Tenant UUIDs и test-only HMAC keys в двух disposable PostgreSQL databases. Это подтверждает наличие исполняемой reference implementation в незлитой ветке, но не означает, что эти функции доступны в main, включены в runtime, подключены к AI billing или готовы для production.

Целевую архитектуру (единая SaaS-платформа, Tenant isolation, тарификация и AI usage) по-прежнему необходимо отделять от фактически принятого и эксплуатационно включённого продукта.

**Срез:** 2026-12-25 15:03 UTC · application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52 · main before owner-doc refresh: 201388c8d53bd9ba0e5a4826bf51112e8d43d46d
**Репозиторий:** [avsuglobov/Var3-Qwen](https://github.com/avsuglobov/Var3-Qwen)  
**Кодовый срез:** `main @ 5adcc7090e6a0f963cb397783fe535b463f42b52` (owner-docs only).
**Последний feature merge:** PR #124; PR #126 — dependency-only; W-3.1 PR #123 merged ранее.

## 1. Что это за продукт

Var3-Qwen — развиваемая коммерческая SaaS-платформа для компаний России и СНГ. Её задача — объединить в одном рабочем пространстве повседневные процессы компании, коммуникации, CRM, документы, задачи, аналитику, интеграции и AI-помощников.

Платформа должна предоставляться нескольким независимым клиентам на общей инфраструктуре. Общая инфраструктура не означает общую область доступа: каждый клиент должен видеть только свои данные, настройки, пользователей, секреты, AI-контекст и историю операций.

**Важно:** это описание целевой сущности продукта. Оно не означает, что все перечисленные SaaS-возможности уже реализованы или приняты.

## 2. Продуктовые составляющие

| Составляющая | Назначение |
|---|---|
| Рабочий интерфейс | Единая точка входа для сотрудников и администраторов клиента. |
| CRM и бизнес-модули | Лиды, контакты, диалоги, задачи, календарь, документы, отчёты и другие рабочие процессы. |
| AI-система | AI-сотрудники, обработка диалогов, LLM-провайдеры, STT и другие AI-возможности. |
| Интеграции | Подключение внешних каналов и сервисов через контролируемые серверные интерфейсы. |
| Tenant / Workspace | Разделение клиентов и их рабочих пространств; целевая модель включает отдельные уровни принадлежности и членства. |
| Тарифы и права | Подписка, версии тарифов, entitlements — разрешённые функции и лимиты. |
| Учёт AI-потребления | Измерение, резервирование и списание AI-ресурсов с проверяемой историей операций. |
| Кастомизация | Настройки, визуальный конструктор, API, собственные расширения и скрипты в пределах тарифа. |
| Эксплуатация и безопасность | Аудит, секреты, резервное копирование, восстановление, мониторинг и управление доступом. |

## 3. Бизнес-модель

- Основная модель оплаты — подписка.
- Дополнительная модель — оплата AI-потребления по утверждённым правилам.
- Состав функций и глубина кастомизации зависят от тарифа.
- Базовые настройки доступны на начальном уровне; более высокие уровни предполагают визуальный конструктор, API, расширения и скрипты.
- На первом этапе используются собственные модули. Архитектура должна предусматривать возможность будущих сторонних модулей и marketplace, но не открывать небезопасное стороннее исполнение преждевременно.

Конкретные тарифы, цены, лимиты, правила overage и платёжные решения требуют отдельного бизнес-утверждения.

## 4. Целевая архитектурная логика

1. Пользователь входит в систему.
2. Сервер определяет его членство, роль, Tenant и Workspace.
3. Сервер проверяет права и тарифные разрешения.
4. Запрос передаётся в соответствующий бизнес-модуль.
5. Если используется AI, операция проходит через контролируемый AI-контур и должна учитываться в usage.
6. Результат и значимые действия фиксируются с учётом изоляции клиента и требований аудита.

## 5. Целевая схема платформы

```mermaid
flowchart TB
 U["Пользователи клиента"] --> UI["Рабочий интерфейс"]
 UI --> AUTH["Серверная идентификация и проверка доступа"]
 AUTH --> TEN["Tenant / Workspace context"]
 TEN --> ENT["Проверка роли и тарифных entitlements"]
 ENT --> MOD["Бизнес-модули: CRM, диалоги, задачи, документы, календарь"]
 MOD --> DB[("Данные клиента")]
 MOD --> INT["Интеграции и каналы"]
 MOD --> AI["AI Gateway / AI-сотрудники"]
 AI --> USAGE["Учёт AI usage: reserve / settle / ledger"]
 USAGE --> BILL["Тарифы, подписки и биллинг"]
 EXT["Настройки / визуальный конструктор / API / расширения"] --> ENT
 OPS["Безопасность, аудит, backup, мониторинг"] -.-> AUTH
 OPS -.-> DB
 OPS -.-> AI
```

## 6. Важное различие: существующая и целевая модель клиентов

В текущем приложении исторически используется legacy-модель Workspace. В Transactional Core присутствует целевая схема Tenant → Workspace и отдельные таблицы членства. По инвентаризации PF-0 эти представления пока не соединены полноценным runtime-провайдером и реальным серверным Tenant authorization.

Поэтому нельзя считать, что:
- каждому существующему Workspace уже безопасно назначен Tenant;
- Tenant-контекст уже действует на всех API, workers и webhooks;
- тарифные entitlements уже enforced на каждой защищённой операции;
- наличие таблиц/миграций означает, что они применены к рабочей базе.

PR #123 в текущем HEAD содержит read-only анализ Workspace → Tenant и кодовую реализацию W-3.1: durable PostgreSQL resolver, Tenant context store, транзакционные control-plane primitives, guard/API-key/public-token integration и тесты. Это незлитая ветка; analyzer не читает production и не применяет mapping, а owner-approved OAD-01 карта, миграция и cutover отсутствуют.

## 7. Что означает готовность платформы

Коммерческая SaaS-готовность появляется не от наличия отдельных компонентов, а когда подтверждена вся цепочка:

```mermaid
flowchart LR
 A["Клиент и его Tenant"] --> B["Проверенное членство"]
 B --> C["Изолированные данные и модули"]
 C --> D["Тариф и права"]
 D --> E["Измеряемое AI-потребление"]
 E --> F["Подписка и расчёты"]
 F --> G["Эксплуатация и поддержка"]
```

На срез 2026-12-22 вся эта цепочка ещё не подтверждена как единая работающая коммерческая система.

## 8. Проверка фактической границы SaaS на 2026-12-22

- Последний code-bearing merge в main — PR #121. PR #122 и #123 открыты и не являются реализованной Tenant authorization.
- Run-001 подтвердил 18/18 Workspace-isolation сценариев на file-драйвере. Это проверка Workspace namespace, не доказательство Tenant isolation на PostgreSQL.
- Ограниченная W-3.1 live PostgreSQL suite на branch PR #123 теперь PASS (8/8 PG16 и 8/8 PG17); это не подтверждает полный request surface, production/staging cutover или эксплуатационную приёмку.
- AUDIT-005/006 выявили риски default namespace и membership-role cache; до их закрытия SaaS tenant boundary не считается принятой.
- Тарифные права, подписки, AI usage ledger/reserve/settle и коммерческий payment lifecycle остаются целевыми/частично описанными, но не принятыми как единый коммерческий runtime.
- Визуальный конструктор, тарифные уровни кастомизации и marketplace сторонних разработчиков остаются целевой концепцией; PR #122/#123 не доказывают их реализацию.

## 9. Источники и связанные документы

- [Паспорт проекта](00-project-passport.md)
- [Бизнес-модель](02-business-model.md)
- [Архитектура платформы](03-platform-architecture.md)
- [Tenant и изоляция](05-tenants-and-isolation.md)
- [Тарифы и биллинг](06-tariffs-and-billing.md)
- [Дорожная карта](11-roadmap.md)
- [PR #122 — SaaS Product Foundation](https://github.com/avsuglobov/Var3-Qwen/pull/122)
- [PR #123 — W-3.1 Tenant mapping analyzer](https://github.com/avsuglobov/Var3-Qwen/pull/123)

## 10. Проверка W-3.1 на текущем branch HEAD — 2026-12-22

В main Tenant Control Plane принят через PR #123. Исторически на ветке [PR #123](https://github.com/avsuglobov/Var3-Qwen/pull/123), HEAD `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8`, уже присутствуют:
- PostgreSQL resolver, который требует active Tenant, approved Workspace mapping, active Tenant membership и Workspace membership для обычного участника; Tenant Admin ограничен Tenant и approved Workspaces.
- `tenant-context-store.ts`, интеграция `guardApi()` с durable resolver, fail-closed public resource mapping и Workspace switching.
- Транзакционные Tenant control-plane primitives и audit-записи в одной транзакции; пока все mutation operations требуют отдельный platform-operator grant.
- Явный public DTO для `/api/auth/users`, изоляция API-key management по Workspace и запрет создания ключа от имени другого пользователя.
- Read-only mapping analyzer с редактированными CSV-выгрузками; он не читает production и не утверждает/не применяет mapping.

CI на HEAD `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8`: 1 296/1 296 тестов PASS; W-3.1 live PostgreSQL suite — 8/8 на PG16 и 8/8 на PG17. Это branch-level доказательство ограниченного набора сценариев, не полная эксплуатационная приёмка. Остаются owner approval OAD-01 mapping, полный request-surface authorization/negative tests, проверка альтернативных auth paths и безопасный Tenant-scoped provisioning. `GET /api/workspaces` в текущем branch source использует durable Tenant list; `POST` временно отвечает 409 до атомарного provisioning. Ветка остаётся Draft и не слита.

**Документальный разрыв:** W3_1_RUNTIME_INTEGRATION_FINDINGS.md, раздел 8.12, всё ещё говорит, что `GET /api/workspaces` использует legacy view; текущий `web/app/api/workspaces/route.ts` уже вызывает `listRuntimeTenantWorkspaces()`. Перед review PR следует синхронизировать этот отчёт с исходником.


## Обновление фактического состояния — 2026-12-22 15:18 UTC

PR #123 уже merged в `main`; актуальный статус и остаточные ограничения приведены в post-merge разделе ниже. Его новая проверка подтверждает ограниченный W-3.1 PostgreSQL path, включая Tenant resolver/control-plane сценарии, но не закрывает owner mapping, полный набор защищённых routes/workers/webhooks, атомарное provisioning и операционную миграцию. Тарифы, server-enforced entitlements, подписки, единый AI usage ledger/reserve/settle, визуальный конструктор, тарифные уровни кастомизации и marketplace по-прежнему не приняты как единая работающая коммерческая цепочка.

## Актуализация архитектурного состояния — 2026-12-23

W-3.1 Tenant Control Plane теперь находится в main после merge PR #123 (`f3fb58b`). Реализованный в main контур включает durable PostgreSQL Tenant resolver/context, Tenant memberships/roles, control-plane primitives, guard integration для API routes, route-to-guard inventory и additive Tenant schema. На финальном PR HEAD подтверждены 1,306 tests и 11/11 PostgreSQL checks на каждой из PG16/PG17.

Это означает принятие кода в main и успешность перечисленных CI gates, но не утверждение миграции реальных Workspace→Tenant отношений. Owner mapping не утверждён; PR #123 оставляет создание Workspace закрытым (409) до атомарного provisioning. W-4 PR #127 — следующий незавершённый слой.

Отдельная защита повторного Free Trial описана в [OAD-TCP-01](../architecture/tenant-control-plane/OAD-TCP-01-TRIAL-ELIGIBILITY-AND-ABUSE-PROTECTION.md). Наличие W-3.1 Control Plane не означает, что Identity Registry / Trial Eligibility Engine уже реализованы.

## Актуальная граница продукта — 2026-12-23 14:43 UTC

### Фактическое состояние main
- W-3.1 Tenant Control Plane merged в main через PR #123. В main есть durable PostgreSQL Tenant resolver/context, Tenant memberships/roles, control-plane operations, API guards и audit primitives.
- Это не означает, что все legacy Workspace имеют owner-approved Tenant mapping. Mapping, sanitized export, migration и operational cutover остаются отдельными воротами.
- GET /api/workspaces использует durable Tenant boundary; POST /api/workspaces остаётся fail-closed (409) до атомарного provisioning.
- W-4 registration/activation, plan catalog/subscription runtime, quota/AI-credit/RBAC foundations и raw AI provider usage находятся в открытой ветке PR #127, не в main.
- Нет подтверждённого live payment provider, checkout, charge, webhook, refund, опубликованных plan values или production/staging migration.
- Raw LLM tokens — audit usage, не AI credits; conversion, rounding, STT/search units и settlement не утверждены.

### Принятые владельцем продуктовые требования — блоки 11–14
- **Блок 11:** автоматический/ручной выбор модели по задаче, стоимости и качеству; полноценный assistant builder; CRM-доступ ассистента = текущие права пользователя плюс ограничения ассистента; база знаний с файлами/документами/ссылками, sync, access и versioning; тарифное разделение AI/modules; Enterprise custom models, integrations и settings.
- **Блок 12:** support, SLA, service status, notifications и incident handling. Числовые availability/SLA commitments не утверждены.
- **Блок 13:** onboarding, templates, migration, demo и training.
- **Блок 14:** legal/payment documents; failed-payment retries/wait/notifications/limited mode; context-dependent refunds; cancellation/export; versioned commercial terms.
- Технические параметры должны быть конфигурируемыми. Не утверждены exact SLA/availability, retry schedule/grace duration, universal refund rule и legal wording.

### Целевая и фактическая схема
```mermaid
flowchart TD
  subgraph MAIN["main · реализовано в пределах принятого кода"]
    APP["Legacy CRM / AI / integrations"]
    W3["W-3.1 Tenant Control Plane"]
    GUARD["Durable Tenant resolver + membership guards"]
    BLOCK["Workspace POST = 409 до atomic provisioning"]
    APP --> W3 --> GUARD --> BLOCK
  end
  subgraph W4["saas/w4-product-foundation · Draft / не принято"]
    REG["Tenant registration / activation"]
    PLAN["Versioned plan / subscription runtime"]
    QUOTA["Quota + AI-credit foundations"]
    RBAC["RBAC / ABAC foundations"]
    USAGE["Raw LLM provider usage"]
    TM["Fail-closed TM route gate"]
    REG --> PLAN --> QUOTA
    QUOTA --> RBAC --> TM
    USAGE --> QUOTA
  end
  subgraph TARGET["Целевой продукт · требования владельца"]
    AI["Model routing + assistant builder + KB"]
    OPS["Support / SLA / status / incidents"]
    ONB["Onboarding / migration / demo / training"]
    PAY["Legal / payment / refunds / cancellation / export"]
    ENT["Enterprise models / integrations / settings"]
  end
  BLOCK -. "после owner mapping + provisioning" .-> REG
  TM -. "после approved mapping + environment gates" .-> AI
  PLAN -. "после коммерческих параметров" .-> PAY
  AI --> ENT
  OPS --> ONB
```

Требования блоков 11–14 приняты владельцем, но не включаются в раздел «реализовано» без merged code, точных SHA, проверок и соответствующей приёмки.

## Актуализация фактической границы продукта — 2026-12-23 15:11 UTC

### Main
- Текущий main HEAD [`76c1aa8`](https://github.com/avsuglobov/Var3-Qwen/commit/76c1aa8fb32c2fddf9bd27727b106bdbe5bd4265) — owner-docs only. Последний merge с application code — PR #124; W-3.1 Tenant Control Plane вошёл через PR #123.
- В main есть Tenant registry/membership, server-side Tenant resolver и fail-closed guards. Это не означает, что legacy Workspace уже сопоставлены с Tenant, что выполнен migration/cutover или что весь SaaS runtime активирован.
- Main CI [#51363837382](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51363837382) прошёл на текущем HEAD: 104 test files / 1 306 tests, typecheck/lint/color checks, AI eval dry-run, production build и security E2E R4/R4b/R5.

### W-4 — только branch-only foundation
- PR [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) остаётся Draft; HEAD `ed567d1`, 314 ahead / 288 behind main, 118 files. Ветка не merged и не принята.
- В ветке есть Tenant registration/activation и atomic Workspace provisioning; versioned plan/subscription; fail-closed entitlement/quota checks; AI-credit lots/reservations; Tenant-scoped RBAC/ABAC; fail-closed Transaction Manager route gate; append-only raw LLM provider usage.
- W-4.16 сохраняет фактический raw provider usage в Tenant scope; это ещё не token-to-credit conversion, не полная metering всех AI категорий и не завершённый billing settlement/refund workflow.
- На HEAD `ed567d1` 14 Actions runs `action_required`, 0 check-runs. Предыдущий PG16/PG17 run [#51345864715](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51345864715) успешен на более раннем SHA `8ab9888`; шесть commits после него не покрыты.

### Целевой продукт и фактическая готовность
Требования блоков 11–14 остаются целевой продуктовой моделью. AI model routing/assistant builder/knowledge base, support/SLA/status/incidents, onboarding/migration/demo/training и полный legal/payment/refund/cancellation/export lifecycle не следует отмечать как реализованные без merged code и отдельной приёмки. Коммерческие цены, SLA, retry/grace и universal refund rule остаются открытыми.

---

## Фактическая граница продукта — 2026-12-24 14:22 UTC

- Целевая сущность SaaS не изменилась: multi-tenant платформа, тарифы, usage, кастомизация и собственные модули с архитектурной подготовкой к marketplace остаются целевой моделью.
- Текущий main HEAD `5adcc709` — owner-docs only; новых product-code merges после PR #124 не было. PR #126 был dependency-only.
- W-4 PR #127 содержит значительный branch-only foundation (Tenant-scoped provisioning, subscription/entitlements, AI credits/usage, TAC/TX contracts, product-block API и PostgreSQL integration tests), но он Draft, 513 ahead / 289 behind и имеет failed CI/migration checks. Не описывать эти функции как доступные клиентам или принятые.
- UI-frontend — отдельная ветка frontend remediation, не часть принятой SaaS backend реализации; 93 commits ahead, PR #129 merged только в неё, текущий audit выполняется.
- Нет доказательства production Tenant cutover, live payment activation, полного AI usage settlement, staging/production deployment или operational acceptance.

---

## Актуальная фактическая граница — 2026-12-24 14:33 UTC

Пять commits после 5adcc709 и текущий refresh затрагивают только owner documentation. SaaS application code не менялся. W-4 remains branch-only (513 ahead / 294 behind before refresh, 295 after); UI remediation remains separate (93 ahead / 5 behind before refresh, 6 after). Neither is accepted in main.

---

## Финальная сверка — 2026-12-24 14:36 UTC

- Main HEAD до этой owner-doc коррекции: 64b4c9a1bace31e784838973793bd8bfae08e39d; application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52. Текущая корректировка создаёт ещё один docs-only commit; ожидаемый main history после неё — 1 469 commits.
- Branch compare относительно main@64b4: UI-frontend 93 ahead / 6 behind (45 files); W-4 513 ahead / 295 behind (140 files). После текущего docs-only commit expected: UI 93/7, W-4 513/296.
- UI audit #51603468604: full build и P1a success; сейчас выполняется P2; последующие фазы и keyboard/a11y E2E ещё pending.
- W-4: PR #127 Draft; CI Vitest failure #51602458853 и W-0.1 PG16/PG17 migrations failure #51602458826 остаются. 24/27 check-runs success, 2 failure, 1 skipped; logs API 404.
- Только owner-docs; код, тесты, workflow, инфраструктура, branches и PR не меняются.


## Проверка фактического статуса — 2027-01-02 11:40 UTC+07

Ранее описанный W-4/UI фундамент остаётся в main, но текущие W5 resolver/vault provider и async security changes находятся в рабочих ветках. CORE latest HEAD `dcea957` имеет W-4 FAILURE на PG16/PG17 (#53249023366), поэтому его последние W5 additions не считать принятыми в main. SECURITY latest HEAD `d4e6dd8`: CI/W-4/W-3.1/static/drift PASS, UI audit ещё идёт; PR #180 открыт. DESIGN UI audit на `c17c9f5` ещё идёт. OPS/AI PLATFORM/COMMERCIAL не имеют task-specific commits. Main CI #53248865414 PASS только на docs HEAD. Полная SaaS и production readiness — NO-GO.
