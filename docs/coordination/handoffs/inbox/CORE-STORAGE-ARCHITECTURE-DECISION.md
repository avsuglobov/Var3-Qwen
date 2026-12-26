# CORE — STORAGE ARCHITECTURE DECISION

**Дата:** 2026-12-26  
**Роль:** CORE — Architecture, Security, DB and System Changes  
**Статус:** архитектурное предложение для решения владельца  
**Рекомендация по текущей реализации:** **BLOCKED** для целевого multi-instance SaaS; требуется REWORK runtime write path и operational model.

---

## 1. Резюме для владельца

Текущий Storage — переходная архитектура, сохраняющая совместимость старого движка приложения, но подключающая к нему разные физические драйверы. Для PostgreSQL используется не DB-first repository model, а **process-local in-memory mirror + асинхронный write-behind**:

1. Каждый процесс при старте самостоятельно загружает Workspace KV и blobs в память.
2. Запрос читает и меняет локальное зеркало.
3. Изменение помещается в очередь текущего процесса.
4. Фоновая очередь записывает значение в PostgreSQL.
5. Другие процессы не получают автоматического обновления своего зеркала.

В исходном коде прямо указано ограничение **one process instance per database** и whole-snapshot last-writer-wins. Это не просто недостающий тест: текущая модель чтения/записи спроектирована вокруг одного активного процесса на DB.

### Однозначное решение

**BLOCKED** — текущую Storage-архитектуру нельзя принимать как целевую для shared SaaS с несколькими экземплярами приложения.

- **Временный режим:** PostgreSQL + один активный app process на одну DB допустим только как ограниченный переходный режим, с запретом второго writer и с осознанным принятием риска потери последней неподтверждённой write-behind записи.
- **Несколько процессов/узлов:** текущую реализацию использовать нельзя.
- **Целевая рекомендация:** stateless app instances + PostgreSQL как источник истины + object storage для blobs + transactional outbox/worker для асинхронных задач + PostgreSQL FTS на первом этапе.

Это не означает, что PostgreSQL schema, tenant-scoped constraints, migration advisory lock или существующие тесты бесполезны. Их можно сохранить и развивать. Блокируется именно перенос process-local snapshot/write-behind как multi-instance runtime.

---

## 2. Проверенные refs и источники

### 2.1. Актуальные branch HEAD

Повторно проверены Git refs перед анализом:

| Ref | Текущий HEAD | Назначение |
|---|---|---|
| main | 2f3c312d6f779d6f13e76c212ec8cbb24e721d2f | baseline |
| UI-frontend | a424e2173cd90da873e426a7138dd3c6534d2456 | UI source |
| saas/w4-product-foundation | f55dbf8de3cef6a2f3e2877ceeee92f05de73f64 | CORE working branch |
| Coordination | 330daebe75286967dd15bb16100327e7ae2796ce | coordination records and UI cross-review |

Кодовый baseline этой работы — **CORE d9167b182e7834b15c46ec067194581534ce6164**, как указано в задании.

Сравнение d9167b… → текущий CORE HEAD f55dbf8… показало ровно два добавленных файла, оба аналитические отчёты:
- CORE-P0-PACKAGE-DECOMPOSITION-RESULT.md;
- CORE-CROSS-REVIEW-UI-P0-RESULT.md.

Продуктовый код, тесты, SQL, миграции и инфраструктура в этом диапазоне не менялись. Технические выводы относятся к продуктовому снимку d9167b….

### 2.2. Прочитанные документы Coordination

На Coordination HEAD 330daebe75286967dd15bb16100327e7ae2796ce прочитаны:
- docs/coordination/README.md;
- WORKSTREAMS.md;
- INTEGRATION_CONTRACTS.md;
- HANDOFF_REGISTER.md;
- DECISIONS.md;
- BLOCKERS.md;
- INTEGRATION_STATUS.md;
- BASELINE.md;
- CORE_INVENTORY.md;
- MIGRATION_REGISTER.md;
- handoffs/inbox/UI-CROSS-REVIEW-CORE-P0-RESULT.md.

Проверены предыдущие CORE документы:
- docs/coordination/handoffs/inbox/CORE-P0-PACKAGE-DECOMPOSITION-RESULT.md — CORE report commit fb77223a456086d5a4fbdd1543d0460416862f21, blob 8c5fa5daeeaac526c64acca25c5bdd608653345b;
- docs/coordination/handoffs/inbox/CORE-CROSS-REVIEW-UI-P0-RESULT.md — CORE commit f55dbf8de3cef6a2f3e2877ceeee92f05de73f64, blob 9027da641dcfdff25f9ff9fdf486e42c29b6a600;
- docs/coordination/handoffs/inbox/UI-CROSS-REVIEW-CORE-P0-RESULT.md — Coordination HEAD 330daebe…, blob 7ec7c87bbc975a2d5f9186e07d2f5fd4b6a8d58a.

Оба независимых cross-review подтверждают: Storage topology — отдельный CORE P0 gate; multi-instance runtime не доказан; migration advisory lock не решает runtime write consistency; перенос не разрешён.

### 2.3. Проверенные файлы CORE и blob SHA

Все исходные файлы ниже прочитаны на CORE code SHA d9167b….

