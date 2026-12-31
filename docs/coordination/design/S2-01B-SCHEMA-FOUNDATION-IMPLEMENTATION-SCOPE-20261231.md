# S2-01B — Schema Foundation: точный implementation scope

**Дата:** 2026-12-31  
**Статус:** IMPLEMENTATION SCOPE PROPOSAL — OWNER APPROVAL FOR EXECUTION REQUIRED  
**Документационная ветка:** `Coordination`  
**Основание:** S2-00, S2-01 Design Proposal, S2-01A Contract Freeze, task S2-01B  
**Repository:** `avsuglobov/Var3-Qwen`

| Ref | Зафиксированное значение |
|---|---|
| S2-00 обязательная исходная точка | `e053e10a894452291ddb26f6158f995041fe7b9d` |
| S2-01 proposal | `3a1b8986e7b42aa451b38c2d263b6d078c9235fb` |
| S2-01A decision package | `981cfc064be81e7f9af1320cb7056ba3268cd3b2` |
| S2-01B task | `e114dc1514db2228b3b91b88437b05ea5cb81eea` |
| Текущий main HEAD на момент анализа | `b93751331bd12a7b7e32db38946447afdaf5383e` |
| Текущий CORE branch HEAD | `b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d` |
| Текущий Coordination HEAD | `e114dc1514db2228b3b91b88437b05ea5cb81eea` |

> **Статус полномочий.** Task S2-01B прямо сообщает, что владелец утвердил рекомендуемые defaults D-01…D-10 как архитектурное направление и разрешил подготовить точный scope. Это решение используется здесь как более позднее указание владельца относительно прежней отметки `OWNER APPROVAL PENDING` в S2-01A. Оно **не** утверждает конкретные численные/эксплуатационные параметры и **не** разрешает реализацию. Код, SQL/DDL, миграции, тесты, CI, workflow, БД, deployment и runtime flags в рамках этого задания не меняются.

---

## 1. Резюме и предлагаемая граница S2-01B

S2-01B должен консолидировать существующий Transaction Core schema contract под единственным исполняемым migration authority — `web/lib/server/storage/pg-migrations.ts` — и подготовить физическую схему для уже существующего, но отдельно gated Transaction Manager.

Это **не** разработка нового Transaction Manager с нуля. На текущем `main` уже существуют:
- `web/lib/server/tx/tm.ts`: TX-1 registration, TX-2 execution, Tenant/Workspace `FOR SHARE` fences, operation claim, receipt, audit, outbox insertion и conservative unknown-COMMIT classification;
- `web/lib/server/tx/context.ts`: W-3.1 authorization → UUID-only TC context bridge;
- `web/lib/server/tx/pool.ts`: отдельный `AIWS_TXCORE_DATABASE_URL` pool и fail-closed `AIWS_TXCORE_RUNTIME_ENABLED=true` gate;
- `web/tests/txcore-postgres.integration.test.ts`: disposable PostgreSQL integration tests для выбранных TX/TAC/RLS инвариантов.

Сейчас TC schema поднимается отдельным `infra/txcore/migrate.py` из `TC-0101…TC-0108`, а W-4 extensions применяются отдельными SQL-командами в тестовом workflow. Application runner `pg-migrations.ts` ведёт W-3/SaaS schema version 7. Это две migration authority, которые требуется свести к одному runner.

### 1.1 Рекомендуемый результат S2-01B

1. Один migration engine и один ordered/checksummed migration registry в `pg-migrations.ts`. Не запускать Python TXCore runner и не применять W-4 SQL отдельно.
2. Сохранить существующий W-3 schema version 7 и добавить version 8 / TC foundation migration.
3. Перенести **только минимальный TC foundation slice**, необходимый для Tenant/Workspace fencing, TAC, operations, receipts, audit и outbox. Не переносить все 62 таблицы v1.5.1.
4. Включить в TC schema только необходимые RLS policies/roles/functions; не копировать целиком operator/support/analytics security domain.
5. Сохранить отдельный runtime pool и explicit fail-closed gate. Миграция схемы сама по себе не включает command path.
6. Добавить W-3 ↔ TC identity/fence consistency contract. Не считать одинаковые UUID доказанным mapping без DB constraints и проверок.
7. Проверить fresh bootstrap, v7→v8 upgrade, concurrency, grants, RLS и существующие TX-1/TX-2 integration tests на реальных PG16 и PG17.

### 1.2 Что S2-01B не делает

- Не включает `AIWS_TXCORE_RUNTIME_ENABLED`, не переключает routes на `executeServerCommand`, не меняет `tm.ts`/API contracts.
- Не запускает outbox/inbox workers и не выполняет provider I/O.
- Не реализует retry scheduler, dead-letter replay или reconciliation worker.
- Не реализует Inbox; D-10 оставляет его отдельным slice.
- Не переносит бизнес-доменные, billing, AI credit, integrations, blobs или search projections целиком.
- Не меняет legacy `StorageDriver`, `setItem`, write-behind queue или SQLite/File fallback.
- Не закрывает AUDIT-008/009 и не меняет customer-data admission.

---

## 2. Проверенный текущий baseline и критичные зависимости

### 2.1 Application Storage

На `main@b93751331bd12a7b7e32db38946447afdaf5383e`:
- `web/lib/server/storage/pg-migrations.ts`: `PG_SCHEMA_VERSION = 7`; одна транзакция, transaction-scoped advisory lock `(1095325523, 1)`; текущая версия записывается в `pg_schema_meta`.
- `web/lib/server/storage/postgres.ts`: отдельный PostgreSQL Pool, legacy Store transaction API и write-behind persistence; TC pool не заменяет этот путь.
- `web/lib/server/storage/index.ts`: выбирает PostgreSQL/SQLite/File backend.
- W-3 control-plane tables уже существуют в application schema: `saas_tenants`, `saas_tenant_workspaces`, `saas_tenant_memberships`; у `saas_tenants` уже есть `generation_epoch`, у `saas_tenant_workspaces` отдельного workspace generation пока нет.
- `workspaces.id` и `saas_tenant_workspaces.workspace_id` — TEXT; TC `app.workspaces.id` — UUID. Нельзя неявно cast-ить произвольные legacy IDs.

### 2.2 Existing TC runtime

- `tx/pool.ts` использует отдельный DSN `AIWS_TXCORE_DATABASE_URL`, pool max 8, и требует explicit runtime flag.
- Startup gate проверяет `app.fn_actor_establish`, `app.fn_actor_session_clear`, TC tables, non-superuser/non-BYPASSRLS login, membership in `aiws_app`, absence of `aiws_migrator` membership, no TAC key read, RLS/FORCE RLS и fence read policies.
- `tm.ts` использует `app.operations`, `app.operation_receipts`, `app.audit_events`, `app.transactional_outbox`; command execution требует workspace TAC context.
- TX-2 блокирует сначала `app.tenant_control`, затем `app.workspace_control`, проверяет `status='active'` и optional expected generations.
- TX-2 вставляет audit, outbox и receipt в одной транзакции; `committed_xid` заполняется `pg_current_xact_id()`.
- `tm.ts` уже имеет hash implementation `stable()` + SHA-256, но физическая схема пока не хранит hash algorithm version. Code path не должен автоматически менять hash semantics в Schema Foundation.
- В текущем коде registration attempt cap 10 задан в `tm.ts`; это существующее поведение, а не утверждённый retry budget для будущих workers.

### 2.3 Runtime DB identity — обязательный precondition

`DATABASE_URL` (W-3) и `AIWS_TXCORE_DATABASE_URL` (TC) используют разные pools/roles. По исходникам нельзя доказать, что они всегда указывают на один physical PostgreSQL database. Disposable TC tests запускают W-3 migration и TC migration на одном test database, но это не доказывает production DSN identity.

**Рекомендация:** для первой TC-native вертикали оба DSN должны указывать на один physical database (разные login credentials допустимы). Это необходимо, чтобы W-3 Tenant lifecycle и TC fence rows могли синхронизироваться транзакционно и FK могли проверять mapping. Перед реализацией требуется явное подтверждение deployment topology. Если базы разные, потребуется отдельный durable cross-database identity/fence replication contract; Schema Foundation не может обещать атомарный W-3→TC fence на двух независимых БД.

OSD-001 («single» active app instance) сохраняется. D-08 трактуется как требование database-level correctness при конкурентных connections/processes, а не как разрешение развернуть несколько активных app instances или workers в S2-01B.

---

## 3. Migration authority и inventory TC-0101…TC-0108 / W-4

### 3.1 Единственный исполняемый migration authority

**Утвердить в implementation scope:** `pg-migrations.ts` — единственный migration engine для application + TC schema. Один registry, один version/checksum ledger, один transaction-scoped migration lock. Registry может иметь профили `application`, `txcore` и `combined`, но это один кодовый runner и один порядок, а не два независимых migration executables.

- Existing W-3 schema version 7 остаётся baseline.
- S2-01B добавляет schema version 8 / TC Foundation.
- Для v7 legacy baseline checksum неизвестен: ledger должен явно записать `legacy-baseline-unchecksummed`, не выдумывать checksum задним числом.
- Для v8 и всех следующих migrations checksum SHA-256 фиксируется в registry и сравнивается с ledger; mismatch/unknown version/gap — fail closed.
- Existing `pg_schema_meta` остаётся compatibility marker. Новый ledger является источником истины для migration history; старые v7 binaries могут продолжить писать version 7 в старый marker, но не должны иметь возможность удалить/понизить checksum ledger.
- TC profile запускается на том же physical DB, что и W-3, под migration principal. Runtime `app_login` никогда не запускает DDL.
- Существующий transaction-scoped advisory lock из `pg-migrations.ts` остаётся единственным migration lock. TC session advisory lock из Python runner не используется.

### 3.2 File-by-file disposition

