# Дорожная карта Var3-Qwen

## Актуальная последовательность после CORE + UI merge — 2026-12-26 21:32 UTC+07

### G0 — post-merge baseline — PASS
- CORE/W-4 и UI находятся в main.
- CI на merged code tree ee76655f — #51954945832 SUCCESS 4/4.
- Текущий main bdf5fdc2 — #51961370129 SUCCESS 4/4.
- Это закрывает базовый автоматический CI gate, но не полную продуктовую приёмку.

### P0-E — Storage topology/durability (CORE / STORAGE-001)
Подготовить архитектурное решение: PostgreSQL source of truth, durable commit-before-success, multi-process consistency, optimistic concurrency, object/blob ownership, transactional outbox/workers, search durability, migration/release job, backup/PITR/restore и data-region choices. Acceptance должен включать два независимых процесса/pools, crash/restart, lost-update prevention, idempotent replay, restore и Tenant isolation. Сначала ADR и вопросы владельцу; реализация отдельной задачей после решения.

### P0-D — Shared API contracts
Сверить canonical DTO, error/status mapping, 409/conflict, idempotency/retry, pagination, capability projection и реальные UI consumers на точных SHA.

### P0-A / P0-B / P0-C — Auth, Tenant fencing и authorization
Проверить cross-instance session visibility/expiry/revoke/rotation; единый Tenant status + membership + mapping + generation_epoch; route × method × principal × scope × permission matrix и негативные cross-Tenant/cross-Workspace tests.

### P0-UI — Authenticated CORE+UI acceptance (DESIGN / UI-BASELINE-001)
После обновления task base и Coordination baseline выполнить 53 сценария из docs/audits/CORE_UI_ACCEPTANCE_PLAN_20261226.md в одобренной disposable среде и с одобренными test identities. Не использовать старые destructive fixtures и не подменять реальные backend contracts mock-данными.

### P1 — SaaS vertical journeys
Tenant registration/activation/first Workspace; Platform Operator; Support notification/read-ack/SLA только после backend contract; Import/recovery; SaaS AI metering/reconciliation; CRM grants/scope; plans/subscriptions/payment lifecycle после owner approvals.

### Текущая блокировка старта task branches
core/STORAGE-001 и design/UI-BASELINE-001 созданы от ddabd940, тогда как live main на срезе — bdf5fdc2 (4 docs-only commits впереди). Их prompts требуют остановиться при mismatch. Координатор должен обновить Coordination baseline/branch matrix и выдать согласованный текущий base; task branches не переписывать автоматически.


## Актуальная последовательность — 2026-12-26

CORE W-4 и UI уже merged в main. Следующая работа — не повторное объединение веток, а закрытие фундаментальных SaaS acceptance gates.

1. **P0-E Storage — первый архитектурный gate.** Утвердить PostgreSQL как authoritative source, durable commit до успешного API response, multi-process consistency, concurrency control, object storage, outbox workers и backup/restore. Владелец должен определить RPO/RTO, retention, object provider/region/encryption/key custody.
2. **P0-D API contracts — параллельно.** Зафиксировать canonical DTO/error envelope, HTTP status ↔ error code, нейтральную 409 semantics, endpoint-specific idempotency/replay и UI consumer tests.
3. **P0-A Auth/Session.** Спроектировать shared session authority, cross-instance visibility, expiry, logout/revoke/rotation и race/restart tests.
4. **P0-B Tenant/Workspace fencing.** Добавить и доказать scope_generation_epoch = generation_epoch на каждом protected request/mutation path, включая request resolver, switch, API-key и provisioning.
5. **P0-C Authorization.** Пройти полную route × method × principal × scope × permission matrix; проверить deny-by-default и негативные cross-tenant cases.
6. **P0-UI authenticated acceptance.** Получить разрешённую non-synthetic test identity; выполнить combined browser flows, device review и VoiceOver/NVDA. Не использовать прямую SQL-подмену Tenant/Workspace/User или bypass authorization.
7. **P1 vertical journeys.** После P0: Tenant registration/membership UI, Platform Operator, Support delivery/read-ack/SLA, Import/recovery, SaaS AI accounting, CRM grants, tariff/payment lifecycle.

### Контрольные ворота

