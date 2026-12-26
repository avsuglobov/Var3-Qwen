# Единый реестр переноса CORE/UI на новую модель от main

**Дата снимка:** 2026-12-26  
**Назначение:** превратить две разошедшиеся рабочие ветки в набор небольших, проверяемых функциональных пакетов, которые можно последовательно оценивать относительно новой базовой точки `main`.

## 1. Принцип новой модели

Новая модель начинается от проверенного владельцем `main`, а не от попытки слить целиком накопившиеся CORE и UI ветки.

- `main` — интегрированная базовая линия.
- CORE и UI — отдельные потоки работы, которые в будущем создаются от новой базы по отдельному решению.
- Coordination — место общих контрактов, решений, зависимостей, handoffs и этого реестра.
- Старые ветки сохраняются как источники истории и отдельных функциональных блоков.
- Перенос — только небольшими функциональными пакетами, после проверки зависимостей и согласования CORE↔UI.
- Никакого массового merge/cherry-pick/rebase старых веток.

## 2. Зафиксированные источники

| Источник | HEAD SHA | Merge base с main | Ahead / behind | Изменённых файлов |
|---|---|---|---:|---:|
| main | `2f3c312d6f779d6f13e76c212ec8cbb24e721d2f` | — | — | — |
| CORE `saas/w4-product-foundation` | `acaf7d48f2aa0849d36476b96190964a3bf1edc4` | `f3fb58b90bc5a513e9cfc896a6511fcfeb835f51` | 913 / 309 | 205 |
| UI `UI-frontend` | `a424e2173cd90da873e426a7138dd3c6534d2456` | `5adcc7090e6a0f963cb397783fe535b463f42b52` | 186 / 20 | 75 |
| Coordination `Coordination` | `5375266de72ba65680b47da26b6d0b4b6f46ed5b` | `749a4048ad5149a409767a757aa6336c1cc1f78d` | 69 / 4 (обратное сравнение) | 2 файла отличаются от main |

**Важно:** это Git-снимок на 26.12.2026. Числа ahead/behind не означают процент готовности или число переносимых функций. HEAD может измениться; перед каждым реальным пакетом источники нужно перепроверить.

Последние 4 коммита main в момент проверки изменяли только:
- `docs/owner/00-project-status.md`
- `docs/owner/14-audit-history.md`

Это делает main подходящей организационной отправной точкой для новой модели, но не является доказательством свежего CI PASS именно на SHA `2f3c312...`.

## 3. Статусы и решения

### Статусы готовности

- **Обнаружено** — файлы/реализация найдены в исходной ветке.
- **Описано** — функциональный блок внесён в инвентаризацию.
- **Требует проверки** — нет достаточного доказательства корректности или полноты.
- **Контракт согласован** — обе стороны подтвердили request/response, ошибки, роли и поведение.
- **Готово к переносу** — зависимости и acceptance gates закрыты, пакет можно планировать.
- **Перенесено** — пакет вошёл в новую рабочую линию и прошёл предусмотренную проверку.
- **Отложено** — перенос заблокирован решением, зависимостью или риском.
- **Не переносить** — принято мотивированное решение исключить пакет.

### Решения по пакету

- **KEEP** — сохранить как есть, если реализация совместима с новой базой и проверена.
- **REWORK** — идея/функция полезна, но реализацию надо адаптировать.
- **DEFER** — отложить до закрытия зависимости, внешнего approval или технического gate.
- **DROP** — не переносить, если устарело, дублирует или противоречит принятой архитектуре.

Решения в таблицах ниже предварительные. Ни один пакет ещё не объявлен готовым к переносу только на основании инвентаризации.

## 4. Единый реестр функциональных пакетов

