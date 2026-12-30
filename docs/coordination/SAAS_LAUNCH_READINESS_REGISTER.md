# Единый реестр готовности к коммерческому запуску — Var3-Qwen

> **Live evidence refresh — 2026-12-28:** the baseline in Section 1.1 is historical and is superseded for current `main` status. PR #164 is CLOSED / MERGED into `core/P0-tenant-isolation-preparation` at `1bc6d24a30537ae308f4d61e83e52c72bbafac58`; PR #165 merged that integration branch into `main` at `e626c4845b54188b74ac89c91877cdb758bfb21a`. On the integrated CORE SHA, hosted E2E [run 52246874705](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52246874705) and CI [run 52246874732](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52246874732) completed SUCCESS. Verified jobs include real-HTTP Tenant acceptance on PostgreSQL 16/17, ordinary Tenant acceptance PG16/17, TypeScript Compiler API AST/call graph, required CORE gate, typecheck/lint/colors/build, security R4/R4b/R5, quality/tests/eval/build and W-4 entitlement PG16/17. Unexpired run artifacts include tenant-http PG16/PG17, tenant-vitest PG16/PG17 and core-ast. This is strong evidence for the integrated CORE workflow and closes the old PR #164 workflow blocker only. It does not by itself close all AUDIT-008/009, approved identity mapping, SaaS route admission, storage/DR, browser, legal/privacy or operational gates. PR #137 is still OPEN / NOT MERGED in the latest PR search; exact current head and dedicated browser acceptance remain to be verified. **Overall SaaS customer-data admission remains NO-GO.**


**Дата актуализации:** 2026-12-27 (coordinator refresh: CORE R4 / DESIGN UI-002)  
**Ветка документа:** `Coordination`  
**Назначение:** единая рабочая сводка двух аудитов, внешней AI Launch Readiness Roadmap и действующих решений владельца.  
**Статус продукта:** **NOT READY / SaaS customer-data admission = NO-GO** до независимого подтверждения Tenant Isolation и прохождения остальных обязательных release gates.

> Этот документ — координационный реестр и порядок работ. Он не разрешает реализацию, изменение main, запуск тестов/БД, миграции, deployment, платежи или включение SaaS-маршрутов. Для каждого ограниченного действия действует отдельное решение владельца.

---

## 1. Baseline и достоверность источников

### 1.1 Проверенные live refs на момент актуализации

| Ref | Live HEAD SHA | Примечание |
|---|---|---|
| `main` | `bf9391cc7f2c772fd0f2587098a0793fb3f18394` | Совпадает с SHA второго независимого аудита |
| `Coordination` перед coordinator refresh | `c67e2dfa7adc4f248f54baa25785ce2abed05ed7` | Live HEAD перед этой документационной актуализацией; обновляется только координационная документация |
| PR #136 | `8127d799c07514acc0fac86b9ddf433fc116a1ef` | OPEN / NOT MERGED; audit-only, не сливать без отдельного решения |
| PR #137 | `400b05fc196badbc473d77c95d5341b6069433db` | OPEN / NOT MERGED; UI-002, browser acceptance требует повторной проверки именно этого HEAD |

Compare `a31262264c97db5b0fa04ea3b80563a5a239b660...bf9391cc7f2c772fd0f2587098a0793fb3f18394` показывает 2 коммита и только два добавленных audit archive документа в `docs/audits/archive/2026-12-26/`; продуктовый код между этими SHA не менялся. Поэтому source-level/runtime findings, привязанные к `a3126226`, относятся к тому же product-code tree, что и текущий `main@bf9391cc`. Это не заменяет свежий runtime-прогон на текущем SHA.

### 1.2 Источники и их вес

| ID | Источник | Что даёт | Ограничение |
|---|---|---|---|
| SRC-01 | Первый аудит / первоначальные рекомендации владельцу | Сохранить product core, контрактные и интеграционные тесты, Outbox; рассмотреть AI gateway, tracing и PostgreSQL backup tooling | Рекомендации и структурные наблюдения; не доказывают production isolation |
| SRC-02 | Второй независимый полный аудит, `main@bf9391cc`, дата 2026-12-27; PR #136 | Статический анализ кода/CI и рассмотрение runtime-протоколов run-002/run-003; AUDIT-008/009 и SaaS gaps | Второй аудитор не повторил runtime matrix в своей среде; часть runtime доказательств унаследована от первого аудитора |
| SRC-03 | Внешняя `ROADMAP AI — LAUNCH READINESS`, предоставлена владельцем в чате | Предлагает фазы 0–4, критерии READY, тестовые и эксплуатационные gates | Это проект предложения, а не owner approval и не факт реализации |
| SRC-04 | `OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md` | Действующие границы полномочий CORE/DESIGN | Имеет приоритет над внешней roadmap в вопросах разрешённого scope |
| SRC-05 | CORE P0-TI-00 handoffs в `handoffs/inbox/` | Фактический статус исследования, ограничения среды, AST/runtime gaps и декомпозиция P0-TI-01..07 | Последний handoff BLOCKED/PARTIAL; не считать P0-TI-00 закрытым |
| SRC-06 | DESIGN UI-002 browser acceptance handoffs и PR #137 | Текущая реализация UI-002 и состояние приёмки | R4: keyboard matrix 48/48 PASS, full Shell E2E FAIL, manual acceptance NOT RUN; workflow scope requires decision |

**Правило:** CONFIRMED в аудите означает подтверждение в рамках конкретной методики/источника. Это не автоматически равно VERIFIED на текущем live SHA. Использовать статусы из раздела 2.

---

## 2. Единая шкала статусов

- **CONFIRMED — AUDIT:** дефект/разрыв зафиксирован аудитом на указанном SHA; требуется текущая проверка и/или устранение.
- **PARTIAL:** есть частичные source/evidence данные, но полнота или runtime не подтверждены.
- **BLOCKED:** действие не выполнено из-за отсутствия среды, доступа, fixture или разрешения.
- **NOT RUN:** проверка не запускалась.
- **PLANNED:** включено в план, но работа не начата.
- **IMPLEMENTED:** код/документ изменён, но критерий приёмки ещё не подтверждён.
- **TESTED:** проверка выполнена и приложено evidence на точном SHA.
- **VERIFIED:** критерии проверены независимым способом на актуальном SHA.
- **ACCEPTED BY OWNER:** владелец принял результат.
- **DEFERRED BY OWNER:** владелец явно отложил задачу/функцию.
- **OUT OF SCOPE:** не входит в текущую задачу.

