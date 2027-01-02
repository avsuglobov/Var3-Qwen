# Var3-Qwen — Архитектурное решение: PostgreSQL Transactional Core

**Статус:** принято как целевое архитектурное направление; физическая схема и реализация требуют отдельного проектирования и разрешения  
**Версия:** 1.0  
**Дата:** 15 декабря 2026 г.  
**Базовый репозиторий:** avsuglobov/Var3-Qwen  
**Связанные документы:** [SAAS_ROADMAP.md](./SAAS_ROADMAP.md), [VAR3_QWEN_TARGET_ARCHITECTURE.md](./VAR3_QWEN_TARGET_ARCHITECTURE.md)

---

## 1. Решение и мотивация

Для дальнейшей модернизации PostgreSQL-слоя выбран **Transactional Core**.

PostgreSQL становится единственным source of truth для транзакционного бизнес-состояния. Бизнес-команда должна иметь одну понятную транзакционную границу, долговечную идентичность операции и проверяемую семантику результата. Производные представления обновляются асинхронно.

Это направление заменяет прежнюю гипотезу **Hybrid Storage C + write-behind snapshot + fencing B** как целевую архитектуру. Старый документ POSTGRES_DURABLE_STORAGE_REMEDIATION_PLAN.md сохраняется только как исторический аудит дефектов и сценариев; он не является актуальным ТЗ.

Решение принято на этапе разработки, чтобы не наращивать write-behind модель, которую впоследствии пришлось бы заменять при появлении конкурентных бизнес-команд, webhook, платежей, нескольких экземпляров приложения и строгой tenant isolation.

**Важно:** выбор направления не означает, что физическая схема БД, SQL DDL, миграции или код уже утверждены. Они должны быть спроектированы, проверены и отдельно разрешены.

## 2. Непереговорные инварианты

1. **Single source of truth:** транзакционное бизнес-состояние читается из PostgreSQL; локальный cache/mirror не является авторитетным источником для бизнес-решений.
2. **Commit-before-success:** команда не возвращает подтверждённый успех до успешного COMMIT требуемой транзакции.
3. **Atomic business unit:** доменное изменение, operation receipt, audit record и outbox event фиксируются одной транзакцией, если относятся к одной бизнес-операции.
4. **Durable idempotency:** повтор команды распознаётся по устойчивому ключу и возвращает ранее зафиксированный результат; повтор с тем же ключом, но другим request hash — конфликт.
5. **Inbox deduplication:** входящее внешнее событие имеет durable identity и не применяется дважды.
6. **Outbox delivery:** внешний побочный эффект запускается только после commit и может доставляться повторно; получатель/адаптер обязан быть идемпотентным.
7. **PostgreSQL-enforced fencing:** каждая запись проверяет актуальное поколение tenant/workspace в той же транзакции, что и изменение.
8. **Unknown commit stays unknown:** потеря соединения во время COMMIT не доказывает ни commit, ни rollback. Нельзя сообщать success или запускать конфликтующий retry до reconciliation.
9. **Tenant isolation everywhere:** API, SQL, jobs, webhook, files, search, export и operator tools соблюдают одну модель tenant ownership.
10. **Derived data is rebuildable:** search, analytics, cache и другие projections имеют checkpoint, идемпотентное применение и процедуру rebuild.
11. **Bounded resources:** очереди, retries, locks, транзакции и фоновые операции имеют лимиты, timeout и backpressure.
12. **No silent data loss:** ошибки persistence, inbox/outbox и projection не проглатываются без durable status, telemetry и recovery path.

## 3. Модель идентичности и изоляции

### 3.1 User

users — глобальный реестр учётных записей платформы. User не принадлежит одному Tenant и не получает клиентские права автоматически.

Один человек может работать с несколькими независимыми компаниями, но только если каждая компания отдельно пригласила его и создала собственное членство. Это не объединяет компании и не создаёт общих данных.

### 3.2 Tenant

Tenant — компания-клиент и основная граница владения:
- подписка, тариф и entitlement;
- сотрудники и их статусы;
- интеграционные подключения и секретные ссылки;
- AI usage, квоты и биллинг;
- Tenant-level настройки и политики;
- принадлежащие компании бизнес-данные.

