# Var3-Qwen — SaaS Launch Roadmap

> **Live coordinator update — 2026-12-28 (supersedes stale PR #164 / main snapshot below).**
>
> - `main` now points to merge commit `e626c4845b54188b74ac89c91877cdb758bfb21a` (PR #165 merged 2026-12-28 07:36:54Z).
> - PR [#164](https://github.com/avsuglobov/Var3-Qwen/pull/164) is CLOSED / MERGED into `core/P0-tenant-isolation-preparation` at `1bc6d24a30537ae308f4d61e83e52c72bbafac58`; PR [#165](https://github.com/avsuglobov/Var3-Qwen/pull/165) then integrated that branch into `main`. Do not describe #164 as open or pending.
> - On integration SHA `1bc6d24a30537ae308f4d61e83e52c72bbafac58`, CORE hosted E2E run [52246874705](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52246874705) and CI run [52246874732](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52246874732) both completed successfully. Hosted E2E jobs PASS: Tenant acceptance PG16/PG17, real-HTTP Tenant acceptance PG16/PG17, TypeScript Compiler API AST/call graph, typecheck/lint/colors/production build, and required CORE gate. CI jobs PASS: security R4/R4b/R5, quality/tests/eval/build, W-4 entitlement PG16/PG17.
> - Hosted evidence artifacts are present and unexpired: `tenant-http-pg16`, `tenant-http-pg17`, `tenant-vitest-pg16`, `tenant-vitest-pg17`, and `core-ast` (all tied to the integration SHA above).
> - PR #137 remains OPEN / NOT MERGED in the latest PR search result. Its exact current head, full diff, dedicated browser acceptance, and scope still require a fresh live review; do not infer acceptance from older CI.
> - This closes the previously pending hosted workflow verification for the integrated CORE change; it does **not** close every Tenant/SaaS admission requirement or authorize customer data, route admission, production deployment, or further merges.
> - The older baseline and PR status in Section 3 and the old PR #164 action in Section 7 are historical snapshots; use this update and fresh live refs as authoritative.


**Версия:** 1.0  
**Дата актуализации:** 2026-12-28  
**Ветка:** `Coordination`  
**Статус:** рабочий план подготовки к ограниченному production-запуску; не является разрешением на реализацию, merge, включение SaaS-доступа или deployment.

## 1. Цель и границы

Документ описывает путь от текущего состояния репозитория до контролируемого запуска Var3-Qwen как коммерческой AI SaaS-платформы для России и СНГ.

Целевая модель, ранее согласованная владельцем:
- общая SaaS-инфраструктура с изоляцией организаций (Tenant) и их рабочих пространств (Workspace);
- коммерческая модель: подписка и учёт дополнительного AI-потребления;
- тарифные уровни и гибкие квоты;
- настройка через визуальный конструктор, API, расширения и скрипты;
- сначала собственные модули; архитектурная готовность к будущим сторонним расширениям без преждевременного открытия marketplace.

Этот документ дополняет, а не заменяет:
- [MASTER_DEVELOPMENT_ROADMAP.md](MASTER_DEVELOPMENT_ROADMAP.md) — полную карту продуктовых доменов и архитектурных этапов;
- [SAAS_LAUNCH_READINESS_REGISTER.md](SAAS_LAUNCH_READINESS_REGISTER.md) — реестр фактических launch blockers и доказательств;
- [PROJECT_NEXT_STEPS.md](PROJECT_NEXT_STEPS.md) — ближайшую очередь действий;
- [BLOCKERS.md](BLOCKERS.md), [DECISIONS.md](DECISIONS.md), [INTEGRATION_CONTRACTS.md](INTEGRATION_CONTRACTS.md) — зависимости, решения и контракты.

При расхождении статусов приоритет имеют свежие live GitHub refs, проверенные handoffs и evidence на точном SHA, а не старые текстовые срезы.

## 2. Правила управления запуском

1. `main` — единственная база актуального продуктового кода; `Coordination` — план, решения, handoffs и блокировки.
2. CORE, DESIGN, QA и SECURITY — роли, а не постоянные продуктовые ветки.
3. Реализация выполняется только в отдельной короткоживущей task branch от проверенного live `main`, по отдельному заданию с ограниченным scope.
4. Один Task ID = одна ограниченная задача = одна task branch = один PR.
5. Зелёный CI, наличие кода или аналитический документ сами по себе не закрывают gate. Нужны воспроизводимые acceptance evidence, exact SHA и независимая проверка.
6. Неизвестное маркируется `UNKNOWN`, непроведённое — `NOT RUN`, заблокированное — `BLOCKED`. Не заменять их предположениями.
7. Никаких merge, production deployment, клиентских данных, включения SaaS-маршрутов, реальных платежей, миграций/DDL на shared или production среде без отдельного разрешения владельца.
8. Не менять secrets, environments, branch protection, rulesets, provider settings и инфраструктуру без отдельного разрешения.
9. Юридическое соответствие 152-ФЗ/54-ФЗ не заявлять до отдельной документированной юридической и технической проверки применимости и фактического выполнения требований.
10. Ни один этап не переходит автоматически в следующий: Coordinator готовит evidence-based рекомендацию, владелец принимает Go/No-Go.

## 3. Снимок исходного состояния на 2026-12-28

Проверенные live refs:
- `main`: `bf9391cc7f2c772fd0f2587098a0793fb3f18394`.
- `Coordination` на момент подготовки документа: `defce76e1f7ed4310c5691b613d472a7fa48cfd0`.

Текущие PR, которые нельзя считать принятыми только по наличию PR:
- [PR #137 — DESIGN UI-002](https://github.com/avsuglobov/Var3-Qwen/pull/137): OPEN / NOT MERGED; live head на момент проверки `a38c296df54d87ca5875c4a78aeafc0d9b403a38`; live metadata сообщает 19 changed files и 56 commits. Описание PR содержит устаревшие сведения о baseline и первоначальном двухфайловом scope. Требуются повторный diff/scope review и актуальные browser acceptance evidence; не merge.
- [PR #164 — CORE hosted Tenant acceptance workflow patch](https://github.com/avsuglobov/Var3-Qwen/pull/164): OPEN / NOT MERGED; base `core/P0-tenant-isolation-preparation`, head `aed46549fd7f37cb64158f6f56dd5e623c1b081e`; один workflow file изменён. Требуется завершение CI и после возможного merge — доказательство фактического запуска workflow и PASS PostgreSQL 16/17 HTTP acceptance. Пока не считать XB-1 закрытым.
- PR #136 — независимый аудит — остаётся предметом owner review; не трактовать его как разрешение на merge.

Критические ограничения, сохраняющиеся до новых доказательств:
- AUDIT-008 / AUDIT-009 и SaaS customer-data admission: NO-GO до системного исправления и независимой реальной HTTP + PostgreSQL acceptance на точном SHA.
- Tenant/Workspace identity mappings и Data Owner package `TC-0201…TC-0205` требуют подтверждения и crosswalk.
- Route-specific admission и `TC-W4-001` не разрешены до необходимых approvals.
- Runtime, DB, fixture и destructive UI checks требуют своих безопасных сред и отдельных разрешений.
- Полная authenticated browser acceptance продукта не подтверждена.
- Storage durability, restore/DR и RF residency требуют дополнительных технических и владельческих подтверждений.

## 4. Этапы до запуска

### L0. Завершение текущей стабилизации и проверок

**Цель:** установить воспроизводимую техническую базу, не перенося старые результаты на новые коммиты.

Работы:
- завершить текущие CORE и DESIGN проверки на точных актуальных HEAD;
- разобраться со всеми failed/skipped/cancelled jobs, включая причины пропуска security checks;
- повторно проверить scope каждого открытого PR относительно owner approval;
- закрыть или явно зафиксировать блокеры TypeScript AST / runtime / HTTP / PostgreSQL / browser acceptance;
- проверить, что обязательные workflows реально запускаются на целевых событиях и не обходятся;
- сохранить логи, artifacts, run IDs, commit SHAs и handoffs в Coordination.

**Gate L0 — PASS только если:**
- каждый критичный workflow завершился PASS на exact SHA;
- нет необъяснённых skipped обязательных security/acceptance jobs;
- scope PR соответствует разрешённой задаче;
- все открытые findings имеют owner, следующий шаг и доказательство либо явный BLOCKED;
- Coordinator подтвердил статус по live GitHub данным.

**Выход:** подтверждённый baseline для системных SaaS-работ. Это ещё не разрешение на клиентские данные.

### L1. Tenant / Workspace identity, isolation и authorization

**Цель:** доказать, что запрос, фоновые процессы и хранилища всегда работают в правильном tenant/workspace контексте.

Работы:
- получить одобренные Tenant/Workspace идентификаторы и mapping package;
- проверить Data Owner package `TC-0201…TC-0205` и ролевой crosswalk;
- завершить AST-backed inventory всех Store/repository consumers и установить реальные request-boundary/module identity свойства;
- устранить подтверждённые причины AUDIT-008/009 в рамках отдельных одобренных задач;
- проверить server-derived Tenant/Workspace scope для API, DB, storage/blobs, search, exports, AI context и async workers;
- проверить membership, RBAC/atomic permissions, own/team/org scopes, session expiry/revocation и race/replay;
- провести независимые cross-Tenant и cross-Workspace negative tests через реальный HTTP слой;
- подтвердить отсутствие обходов через фоновые задачи, повторные запросы и альтернативные маршруты.

**Gate L1 — PASS только если:**
- approved mappings и crosswalk зафиксированы;
- нет межтенантного чтения/записи/поиска/экспорта/AI-контекста;
- HTTP + PostgreSQL acceptance пройдена на PostgreSQL 16 и 17;
- negative tests доказывают отказ доступа, а не только успешные happy paths;
- QA и SECURITY независимо подтвердили результаты на exact SHA;
- AUDIT-008/009 закрыты с доказательствами и review.

**Выход:** рекомендация о допуске синтетических/pre-production Tenant flows. Доступ к реальным клиентским данным остаётся закрытым до отдельного owner approval.

### L2. Storage durability и восстановление

**Цель:** обеспечить предсказуемую сохранность данных и честные ответы API.

Работы:
- довести все mutation paths до правила: success подтверждается только после PostgreSQL COMMIT;
- проверить транзакции, idempotency, concurrency, retries и отсутствие потерянных/дублированных эффектов;
- определить ownership и изоляцию объектов/файлов;
- закрыть blob lifecycle, search/outbox и worker consistency;
- подтвердить резервное копирование, PITR, retention и процедуру restore;
- согласовать RPO/RTO, backup cadence, retention, downtime и DR drill frequency;
- проверить поставщиков и регион RF для primary DB, objects, backups, logs, secrets и ключей.

**Gate L2 — PASS только если:**
- commit-before-success доказан fault-injection и read-after-write тестами;
- restore drill успешно выполнен и документирован;
- параметры DR и хранения утверждены владельцем;
- все копии данных и операционные доступы имеют подтверждённый регион/контроль.

**Выход:** эксплуатационно подтверждённый Storage baseline.

### L3. AI Core, Knowledge и Agents

**Цель:** безопасно предоставлять AI-возможности и корпоративные знания в рамках прав и лимитов организации.

Работы:
- проверить provider/model gateway, контракты ошибок, timeout/retry/cancellation;
- обеспечить изоляцию conversation context и документов по Tenant/Workspace;
- реализовать permission-aware retrieval и проверяемые ссылки на источники;
- проверить ingestion, reindex, deletion и retention;
- проверить agent tools allowlist, scoped permissions, audit logs, human approval для чувствительных действий;
- связать usage metering с Tenant, Workspace, пользователем, моделью и запросом;
- проверить отказ провайдера, повторы, отмену и точность учёта.

**Gate L3 — PASS только если:**
- нет утечки контекста/документов между Tenant;
- запрещённые инструменты недоступны даже при прямом API вызове;
- usage ledger сверяется с фактическими событиями и идемпотентен;
- отказ/повтор провайдера не создаёт неконтролируемых начислений или повторных действий.

### L4. Тарифы, квоты и коммерческая модель

**Цель:** сделать коммерческие ограничения предсказуемыми и проверяемыми до подключения реальных платежей.

Уже зафиксированные направления:
- гибкая конфигурация через `plan_quotas`, без выдумывания числовых значений;
- Starter — максимум 3 пользователя вместе с владельцем;
- общий CRM record limit на организацию, не отдельный лимит на каждый Workspace;
- API: месячный объём и rate limit;
- Storage: общий объём и лимит размера одного файла;
- AI credits привязаны к оплаченному периоду организации; неиспользованные кредиты истекают в конце периода;
- поведение при исчерпании AI-кредитов должно строго соответствовать окончательно подтверждённому решению владельца; не вводить автоматическую блокировку или платный overage по предположению.

Работы:
- зафиксировать тарифную/entitlement matrix и все неизвестные числовые лимиты;
- проверить subscription lifecycle, период, смену тарифа, grace states и cancellation;
- обеспечить append-only usage ledger и сверяемую проекцию баланса;
- проверить двойные события, replay, concurrency и границы периодов;
- подготовить предупреждения и клиентское отображение потребления;
- реальные платежи, provider integration, счета и возвраты — отдельный этап после owner approval, security review и юридической проверки.

**Gate L4 — PASS только если:**
- тарифы и квоты полностью описаны, неизвестные числа не замаскированы;
- расчёт потребления воспроизводим и сверяется с ledger;
- повторные события не создают двойных начислений;
- поведение на границах периода и при исчерпании лимитов утверждено владельцем;
- финансовые операции не активируются без отдельного разрешения.

### L5. UI и клиентские сценарии

**Цель:** обеспечить завершённые и доступные пользовательские пути, не подменяя UI серверной авторизацией.

Сценарии:
- регистрация/вход и восстановление сессии;
- создание организации и Workspace, приглашение пользователей;
- переключение Workspace и управление участниками;
- роли и права;
- основные продуктовые модули и CRM;
- AI chat, модели, документы, знания и агенты;
- тарифы, usage, квоты и ошибки ограничений;
- настройки, API keys, расширения и журнал аудита.

Работы:
- сопоставить реальные UI consumers с API/DTO/permissions;
- закрыть P0/P1 UI flows и empty/loading/error/success states;
- выполнить authenticated browser E2E на approved synthetic identities;
- проверить keyboard, screen reader/accessibility и responsive states;
- подтвердить, что UI не показывает и не вызывает недоступные серверные действия.

**Gate L5 — PASS только если:**
- критические сценарии проходят в браузере на точном SHA;
- есть screenshots/traces и воспроизводимые test reports;
- ручная keyboard/accessibility проверка завершена;
- серверные authorization tests остаются независимыми от UI.

### L6. Кастомизация, API и расширения

**Цель:** обеспечить обещанную тарифную кастомизацию без открытия небезопасного исполнения кода.

Работы:
- определить тарифную feature matrix визуального конструктора;
- реализовать versioned configuration, preview, publish и rollback;
- зафиксировать API/events contracts и quotas;
- определить extension manifest, permissions, compatibility и lifecycle;
- изолировать выполнение скриптов и модулей в sandbox;
- подготовить собственные модули и developer documentation;
- marketplace сторонних разработчиков оставить выключенным до отдельной security/commercial acceptance.

**Gate L6 — PASS только если:**
- конфигурации версионируются и откатываются;
- расширение получает только явно выданные права;
- скрипты не могут обходить Tenant boundary или читать secrets;
- несовместимые версии блокируются безопасно;
- сторонняя публикация и marketplace не активны без отдельного решения.

### L7. Operations, Security, Privacy и Legal readiness

**Цель:** подготовить команду и инфраструктуру к эксплуатации с реальными клиентами.

Работы:
- мониторинг, метрики, трассировка и алерты;
- incident response, escalation, support ownership и rollback runbooks;
- управление секретами, ротация ключей и доступ операторов;
- vulnerability management, threat model и независимый security review;
- data retention/deletion/export и процедуры обращений субъектов данных;
- проверка RF residency для всех данных и копий;
- отдельная юридическая проверка применимости 152-ФЗ, 54-ФЗ, договоров, оферт, обработки персональных данных и платёжных сценариев;
- проверка лицензий и происхождения зависимостей, включая компоненты с неизвестной лицензией/provenance.

**Gate L7 — PASS только если:**
- runbooks реально проверены учениями;
- восстановление и rollback воспроизводимы;
- Security review не содержит открытых критических/высоких рисков без принятого владельцем исключения;
- Legal/Privacy review оформлен документально;
- лицензии/provenance ключевых компонентов проверены;
- операционная поддержка и ответственность назначены.

### L8. Pre-production и ограниченный пилот

**Цель:** пройти полный жизненный цикл на изолированной среде с синтетическими данными и затем на ограниченной пилотной группе только после допуска.

Работы:
- развернуть отдельную pre-production среду с конфигурацией, близкой к production;
- выполнить полный сценарный тест регистрации, Tenant/Workspace, RBAC, CRM, AI, Knowledge, quotas, storage, API и extensions;
- провести нагрузочные, отказные, backup/restore и rollback drills;
- проверить наблюдаемость и support workflow;
- зафиксировать остаточные риски, ограничения пилота и критерии остановки;
- после отдельного owner approval провести ограниченный пилот с согласованными данными и участниками.

**Gate L8 — PASS только если:**
- все критические end-to-end сценарии PASS;
- нет открытых P0/P1 security/data-loss defects;
- нагрузка и восстановление соответствуют утверждённым целям;
- есть план остановки/отката и поддержка пилота;
- владелец отдельно разрешил пилот и определил его границы.

### L9. Production Go / No-Go

**Цель:** принять формальное решение о запуске.

Перед Go:
- L0–L8 имеют подтверждённые evidence и exact SHAs;
- все обязательные PR интегрированы только по отдельному разрешению и прошли post-merge checks;
- нет критических блокеров и необъяснённых skipped checks;
- production infrastructure, backups, secrets, monitoring, alerts и access control проверены;
- тарифы, договоры, privacy/legal тексты и support process утверждены;
- rollback и incident response готовы;
- владелец письменно принимает остаточные риски и разрешает production deployment.

**Решение:** только владелец может установить `GO`. До этого статус — `NO-GO` или `CONDITIONAL` с явно перечисленными условиями.

## 5. Критические зависимости и порядок

Порядок не является линейной очередью для всех задач: документация, UX discovery и контрактное проектирование могут идти параллельно, но production gates имеют жёсткие зависимости.

| Зависимость | Блокирует |
|---|---|
| L0: достоверный baseline и воспроизводимые проверки | Все последующие implementation approvals |
| Approved Tenant/Workspace mappings + Data Owner crosswalk | L1 route admission и authenticated tenant flows |
| Закрытие AUDIT-008/009 + independent HTTP/PG acceptance | Допуск клиентских данных |
| Storage commit-before-success + restore/DR evidence | Надёжная коммерческая эксплуатация |
| Tenant-safe AI context + usage metering | AI features с клиентскими данными и коммерческим учётом |
| Утверждённые тарифы/квоты и exhaustion policy | Коммерческие entitlements и billing |
| Authenticated browser acceptance | Клиентский пилот |
| Security + Legal/Privacy + Operations acceptance | Production Go |
| Отдельное owner approval | Merge, route admission, payments, pilot, deployment |

## 6. Параллельная работа ролей

| Роль | Основная ответственность | Независимая проверка |
|---|---|---|
| CORE | Auth, Tenant/Workspace, API, DB, Storage, AI runtime contracts, quotas backend | QA + SECURITY |
| DESIGN | UI flows, design system, accessibility, API consumer map | QA + CORE contract review |
| AI | Model gateway, context, retrieval, agents, usage metering | CORE + SECURITY + QA |
| QA | Reproducible tests, browser/API/DB acceptance, evidence | Не принимает собственную реализацию единолично |
| SECURITY | Threat model, isolation, secrets, abuse, authorization | Независимый review |
| Coordinator | Приоритеты, зависимости, handoffs, live refs, registers, gate recommendation | Owner принимает Go/No-Go |
| Owner | Product decisions, risk acceptance, approvals, commercial/legal choices | Формальное решение по каждому release gate |

## 7. Что делать после текущей волны

До завершения текущих проверок не открывать широкую реализацию следующих фаз.

Ближайшая очередь координатора:
1. Проверить завершение актуальных CORE/DESIGN workflows и PR на live HEAD.
2. Отдельно разобрать PR #137: актуальный diff, соответствие owner-approved scope, dedicated browser acceptance и решение по PR.
3. Отдельно довести PR #164 до завершения CI; после разрешённого merge проверить запуск hosted workflow и JSON artifacts PostgreSQL 16/17.
4. Получить/сверить CORE handoff по Tenant isolation и доказательства AST/runtime/HTTP/PG; не считать отсутствующие результаты выполненными.
5. Получить approved Data Owner mappings `TC-0201…TC-0205` и role crosswalk.
6. Проверить реальные consumers `GET /api/saas/product-blocks/ai` и используемые response fields.
7. Сформировать узкие implementation tasks для L1 только после устранения blockers и отдельного owner approval.
8. Подготовить отдельные решения владельца по неутверждённым Storage DR параметрам, тарифным числам, AI exhaustion policy и payment scope.

## 8. Owner decisions — не додумывать

Следующие вопросы остаются открытыми, если нет более нового явного решения владельца:
- точные значения RPO/RTO, backup cadence/retention и DR frequency;
- конкретные RF providers/regions для DB, object storage, backups, logs и key management;
- capacity, бюджет и допустимый downtime;
- точные цены, числовые квоты и тарифная матрица сверх уже согласованных ограничений;
- окончательная политика при исчерпании AI-кредитов (исторические ответы содержали неоднозначность; требуется сверка с accepted decision record);
- payment provider, реальные платежи, возвраты и финансовые документы;
- юридические формулировки и применимость 152-ФЗ/54-ФЗ;
- сроки хранения/удаления и operational access policy;
- точные параметры пилота, список участников и допустимый набор данных.

## 9. Формат доказательств и обновления

Для закрытия каждого gate handoff обязан содержать:
- Task ID, роль, branch, base SHA и tested HEAD SHA;
- список изменённых файлов и PR/commit links;
- команды/операции, реально выполненные в CI/hosted environment;
- workflow run IDs, job results, test reports, screenshots/traces и artifacts;
- PostgreSQL version и тип fixture/data (synthetic only, если не утверждено иное);
- failed/skipped/not-run checks и объяснения;
- security findings, остаточные риски и rollback notes;
- независимый reviewer verdict;
- точный критерий, который gate закрывает, и следующий блокируемый этап.

Coordinator после проверки handoff обновляет существующие living registers, а не создаёт копии:
- `HANDOFF_REGISTER.md`
- `PROJECT_NEXT_STEPS.md`
- `INTEGRATION_STATUS.md`
- `BLOCKERS.md`
- `DECISIONS.md`
- `SAAS_LAUNCH_READINESS_REGISTER.md`
- `MASTER_DEVELOPMENT_ROADMAP.md`

Не создавать новый dated roadmap при каждом обновлении: обновлять этот документ и связанные реестры с сохранением истории решений и evidence.

## 10. Текущий общий статус

**Launch status: NO-GO for customer-data / production launch.**

Это не означает, что проект не развивается. Это означает, что запуск не должен опережать доказательства изоляции, durability, security, UI acceptance, operational readiness и owner approvals.

Следующий допустимый шаг — завершение текущей ограниченной волны и evidence-based пересмотр L0/L1. Не запускать автоматически все этапы L1–L9 и не трактовать этот roadmap как blanket authorization.