Запрещено подменять один статус другим. Анализ кода ≠ runtime test; CI success ≠ полная приёмка; наличие модуля ≠ подключённая продуктовая функция; реализация ≠ owner acceptance.

---

## 3. Единый реестр блокеров и работ

### 3.1 Безопасность Tenant / Workspace — критический путь

| ID | Дефект / работа | Источник | Приоритет | Текущий статус | Критерий закрытия / доказательство | Владелец потока |
|---|---|---|---|---|---|---|
| LR-001 / AUDIT-008 | Потеря Workspace ALS-контекста на границе awaited guard → route handler; Store может выбрать общий `default` namespace | SRC-02, PR #136 run-002/003; CORE P0 handoffs | **P0 Critical** | CONFIRMED — AUDIT; fresh RT-ALS-01 BLOCKED/NOT RUN | На точном актуальном SHA production Next build + isolated PostgreSQL + synthetic Tenant A/B: полный S1–S12/расширенный acceptance; cross-tenant read/write/delete невозможны; namespace assertions; независимое review | CORE |
| LR-002 / AUDIT-009 | Аналогичная граница контекста для workspace-bound API v1 keys | SRC-02, CORE P0 handoffs | **P0 High** | CONFIRMED — AUDIT; fresh v1 runtime NOT RUN | v1 key A может читать/изменять только A; key B только B; revoke/expiry/negative tests; async nested calls сохраняют scope; физические namespace assertions | CORE |
| LR-003 / IND-001 | Нет обязательного CI release gate, доказывающего двухтенантную изоляцию на production build + PG | SRC-02, external roadmap | **P0 High** | CONFIRMED — AUDIT | CI job на exact candidate SHA запускает synthetic A/B HTTP matrix; required check реально включён; доказан fail-before/fail-after только если baseline test способен воспроизвести дефект без ослабления теста | CORE + QA |
| LR-004 / IND-002 | Неявный fallback `currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID` может направить tenant-data access в общий namespace | SRC-02, CORE P0 handoffs | **P0 High** | Source-confirmed design risk; полная AST/runtime coverage PARTIAL/BLOCKED | Fail-closed tenant-data contract; отдельные capability-limited system/control-plane пути; нет implicit customer access к default; search/blob тоже проверены | CORE |
| LR-005 / P0-TI-00 | Полное исследование причины ALS, module identity, всех Store consumers, route/worker call graph | SRC-04/05 | **P0 — prerequisite** | **BLOCKED / PARTIAL**: AST-STORE-01 и RT-ALS-01 не выполнены в последнем handoff | AST TypeScript Program + TypeChecker inventory; production bundle/runtime context identity; точные trust boundaries; unresolved edges перечислены; reproducible evidence | CORE |
| LR-006 / P0-TI-04 | Отделить легитимный privileged control-plane/default access от tenant business data | CORE P0 decomposition | **P0** | PLANNED; implementation не разрешена | Инвентаризация system-only call sites, explicit capability/repository contract, positive control-plane tests и negative tenant-store tests | CORE |
| LR-007 / P0-TI-05/06 | Public mapped resources, workers, timers, event callbacks, retries и generation/epoch fencing | CORE P0 decomposition | **P0** | PARTIAL / NOT VERIFIED | Полный AST inventory; server-derived immutable context; mapping/membership/epoch negative & race tests; worker isolation и replay evidence | CORE |
| LR-008 / P0-TI-07 | Независимая HTTP + PostgreSQL acceptance | SRC-02, CORE P0 decomposition | **P0 Release gate** | BLOCKED / NOT RUN; DB fixture пока только paper plan | Отдельное разрешение владельца на disposable DB/test execution; подтверждение disposable identity; exact SHA; synthetic A/B; полный протокол; cleanup evidence | CORE + независимый QA |

**Текущая граница CORE:** согласно owner decision от 2026-12-27 CORE выполняет только read-only P0-TI-00 и письменный план disposable PostgreSQL fixture. Запрещены product code, tests, CI, config, SQL/DDL, DB connection/creation, fixture execution, implementation branch и PR. Для runtime/DB acceptance требуется отдельное явное разрешение владельца. См. [owner decision](OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md) и [последний BLOCKED handoff](handoffs/inbox/CORE-P0-TI-00-BLOCKED-READONLY-HANDOFF-20261227.md).

### 3.2 Production deployment и данные

| ID | Дефект / работа | Источник | Приоритет | Текущий статус | Критерий закрытия / доказательство | Владелец потока |
|---|---|---|---|---|---|---|
| LR-009 / AUDIT-002 | Обязательный TAC keyring не описан согласованно в deployment/config/harness документации | SRC-02 | P1 High | CONFIRMED — AUDIT; актуальная установка не повторена | Чистая установка по документации; явные `AIWS_TAC_KEYRING_PATH`/`AIWS_TAC_ENV`, генерация/permissions/rotation; startup positive и fail-closed negative evidence | CORE / Ops |
| LR-010 / AUDIT-010 | Public webhooks возвращают 404 при file/SQLite из-за отсутствия durable Tenant authorization path | SRC-02 | P1 High | CONFIRMED — AUDIT | На выбранной и утверждённой production topology public webhook с валидным mapping проходит, invalid/revoked mapping deny; не обходить durable authorization | CORE |
| LR-011 / AUDIT-011 | Авторизованный режим на SQLite default может быть эксплуатационным тупиком | SRC-02 | P1 High | CONFIRMED — AUDIT; PG-only пока proposal, не считать owner decision | Утвердить production driver policy; воспроизводимый bootstrap → login → data → webhook на чистом окружении; dev/demo ограничения задокументированы | CORE + владелец |
| LR-012 / IND-002-MIGRATION | Инвентаризация и решение по данным legacy `default` | SRC-02, CORE P0 handoff | P1 High | NOT STARTED; migration execution запрещена | Backup; inventory; определить записи с доказуемой Workspace принадлежностью; неоднозначные записи отдельно вынести владельцу; migration/restore rehearsal только после отдельного approval | CORE + владелец |
| LR-013 | Backup/PITR и восстановление | SRC-01/02, external roadmap | P1 High | Наличие инструментов/документов не равно restore verification; drill NOT RUN | Внешняя копия + реальный restore на чистом disposable окружении; протокол source SHA, backup identity, restore result, consistency checks; RPO/RTO не придумывать | CORE / Ops |
| LR-014 | Deployment runbook, HTTPS/TLS, secrets/key custody, monitoring prerequisites | SRC-02/03 | P1 | PARTIAL / NOT VERIFIED | Runbook повторён на чистом окружении; секреты не попадают в логи; health/alerts тестируются; внешние интеграции честно помечены | CORE / Ops |