| Файл / пакет | Что содержит | Решение S2-01B | Причина / граница |
|---|---|---|---|
| `TC-0101-migration-ledger-env.sql` | `migration.schema_migrations`, PG16/17, UTF8, pgcrypto, `max_prepared_transactions=0` checks | **Перенести адаптированно**: ledger + environment preflight в TS runner; не исполнять исходный SQL отдельным runner | Существующий `pg_schema_meta` уже есть; нужен единый checksummed ledger. PG16/17, UTF8, pgcrypto и no-2PC preflight соответствуют TC/TAC contract |
| `TC-0102-schema-A-identity-tenancy.sql` | 11 identity/tenancy/control/operator tables | **Перенести subset**: `users`, `tenants`, `tenant_memberships`, `workspaces`, `workspace_memberships`, `tenant_control`, `workspace_control` | Это prerequisites для TAC, RLS и Tenant fencing. Не создавать параллельный SaaS control plane; добавить explicit W-3 mapping |
| TC-0102: `operator_accounts`, `support_grants`, `analytics_grants`, `recovery_log` | Support/operator/analytics и recovery domain | **Не включать** | Отдельный operator/support/analytics scope; reconciliation worker не входит в Schema Foundation |
| `TC-0103-schema-BJ-core-tac.sql` | operations, receipts, inbox, outbox, audit и TAC | **Перенести subset**: `operations`, `operation_receipts`, `transactional_outbox`, `audit_events`, `actor_context_keys`, `actor_context_nonces`, `actor_sessions` | Нужны существующему `tm.ts`; добавить versioned hash/event/lease metadata |
| TC-0103: `transactional_inbox` | Durable inbound webhook/poll deduplication | **Отложить** | D-10: Inbox — отдельный implementation scope/approval |
| `TC-0104-schema-C-business.sql` | 19 business-domain tables и triggers | **Не переносить в S2-01B** | Business entity ownership/cutover — отдельные вертикали; не расширять Schema Foundation до миграции домена |
| `TC-0105-schema-D-billing-ai.sql` | plans, subscriptions, usage reservations, AI ledger, invoices, payment operations | **Не переносить** | Billing/AI accounting authority и OAD-03/OQ решения отдельны; не создавать второй ledger |
| `TC-0106-schema-E-integrations.sql` | integration catalog, tenant integrations, secrets references, routes, cursors | **Не переносить** | Provider/integration scope позже; секреты и webhook lifecycle не часть foundation |
| `TC-0107-schema-FG-blobs-projections.sql` | blobs, attachments, snapshots, search docs, projection checkpoints | **Не переносить** | Blob atomicity/GC/object storage и projection rebuild остаются отдельными решениями |
| `TC-0108-security-layer.sql` | roles, grants, broad RLS, SECURITY DEFINER functions | **Не переносить wholesale**; извлечь только минимальный TC runtime security subset | Файл сам обозначен как test artifact, но текущий `migrate.py` и CI его применяют. В нём есть login allowlist и operator/analytics policies вне S2-01B. Нужен review и selective extraction |
| `TC-W4-001-tenant-control-fence-read-policy.sql` | RLS SELECT/lock policies на tenant/workspace controls | **Перенести** в v8 после core RLS | Existing `tm.ts` делает `SELECT … FOR SHARE`; policy предотвращает mutation fence rows app role и обеспечивает lock visibility |
| `TC-W4-002-ai-usage-operation-integrity.sql` | TC operations ↔ AI usage reservation/ledger FK bridge | **Не переносить** | Зависит от TC-0105 billing/AI tables и отдельного canonical ledger decision |
| `infra/saas/w4/W4-003-ai-reservation-period-identity.sql`, `W4-004-ai-settlement-idempotency.sql` | W-3 SaaS AI credit schema | **Не переносить в TC profile** | Отдельная `saas_*` accounting authority; не смешивать с `app.usage_reservations`/TC ledger |
| `infra/txcore/migrate.py` | Второй Python migration runner; жёсткий registry TC-0101…0108 | **Вывести из исполняемого пути и сделать fail-closed/deprecated** | Оставить reference/validation tooling, но не разрешать применять DDL независимо от TS runner |
| `infra/txcore/contracts/tc0201_0205_v1/**` | Contract schemas/validators/templates | **Оставить без изменений** | Это contract package, не migration authority |
| `infra/txcore/drift_check.py`, reference slice verification | Static/schema drift tooling | **Оставить read-only** | Не является runtime migration runner |

**Особый риск TC-0108:** header называет файл “NOT a repository migration”, но `infra/txcore/migrate.py` требует ровно TC-0101…TC-0108, а `.github/workflows/w4-txcore-postgres.yml` реально применяет этот набор. Это противоречие должно быть устранено при консолидации: TC-0108 не запускается как монолит; только отдельно reviewed core security objects попадут в TS registry.

---

## 4. Целевой физический schema contract

Schema Foundation создаёт namespace `app` и минимальные таблицы для существующего TC runtime. DDL берётся как reference из TC-0102/0103, но адаптируется под W-3 identity/fence consistency. Не создаётся второй набор `saas_*_operations` или параллельная receipt/outbox модель.

### 4.1 Identity и Tenant/Workspace control — 7 таблиц

| Таблица | Колонки / типы | Constraints / indexes |
|---|---|---|
| `app.users` | `id uuid PK`, `login text`, generated `login_lower`, `email`, `display_name`, `pass_hash`, `pass_salt`, `status`, `totp_enabled`, `created_at`, `updated_at` | `login` length 1..128; unique `login_lower`; W-3 identity mapping must not copy usable password credentials |
| `app.tenants` | `id uuid PK`, `slug text`, `name text`, `status`, `created_at`, `updated_at` | unique `slug`; status active/suspended/closed |
| `app.tenant_memberships` | `tenant_id uuid`, `user_id uuid`, `role`, `status`, `invited_by uuid`, timestamps | PK `(tenant_id,user_id)`; FK tenant/user; role/status CHECK; index `(user_id)` |
| `app.workspaces` | `id uuid PK`, `tenant_id uuid`, `name`, `slug`, `status`, timestamps | unique `(id,tenant_id)`; unique `(tenant_id,slug)`; FK tenant |
| `app.workspace_memberships` | `workspace_id uuid`, `tenant_id uuid`, `user_id uuid`, `role`, `status`, timestamps | PK `(workspace_id,user_id)`; composite FK to workspace and tenant membership; unique `(workspace_id,tenant_id,user_id)`; indexes by user and tenant |
| `app.tenant_control` | `tenant_id uuid PK`, `status text`, `generation bigint`, `updated_at` | FK tenant; status active/degraded/unknown/quarantined/recovering; generation >= 1 |
| `app.workspace_control` | `workspace_id uuid PK`, `tenant_id uuid`, `status text`, `generation bigint`, `updated_at` | composite FK `(workspace_id,tenant_id)`; FK tenant_control; status CHECK; generation >= 1 |

**Ownership rule:** все workspace-scoped records обязаны хранить и tenant_id, и workspace_id. Составные FK используют пару scope, а не только UUID объекта. Tenant fence row блокируется первым, Workspace fence — вторым. Ни RLS, ни ALS, ни application preflight не заменяют эту DB проверку.

### 4.2 W-3 ↔ TC identity/fence bridge

Текущая W-3 схема и TC схема используют разные таблицы и разные типы Workspace ID. `tx/context.ts` сейчас допускает только UUID-compatible actor/tenant/workspace IDs; тесты вручную создают обе стороны с одинаковыми UUID. Отдельная production mapping/propagation гарантия из этого не следует.

**Предлагаемое решение при условии одного physical DB:**
- Добавить `generation_epoch BIGINT NOT NULL DEFAULT 1 CHECK (generation_epoch > 0)` в `saas_tenant_workspaces`.
- Создать `app.w3_identity_bridge`:
  - `w3_tenant_id uuid NOT NULL`;
  - `w3_workspace_id text NOT NULL`;
  - `tc_tenant_id uuid NOT NULL`;
  - `tc_workspace_id uuid NOT NULL`;
  - `w3_tenant_generation bigint NOT NULL CHECK (>0)`;
  - `w3_workspace_generation bigint NOT NULL CHECK (>0)`;
  - `tc_tenant_generation bigint NOT NULL CHECK (>0)`;
  - `tc_workspace_generation bigint NOT NULL CHECK (>0)`;
  - `mapping_state text NOT NULL CHECK (mapping_state IN ('active','suspended','unmapped'))`;
  - `created_at`, `updated_at`.
- PK `(w3_tenant_id,w3_workspace_id)`; unique `(tc_tenant_id,tc_workspace_id)`.
- FK `(w3_tenant_id,w3_workspace_id)` → `saas_tenant_workspaces(tenant_id,workspace_id)`.
- FK `(tc_workspace_id,tc_tenant_id)` → `app.workspaces(id,tenant_id)`; FK `tc_tenant_id` → `app.tenants(id)`.
- Для первой версии backfill разрешён только при точном UUID identity mapping: `w3_workspace_id` должен быть валидным UUID и равняться `tc_workspace_id::text`; tenant IDs должны совпадать. Не-UUID IDs и orphan mappings остаются `unmapped` и не допускаются в TC commands. Никакого slug/name guessing.
- В той же базе добавить controlled synchronization: W-3 Tenant status/generation change обновляет соответствующий TC tenant/control fence; Workspace mapping approval/revocation/generation change обновляет TC workspace/control fence. Обновление статуса или mapping всегда монотонно увеличивает generation; generation не уменьшается при rollback.
- `app.tenant_control` и `app.workspace_control` остаются authoritative rows, которые блокирует TX-2. Bridge связывает их с W-3 authorization source и позволяет передавать expected generation в последующем runtime slice.

**Почему bridge обязателен:** без него W-3 membership может быть успешно проверен, а TC fence row при этом остаться active после Tenant suspension/revocation. Это TOCTOU окно, которое нельзя закрыть одним UUID equality или отдельным SELECT.

**Open blocker:** если `DATABASE_URL` и `AIWS_TXCORE_DATABASE_URL` — разные physical databases, указанные FK/triggers невозможны. В этом случае владелец должен отдельно выбрать durable cross-database bridge/outbox replication protocol и максимальную staleness window. До этого TC runtime остаётся disabled. Этот вариант не входит в S2-01B default.

### 4.3 Operations и operation receipts