~~~mermaid
flowchart TD
  STORAGE["P0-E Storage design + owner choices"]
  API["P0-D API contracts + idempotency"]
  AUTH["P0-A shared Auth/Session"]
  TENANT["P0-B generation_epoch fencing"]
  RBAC["P0-C authorization matrix"]
  UI["P0-UI authenticated browser acceptance"]
  VERTICAL["P1 vertical SaaS journeys"]
  STORAGE --> AUTH
  STORAGE --> TENANT
  API --> UI
  AUTH --> UI
  TENANT --> RBAC --> UI
  UI --> VERTICAL
~~~

Ни один из этих пунктов не разрешает production DDL, route cutover, live payment/provider activation или коммерческий запуск без отдельного решения владельца.


**Срез:** 2026-12-24 · main before owner-doc correction: 64b4c9a1bace31e784838973793bd8bfae08e39d · application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52 · последний feature merge: PR #124

Дорожная карта отражает зависимости и контрольные ворота, а не обещание сроков.

## 1. Сохранить принятый безопасный фундамент
**Статус: PR #121 принят в main.**
- W-2.1.1d/e, F-06 и F-02 gates объединены.
- На merge SHA main checks 7/7 success.
- OFQ-1 critical execution остаётся DENY-BY-DEFAULT / DISABLED.
- Внешний WORM audit provider, независимый execution hold, independent review и полная F-02 rehearsal — отдельные ворота critical enablement, не обычные SaaS merge gates.

## 2. W-3.1 — подготовить безопасную карту Workspace → Tenant
**Статус: PR #123 merged в main (`f3fb58b`).** В текущем HEAD ветка содержит read-only mapping analyzer, durable PostgreSQL Tenant resolver, Tenant control-plane primitives, async guard/public-resource/API-key integration и тесты; это branch implementation, а не принятый runtime cutover.
- Сверить контракт анализатора с фактическими legacy export.
- Получить полный обезличенный инвентарь, не читая production и не меняя данные.
- Отдельно разобрать default workspace, конфликты юридических лиц, payer, shared users и SSO.
- Подготовить предложения, передать спорные случаи на ручную проверку.
- Получить отдельное owner approval и версионировать итоговую карту.
- Анализатор не выполняет миграцию и не утверждает Tenant grouping.

## 3. Завершить SaaS Product Foundation
**Статус: PR #122 — Draft, не в main; base — ветка PR #121, а не main.**
1. Утвердить карту Workspace → Tenant; не выводить соответствие из предположений.
2. Подключить реальный PostgreSQL/TAC/Transaction Manager provider.
3. Подключить Tenant context к реальным серверным маршрутам и фоновой обработке.
4. Провести негативные тесты межtenant/workspace изоляции на реальном транзакционном пути.
5. Доказать, что все операции чтения и записи используют server-side tenant context.
6. Только после provider и проверок подключать SaaS API routes, workers и webhooks.

**Зависимость:** реальный TAC/TM provider и утверждённая карта tenant/workspace. Синтетические policy tests PR #122 не заменяют интеграционную приёмку.

## 4. Тарифы, entitlement и биллинг
**Статус: требует реализации и доказательств.**
- Версионируемый каталог тарифов.
- Server-enforced entitlements на защищённых операциях.
- Подписки и идемпотентные переходы жизненного цикла.
- Единый append-only AI usage ledger.
- Атомарные reserve/settle, конкурентные сценарии и защита от двойного списания.
- Лимиты периода, overage и прозрачная аналитика.
- Платёжный provider и коммерческие решения — после отдельного согласования владельца.

## 5. Интерфейс и пользовательские сценарии
**Статус: в работе; PR #119/#120 и другие UI PR открыты.**
- Завершить аудит UI harness.
- Повторить полный UI-аудит после исправлений.
- Проверить доступы, диалоги, задачи, CRM, KPI и переключение workspace.
- Разделять успешные проверки отдельных сценариев и полный acceptance интерфейса.

## 6. Надёжность AI-контура
**Статус: прежние статические риски требуют повторной проверки актуального кода.**
- Единый учёт usage для LLM/STT/search.
- Тайм-ауты, retry, идемпотентность и неопределённые результаты.
- Защита от prompt injection и недоверенной истории.
- PII masking, SSRF-защита, мультимодальная целостность.
- Наблюдаемость и воспроизводимые eval/regression проверки.