| ID | Функциональный пакет | Источник | Основные зависимости | Предварительное решение | Приоритет | Статус / условие перехода |
|---|---|---|---|---|---|---|
| M-01 | Tenant identity и lifecycle | CORE | Auth, PostgreSQL, membership, security | KEEP / REWORK | P0 | Требует полного lifecycle + authorization acceptance |
| M-02 | Workspace lifecycle и selector contract | CORE + UI | M-01, session, membership, API DTO | KEEP / REWORK | P0 | Согласовать server projection и UI states |
| M-03 | Authentication/session и tenant context | CORE + UI | Auth provider, tenant scope, route guards | KEEP / REWORK | P0 | Полный route inventory и negative tests |
| M-04 | Roles, permissions и Platform Operator boundary | CORE + UI | Identity, grants, audit, role projection | REWORK | P0 | Отдельный security review; operator scope изолирован |
| M-05 | API types, error catalog и REST adapter | CORE + UI | Все API contracts, retry semantics | REWORK | P0 | Единый владелец и двустороннее сравнение |
| M-06 | App shell, navigation, responsive layout | UI | Auth, Workspace context, permissions | KEEP / REWORK | P1 | Перенос после M-02/M-04; browser acceptance |
| M-07 | Tenant onboarding / Platform Control Center | CORE + UI | M-01, M-04, registration/activation API | REWORK / DEFER | P1 | Authenticated E2E и operator authorization |
| M-08 | CRM / Leads UI and API compatibility | UI + существующий CORE | Tenant scope, Workspace, permissions | KEEP / REWORK | P1 | Endpoint-by-endpoint compatibility |
| M-09 | Documents / Tasks / Training dialogs | UI | Existing backend routes, permissions | KEEP / REWORK | P2 | Определить фактический scope каждого компонента |
| M-10 | Support incidents and notifications | CORE + UI | Support routes, tenant recipient scope, read/ack | REWORK | P1 | Согласовать DTO и реальные каналы доставки |
| M-11 | Import CSV/XLSX and result reconciliation | CORE + UI | Tenant scope, durable job, idempotency, pagination | KEEP / REWORK | P1 | Доказать recovery/replay и row outcome persistence |
| M-12 | SaaS AI product-block read/UI | CORE + UI | Safe DTO, permissions, route admission | DEFER | P2 | Проверить фактических consumers и role projection |
| M-13 | AI credits and provider usage accounting | CORE | Subscription, entitlement, provider call sites, durable ledger | DEFER | P2 | Единый end-to-end accounting path |
| M-14 | Plan catalog, subscription and commercial runtime | CORE | Tenant, approved commercial policy, persistence | REWORK / DEFER | P2 | Owner approval; не вводить неутверждённые значения |
| M-15 | Quotas and permission projections | CORE + UI | M-14, roles, server-side enforcement | REWORK | P2 | Единая серверная модель; UI отображает только published values |
| M-16 | PostgreSQL storage and migrations | CORE | Runtime topology, schema, concurrency, backup | REWORK / DEFER | P0 | Multi-instance and migration safety review |
| M-17 | Transaction Manager / TX context / TAC | CORE | PostgreSQL, identity, fencing, idempotency | DEFER | P3 | Отдельный архитектурный gate и route admission |
| M-18 | TC-0201…TC-0205 identity/data bridge | CORE | Data Owner approvals, signed mappings, preflight | DEFER | P3 | Внешние подтверждения и проверка crosswalk |
| M-19 | Accessibility / responsive E2E baseline | UI | Components, browser harness, safe fixture | KEEP | P1 | Authenticated UI, keyboard/device acceptance |
| M-20 | Audit fixture, scripts and CI workflows | CORE + UI | Disposable DB, least privilege, workflow security | DEFER | P3 | Отдельный approval; не переносить workflow автоматически |
| M-21 | System integrations (Mail/Telegram/VK/Avito/STT) | UI + CORE existing | Provider APIs, credentials, permissions | REWORK | P2 | Проверить каждую интеграцию отдельно |
| M-22 | Analytics UI | UI | Tenant-scoped metrics APIs, freshness | REWORK | P2 | Уточнить источники и семантику показателей |
| M-23 | Customization builder / extensions / scripts | Product roadmap | Entitlements, sandbox, API and module lifecycle | DEFER | P3 | Не подтверждено как законченная реализация |
| M-24 | Marketplace foundation | Product roadmap / architecture | Module registry, signing, permissions, sandbox | DEFER | P3 | Архитектурная готовность не равна запуску Marketplace |

**P0** — фундамент/безопасность; **P1** — базовые пользовательские сценарии; **P2** — коммерческие и расширенные функции; **P3** — отдельные инфраструктурные/будущие пакеты. Это предлагаемая очередность, не утверждённый график разработки.

## 5. Карта пересечений CORE ↔ UI