Tenant не имеет доступа к данным другого Tenant.

### 3.3 Workspace

Workspace принадлежит ровно одному Tenant. Workspace — дополнительный контекст разделения работы внутри компании, но не отдельная компания.

Пользователь получает доступ только к тем Workspace своего Tenant, на которые у него есть явное разрешение. Tenant Admin управляет всеми Workspace только своего Tenant, но не Workspace других компаний.

### 3.4 Membership и роли

Логические связи:
- tenant_memberships(user_id, tenant_id, status, role/...) — отдельное членство User в каждом Tenant;
- workspace_memberships(user_id, workspace_id, role/...) — дополнительные права пользователя в конкретном Workspace;
- роли и статусы в одном Tenant никак не переносятся в другой Tenant.

Нельзя выводить членство в Tenant B из членства в Tenant A, совпадения email, общего домена, приглашения в Workspace другой компании или операторской поддержки.

### 3.5 Оператор платформы

Операторские аккаунты и роли отделены от клиентских membership:
- SaaS Owner;
- SaaS Admin;
- Technical Admin;
- Support Admin;
- Billing Admin.

Управление платформой не означает автоматического чтения клиентских данных. Support/data access — отдельное временное полномочие с конкретным Tenant/scope, основанием, сроком, аудитом и отзывом. Break-glass — отдельная исключительная процедура. Привилегированные аккаунты защищаются MFA и least privilege.

## 4. Логическая модель данных

Это логические группы и кандидаты таблиц, а не финальный DDL. Нормализация, типы, индексы, retention и constraints уточняются в физическом проектировании.

### A. Identity и tenancy
- users — глобальные пользователи;
- tenants — компании-клиенты;
- tenant_memberships — явное членство User в Tenant;
- workspaces — пространства, каждое принадлежит ровно одному Tenant;
- workspace_memberships — доступ пользователя к Workspace;
- tenant_control, workspace_control — статус, generation/epoch и контрольные состояния для fencing.

Операторская идентичность и полномочия должны быть отдельным security domain либо явно изолированным набором таблиц/политик; их нельзя смешивать с Tenant Admin.

### B. Transactional Core
- operation_receipts — durable idempotency и результат команды; scope, namespace, key, request hash, status, result/reference, timestamps;
- transactional_inbox — входящие webhook/сообщения, provider event identity, processing state, attempts и outcome;
- transactional_outbox — committed события/намерения для внешней доставки, attempts, lease и delivery state;
- audit_events — append-only журнал критичных действий;
- при необходимости transaction_attempts / reconciliation_records — доказательства и разрешение неопределённых исходов.

Нельзя заранее полагаться на один конкретный механизм разрешения ambiguous COMMIT. Он должен быть исследован и доказан на минимально поддерживаемой версии PostgreSQL, включая prepared transactions, retention статуса и поведение после потери соединения.

### C. Бизнес-домен
Начальные кандидаты: contacts, leads, conversations, messages, tasks, invoices, payments, workflows, workflow_runs, notifications.

Ключевые сущности моделируются реляционно. JSONB используется для действительно гибких атрибутов/конфигураций, а не как замена всей доменной модели.

### D. Billing и AI usage
- plans, plan_versions, subscriptions, tenant_entitlements;
- ai_usage_ledger — append-only учёт с уникальным operation identity;
- usage_reservations — резервирование квоты до внешнего AI вызова и settlement фактического потребления после него.

Подписка и тариф принадлежат Tenant. AI usage может дополнительно атрибутироваться Workspace и User.

### E. Integrations и secrets
- integration_catalog, integration_versions, tenant_integrations, integration_permissions, secret_references.

Credentials не хранятся открытым текстом в бизнес-таблицах. Они остаются в отдельной зашифрованной secrets subsystem/KMS; PostgreSQL хранит безопасные ссылки и метаданные.

### F. Files и blobs
- blobs, workspace_snapshots (только для временной совместимости/конкретных сценариев), snapshot_blob_refs.

Публикация blob reference и бизнес-состояния должна иметь атомарную либо доказуемо восстанавливаемую семантику. GC — отдельный безопасный процесс с grace period и проверкой committed references.