| Таблица | Колонки / типы | Constraints / indexes |
|---|---|---|
| `app.operations` | `operation_id uuid PK`, `tenant_id uuid NULL`, `workspace_id uuid NULL`, `command_namespace text`, `idempotency_key text`, `request_hash bytea(32)`, **new** `request_hash_version smallint NOT NULL DEFAULT 1`, `status`, `attempt_count integer`, `registered_at`, `last_attempt_at`, `committed_at`, `resolved_at` | composite FK to workspace; scope pair CHECK; committed timestamp CHECK; unique `(tenant_id,operation_id)`; metadata unique target; partial unique `(tenant_id,command_namespace,idempotency_key)` and system-scope partial unique; reconciliation/workspace indexes; transition and committed-immutability guards |
| `app.operation_receipts` | `operation_id uuid PK`, `tenant_id uuid NULL`, `workspace_id uuid NULL`, `command_namespace`, `idempotency_key`, `request_hash bytea(32)`, **new** `request_hash_version smallint NOT NULL DEFAULT 1`, `result_code text`, `result_payload jsonb`, **new** `result_schema_version smallint NOT NULL DEFAULT 1`, `committed_xid xid8`, `committed_at timestamptz`, **new** `expires_at timestamptz NULL` | FK to operation; metadata match trigger; scope pair CHECK; unique tenant/system idempotency indexes; workspace and retention indexes; receipt immutable after commit |

Hash v1 для текущего кода — existing `stable()` canonical serialization + SHA-256. Схема хранит version, но S2-01B не меняет алгоритм и не расширяет payload semantics. Перед любым изменением canonicalization нужны immutable test vectors и новая hash version. `result_payload` содержит только минимальный JSON-safe result; credentials/secrets и избыточные PII не сохраняются.

Receipt retention и tombstone policy остаются OPEN; `expires_at` — nullable metadata, не автоматическое разрешение на удаление. До отдельной retention policy cleanup job не создаётся.

### 4.4 Audit и Transactional Outbox

| Таблица | Колонки / типы | Constraints / indexes |
|---|---|---|
| `app.audit_events` | `id uuid PK`, `tenant_id uuid NOT NULL`, `workspace_id uuid NULL`, `actor_type`, `actor_id uuid NULL`, `action text`, `entity_type text NULL`, `entity_id uuid NULL`, `payload jsonb NULL`, `occurred_at timestamptz` | FK tenant/workspace; action length 1..128; indexes tenant/time, workspace/time, entity; append-only via grants/guard |
| `app.transactional_outbox` | existing `id uuid PK`, `tenant_id uuid NOT NULL`, `workspace_id uuid NULL`, `event_type text`, **new** `event_schema_version smallint NOT NULL DEFAULT 1`, **new** `aggregate_type text NULL`, **new** `aggregate_id text NULL`, **new** `aggregate_sequence bigint NULL`, `payload jsonb`, `status text`, `attempts integer`, `max_attempts integer`, `next_attempt_at timestamptz`, `locked_by text NULL`, `claim_token uuid NULL`, **new** `lease_generation bigint NOT NULL DEFAULT 0`, `lease_until timestamptz NULL`, `last_error text NULL`, **new** `last_error_class text NULL`, **new** `last_error_at timestamptz NULL`, `delivered_at timestamptz NULL`, **new** `provider_receipt_ref text NULL`, `created_in_operation uuid NOT NULL`, `created_at timestamptz` | FK tenant/workspace and operation scope; state CHECK; lease tuple CHECK; delivered timestamp CHECK; unique aggregate sequence when supplied; due-claim, expired-lease and tenant indexes |

Outbox state contract:
- `pending` → `leased` → `delivered`;
- transient failure → `retry_scheduled`;
- permanent/exhausted → `dead_letter`;
- provider result unknown → `reconciliation_pending`;
- Tenant policy hold → `suspended_hold`.

Lease tuple: `locked_by + claim_token + lease_generation + lease_until`. All future renew/ack/retry/dead-letter transitions compare event ID, owner, token, generation and valid lease. DB clock is authoritative. The actual claim/renew/ack worker is **not** part of S2-01B.

**Compatibility with existing `tm.ts`:** its current insert writes only tenant/workspace/event_type/payload/created_in_operation. New outbox columns therefore require safe defaults or NULLability; `status='pending'` remains the default. Existing `max_attempts=20` in TC reference schema may be retained temporarily as a compatibility default, but it is NOT an approved operational retry budget and no worker may use it until D-06 values are signed off.

Aggregate ordering is only per explicitly configured aggregate; no global ordering guarantee. `aggregate_sequence` is nullable for event types that do not require ordering. No Inbox table is created.

### 4.5 Trusted Actor Context (TAC) — 3 tables

| Таблица | Колонки | Constraints / indexes |
|---|---|---|
| `app.actor_context_keys` | `key_id text PK`, `secret bytea`, `max_ttl_seconds integer`, `enabled boolean`, `created_at`, `retired_at` | secret length >=32; TTL 5..3600 |
| `app.actor_context_nonces` | `nonce text PK`, `key_id text FK`, `established_at`, `expires_at` | expiry index; single-use nonce |
| `app.actor_sessions` | `backend_pid integer PK`, `server_start timestamptz`, `actor_id uuid`, `tenant_id uuid`, `workspace_id uuid NULL`, `scope`, `established_at`, `expires_at`, `nonce text` | scope tenant/workspace; expiry index; per-backend context |

TAC secrets remain inaccessible to runtime login. `app.fn_actor_establish` and `app.fn_actor_session_clear` are SECURITY DEFINER functions with fixed search_path and strict input validation; no secret is logged or returned.

### 4.6 Tables explicitly excluded

- `app.transactional_inbox`;
- `app.operator_accounts`, `app.support_grants`, `app.analytics_grants`, `app.recovery_log`;
- all TC-0104…TC-0107 business, billing, integration, blob and projection tables;
- W-4 AI credit/settlement bridge tables.

Эти объекты требуют самостоятельных ownership, retention, authorization и rollout решений.

---

## 5. Indexes and database invariants

### 5.1 Required indexes

1. `app.users(login_lower)` unique.
2. `app.tenants(slug)` unique.
3. `app.tenant_memberships(user_id)`.
4. `app.workspaces(tenant_id,slug)` unique; `app.workspaces(id,tenant_id)` unique target.
5. `app.workspace_memberships(user_id)`, `(tenant_id)`, unique scope triple.
6. `app.operations(tenant_id,command_namespace,idempotency_key)` partial unique; system-scope partial unique; `(status,registered_at)` partial reconciliation; `(workspace_id,registered_at)`.
7. `app.operation_receipts(tenant_id,command_namespace,idempotency_key)` partial unique; `(workspace_id,command_namespace,committed_at)`; `(expires_at)` partial.
8. `app.audit_events(tenant_id,occurred_at)`, `(workspace_id,occurred_at)`, `(workspace_id,entity_type,entity_id)` partial.
9. `app.transactional_outbox(status,next_attempt_at,created_at,id)` partial for pending/retry; `(lease_until,created_at,id)` partial for leased; `(tenant_id,created_at)`; unique aggregate tuple partial where sequence is not NULL.
10. `app.actor_context_nonces(expires_at)`; `app.actor_sessions(expires_at)`.
11. W-3 mapping unique indexes on source/target identity pairs.

Индексы создаются обычным `CREATE INDEX` внутри миграционной транзакции на новых/пустых TC tables. `CREATE INDEX CONCURRENTLY` запрещён в этом migration transaction; если production table sizes потребуют concurrent index, это отдельная migration strategy/approval.

### 5.2 DB-enforced invariants

- Tenant fence lock → Workspace fence lock → operation row → domain rows → audit/outbox inserts.
- Fencing generation monotonic; stale expected generation rejects command.
- Composite Tenant/Workspace FKs prevent cross-tenant references.
- Receipt metadata must exactly match operation identity/hash.
- Committed operation and receipt are immutable.
- Outbox event references the operation that created it; operation/tenant/workspace scope must match.
- Lease ownership is fenced by owner/token/generation/expiry.
- Audit is append-only for runtime roles.
- No RLS policy allows runtime app to mutate fence rows; lock-only UPDATE policy uses `WITH CHECK(false)` as in TC-W4-001.
- Runtime roles cannot execute DDL, TRUNCATE, arbitrary DELETE or read TAC key material.

---

## 6. Roles, grants and RLS boundary

### 6.1 Minimal S2-01B role matrix

| Role | Type | Scope / privileges |
|---|---|---|
| `aiws_migrator` | NOLOGIN | Owns `app` schema and foundation objects; DDL/backfill only; no runtime connection |
| `aiws_app` | NOLOGIN group | Runtime command DML under TAC/RLS; no DDL, TRUNCATE, broad DELETE, no TAC secret read |
| `aiws_rls_helper` | NOLOGIN, BYPASSRLS | Narrow owner of SECURITY DEFINER identity/TAC helpers only; no login/members |
| `app_login` | LOGIN deployment principal | Member of `aiws_app`; non-superuser, NOBYPASSRLS, not member of `aiws_migrator`; credentials provisioned outside repository |
| `aiws_worker` | deferred | No worker role/grants in S2-01B; define in S2-01D |
| `aiws_operator`, `aiws_readonly`, `aiws_grant_admin` | deferred | Support/analytics/grant lifecycle not part of this slice |

Migration credentials must connect through a dedicated migrator/deployment principal and may `SET ROLE aiws_migrator`. Do not store passwords or LOGIN role secrets in migration source. If roles are absent, migration fails closed; provisioning them is a separate DBA/bootstrap action.

### 6.2 Minimum grants

- `aiws_app`: SELECT/INSERT/UPDATE on `app.operations`; SELECT on `app.operation_receipts`; INSERT on receipts/audit/outbox; SELECT plus lock-only UPDATE policy on tenant/workspace control rows; execute TAC establishment/clear functions.
- `aiws_app`: no SELECT on `actor_context_keys`, `actor_context_nonces`, `actor_sessions`; no UPDATE/DELETE on audit; no DELETE/TRUNCATE/DDL; no write to control rows.
- `aiws_rls_helper`: execute/read only what the fixed SECURITY DEFINER helpers require; BYPASSRLS is the sole narrow exception and is not granted to LOGIN roles.
- `aiws_migrator`: schema/table ownership and migration DDL; never used by app or worker pool.
- Revoke default PUBLIC privileges on `app` and migration ledger schema.

### 6.3 RLS

