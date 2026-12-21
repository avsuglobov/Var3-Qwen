# SaaS Product Foundation — единый блок реализации

**Статус:** OWNER-AUTHORIZED IMPLEMENTATION TRACK  
**Дата старта:** 2026-12-21  
**Базовый commit:** `bebc2743bd5837279954af1117718b1970b95c41`  
**Исходная ветка:** `architecture/w2-1-1d-e-f06-f02-implementation`  
**Ветка продуктового потока:** `saas/product-foundation`

## 1. Цель

Развивать Var3-Qwen как многоклиентскую SaaS-платформу для России и СНГ: клиентские Tenant/Workspace, продуктовые модули, серверные тарифные права, подписки, биллинг и учёт AI-потребления. Работы выполняются одним связанным продуктовым блоком, но внутри него — последовательными техническими вертикалями с отдельными тестами и критериями готовности.

Этот поток не зависит от завершения внешнего audit/hold этапа Block A, пока не затрагивает критические corrective operations и соблюдает принятый Transactional Core / security boundary.

## 2. Жёсткие границы

### Включено
- Tenant lifecycle и строгая изоляция Tenant/Workspace.
- Пользователи, membership, роли и серверный контекст клиента.
- Собственные продуктовые модули и их Tenant ownership.
- Каталог тарифов и версий, entitlements, квоты и ограничения функций.
- Подписки, периоды, смена тарифа и billing workflow.
- Учёт AI-потребления: reserve → provider call → settle/reconcile, append-only ledger.
- Идемпотентность, inbox/outbox, аудит бизнес-событий, reconciliation и тесты восстановления.
- Серверные API/сервисы и миграции, необходимые для перечисленного.

### Исключено
- Любые OFQ-1 corrective operations, operational runner EXECUTE, corrective DDL и запуск `ops.apply_ofq1_corrective_wave`.
- Подключение/выдача полномочий критического execution path, production/staging bootstrap или credentials для него.
- Любые изменения Model B, TAC/OFQ-1 trust boundary и ограничений PR #121 без отдельного согласованного решения.
- UI redesign, визуальная система, темы, компоненты, layout и полировка интерфейса. Разрешены только минимальные API-контрактные изменения без визуального редизайна.
- Marketplace сторонних разработчиков, произвольные пользовательские скрипты и произвольный runtime-код. В этом блоке — только архитектурно безопасная основа и собственные модули.
- Реальные списания/платежи в production, пока владелец отдельно не утвердит провайдера, договорную и юридическую модель, ключи и production rollout.

## 3. Зафиксированное исходное состояние (по коду на базовом commit)

1. В приложении уже есть Workspace registry и AsyncLocalStorage workspace context (`web/lib/server/workspaces/*`). Это не эквивалент строгой модели Tenant: в текущем контексте присутствуют `workspaceId/userId/role`, а отсутствие контекста совместимо с `default`.
2. В `web/lib/server/billing.ts` прямо описан legacy billing placeholder: реквизиты/состояние в secrets, ручной перевод, счета в приложенческом store.
3. `web/lib/server/billing/usage.ts` реализует файловые месячные счётчики и тарифные лимиты, а не целевой PostgreSQL append-only ledger.
4. В `web/app/api/billing/*` уже есть API для legacy invoice/payment/usage flows. Их контракты и вызывающие write paths нужно инвентаризировать до замены.
5. В `infra/txcore/migrations/TC-0102…TC-0107` уже присутствуют DDL-срезы identity/tenancy, business, billing/AI usage, integrations и blobs/projections. Наличие SQL-файлов не означает, что миграции применены или что приложение переведено на эти таблицы.
6. В репозитории есть PostgreSQL tenancy tests и профиль/billing tests. Их фактический текущий результат на новом продуктовом HEAD ещё не запускался в рамках этой стартовой операции.

## 4. Архитектурные источники истины