| Файл | Blob SHA | Что проверено |
|---|---|---|
| web/lib/server/store.ts | 5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c | process singleton, per-workspace engines, namespace, search debounce |
| web/lib/server/storage/postgres.ts | ff71b65d031b811bc6fd0fa22b68a64bc9f73457 | in-memory maps, queue, startup load, KV flush, blob/search persistence, transactions |
| web/lib/server/storage/pg-migrations.ts | 049b92785bfb51384ad6cdc0a996e04a8b4e568d | schema version 7, advisory lock, KV/blob/search and relational/control-plane schema |
| web/lib/server/storage/types.ts | f56e48f2731361185b935cb94a37d43ef40b7b88 | synchronous StorageDriver contract, optional backup, close |
| web/lib/server/storage/index.ts | 2464d2533859b50194daa3e411ca92beefe5c338 | driver selection/factory |
| web/lib/server/storage/attachments.ts | be7000aa37a2209fc0b3458622e2419f8a3c83d3 | SHA-256 blob refs, extraction/hydration |
| web/lib/server/storage/shutdown.ts | f4305dca5da0afa4ccb78e73641fd41614246458 | SIGTERM/SIGINT flush |
| web/lib/server/storage/sqlite-driver.ts | d9d6c0314efcc9f7ffc6251a9188c027dc678600 | SQLite WAL, local DB, FTS5, single-process assumption |
| web/lib/server/storage/file-driver.ts | 36424f5308fd55762e188cc4f966fb68bf79cd10 | JSON file, tmp+rename, file blobs, local search |
| web/lib/server/backups.ts | 60c21c9619c432194cfd7b9dada2f93d3cae959d | JSON backup, workspace backup, optional physical driver backup |
| web/lib/server/search/index.ts | c39e0b71323a9c270885c05c08acc8ad6796f6f6 | document projection and SearchBackend interface |

Тестовые источники:
- web/tests/storage-drivers.test.ts — 3b8ee09b128490793d048c70765339150d99b976;
- web/tests/postgres-reliability.test.ts — dff293337882566d2aba820fad356ffaaa3a1afe;
- web/tests/postgres-tenancy.test.ts — dcbe4eb890998a30f59a2397317c7a92eb46e6b8;
- web/tests/postgres-migrations-concurrency.test.ts — 2bca71bac54299a0a66855ad18f00eb0e24a9198;
- web/tests/postgres-blob-gc.test.ts — af581dfbdd07efaa40745adbc3b2d3b4a9d56e31;
- web/tests/search.test.ts — присутствует в CORE snapshot;
- web/tests/backup-drill.test.ts — 7fe311658c8a096aeb23e5b0f6666f01bfa06683.

---

## 3. Текущее устройство Storage

### 3.1. Общая схема

Текущая реализация сохраняет единый legacy API snapshot engine. Движок обращается к синхронному StorageLike; физический драйвер выбирается ниже:

- PostgreSQL: AIWS_DB_DRIVER=postgres + DATABASE_URL;
- SQLite: по умолчанию, .data/db.sqlite3;
- file: AIWS_DB_DRIVER=file, файл .data/db.json.

store.ts создаёт один store на Node.js process через globalThis.__aiwsServerStore и кэширует API engine отдельно для каждого Workspace. Для именованных Workspace добавляется namespace @@ws:<id>; default Workspace остаётся в legacy namespace без суффикса.

PostgreSQL driver создаёт собственный pg.Pool(max: 10), запускает миграции, затем загружает KV и blobs в память. До isReady() Store возвращает 503, чтобы не обслуживать запросы из неполностью загруженного mirror.

### 3.2. Что в действительности является источником истины

В PostgreSQL path есть несколько разных уровней зрелости:

| Область | Фактическое устройство в code snapshot | Вывод |
|---|---|---|
| Legacy app state / KV | JSON snapshot engine; в PostgreSQL хранится целая JSON-строка в workspace_kv.value JSONB | Не нормализованное per-entity persistence; snapshot остаётся центральным write unit |
| Relational application tables | Схема conversations/messages/leads/events присутствует, но migration comment прямо говорит, что перевод коллекций из snapshot в строки — будущий шаг 2/3 | Наличие таблиц не означает, что весь runtime уже пишет в них |
| SaaS control plane | saas_tenants, mappings, memberships, grants, audit и W-4 commercial/AI таблицы в PostgreSQL | Часть новых SaaS доменов уже использует прямые SQL/транзакции |
| Blobs | blobs(workspace_id,id,bytes BYTEA); в snapshot сохраняется blob:<sha256> | Байты вынесены из snapshot, но в PG driver дополнительно зеркалируются в памяти |
| Search | search_docs, generated tsvector, GIN; runtime строит документы из snapshot | Индекс производный, обновляется локальной debounce/queue логикой |
| Auth secrets/sessions | Auth block находится в file-backed .data/secrets.json, не в общей PostgreSQL session store | Отдельная shared-session migration; не считать частью готового Storage |

**Ключевая оговорка:** не следует описывать систему как «вся CRM уже хранится в нормализованных PostgreSQL таблицах». В pg-migrations.ts явно сказано, что на текущем шаге snapshot хранится в workspace_kv, а relational коллекции — целевая модель следующих шагов. Для отдельных control-plane и SaaS domains есть реальные SQL таблицы и транзакции, но это гибридная система.

### 3.3. KV и write-behind

StorageDriver синхронен, а pg.Pool асинхронен. Для совместимости драйвер делает следующее:

1. setItem() немедленно меняет process-local Map.
2. Для записи фиксируются Workspace, key и значение.
3. Операция ставится в очередь текущего процесса.
4. Очередь выполняет SQL последовательно, с ограниченными retries для классифицированных временных ошибок.
5. flush() ждёт drain и сообщает об ошибках; writeHealth() показывает pending/failed/retries.
6. При SIGTERM/SIGINT shutdown handler ждёт flush ограниченное время (по умолчанию 8 секунд), затем завершает процесс.