S2-01B includes the **minimum RLS required by the existing gated TC runtime**:
- FORCE RLS on operations, receipts, audit_events, transactional_outbox, tenant_control, workspace_control and identity/membership rows used by TAC;
- tenant + workspace predicates anchored to trusted TAC session context;
- TAC tables deny direct runtime access;
- W-4.1 fence policies allow authorized row visibility/row lock while forbidding actual fence UPDATE.

Full operator/support RLS, analytics aggregate functions, worker/system principal, and policies for TC-0104…0107 tables remain out of scope. RLS is defense-in-depth; explicit tenant predicates, composite FKs and transaction fences remain mandatory.

---

## 7. Migration plan and rollout sequence

### Phase 0 — preflight (no DDL)

1. Re-read live `main`, `Coordination`, target CORE branch and open PR inventory; record exact SHAs in implementation report.
2. Confirm `DATABASE_URL` and `AIWS_TXCORE_DATABASE_URL` point to the same physical DB for first rollout; confirm different least-privilege roles only.
3. Confirm PG16/17, UTF8, `pgcrypto` available, `max_prepared_transactions=0`; no prepared transactions are used for ambiguous COMMIT.
4. Confirm `aiws_migrator`, `aiws_app`, `aiws_rls_helper`, `app_login` role provisioning plan; no credentials in repo.
5. Confirm current application schema version 7 and no unknown/partial TC migration ledger. If `migration.schema_migrations` contains TC-0101…TC-0108 from old runner, stop and require explicit ledger adoption plan; do not auto-import.

### Phase 1 — unified migration ledger and version 8

1. Add `migration.schema_migrations` (profile/id/name/checksum/applied_at/applied_by/duration_ms).
2. Record existing application v7 as legacy baseline with NULL checksum and explicit marker.
3. Register immutable v8 checksum for TC Foundation.
4. Compare stored checksum/version prefix before applying; mismatch, unknown row, gap or unexpected future version aborts before DDL.
5. Keep existing application migration lock; no session advisory lock from `migrate.py`.
6. Update `pg_schema_meta.version` monotonically to 8 after successful application.

### Phase 2 — TC identity and fence schema

1. Create `app` schema and ensure pgcrypto is available; revoke PUBLIC access.
2. Create TC identity tables and control rows (7 tables).
3. Add workspace generation to `saas_tenant_workspaces`.
4. Backfill only UUID-compatible W-3 tenants/workspaces; no guessed mappings.
5. Create `app.w3_identity_bridge` and FK/unique constraints.
6. Synchronize W-3 Tenant status/generation and Workspace mapping state/generation to TC control rows; validate every mapped row.
7. Unmapped/non-UUID/orphan rows remain non-active and fail closed.

### Phase 3 — transaction tables and TAC

1. Create operations + operation_receipts + audit_events + transactional_outbox.
2. Add version columns and extended outbox event/lease metadata.
3. Add metadata guards, operation transition guards, committed immutability and outbox operation-scope guard.
4. Create TAC keys/nonces/sessions tables and fixed-search_path security functions.
5. Add aggregate/due/lease/reconciliation/retention indexes.
6. No Inbox table, no worker, no provider side effects.

### Phase 4 — roles, grants and RLS

1. Verify migrator/runtime/helper roles exist and attributes are safe.
2. Set ownership to `aiws_migrator`; revoke PUBLIC grants.
3. Apply minimal runtime grants and TAC function EXECUTE.
4. Apply core RLS/FORCE RLS policies.
5. Apply W-4-001 lock-only fence policies after generic policies.
6. Assert runtime cannot read TAC keys or mutate fence/audit rows.

### Phase 5 — verify and stop

1. Write v8 checksum ledger row and schema version 8 in same migration transaction.
2. Run read-only catalog assertions and migration rerun.
3. Run PG16/PG17 acceptance matrix.
4. Leave `AIWS_TXCORE_RUNTIME_ENABLED` unchanged/off; no route cutover, worker or provider delivery.
5. Produce exact migration ledger, schema inventory, role grants and test artifacts for owner review.

---

## 8. Exact file-by-file implementation plan

| File | Proposed future change | Why / boundary |
|---|---|---|
| `web/lib/server/storage/pg-migrations.ts` | Add version 8 migration registry/checksum; TC foundation DDL; W-3/TC bridge; minimal roles/RLS; preserve xact advisory lock; monotonic schema marker | Sole schema authority; no second runner |
| `infra/txcore/migrate.py` | Replace executable migration path with fail-closed deprecation guard; keep static validation only if needed | Prevent second authority from applying TC DDL |
| `infra/txcore/migrations/TC-0101…TC-0108` | No edits; retain immutable reference slices/checksums; selected objects ported/adapted in TS registry | Preserve provenance; no direct execution |
| `infra/txcore/w4/TC-W4-001-tenant-control-fence-read-policy.sql` | No source edit; port reviewed policy SQL into v8 registry | Needed for existing FOR SHARE fences |
| `infra/txcore/w4/TC-W4-002-ai-usage-operation-integrity.sql` | No edit / no port | Depends on deferred billing/AI tables |
| `infra/saas/w4/W4-003*`, `W4-004*` | No edit / no port to TC profile | W-3 SaaS credit domain remains separate |
| `.github/workflows/w4-txcore-postgres.yml` | Remove Python `migrate.py` execution and direct W-4 SQL apply; bootstrap schema only through TS runner; preserve PG16/17 matrix | CI must test the actual single migration authority |
| `web/tests/txcore-postgres.integration.test.ts` | Use unified TS migration bootstrap; preserve TX-1/TX-2/RLS/TAC tests; add assertions for v8 columns/constraints/bridge | Existing runtime behavior must remain compatible |
| `web/tests/postgres-migrations-concurrency.test.ts` | Extend to concurrent v7→v8 startup, checksum drift, gap/unknown ledger, rollback atomicity | Migration safety |
| `web/tests/saas-foundation-postgres.integration.test.ts` | Add regression assertions for existing W-3 tables and workspace mapping generation; no commercial seed changes | Protect current SaaS foundation |
| `web/tests/pg-safe-harness.test.ts` | Add role attribute/grant checks for migrator/app/helper separation | Ensure disposable tests do not mask privilege failures |
| `web/lib/server/tx/pool.ts` | No S2-01B runtime-gate relaxation; preserve explicit flag and schema/RLS startup checks | Schema installation must not activate runtime |
| `web/lib/server/tx/tm.ts` | No change in S2-01B | Existing TX-1/TX-2 code is compatibility target, not scope for feature expansion |
| `web/lib/server/tx/context.ts` | No change in S2-01B; any mapping/generation propagation change belongs to later runtime slice | No route/context cutover |
| `web/lib/server/storage/postgres.ts`, `types.ts`, `index.ts` | No change | Legacy Storage API remains unchanged |

**New source files:** none required for the initial proposal. Keep migration SQL in the single registry in `pg-migrations.ts`; do not introduce a second SQL migration directory/runner. A later maintainability refactor may split pure migration constants into imported modules only if the runner remains single and ordering/checksum validation remains centralized.

---

## 9. PostgreSQL 16/17 compatibility

The proposed DDL uses features available in both PostgreSQL 16 and 17:

- UUID, BYTEA, JSONB, TIMESTAMPTZ, CHECK/FK/UNIQUE constraints;
- partial and multicolumn indexes;
- `INSERT … ON CONFLICT`;
- transaction advisory locks and row-level locks;
- `SELECT … FOR SHARE` and future `FOR UPDATE SKIP LOCKED`;
- `clock_timestamp()` for future lease logic;
- `NOT VALID` + `VALIDATE CONSTRAINT` for controlled FK/check validation;
- `xid8` / `pg_current_xact_id()` already used by the existing TC receipt design.

No PG17-only feature is required. `gen_random_uuid()` is available in both target majors. `pgcrypto` is required for TAC HMAC; the migration checks availability and does not silently install/alter cluster configuration. `max_prepared_transactions=0` is consistent with the no-2PC ambiguous-COMMIT protocol.

Do not use sequence values as global commit order. Do not treat absence of a receipt on a lagging replica as rollback proof. Do not use session advisory locks for worker ownership.

---

## 10. PG16/PG17 acceptance matrix

All cases run on **real disposable PostgreSQL 16 and PostgreSQL 17**, not mocks. Every case records exact implementation SHA, DB major/minor, migration checksum, schema version, role used and result. Mandatory PG suites must fail, not silently skip, if the DB service/URL is missing.