### 3.3 Вход клиента и UI acceptance

| ID | Дефект / работа | Источник | Приоритет | Текущий статус | Критерий закрытия / доказательство | Владелец потока |
|---|---|---|---|---|---|---|
| LR-015 / AUDIT-012 | Нет публичного клиентского signup/onboarding пути | SRC-02/03 | P1 | CONFIRMED — AUDIT; продуктовая модель не должна выбираться агентом | Owner-approved lifecycle: регистрация → pending/approval или self-serve согласно решению → первый Workspace → первый lead; rate-limit, validation, audit; e2e | CORE + DESIGN |
| LR-016 / IND-006 | Workspace не выбирается автоматически/корректно после login | SRC-02/03 | P1 | CONFIRMED — AUDIT | Единственный/последний Workspace выбран безопасно; при нескольких — явный выбор; нет data-route тупика; e2e с разными ролями | CORE + DESIGN |
| LR-017 / AUDIT-003 | E2E drift и accessibility/UI regressions | SRC-02/03 | P1 | CONFIRMED — AUDIT; полный 19/19 не подтверждён | Все 19 suites на актуальном SHA и реальном browser; a11y assertions; не менять пороги/не отключать тесты; отчет по каждому suite | DESIGN + QA |
| LR-018 / UI-002 / PR #137 | Skip-link и keyboard focus | Owner decision, PR #137 | P1 UI | IMPLEMENTED IN PR; browser acceptance BLOCKED в последнем handoff на более раннем SHA; PR HEAD теперь `400b05fc...` | Повторный preflight на live PR HEAD; npm ci/build/e2e:shell и keyboard/browser matrix; скриншоты/trace; без merge/deploy | DESIGN |
| LR-019 / UI-003 | Дополнительные accessibility/UI issues вне UI-002 | SRC-02/03, owner decision | P1/P2 | DIAGNOSTIC ONLY | Составить список/доказательства и отдельные предложения; не менять код/тесты без нового owner approval | DESIGN |

### 3.4 SaaS product, entitlements, AI usage и monetization

| ID | Дефект / работа | Источник | Приоритет | Текущий статус | Критерий закрытия / доказательство | Владелец потока |
|---|---|---|---|---|---|---|
| LR-020 | Подключить entitlement/quota runtime к фактическим mutation routes | SRC-02/03 | P1 Commercial | Модули существуют, route integration не подтверждена | Route × quota inventory; check-before-write; quota exceeded test; plan_quotas values только из owner-approved config; upgrade/error UX | CORE + DESIGN |
| LR-021 | Полный AI Credits reserve → provider attempt → settlement/reconciliation → period expiry | SRC-02/03 | P1 Commercial | Daily `PLAN_LIMITS` usage controls существуют; paid-period AI credit lifecycle не доказан как подключённый ко всем routes | Единый accounting path; идемпотентность; provider unknown outcome reconciliation; ledger consistency; period reset/expiry tests; owner-approved exhausted-credit behavior | CORE |
| LR-022 / IND-004 | Платформенная подписка и платежи самой SaaS-платформы | SRC-02/03 | P1 Commercial | CONFIRMED GAP; текущий YooKassa tenant-to-customer billing не равен SaaS platform subscription billing | Отдельный lifecycle subscription/payment/webhook/receipt, test payment и reconciliation либо явное owner-approved решение отложить monetization и честная UI маркировка | CORE + владелец |
| LR-023 | Tariff-based customization, visual builder, extensions/scripts, future marketplace | SRC-01/03 и продуктовая цель | P2 Growth | ROADMAP / NOT READY | Сначала тарифная capability matrix и sandbox/security design; свои модули сначала; third-party marketplace только отдельным этапом | CORE + DESIGN |
| LR-024 | Observability, LLM tracing, AI gateway | SRC-01/03 | P2 Ops/Product | CANDIDATES ONLY | Сравнить LiteLLM vs Portkey и Langfuse по текущим требованиям, лицензиям, self-hosting, data region, operational cost; не внедрять до доказанной потребности/owner approval | CORE |
| LR-025 | Background jobs / queue service | SRC-01/03 | P2 Scale | CANDIDATE ONLY | Сначала измерить in-process worker failure/retry/throughput; pg-boss как кандидат, не обязательный launch prerequisite без доказанной необходимости | CORE |
| LR-026 | Ошибки и мониторинг | SRC-03 | P1/P2 | NOT VERIFIED | Health/error/queue/PG metrics and alert delivery test; GlitchTip/Prometheus — кандидаты после сравнения | CORE / Ops |

### 3.5 Legal, OSS and commercial governance

| ID | Дефект / работа | Источник | Приоритет | Текущий статус | Критерий закрытия / доказательство | Владелец потока |
|---|---|---|---|---|---|---|
| LR-027 | LICENSE и права на код/контрибьюторов/AI contributions | SRC-02/03 | P1 Legal | Repo license отсутствует по аудиту; owner decision не принято | Владелец выбирает лицензию; юр. проверка прав/договоров; только после этого добавлять LICENSE | Владелец + Legal |
| LR-028 | SBOM и dependency license/provenance audit | SRC-02/03 | P1 Legal | NOT RUN; каталог OSS не является проверенным legal report | SBOM exact lockfile/SHA; licenses по конкретным версиям и subdirectories; transitive deps; notices; exceptions; legal review | CORE + Legal |
| LR-029 | `z-ai-web-dev-sdk@0.0.18` provenance/license | SRC-02 | P1 Legal/Supply chain | UNKNOWN / NOT VERIFIED | Проверить package origin, exact package metadata, repository, license, maintainers, dependency chain; решение replace/retain от владельца | CORE |
| LR-030 | 152-ФЗ / 54-ФЗ / hosting jurisdiction | SRC-02/03 | P1 Legal | Частично определено направление региона RF; legal compliance не подтверждён | Отдельная юридическая проверка data flows, localization, processors, contracts, retention, receipts/fiscalization; owner-approved provider and implementation | Владелец + Legal + Ops |