### G. Projections
- search_documents, projection_checkpoints, а также кэш и аналитические представления.

Это производные данные. Их можно перестроить из PostgreSQL и committed events. Они не могут быть источником истины для платежей, членства, прав, квот и иных критичных решений.

## 5. Владение данными: Tenant-level и Workspace-level

Не все сущности обязаны иметь workspace_id. Владение задаётся явно:
- Tenant-level: подписка, пользователи компании, Tenant settings, интеграционные подключения, квоты, usage ledger, billing, политики.
- Workspace-level: контакты, лиды, диалоги, задачи и бизнес-процессы, если продуктовая семантика относит их к конкретному Workspace.
- Некоторые сущности могут быть Tenant-owned с необязательной привязкой к Workspace для аналитики/атрибуции, но это не должно превращать их в данные другого Tenant.

Все tenant-owned таблицы должны иметь tenant_id. Для workspace-owned данных используются tenant_id и workspace_id, а составные внешние ключи должны гарантировать, что Workspace действительно принадлежит тому же Tenant. Правила NULL/ownership фиксируются constraints, а не только TypeScript-кодом.

## 6. Transaction Manager / Unit of Work

Каждая бизнес-команда выполняется через единый серверный transaction boundary.

Типовой контракт:
1. Аутентифицировать User или operator principal.
2. Определить tenant/workspace context на сервере; не доверять одному лишь ID из payload.
3. Начать PostgreSQL transaction.
4. Установить transaction-local security context через SET LOCAL или set_config(..., true), не протекающий на следующее соединение.
5. Проверить membership, роль, entitlement и состояние Tenant/Workspace.
6. Получить fencing lock и проверить ожидаемую generation в той же транзакции.
7. Проверить/создать operation receipt и request hash.
8. Выполнить доменные изменения.
9. Записать audit event и outbox event в той же транзакции.
10. Сохранить результат команды в receipt.
11. Выполнить COMMIT.
12. Только после подтверждённого commit вернуть подтверждённый успех.

Упрощённая форма:

```text
BEGIN
  set transaction-local context
  lock and validate tenant/workspace generation
  authorize membership + role + entitlement
  claim idempotency key / operation receipt
  apply domain changes
  append audit event
  append outbox event
  persist command result
COMMIT
return committed result
```

Детали блокировок, уровень изоляции и порядок получения lock должны быть одинаковыми для всех writer paths и проверяться конкурентными тестами.

## 7. Idempotency и Operation Receipts

Для команды клиент/адаптер передаёт или получает устойчивый idempotency key. Receipt scoped по Tenant и области команды, например:
(tenant_id, scope_type, scope_id, command_namespace, idempotency_key).

- Тот же key + тот же request hash: вернуть ранее сохранённый результат/статус, не выполнять повторную мутацию.
- Тот же key + другой request hash: conflict.
- Конкурирующие запросы с тем же key: сериализуются уникальным ограничением и транзакционным протоколом.
- Receipt хранится дольше максимального периода повторной доставки/клиентского retry, по явной retention policy.
- Unknown outcome не разрешается простым удалением receipt или созданием нового ключа.

Финальный формат receipt, статусы и разрешение unknown COMMIT — отдельный технический дизайн.

## 8. Transactional Inbox / Outbox

### Inbox
Webhook/event сначала получает durable identity и фиксируется в inbox. Дедупликация по provider + external event ID и scope Tenant/integration. Изменение invoice/payment и пометка обработки события должны быть согласованы транзакционно. HTTP 2xx возвращается только после гарантии, что событие надёжно принято и не потеряется; если обработка отложена, inbox обеспечивает восстановление и повтор.

### Outbox
Доменная транзакция записывает outbox row вместе с бизнес-изменением. Worker забирает committed rows, доставляет внешний эффект и сохраняет delivery state. Повторная доставка ожидаема и безопасна. Внешний вызов не выполняется внутри открытой бизнес-транзакции.

## 9. AI usage: reserve → call → settle