## 7. Операционная готовность
**Статус: не подтверждена.**
- Реальная репетиция на целевом Ubuntu Server.
- Backup/restore, мониторинг, cleanup safety, WAL/PITR и эксплуатационные процедуры.
- TLS, идентичность хоста/кластера и anti-replay там, где требуется.
- Не подменять собственный staging CI и AI-agent sandbox.
- Production — только после отдельного решения и приёмки владельца.

## 8. Кастомизация и экосистема модулей
**Статус: продуктовая цель; полный runtime не подтверждён.**
- Визуальный конструктор по тарифным уровням.
- API и собственные расширения.
- Безопасная модель permissions/scopes и изоляции модулей.
- Версионирование, аудит и откат.
- Подготовка к будущему marketplace без преждевременного открытия стороннего исполнения кода.

## Граф зависимостей
```mermaid
flowchart TD
 A["Принятый безопасный фундамент main / PR #121"] --> B["TAC + Transaction Manager provider"]
 B --> C["Tenant context в реальных routes/workers"]
 C --> D["Доказанная tenant/workspace isolation"]
 D --> E["Server-enforced plans & entitlements"]
 E --> F["AI usage reserve / settle / ledger"]
 F --> G["Подписки и платёжный цикл"]
 G --> H["Коммерческая SaaS-приёмка"]
 I["UI audit harness + UI fixes"] --> H
 J["Ubuntu/staging operational rehearsal"] --> H
 K["OFQ-1 external audit + hold + independent review"] -. "только для critical operations" .-> L["Разрешение критического исполнения"]
```

## Новые контрольные ворота по результатам run-001

Перед SaaS- или UI-приёмкой закрыть либо формально принять следующие ограничения:
1. AUDIT-002 (High): задокументировать обязательный TAC keyring и передать его параметры собственному e2e-harness; иначе документированный запуск не воспроизводится.
2. AUDIT-001: убрать `passHash/passSalt/backupCodes` из публичного ответа `/api/auth/users` и закрепить тестом.
3. AUDIT-005/006: определить безопасное поведение пользователя без membership и восстановление membership-role после рестарта процесса.
4. AUDIT-003/007: восстановить e2e как надёжный gate — обновить контракты/локаторы, отделить реальные a11y-дефекты и исправить финализатор внешнего `BASE_URL`.
5. Ограниченная W-3.1 live PostgreSQL suite теперь PASS на PG16/PG17 (8/8 на каждой версии), но это не полная приёмка всего request surface, provisioning, rollback, migration и production/staging cutover.
6. Для UI-аудита изменить критерий успеха workflow: внутренние `P1b/P5 fail` не должны завершаться зелёным job.

## Дополнение по CI и Tenant-воротам — 2026-12-22

PR #123 на HEAD `4a7511f0415fb107a365f0f9b608e27db26c17a` получил 1 295/1 295 успешных тестов, typecheck/lint/check:colors, eval:ai dry-run и production build PASS; security e2e R4/R4b/R5 также PASS. Ветка содержит Tenant resolver/control-plane и route integration, на дату проверки PR был Draft (220 ahead / 34 behind); впоследствии PR merged. Runtime Tenant isolation на PostgreSQL, owner-approved mapping и migration/cutover не приняты. UI-аудит в новом наборе checks был SKIPPED.

PR #125 опубликовал 7 runtime-находок (AUDIT-001…007) в docs-only ветке; 34/34 check-runs success не являются исправлением этих дефектов. Следующий порядок ворот: owner-approved Workspace → Tenant mapping, затем live PostgreSQL end-to-end authorization/isolation и provisioning, затем entitlements/usage/billing; параллельно — закрытие audit findings и UI false-green.


## Дополнение по CI и Tenant-воротам — 2026-12-22 15:18 UTC

Исторический branch snapshot PR #123 на HEAD `b7a5938dce8c5d2c6a2b1ff18b8d4310148bbac8`: 1 296/1 296 тестов PASS; ограниченная W-3.1 PG suite 8/8 на PG16/17; на дату проверки PR был Draft. Позднее PR merged; финальный merge HEAD имел 1,306 tests и 11/11 PG16/PG17.