| Область | CORE отвечает за | UI отвечает за | Совместный контракт / риск |
|---|---|---|---|
| Tenant / Workspace | lifecycle, context, membership, authorization | selector, onboarding, empty/pending states | server-derived identity и session semantics |
| Platform Operator | grants, strict guards, audit | operator pages and actions | отдельная роль, запрет escalation из Tenant |
| API contracts | routes, DTO, error mapping | types, adapter, retries, states | общий источник типов и error semantics |
| Support | incidents, recipients, read/ack | support view, notifications | tenant scope и реальные каналы доставки |
| Import | jobs, validation, row outcomes, recovery | upload, progress, result inspection | digest, idempotency, persisted outcomes |
| SaaS AI | entitlement, safe read API, accounting | assistant/knowledge-source UI | ownership scope, AI credits и фактические права |
| Commercial | plans, subscriptions, quotas | tariff/usage surfaces | только утверждённые значения и published projections |
| Audit/E2E | safe APIs, fixture security | browser flows, harness, accessibility | disposable-only test environment |

Общие файлы и контракты, которые нельзя переносить независимо:
- `web/lib/api/types.ts`
- `web/lib/api/error-catalog.ts`
- `web/lib/api/rest-adapter.ts`
- `web/lib/server/store.ts`
- auth/session и tenant/workspace context types;
- E2E fixture/harness и workflow, если они затрагивают общую тестовую среду.

## 6. Рекомендуемая последовательность переноса

### Волна 0 — подготовка новой базы

- Зафиксировать `main@2f3c312...` как выбранную отправную точку до новой проверки.
- Проверить свежий CI/combined status именно на этом SHA.
- Сохранить старые CORE/UI ветки без переписывания.
- Закончить независимую проверку трёх реестров.
- Утвердить общий root governance и правила изменения shared contracts.

### Волна 1 — фундамент Tenant / Workspace / API

Кандидаты: M-01…M-05, M-16.  
Условия: security review, storage consistency, контрактный baseline и минимальный набор интеграционных тестов.

### Волна 2 — пользовательская оболочка и базовые сценарии

Кандидаты: M-06…M-11, M-19.  
Условия: точные API DTO, role-based states, безопасный E2E fixture и UI acceptance.

### Волна 3 — SaaS-коммерция и AI

Кандидаты: M-12…M-15.  
Условия: owner-approved commercial rules, durable accounting, permissions и подтверждённый route admission.

### Волна 4 — TXCore, identity bridge и ecosystem

Кандидаты: M-17, M-18, M-20, M-23, M-24.  
Условия: отдельные технические и внешние approvals. Эти блоки не должны блокировать базовый SaaS пользовательский контур.

## 7. Шаблон карточки переноса

Для каждого функционального пакета перед переносом заполнить:

| Поле | Что записать |
|---|---|
| ID / название | Уникальный идентификатор пакета |
| Пользовательская ценность | Какую задачу клиента решает функция |
| Источник | CORE/UI/both и точный source HEAD SHA |
| Файлы | Полный список файлов, относящихся к пакету |
| Изменения относительно main | Краткое описание реального diff |
| Зависимости | API, таблицы, permissions, services, shared files |
| Контракт | Request/response, errors, roles, states, version |
| Тесты | Названия, типы, точные workflow run URLs и tested SHA |
| Риски | Security, data, migration, concurrency, UX, operations |
| Решение | KEEP / REWORK / DEFER / DROP с обоснованием |
| Acceptance | Проверяемые условия принятия |
| Владелец | CORE / UI / совместно / владелец продукта |
| Статус | Один из статусов раздела 3 |
| Целевой пакет | Новая ветка/feature slice после отдельного решения владельца |

Пакет нельзя объявлять готовым к переносу, если не заполнены source SHA, зависимости, тестовые доказательства и acceptance criteria.

## 8. Что запрещено считать автоматическим разрешением

- 913 ahead коммитов CORE не означают, что их нужно переносить.
- 186 ahead коммитов UI не означают, что интерфейс можно переносить целиком.
- Успешный старый workflow не подтверждает свежий HEAD.
- Наличие SQL не разрешает применять миграцию в shared DB.
- Наличие API route не означает production admission.
- Наличие UI экрана не означает, что backend функция доступна или авторизована.
- Наличие AI credit runtime не означает end-to-end monetized AI accounting.
- Наличие fixture/workflow не разрешает запуск в CI/shared/staging/production.
- Успешный статический UI audit не заменяет authenticated E2E и accessibility/device review.

