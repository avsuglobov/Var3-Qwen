# CORE / STORAGE-001 — Storage architecture handoff

- **Task ID:** STORAGE-001
- **Роль:** CORE — Architecture, Backend, Security, DB and Storage
- **Статус:** Готова к проверке (архитектурный handoff; не является owner acceptance)
- **Дата:** 2026-12-26
- **Рабочая ветка:** `core/STORAGE-001`
- **База анализа / main SHA:** `338685f285629ebe1a45ffdf2e6877d0f839a65e`
- **Task branch SHA до handoff:** `338685f285629ebe1a45ffdf2e6877d0f839a65e`
- **Coordination SHA:** `6b83a8d686072b408d6c4b8d93e6a75a955fbb7e`
- **Roadmap blob:** `8ce15d5c4b121472ab761c5521efaa4f474e6174`
- **Mandatory gate blob:** `1d8da1c0b837344b87f52a8aa5352f3b2a56cd20`
- **Task prompt blob:** `6a2c823e78d03f52adac6d105f3a2151510f79d1`
- **Результирующий файл:** `docs/coordination/handoffs/inbox/CORE-STORAGE-001.md`

## 1. Executive summary

**Рекомендация CORE: текущий PostgreSQL Storage — BLOCKED для shared SaaS multi-instance deployment.**

Главные причины, подтверждённые кодом:

1. Основной StorageDriver имеет синхронный интерфейс, а PostgreSQL-драйвер хранит KV/blob/search mirrors в памяти процесса и пишет изменения через локальную очередь write-behind. Обычная мутация может вернуть управление до PostgreSQL COMMIT.
2. Загрузка состояния выполняется при старте процесса. Два независимых процесса могут иметь разные версии одного Workspace snapshot. В коде нет межпроцессной invalidation/version fence для KV snapshot.
3. KV хранится как полный JSON snapshot в `workspace_kv`; конкурентная запись целого snapshot создаёт риск lost update. Локальная сериализация очереди одного процесса не сериализует другие процессы.
4. Blob bytes хранятся в PostgreSQL BYTEA, но также в локальном Map. GC принимает решение по локальному mirror и ставит DELETE в локальную очередь.
5. Search использует локальные документы/очередь и выполняет замену индекса через DELETE + отдельные INSERT без единой транзакции и durable outbox/version.
6. Application backup — локальные файлы JSON и необязательная физическая копия драйвера. PostgreSQL PITR/WAL + restore в отдельную среду в текущем коде/тестах не доказаны.
7. Startup migration advisory lock сериализует DDL между независимыми pools, но не обеспечивает runtime write consistency.

Это **архитектурные риски и несовместимости с multi-instance**, а не утверждение о воспроизведённой атаке или доказанном production-инциденте. В рамках задания тесты и БД не запускались.

## 2. Baseline и проверка стартовых условий

### 2.1 Live refs

| Ref | SHA / результат | Проверка |
|---|---|---|
| `main` | `338685f285629ebe1a45ffdf2e6877d0f839a65e` | Live main |
| `core/STORAGE-001` | `338685f285629ebe1a45ffdf2e6877d0f839a65e` | Compare с main: identical, 0 ahead / 0 behind |
| `Coordination` | `6b83a8d686072b408d6c4b8d93e6a75a955fbb7e` | Live Coordination |
| Merge base Coordination/main | `749a4048ad5149a409767a757aa6336c1cc1f78d` | Истории diverged; Coordination не объединять с main |

Ветка `core/STORAGE-001` уже существовала и совпадала с live main. Rebase/merge/branch creation не требовались и не выполнялись.

### 2.2 Прочитанные документы Coordination

Прочитаны текущие версии:
- `README.md`;
- `AGENT_MANDATORY_GATE.md`;
- `MASTER_DEVELOPMENT_ROADMAP.md`;
- `PROJECT_NEXT_STEPS.md`;
- `BRANCH_SYNC_MATRIX.md`;
- `AI_TEAM_MODEL.md`;
- `WORKSTREAMS.md`;
- `HANDOFF_REGISTER.md`;
- `DECISIONS.md`;
- `BLOCKERS.md`;
- `INTEGRATION_STATUS.md`;
- `INTEGRATION_CONTRACTS.md`;
- `BASELINE.md`;
- `MIGRATION_REGISTER.md`;
- `HANDOFF_TEMPLATE.md`;
- task prompt `PROMPT_CORE_STORAGE_001.md`;
- связанные Storage architecture материалы, обнаруженные в main.