Это снимает прежний статус BLOCKED для данной ограниченной live PG suite, но не закрывает owner-approved OAD-01 mapping, полный request-surface review, атомарный Tenant-scoped Workspace provisioning (POST /api/workspaces пока fail-closed 409), rollback/migration rehearsal и staging/operational acceptance.

PR #125 по-прежнему docs/audits-only: 7 runtime findings опубликованы в открытой ветке, 34/34 check-runs success не исправляют код main.

Независимый Block A audit package находится в ветке без PR. При проверке main обнаружены code-level изменения, соответствующие F-01…F-05 (ACL guards/tests, TLS verification через pg_stat_ssl, BOM-less UTF-16 scanner/tests, runner version 0.2.0), но повторная независимая приёмка всей серии не подтверждена. F-06/F-07 требуют отдельного review. В самом отчёте есть несоответствие счётчикам severity: перечислены два LOW findings, в summary указан один.

## Актуализация дорожной карты — 2026-12-23

### W-3.1 Tenant Control Plane
**Статус: PR #123 merged в main.** Не повторять старую формулировку «Draft / не в main». Кодовая приёмка подтверждена CI на финальном PR HEAD: 1,306 tests, PG16 11/11 и PG17 11/11. Остаточные ворота: owner-approved mapping, legacy migration/cutover, provisioning activation и operational acceptance.

### W-4 SaaS Product Foundation
**Статус: PR #127 Draft, единственный открытый PR.** HEAD `51502aac`; 267 ahead / 85 behind main; checks queued. Заявлены atomic Tenant-scoped Workspace provisioning, entitlements, subscriptions, AI usage contracts и TX-1/TX-2. До успешных проверок на окончательном HEAD и отдельной приёмки не считать реализованным в main.

### Тарифы и защита Free
- OAD-03 задаёт выбранную модель subscription + metered AI, но цены и лимиты требуют отдельного решения.
- Принятая владельцем рабочая политика Free: 10 рабочих дней, один Trial на организацию, затем ограниченный режим и 60 календарных дней хранения.
- Архитектурное решение OAD-TCP-01 описывает идентификацию и защиту повторного Trial; оно не доказывает наличие этой функции в коде.

## Актуализация последовательности — 2026-12-23 14:43 UTC
1. **Синхронизация W-4 с актуальным main и review diff.** Сохранить 314 unique commits, разобрать 287 behind, конфликты и изменения, уже попавшие в main; после sync зафиксировать новый HEAD и полный CI.
2. **Tenant mapping и provisioning.** Получить разрешённый sanitized export, завершить owner-approved Workspace → Tenant / User / Membership mapping и проверить default/спорные записи.
3. **TC/TAC/TM environment gate.** Подготовить deployment TAC, TC schema/roles, отдельный pool, owner-approved target rows и route-specific API contracts. До этого бизнес-маршруты не переводить на TM.
4. **Quota и AI accounting.** Проверить W-4.11/12 foundation; отдельно утвердить числовые квоты, credit conversion, rounding, provider-without-usage policy, STT/search units и settlement/correction workflow.
5. **Продуктовые блоки 11–14.** Реализовать AI/assistant/knowledge-base требования, поддержку и инциденты, onboarding/migration/demo/training, legal/payment lifecycle. Принятые решения — требования, не уже реализованные функции.
6. **Коммерческие и операционные параметры.** Отдельно решить SLA/availability, retry/grace schedule, universal refund rule, legal wording, prices/quotas и payment provider. Технические параметры должны быть конфигурируемыми.
7. **Эксплуатационная приёмка.** Staging/production-like rehearsal, backup/restore, monitoring, support process и independent security review.
8. **OFQ-1 critical execution — отдельный контур.** Не включать EXECUTE до внешнего WORM provider, независимо контролируемого hold, server-side composition и повторной независимой приёмки.