Положительные свойства:
- порядок операций одного ключа внутри одного процесса сохраняется;
- retries ограничены и не применяются к ошибкам данных/ограничений;
- ошибки не скрываются: failed остаётся sticky, flush() и health сигнализируют о потере;
- startup не обслуживает API до завершения загрузки;
- есть управляемый shutdown drain.

Ограничения:
- успешный возврат синхронного setItem() не означает, что PostgreSQL уже подтвердил COMMIT;
- обычная snapshot mutation может завершиться на уровне приложения до завершения фоновой записи;
- процесс, аварийно завершившийся до flush/COMMIT, может потерять pending операции;
- retries уменьшают вероятность временного сбоя, но не превращают write-behind в synchronous durable commit;
- очередь, failure list, retry counters и mirror локальны для одного процесса;
- flush() не является глобальным барьером между всеми экземплярами приложения.

### 3.4. Реляционная часть и транзакции

В PostgreSQL schema version 7. Есть Workspace-scoped FK, составные ключи, индексы, Tenant control-plane и W-4 таблицы. Для чувствительных control-plane операций driver предоставляет transaction(work): он сначала дожидается локальной write-behind очереди, затем открывает транзакцию на одном PoolClient, выполняет COMMIT/ROLLBACK и освобождает соединение.

Это полезная основа, но не универсальная транзакционная модель приложения:
- legacy snapshot update и отдельная relational mutation не автоматически составляют одну транзакцию;
- local queue drain не ждёт очереди других процессов;
- последовательная очередь одного процесса не защищает от concurrent update с другого;
- схема содержит будущие relational tables, но snapshot migration ещё не завершена;
- при переводе доменов на relational writes потребуется определить transaction boundary, idempotency, versioning и rollback semantics для каждого use case.

### 3.5. Migrations

migratePostgres() вызывается при инициализации PostgreSQL driver. Миграция выполняется внутри транзакции и берёт pg_advisory_xact_lock(namespace,id). Lock удерживается до COMMIT/ROLLBACK и синхронизирует конкурирующие migration calls из разных процессов/Pool connections.

Это полезная гарантия для DDL startup race. Но она:
- не сериализует runtime mutations;
- не обновляет process-local data mirrors;
- не делает rolling application versions автоматически совместимыми;
- не заменяет preflight, backup, expand/contract rollout, rollback plan и owner approval;
- не решает разделение двух migration domains: app pg-migrations.ts и TXCore infra/txcore/migrations/TC-0101…TC-0108 + TC-W4-001/002.

Для целевой SaaS схемы рекомендуется вынести применение schema changes в контролируемый release/migration job. Advisory lock сохранить как защиту от случайного параллельного запуска, но не полагаться на то, что каждый web process самостоятельно мигрирует shared DB при старте.

---

## 4. Что ломается при нескольких экземплярах приложения

### 4.1. Stale mirror / lost update

Допустим, процессы A и B стартовали с одним состоянием Workspace W:
- A загрузил snapshot version 10;
- B загрузил snapshot version 10;
- A изменил поле X и записал snapshot version 11;
- B, не получив invalidation, всё ещё видит version 10, изменяет поле Y и пишет свою полную копию как version 11B;
- запись B может перезаписать значение A, потому что SQL делает upsert полного значения по (workspace_id,key), без compare-and-swap version predicate.

Результат: lost update / stale overwrite возможен на уровне архитектуры. **Это не утверждение, что сценарий уже воспроизведён в production.** В исходном коде нет cross-process mirror invalidation или row version check, которое исключало бы его.

### 4.2. Конкретные классы проблем

1. **Stale reads.** Процесс B читает своё старое Map после того, как A уже закоммитил новое значение в PostgreSQL.
2. **Lost updates.** Полный JSON snapshot от последнего writer может затереть изменения другого процесса, даже если изменения касались разных сущностей.
3. **Read-after-write inconsistency.** Клиент может попасть на другой экземпляр после успешного ответа первого; другой экземпляр продолжит читать старое зеркало.
4. **Restart asymmetry.** Перезапущенный процесс загрузит актуальную DB запись, старый процесс продолжит обслуживать stale mirror.
5. **Blob GC race.** GC вычисляется из refs локального snapshot и удаляет blob rows в текущем Workspace. Два stale процесса могут иметь несовпадающие reference sets; один может удалить blob, который ещё используется snapshot другого.
6. **Blob visibility.** Новый blob сначала помещается в локальную Map и очередь; другой процесс не видит его до DB commit и до собственной актуализации mirror.
7. **Search index races.** Debounce timer и pending documents локальны. Два процесса могут выполнять DELETE/INSERT для одного Workspace независимо; нет общей версии индекса или durable rebuild job. Обрыв между DELETE и полным INSERT может оставить неполный индекс.
8. **Search stale results.** Search query ждёт только локальную очередь; он не ждёт незавершённую очередь другого экземпляра.
9. **Process crash.** В памяти могут оставаться KV/blob/search операции, ещё не закоммиченные в DB. Shutdown hook помогает только при штатном завершении и в пределах таймаута.
10. **Connection multiplication.** Каждый app process создаёт Pool с max=10; N процессов могут открыть примерно до 10×N клиентских соединений плюс соединения других служб. Это требует общего connection budget/pooler и backpressure.
11. **Mixed relational/snapshot writes.** Отдельная relational транзакция и snapshot write-behind могут завершиться в разном порядке или иметь разную durability boundary. Локальный drain не создаёт общую транзакцию между процессами.
12. **Cache invalidation is insufficient.** PostgreSQL NOTIFY/Redis/pub-sub могли бы сигнализировать о stale mirror, но сами по себе не решают lost update, durable commit, ordering и crash recovery.

---