При реализации соблюдать, не дублировать и не переизобретать:
- `docs/architecture/TRANSACTIONAL_CORE_ARCHITECTURE_DECISION.md`
- `docs/architecture/VAR3_QWEN_TARGET_ARCHITECTURE.md`
- `docs/architecture/SAAS_ROADMAP.md`
- `docs/architecture/transactional-core-implementation-v1.0.1/TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC.md`
- `docs/architecture/transactional-core-implementation-v1.0.1/APPLICATION_MIGRATION_MAP.md`
- `docs/architecture/transactional-core-implementation-v1.0.1/BILLING_AI_USAGE_IMPLEMENTATION.md`
- `docs/architecture/transactional-core-implementation-v1.0.1/POSTGRES_MIGRATION_PLAN.md`
- `docs/architecture/transactional-core-implementation-v1.0.1/TESTING_AND_ACCEPTANCE_PLAN.md`
- `docs/architecture/transactional-core-implementation-v1.0.1/OPEN_ARCHITECTURE_DECISIONS.md`
- `docs/architecture/HYBRID_SAAS_INDEPENDENT_AUDIT_DECISION.md`

Transactional Core остаётся целевой транзакционной основой: PostgreSQL — source of truth; никаких новых критичных бизнес-write paths на write-behind snapshot/file usage. Не создавать параллельную схему поверх TC-0101…TC-0108.

## 5. Последовательность внутри одного продуктового блока

### PF-0 — Baseline и карта write paths
- Зафиксировать актуальные маршруты, сервисы, модели и storage paths для Workspace/Tenant, users/memberships, модулей, тарифов, invoices, payments и AI usage.
- Сопоставить существующие API с Transaction Boundary Catalog и Application Migration Map.
- Установить фактические флаги, драйверы, миграционные статусы и доступные тестовые стенды.
- Отметить все legacy/default-workspace пути, где отсутствие tenant context может привести к доступу к общим данным.
- Не менять поведение до завершения инвентаризации и тестового baseline.

**Выход:** точная матрица endpoint → service → storage → tenant scope → transaction boundary → tests; список несовместимостей и OAD blockers.

### PF-1 — Tenant identity и изоляция
- Развести глобального User, Tenant, Workspace, tenant_membership и workspace_membership согласно принятой модели.
- Контекст Tenant/Workspace устанавливается только сервером после аутентификации и проверки membership; переданный клиентом tenant_id не является доказательством доступа.
- Fail closed при отсутствии/неоднозначности контекста на защищённых путях. Legacy `default` разрешён только в явно перечисленных demo/e2e/compat путях, не как fallback для реального SaaS tenant.
- Проверять HTTP, API keys, webhook, cron, queues, workers, exports, search, files и operator/support flows.
- Проверить составные FK, RLS, fencing/generation, cross-tenant IDOR, кэширование membership и утечки через публичные токены/ссылки.
- Никакого автоматического угадывания соответствия существующих Workspace к Tenant: спорные случаи — в reconciliation report и требуют решения владельца.

**Acceptance:** отрицательные cross-tenant тесты на каждый класс доступа; один User в нескольких Tenant с независимыми ролями; Workspace всегда принадлежит ровно одному Tenant; ни один защищённый путь не падает в общий default scope.

**Текущий PF-1 implementation slice:** добавлены строгий Tenant context carrier и policy boundary `withTenantWorkspaceAccess` с fail-closed проверкой обоих membership уровней, статусов Tenant/Workspace control и вычислением least-privilege роли. Добавлены unit tests на synthetic repository fixture. Это НЕ готовая авторизация: PostgreSQL/TAC/Transaction Manager provider отсутствует, маршруты не подключены, тесты БД и реальная изоляция не доказаны.

**Блокирующая зависимость для provider и route integration:** W-2.1.1 требует отдельного разрешения владельца; после него необходимы принятые TAC и Transaction Manager integration с callback внутри TX-2. До этого запрещены preflight membership SELECT, использование legacy `workspace_members`/write-behind storage как доказательства Tenant membership и включение новых SaaS-маршрутов на основании этого policy seam. См. `PF1_TENANT_MEMBERSHIP_ADAPTER_CONTRACT.md`.