1. В короткой транзакции проверить entitlement и зарезервировать бюджет/квоту с уникальным operation ID.
2. Выполнить внешний AI provider call вне DB-транзакции.
3. В новой транзакции записать фактическое потребление в append-only ledger и закрыть reservation.
4. При crash/retry использовать reconciliation и устойчивую идентичность операции; не считать внешний вызов неуспешным только потому, что приложение не получило ответ.
5. Ограничения Tenant и глобальные политики оператора проверяются сервером.

## 10. Fencing, generation и recovery

Каждая запись несёт ожидаемую generation Tenant/Workspace. PostgreSQL проверяет её и блокирует контрольную строку в той же транзакции, что и изменение. Отдельная предварительная проверка в приложении создаёт TOCTOU и недостаточна.

- Recovery/quarantine меняет generation транзакционно.
- Старые Engine references, callbacks, jobs и webhook handlers не могут записать с устаревшей generation.
- Прямые SQL пути не обходят единый fencing contract.
- Статусы active/degraded/unknown/quarantined/recovering и recovery receipts должны быть долговечными.
- Семантика lock mode и конфликтов writer vs recovery должна быть доказана тестами на реальном PostgreSQL.
- При ambiguous COMMIT не допускается конфликтующая новая запись, пока исход не разрешён безопасным протоколом.

## 11. RLS и прикладная авторизация

- Tenant context устанавливается только сервером после проверки membership/operator principal.
- DB application role не имеет BYPASSRLS.
- RLS включается на tenant-owned таблицах; FORCE RLS рассматривается как дополнительная защита с учётом owner/migration roles.
- Migration/maintenance role отделена от runtime application role.
- RLS не заменяет проверку роли, Workspace membership, entitlement и бизнес-правил.
- Фоновые workers и webhook handlers обязаны устанавливать тот же tenant context и проходить authorization/fencing.
- Нужны негативные тесты на подмену tenant_id/workspace_id, обход через прямой SQL, фоновые задачи и operator endpoints.

## 12. Consistency classes

| Класс | Примеры | Требование |
|---|---|---|
| Строго транзакционный | membership, roles, payments, invoices, entitlements, reservations, operation receipts | PostgreSQL commit до подтверждения; конкурентные изменения сериализованы по контракту |
| Транзакционный + событие | бизнес-изменение с уведомлением/webhook | домен + outbox атомарно; delivery асинхронная |
| Eventual projection | search, analytics, cache | может отставать; checkpoint, идемпотентность, rebuild |
| Внешний side effect | AI provider, платежный provider, Telegram/Avito | вне DB transaction; устойчивый operation identity, retry/reconciliation |

## 13. Переход от текущего приложения

Не выполнять переписывание с нуля и не менять все сущности одним большим миграционным шагом.

Предлагаемая последовательность:
1. Инвентаризировать все текущие read/write paths и доменные команды; составить матрицу owner/scope/transaction boundary.
2. Утвердить логическую модель User/Tenant/Workspace, membership и tenant-vs-workspace ownership.
3. Спроектировать физическую схему, constraints, индексы, RLS и DB roles.
4. Определить Transaction Manager API и единый контракт транзакций/fencing/idempotency.
5. Спроектировать inbox/outbox, receipts и ambiguous COMMIT/recovery.
6. Выделить одну вертикаль бизнес-функции для пилотной миграции; dual-write не вводить без доказанного протокола согласованности.
7. Переносить остальные write paths постепенно, добавляя integration/fault-injection tests.
8. Удалять legacy snapshot/write-behind только после миграции потребителей и проверки rollback/recovery.
9. Независимо проверять каждую волну и принимать её отдельно.

## 14. Обязательная тестовая стратегия

На реальном PostgreSQL, с несколькими соединениями и при необходимости несколькими процессами:
- commit-before-success и rollback;
- одинаковый idempotency key, одинаковый/разный payload и конкурирующие повторы;
- webhook inbox duplicate и crash в разных точках обработки;
- outbox retry, lease expiry, duplicate delivery и worker restart;
- connection loss в момент COMMIT и reconciliation unknown outcome;
- writer vs recovery generation race; старый engine/callback/job после смены generation;
- Tenant A vs Tenant B для каждого API/SQL/worker/file/search/export path;
- User в нескольких Tenant с разными ролями: доступ к A не раскрывает B и наоборот;
- Tenant Admin не может получить operator privileges или управлять другим Tenant;
- Support Admin не имеет постоянного доступа к содержимому клиентских данных;
- RLS с runtime DB role, попытки подмены context и прямого SQL;
- quota reservation/settlement и crash между AI provider call и settlement;
- миграция чистой и существующей БД, restart и восстановление;
- обязательные критичные suites не могут молча skip при недоступном PostgreSQL.