## 5. Отдельный разбор подсистем

### 5.1. KV

**Сейчас:** одна JSON-строка snapshot per Workspace/key в workspace_kv; runtime держит её в Map процесса. setItem делает upsert целой строки.

**Для multi-instance:**
- убрать authoritative read из локального полного snapshot mirror;
- переводить изменяемые домены на отдельные записи/таблицы и транзакции;
- для оставшихся документов/настроек добавить optimistic concurrency: version/ETag + UPDATE ... WHERE version = expected, либо row lock;
- определить, какие операции допускают last-write-wins, а какие обязаны возвращать conflict;
- обеспечить атомарность между бизнес-изменением, audit и idempotency record;
- определить поведение при retry после timeout, когда COMMIT мог пройти, но ответ клиенту не дошёл.

Не рекомендуется лечить проблему только периодическим перечитыванием всего workspace snapshot или Redis invalidation. Это уменьшает stale window, но не предотвращает race между read и write.

### 5.2. Relational data

**Сейчас:** схема уже содержит Workspace-scoped relational tables, control-plane и W-4 SaaS tables. Однако комментарий миграции прямо называет conversations/messages/leads/events целевой моделью будущего шага; текущий legacy engine ещё хранит snapshot в KV. Необходимо провести route/domain inventory: какие use cases реально читают/пишут normalized tables, какие используют snapshot и где происходит dual-write.

**Для multi-instance:**
- выбрать canonical model на домен;
- все mutation paths выполнять транзакционно на PostgreSQL;
- constraints/FK/unique/idempotency защищают от гонок на стороне БД;
- использовать row-level locking только для конкретных конкурирующих агрегатов;
- добавить optimistic versioning там, где нужен контроль редакторских конфликтов;
- исключить dual-write между snapshot и relational model без transactional outbox/миграционной стратегии;
- tenant scope задавать на уровне SQL predicate/FK/RLS policy по принятому security design, а не только через process context.

### 5.3. Blobs / attachments

**Сейчас:** base64 attachments извлекаются из snapshot; ID — SHA-256 содержимого; snapshot содержит blob:<sha256>; PostgreSQL хранит байты в BYTEA с ключом (workspace_id,id). Driver держит blob bytes в process-local Map. Для snapshot update запускается GC на основании локального набора refs.

**Вариант для первого SaaS релиза:**
- PostgreSQL хранит metadata: tenant/workspace, object key, hash, size, MIME, owner entity, createdAt, retention/legal state;
- байты — в общем S3-compatible object storage в согласованном регионе;
- upload через временный signed URL или серверный streaming endpoint;
- запись metadata и lifecycle состояния — в PostgreSQL;
- orphan cleanup — через durable job с grace period и проверкой DB references;
- download проходит через server authorization и проверку Tenant/Workspace ownership;
- immutable content-addressed key можно сохранить, но namespace должен включать tenant/workspace или проверяемую metadata association.

Для небольших файлов допустимо временно оставить BYTEA, если нагрузка и лимиты это позволяют, но multi-instance доступ должен идти через DB, не через локальную Map. Нельзя запускать GC из stale in-memory reference set.

### 5.4. Search

**Сейчас:** документы собираются из snapshot функцией collectDocs; PostgreSQL использует search_docs с generated tsvector и GIN. В store обновление индекса запускается debounce timer 150 мс, локальный на процесс. PG backend делает DELETE по Workspace, затем вставляет документы отдельными запросами. Search query ждёт только локальный driver drain.

**Рекомендация:**
- на первом этапе сохранить PostgreSQL FTS, но сделать индекс производным от canonical relational/KV records;
- запись source data и outbox event выполнять в одной DB transaction;
- индексатор — stateless worker, который читает durable outbox с lease/claim, retry и checkpoint;
- обновление search_docs делать транзакционно и идемпотентно, с entity version/event sequence;
- query читает committed index state; eventual consistency допустима только как явно выбранный UX SLA;
- rebuild повторяем и безопасен при параллельном запуске;
- отдельный search service вводить только при доказанной необходимости.

### 5.5. Migrations

**Сейчас:** app schema version 7; миграции запускаются при создании PG driver и сериализуются transaction advisory lock. Отдельно существуют TXCore migration scripts и W-4 extensions.

**Рекомендация:**
- единый реестр владельцев схемы и migration domains;
- отдельный контролируемый migration job в deployment pipeline;
- expand → migrate/backfill → validate → contract;
- backward-compatible rollout для одновременно работающих версий app;
- preflight на точном schema baseline, checksum и expected version;
- rollback plan должен быть реалистичным: для destructive/irreversible DDL — forward-fix/restore, а не обещание автоматического обратного SQL;
- запрет запуска application startup DDL с обычной runtime ролью, если это соответствует выбранной модели полномочий.

### 5.6. Backup / restore

**Обнаруженный существенный gap:** backups.ts создаёт system JSON backup через runWithoutWorkspace(() => exportSnapshotWithPrefs()), то есть экспортирует default Workspace snapshot + prefs. Он также копирует secrets и workspace secrets. Затем вызывает driver.backup(), если такой метод есть. Интерфейс StorageDriver делает backup optional; SQLite реализует физический online backup. PostgreSQL driver в проверенном коде этот метод не реализует.

Следствия:
- PostgreSQL system backup path не создаёт через этот driver физическую копию всей PG database;
- JSON snapshot не является доказанным полным backup всех Tenant/Workspace relational tables, control-plane, commercial/AI records и всех Workspace snapshots;
- createWorkspaceBackup() — отдельная workspace copy, а не system-wide PITR;
- backup-drill.test.ts проверяет file-driver цикл db.json → restore, а не PostgreSQL cluster restore;
- не обнаружено доказательства PG PITR/WAL archive + restore в отдельную чистую среду на этом code snapshot.