---

## 4. Приоритетный критический путь и гейты

### Gate G0 — P0-TI-00 discovery (текущая задача CORE)
1. Проверить live Coordination и main SHA; текущий main baseline — `bf9391cc...`.
2. Переподтвердить applicability исторического run-003 к product-code tree (compare a312→bf: только два audit docs added).
3. Завершить AST-STORE-01 только через TypeScript Program + TypeChecker в controlled checkout; если нет среды — BLOCKED, не выдавать search inventory за AST.
4. RT-ALS-01 production runtime diagnostic не запускать без отдельного owner approval на runtime/test/fixture действия.
5. Обновить CORE handoff с точными evidence и остаточными unknowns.
6. Выдать ограниченную декомпозицию implementation packages, но не начинать реализацию.

**Exit:** исследование не обязательно должно подтвердить гипотезу аудита; оно должно доказательно подтвердить или опровергнуть её. Пока RT-ALS-01 и независимый HTTP+PG acceptance не пройдены, AUDIT-008/009 остаются open, SaaS data admission NO-GO.

### Gate G1 — исправление Tenant isolation (будущая отдельная owner authorization)
- Canonical awaited request boundary.
- Fail-closed tenant Store contract с явным separation privileged control-plane.
- v1 key-bound context.
- Public mapped routes и background workers.
- Tenant/membership/mapping/generation epoch fencing.
- Regression tests и CI isolation release gate.

**Важно:** это будущий implementation scope, не текущее разрешение CORE.

### Gate G2 — production topology и data safety
- Утвердить production DB driver/topology.
- TAC deployment/bootstrap documentation.
- Проверить public webhook mapping.
- Legacy default data inventory и migration decision.
- Backup/restore drill.
- Не выполнять migration/DB changes до отдельного approval.

### Gate G3 — authenticated customer journey
- Утвердить signup/activation model.
- Login → Workspace resolution → first useful action.
- UI-002 acceptance и далее отдельные UI accessibility tasks.
- E2E на живом browser и точном SHA.

### Gate G4 — monetization readiness
- Entitlement gates подключены к mutation routes.
- AI Credits lifecycle подключён и ledger reconciles.
- Platform subscription payments либо явно отложены owner decision.
- Не придумывать тарифные лимиты, overage и поведение при исчерпании AI credits.

### Gate G5 — operational/legal release
- Restore drill, monitoring/alerts, TLS/runbooks.
- SBOM, LICENSE/IP decision, dependency provenance.
- 152-ФЗ/54-ФЗ legal assessment and implementation.
- Owner release acceptance и перечень ограничений запуска.

**Финальный READY:** только после всех обязательных для выбранной модели запуска gates и независимого evidence review. Исправление одного P0 не переводит весь продукт в READY или READY WITH CONDITIONS автоматически.

---

## 5. Решения владельца: принятые, открытые и запрещённые к автоматическому выбору

### 5.1 Действующие решения и ограничения

| Решение | Статус | Как применять |
|---|---|---|
| `main` — единственная продуктовая база; `Coordination` — отдельная координационная ветка | Принято | Не merge/rebase Coordination в main |
| CORE сейчас только read-only P0-TI-00; paper-only PostgreSQL fixture plan | Принято 2026-12-27 | Никакого code/test/CI/config/SQL/DB/branch/PR work от CORE |
| DESIGN разрешён UI-002 в `design/UI-002-skip-link-focus`, один PR #137, без merge/deploy | Принято 2026-12-27 | Продолжать только в существующем UI-002 scope |
| UI-003 только диагностика | Принято | Без implementation |
| AUDIT-008/009 — NO-GO для допуска реальных клиентских данных до независимого HTTP + PG acceptance | Обязательный gate | Не снимать по статическому анализу/CI |
| Storage owner decisions: single active app instance; region `rf`; DR economy | Принято в OSD-001..005 | Не додумывать RPO/RTO, retention, provider, capacity |
| Внешние approvals / Data Owner mappings / TC-W4-001 / TAC/TM | Отдельные gates | Не выполнять без signed approvals и отдельной authorization |

### 5.2 Вопросы, которые нельзя решить по умолчанию

| ID | Вопрос | Статус |
|---|---|---|
| OD-LR-01 | Self-serve signup или operator-approved activation; точный customer journey | Требует подтверждения владельца; текущая операторская модель не должна обходиться агентом |
| OD-LR-02 | Production PG-only policy и окончательные storage/deployment constraints | Proposal; сверить с OSD и утвердить |
| OD-LR-03 | SaaS platform billing: собственная ЮKassa интеграция или иной провайдер | Не решено; Lago/AGPL не выбирать без legal review |
| OD-LR-04 | Дальнейшая судьба данных в `default` после инвентаризации | Не решено; смешанные/неоднозначные записи не назначать Tenant автоматически |
| OD-LR-05 | 152-ФЗ/54-ФЗ implementation details, provider, fiscal receipt flow | RF region direction exists; legal implementation not approved |
| OD-LR-06 | License/IP policy and AI contributor rights | Не решено; LICENSE не добавлять без решения владельца |
| OD-LR-07 | Поведение при исчерпании AI Credits/overage/handoff | Не утверждать техническим заданием; требуется сверка с ранее согласованной продуктовой моделью и явное решение |
| OD-LR-08 | Допустимость ограниченного однотенантного пилота | По текущему owner decision реальные клиентские данные не допускаются до независимой HTTP + PG acceptance; исключение не утверждено |

Предложения внешней roadmap (PG-only, собственный billing на ЮKassa, РФ-хостинг, proprietary license, no pilot) не превращаются в принятые решения только потому, что указаны как recommended defaults.