| ID | Priority | Test / fault injection | Acceptance |
|---|---:|---|---|
| SF-MIG-01 | P0 | Fresh database, unified TS runner | Application v7 baseline + TC v8 created; ledger and schema marker consistent |
| SF-MIG-02 | P0 | Existing v7 database → v8 | Additive upgrade; no existing W-3 table/data/constraint lost |
| SF-MIG-03 | P0 | Two+ independent pools call runner concurrently | One serialized migration; no duplicate relation/type race; all callers see v8 |
| SF-MIG-04 | P0 | Re-run v8 after success | Idempotent; no duplicate rows/indexes/triggers |
| SF-MIG-05 | P0 | Modify expected v8 checksum after ledger applied | Startup/migration fails closed before applying later DDL |
| SF-MIG-06 | P0 | Unknown migration ID, gap or future version in ledger | Fail closed; no partial schema mutation |
| SF-MIG-07 | P0 | Inject SQL error midway through v8 | Entire v8 transaction rolls back, ledger row absent, version not advanced |
| SF-MIG-08 | P0 | Run `infra/txcore/migrate.py` after consolidation | Deprecated runner refuses to apply DDL |
| SF-MIG-09 | P0 | Runtime login attempts CREATE/ALTER/DROP/TRUNCATE | Permission denied |
| SF-MIG-10 | P0 | Existing TC-0101…0108 ledger encountered | Runner refuses unapproved adoption; no duplicate migration |
| SF-ID-01 | P0 | W-3 Tenant UUID maps to TC Tenant UUID | Exactly one active bridge and matching generation |
| SF-ID-02 | P0 | W-3 Workspace ID is valid UUID and matches TC workspace | Mapping and composite FKs validate |
| SF-ID-03 | P0 | Non-UUID W-3 workspace ID | No cast/guess; mapping remains unmapped; TC command admission denied |
| SF-ID-04 | P0 | Tenant A workspace mapped to Tenant B TC row | Composite FK/bridge rejects cross-tenant mapping |
| SF-ID-05 | P0 | W-3 Tenant suspended/closed while TC fence active | Sync updates TC fence/generation; subsequent stale command rejected |
| SF-ID-06 | P0 | Workspace mapping revoked/reapproved concurrently with fence read | Monotonic generation; stale expected generation rejected |
| SF-TEN-01 | P0 | Tenant fence row visible to authorized app TAC context | SELECT/FOR SHARE succeeds |
| SF-TEN-02 | P0 | App role attempts UPDATE Tenant fence | Denied by policy/check; generation cannot be forged |
| SF-TEN-03 | P0 | App role attempts cross-Tenant fence read | Zero rows / denied |
| SF-TEN-04 | P0 | Workspace fence lock under same Tenant | Succeeds only for matching Tenant+Workspace TAC |
| SF-TEN-05 | P0 | Workspace ID from another Tenant | Composite FK/RLS denies association/read |
| SF-REC-01 | P0 | Operations unique idempotency key | One operation per Tenant+namespace+key |
| SF-REC-02 | P0 | Same key, different request hash | Existing operation unchanged; deterministic conflict path remains possible |
| SF-REC-03 | P0 | Request hash version missing/default | Defaults to v1 and matches current `tm.ts` SHA-256 behavior |
| SF-REC-04 | P0 | Receipt metadata differs from operation | Trigger/FK rejects insert/update |
| SF-REC-05 | P0 | Committed operation/receipt UPDATE or DELETE as app role | Denied; immutable committed result |
| SF-REC-06 | P0 | Cross-Tenant receipt read/insert | RLS + composite FK prevent disclosure/association |
| SF-OUT-01 | P0 | Outbox insert with matching operation | Succeeds in same TX-2 |
| SF-OUT-02 | P0 | Outbox references operation from another Tenant/Workspace | FK/trigger rejects |
| SF-OUT-03 | P0 | Invalid lease tuple/status combination | CHECK rejects |
| SF-OUT-04 | P0 | Aggregate sequence duplicate | Unique partial index rejects |
| SF-OUT-05 | P0 | Existing `tm.ts` outbox insert omitting new fields | Defaults/NULLability preserve compatibility |
| SF-TAC-01 | P0 | Valid HMAC TAC assertion + unused nonce | `fn_actor_establish` succeeds |
| SF-TAC-02 | P0 | Replayed nonce / expired assertion / disabled key | Rejected |
| SF-TAC-03 | P0 | App login reads `actor_context_keys` | Permission denied |
| SF-TAC-04 | P0 | App login is superuser/BYPASSRLS or member of migrator | Pool preflight fails closed |
| SF-RLS-01 | P0 | FORCE RLS on all TC core tables | Catalog confirms relrowsecurity + relforcerowsecurity |
| SF-RLS-02 | P0 | `FOR SHARE` fence read under RLS | Authorized row lock succeeds with W4-001 policy |
| SF-RLS-03 | P0 | Unauthorized tenant/workspace context | No row visibility; no side channel |
| SF-REG-01 | P0 | Existing TX-1/TX-2 integration suite | Existing commit/replay/conflict/rollback/concurrency/unknown-COMMIT tests pass unchanged in behavior |
| SF-REG-02 | P0 | Existing W-3 SaaS foundation suite | Existing W-3 schema and commercial/AI credit tables unchanged |
| SF-REG-03 | P0 | `pg-migrations.ts` only; no Python or direct SQL migration invocation | Test harness proves one migration authority |

### Global S2-01B exit criteria

- Every P0 row above PASS on PG16 and PG17.
- Fresh bootstrap and v7→v8 upgrade both PASS.
- Existing TC runtime gate remains OFF; no route or provider path becomes active.
- Existing TX-1/TX-2 tests pass under least-privilege app login.
- No duplicate migration authority; no schema checksum drift.
- No W-3 regression, no cross-Tenant bridge, no non-UUID guessing.
- No tests silently skip.
- Migration artifacts are bound to exact new implementation SHA; old CI/Hosted results are not reused as evidence.

---

## 11. Rollback and operational risks

### 11.1 Rollback

- Application rollback to v7 is supported only while v8 remains additive and old binaries do not require TC objects.
- Do not DROP receipts, operations, audit or outbox rows on rollback.
- Do not decrement Tenant/Workspace generation.
- If v8 DDL fails, transaction rollback leaves no partial v8 ledger row.
- If v8 succeeds but application rollout is reverted, keep schema v8 and leave TC runtime disabled; forward-fix is preferred over destructive down migration.
- If bridge backfill detects ambiguous/mismatched IDs, abort before enabling mapping; do not auto-correct by slug/name.
- Never fall back from TC command path to legacy snapshot write for an operation that may already have registered/committed.

### 11.2 Operational risks

| Risk | Impact | Mitigation / gate |
|---|---|---|
| Different W-3 and TC database DSNs | Fence propagation cannot be atomic; stale Tenant authorization | Same physical DB required for default; otherwise separate approved bridge protocol |
| Non-UUID legacy Workspace/User IDs | Context cannot map to TC UUID identity | Remain unmapped; fail closed; explicit mapping decision |
| Existing duplicate Tenant/Workspace mirrors | Wrong fence row or cross-Tenant association | Preflight parity query; abort on mismatch |
| TC-0108 wholesale copy | Overbroad roles, login allowlist and policies | Selective extraction only; independent role review |
| Two migration runners remain active | Divergent schema histories and partial upgrades | Disable Python runner; CI checks only TS authority |
| RLS policy missing for `FOR SHARE` | Existing TX-2 fails or loses fence visibility | Port W4-001 and test on PG16/17 |
| Hash version not stored | Future canonicalization change breaks idempotency | Add version column; keep v1 vectors immutable |
| Receipt/outbox retention undecided | Premature delete or unbounded growth | No cleanup job until owner retention policy |
| Retry/lease values hardcoded | Retry storm, stale claims, DB exhaustion | Existing defaults are compatibility only; worker stays out of scope |
| Single active app topology vs D-08 | Misread as multi-instance rollout approval | Keep OSD-001; only test concurrency correctness in disposable environments |
| Legacy W-3 write-behind still active | Not commit-before-success | Do not route transactional commands through legacy Storage |

---

## 12. OPEN owner parameters and blockers

The architecture defaults D-01…D-10 are treated as approved direction by the S2-01B task. The following **specific values and implementation dependencies remain OPEN** and must not be invented:

| ID | OPEN item | Recommended default / required decision | Why it remains open |
|---|---|---|---|
| O-01 | Physical DB identity for `DATABASE_URL` vs `AIWS_TXCORE_DATABASE_URL` | Same database, different least-privilege roles | Needed for same-transaction W-3→TC fence bridge |
| O-02 | W-3↔TC identity mapping policy for non-UUID IDs | UUID equality only in first slice; non-UUID unmapped | Existing `tx/context.ts` rejects non-UUID |
| O-03 | User identity/password handling in TC `app.users` mirror | No usable credential copy; approve identity-only provisioning | TC schema contains password columns; W-3 is auth authority |
| O-04 | Request hash canonicalization contract | Freeze current `stable()`+SHA-256 as v1 or approve RFC8785 as v1 before rollout | DB currently stores no hash version |
| O-05 | Receipt result payload maximum size and retention | Minimized JSON result; no cleanup before retention approval | Privacy/legal and replay window |
| O-06 | Outbox delivered/dead-letter retention | No auto-delete until approved | Audit/reconciliation |
| O-07 | Retry max attempts, base/cap, event max age, Retry-After bounds | Configurable bounded policy; numeric values require owner | D-06 values are not numeric-approved |
| O-08 | Lease duration, renewal interval, max delivery time | DB-clock bounded lease; numeric values require owner | D-05 values remain unspecified |
| O-09 | Worker DB role and connection/pool budget | Defer `aiws_worker` until S2-01D; pool budget after topology approval | No worker in S2-01B; OSD-001 single app instance |
| O-10 | RPO/RTO, sync/async replication and failover authority | No zero-RPO claim without matching replication mode | Ambiguous COMMIT/failover proof |
| O-11 | Full RLS/operator/support role policy | Core-only minimum RLS in B; support/analytics later | TC-0108 includes broad security domains |
| O-12 | Mapping generation synchronization trigger ownership | W-3 lifecycle transaction increments source epoch; TC control mirrors in same DB | Every lifecycle writer must use same contract |
| O-13 | Whether migration runner supports one combined profile or explicit app/TC profiles | One TS registry/runner; profiles only if separate DB target is formally approved | Must not reintroduce a second authority |

### Explicit blockers before implementation

1. Confirm the same physical DB requirement or approve a separate cross-DB bridge design.
2. Approve W-3→TC identity/fence mapping and non-UUID behavior.
3. Approve identity-only TC user provisioning (no password credential duplication).
4. Approve minimal RLS/role extraction from TC-0108.
5. Freeze v1 request hash vectors.
6. Provide numeric retention/retry/lease/pool/RPO values where they affect runtime behavior; they are not required to create inert schema columns, but they are required before workers/provider/runtime activation.

---

## 13. Stage boundary after S2-01B

| Stage | Included | Explicitly excluded |
|---|---|---|
| **S2-01B — Schema Foundation** | Unified migration authority; core identity/fence/TAC/operations/receipt/audit/outbox schema; minimal roles/RLS; bridge; PG16/17 schema acceptance | Command route activation, workers, provider delivery, Inbox, billing, AI ledger, blob/search/domain migration |
| S2-01C — Transaction Manager vertical | One selected non-irreversible command; Tenant fence + operation/receipt + domain mutation + audit + outbox atomicity; request hash vectors; unknown-COMMIT recovery | External delivery and broad command cutover |
| S2-01D — Worker state machine | Claim/lease/renew/fence/ack/retry/dead-letter and multi-worker tests | Provider-specific delivery |
| S2-01E — Provider/reconciliation | One selected provider adapter, idempotency key, outcome reconciliation/manual hold | Broad provider expansion |
| S2-01F — Runtime/rollout | Bounded pools, topology, metrics, allowlist, pause/rollback and runbooks | Legacy Storage retirement without separate evidence |
| S2-01G — Expansion | Inbox, additional command domains, billing/integrations/projections/blob migrations | Any scope not separately approved |

---

## 14. Guardrails and final disposition

