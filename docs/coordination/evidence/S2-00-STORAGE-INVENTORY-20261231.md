# S2-00 — Storage inventory и фиксация текущего контракта

**Дата:** 2026-12-31  
**Статус:** INVENTORY COMPLETE / CONTRACT FREEZE PARTIAL — owner decisions required  
**Режим:** read-only source/document inspection; внешний Tenant-аудит отложен по указанию владельца  
**Repository:** avsuglobov/Var3-Qwen  
**Проверенный baseline:** `main@b93751331bd12a7b7e32db38946447afdaf5383e`  
**Coordination baseline на начало работы:** `Coordination@77caf8ad5c5ff2496f7360d72dcf8f668934d717`

## 1. Решение о последовательности

По указанию владельца проект продолжает Storage-подготовку без передачи Tenant evidence на внешний аудит на текущем этапе.

Это разрешает выполнить S2-00 как read-only inventory и зафиксировать фактический текущий контракт. Это **не** означает:
- закрытие AUDIT-008/009;
- PASS независимого Tenant review;
- разрешение на customer-data admission;
- утверждение физического DDL, миграций или реализацию S2-01;
- разрешение на изменение продуктового кода, тестов, workflow или инфраструктуры.

AUDIT-008/009 остаются OPEN; customer-data admission остаётся NO-GO до отдельного решения владельца. Результат S2-00 не подменяет независимую проверку.

## 2. Проверенные источники и точные refs

Все перечисленные ниже файлы прочитаны из `main` на baseline SHA выше.

| Источник | Blob SHA | Область |
|---|---|---|
| `docs/architecture/TRANSACTIONAL_CORE_ARCHITECTURE_DECISION.md` | `f76025252ffb9ed6aa1461cbbc50a2c4cd678e84` | Целевая архитектура Transactional Core, инварианты, логическая модель, outbox, fencing, открытые решения |
| `web/lib/server/storage/types.ts` | `380a59be23dfca5879b5b7ecd96d79910655e978` | Текущий синхронный StorageDriver API |
| `web/lib/server/storage/index.ts` | `2464d2533859b50194daa3e411ca92beefe5c338` | Выбор драйвера |
| `web/lib/server/storage/postgres.ts` | `8f60ab3c67d7116a8c2a9994a609984f72cda93f` | PostgreSQL mirror, write queue, retries, flush, transactions, health |
| `web/lib/server/storage/pg-migrations.ts` | `049b92785bfb51384ad6cdc0a996e04a8b4e568d` | Application schema, PG_SCHEMA_VERSION=7, migration locking |
| `web/lib/server/store.ts` | `af7951f9815784fcd47f025707c0b0af2530a537` | Process-local store singleton, Workspace engines, search debounce |
| `web/lib/server/storage/shutdown.ts` | `f4305dca5da0afa4ccb78e73641fd41614246458` | Shutdown flush contract |
| `docs/architecture/POSTGRES_DURABLE_STORAGE_REMEDIATION_PLAN.md` | `f9a9d6e648f3f9c85faf784a11a2f949d6072a72` | Исторический документ; явно superseded Transactional Core |

Исторический C+B remediation plan не является актуальным целевым ТЗ. Его сценарии допустимо использовать как тестовые входы только после повторной проверки применимости к Transactional Core.

## 3. Фактический текущий storage path

### 3.1 Driver и runtime

- `StorageDriver` сохраняет интерфейс `StorageLike` с синхронными `getItem/setItem/removeItem`; `close()` может быть async.
- Выбор backend делается через storage factory: PostgreSQL, SQLite или file режимы.
- `store.ts` содержит process-local singleton, отдельные Workspace engines и process-local search debounce.
- PostgreSQL driver держит process-local Maps для KV mirror, blobs и search docs.
- Workspace identity для отложенных KV writes фиксируется при enqueue, а не читается из ALS позже.
- Текущий путь snapshot сохраняет данные через `workspace_kv`; blob bytes идут в `blobs`; search projection — в `search_docs`.

### 3.2 Write-behind и подтверждение

В `postgres.ts`:
- `setItem` сначала обновляет in-memory mirror, затем ставит операцию в process-local очередь.
- Очередь сериализуется локальным Promise chain и выполняет ограниченные retry для временных ошибок.
- Retry delay сейчас линейный: base delay × номер попытки; это не durable scheduler и не exponential backoff.
- Ошибки фоновой записи сохраняются в process-local failures; `flush()` сообщает о них вызывающему коду.
- `transaction()` сначала ожидает drain очереди и блокируется при накопленных write failures, затем выполняет отдельную PostgreSQL-транзакцию.
- Это не превращает legacy `setItem` в commit-before-success контракт: синхронный вызов сам по себе не ждёт commit.
- `shutdown.ts` пытается выполнить flush на SIGTERM/SIGINT в ограниченное время; это graceful shutdown, а не восстановление уже потерянной process-local очереди после аварийного завершения.

### 3.3 Schema и migrations

- Application schema version: `PG_SCHEMA_VERSION = 7`.
- Инициализация миграций сериализуется PostgreSQL transaction advisory lock; это защищает конкурентный DDL startup, но не обеспечивает сериализацию runtime writes разных процессов.
- Схема включает Workspace-scoped `workspace_kv`, `blobs`, `search_docs`, реляционные таблицы и Tenant control-plane сущности.
- В просмотренной application migration нет зафиксированного Transactional Core outbox/receipt/inbox runtime contract. Архитектурный документ описывает их как логические целевые сущности, а не утверждённую физическую схему.
- Отдельный пакет `infra/txcore/migrations/TC-0101…TC-0108` и W-4 расширения не следует автоматически считать той же migration authority, что `pg-migrations.ts`; overlap/ownership/order требуется явно зафиксировать.