Это **не доказывает**, что у оператора вообще нет внешнего backup PostgreSQL. Это означает, что проверенный application backup implementation и перечисленные тесты не доказывают такую возможность.

**Целевая схема:**
- PostgreSQL physical/base backup + continuous WAL archiving/PITR;
- отдельное защищённое хранилище backup, шифрование, retention, access separation;
- object storage versioning/replication и backup manifest;
- согласованный snapshot point для DB и blobs;
- периодический restore в изолированную среду;
- проверка row counts, tenant boundaries, blob hashes, search rebuild и app smoke;
- измеряемые RPO/RTO и runbook для point-in-time recovery и полного disaster recovery.

### 5.7. Write-behind

**Сейчас:** компромисс между синхронным legacy StorageLike и асинхронным PostgreSQL. Он обеспечивает удобство синхронного движка, но меняет семантику durability: запись сначала принимается памятью процесса, а потом сохраняется.

**Рекомендация:** для целевого SaaS write-behind не должен быть authoritative write path. Запрос на mutation должен завершаться после DB COMMIT. Асинхронные побочные эффекты (search, notifications, integrations, analytics) отправляются через transactional outbox после фиксации бизнес-транзакции.

Write-behind допустим только как временный compatibility adapter для строго одного процесса или как неблокирующий cache, который не является источником истины. Он не должен оставаться durability boundary пользовательских изменений.

---

## 6. Варианты архитектуры

### Вариант A — временно один экземпляр приложения

**Схема:** один active Node process → одна PostgreSQL DB → локальный process mirror/queue.

Плюсы:
- минимальные изменения;
- сохраняется текущий snapshot engine;
- нет cross-process stale mirror между двумя активными процессами;
- проще эксплуатация и отладка.

Минусы:
- process crash до завершения очереди может потерять pending writes;
- restart восстанавливает только то, что успело попасть в PostgreSQL;
- один process — single point of failure;
- rolling deployment с overlap двух app versions запрещён;
- autoscaling и параллельные workers, использующие тот же snapshot store, запрещены;
- локальные backups/attachments/temporary files не должны быть единственной копией;
- нельзя объявлять строгую durability после ответа mutation, пока API не ждёт COMMIT.

**Допустимость:** только временный ограниченный режим (internal/pilot или controlled early access), если владелец принимает риск write-behind и обеспечивает строго один активный writer. Если бизнес-требование — не терять подтверждённые пользователю изменения, даже этот вариант требует переделки mutation path до запуска.

Обязательные эксплуатационные fences:
- ровно один app process с правом записи на DB;
- старый процесс fenced/stopped до запуска нового writer;
- deployment check запрещает replicas > 1 и concurrent rolling overlap;
- нет второго background worker, пишущего в те же snapshot keys;
- persistent DB вне ephemeral container filesystem;
- мониторинг failed/pending queue и shutdown flush timeout;
- регулярный проверенный backup/restore вне app process.

### Вариант B — несколько экземпляров на одной инфраструктуре

**Схема:** несколько stateless app processes/containers на одном host/cluster → общий PostgreSQL → общий object storage → durable queue/outbox worker.

Требования:
- убрать authoritative process-local KV/blob mirror;
- DB read/write per request или строго согласованный cache с version fencing;
- транзакции и optimistic concurrency;
- shared blob object store или direct DB byte access без локального authoritative mirror;
- search update через transaction/outbox, а не per-process debounce;
- общий connection budget и pooler;
- отдельный migration job;
- app instances stateless: local disk только для tmp/cache;
- health/readiness различают DB connectivity, schema compatibility и degraded outbox/search.

Это минимальная целевая форма multi-instance SaaS, даже если все процессы находятся в одном Kubernetes/VM cluster.

### Вариант C — несколько экземпляров на разных узлах

Тот же DB-first принцип, но дополнительно:
- PostgreSQL HA cluster/managed DB с автоматизированным failover и fencing старого primary;
- PgBouncer или управляемый connection pooler с лимитами для приложений/workers;
- private network, TLS, secrets rotation и контролируемые DB roles;
- object storage доступен всем узлам, с versioning/replication и region policy;
- durable broker/queue либо PostgreSQL outbox polling с безопасными leases;
- distributed tracing, correlation IDs и node-aware metrics;
- проверка network partition, DB failover, worker lease expiry и повторной доставки;
- локальный диск узла не содержит единственную копию пользовательских данных;
- backup/PITR и object recovery не зависят от того же host/cluster.

Это целевой вариант для роста SaaS. В сравнении с B меняются HA, networking, pooling и operations, но не модель данных: PostgreSQL остаётся source of truth, object storage — source of truth для blobs, кэши — производные.

### Сводное сравнение

| Критерий | A: один процесс | B: несколько процессов, один кластер | C: разные узлы |
|---|---|---|---|
| Текущий PG mirror | Ограниченно допустим как временный режим | Не подходит | Не подходит |
| Согласованность KV | Локальная очередь, один writer | DB transaction/version control требуется | То же + network/failover tests |
| Availability | Один app process | Несколько replicas | Multi-node HA |
| Blob storage | DB BYTEA/локальный volume возможно | Shared object storage рекомендуется | Shared replicated object storage |
| Search | Один debounce timer | Durable outbox/worker | Durable outbox/broker + leases |
| Migrations | Controlled migration | Отдельный migration job | Отдельный migration job + HA safety |
| Backup/restore | Внешний PG backup обязателен | PITR + object backup | PITR + cross-node/region DR policy |
| Deploy | Stop-before-start | Rolling после expand/contract | Rolling + HA compatibility |
| Статус текущего кода | Только временно, с ограничениями | BLOCKED | BLOCKED |