- `main` is not a target for this document or subsequent S2-01B implementation unless separately authorized.
- Issue #174 remains limited to Tenant isolation regression scope; no Outbox/Storage scope is added to it.
- This document is written only to `Coordination`.
- No application code, SQL, migration, test, workflow, database, secret, runtime flag or deployment was changed while preparing this plan.
- No PG16/17 tests were executed in this documentation-only task; the matrix above is the acceptance contract for a separately approved implementation.
- No external audit was performed.
- **AUDIT-008 = OPEN; AUDIT-009 = OPEN; customer-data admission = NO-GO.**

**Итог:** точный Schema Foundation scope подготовлен. S2-01B implementation is **NOT STARTED / NOT AUTHORIZED** until a separate owner instruction names the implementation branch/ref, grants DDL/code/test/CI scope, and resolves the blocking items in §12.


---

# Review corrections R1–R4 (2026-12-31)

**Статус:** REVIEW CORRECTION — DOCUMENTATION ONLY. Это дополнение уточняет и supersedes противоречащие ему предложения основного текста. Нижеописанные контракты не реализованы и не разрешают реализацию.

## 15. Повторно зафиксированные исходные refs и evidence

| Ref | SHA | Назначение |
|---|---|---|
| main | b93751331bd12a7b7e32db38946447afdaf5383e | W-3 и TC source baseline |
| Coordination до исправления | e0cd37aa6e4022915e926b592cc40756a5f10ce9 | Предыдущий scope и R1 task |
| core/CORE-TENANT-ISOLATION-REGRESSION-20261230 | b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d | Целевой CORE ref; не изменялся |

Проверенные исходники на main:
- web/lib/server/tx/context.ts: transactionContextFromTenantAuthorization, resolveTransactionContextFromRequest, assertTransactionContext. Текущий bridge принимает UUID-подобные userId, tenantId, workspaceId; non-UUID отвергается. actorId напрямую присваивается из context.userId; отдельной User mapping table в этом модуле нет. Перед command execution повторно вызывается resolveRuntimeTenantRequestContext.
- web/lib/server/tx/pool.ts: отдельный AIWS_TXCORE_DATABASE_URL pool и fail-closed AIWS_TXCORE_RUNTIME_ENABLED gate. Комментарий указывает, что W-3 session/membership разрешаются до TC pool. Файл не доказывает, что два DSN указывают на одну физическую БД.
- web/lib/server/tx/tm.ts: executeCommand делает TX-1 operation registration; TX-2 берёт Tenant fence FOR SHARE, затем Workspace fence FOR SHARE; проверяет active status и optional expected generations. Outbox insert передаёт только tenant_id, workspace_id, event_type, payload, created_in_operation. Worker lease/state transition API в этом runtime отсутствует.
- infra/txcore/migrations/TC-0102-schema-A-identity-tenancy.sql: app.users.id UUID, tenant_memberships, workspace_memberships, tenant_control и workspace_control. app.users содержит pass_hash/pass_salt NOT NULL; это не разрешение копировать credentials.
- infra/txcore/migrations/TC-0103-schema-BJ-core-tac.sql: Outbox CHECK допускает pending, delivering, delivered, failed, dead; delivering требует claim_token, delivered требует delivered_at; claim index покрывает pending и failed. Это reference DDL, а не доказательство production worker.
- web/lib/server/storage/pg-migrations.ts: W-3 migration runner, schema version 7 на зафиксированном baseline. Наличие runner не доказывает полный список application/admin/background writers.

**Ограничение evidence:** проверенные символы и DDL подтверждены, но исчерпывающий inventory W-3 lifecycle writers и production database topology не доказаны. Старые тестовые UUID не являются production identity mapping evidence.

## 16. R1 — User identity bridge

<badge>OPEN / BLOCKER</badge>

### Установленные факты

1. W-3 authorization context предоставляет userId как строковый идентификатор; TC actor identity — UUID.
2. transactionContextFromTenantAuthorization проверяет UUID format и напрямую использует W-3 userId как TC actorId. Non-UUID отвергается; отдельной mapping table этот путь не использует.
3. resolveTransactionContextFromRequest повторно разрешает durable Tenant context, но это не доказывает mapping W-3 user row → TC user row или полноту всех membership writers.
4. TC reference app.users имеет UUID PK, уникальный lower-case login и credential columns. Login/email/display name не являются безопасным identity join. Нельзя копировать pass_hash, pass_salt, MFA/TOTP secrets или session credentials.

### Предлагаемый mapping contract (не реализован)

Будущая схема должна включать app.w3_user_identity_bridge:

| Поле | Тип / constraint | Назначение |
|---|---|---|
| w3_user_id | TEXT NOT NULL UNIQUE | Непрозрачный исходный W-3 ID |
| tc_user_id | UUID NOT NULL UNIQUE FK → app.users(id) | Канонический TC actor |
| mapping_state | CHECK pending/active/revoked/quarantined | Admission state |
| source_version | BIGINT NOT NULL CHECK > 0 | Монотонная версия источника |
| created_at, updated_at | TIMESTAMPTZ NOT NULL | Временные отметки |
| last_verified_at | TIMESTAMPTZ NULL | Последняя сверка |
| audit_ref | UUID NULL | Provenance/audit record |

Уникальность в обе стороны запрещает many-to-one и one-to-many mapping. Нельзя генерировать mapping по login/email/name или делать UUID cast. Нельзя считать UUID-shaped W-3 ID доказательством TC user row или принадлежности.

Provisioning создаёт TC user с независимым случайным UUID и identity-only атрибутами. Credential columns остаются непригодными для W-3 credentials. Способ безопасно удовлетворить текущие NOT NULL pass_hash/pass_salt без создания локальной TC credential authority — OPEN и блокирует реализацию app.users mirror.

Mapping нельзя активировать до проверки обеих сторон, уникальности, активного W-3 user и подтверждённого Tenant/Workspace membership. Duplicate, orphan, disabled, revoked, stale-version или ambiguous mapping → quarantine/deny. Автоматический выбор записи запрещён. Revoke не удаляет audit history и не освобождает ID для повторного назначения без owner policy.

### Membership и TAC

TAC assertion несёт actor/tenant/workspace UUIDs. До выдачи assertion backend обязан подтвердить активность User mapping, Tenant membership и Workspace membership в authoritative W-3 context. TC RLS/FK должны дополнительно связывать actor с TC membership для того же Tenant/Workspace. Mapping сам по себе не является authorization grant.

Revoke должен иметь fencing effect: либо W-3 revoke и TC authorization state меняются атомарно в одной физической БД/транзакции, либо TC command admission останавливается до подтверждённой доставки revoke и reconciliation. Неограниченное eventual-consistency окно недопустимо. Текущий повторный resolveRuntimeTenantRequestContext полезен, но не доказывает атомарность между pools/databases или полноту административных и фоновых путей.

### Migration sequence

1. Expand: создать bridge nullable/non-admitting; не включать в command path.
2. Backfill: только точные W-3 source IDs по утверждённому provisioning ledger; не join по login/email/name и не UUID cast.
3. Reconcile: проверить uniqueness обеих сторон, active user, tenant/workspace membership, status/version parity; duplicate/orphan → quarantine.
4. Validate: запретить active mapping без FK/unique/source-version proof; проверить concurrent revoke/provision.
5. Contract: только после owner approval перевести TC context resolution на mapping.
6. Rollback: остановить admission и сохранить bridge/history; не удалять mappings и не перепривязывать actor IDs автоматически.

### R1 acceptance matrix — каждый тест отдельно на PG16 и PG17

| ID | Сценарий | PASS condition |
|---|---|---|
| ID-BRIDGE-01 | Non-UUID W-3 ID с exact provisioned mapping | Единственный TC UUID разрешён; cast отсутствует |
| ID-BRIDGE-02 | UUID-shaped ID без bridge row | Admission denied |
| ID-BRIDGE-03 | Duplicate W-3 ID или TC UUID | Constraint/reconcile fail closed |
| ID-BRIDGE-04 | Orphan W-3 или TC user | Mapping не active |
| ID-BRIDGE-05 | Совпадающие login/email/name разных users | Mapping не создаётся по этим полям |
| ID-BRIDGE-06 | W-3 disabled/revoked при TAC issuance | Команда отклонена |
| ID-BRIDGE-07 | Tenant membership revoked, workspace membership active | Команда отклонена |
| ID-BRIDGE-08 | Workspace membership revoked при ранее разрешённом context | Fence/revalidation блокирует command |
| ID-BRIDGE-09 | Concurrent provision/revoke/replay | Один mapping; stale mapping не восстанавливается |
| ID-BRIDGE-10 | Попытка credential copy | Ни password hash/salt, ни MFA secret не копируются |

**Итог R1: OPEN/BLOCKER.** Mapping contract предложен, но W-3 source ID lifecycle, TC credential-column disposition и полный revoke protocol требуют доказательства/решения.

## 17. R2 — Outbox state machine compatibility

<badge>OPEN / BLOCKER</badge>

### Доказанный baseline

Существующий tm.ts вставляет только tenant_id, workspace_id, event_type, payload, created_in_operation; не задаёт status, attempts, max_attempts, next_attempt_at, locked_by, claim_token, lease_until, last_error или delivered_at. Schema defaults/NULLability обязаны сохранить этот insert.

Reference DDL задаёт:
- status: pending, delivering, delivered, failed, dead;
- delivering ⇔ claim_token IS NOT NULL;
- delivered ⇔ delivered_at IS NOT NULL;
- attempts >= 0, max_attempts > 0;
- claim index по pending и failed.

Нельзя немедленно заменить legacy CHECK новыми status values: это может сломать старые binaries/readers и существующие rows.

### State mapping — семантическая таблица, не автоматический UPDATE

| Legacy state | Proposed worker state | Решение |
|---|---|---|
| pending | pending | Сохранить; claim только после due-time и scope checks |
| delivering + valid token + unexpired lease | leased | Эквивалентность только после доказательства owner/token/lease semantics |
| delivering с missing/expired/inconsistent lease tuple | none | Quarantine/reconciliation; не requeue вслепую |
| delivered + delivered_at | delivered | Terminal success; сохранить |
| failed | retry_scheduled или terminal hold | Не эквивалентно автоматически; нужны provider outcome, attempts и retry policy |
| dead | dead_letter | Возможный terminal аналог только после проверки исторической семантики |
| unknown provider outcome | reconciliation_pending | Hold; не повторять provider call без idempotency/reconciliation |
| Tenant/Workspace paused/quarantined | suspended_hold | Orthogonal hold metadata; исходное delivery state сохраняется |