---

## 6. Рекомендации по компонентам из первого аудита

| Область | Кандидаты | Решение сейчас |
|---|---|---|
| AI gateway | LiteLLM / Portkey | Сравнить; не заменять собственные AI Credits/business rules |
| LLM tracing | Langfuse | Кандидат; проверить data locality, license и operational fit |
| PostgreSQL backup | pgBackRest / WAL-G | Кандидаты; сначала проверить текущую backup/PITR схему и провести restore drill |
| Queue | pg-boss | Не launch blocker без evidence о проблемах текущих workers |
| Error monitoring | GlitchTip / Prometheus stack | Кандидаты после observability inventory |
| Product core | CRM, Booking, Leads, Web Widget, Avito/Messenger adapters | Сохранять; аудит не даёт оснований для rewrite |
| Transactional Outbox / entitlement projection | Existing project mechanisms | Сохранять и проверять контракты; не считать наличие механизмов proof of route-level enforcement |

OSS-лицензии в аудитах не прошли полный независимый version/subdirectory review. Нельзя объявлять MIT/Apache/AGPL статус кандидата подтверждённым без проверки exact package/repository/version.

---

## 7. Назначения CORE и DESIGN — текущий разрешённый scope

### CORE — P0-TI-00 read-only continuation
- Пройти обязательный Coordination gate и зафиксировать fresh live SHA.
- Принять текущий `main@bf9391cc...`; предыдущий P0 source baseline `a3126226...` имеет тот же product-code tree (между ними добавлены только два audit archive файла), но в handoff записать оба SHA и compare.
- Завершить AST-STORE-01 в доступной controlled checkout/compiler environment. Если checkout/TypeChecker недоступны — BLOCKED с точной причиной.
- Не выполнять RT-ALS-01 runtime/test/DB сценарии без отдельного owner approval; подготовить только методику и список точных permissions, которые нужны.
- Обновить уникальный handoff в `docs/coordination/handoffs/inbox/`.
- **Запрещено:** product code, tests, CI, config, SQL/DDL, DB create/connect, fixtures/tests execution, implementation branch, PR, migration, deployment, billing/TM/TAC scope.

### DESIGN — UI-002 / PR #137 acceptance
- Пройти обязательный Coordination gate; перепроверить live `main`, `Coordination`, PR #137 и branch HEAD.
- Текущий PR #137 HEAD при актуализации: `400b05fc196badbc473d77c95d5341b6069433db`; ранее зафиксированный browser BLOCKED handoff относится к более раннему SHA `0e71e004...` и не является acceptance этого HEAD.
- Проверить diff scope: только UI-002, без UI-003/backend/API/DB/infra изменений.
- Выполнить browser acceptance на точном текущем PR HEAD, если среда доступна; зафиксировать npm/build/e2e:shell, клавиатурные сценарии, темы, viewport, reduced motion, console, screenshots/traces.
- При отсутствии checkout/browser — BLOCKED/NOT RUN; не выдавать CI success за browser acceptance.
- Допускается только UI-002 scope в существующей ветке/PR #137. Один PR; без нового PR, merge и deployment. UI-003 остаётся диагностикой.
- Если требуется изменение вне согласованного UI-002 scope — остановиться и запросить отдельное решение владельца.

---

## 8. Формат дальнейшего ведения реестра

1. Этот файл — единая сводка launch readiness и зависимостей. Не создавать новые dated copies при каждом обновлении; обновлять этот living document.
2. Каждый агент создаёт уникальный handoff в `docs/coordination/handoffs/inbox/`, а не редактирует этот общий реестр.
3. Координатор обновляет статусы только по проверенному handoff/PR/CI evidence и точному SHA.
4. Любое изменение main/Coordination/PR HEAD требует fresh preflight; старые PASS не переносятся.
5. Для каждого закрытия указывать exact SHA, run ID, тест/сценарий, artifact path и независимый review.
6. Не маркировать задачу FIXED/VERIFIED только по изменению кода или наличию теста.
7. READY — решение о продуктовой готовности, принимается владельцем после полного evidence package, не агентом автоматически.

---

## 9. Источники и ссылки