## 15. Открытые решения до физического DDL

Не считать перечисленные имена/типы таблиц окончательными. Нужно отдельно согласовать:
- текущая auth/session модель и её адаптация к глобальному User;
- Tenant-owned vs Workspace-owned матрица каждой доменной сущности;
- роли и permission model, включая operator/support access;
- физическая схема receipts, inbox/outbox и transaction attempt/reconciliation;
- минимально поддерживаемая версия PostgreSQL и доказанный ambiguous COMMIT protocol;
- generation/fencing lock protocol и порядок блокировок;
- RLS policy model, DB roles и connection pooling;
- blob/object storage и GC semantics;
- migration/backfill/rollback strategy с legacy snapshot;
- retention, audit, privacy и юридические требования для России и СНГ.

## 16. Статус и правила работы ИИ-агентов

- Transactional Core — принятое целевое направление.
- Tenant isolation и независимые membership — обязательные принципы.
- Логическая схема и границы транзакций находятся в стадии проектирования; физический DDL ещё не утверждён.
- Никакой код, тесты, миграции или workflow не меняются только на основании этого архитектурного решения.
- Любой commit, push, PR, merge или изменение GitHub за пределами явно согласованной документационной задачи требует отдельного разрешения владельца проекта.
- Перед работой агент обязан прочитать этот документ, SAAS_ROADMAP.md и VAR3_QWEN_TARGET_ARCHITECTURE.md, проверить актуальный main и открытые PR, затем кратко подтвердить, какую версию архитектуры он применяет.
- При противоречии с историческим C+B remediation plan приоритет имеет этот документ.

## 12. Communications delivery: implementation boundary (2027-01-02)

This section records the verified implementation boundary on branch `core/P0-F-COMMUNICATIONS-20270102`; it does not authorize production enablement.

### 12.1 Implemented in Transactional Core

- Communications conversation and message commands persist tenant/workspace-scoped state through the Transaction Manager.
- Outbound message append commits the message and a `communications.message.delivery.requested` outbox event atomically.
- The communications outbox command set includes claim with a bounded lease and claim-token fencing, conditional acknowledgement, and bounded retry/dead-letter handling.
- These commands establish durable delivery intent and queue primitives. They do **not** by themselves send a provider message.

### 12.2 Existing Telegram path is a separate legacy integration

The currently inspected Telegram webhook route (`web/app/api/hook/telegram/[workspaceId]/[botId]/route.ts`) resolves the mapped Tenant identity, enters the Workspace context, reads the bot from the legacy Telegram secrets block, and validates Telegram's `X-Telegram-Bot-Api-Secret-Token`. The handler then calls the legacy Telegram ingest/auto-reply path. Outbound Telegram delivery uses the legacy bot token and `tgSendOutbound` helper.

The existing generic durable worker in `web/lib/server/outbox.ts` claims rows from `outbound_delivery_outbox` and delivers webhook/export HTTP requests. It is not a consumer of the Transactional Core communications outbox and does not resolve a TC integration-account credential.

Consequently, neither the existing Telegram webhook nor the generic legacy outbox worker is evidence that Transactional Core provider delivery is wired.

### 12.3 Required gates before provider delivery can be enabled