Нет безопасного автоматического правила failed → dead_letter или delivering → leased. reconciliation_pending и suspended_hold предпочтительно моделировать как отдельные control/hold metadata либо версионированное расширение, не теряя исходный outcome.

### Expand-first и mixed-version policy

**A — Expand:** старый runtime остаётся единственным writer. Добавлять только nullable columns с безопасными defaults; сохранить legacy status CHECK и все старые insert semantics. Не менять claim_token/lease_until/attempts/max_attempts. Новые states не записывать, пока все активные binaries/readers их не поддерживают.

**B — Backfill/reconcile:**
- pending — оставить;
- delivering — сверить claim token, lease deadline, owner и provider idempotency evidence; неопределённость → hold;
- delivered — проверить delivered_at; inconsistency → quarantine;
- failed — классифицировать provider outcome и retry eligibility; unknown → hold;
- dead — подтвердить terminal semantics; не resurrect;
- не делать destructive rewrite; сохранять исходный state и audit trail.

**C — Validate:** проверить все rows/constraints; legacy tm.ts minimal insert должен проходить на expanded schema; worker допускается только отдельным S2-01D approval.

**D — Contract:** не удалять legacy states/columns и не сужать CHECK до доказанного отсутствия старых binaries и старых rows. Это не S2-01B.

### Mixed-version matrix

| Writer/reader | Expanded schema | Legacy-only schema | New states present |
|---|---|---|---|
| Legacy tm.ts insert | PASS только при safe defaults и legacy CHECK | PASS | BLOCK если новые mandatory fields/status CHECK несовместимы |
| Legacy reader | PASS при сохранении старых полей/states | PASS | BLOCK до доказательства обработки новых states |
| New worker, legacy rows | Read/compat mode; unknown rows hold | Не запускать | n/a |
| New worker, new states | После upgrade всех readers | Не запускать | Только после explicit version gate |
| Rollback to old binary | Только пока новые states не записываются | PASS | BLOCK без проверенного forward repair |

### Pause / rollback

Pause запрещает новые claims и renewals, но не меняет delivered и не удаляет backlog. Unknown provider outcome → reconciliation hold, не pending. Rollback выключает worker/claims и сохраняет rows, tokens, attempts, provider refs и audit events. Нельзя массово сбрасывать delivering в pending без доказательства отсутствия provider side effect.

### R2 acceptance matrix — каждый тест отдельно на PG16 и PG17

| ID | Сценарий | PASS condition |
|---|---|---|
| OUT-COMP-01 | Legacy tm.ts insert без worker columns | Успех, defaults сохраняют прежнюю семантику |
| OUT-COMP-02 | Все пять legacy statuses | Rows читаются без rewrite |
| OUT-COMP-03 | New nullable columns + old binary | Старый insert/reader не ломается |
| OUT-COMP-04 | Old binary встречает new status | New status не пишется до доказанной reader compatibility |
| OUT-MIG-01 | delivering с активной lease | Owner/token/deadline сохранены; нет duplicate claim |
| OUT-MIG-02 | delivering с expired/missing lease | Quarantine/reconcile, не слепой requeue |
| OUT-MIG-03 | failed с известным transient provider error | Retry только по утверждённой policy |
| OUT-MIG-04 | failed с unknown provider outcome | Hold; повтор provider call запрещён без reconciliation |
| OUT-MIG-05 | dead legacy row | Не requeue; terminal evidence сохранён |
| OUT-MIG-06 | delivered без delivered_at или обратная inconsistency | Validation fail closed |
| OUT-MIG-07 | Pause/rollback во время claim/delivery/unknown COMMIT | Backlog/evidence сохранены |
| OUT-MIG-08 | Duplicate/reordered worker event | Idempotent transition; stale fencing token rejected |

**Итог R2: OPEN/BLOCKER.** Legacy contract и compatibility rules зафиксированы, но новая state machine блокирована до проверки всех readers/writers, provider idempotency и выбора metadata/status representation.

## 18. R3 — Tenant/Workspace lifecycle synchronization completeness

<badge>OPEN / BLOCKER</badge>

### Наблюдаемые пути и границы доказательства

- TC command path в web/lib/server/tx/tm.ts читает Tenant control row, затем Workspace control row FOR SHARE; сам lifecycle writer не является.
- TC reference schema TC-0102 содержит tenant_control/workspace_control с status/generation и FK, но это не доказывает, что каждый W-3 lifecycle writer обновляет их.
- web/lib/server/storage/pg-migrations.ts описывает W-3 schema migration, но не полный список application/admin/background writers.
- web/lib/server/tx/context.ts повторно разрешает runtime Tenant context, но не заменяет writer inventory.

**Не подтверждено:** исчерпывающий список API routes, server actions, admin/operator operations, scheduled jobs, import/seed scripts, direct SQL paths, maintenance tools, membership writers и всех Workspace mapping writers. Поэтому нельзя заявить, что все каналы закрыты. До repository-wide inventory R3 остаётся BLOCKER.

### Обязательный writer registry

CORE должен заполнить исчерпывающую таблицу по каждому writer с точным path:symbol, transaction boundary и тестом:

| Mutation domain | Required inventory | Required sync guarantee |
|---|---|---|
| Tenant create/status/close | API, admin/operator, scripts, imports, direct DB | Одна physical DB transaction: W-3 source epoch + TC tenant fence; иначе deny |
| Tenant generation/recovery | recovery/admin/background workers | Monotonic increment и atomic mirror |
| Workspace create/map/status/archive | routes, settings, migration/backfill, admin | Atomic mapping + workspace fence; composite Tenant ownership |
| Workspace generation | все lifecycle/recovery writers | Monotonic increment на security-relevant change |
| Tenant membership grant/revoke/role/status | invite/accept/remove/role change/admin/import | Revoke виден до следующей TC command admission |
| Workspace membership grant/revoke/role/status | workspace API/admin/background | Revoke/role downgrade fencing; не полагаться на старый ALS context |
| Identity mapping provision/revoke | provisioning/admin/reconcile | Unique mapping, append-only audit, deny on stale/ambiguous |
| Operator/support override | operator/admin tools | Не обходить Tenant/Workspace fence; audited capability и expiry |

Любой непроверенный путь считается потенциальным bypass.

### Sync protocol

Предпочтительный протокол — одна physical PostgreSQL DB и одна transaction boundary для W-3 lifecycle mutation + bridge/membership version update + TC fence status/generation. Это единственный предложенный способ обеспечить немедленную атомарную fencing гарантию без distributed transaction.

Если W-3 и TC используют разные физические DB, transactional outbox/consumer обеспечивает eventual delivery, но не атомарный revoke. Тогда command admission должен fail closed для scope с pending/unknown sync marker. Consumer unavailable, reorder, duplicate или unknown COMMIT → Tenant/Workspace остаётся non-admitting до reconciliation.

Допустимая stale authorization window = **0**. Если нулевая гарантия не доказана, TC command admission запрещён. Нельзя предполагать синхронность consumer.

### Lock order, idempotency, recovery

Нормативный порядок для lifecycle transaction:
1. Tenant source/control row;
2. Workspace source/control row;
3. identity/membership mapping rows;
4. dependent audit/outbox records.

Порядок совпадает с текущим TX-2 Tenant → Workspace. Все writers должны соблюдать его. Deadlock retry допустим только для безопасной idempotent mutation. Unknown COMMIT не считается rollback. Sync event содержит monotonic source generation/version и unique event ID; consumer отвергает stale versions, поглощает duplicates и никогда не применяет lower generation поверх higher.

Consumer unavailable/lagging, reconciliation incomplete или source/TC mismatch → deny state и блокировка command admission. Recovery: перечитать authoritative source, сравнить generation/status/membership, audited repair, затем explicit re-enable.

### Bootstrap / continuous reconciliation

1. Consistent snapshot source identities/membership/lifecycle.
2. Создать mapping/fence rows non-active.
3. Проверить Tenant/Workspace ownership, uniqueness и monotonic generations.
4. Применить delta от snapshot watermark; duplicate/reordered events не понижают generation.
5. Full parity check; mismatch → quarantine.
6. Admission только для reconciled scope.
7. Непрерывно сверять source epoch, bridge, membership и fence state.
8. После crash/unknown COMMIT восстановить по durable source generation + event ledger; неизвестный исход → deny до reconciliation.

### R3 acceptance matrix — каждый тест отдельно на PG16 и PG17

| ID | Сценарий | PASS condition |
|---|---|---|
| LIFE-01 | Tenant suspend/close through every discovered writer | Atomic TC fence update или deny до следующей команды |
| LIFE-02 | Workspace revoke/archive through every writer | Нет active stale workspace fence |
| LIFE-03 | Tenant membership revoke/role downgrade | Старый TAC context не авторизует следующую команду |
| LIFE-04 | Workspace membership revoke/role downgrade | ALS-only stale authorization отсутствует |
| LIFE-05 | Concurrent Tenant + Workspace lifecycle updates | Общий lock order, no stale generation |
| LIFE-06 | Duplicate sync event | Idempotent no-op |
| LIFE-07 | Старое generation после нового | Rejected; generation не уменьшается |
| LIFE-08 | Consumer unavailable/delayed | Admission denied |
| LIFE-09 | Crash before/after source COMMIT и unknown COMMIT | Reconcile source of truth; no optimistic activation |
| LIFE-10 | Admin/operator/background/direct SQL writer | Включён в registry и соблюдает тот же fence contract |
| LIFE-11 | Bootstrap с orphan/duplicate mapping | Quarantine; no guessed join |
| LIFE-12 | Continuous reconciliation detects drift | Deny/quarantine и audited recovery |

**Итог R3: OPEN/BLOCKER.** Atomic same-DB protocol и lock order предложены, но физическая DB identity и исчерпывающий lifecycle writer inventory не доказаны. Нельзя заявлять bounded eventual consistency; при drift admission запрещён.

## 19. R4 — Canonical authority matrix