## 9. Открытые вопросы для CORE и UI

1. Какие функциональные блоки отсутствуют в реестрах?
2. Какие блоки ошибочно объединены и должны быть разделены на меньшие пакеты?
3. Какие зависимости между блоками не указаны?
4. Какие общие файлы и API contracts требуют единого владельца?
5. Какие решения KEEP/REWORK/DEFER/DROP неверны и почему?
6. Какие блоки можно считать готовыми к переносу после конкретного acceptance gate?
7. Какие исходные commit SHA и точные файлы следует указать для каждого пакета?
8. Какие функции уже дублируются в main и не требуют переноса?
9. Какие тесты/проверки отсутствуют для безопасного переноса?
10. Какие требования должны быть приняты владельцем продукта, а не решаться техническими агентами?

## 10. История независимой проверки

| Дата | Проверяющий | Документ/область | Результат | Изменения в реестре |
|---|---|---|---|---|
| 2026-12-26 | — | Первичная подготовка | Ожидает CORE и UI review | Базовая версия |

**Следующий шаг:** направить CORE и UI отдельные независимые задания на проверку полноты `CORE_INVENTORY.md`, `UI_INVENTORY.md` и `MIGRATION_REGISTER.md`. Проверяющие не должны редактировать продуктовый код или сливать ветки; замечания возвращаются отдельными отчётами/handoff.


## 11. Результаты независимого CORE/UI review (2026-12-26)

**Итоговый статус реестра: NOT READY. Общий migration gate: NO-GO.**

Оба независимых проверяющих дали одинаковые оценки:
- `CORE_INVENTORY.md` — PASS WITH GAPS;
- `UI_INVENTORY.md` — PASS WITH GAPS;
- `MIGRATION_REGISTER.md` — NOT READY.