1. Define and approve the provider integration-account binding, including provider identity, Tenant/Workspace ownership, lifecycle/revocation state, and a server-only credential reference. Do not copy raw credentials into message payloads, outbox events, logs, or client-visible configuration.
2. Implement a secret resolver that accepts only the trusted integration-account identity from the worker's authorized scope; it must not accept Tenant/Workspace identity or credential references from an untrusted webhook/body.
3. Implement an authenticated provider ingress that resolves Tenant/Workspace from the trusted integration binding, verifies provider signatures/secrets, and durably deduplicates provider event identity before processing.
4. Implement a TC communications delivery worker that claims and commits a lease before network I/O, resolves credentials after claim, sends outside the database transaction, and acknowledges/fails only with the active claim token.
5. Define provider-specific idempotency/reconciliation behavior for the ambiguous case where the provider accepts a request but the worker crashes before acknowledgement. Do not claim exactly-once delivery without provider cooperation.
6. Add PostgreSQL 16/17 integration coverage for invalid authentication, duplicate ingress, cross-Tenant/Workspace isolation, concurrent claims, expired leases, stale acknowledgements, retry exhaustion, credential revocation, and provider idempotency/reconciliation.
7. Complete legacy-to-TC projection/backfill parity and verify message ordering and attachment/blob handling before routing production traffic.

**Release status:** Communications provider delivery remains incomplete. Keep all related feature flags OFF and the implementation PR in Draft until every applicable gate above is implemented, tested, and reviewed. No production enablement is implied by the presence of outbox commands.


### 12.4 Existing integration schema is groundwork, not a delivery runtime

A source inspection of `infra/txcore/migrations/TC-0106-schema-E-integrations.sql` confirms that the physical design already contains `app.integration_catalog`, `app.integration_versions`, `app.tenant_integrations`, and `app.secret_references`. The latter stores a provider plus an external secret reference and key version; the DDL explicitly keeps plaintext credentials out of business tables. `tenant_integrations` has enabled/disabled/revoked lifecycle states and an optional Workspace association.

This means the release gate above is **not** a request to invent a parallel integration-account table or to start from an empty logical model. The existing TC-0106 schema is the canonical design starting point. However, the inspected artifact is a migration/design file, not proof that the `app.*` schema is deployed to the web runtime or that a runtime credential resolver, provider-specific authorization contract, integration lifecycle service, or communications delivery adapter exists. The schema's current uniqueness and ownership shape also needs an explicit decision for Workspace-scoped provider accounts before a worker can safely select an account for a conversation.

The W-3.1 runtime findings document separately warns that the web runtime must not target `app.*` merely because reference migrations exist. Therefore the next implementation must first prove the operational migration/runtime boundary and implement the resolver against the approved deployed contract; it must not read legacy secrets or accept caller-supplied tenant/workspace/secret references as a substitute.


### 12.5 Branch-level vault adapter and schema constraints verified

A follow-up inspection of the exact Communications branch (not default-branch code search) found that `web/lib/server/secrets.ts` already contains provisioning and read helpers:

- `readWorkspaceCredentialsForVault(workspaceId)` reads only a named Workspace vault file and never falls back to the global/default secrets file;
- `writeWorkspaceSecretReferenceBinding(...)` records a UUID secret-reference binding inside the encrypted Workspace file and validates an existing IMAP account or Telegram bot;
- `readWorkspaceSecretForReference(workspaceId, secretReferenceId, provider, keyVersion, accountKey)` checks the stored binding and returns the matching IMAP account or Telegram bot.

This is meaningful existing groundwork; the previous blanket statement that no runtime credential resolver exists was too broad. The verified helpers are limited to the legacy Workspace vault and the `imap`/`telegram` provider types. The inspected file does not establish a TC-authorized lookup that starts from a claimed `tenant_integration_id`, verifies its current enabled/revoked state and tenant/workspace ownership in the same trusted runtime contract, then resolves the referenced credential. Nor does it establish Messenger, Avito, VK or email delivery support through the TC communications worker. Do not duplicate these helpers; extend them only behind a TC integration authorization boundary.

The TC-0106 DDL also has a concrete cardinality constraint: `UNIQUE (tenant_id, integration_id)` on `app.tenant_integrations`. Although `workspace_id` is nullable, this uniqueness rule permits at most one row per Tenant and catalog integration, not one account per Workspace. Any requirement for multiple Workspace-specific accounts for the same provider needs an explicit schema decision and migration; do not silently assume the optional Workspace column provides that cardinality.

The migration plan identifies TC-0601 as the data migration/backfill for integrations and secrets. Its presence in the plan is not evidence that TC-0601 has run in the current application runtime. Before delivery implementation, verify its exact migration status and reconcile the tenant-level uniqueness rule with the required channel/account ownership model.