---

## 7. Рекомендуемая целевая архитектура

### 7.1. Принцип

**Stateless application tier; PostgreSQL authoritative; blobs externalized; async work durable.**

```text
Clients
   |
   v
Load balancer / ingress
   |
   +--> App instance A ----+
   +--> App instance B ----+----> PgBouncer / connection pool
   +--> App instance N ----+              |
                                          v
                                  PostgreSQL HA
                                  - Tenant / Workspace
                                  - relational domain data
                                  - bounded KV JSONB
                                  - idempotency / audit
                                  - transactional outbox
                                  - search_docs (initial FTS)
                                          |
                   +----------------------+------------------+
                   |                      |                  |
                   v                      v                  v
            Outbox workers          Backup/PITR        Search rebuild
                   |                 + WAL archive       / consumers
                   v
        Notifications / integrations /
        AI usage events / import jobs

App instances <----> S3-compatible object storage
                    - blobs / attachments
                    - versioning / retention
                    - region policy
```

### 7.2. Хранилища по типам данных

| Тип | Source of truth | Кэш/индекс | Транзакционная граница |
|---|---|---|---|
| Tenant, Workspace, memberships, grants | PostgreSQL relational | Неавторитетный request cache при необходимости | Одна DB transaction с audit/idempotency |
| CRM/Tasks/Dialogs/Emails/Documents | PostgreSQL relational постепенно по доменам | Optional bounded cache | Mutation + version + audit/outbox в одной transaction |
| Preferences / bounded KV | PostgreSQL rows JSONB | Cache с version/TTL/invalidation | CAS/version check или row lock |
| Attachments/blobs | S3-compatible object storage; metadata в PG | Короткоживущий cache допустим | Upload state machine + metadata commit + orphan cleanup job |
| Search | Производная проекция PG FTS на первом этапе | Неавторитетный | Transactional outbox → idempotent indexer |
| Background jobs | Durable outbox/job tables или broker с durable DB record | Worker local memory не является источником истины | Claim/lease + idempotency + retry/dead-letter |
| Migrations | Versioned schema migration artifacts | Нет | Один controlled release job + advisory lock |
| Backup | PG base backup + WAL/PITR + object versioning | Не относится | Coordinated restore point + tested recovery |

### 7.3. Tenant isolation

Shared infrastructure не означает общие права доступа:
- каждый бизнес-запрос получает server-derived Tenant/Workspace context;
- SQL query строится с tenant/workspace scope и проверяется на стороне сервера;
- DB constraints предотвращают невозможные связи между Tenant/Workspace/entity;
- RLS можно рассматривать как дополнительный defense-in-depth, если владелец утвердит DB roles/session variables и доказуемо безопасный reset connection context в pool;
- object metadata содержит Tenant/Workspace ownership; download проверяет authorization до выдачи signed URL/stream;
- search query всегда ограничен Workspace/Tenant scope;
- cache keys включают scope и version; cache failure не открывает доступ к чужим данным.

Не считать AsyncLocalStorage единственной границей изоляции: это механизм передачи request context внутри процесса, а не DB authorization policy.

---

## 8. Проверяемые критерии multi-instance consistency

До принятия B/C обязательны тесты на двух или более независимых driver/app processes с разными connection pools и без общего in-memory state. Только отдельная disposable DB/schema; не shared/staging/prod.

### 8.1. KV / concurrent writes
1. Два процесса читают один entity/version.
2. A и B одновременно меняют разные поля одного агрегата.
3. Система либо сохраняет оба изменения, либо возвращает одному явный conflict; silent lost update запрещён.
4. Изменения разных сущностей не теряются из-за полной перезаписи snapshot.
5. После commit A процесс B читает новую версию в пределах утверждённого consistency SLA.
6. Повтор с тем же idempotency key не создаёт duplicate mutation.
7. Timeout после COMMIT и до HTTP response восстанавливается безопасным replay/query по operation ID.
8. Устаревший expected version возвращает документированный conflict и актуальную version.

### 8.2. Durability / crash / restart
1. Успешный HTTP mutation response выдаётся только после durable COMMIT.
2. Kill process после ответа не теряет подтверждённую запись.
3. Kill process до ответа приводит к однозначному результату: операция committed/replayable либо не committed; неопределённое состояние разрешается idempotency record.
4. Restart любого app instance читает одинаковое committed state.
5. Retry после transient PG failure не дублирует данные и не скрывает permanent failure.
6. Shutdown drain — дополнительная защита, не единственный механизм durability.

### 8.3. Blob
1. Два процесса создают/читают один blob и одинаковый hash в пределах одного Workspace.
2. Blob, на который ссылается committed entity, не удаляется GC другого процесса.
3. Crash между upload bytes и metadata commit оставляет orphan, который удаляется только после grace period.
4. Crash между metadata commit и завершением upload не создаёт ссылку на отсутствующий объект.
5. Cross-Workspace/Tenant read/delete всегда denied.
6. Hash/size проверяется при upload/download/recovery.
7. Restore восстанавливает metadata и bytes в согласованной версии.

### 8.4. Search
1. Изменение source entity и outbox event фиксируются одной DB transaction.
2. Два worker/process одновременно обрабатывают один Workspace без потери или перемешивания index generation.
3. Повторная доставка события идемпотентна.
4. Падение worker после DELETE/частичной записи не оставляет индекс permanently empty/partial.
5. Rebuild повторяется параллельно с новыми mutations без отката индекса на старую версию.
6. Search query соблюдает Tenant/Workspace scope.
7. Freshness SLA определён владельцем; не задавать точное значение без решения.