## 4. Зафиксированный текущий контракт (AS-IS)

1. Legacy snapshot API остаётся синхронным по интерфейсу, но PostgreSQL persistence для KV/blob/search использует асинхронный process-local write-behind.
2. In-memory mirror является runtime cache, но в legacy API может быть прочитан до подтверждения PostgreSQL commit.
3. Queue ordering и retries ограничены одним процессом; очередь, failure list, counters и pending timers не являются durable state.
4. Graceful shutdown flush не покрывает SIGKILL, crash, OOM, host loss или потерю процесса до завершения flush.
5. Advisory migration lock защищает только migration startup; он не доказывает multi-process data consistency.
6. Tenant/Workspace scoping присутствует в storage schema/path, но это не доказывает полноту Tenant authorization/fencing для всех routes/workers/raw SQL consumers.
7. Search является derived projection; debounce/rebuild в текущем store process-local.
8. Outbox/worker, operation receipts и inbox описаны на уровне целевой архитектуры Transactional Core, но не являются доказанным свойством текущей legacy очереди.

## 5. Целевой контракт (TO-BE) — архитектурные инварианты, не DDL

На основании принятого `TRANSACTIONAL_CORE_ARCHITECTURE_DECISION.md` зафиксировать следующие инварианты для будущего S2-01 и следующих storage slices:

- PostgreSQL — source of truth для транзакционного бизнес-состояния.
- Commit-before-success: команда подтверждает успех только после требуемого COMMIT.
- Доменное изменение, operation receipt, audit record и outbox event атомарны в одной транзакции, если принадлежат одной бизнес-операции.
- Idempotency durable и scoped по Tenant/command scope; тот же key + другой request hash — conflict.
- Outbox публикует только committed intents; внешняя доставка выполняется вне открытой бизнес-транзакции и допускает повтор.
- Worker claims/lease/recovery должны быть durable и конкурентно безопасны между процессами.
- Tenant/Workspace fencing проверяется PostgreSQL в той же транзакции, что и изменение.
- Unknown COMMIT остаётся unknown до reconciliation; обычный SELECT/read-back не объявляется доказательством rollback.
- Очереди, retries, locks, транзакции и фоновые операции ограничены; ошибки не теряются молча.
- Search/cache/analytics — rebuildable projections, не source of truth.
- File/SQLite режимы не становятся неявным fallback для SaaS Tenant data.

Эти инварианты не утверждают имена таблиц, конкретные типы полей, индексы, RLS policy, lease SQL, worker topology или ambiguous-COMMIT алгоритм.

## 6. Открытые решения — contract freeze не завершён

До физического дизайна и S2-01 требуется решение/доказательство по пунктам:

1. Deployment topology: число процессов/реплик на одну БД, pool limits, runtime DB role и connection pooling.
2. Canonical migration authority: application migrations vs TXCore migrations; overlap, sequencing, ownership, rollback.
3. Legacy snapshot: временный compatibility boundary, срок жизни, dual-read/write prohibition и постепенный cutover.
4. Tenant/Workspace ownership matrix для каждой сущности, включая tenant-only и workspace-scoped records.
5. Fencing: control-row model, epoch source, lock mode/order, взаимодействие с Tenant lifecycle и stale workers.
6. Durable idempotency: receipt schema, request hash canonicalization, retention, concurrent conflict protocol.
7. Outbox: event identity, payload/versioning, aggregate ordering, claim/lease ownership, lease extension, retry schedule, terminal/dead-letter state, delivery receipts.
8. Delivery semantics: at-least-once boundary, downstream idempotency contract, unknown provider outcome and reconciliation.
9. Ambiguous COMMIT: минимальная поддерживаемая PG версия, prepared transactions, transaction status retention and proof protocol.
10. Inbox: provider event identity, deduplication scope, response/ack timing and replay.
11. Blob atomicity, orphan cleanup, GC and object storage boundary.
12. Search projection checkpoint, ordering, replay and rebuild.
13. Backup/PITR, restore drills, RPO/RTO, retention, encryption/key custody, observability and incident procedures.
14. RLS and DB roles, including runtime vs migration/service identity.
15. Safe rollout/rollback and historical data inventory/backfill; no production/shared DB inspection or DDL authorized by this S2-00.

## 7. S2-00 outcome

**Inventory: COMPLETE for the listed source set at exact baseline SHA.**

**Contract freeze: PARTIAL.** AS-IS contract and target invariants are recorded. Physical schema, migration ownership, deployment topology, ambiguous-COMMIT protocol and detailed outbox/worker semantics remain unresolved and require owner decisions/design evidence.

**S2-01: NOT AUTHORIZED / NOT STARTED.** No implementation, tests, migration, workflow, fixture, database connection, CI run, branch, PR or code change was performed as part of this inventory.

## 8. Proposed next step

Prepare a bounded S2-01 design proposal (not implementation) covering:
- operation receipt and idempotency;
- outbox event schema and transactional insertion boundary;
- worker claim/lease/fencing/recovery state machine;
- retry/backoff/dead-letter;
- provider idempotency and unknown delivery outcomes;
- Tenant ownership and transaction fencing;
- PG16/PG17 integration/fault-injection acceptance;
- migration authority, rollout/rollback and operational observability.

Before implementation, obtain explicit owner approval for the specific S2-01 scope. Keep AUDIT-008/009 OPEN and customer-data admission NO-GO until their separate acceptance gate is resolved.