### PF-2 — Собственные продуктовые модули и доменные данные
- Составить реестр существующих модулей и определить Tenant-owned vs Workspace-owned сущности.
- Для каждой сущности определить owner, composite FK/constraints, authorization policy и transaction boundary.
- Перевести продуктовые операции на утверждённые Transaction Manager commands постепенно, без full rewrite и без dual-write.
- Сохранить публичные REST-контракты там, где это возможно; несовместимые изменения — версионировать.
- В этом блоке не делать визуальные изменения и не менять UX-представление модулей.

**Acceptance:** все новые/изменяемые записи имеют проверенный tenant owner; межтенантные ссылки невозможны на уровне БД и приложения; повтор команд идемпотентен; неопределённый COMMIT проходит reconciliation, а не слепой retry.

### PF-3 — Тарифный каталог и entitlements
- Использовать `plans/plan_versions/subscriptions` и существующий TC-0105 contract. Entitlements хранятся в JSONB `plan_versions.entitlements`; отдельную таблицу `tenant_entitlements` не создавать без отдельного одобренного изменения схемы.
- Версии опубликованных тарифов неизменяемы; новая редакция — новая версия.
- Entitlements проверяются централизованно на сервере в каждой операции, а не только на UI.
- Формализовать права на модули, активных пользователей, Workspace, API scopes, интеграции, storage и AI budget/requests.
- Разделить операторское управление каталогом и Tenant-операции выбора/запроса смены тарифа.
- Состав тарифов, цены, лимиты, overage и grace/suspension semantics вынести в OAD/owner approval до включения коммерческих правил. Не придумывать цены или продуктовые лимиты.

**Acceptance:** тесты version pinning, entitlement deny-by-default, plan change, expiry/suspension, cache invalidation/version propagation, concurrent limit enforcement.

### PF-4 — Подписки и billing workflow
- Подписка и смена тарифа — транзакционные бизнес-команды с operation receipts, audit и outbox.
- Платёжный провайдер вызывается только после DB commit; результат подтверждается серверной верификацией через provider API, а не доверием к webhook payload.
- Inbox dedup + payment operation uniqueness + invoice state machine предотвращают повторное начисление/оплату.
- Повторный start не создаёт новый платёж; отмены/возвраты отражаются отдельными событиями и ledger corrections.
- HTTP timeout, retries, ambiguous provider result, reconciliation и возвраты должны иметь явную семантику.
- До отдельного owner approval — только sandbox/test provider и synthetic transactions; production credentials и реальные списания запрещены.

**Acceptance:** adversarial webhook replay/out-of-order/duplicate tests; concurrent payment initiation; lost ACK/unknown provider result reconciliation; refund/cancel; invoice history append-only; PG16/PG17 matrix.

### PF-5 — AI usage metering и лимиты
- Каждый AI call проходит единый server-side gateway: entitlement/quota check → reserve → provider call вне DB transaction → settle фактического usage.
- Append-only `ai_usage_ledger`; corrections — новыми строками, не редактированием истории.
- Резервы идемпотентны и ограничены TTL; параллельные резервы сериализованы по Tenant; поздний результат и unknown outcome reconciled.
- Закрыть обходы прямого вызова provider вне gateway, включая Telegram/mail/transcribe и фоновые задачи.
- Usage связывается с Tenant, Workspace, User (если применимо), AI operation, model class, plan version и billing period.
- Нельзя молча превышать квоту или допускать неограниченный overage.

**Acceptance:** конкурентные reserve/settle, duplicate operation, overage, expired reservation, late provider result, unknown outcome, correction, gateway bypass tests.

### PF-6 — Интеграция и совместимость
- Поэтапно переключить legacy read/write paths согласно Application Migration Map и feature flags.
- Dual-write запрещён. Legacy остаётся read-only в переходной фазе; откат после новых записей — только через описанный reconciliation/PITR protocol.
- Сохранить совместимость file/sqlite для dev/e2e, но не использовать их как production source of truth.
- Добавить метрики, audit events, bounded queues, health/readiness и runbooks для новых потоков.