<badge>OPEN / BLOCKER</badge>

Матрица ниже — целевой контракт для решения, не утверждение о полностью реализованной архитектуре.

| Entity/property | Proposed canonical authority | W-3 representation | TC representation | Trust/admission rule |
|---|---|---|---|---|
| User authentication/credentials | W-3 auth/session subsystem | Existing user/session ID, TEXT-capable | app.users.id UUID as actor mirror | W-3 authenticates; TC gets identity-only mapping |
| User canonical identity | W-3 user ID + explicit bridge | Opaque TEXT ID | UUID FK through w3_user_identity_bridge | UUID equality is not mapping proof |
| Tenant identity | W-3 SaaS Tenant record | UUID in current SaaS schema | app.tenants.id UUID | Explicit one-to-one bridge/FK; no slug/name join |
| Tenant status/generation | W-3 lifecycle source | Tenant status + generation_epoch | app.tenant_control.status/generation | Atomic same-DB mirror or fail-closed protocol |
| Workspace identity | W-3 Workspace/control-plane record | Legacy workspaces.id TEXT; saas_tenant_workspaces.workspace_id | app.workspaces.id UUID | Explicit mapping; non-UUID unmapped; composite Tenant FK |
| Workspace status/generation | W-3 lifecycle source; source generation not established in reviewed evidence | status/mapping + proposed generation | app.workspace_control | No admission until source epoch/TC parity proven |
| Tenant membership | W-3 authorization source | W-3 membership rows/context | app.tenant_memberships mirror | Current grant/revoke version required |
| Workspace membership | W-3 authorization source | W-3 membership rows/context | app.workspace_memberships mirror | Composite FK to same Tenant membership; revoke blocks command |
| TAC assertion | Trusted backend issuer | Derived after W-3 durable authorization | Signed actor/tenant/workspace UUID context | Request body never supplies IDs |
| Operation/receipt/audit/outbox | TC transaction boundary | Not canonical command ledger | app.operations, receipts, audit, outbox | Atomic TX-2; no legacy write-behind fallback |

Authentication authority, identity mapping authority, membership authorization authority and command ledger are separate. Tenant/Workspace ID equality does not prove ownership; composite FK and active membership/fence checks are required. W-3 Workspace IDs are described in existing report as TEXT while TC IDs are UUID. Non-UUID remains unmapped. W-3 user_id is TEXT-capable and requires explicit mapping. W-3 Tenant generation_epoch is present; Workspace generation source and all mutation writers remain to be established.

### Required future constraints/indexes

- Unique w3_user_id and unique tc_user_id in User bridge.
- Unique one-to-one Tenant mapping and Workspace mapping; composite uniqueness (tc_workspace_id, tc_tenant_id).
- Composite FKs for Workspace→Tenant, Workspace membership→Workspace+Tenant, and Workspace membership→Tenant membership.
- FK from active user bridge to TC user; active mapping requires verified source version and audit provenance.
- Explicit state CHECKs; duplicate/orphan/unverified records cannot be active.
- Reverse lookup indexes by TC UUID and reconciliation indexes by mapping state/source version.
- No direct FK from TEXT W-3 IDs to UUID TC IDs; bridge is the typed boundary.

## 20. Consolidated migration, mixed-version and rollback gates

| Phase | Required action | Exit gate |
|---|---|---|
| Expand | Add nullable bridge/epoch/Outbox metadata; preserve old CHECK/status and insert defaults | Old tm.ts insert and readers remain valid |
| Backfill | Exact ID mapping only; no login/email/name matching or guessed UUID cast; rows non-admitting | Duplicate/orphan/non-UUID quarantined |
| Reconcile | Compare User/Tenant/Workspace/membership/status/generation and Outbox state/lease/provider evidence | No unexplained mismatch; unknown outcome held |
| Validate | Validate FK/unique/check constraints and all source writers; PG16/PG17 suites | Zero unclassified rows; all writer paths covered |
| Contract | Only separately approved after all binaries/workers/readers upgraded | No old binary can encounter unsupported state |
| Rollback | Pause admission/worker; retain rows, mappings, leases, receipts and audit; forward repair preferred | No destructive downgrade or backlog loss |

Until all active binaries are known and tested, only additive nullable schema changes with legacy-compatible defaults are permitted. New Outbox statuses must not be written. Rollback to legacy binaries is blocked after new states are persisted unless a tested compatibility/forward-repair path exists.

## 21. Residual owner decisions and blockers

| ID | Owner decision required | Blocked consequence |
|---|---|---|
| O-R1-01 | Approve User mapping authority and provisioning lifecycle | No User bridge activation |
| O-R1-02 | Resolve TC app.users pass_hash/pass_salt NOT NULL without credential duplication | TC identity schema cannot be safely provisioned |
| O-R1-03 | Approve revoke/membership freshness and atomicity protocol | No TC command admission for mapped users |
| O-R2-01 | Approve Outbox schema representation: additive metadata vs versioned status | No new status writes |
| O-R2-02 | Establish provider idempotency/reconciliation evidence for in-flight/failed rows | Unknown outcomes held; no automatic retry |
| O-R2-03 | Identify all old/new readers and binaries in rollout topology | No contract phase or new worker |
| O-R3-01 | Confirm DATABASE_URL and AIWS_TXCORE_DATABASE_URL resolve to same physical DB, or approve alternative protocol | No atomic lifecycle bridge claim |
| O-R3-02 | Complete exhaustive inventory of all Tenant/Workspace/membership writers | No lifecycle synchronization sign-off |
| O-R3-03 | Approve reconciliation monitoring/SLA; security staleness target remains zero | If zero cannot be guaranteed, command admission remains disabled |
| O-R4-01 | Confirm canonical source ownership for User/Tenant/Workspace/memberships | No identity/membership cutover |
| O-R4-02 | Define Workspace source generation and every incrementing event | No Workspace generation parity claim |
| O-R4-03 | Approve mapping retention/reassignment and audit policy | No mapping reuse/reassignment |

## 22. Changelog and final disposition

- 2026-12-31 — R1–R4 correction: User bridge proposal and credential prohibition; legacy/new Outbox mapping and mixed-version rules; Tenant/Workspace sync protocol and writer-inventory blocker; canonical authority matrix; phased migration/rollback gates; PG16/PG17 acceptance scenarios; owner blockers.
- This addendum supersedes any earlier implication that Tenant/Workspace bridge alone closes identity synchronization or that new Outbox statuses can be added without mixed-version migration.
- R1–R4 are **OPEN/BLOCKER**, not CLOSED WITH EVIDENCE: contracts and test plans are explicit, but inspected repository evidence does not establish production mappings, exhaustive lifecycle writers, physical DB identity or provider delivery semantics.
- No tests or migrations were executed. PG16/PG17 rows are planned acceptance tests, not passing results.
- Only this Markdown document on Coordination is changed. No source code, DDL, migration, test, workflow, runtime flag, DB, deployment, CORE branch, main or Issue #174 is changed.
- AUDIT-008 = OPEN; AUDIT-009 = OPEN; customer-data admission = NO-GO.
- **S2-01B implementation remains NOT STARTED / NOT AUTHORIZED.** Separate owner approval and closure of blockers are required before implementation.


## SaaS scale clarification — platform governance vs. tenant operations (2026-12-31)

This clarification is normative for interpreting this document and the S2-01B workstream.

**Core principle: the platform must scale customer management automatically; it must not require manual human approval for every new Tenant, Workspace, or end user.** The SaaS customer population is open-ended. A finite list of named customer contacts, deputies, communication channels, or per-customer approval deadlines is neither a prerequisite for platform architecture nor a scalable operating model.

### Two separate governance planes

1. **Platform-level governance (finite, internal):** D1–D10 are decisions about the platform's global identity, tenancy, security, database, Outbox, provider-delivery, rollout and operational contracts. They are reviewed by the accountable internal platform roles named in this document. Such decisions are made at platform/design/policy boundaries, not repeated for each customer. Named owners, reviewers, evidence and approvals in R5–R7 refer only to these internal platform responsibilities.
2. **Tenant-level operations (open-ended, automated):** ordinary Tenant/Workspace/user lifecycle is executed by product workflows and machine-enforced policy. The platform must support idempotent provisioning, tenant isolation, delegated Tenant administration, membership/role changes, revocation, audit, reconciliation and safe retries without a central human approval per customer or user. Tenant administrators manage their own authorized users and workspaces within platform-defined limits and permissions.

### Required architectural behavior

- Tenant signup/provisioning and Workspace/user onboarding follow a versioned, deterministic policy and idempotent workflow; retries and ambiguous outcomes reconcile against durable state rather than create duplicates.
- Authorization is enforced from canonical identity, Tenant/Workspace ownership, membership and lifecycle state. Customer-supplied identifiers or client-side assertions never grant authority.
- Delegated Tenant administrators may perform only explicitly authorized tenant-scoped actions. Platform operators retain separate, narrowly scoped, audited break-glass capabilities; routine customer administration must not depend on them.
- Suspension, revocation, role downgrade and deletion propagate through the established fencing/reconciliation contract. If authoritative state is stale, ambiguous or unavailable, affected operations fail closed; this is an automated safety gate, not a request for manual approval for every customer.
- Human approval is reserved for platform-wide policy/architecture decisions, exceptional risk or support interventions, and explicitly controlled production rollout/enablement gates. It is not a per-Tenant onboarding prerequisite.
- Capacity, quotas, abuse controls, billing state and compliance gates, where applicable, are evaluated by explicit platform policy and automated controls; any exception path must be narrow, auditable and separately authorized.

### Interpretation of D1–D10 and R5–R7

D1–D10 remain platform-level owner decisions. R5 records their internal decision status; R6 packages those internal decisions for governance review; R7 tracks internal platform decision delivery/response only. R5–R7 must not be used to create or maintain a roster of every customer's users, tenant administrators, deputies or communication channels, and must not imply manual approval of each customer lifecycle event. Any references to named owners, deputies, channels or deadlines apply only to internal platform governance roles and only where governance actually requires them.

This clarification does not fabricate owner approvals, close R1–R4, prove production topology, authorize implementation, change customer-data admission, or waive required security/DBA/Infrastructure evidence. Existing technical blockers and approval gates remain unchanged except that per-customer human approval is explicitly not a platform requirement.