Актуальные правила: main — единственная продуктовая база; CORE — роль; task branch — отдельная короткоживущая ветка. Handoff сохраняется отдельным файлом в task branch; общие Coordination реестры агент не редактирует.

### 2.3 CI evidence

На main SHA `338685f285629ebe1a45ffdf2e6877d0f839a65e` найден push workflow run:
- [CI run 51963329356](https://github.com/avsuglobov/Var3-Qwen/actions/runs/51963329356) — completed / success.

Это общий CI результат. В рамках этого задания не подтверждалось по логам, что PostgreSQL live suites выполнялись на реальной тестовой БД, а не были skipped. Даже успешный run не является multi-instance acceptance.

## 3. Фактическая архитектура текущего Storage

### 3.1 Путь запроса и основной snapshot

Фактическая схема:

```text
HTTP route / server API
        |
        v
getServerStore()                     store.ts
        |
        v
createLocalApi()                     legacy synchronous snapshot API
        |
        v
StorageDriver.setItem/getItem        synchronous interface
        |
        +---- SQLite / file driver
        |
        +---- PostgreSQL driver
                  |
                  +--> process-local KV mirror (Map)
                  +--> process-local blob mirror (Map)
                  +--> process-local search docs (Map)
                  |
                  +--> process-local write queue
                           |
                           v
                       PostgreSQL
                  workspace_kv / blobs / search_docs
```

Evidence:
- `web/lib/server/store.ts:125-186` — создание Store, per-Workspace engines, globalThis singleton.
- `web/lib/server/store.ts:115-123` — Workspace namespace для legacy snapshot key.
- `web/lib/server/storage/types.ts:1-40` — StorageDriver основан на синхронном StorageLike; `close()` может быть async, но set/get interface остаётся синхронным.
- `web/lib/server/storage/postgres.ts:18-30` — комментарий драйвера прямо описывает синхронный контракт, write-behind и ограничение одного процесса на базу.
- `web/lib/server/storage/postgres.ts:89-120` — Pool max 10, локальные Map и локальная очередь.
- `web/lib/server/storage/postgres.ts:382-407` — setItem немедленно обновляет mirror и enqueue-ит KV persistence.
- `web/lib/server/store.ts:182-186` — singleton через globalThis действует только внутри процесса.

### 3.2 PostgreSQL data model

- `web/lib/server/storage/pg-migrations.ts:23`: `PG_SCHEMA_VERSION = 7`.
- `web/lib/server/storage/pg-migrations.ts:76-168`: Workspace/member, relational domain tables, blobs BYTEA, workspace_kv JSONB, search_docs.
- `web/lib/server/storage/pg-migrations.ts:14-20`: комментарий миграции прямо указывает, что на текущем шаге snapshot хранится целой JSON-строкой в workspace_kv; relational tables — целевая модель последующих шагов.
- `web/lib/server/storage/postgres.ts:214-236`: startup загрузка всех workspace_kv и blobs в локальные Map.
- `web/lib/server/storage/postgres.ts:256-270`: запись snapshot как одного JSONB string value, UPSERT по (workspace_id, key).

**Вывод:** наличие нормализованных таблиц не означает, что все домены уже переведены на них. Legacy API по-прежнему использует полный snapshot. Direct SQL control-plane и отдельные W-4 домены сосуществуют с snapshot persistence.

### 3.3 Transactional и direct SQL paths

PostgreSQL driver предоставляет `transaction()`:
- `web/lib/server/storage/postgres.ts:422-452`: перед транзакцией ждёт локальную очередь, блокирует транзакцию при sticky persistence failures, затем BEGIN/work/COMMIT/ROLLBACK.
- `web/lib/server/storage/postgres.ts:42-49`: дополнительные методы query/connect/transaction/ensureWorkspace.

Это реальный transactional path для вызывающих его сервисов, но он не превращает автоматически legacy `StorageDriver.setItem()` в commit-before-success. Два persistence механизма имеют разную durability semantics.

### 3.4 Retry, failures, health и shutdown

- `web/lib/server/storage/postgres.ts:70-87`: ограниченная классификация временных PostgreSQL ошибок.
- `web/lib/server/storage/postgres.ts:152-185`: bounded retries с настраиваемыми пределами.
- `web/lib/server/storage/postgres.ts:187-203`: последовательный локальный drain; failed operations сохраняются в sticky failures.
- `web/lib/server/storage/postgres.ts:409-420`: явный flush ждёт очередь и выбрасывает ошибку, если есть failed writes.
- `web/lib/server/storage/postgres.ts:454-480`: writeHealth и close/drain/pool.end.
- `web/lib/server/storage/shutdown.ts:17-49`: SIGTERM/SIGINT handler вызывает flush и завершает процесс с кодом, отражающим результат.

Это полезные механизмы обнаружения и ограничения потерь, но они не устраняют ранний успешный ответ обычной синхронной мутации. Shutdown flush — дополнительная защита, не гарантия при SIGKILL, node crash, host loss или network partition.

### 3.5 Blob storage и GC

- `web/lib/server/storage/postgres.ts:95-97`: blobs mirror хранится в Map по Workspace.
- `web/lib/server/storage/postgres.ts:275-293`: putBlob сначала меняет локальный Map, затем enqueue INSERT в PostgreSQL BYTEA.
- `web/lib/server/storage/postgres.ts:295-298`: getBlob читает локальный Map.
- `web/lib/server/storage/postgres.ts:300-312`: GC определяет ненужные blobs по переданному snapshot refs и ставит DELETE в локальную очередь.
- `web/lib/server/storage/pg-migrations.ts:149-156`: таблица blobs хранит bytes в BYTEA с ключом (workspace_id, id).

**Риск:** независимый процесс может иметь устаревшее представление references и удалить blob, который другой процесс считает используемым. Это следует из локального GC decision + независимых mirrors; отдельного межпроцессного reference protocol/version fence в этом пути не обнаружено. Риск требует multi-process reproduction, но до него нельзя считать путь race-safe.

### 3.6 Search

- `web/lib/server/store.ts:58-86`: debounce search rebuild (150 ms) с process-local timers/pending snapshot.
- `web/lib/server/storage/postgres.ts:97`: документы индекса — локальный Map.
- `web/lib/server/storage/postgres.ts:320-343`: replaceAll сохраняет документы локально, enqueue-ит DELETE workspace rows и отдельные INSERT; общей транзакции для полной замены нет.
- `web/lib/server/storage/postgres.ts:345-380`: query ждёт локальный init/drain, затем читает PostgreSQL search_docs.
- `web/lib/server/storage/pg-migrations.ts:167-185`: search_docs, generated tsvector и GIN.

**Риск:** процесс может упасть после DELETE и до завершения INSERT, оставив индекс пустым/частичным; другая очередь/процесс не имеет общего durable checkpoint. Нет transactional outbox, generation/version fence или гарантированной идемпотентной worker delivery в этом Storage search path.

### 3.7 Tenant / Workspace isolation

- `web/lib/server/store.ts:115-123`: snapshot key namespaced по Workspace.
- `web/lib/server/storage/postgres.ts:28-30`: операции выбирают Workspace из AsyncLocalStorage; отсутствие контекста означает default.
- `web/lib/server/storage/pg-migrations.ts:76-168`: основные Workspace tables имеют workspace_id и FK к workspaces; child records удаляются через ON DELETE CASCADE.
- `web/lib/server/storage/postgres.ts:256-270`: KV persistence всегда включает workspace_id.
- `web/lib/server/storage/postgres.ts:345-380`: search query ограничен workspace_id.

DB-level модель — Workspace-scoped, не полноценная Tenant-aware RLS policy. Tenant identity/mapping и проверка пользователя должны быть надёжно выполнены выше Storage слоя. AsyncLocalStorage передаёт контекст внутри процесса, но сам по себе не является authorization boundary. Проверить cross-Tenant/cross-Workspace access на всех direct SQL, worker, backup/export и object paths необходимо отдельно.

### 3.8 Migrations и deployment

- `web/lib/server/storage/postgres.ts:210-240`: init запускает migratePostgres и затем загружает данные.
- `web/lib/server/storage/pg-migrations.ts:55-74`: миграции идут в транзакции под `pg_advisory_xact_lock`.
- `web/lib/server/storage/pg-migrations.ts:1316`: schema version сохраняется как PG_SCHEMA_VERSION.
- Миграционный lock синхронизирует DDL runners на уровне PostgreSQL DB. Он не координирует runtime snapshots, не обновляет mirrors других процессов и не решает stale reads/lost updates.
- Миграции вызываются при создании драйвера приложения, то есть schema deployment смешан с application startup. Для целевого SaaS рекомендован отдельный release migration job и отдельная DB role.

## 4. Durability и consistency: подтверждённые свойства и риски

| Область | Фактическое поведение | Оценка |
|---|---|---|
| KV read | Читает process-local mirror после startup load | BLOCKED для нескольких writers |
| KV write | Синхронно меняет mirror, асинхронно enqueue-ит UPSERT полного snapshot | BLOCKED для commit-before-success |
| Single-process ordering | Локальная очередь сериализует операции данного процесса | KEEP как локальный механизм |
| Cross-process ordering | Общей очереди/version fence нет | BLOCKED |
| Concurrent whole snapshot | Last writer может заменить полный snapshot более старым состоянием | HIGH / вероятный lost-update mechanism |
| Retry | Ограниченный retry только для классифицированных transient failures | KEEP как вспомогательный механизм |
| Failed write visibility | Sticky failures, flush error, writeHealth | KEEP, но не durability |
| Blob | BYTEA + локальный mirror + локальный GC decision | REWORK |
| Search | Debounced process-local rebuild + non-transactional replacement | REWORK |
| Relational | Часть таблиц и прямых SQL транзакций существует; snapshot migration не завершена | REWORK |
| Migration | Transactional advisory lock | KEEP с отдельным release process |
| Backup/DR | JSON/file backup; PG PITR restore evidence не найдено | BLOCKED для DR acceptance |

### Multi-instance failure scenarios (risk analysis, not reproduced)

1. **Stale read:** process B загружает snapshot, process A изменяет и commit-ит его; B продолжает читать старую копию.
2. **Lost update:** A и B меняют разные части snapshot; оба записывают полный JSON value, поздний UPSERT заменяет более свежую версию.
3. **Acknowledged-but-not-durable:** API завершает операцию после enqueue, затем процесс падает до DB persistence.
4. **Blob GC race:** B удаляет blob по stale refs, хотя A уже добавил ссылку в актуальном snapshot.
5. **Partial search replacement:** процесс падает после DELETE или нескольких INSERT; индекс остаётся неполным.
6. **Cross-instance recovery mismatch:** после restart один процесс загружает состояние из PostgreSQL, а другой продолжает работать со старым mirror.
7. **Pool multiplication:** max=10 на процесс; суммарные подключения растут пропорционально числу экземпляров без общего connection budget.

## 5. Backup / restore / operational readiness

- `web/lib/server/backups.ts:27`: application backup interval — 24 часа; retention — 5 файлов.
- `web/lib/server/backups.ts:73-120`: system backup пишет JSON snapshot и локальные secret files; физическая DB copy создаётся только если драйвер предоставляет optional backup method.
- `web/lib/server/backups.ts:155-179`: расписание выполняется in-process timer.
- `web/lib/server/backups.ts:208-220`: Workspace backup — JSON snapshot в локальном каталоге.
- `web/tests/backup-drill.test.ts:1-100`: restore drill использует file driver и db.json; PostgreSQL cluster/PITR restore не проверяется.
- В PostgreSQL Storage driver не обнаружен implementation `backup()`; поэтому этот application path сам по себе не доказывает физический PostgreSQL backup.
- System backup содержит encrypted secret files, но не master key; key custody/recovery — отдельная зависимость.

**Статус:** BLOCKED для DR acceptance. Не утверждается, что оператор инфраструктуры вообще не делает PostgreSQL backups; утверждается только, что текущий application code/test evidence не доказывает полноценный PostgreSQL PITR + restore и согласованное восстановление blobs/secrets.

## 6. Что доказывают тесты — и чего не доказывают

| Test | Что покрывает по коду | Чего не доказывает |
|---|---|---|
| `postgres-reliability.test.ts` | retry classification, failure visibility, flush/close, single-driver restart; live tests gated by DB env | независимые app processes и отсутствие lost updates между ними |
| `postgres-tenancy.test.ts` | Workspace isolation, параллельные API mutations внутри одного test process, persistence/reload, control-plane transactions; suite gated by DB env | несколько независимых server processes с независимыми mirrors |
| `postgres-migrations-concurrency.test.ts` | concurrent migration calls из независимых pools | runtime KV/blob/search consistency |
| `postgres-blob-gc.test.ts` | blob lifecycle/GC в сценариях тестового драйвера; live DB gated | конкурентный GC двух независимых application processes |
| `search.test.ts` | document projection, memory/SQLite FTS, file backend | PostgreSQL multi-process indexing/recovery |
| `backup-drill.test.ts` | file-driver JSON snapshot → loss → restore | PostgreSQL PITR/WAL + object backup coordinated restore |

**Особое предупреждение:** `web/tests/postgres-tenancy.test.ts:95` выполняет TRUNCATE ... CASCADE. В `postgres-blob-gc.test.ts` также есть cleanup с удалением тестовых данных. Эти suites не запускались в рамках STORAGE-001. Не запускать их без отдельной проверки fixture safety и явно подтверждённой disposable DB.

Статусы проверок в этом задании:
- Анализ исходников: **PASS**.
- Сверка live SHA / task branch: **PASS**.
- CI run на main SHA: **PASS** (общий workflow; не multi-instance acceptance).
- Запуск тестов локально: **NOT RUN**.
- Запуск PostgreSQL suites: **NOT RUN**.
- Multi-process runtime tests: **NOT RUN / отсутствует подтверждение**.
- Backup/PITR restore drill: **NOT RUN**.
- Destructive fixtures / DB operations: **NOT RUN**.

## 7. Архитектурные варианты

### A. Один активный app process на одну PostgreSQL DB (временный containment)

**Плюсы:** минимальные изменения; локальная очередь и mirrors не конкурируют с другими процессами; подходит как ограниченный режим для контролируемого single-process deployment.

**Минусы:** не устраняет write-behind durability gap; crash может потерять подтверждённую приложением, но ещё не committed запись; single host/process — ограниченная доступность и масштабирование.

**Оценка:** возможен только как временный fenced режим с явным запретом второго writer и без обещания строгой durability до commit-before-success. Не является целевой SaaS архитектурой.

### B. Несколько процессов на одной инфраструктуре / одной PostgreSQL

**Плюсы:** горизонтальное масштабирование и высокая доступность на уровне приложения.

**Минусы:** каждый процесс имеет свой mirror, очередь, blob map, search docs и таймеры; нет общей версии KV snapshot; вероятны stale reads/lost updates; GC/search races; startup migration lock не решает эти проблемы.

**Оценка:** **BLOCKED**. Не включать.

### C. Несколько узлов / stateless app tier

**Плюсы:** целевая масштабируемая SaaS модель, горизонтальное масштабирование и замена экземпляров.

**Минусы:** требует DB-authoritative reads/writes, versioning, durable background jobs, object lifecycle, pooling, controlled migrations и DR.

**Оценка:** целевая рекомендация после отдельной реализации и acceptance.

## 8. Рекомендуемая целевая архитектура

1. **PostgreSQL authoritative store.** Все критичные чтения/записи выполняются из DB; никакой authoritative full-snapshot mirror на app process.
2. **Commit-before-success.** Мутация выполняется в DB transaction; HTTP success возвращается только после COMMIT.
3. **Domain repositories.** Поэтапно выделить доменные таблицы для Leads/CRM, conversations/messages, imports, AI usage, billing и других транзакционно важных агрегатов. Оставить KV только для ограниченных конфигураций/настроек с явным version/size contract.
4. **Optimistic concurrency + idempotency.** Version/ETag или expectedVersion для конкурентных изменений; документированный conflict; operation/idempotency key для повторов после timeout.
5. **Outbox + durable workers.** Source mutation и outbox event коммитятся одной транзакцией. Workers имеют lease/claim, bounded retry, idempotent handlers, checkpoint/version и DLQ/reconciliation.
6. **Blob storage.** Для SaaS рекомендован S3-compatible object storage в утверждённом регионе; PostgreSQL хранит metadata/ownership/hash/state. Upload state machine и orphan GC с grace period; download/delete всегда проверяет Tenant/Workspace permissions. Временный BYTEA допустим только после capacity/backup decision.
7. **Search.** PostgreSQL FTS можно сохранить первым backend, но индекс обновлять durable outbox/indexer с generation/version; rebuild должен быть повторяемым и не терять свежие изменения. Freshness SLA определяет владелец.
8. **Connection management.** Рассчитать global connection budget, pooler/backpressure и pool max на инстанс; не считать max=10 универсально безопасным.
9. **Migrations.** Выделенный release migration job; отдельные runtime/migration DB roles; expand/contract; schema compatibility gates; controlled rollback/forward-fix.
10. **Backup/DR.** PostgreSQL WAL/PITR, регулярные restore drills в чистую среду, backup/versioning object store, согласованный restore manifest для DB+objects, отдельно secrets/master-key recovery.
11. **Tenant isolation.** Server-derived Tenant/Workspace context; DB constraints и repository predicates; оценить RLS как defense-in-depth только вместе с pool session reset и отдельными DB roles.
12. **Data residency.** Регион PostgreSQL, object storage, backups, logs и ключей должен быть подтверждён владельцем и проверен для конкретных классов данных. Исходный продуктовый ориентир — РФ/152-ФЗ; не считать его автоматическим approval провайдера/региона.

Не использовать Redis/pubsub invalidation как замену DB-authoritative consistency: invalidation не предотвращает lost update и не даёт durability.

## 9. Последовательность будущих задач (не реализация в STORAGE-001)

| Порядок | Пакет | Результат / gate |
|---|---|---|
| 1 | Owner Storage ADR | Решения по topology, durability, RPO/RTO, region, object store, retention, capacity |
| 2 | Storage domain map | Источник истины по каждому snapshot collection, relational table, direct SQL writer, background job и API |
| 3 | DB-first mutation foundation | Transactional writes, commit-before-success, version/conflict, idempotency |
| 4 | Durable async foundation | Outbox, worker lease/retry/checkpoint/DLQ |
| 5 | Domain-by-domain migration | Backfill, validation, compatibility, cutover/rollback по одному домену |
| 6 | Blob lifecycle | Object metadata, upload state machine, auth, race-safe GC, restore coordination |
| 7 | Search durability | Outbox indexer, generation/version, rebuild/replay |
| 8 | Migrations and runtime ops | Dedicated migration job, DB roles, pool budget, metrics/runbooks |
| 9 | Backup/DR | PITR + object restore drill, key recovery, RPO/RTO evidence |
| 10 | Multi-instance acceptance | Независимые процессы и pools, crash/restart/concurrency/tenant isolation tests |

До закрытия этих gates не подключать multi-instance runtime к текущему write-behind Storage.

## 10. Acceptance criteria для будущего Storage READY

- [ ] Владелец утвердил topology и допустимые operational constraints.
- [ ] Успешная мутация означает committed PostgreSQL transaction.
- [ ] Два независимых app processes/pools читают согласованное committed state в утверждённом SLA.
- [ ] Concurrent writes либо сохраняют оба изменения, либо один получает явный version conflict; silent lost update отсутствует.
- [ ] Timeout после COMMIT безопасно разрешается по operation/idempotency key.
- [ ] Kill/restart до и после ответа имеет однозначную recovery semantics.
- [ ] Blob references/GC race-safe при двух независимых процессах.
- [ ] Blob authorization и negative cross-Tenant/cross-Workspace tests PASS.
- [ ] Search outbox/indexer выдерживает duplicate delivery, crash mid-rebuild и rebuild concurrent with writes.
- [ ] Migration compatibility и отдельный migration role проверены.
- [ ] PostgreSQL PITR restore и object restore выполнены в чистой среде; hashes/FKs/tenant boundaries проверены.
- [ ] RPO/RTO, retention, region, encryption/key custody утверждены владельцем.
- [ ] Метрики/alerts покрывают DB pool saturation, transaction failures, outbox lag, index lag, backup age, restore drills.
- [ ] QA/Security independently review exact SHA; результаты воспроизводимы.

## 11. Owner decisions required

Не принимать эти решения от имени владельца:

1. Подтвердить multi-instance/multi-host как обязательную целевую topology первой SaaS поставки.
2. Разрешить ли временный single-process режим; определить scope и ограничения.
3. Утвердить durability promise: mutation success только после DB COMMIT (рекомендация CORE — да).
4. Утвердить domain map: что является relational source of truth, что может оставаться KV.
5. Утвердить object storage provider/type, region, encryption, ownership и retention.
6. Утвердить RPO/RTO, PITR window, backup retention и частоту restore drills.
7. Утвердить data region для PostgreSQL, objects, backups, logs и secrets/key custody; проверить применимые требования РФ/152-ФЗ.
8. Утвердить допустимую search freshness / eventual consistency SLA.
9. Утвердить отдельные migration/runtime DB roles и release migration job.
10. Решить, требуется ли PostgreSQL RLS и какая session-context модель безопасна для pooled connections.
11. Утвердить capacity envelope: Tenant/Workspace, users, attachment volume, RPS и concurrency.
12. Определить срок поддержки snapshot API и SQLite/file drivers.

## 12. Связь с Master Development Roadmap

- **Этап 0 / Gate 0:** STORAGE-001 закрывает архитектурное discovery и предоставляет evidence/owner choices; сам по себе не закрывает общий Gate 0, который также требует DESIGN handoff и независимых QA/Security observations.
- **Этап 1 / Gate 1:** Storage isolation, multi-instance, crash/revoke/race и DB fencing — входные условия SaaS Foundation hardening. Пока Storage BLOCKED, полноценный multi-instance SaaS foundation не готов.
- **Этап 2 / Gate 2:** AI conversation state, usage metering и async jobs должны использовать durable DB transactions/outbox; не проектировать их поверх текущего volatile write-behind как authoritative ledger.
- **Этап 3 / Gate 3:** Knowledge files, indexing, retrieval, deletion и rebuild зависят от durable object lifecycle и versioned search index.
- **Этап 7 / Gate 7:** Production readiness невозможен без принятого backup/PITR restore drill, RPO/RTO, monitoring и operational ownership.

## 13. Ограничения и итог

Выполнено:
- read-only изучение кода и тестов на `main@338685f285629ebe1a45ffdf2e6877d0f839a65e`;
- проверка live Coordination/main/task branch refs;
- прочитаны обязательные документы и STORAGE-001 prompt;
- подготовлен один аналитический handoff.

Не выполнялось:
- изменения product code, tests, workflows, config, SQL, migrations или infrastructure;
- запуск тестов, CI, fixtures или DB operations;
- merge/rebase/cherry-pick/force-push;
- изменения Coordination и общих реестров;
- staging/production операции.

**Итоговый статус Storage:** **BLOCKED для multi-instance SaaS; REWORK для snapshot/write-behind, blob GC, search indexing и backup/DR; KEEP как вспомогательные механизмы — bounded retries, failure telemetry, shutdown flush и migration advisory lock.**

Этот документ — техническая рекомендация CORE, не owner-approved ADR и не разрешение на реализацию или включение multi-instance runtime.