### 8.5. Migrations / deploy
1. Два migration runners стартуют одновременно: один применяет migration, второй безопасно ждёт.
2. Повторное применение той же версии идемпотентно.
3. Старый и новый app versions работают в expand/contract окне без несовместимого schema write.
4. App instance не обслуживает запросы до подтверждения совместимой schema version.
5. Migration failure останавливает release и оставляет диагностируемое состояние.
6. Rollback/forward-fix проверен на disposable копии с сохранением данных.
7. Runtime DB role не имеет DDL permissions, если migration job использует отдельную роль.

### 8.6. Backup / restore / DR
1. Утверждены RPO/RTO.
2. Есть PITR restore PostgreSQL на чистую среду в выбранную точку времени.
3. Blob object versions восстанавливаются к совместимому DB restore point.
4. Проверяются row counts, foreign keys, tenant boundaries, blob hashes и search rebuild.
5. Восстановление не использует исходный app node или его local disk.
6. Secrets/keys recovery описан отдельно; backup без ключа расшифрования не считается восстановлением.
7. Drill повторяется по runbook и сохраняет evidence с exact schema/app SHA.

### 8.7. Изоляция
1. Негативные тесты cross-Tenant и cross-Workspace для KV, relational, blob, search, backup export и restore.
2. Параллельные запросы с разными ALS contexts не протекают между Workspace.
3. Connection pool не сохраняет tenant/session variable от предыдущего запроса.
4. Ошибка/отмена запроса не оставляет транзакцию или scope на переиспользованном соединении.
5. Cache key, search index key, object metadata и outbox record содержат проверяемый scope.

---

## 9. Риски и зависимости

| ID | Риск / зависимость | Серьёзность | Что требуется |
|---|---|---|---|
| ST-01 | Process-local mirror и write-behind не совместимы с несколькими writers | BLOCKER | DB-authoritative reads/writes и concurrency control |
| ST-02 | Mutation response может предшествовать durable DB commit | BLOCKER для строгой durability | Синхронный transaction commit до успешного ответа |
| ST-03 | Relational schema частично подготовлена, snapshot-to-relational transition не завершён | HIGH | Domain-by-domain canonical model и backfill plan |
| ST-04 | Blob mirror/GC зависит от локального snapshot refs | HIGH | Shared object/DB storage + reference-safe GC |
| ST-05 | Search debounce и queue process-local, PG replaceAll не versioned | HIGH | Outbox + idempotent versioned indexer |
| ST-06 | PostgreSQL system backup path не доказывает полный backup relational/control-plane DB | BLOCKER для DR acceptance | PITR/WAL + restore drill + object backup |
| ST-07 | Startup migrations смешивают app boot и schema deployment | HIGH | Dedicated migration job, owner/schema ownership map |
| ST-08 | Pool max=10 на процесс без глобального connection budget | HIGH | Connection budget, pooler, backpressure |
| ST-09 | Dual migration domains app PG schema vs TXCore SQL/W4 | HIGH | Schema ownership/dependency map and sequencing |
| ST-10 | Auth/session secrets are file-backed | HIGH, related dependency | Separate shared session authority decision |
| ST-11 | Tenant/Workspace authorization and epoch fencing remain separate blockers | BLOCKER for tenant-scoped admission | Close resolver + mutation epoch invariant before Storage consumers |
| ST-12 | External object storage adds region, retention, encryption, key and lifecycle requirements | HIGH | Owner approves provider/region/security model |
| ST-13 | Cross-store consistency PG + object store is not one ACID transaction | HIGH | Upload state machine, orphan cleanup, durable metadata lifecycle |
| ST-14 | Restore DB and blobs from different points can create missing/unreferenced attachments | HIGH | Versioned object backup + coordinated restore manifest |

---

## 10. Порядок будущих работ (без реализации в рамках этого задания)

1. **Owner architecture decisions.** Утвердить target topology, durability semantics, data region, object storage policy, RPO/RTO и migration ownership.
2. **Storage target design.** Описать canonical model для KV/relational/blob/search и dual-write elimination. Определить API/service repository boundary и version/conflict contract.
3. **Migration strategy.** Составить inventory snapshot collections, direct SQL domains, schema tables, routes, background writers и consumer call sites. Назначить source of truth для каждого домена.
4. **Durable mutation foundation.** В будущей отдельной задаче реализовать DB-first mutation transaction, optimistic concurrency/idempotency и transactional outbox. Не переносить все коллекции одной миграцией.
5. **Relational slices.** Переводить домены по одному: read/write compatibility, backfill, dual-read validation, controlled cutover, rollback/forward-fix. Dual-write без transaction/outbox запрещён.
6. **Blob migration.** Ввести metadata/object lifecycle, upload/download authorization, versioned backup и orphan cleanup.
7. **Search migration.** Перевести debounce на durable outbox/indexer, добавить index version/rebuild checkpoints.
8. **Migrations/operations.** Выделить release migration job, отдельные DB roles, schema compatibility gates, connection pooling, health/metrics/runbooks.
9. **Backup/restore.** Реализовать PITR/WAL and object restore strategy, выполнить изолированные DR drills.
10. **Multi-instance acceptance.** Два и более независимых app instances + независимые pools; выполнить критерии раздела 8.
11. **Только после этого** разрешать перенос P0-E Storage и dependent Auth/Tenant/Authorization packages по отдельному owner-approved transfer slice.

Параллельно можно готовить contract docs и route inventory, но не подключать multi-instance runtime на текущем write-behind.