**Acceptance:** полная parity matrix, migration rehearsal, rollback/recovery rehearsal, no data loss, no cross-tenant access, all applicable tests green.

## 6. Обязательные архитектурные решения до соответствующих реализаций

Статусы сверены с OPEN_ARCHITECTURE_DECISIONS.md на базовом commit:
- OAD-01, OAD-02 и OAD-03 — **УТВЕРЖДЕНЫ** (PR #63, 2026-12-16). Их принятые решения обязательны. Для OAD-01 всё ещё требуется выполнить read-only анализ и подготовить фактическую карту Workspace → Tenant; утверждение принципа не означает, что карта реальных данных уже построена.
- OAD-06 — открытое решение; требуется до соответствующей части identity migration, затрагивающей MFA.
- OAD-08 — открытое решение; блокирует включение AI overage и соответствующие W-8 правила списания.
- OAD-10 — открытое решение; блокирует автоматическую активацию тарифа по payment/refund events.
- Платёжный провайдер и юридико-коммерческая модель для РФ/СНГ должны быть отдельно утверждены до production payments.

Не переоткрывать принятые OAD-01…03 без нового фактического основания и отдельного решения владельца. Наличие спецификации не означает, что цены, лимиты и правила списания утверждены. До решения реализуются только нейтральные механизмы/контракты без выдуманных тарифов, цен и коммерческих правил.

## 7. Definition of Done для всего блока

- Все защищённые data paths имеют проверенный Tenant context.
- Cross-tenant negative tests проходят на HTTP/API/webhook/jobs/search/files/export/operator paths.
- Tenant-owned и Workspace-owned сущности согласованы с FK/RLS и приложенческой авторизацией.
- Каталог тарифов версионируется; entitlements enforce на сервере.
- Subscription/payment state transitions транзакционны, идемпотентны и аудируемы.
- AI usage reserve/settle/ledger покрывает все provider entrypoints.
- Нет dual-write и нет неучтённых legacy bypasses.
- Миграции прошли на чистых PostgreSQL 16 и 17; rollback/recovery доказаны на disposable/staging rehearsal, не на production.
- Существующие регрессионные тесты не удалялись и не ослаблялись; новые проверки добавлены.
- UI/design файлы не менялись.
- Независимая проверка безопасности продуктового блока проведена отдельно от Block A critical execution audit.
- Владелец принимает итоговый отчёт до любого merge/cutover.

## 8. Запреты и правила остановки

Немедленно остановиться и вынести вопрос владельцу при:
- неизвестном Workspace→Tenant mapping или потенциальной потере/слиянии данных;
- необходимости менять принятый Transaction Core contract, W-1 migrations, TAC/OFQ-1 Model B или protected ACL;
- необходимости выдавать runner EXECUTE либо включать critical operations;
- неясном результате COMMIT/payment/provider operation;
- обнаружении межтенантного доступа, обхода entitlements или утечки credentials;
- несовместимости миграции с legacy данными;
- необходимости менять UI/design scope;
- отсутствии обязательного OAD или owner decision.

## 9. Git / PR policy

- Этот поток изолирован в `saas/product-foundation`, основан на проверенном PR #121 source HEAD.
- Изменения продуктового потока не добавлять в PR #121 напрямую.
- PR продуктового потока направлять в `architecture/w2-1-1d-e-f06-f02-implementation`, пока PR #121 не принят и не слит.
- Не менять `main`, не сливать PR #121 или продуктовый PR без отдельной приёмки.
- Каждый этап — отдельный commit/PR update с отчётом по файлам, тестам, CI exact HEAD, миграциям и оставшимся рискам.
- CI зелёный — необходимое, но не достаточное условие.

## 10. Первый технический шаг

Начать с PF-0. После baseline немедленно подготовить PF-1 implementation slice: строгий серверный Tenant context и негативные тесты для отсутствующего/подменённого Tenant context. Не затрагивать визуальные компоненты. Не применять миграции к production/staging. Не менять critical operations.