Источники:
- [CORE review result](https://github.com/avsuglobov/Var3-Qwen/blob/saas/w4-product-foundation/docs/coordination/handoffs/inbox/CORE-INVENTORY-REVIEW-RESULT-20261226.md)
- [UI review result](handoffs/inbox/UI-INVENTORY-REVIEW-RESULT-20261226.md)

### 11.1. Обязательные блокирующие условия

| ID | Блокер / gate | Почему блокирует перенос | Условие снятия |
|---|---|---|---|
| B-01 | Destructive UI audit fixture | `TRUNCATE ... CASCADE` и прямой synthetic provisioning; нет достаточной защиты от запуска с неверной БД | Безопасный redesign, allowlist host/database, обязательный opt-in, fail-closed; отдельное разрешение владельца |
| B-02 | Tenant generation fencing | Lifecycle projection и request resolver проверяют epoch неодинаково | Route call graph, invariant доказательство и stale/future epoch + revocation/race negative tests |
| B-03 | Shared API contracts | `types.ts`, `error-catalog.ts`, `rest-adapter.ts` расходятся/имеют разную ответственность | Contract-first diff, один согласованный owner, DTO/error/status/retry tests |
| B-04 | Storage multi-instance semantics | Process-local mirror/write-behind и index rebuild не доказывают межпроцессную согласованность | Отдельная архитектурная модель и concurrent multi-process/crash/replay tests |
| B-05 | Package-level migration evidence | Нет полного source file manifest, exact diff, тестов и acceptance по каждому пакету | Заполнить package cards по шаблону ниже |

### 11.2. Высокоприоритетные уточнения до соответствующих пакетов

- AI usage capture не равен durable credit ledger/settlement; монетизированный AI accounting — DEFER до полного end-to-end доказательства и owner-approved conversion/overage.
- TM/TAC не считать включённым в route, пока нет route-to-transaction matrix и явного admission.
- Support design docs не считать доказательством delivery dispatcher, recipient read/ack или business-calendar SLA runtime.
- Tenant registration UI, SaaS AI UI и SaaS Import UI не подтверждены; наличие соответствующего CORE API не создаёт UI consumer.
- Support UI сейчас ограничен ticket intake/read-only; Legacy Leads import и legacy event center не являются SaaS Import/Support notification consumers.
- Новые Support и Platform Operator routes не покрыты текущими browser/a11y route lists; authenticated acceptance не подтверждён.
- Неизвестный HTTP 409 и несоответствие API error code/status требуют согласования контракта.
- Большие функциональные группы нужно разбить на небольшие independently testable packages.

### 11.3. Общие файлы и ответственность

| Путь | Владелец/граница | Правило |
|---|---|---|
| `web/lib/api/types.ts` | Совместный контракт CORE↔UI | Только contract-first согласование |
| `web/lib/api/error-catalog.ts` | Совместный контракт CORE↔UI | Согласовать code/status/fallback |
| `web/lib/api/rest-adapter.ts` | UI client boundary, согласованный с CORE | Проверить envelope, retry и mismatch semantics |
| `web/lib/server/store.ts` | CORE backend/storage | UI формулирует consumer needs, не переносит backend runtime |
| `web/lib/workspace-selection.ts` | UI client state | Зависит от утверждённого server lifecycle contract |
| E2E fixture/workflows | Совместная тестовая граница | Не переносить/запускать без disposable-only safety gate |

Пять файлов, ранее отмеченных в интеграционном сравнении, остаются отдельным review set: `.github/workflows/ui-audit.yml`, `web/lib/api/types.ts`, `web/lib/server/store.ts`, `AGENTS.md`, `web/lib/api/error-catalog.ts`. Отсутствие текстового merge conflict не означало бы контрактную совместимость.

### 11.4. Декомпозиция пакетов

Сохранить текущие M-01…M-24 как обзорные направления, но добавить дочерние package IDs перед переносом:
- Authentication/session/identity отдельно от Tenant authorization.
- Storage: relational/migrations, legacy snapshot adapter, blob/attachments, search/index, backup/recovery.
- SaaS product blocks: onboarding/import, commercial/legal, Support, AI, shared contract/error adapter.
- AI: entitlement/reservation, provider call-site capture, reconciliation, ledger/settlement, owner policy.
- Import: upload/digest, durable job, parser/validation, row outcomes, replay/recovery, UI progress.
- Support: ticket intake/read, ticket administration, incident/status, subscriptions/delivery, read/ack/SLA.
- UI: baseline app shell, Workspace selector, Platform Operator queue, Support intake/admin, legacy Leads import vs SaaS Import, legacy AI vs SaaS AI, Documents, Tasks, Training, integrations per provider.
- Audit/E2E: static CI, CORE local disposable fixture, UI browser fixture, authenticated browser acceptance, owner approval/runbooks.

### 11.5. Правило готовности каждого пакета

Пакет нельзя переводить в статус «Готово к переносу», пока карточка не содержит:
1. exact source HEAD SHA для каждого источника (CORE/UI/main) и дату проверки;
2. полный список файлов с классификацией runtime/test/SQL/migration/workflow/design/runbook;
3. фактический diff относительно выбранного main;
4. producer/consumer и точные HTTP routes, DTO, error/status, roles/scopes;
5. зависимости и shared-file ownership;
6. тесты с точными workflow run IDs, tested SHA и фактическим покрытием;
7. security/data/concurrency/UX/operations risks;
8. проверяемые acceptance criteria и ответственного владельца;
9. решение KEEP/REWORK/DEFER/DROP с обоснованием;
10. отдельное разрешение владельца на перенос, если затрагиваются миграции, fixtures, workflows или production admission.

### 11.6. Актуальность SHA и CI evidence

Базовые исходные snapshots остаются:
- main: `2f3c312d6f779d6f13e76c212ec8cbb24e721d2f`;
- CORE code snapshot: `acaf7d48f2aa0849d36476b96190964a3bf1edc4`;
- UI: `a424e2173cd90da873e426a7138dd3c6534d2456`.

UI review зафиксировал CORE HEAD `d9167b182e7834b15c46ec067194581534ce6164`, на один commit позже CORE snapshot; compare подтвердил, что единственное изменение — добавление CORE review report. На этом более позднем HEAD compare к main показывает 914 ahead / 309 behind / 206 files, включая один report-only файл. Перед каждой карточкой пакета обязательно перепроверять текущие refs; старые run IDs не считать доказательством для нового SHA.

Подтверждённые исторические CI evidence:
- UI static acceptance: run [51915488002](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915488002), SHA `a424e217...` — PASS; не включает authenticated Tenant E2E, responsive/device и VoiceOver/NVDA.
- CORE PG16/PG17: run [51943963388](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51943963388), SHA `d9167b18...` — PASS; не закрывает UI browser acceptance или multi-instance storage.
- CORE report additionally records runs [51915644940](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915644940), [51915644936](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915644936), [51915644952](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915644952), [51915639853](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51915639853) on CORE snapshot `acaf7d48...`. Их нельзя трактовать как acceptance всех функций или production readiness.

### 11.7. Решение координатора на текущем этапе

- **NO-GO:** не начинать массовый перенос, merge/cherry-pick старых веток или объявление пакетов готовыми.
- **Разрешённая подготовка:** независимая UI/CORE работа может продолжаться в их собственных потоках, если не предполагает неутверждённого route admission, destructive fixture или изменения shared contracts без согласования.
- **Следующая аналитическая стадия:** заполнить package cards для P0 (auth/session, Tenant/Workspace, authorization, shared API contracts, storage), согласовать owners и acceptance gates; затем пересмотреть порядок волн.
- Ни один из отчётов не даёт разрешения на изменение product code, запуск destructive fixture, применение SQL/migrations к общей БД или merge.


---

## Комплексная сверка CORE ↔ UI — 2026-12-26

**Общий статус: NO-GO для полной SaaS-интеграции и переноса.** Два независимых комплексных аудита подтверждают системные блокировки. Это аналитический статус, не разрешение на изменение продукта или слияние веток.

### Проверенные источники

| Поток | Отчёт | Code baseline | Публикация отчёта |
|---|---|---|---|
| CORE | [CORE-COMPREHENSIVE-REVIEW.md](https://github.com/avsuglobov/Var3-Qwen/blob/saas/w4-product-foundation/docs/coordination/handoffs/inbox/CORE-COMPREHENSIVE-REVIEW.md) | `d9167b182e7834b15c46ec067194581534ce6164` | `f841bed67d8d268f294b85cfe34212922339ff32` |
| UI | [UI-COMPREHENSIVE-REVIEW.md](https://github.com/avsuglobov/Var3-Qwen/blob/UI-frontend/docs/coordination/handoffs/inbox/UI-COMPREHENSIVE-REVIEW.md) | `a424e2173cd90da873e426a7138dd3c6534d2456` | `b3af8182774b78b69a516df03fcaea29de15320e` |

SHA code baseline и SHA публикации отчёта — разные сущности. CORE HEAD `ecb5b434` указан как HEAD на момент завершения анализа; `f841bed6` — report-only commit. Сравнение подтверждает добавление одного Markdown-отчёта, без изменения продукта. UI report commit также содержит только отчёт относительно указанного UI baseline.

### Сводные блокировки

1. **Storage:** межпроцессная согласованность и durability не доказаны; multi-instance deployment не принимать без архитектурного решения и соответствующих тестов.
2. **Auth/Session:** общая авторитетная сессия, видимость, expiry и revocation между экземплярами не подтверждены.
3. **Tenant/Workspace:** generation epoch должна проверяться на каждом защищённом request/mutation path; полнота fencing не доказана.
4. **Authorization:** отсутствует завершённая матрица route × method × principal × Tenant/Workspace scope × permission и достаточные runtime negative tests.
5. **API contracts:** можно уточнять параллельно; нужны единые DTO/error/status/retry semantics и consumer acceptance.
6. **UI journeys:** Tenant registration и membership administration UI не завершены; SaaS Import и SaaS AI не имеют подтверждённых полноценных SaaS UI flows. Support и Platform Operator требуют отдельной приёмки.
7. **Acceptance:** статические проверки не заменяют authenticated browser E2E, визуальную/responsive и accessibility/device приёмку.
8. **Fixtures / TM-TAC:** не запускать destructive UI fixture; TM/TAC и production route admission остаются отдельными заблокированными gates.

### Решение координатора

- Сохранить существующий App Shell и полезные legacy-модули; не переписывать UI целиком.
- Продолжать анализ и контрактную подготовку; не начинать массовый перенос, merge/rebase/cherry-pick или production enablement.
- Приоритет архитектурного решения: Storage topology; API contracts можно прорабатывать параллельно; затем Auth/Session, Tenant/Workspace fencing, Authorization; после этого UI acceptance.
- Не считать CI PASS на старом baseline доказательством для более позднего HEAD. Для каждого следующего решения фиксировать точный source SHA и workflow run на этом SHA.
- Исторические записи выше сохраняются как история; этот раздел является актуальным сводным результатом двух комплексных аудитов.


---

## Актуальная P0 последовательность после CORE Storage decision — 2026-12-26

**Общий migration/transfer gate: NO-GO.** Порядок подготовки и будущей реализации:

| Порядок | Пакет | Решение / результат | Зависимость / gate |
|---:|---|---|---|
| 1 | P0-E Storage | REWORK / BLOCKED; PostgreSQL source of truth, commit-before-success, concurrency control, object storage, durable outbox, search indexing, migration/DR model | Owner topology/durability/region/RPO-RTO decisions; multi-process acceptance |
| 2 | P0-D Shared API contracts | CONTRACT-FIRST; canonical DTO, error/status, 409, idempotency/replay, consumer tests | Можно вести параллельно с Storage design; не снимает Storage gate |
| 3 | P0-A Auth/Session | REWORK; shared session authority, expiry/revoke/rotation | Storage foundation and shared authority design |
| 4 | P0-B Tenant/Workspace | REWORK/BLOCKED; generation_epoch invariant на каждом protected path | Auth + Storage; race/replay/stale epoch tests |
| 5 | P0-C Authorization | REWORK; full route/action matrix + runtime negative tests | Auth + Tenant/Workspace + Storage |
| 6 | P0-UI foundation | Authenticated Auth/Workspace journeys, role-aware shell/navigation, browser + visual/responsive/a11y acceptance | Stable accepted CORE contracts and test identity |
| 7 | P1 SaaS journeys | Registration/activation/first Workspace; membership admin; Support operations; Platform Operator; SaaS Import; SaaS AI; CRM scope/settings | Relevant P0 gates per route/product block |

### Storage acceptance gate

Не принимать multi-instance Storage, пока два независимых процесса/pools не докажут read-after-write, отсутствие silent lost updates, durable commit до успешного ответа, crash/restart safety, idempotent replay, blob ownership/GC safety, durable search rebuild, migration compatibility, backup/PITR restore и Tenant/Workspace isolation. Одного migration test или single-process PG PASS недостаточно.

### Transfer safety

Не запускать текущую destructive UI fixture (TRUNCATE CASCADE, direct SQL seeding, .data cleanup). Не выполнять merge/rebase/cherry-pick, массовый перенос, shared DDL, production route admission или TM/TAC provisioning без отдельных owner approvals. UI и CORE могут продолжать независимую работу против pinned SHA.


## Актуальная дорожная карта после объединения CORE + UI — 2026-12-26

Текущая продуктовая база — `main`; прежние постоянные refs CORE/UI отсутствуют. Этот порядок supersedes исторические таблицы о переносе больших CORE/UI веток: они уже объединены, а дальнейшие работы должны быть малыми проверяемыми task slices от main.

| Порядок | Work package | Статус | Следующий выход |
|---:|---|---|---|
| G0 | Post-merge main baseline | IN PROGRESS / CI run 51958690704 | Exact-SHA CI + job evidence |
| P0-E | Storage topology/durability | BLOCKED / architecture decision | ADR + owner choices; затем multi-process acceptance plan |
| P0-D | Shared API contracts | CONTRACT-FIRST | Canonical DTO/error/409/idempotency/retry + consumer matrix |
| P0-A | Shared Auth/Session | REWORK | Shared session design + cross-instance acceptance |
| P0-B | Tenant/Workspace fencing | REWORK/BLOCKED | Route inventory + generation_epoch invariant + race tests |
| P0-C | Authorization | REWORK | Route/action matrix + runtime negative tests |
| P0-UI | Authenticated UI acceptance | NOT VERIFIED | Approved test identity + browser/visual/device/a11y evidence |
| P1 | Tenant onboarding, membership, Platform Operator, Support, SaaS Import, SaaS AI, CRM, billing | DEFERRED BY GATES | Separate vertical-slice handoffs after P0 |

Никакой пакет не становится READY TO IMPLEMENT только по наличию исторического кода/документации. Нужны source SHA, dependencies, scope, acceptance criteria, owner approvals, safety plan и подтверждённая test environment. См. PROJECT_NEXT_STEPS.md.