```mermaid
flowchart TD
  W3["W-3.1 Tenant Control Plane · merged"]
  MAP["Owner-approved legacy mapping"]
  TC["TC/TAC/TM environment + target rows"]
  W4["W-4 PR #127 · Draft / unaccepted"]
  CI["Final-head CI + PG16/PG17"]
  QUOTA["Quota / AI-credit / RBAC gates"]
  ROUTES["Route-by-route TM adoption"]
  B11["Product block 11 · AI/assistants/KB"]
  B12["Product block 12 · support/SLA/incidents"]
  B13["Product block 13 · onboarding/migration"]
  B14["Product block 14 · legal/payment lifecycle"]
  OPS["Staging / operational acceptance"]
  W3 --> MAP --> TC --> W4 --> CI
  W4 --> QUOTA --> ROUTES
  CI --> B11
  CI --> B12
  CI --> B13
  CI --> B14
  ROUTES --> OPS
  B11 --> OPS
  B12 --> OPS
  B13 --> OPS
  B14 --> OPS
```

## Актуализация ворот W-4 — 2026-12-23 15:11 UTC

- PR [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127) остаётся Draft; HEAD [`ed567d1`](https://github.com/avsuglobov/Var3-Qwen/commit/ed567d1ae9e0f9bdc4b13363643ecee22ec21599), compare 314 ahead / 288 behind main, merge base `f3fb58b`.
- Синхронизация ветки обязательна до review/merge. В сравнении изменений от общего base обнаружены четыре общих пути `docs/owner/25–28`; их blob SHA идентичны. Другие 114 путей W-4 не входят в список изменений main после merge base. Это снижает риск прямого file overlap, но не заменяет sync, migration review и final-head CI.
- На W-4 HEAD 14 Actions runs `action_required`, 0 check-runs. Успешный набор на `8ab9888` (14 success + 1 skipped, включая PG16/PG17 run #51345864715) не покрывает шесть последующих commits до `ed567d1`.
- В числе непроверенных на конечном HEAD изменений: schema version 2 (`6abe24c`), W-4.16 verification matrix (`26aaf79`), PostgreSQL assertion fix (`c1ff622`) и path-filter changes (`ed567d1`).

### Последовательность следующих ворот
1. Получить синхронизированную ветку W-4 и повторно снять compare/diff; не менять main и не выполнять merge без отдельного разрешения.
2. Провести review миграции schema version 2, append-only usage persistence, tenant binding, idempotency и корректного поведения при ошибке/повторе.
3. Запустить обязательные CI и PostgreSQL 16/17 acceptance на окончательном HEAD; подтвердить workflow не только по старому SHA.
4. Закрыть owner-approved Tenant mapping, target rows и route-by-route TC/TAC/TM authorization.
5. Только затем переходить к operational staging rehearsal и отдельным коммерческим решениям по ценам, лимитам, платежам и SLA.

---

## Актуализация последовательности работ — 2026-12-24 14:22 UTC

1. **W-4 не принимать и не сливать сейчас.** PR #127 Draft; 513 ahead / 289 behind; 140 files. Сначала получить точные логи Vitest и PG16/PG17 migration failures, затем синхронизировать ветку с main и повторить весь обязательный CI на final HEAD.
2. **UI вести отдельно от CORE/W-4.** UI-frontend на 93 ahead / 0 behind; PR #129 merged в эту ветку. Текущий full audit #51603468604 выполняется. После результата — разобрать findings и только затем решать, открывать ли PR в main.
3. **Согласовать общий workflow-файл.** UI и W-4 оба меняют `.github/workflows/ui-audit.yml`: до любого объединения проверить совместное поведение ручного запуска и PR skip-фильтров.
4. **Сохранить прежние ворота:** owner-approved Workspace→Tenant mapping; route-by-route Tenant authorization; real PG isolation; unified AI usage/settlement; payment provider и reconciliation; staging rehearsal; отдельные legal/commercial decisions.
5. Никакого production/staging DDL, cutover, live payment activation или OFQ-1 critical execution без отдельного разрешения и acceptance.

---

## Уточнение текущих ворот — 2026-12-24 14:33 UTC

1. W-4 PR #127: 513 ahead / 294 behind относительно main@f1b78; после этого docs-only refresh — 513/295. Не принимать до разбора Vitest и PG16/PG17 migration failures и полного CI на синхронизированном HEAD.
2. UI-frontend: 93 ahead / 5 behind относительно main@f1b78; после refresh — 93/6. Run #51603468604: build и P1a success, P1b in progress; затем P2–P5 и keyboard/a11y E2E.
3. UI/W-4 общий файл — .github/workflows/ui-audit.yml; combined diff review остаётся обязательным.

---

## Финальная сверка — 2026-12-24 14:36 UTC

- Main HEAD до этой owner-doc коррекции: 64b4c9a1bace31e784838973793bd8bfae08e39d; application-code snapshot: 5adcc7090e6a0f963cb397783fe535b463f42b52. Текущая корректировка создаёт ещё один docs-only commit; ожидаемый main history после неё — 1 469 commits.
- Branch compare относительно main@64b4: UI-frontend 93 ahead / 6 behind (45 files); W-4 513 ahead / 295 behind (140 files). После текущего docs-only commit expected: UI 93/7, W-4 513/296.
- UI audit #51603468604: full build и P1a success; сейчас выполняется P2; последующие фазы и keyboard/a11y E2E ещё pending.
- W-4: PR #127 Draft; CI Vitest failure #51602458853 и W-0.1 PG16/PG17 migrations failure #51602458826 остаются. 24/27 check-runs success, 2 failure, 1 skipped; logs API 404.
- Только owner-docs; код, тесты, workflow, инфраструктура, branches и PR не меняются.


---

## Актуальные контрольные ворота — 2026-12-25 14:55 UTC

### W-4 entitlement outbox → TC projection
1. Исправить неоднозначность `aggregate_sequence` в PL/pgSQL `transition_subscription`: query должна однозначно ссылаться на `commercial.subscriptions.aggregate_sequence` либо переименовать выходную переменную.
2. Повторить disposable acceptance на PG16 и PG17 на одном exact HEAD; оба matrix jobs должны завершиться success.
3. Подтвердить rollback atomicity, signature validation, idempotent replay, sequence gap/conflict quarantine, freshness watermark, emergency deny-only и relay least-privilege assertions.
4. Повторить полный CI на exact HEAD без failures.
5. Получить owner-approved commercial Tenant → TC Tenant mapping, OAD-05 service identity, signer/transport operations и разрешённый migration plan до shared-environment execution.

### UI Stage B/C
- Full UI audit [#51763294988](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51763294988) прошёл, но Stage B/C не закрывать до отдельного Workspace selection unit-test run, физического mobile device review, VoiceOver/NVDA review и backend lifecycle contract для Tenant без Workspace.

Эти ворота разделяют «код написан», «тесты прошли», «слито в main», «принято владельцем» и «эксплуатационно принято».

## Актуальные контрольные ворота — 2026-12-25 15:03 UTC

### W-4: source outbox → relay → TC inbox/projection
1. Исправить неоднозначность `aggregate_sequence` в `commercial.transition_subscription`: квалифицировать колонки через alias таблицы либо устранить конфликт с output-переменной.
2. Повторить disposable acceptance на PG16 и PG17 на одном exact HEAD; оба matrix jobs должны завершиться success.
3. Подтвердить rollback atomicity, signature validation, idempotent replay, sequence gap/conflict quarantine, freshness watermark, emergency deny-only и relay least-privilege assertions.
4. Повторить полный CI на exact HEAD без failures.
5. Синхронизировать W-4 с актуальным main и перепроверить diff/schema; текущий compare — 824 ahead / 301 behind.
6. Получить owner-approved commercial Tenant → TC Tenant mapping, OAD-05 service identity, signer/transport operations и approved migration plan до shared-environment execution.
7. Только после этих ворот — route-specific technical design и отдельное разрешение на применение миграции в конкретной среде.

### UI Stage B/C
- Full UI audit #51763294988 — PASS на `5050e45`.
- Отдельный Workspace selection unit-test run не подтверждён.
- Физическое mobile device review и VoiceOver/NVDA review не выполнены.
- Backend lifecycle contract для различения Tenant без Workspace и legacy/default session остаётся блокером Stage C.
- UI branch не имеет открытого PR; audit PASS не равен merge, owner acceptance или operational acceptance.

### Пересечение
UI и W-4 изменяют `.github/workflows/ui-audit.yml`. До объединения требуется совместный diff review и проверка ручного dispatch/PR skip conditions.