- [Owner decision — CORE / DESIGN next actions](OWNER_DECISION_CORE_DESIGN_NEXT_ACTIONS_20261227.md)
- [Mandatory agent gate](AGENT_MANDATORY_GATE.md)
- [Master development roadmap](MASTER_DEVELOPMENT_ROADMAP.md)
- [Project next steps](PROJECT_NEXT_STEPS.md)
- [Current live branch registry](LIVE_BRANCH_REGISTRY.md)
- [CORE P0-TI-00 BLOCKED handoff](handoffs/inbox/CORE-P0-TI-00-BLOCKED-READONLY-HANDOFF-20261227.md)
- [CORE AST partial report](handoffs/inbox/CORE-P0-TI-00-AST-STORE-01-PARTIAL-REPORT-20261227.md)
- [CORE AST partial machine register](handoffs/inbox/CORE-P0-TI-00-AST-STORE-01-PARTIAL-REGISTER-20261227.json)
- [DESIGN UI-002 browser acceptance retry](handoffs/inbox/DESIGN-UI-002-BROWSER-ACCEPTANCE-RETRY-20261227.md)
- [PR #136 — audit only, do not merge without owner review](https://github.com/avsuglobov/Var3-Qwen/pull/136)
- [PR #137 — UI-002, open/not merged](https://github.com/avsuglobov/Var3-Qwen/pull/137)


---

## Coordinator refresh — CORE R4 / DESIGN UI-002 review — 2026-12-27

**Verified live refs before this documentation update:** `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`; `Coordination@c67e2dfa7adc4f248f54baa25785ce2abed05ed7`; PR #137 remains OPEN / NOT MERGED at `400b05fc196badbc473d77c95d5341b6069433db`.

### CORE — P0-TI-00 / AST completion R4

Source: [CORE-P0-TI-00-AST-COMPLETION-20261227-R4.md](handoffs/inbox/CORE-P0-TI-00-AST-COMPLETION-20261227-R4.md).

- Status remains **PARTIAL / BLOCKED**. This handoff is a source/manual inventory, not completed AST evidence.
- Revalidated inventory: 127 API routes; 660 JS/TS files; 153 Store-analysis candidate files; six source-level chain summaries and ten priority worker/service candidates.
- AST-confirmed Store callsites: **0**; complete TypeScript Program + TypeChecker call graph was not produced.
- CORE reports that its execution environment lacked a repository checkout and network access to GitHub; available global TypeScript was 5.8.3 rather than the repository-required 5.9.3. The agent did not represent manual search as AST proof.
- RT-ALS-01, module-identity runtime trace, PostgreSQL fixture execution and DB access remain NOT RUN / NOT AUTHORIZED. The written fixture plan remains paper-only.
- Next bounded step: provide a controlled, exact repository checkout and TypeScript 5.9.3 environment for static AST work. This does not authorize runtime, DB, product-code, test, CI, config, SQL/DDL, branch or PR changes.
- AUDIT-008/009 remain OPEN; customer-data admission remains NO-GO pending independent HTTP + PostgreSQL acceptance.

### DESIGN — UI-002 / PR #137

Source: [DESIGN-UI-002-PR137-SCOPE-AND-ACCEPTANCE-REVIEW-20261227.md](handoffs/inbox/DESIGN-UI-002-PR137-SCOPE-AND-ACCEPTANCE-REVIEW-20261227.md).

- Exact PR HEAD reviewed: `400b05fc196badbc473d77c95d5341b6069433db`; PR remains OPEN / NOT MERGED.
- UI-002 keyboard matrix: **48/48 automated assertions PASS** in CI (light/dark × three viewports × two reduced-motion settings × four checks). This is not manual acceptance or owner acceptance.
- Full `npm run e2e:shell`: **FAIL**. Three separate failures remain: Cyrillic font-face loaded-face assertion; combined `/team` redirect/page assertion; command-palette search result timeout at `web/e2e/shell.check.mjs:309`. Root causes are not conclusively established by available evidence; do not infer them.
- CI run `52108240422`: shell step failed, causing security R4/R4b/R5 steps in the same job to be SKIPPED. This is a material security-gate orchestration defect introduced by coupling shell E2E to the sequential job.
- `.github/workflows/ci.yml` broadens push trigger to all branches and adds the shell step before security tests. `.github/workflows/ui-audit.yml` adds a push-conditioned step although the workflow has no push trigger, making that step unreachable for its configured events.
- Workflow changes were not part of the owner-approved two-file UI-002 scope. They remain **OUT OF SCOPE / REQUIRE OWNER-COORDINATOR DECISION**. No agent is authorized to modify them under this review.
- Do not mark the entire Shell suite, UI-002 workstream, or PR as accepted. Do not merge PR #137.

### Coordinator disposition

1. CORE: next work is static AST analysis only after a controlled checkout/compiler environment is provided; any runtime/DB test requires separate explicit owner approval.
2. DESIGN: no additional UI implementation is authorized. First prepare a narrowly scoped proposal for decoupling shell acceptance from security R4/R4b/R5 and explain the intended workflow event topology. Do not edit workflow files until separately approved.
3. Font, `/team`, and search defects are separate follow-ups outside UI-002; diagnostic/fix work requires separate scope approval.
4. This refresh records handoff receipt and evidence status only. It does not accept implementation, approve workflow changes, authorize code changes, or lift any release gate.


---

## Coordinator refresh — CORE R5 / DESIGN CI orchestration review — 2026-12-27

**Live verification:** `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`. PR #137 is **OPEN / NOT MERGED**; live PR metadata reports head `400b05fc196badbc473d77c95d5341b6069433db`, base ref `main`, and 4 changed files. The PR description still contains older baseline/source SHAs (`a3126226...` / `0e71e004...`), so its descriptive metadata is stale relative to the live PR head. No merge or product change was made by the coordinator.

### CORE — P0-TI-00 / AST completion R5

Source: [CORE R5 blocked environment handoff](handoffs/inbox/CORE-P0-TI-00-AST-COMPLETION-20261227-R5.md).

- Handoff received and verified on Coordination; final status **BLOCKED**.
- Exact intended product analysis baseline: `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`.
- Environment: Node `v22.16.0`, npm `10.9.2`, available TypeScript `5.8.3`; repository lockfile requires TypeScript `5.9.3`. No controlled repository checkout; GitHub DNS/package access unavailable in agent environment.
- TypeScript Program / TypeChecker: **NOT RUN**; source files parsed: **0**; AST Store callsites: **UNKNOWN / NOT MEASURED**; call graph and unresolved-edge inventory: **NOT BUILT**.
- R5 is an honest environment-blocked handoff, not AST completion. It does not close or downgrade AUDIT-008 / AUDIT-009. Both remain OPEN / CRITICAL; customer-data admission remains **NO-GO**.
- Resume prerequisites: controlled clean detached checkout of exact main SHA; lockfile dependencies including TypeScript 5.9.3; recorded compatible Node/npm; clarify whether diverged CORE preparation branch is comparison-only or an additional analysis target. Static AST only; runtime/HTTP/DB/fixtures remain separately approval-gated.

### DESIGN — PR #137 CI orchestration review

Source: [DESIGN PR137 CI workflow orchestration review](handoffs/inbox/DESIGN-PR137-CI-WORKFLOW-ORCHESTRATION-REVIEW-20261227.md).

- Handoff received and verified; status **PARTIAL**. Workflow topology and skipped security steps are evidenced; current branch-protection / required-check configuration could not be verified through the available connector.
- CI run `52108240422`: Shell E2E **FAILURE**; security R4, R4b and R5 **SKIPPED**; cleanup succeeded. Quality/tests and PostgreSQL 16/17 projection jobs succeeded. This is a confirmed security-check orchestration defect.
- `.github/workflows/ci.yml` broadens push trigger from `main` to all branches and inserts Shell E2E before R4/R4b/R5 in the same sequential job. A Shell failure therefore suppresses those later security steps under the default `success()` condition.
- `.github/workflows/ui-audit.yml` has no push trigger, so its added push-only Shell step is unreachable under the declared events.
- Preferred proposal: separate independent `ui-shell-e2e` and `security-e2e` jobs with no dependency between them; retain fail-closed security setup/tests; restore push trigger to main while retaining pull_request to main. This is a proposal only, not authorization to edit workflows.
- UI-002 keyboard matrix remains 48/48 PASS, but full Shell E2E is FAIL and manual browser acceptance is NOT RUN. PR #137 remains OPEN / NOT MERGED.
- Workflow changes remain outside the approved UI-002 scope. No workflow fix, branch-protection change, PR edit, merge or deployment is authorized by this review.

### Coordinator disposition

1. CORE R5 accepted as a truthful blocked handoff, not as P0-TI-00 completion. Static AST cannot proceed until the controlled checkout/compiler prerequisites are available.
2. DESIGN review accepted as a diagnostic/proposal handoff only. The recommended orchestration is independent jobs; implementation requires a separate owner decision.
3. AUDIT-008/009 remain critical blockers. PR #137 remains unmerged and must not be treated as accepted.
4. Only coordination documentation is updated. No source, test, workflow, config, SQL/DDL, DB, migration, branch, PR, merge or deployment changes were made by the coordinator.


---

## Coordinator refresh — CORE R6 / DESIGN PR137 remediation plan — 2026-12-27

**Live verification:** `main@bf9391cc7f2c772fd0f2587098a0793fb3f18394`; PR #137 is **OPEN / NOT MERGED**, live head `400b05fc196badbc473d77c95d5341b6069433db`, base ref `main`, base SHA `a31262264c97db5b0fa04ea3b80563a5a239b660`, 4 changed files. Latest available Actions runs for this exact PR HEAD remain: CI `52108240422` FAILURE, UI audit `52108240437` SUCCESS, migrations PG16/PG17 `52108240403` SUCCESS; push CI `52108234358` FAILURE. No newer run for this exact SHA was present in the latest 20 runs listing.

### CORE — P0-TI-00 / AST completion R6

- Expected handoff `CORE-P0-TI-00-AST-COMPLETION-20261227-R6.md` was **not found** in `docs/coordination/handoffs/inbox/` on the live `Coordination` branch. The inbox currently contains R4, R5, and the DESIGN remediation plan; no R6 file is present.
- Therefore R6 execution cannot be credited. Latest verified CORE evidence remains R5: BLOCKED; TypeScript Program / TypeChecker NOT RUN; source files parsed 0; AST Store callsites UNKNOWN / NOT MEASURED; no complete call graph.
- AUDIT-008/009 remain OPEN / CRITICAL; customer-data admission remains **NO-GO**. No static AST completion or runtime/HTTP/PostgreSQL acceptance is claimed.
- Next action: obtain/publish the actual R6 handoff or report the exact execution blocker. Controlled checkout/compiler prerequisites remain mandatory. Runtime/DB/fixture work requires separate explicit owner approval.

### DESIGN — PR #137 CI orchestration remediation plan

Source: [DESIGN-PR137-CI-ORCHESTRATION-REMEDIATION-PLAN-20261227.md](handoffs/inbox/DESIGN-PR137-CI-ORCHESTRATION-REMEDIATION-PLAN-20261227.md).

- Handoff is present on `Coordination`; status **PARTIAL / PROPOSAL ONLY**. It rechecks live PR #137 HEAD `400b05fc196badbc473d77c95d5341b6069433db` and main HEAD `bf9391cc7f2c772fd0f2587098a0793fb3f18394`.
- Confirmed PR/main history is diverged: PR branch ahead 12 / behind 2, merge base `a31262264c97db5b0fa04ea3b80563a5a239b660`. PR description still carries stale earlier HEAD/base details; rely on live PR metadata, not its static description.
- CI run `52108240422`: Shell E2E FAILURE; R4/R4b/R5 SKIPPED; TAC cleanup SUCCESS. Quality/tests and W-4 projection PG16/PG17 jobs SUCCESS. UI audit and migration workflows succeeded in their separate runs.
- Proposed minimum remediation: independent `security-e2e` and `ui-shell-e2e` jobs in `.github/workflows/ci.yml`, with no dependency edge; retain fail-closed security setup; restore push trigger to main while retaining pull_request to main; remove unreachable push-only Shell step from `ui-audit.yml`. UI job must own its own runtime/test environment and ephemeral test keyring if required.
- DESIGN explicitly recommends not expanding PR #137 with workflow remediation. Any implementation should be a separately scoped task from current live main after owner approval. No workflow patch, PR edit, branch update, CI rerun, branch-protection change, merge, or deployment was performed or authorized by this handoff.
- Required-check / branch-protection configuration remains unverified. Do not treat the proposal as acceptance or as proof that security checks are configured as required checks.

### Coordinator disposition

1. CORE R6 is **MISSING / NOT VERIFIED**. Keep CORE P0-TI-00 blocked; do not close AUDIT-008/009.
2. DESIGN remediation plan is accepted as a useful diagnostic proposal only; implementation requires a separate owner decision.
3. PR #137 remains OPEN / NOT MERGED. UI-002 acceptance remains incomplete: full Shell E2E fails and manual browser acceptance is not evidenced. Workflow changes remain outside the originally approved two-file UI-002 scope.
4. No product code, tests, workflows, configuration, SQL/DDL, DB, migration, branch, PR, merge or deployment changes were made by the coordinator. This refresh updates coordination documentation only.

---
## Branch and PR execution snapshot — 2026-12-30

Этот статус относится к веткам и PR, а не заменяет общие SaaS release gates. Текущие refs: LIVE_BRANCH_REGISTRY.md.

- CORE #172, HEAD d7923f07efae9d34ff782cc299849800274b5af9: UI audit, W-4 PG16/17, W-0.1 migrations PG16/17, CI и CORE hosted — SUCCESS.
- DESIGN #168, HEAD 3a5be3849607860af8c29e39262b302dd33a329f: migrations SUCCESS; CORE hosted FAILURE; CI завершился FAILURE на shell regressions (AppSerif Cyrillic, skip-link, focus-ring color, /team redirect, Ctrl+K timeout); CORE hosted FAILURE из-за отсутствующего provisioning helper; UI-002 12/12 passed, evidence 24 files uploaded. UI audit run 52667794995 остаётся IN_PROGRESS. UI-002 evidence artifact и human accessibility review не подтверждены.
- PR #167 и #171 закрыты без merge после консолидации изменений в #168 и #172; исходные branch refs отсутствуют в текущем inventory.
- main HEAD c15ca8b6ab5675f7aba7fd9c8c42bfd10a545c48.

Эти результаты не отменяют независимые SaaS readiness gates, AUDIT-008/009, customer-data NO-GO, manual acceptance или owner approvals. Не переносить PASS между ветками и SHA.

---

## Coordinator refresh — 2026-12-30 after PR #168 merge

Проверено через GitHub API непосредственно перед этим обновлением.

- `main@b93751331bd12a7b7e32db38946447afdaf5383e`; PR #168 CLOSED / MERGED в этот merge commit.
- PR #172 CLOSED / MERGED в `2b4f353168c288c4a045cbc4c2119d3a9000ec23`.
- PR #167 и #171 CLOSED / NOT MERGED; их изменения консолидированы в #168 и #172. Не использовать как активные targets.
- Branch search не находит refs `design/DESIGN-FINDING2-WS-PAY-20261229` и `core/CORE-FIX-POSTGRES-PROVISIONING-20261230`: считать merged task branches удалёнными/отсутствующими; не пересоздавать.
- Exact pre-merge DESIGN HEAD `6c6fe083...`: CI #52693437338 SUCCESS (16/16 jobs, включая PG16/PG17 suites); UI audit #52693437386 SUCCESS на PG16/PG17. В отчётах UI audit остаются accessibility follow-up findings: PG16 31 critical / 16 important snapshots; PG17 31 critical / 15 important snapshots.
- На merge commit `b937513...` post-merge CI #52697274406 и CORE hosted #52697274530 были IN_PROGRESS при проверке. PASS не заявлять до завершения.
- `Coordination` остаётся доступной веткой; этот refresh касается только координационной документации. Перед новой реализацией обязателен fresh preflight live refs/SHAs/PR/CI. Новая ветка или PR этим обновлением не разрешены.


---

## Current launch gate override — 2026-12-30

- Engineering CI / PostgreSQL suites: PASS on exact main SHA `b93751331bd12a7b7e32db38946447afdaf5383e`.
- Real-HTTP Tenant acceptance: PASS, PG16 72/72 and PG17 72/72.
- AST evidence: scanner SUCCESS; 220 unresolved calls remain to classify; independent Store/worker/API v1 coverage review pending.
- AUDIT-008/009: OPEN pending independent external review; do not mark CLOSED.
- Customer-data admission / SaaS launch: NO-GO pending accepted independent review and explicit owner decision.
- Accessibility, Data Owner/TAC/TM, Storage durability and production resilience gates remain separate and outstanding.


## Independent Tenant isolation review — 2026-12-30 (supersedes earlier review status)

External review result: **PARTIAL**. Real-HTTP Tenant acceptance remains PASS (72/72 on PG16 and PG17), but AUDIT-008/009 remain OPEN and customer-data admission remains NO-GO.

The AST artifact is now downloaded and available to the coordinator: workflow run #52697274530, artifact `core-ast-b93751331bd12a7b7e32db38946447afdaf5383e`, artifact ID `18218926717`, 921,148 bytes. It contains summary, call/import graphs, route-store reachability, source inventory, Store callsites and Store factories. Summary: 610 source files, 3,276 imports, 0 unresolved imports, 44,740 calls, 220 unresolved calls, 362 Store callsites, 416 Store factory calls, 180 route roots, 53 routes reaching Store; diagnostics=0.

Initial coordinator triage: 160/220 unresolved edges originate in tests and 60/220 in non-test source. Non-test edges include production modules/routes adjacent to tenant-sensitive boundaries, including `lib/server/api-keys.ts`, `lib/server/search/index.ts`, `lib/server/storage/postgres.ts`, AI provider/mail/Telegram paths, workspace routes/switch, payment webhook and SaaS product-block route. This is preliminary file-level triage, not a completed semantic classification; do not dismiss unresolved edges wholesale.

External review flags remaining acceptance gaps for workers/schedulers, AI knowledge isolation, CRM triggers, outbound event consumers, public routes, API-level cross-tenant search and non-Postgres driver fallback. These are unverified paths, not proven vulnerabilities.

### Updated next actions
1. Coordinator/engineering: classify all 60 non-test unresolved edges first, then remaining 160 test edges; link each to source/callsite and record whether tenant-sensitive, dynamically imported, callback/injected dependency, framework/library or analyzer limitation.
2. Add adversarial acceptance for worker context switching, AI knowledge isolation, CRM trigger boundaries and outbound event delivery; include public routes and API search where relevant.
3. Reassess AUDIT-008/009 only after evidence is attached and independently reviewed. Customer-data admission remains NO-GO until explicit owner decision.


## Tenant isolation remediation branch — 2026-12-30

- **Work branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` (created directly from `main` at `b93751331bd12a7b7e32db38946447afdaf5383e`; initial branch HEAD verified at that SHA).
- **GitHub task:** [Issue #174 — Tenant isolation regression suite for F-01/F-02/F-03](https://github.com/avsuglobov/Var3-Qwen/issues/174).
- **Scope:** fix confirmed findings F-01 (worker lifecycle fence), F-02 (File/SQLite storage boundary / fail-closed Tenant runtime), and F-03 (public Widget AI usage attribution), with mandatory production-level regression tests. Also add adversarial coverage for public routes, API search, asynchronous outbound delivery, CRM/STT boundaries, and concurrent/restarted worker execution where supported by the real harness.
- **Required evidence:** deterministic tests against production code and PostgreSQL/HTTP boundaries; run relevant unit/type/lint checks and PG16/PG17 acceptance; record exact commit SHA, CI run URLs, test results, and remaining gaps. No mock may bypass the authorization boundary.
- **Guardrails:** work only in the named branch; no additional branch/PR, no force-push, no merge, and no changes to `main`. Do not mark AUDIT-008/009 resolved and do not lift customer-data admission NO-GO until fixes and independent evidence are reviewed.
- **Execution status:** task published in Issue #174 and GitHub Copilot was explicitly pinged; implementation/CI completion is **not yet verified**. Branch was still at its base SHA when last checked.