---

## 11. Критерии приёмки Storage

Storage может получить статус **READY FOR MULTI-INSTANCE TRANSFER** только если выполнены все пункты:

- [ ] Владелец утвердил topology A/B/C и production durability promise.
- [ ] PostgreSQL — canonical source of truth для relational/KV records; нет authoritative per-process full snapshot mirror.
- [ ] Успешный mutation response означает committed durable transaction.
- [ ] Конкурентные изменения не теряются; version conflicts явны и протестированы.
- [ ] Idempotency/replay contract определён для всех non-idempotent mutations.
- [ ] Blob bytes доступны всем app instances; metadata и authorization Tenant/Workspace enforced; GC race-safe.
- [ ] Search обновляется durable/idempotent механизмом с утверждённым freshness SLA.
- [ ] Migrations выполняются controlled job; schema compatibility/rollback/forward-fix проверены.
- [ ] Backup включает PostgreSQL relational/control-plane/KV data и blobs; PITR/WAL restore drill успешен.
- [ ] RPO/RTO измерены и приняты владельцем.
- [ ] Multi-process crash/restart/concurrency/failover tests пройдены на disposable PG16/PG17.
- [ ] Tenant/Workspace isolation подтверждена отдельно для KV, relational, blob, search, backup/export и restore.
- [ ] Metrics/alerts покрывают queue lag, DB pool saturation, failed transactions, outbox lag, index lag, backup age, restore drills.
- [ ] Runbooks и operator ownership утверждены.
- [ ] Нет незакрытых BLOCKER по Tenant epoch fencing и authorization, необходимых для admission dependent packages.

Passing migration tests or single-driver persistence tests alone is not sufficient.

---

## 12. Решения, которые должен принять владелец проекта

1. **Target topology:** подтвердить ли multi-instance/multi-host как обязательную цель первой SaaS поставки? Моя рекомендация — да.
2. **Temporary topology:** разрешён ли один active app process на одну DB как ограниченный переходный режим? На какой срок/для каких tenants и с каким допустимым RPO?
3. **Durability:** должен ли успешный HTTP response гарантировать, что бизнес-изменение уже committed в PostgreSQL? Моя рекомендация — да.
4. **KV scope:** какие данные остаются bounded JSONB KV, а какие переводятся в relational entities? Нужен owner-approved domain map.
5. **Blob storage:** утвердить S3-compatible object storage или временно оставить BYTEA в PostgreSQL? Для масштабируемого SaaS рекомендую object storage; регион и провайдер требуют отдельного решения.
6. **Search freshness:** допустима ли bounded eventual consistency после commit, и какой SLA? Если нет — нужен синхронный transactional index path для критичных сценариев.
7. **Database operations:** отдельный migration job и отдельные runtime/migration DB roles — принять как целевое правило?
8. **Backups:** утвердить RPO/RTO, retention, PITR window, backup region, encryption/key custody и частоту restore drills.
9. **Data residency:** подтвердить регион хранения PostgreSQL, blobs, backups и logs; исходный проектный ориентир — РФ, но он требует подтверждения владельцем для каждого класса данных.
10. **Scale/cost:** какой ориентир по активным Tenant, Workspace, одновременным пользователям, объёму вложений и пиковым RPS использовать для capacity planning?
11. **RLS:** требуется ли PostgreSQL Row-Level Security как defense-in-depth или достаточно строго проверяемых repository predicates + FK/constraints? Решение должно учитывать pool session context reset.
12. **Legacy compatibility:** какой срок поддерживать старый snapshot API и SQLite/file drivers после перехода на DB-first модель?

---

## 13. Итоговое решение

### Текущая Storage-архитектура

**BLOCKED** для целевого shared SaaS multi-instance deployment.

Причины:
- один process-local mirror и очередь на app process;
- stale reads и lost update не исключены между экземплярами;
- write-behind не гарантирует commit до успешного ответа;
- blob GC и search rebuild зависят от локального состояния;
- PG backup/restore в application code не доказывает полный backup всей shared DB;
- normalized relational migration ещё не завершена;
- migration lock решает только конкуренцию DDL startup, не runtime consistency.

### Что можно сохранить
- PostgreSQL schema и Workspace/Tenant FK constraints после schema ownership review;
- advisory migration lock как safety mechanism;
- retry classification, failure telemetry и shutdown flush как defense-in-depth для legacy compatibility;
- blob content hash и Workspace-scoped identity при новом object lifecycle;
- PostgreSQL FTS как первый search backend после durable indexing redesign;
- SQLite/file drivers для local/dev/test, не как multi-instance production store.

### Что требуется изменить

**REWORK** process-local snapshot/write-behind runtime, blob lifecycle/GC, search update path и PostgreSQL backup/restore architecture до multi-instance admission.

**Финальная рекомендация по текущей Storage-архитектуре: BLOCKED.** Владелец должен утвердить целевую topology и durability/DR decisions; до этого не переносить P0-E и не подключать multi-instance dependent packages.

---

## 14. Ограничения выполненной работы

Выполнено: read-only анализ указанных документов, текущих refs, исходного CORE code snapshot, storage drivers, migration schema, backup implementation и существующих тестов/CI evidence.

Не выполнялось:
- product code, tests, workflows, config, SQL, migrations или infrastructure changes;
- запуск тестов, CI, fixtures или destructive DB operations;
- merge, rebase, cherry-pick, branch creation или package transfer;
- изменение CORE_INVENTORY.md, MIGRATION_REGISTER.md или иных Coordination registers;
- любые staging/production операции.

**Единственное разрешённое изменение:** добавление настоящего аналитического документа в CORE working branch.
