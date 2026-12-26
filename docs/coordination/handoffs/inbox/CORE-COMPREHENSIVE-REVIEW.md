# CORE — Comprehensive Server Architecture Review

**Проект:** Var3-Qwen  
**Репозиторий:** https://github.com/avsuglobov/Var3-Qwen  
**Роль:** CORE — Architecture, Security, DB and System Changes  
**Дата проверки:** 2026-12-26  
**Статус документа:** read-only architecture review; findings привязаны к конкретным Git refs ниже.

---

## 1. Резюме для владельца

### Итог

**CORE в текущем состоянии не готов к общей SaaS-интеграции с несколькими экземплярами приложения и полноценным клиентским enablement.** При этом значительная часть базовых SaaS-механизмов уже существует: PostgreSQL control plane, Tenant/Workspace lifecycle API, отдельный Platform Operator grant, API error catalog, SaaS product-block routes, AI provider usage capture, AI credit ledger runtime, отдельный Transaction Manager/TAC runtime и инфраструктурные backup/PITR scripts.

Наличие этих модулей не означает, что они образуют единый принятый production runtime. Критические границы остаются раздельными.

| Пакет | Оценка | Основание |
|---|---|---|
| P0-E Storage | **BLOCKED** | PostgreSQL legacy runtime использует process-local mirror и асинхронный write-behind; межпроцессная согласованность не обеспечена |
| P0-A Auth / Session | **REWORK** | Сессии и account identity хранятся в локальном secrets-файле; shared session authority и cross-instance revocation не доказаны |
| P0-B Tenant / Workspace | **REWORK / BLOCKED** | Lifecycle projection проверяет generation epoch, основной request resolver и additional Workspace provisioning — нет |
| P0-C Authorization | **REWORK** | Есть fail-closed guards и негативные unit-тесты, но нет полной runtime-матрицы route × method × principal × scope × permission |
| P0-D Shared API Contracts | **KEEP + CONTRACT-FIRST** | Типизированный error catalog и REST adapter есть; нет проверки согласованности известного body.code с HTTP status |
| SaaS Import | **REWORK** | Серверный job/row-outcome путь существует; UI consumer SaaS Import не подтверждён |
| SaaS AI / accounting | **REWORK** | Provider usage фиксируется отдельно; AI credit reservation/settlement runtime не связан с фактическим AI execution path |
| Support | **REWORK** | Ticket read/create есть; dispatch выключен, read/ack и полный SLA execution не подтверждены |
| Platform Operator | **KEEP WITH GAPS** | Отдельный grant и strict lifecycle guard есть; operational UI/acceptance и полный privilege matrix не доказаны |
| CRM / Leads | **REWORK** | Legacy Workspace-scoped CRM работает отдельно от SaaS CRM authorization, tenant-level quotas и принятой data-scope модели |
| TM / TAC | **BLOCKED для runtime admission** | Код и SQL-контракт существуют, но runtime fail-closed до отдельного enablement; TC-W4-001/002 не являются разрешением на применение |
| Migrations / DR | **REWORK / NOT VERIFIED** | Есть PostgreSQL migrations, отдельный TXCore runner и backup/PITR workflow; нет подтверждённого operational RPO/RTO и production restore evidence |

### Ключевые выводы

1. **Текущий PostgreSQL Storage нельзя использовать как multi-instance authoritative store.** Запросы чтения KV/blob обслуживаются из локальных Map; записи ставятся в локальную очередь и могут быть подтверждены приложением до PostgreSQL COMMIT. Несколько процессов могут иметь разные зеркала одной базы.
2. **Session authority не является общей для нескольких узлов.** Auth block находится в installation-local .data/secrets.json. Атомарный rename защищает отдельную запись файла от частичного содержимого, но не обеспечивает distributed locking, общую видимость между хостами или защиту от конкурирующих read-modify-write.
3. **Generation epoch реализован неравномерно.** Lifecycle projection и first-Workspace provisioning проверяют epoch. Основной resolver, используемый guardTenantApi, и additional Workspace provisioning не проверяют его.
4. **Route guard inventory — структурная проверка, а не доказательство авторизации.** Тест охватывает 127 route files и ищет вызов одного из известных guard helpers в экспортированном HTTP handler. Он не доказывает правильный principal, scope, permission, порядок guard относительно side effect, корректность service transaction или отсутствие race.
5. **AI usage capture и AI credit debit — разные операции.** Gateway сохраняет provider usage. Отдельный credit runtime умеет issue/reserve/settle/release, но в просмотренном AI execution path нет вызова этого runtime.
6. **TM/TAC нельзя считать включённым только по наличию модулей и SQL.** Transaction Core pool требует отдельного DSN, explicit runtime flag, non-superuser app role и проверки схемы/RLS. При выключенном флаге он fail-closed. TC-W4-001/002 прямо требуют отдельного owner-approved migration plan.
7. **UI-потребители есть только для части контрактов.** Workspace switcher, pending Tenant queue и Support consumer найдены в текущем UI HEAD. Tenant registration, SaaS Import и SaaS AI editor consumer не подтверждены. Legacy Leads import и legacy Agents UI нельзя считать SaaS Import и SaaS AI editor.
8. **Coordination branch содержит устаревшие branch refs.** Её правила остаются источником координации, но исторические refs из текста нельзя принимать за текущие Git refs без повторной проверки.

### Что можно продолжать параллельно

- contract-first уточнение API DTO, ошибок, retry/idempotency;
- проектирование Storage target architecture и capacity/DR decisions;
- подготовка route/action permission matrix;
- уточнение AI accounting, Support operations и SaaS Import contracts;
- UI разработка против конкретного CORE SHA в рамках CD-008.

### Что нельзя принимать

- multi-instance shared SaaS на текущем process-local Storage;
- production session revocation на нескольких узлах;
- tenant admission без единого epoch invariant;
- TM/TAC production route admission без отдельного разрешения и реальных approved identity mappings;
- monetized AI без provider-attempt reconciliation и credit settlement integration;
- Support notification delivery/SLA как работающий operational feature;
- наличие Draft PR или зелёного старого CI как доказательство готовности текущего HEAD.

---

## 2. Проверенные refs и метод

### 2.1. Git refs на момент проверки

| Объект | Точный SHA | Значение |
|---|---|---|
| Исходный CORE code baseline | d9167b182e7834b15c46ec067194581534ce6164 | Единственная версия продукта, по которой сформированы основные code findings |
| CORE branch HEAD | ecb5b4349cc7517c42fba4d84a0e03376c403707 | Текущая ветка saas/w4-product-foundation |
| main HEAD | 2f3c312d6f779d6f13e76c212ec8cbb24e721d2f | main не изменялся в этой работе |
| UI-frontend HEAD | b3af8182774b78b69a516df03fcaea29de15320e | Фактический UI source snapshot для проверки потребителей |
| Coordination HEAD | 8da96f0030a34b561ecc3110096839200488eb4e | Фактическая Coordination branch |
| PR #127 | head ecb5b4349cc7517c42fba4d84a0e03376c403707 | Open / Draft / Unmerged; base branch main |

PR #127 оставлен без изменений. Его состояние проверено через GitHub: state=open, draft=true, merged=false. Изменять PR, его target, ветки или main в рамках задания не требовалось и не выполнялось.

### 2.2. Сравнение baseline с CORE HEAD

Git compare d9167b182e7834b15c46ec067194581534ce6164 → ecb5b4349cc7517c42fba4d84a0e03376c403707 показал ровно три добавленных Markdown-файла:

- docs/coordination/handoffs/inbox/CORE-CROSS-REVIEW-UI-P0-RESULT.md — 290 строк;
- docs/coordination/handoffs/inbox/CORE-P0-PACKAGE-DECOMPOSITION-RESULT.md — 703 строки;
- docs/coordination/handoffs/inbox/CORE-STORAGE-ARCHITECTURE-DECISION.md — 655 строк.

Удалений нет. Product code, tests, workflows, config, SQL, migrations и infrastructure files между этими SHA не изменялись. Следовательно, продуктовый source snapshot на ecb5b4 эквивалентен baseline d9167b; более поздние три документа использованы только как дополнительные аналитические материалы, не как доказательство более позднего runtime.

### 2.3. Координационные документы

На Coordination SHA 8da96f0030a34b561ecc3110096839200488eb4e прочитаны:

- docs/coordination/README.md
- docs/coordination/WORKSTREAMS.md
- docs/coordination/INTEGRATION_CONTRACTS.md
- docs/coordination/HANDOFF_REGISTER.md
- docs/coordination/DECISIONS.md
- docs/coordination/BLOCKERS.md
- docs/coordination/INTEGRATION_STATUS.md
- docs/coordination/BASELINE.md
- docs/coordination/HANDOFF_TEMPLATE.md

Дополнительно изучены три аналитических документа на CORE HEAD ecb5b4:

- CORE-STORAGE-ARCHITECTURE-DECISION.md;
- CORE-P0-PACKAGE-DECOMPOSITION-RESULT.md;
- CORE-CROSS-REVIEW-UI-P0-RESULT.md.

### 2.4. Расхождение Coordination refs

В Coordination snapshot 8da96f текст содержит более ранние значения main 749a4048…, CORE b3e8d66… и UI 79ed1c9…. Фактические refs, прочитанные непосредственно из Git, на момент этой проверки: main 2f3c312…, CORE ecb5b4… и UI b3af818….

Это подтверждённое расхождение snapshot-данных. Оно не меняет архитектурные выводы по baseline d9167b, но делает обязательной повторную сверку refs перед любой интеграцией или CI acceptance. Не переносить исторические статусы workflow и результаты тестов на текущие HEAD.

### 2.5. Границы проверки

- Проведён статический code/documentation review по указанному commit SHA и релевантным файлам.
- Не запускались тесты, workflow, миграции, SQL, fixture, backup/restore, deployment или runtime operations.
- Не выполнялся dynamic multi-process test и не подключались внешние DB/серверы.
- Выводы об отсутствии вызова/consumer ограничены просмотренными source paths и точными refs; непроверенное отмечено NOT VERIFIED.
- Подтверждённое расхождение кода не называется exploit без воспроизведения.

---

## 3. Карта текущей серверной архитектуры

### 3.1. Логические контуры

1. **HTTP/API:** Next.js route handlers в web/app/api; общая клиентская абстракция — web/lib/api/types.ts и rest-adapter.ts.
2. **Legacy business runtime:** snapshot engine, Workspace context, collections/repositories, file/SQLite/PostgreSQL StorageDriver.
3. **Auth/session:** account users и sessions в installation-local secrets file; cookies читаются route-level helpers.
4. **W-3 Tenant control plane:** saas_tenants, saas_tenant_memberships, saas_tenant_workspaces, platform grants, lifecycle projection и audit в PostgreSQL.
5. **W-4 product blocks:** AI, Support, Onboarding/Import, Commercial и связанные PostgreSQL таблицы/handlers.
6. **AI gateway:** provider calls, trace, per-Workspace legacy quota и Tenant provider-usage capture.
7. **AI credits:** отдельные transactional issue/reserve/settle/release functions и ledger.
8. **Transaction Core:** отдельный TC pool, TAC issuer, TX-1/TX-2 manager, operations/receipts/audit/outbox и RLS contract.
9. **Operations:** application JSON backup, external pg_dump/pg_restore scripts и отдельный PITR validation workflow.

### 3.2. Схема потока

Client / UI  
→ Next.js route handler  
→ route-level guard  
→ account session из secrets.json  
→ Tenant/Workspace resolver из PostgreSQL (для Tenant API)  
→ Workspace ALS context  
→ legacy snapshot engine / direct PostgreSQL domain transaction / отдельный TC pool  
→ PostgreSQL и/или локальный file-backed secrets/blob state.

Эти слои пока не имеют одной общей durability и identity boundary: session state находится в файле, legacy KV/blob runtime использует локальный mirror, W-3/W-4 домены используют прямые PostgreSQL запросы, а Transaction Core использует отдельный pool и собственный TAC/RLS protocol.

---

## 4. Блок 1 — Storage

### 4.1. Текущие драйверы

**web/lib/server/store.ts — createStore(), apiOf(), withWorkspaceNamespace()**  
Blob SHA: 5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c.

Поддерживаются:

- SQLite — default local/server mode;
- JSON file — dev/e2e compatibility mode;
- PostgreSQL — AIWS_DB_DRIVER=postgres + DATABASE_URL.

Snapshot engine остаётся прежним. Для не-default Workspace ключи получают суффикс @@ws:<id>; default Workspace сохраняет старый глобальный namespace для обратной совместимости. Это означает, что приложение ещё не перешло на полностью relational repository model.

**web/lib/server/storage/pg-migrations.ts — PG_SCHEMA_VERSION, migratePostgres()**  
Blob SHA: 049b92785bfb51384ad6cdc0a996e04a8b4e568d.

Schema version = 7. Есть workspaces, workspace_members, legacy business tables, workspace_kv JSONB, blobs BYTEA, search_docs и SaaS control-plane tables. Комментарий миграции прямо указывает, что legacy collections остаются единым JSON snapshot в workspace_kv, а перевод в отдельные relational rows планировался следующим этапом.

### 4.2. PostgreSQL runtime и write-behind

**web/lib/server/storage/postgres.ts — createPostgresDriver(), enqueue(), drain(), flushKv(), setItem(), getItem(), transaction()**  
Blob SHA: ff71b65d031b811bc6fd0fa22b68a64bc9f73457.

Подтверждённые детали:

- строки KV, blobs и search docs зеркалируются в локальные Map процесса;
- startup выполняет migration и загружает workspace_kv и blobs из PostgreSQL в локальную память;
- getItem() читает локальный mirror, а не выполняет запрос к PostgreSQL;
- setItem() обновляет локальный mirror и ставит flushKv() в process-local queue;
- enqueue() запускает drain() асинхронно; запись в PostgreSQL выполняется позднее;
- retry queue, failed labels, retry counters и close/flush state принадлежат конкретному процессу;
- transaction() сначала дожидается локального drain и блокируется при sticky failed writes, затем выполняет отдельную PostgreSQL transaction;
- глобальный singleton через globalThis предотвращает дублирование driver внутри процесса, но не является межпроцессным singleton;
- кодовый комментарий прямо задаёт ограничение «один процесс-инстанс на базу».

Следствие: успешный ответ mutation route, использующего обычный snapshot StorageDriver.setItem(), не равен доказанному PostgreSQL COMMIT. При crash между обновлением mirror и завершением queue последняя запись может не попасть в DB. Flush/transaction endpoints частично ждут очередь, но это не меняет общий контракт StorageDriver.

### 4.3. Несколько процессов и узлов

**Статус: BLOCKED.**

Несколько процессов могут открыть одну PostgreSQL DB, но каждый загрузит собственные KV/blob/search mirrors. Нет общей invalidation/version fence, distributed queue или compare-and-swap для snapshot generation.

Классы риска:

| Сценарий | Возможный результат |
|---|---|
| Process A и B прочитали один snapshot; каждый изменил своё состояние | Последняя запись целого snapshot может затереть изменения другого процесса |
| A обновил mirror, B продолжает читать старую Map | Stale reads после уже выполненной записи другого процесса |
| A подтвердил mutation до завершения queue и завершился аварийно | Потеря последней неподтверждённой в PostgreSQL записи |
| A и B выполняют search replaceAll | Несогласованные DELETE/INSERT и локальные индексы |
| A выполняет blob GC по своему snapshot, B ещё ссылается на blob | Удаление bytes, которые другой процесс считает используемыми |
| Несколько хостов с локальными .data/secrets.json | Разные session state, API keys и provider credentials на узлах |

Несколько экземпляров на одной VM/в одном cluster и несколько узлов имеют один и тот же фундаментальный риск. Общий PostgreSQL не делает process-local Map общей.

### 4.4. KV и relational data

**KV:** legacy business collections остаются JSON snapshot в workspace_kv. Обновление целой строки snapshot — last-writer-wins на уровне процесса/ключа. Для целевого SaaS это не приемлемая authoritative write model при нескольких writers.

**Relational:** control-plane и отдельные W-4 domains уже используют прямые SQL запросы и PostgreSQL transactions. Это хорошая основа для дальнейшего развития, но создаёт гибридную модель с разной durability boundary: relational transaction может быть committed отдельно от legacy snapshot write-behind.

**Рекомендация:** PostgreSQL должен быть authoritative read/write store. Mutation route должна завершаться после DB COMMIT; конкурентные обновления должны иметь optimistic version/conditional update или явную operation idempotency. Snapshot можно оставить временным compatibility adapter, но не как durability boundary.

### 4.5. Blobs / вложения

В PostgreSQL bytes лежат в blobs.BYTEA, но приложение также держит bytes в process-local Map. getBlob() читает Map. putBlob() добавляет bytes в Map и ставит INSERT в локальную очередь. gcBlobs() принимает refs из текущего snapshot и удаляет локальные элементы/ставит DELETE в очередь.

**Статус: REWORK.**

Для multi-instance требуется:

- общий object storage (S3-compatible или иной owner-approved service);
- PostgreSQL metadata: tenant_id, workspace_id, object key, hash, size, MIME, owner entity, retention/legal state;
- authorization перед stream/signed URL;
- immutable/versioned objects;
- race-safe GC через reference/version state или mark-and-sweep с grace period;
- cross-Tenant и cross-Workspace negative tests.

BYTEA допустим как временный вариант для небольших файлов, но чтение должно быть DB-authoritative, а не из локальной Map.

### 4.6. Search

В PostgreSQL создан search_docs с generated tsvector, Russian configuration и GIN index. Query использует workspace_id и tsquery. Однако index rebuild инициируется через process-local debounce в store.ts, а replaceAll() обновляет local docs Map и ставит в очередь DELETE workspace rows, затем INSERT строк.

**Статус: REWORK.**

Нет подтверждённого durable outbox/rebuild job, который обеспечивает повторное построение после crash и согласованность между несколькими экземплярами. Для целевого SaaS можно оставить PostgreSQL FTS как первый поисковый движок, но индекс должен быть производной проекцией с durable event/outbox и идемпотентным rebuild.

### 4.7. Migrations

W-3 PostgreSQL migration runner использует transaction advisory lock, чтобы сериализовать применение DDL и запись версии схемы. Это защищает от одновременного выполнения одних и тех же migrations несколькими процессами.

Это **не** решает:

- stale runtime mirrors;
- конкурентные business writes;
- потерю write-behind до COMMIT;
- безопасный rollout нескольких версий приложения;
- rollback несовместимых schema changes.

TXCore имеет отдельный Python migration runner и собственные TC-0101…TC-0108 migrations. W4 SQL TC-W4-001/002 — отдельные additive scripts, для staging/production прямо требуют owner-approved migration plan.

**Рекомендация:** dedicated migration job, expand/contract, migration manifest + checksum, preflight, rollback/forward-fix plan, version compatibility matrix, запрет запуска migrations каждым app process в target topology.

### 4.8. Backup / restore / DR

Нужно различать два контура.

**Application backup:** web/lib/server/backups.ts создаёт JSON snapshot default data + secrets.json + workspace secrets. Встроенный optional driver backup сохраняет физическую копию только если драйвер поддерживает backup method; PostgreSQL driver такого физического backup method не реализует. restoreBackup() импортирует JSON snapshot через importSnapshotWithPrefs и не восстанавливает полный PostgreSQL cluster с relational SaaS tables.

**Operational backup:** deploy/scripts/backup.sh использует pg_dump -Fc, архивирует secrets/attachments/blobs и может отправлять архив через rclone в удалённое object storage. deploy/scripts/restore.sh выполняет pg_restore и пересоздание целевой DB; это операция с разрушительным воздействием на целевой DB, в рамках настоящего задания не запускалась.

Есть отдельный .github/workflows/w01-backup-restore.yml для PITR/restore validation на PostgreSQL 16/17, включая base backup, WAL continuity, PITR и negative checks. Наличие workflow и скриптов подтверждает реализацию operational tooling, но не подтверждает реальный production restore drill, региональную независимость, доступность ключей, принятые RPO/RTO или фактическое состояние внешнего backup destination.

**Статус: REWORK / NOT VERIFIED.**

Обязательные owner decisions: RPO, RTO, retention, PITR window, backup region, encryption/key custody, object versioning, frequency of restore drills, backup isolation from production credentials. Приёмка — восстановление disposable копии полного PostgreSQL + files/blobs/secrets с проверкой counts, FK, tenant boundaries, hashes и application smoke.

### 4.9. Tenant isolation в Storage

Legacy Storage изолирует snapshot/KV/blob/search по Workspace ID, передаваемому через AsyncLocalStorage. Tenant mapping и membership проверяются route guard до использования Workspace context. В control plane есть tenant/workspace foreign keys и отдельные SQL predicates.

Это не эквивалентно доказанной database-level Tenant isolation для всех таблиц. Для legacy W-3 data path основная граница — server-derived Workspace context и workspace_id. TXCore schema app.* имеет отдельный RLS/TAC contract. Эти контуры нельзя смешивать: RLS в app.* не доказывает RLS для legacy workspace_kv, blobs или остальных W-3 таблиц.

Нужно подтвердить coverage всех tables/queries, direct SQL paths, backup/export/restore, search, object metadata и worker access. До этого статус полной Tenant isolation — NOT VERIFIED.

### 4.10. Целевая Storage архитектура

Рекомендация для общей SaaS-инфраструктуры:

1. Stateless app instances; ни одна бизнес-операция не зависит от process-local authoritative mirror.
2. PostgreSQL — source of truth для relational/control-plane/KV data. Каждая mutation подтверждается после COMMIT.
3. Optimistic concurrency/version columns и idempotency keys для replayable mutations.
4. Object storage для blobs; PostgreSQL хранит metadata и ownership.
5. Transactional outbox для search, notifications, integrations, AI events и других async side effects.
6. Durable workers с leases, retry/backoff, dead-letter/reconciliation и observable lag.
7. PostgreSQL FTS как начальный search backend; индекс rebuildable из source data/outbox.
8. Connection pool budget и pooler — после определения transaction/session binding; не использовать transaction-pooling proxy для TAC, пока не доказана привязка TAC к тому же backend connection.
9. Dedicated migration job с expand/contract.
10. PostgreSQL PITR/WAL + object versioning/backup + регулярный restore drill.

Redis/pubsub invalidation сам по себе не исправит lost update, write-before-commit и blob GC races. Кэш допустим только как необязательная read optimization с version/fencing protocol.

### 4.11. Storage verdict

**BLOCKED** для multi-instance SaaS. Временный single-writer режим допустим только при явном deployment fence: строго один active writer на DB, мониторинг failed queue, controlled restart и документированное принятие durability risk. Если пользовательские изменения должны гарантированно сохраняться до ответа API, mutation path всё равно необходимо перевести на synchronous DB commit до запуска даже одного production instance.

---

## 5. Блок 2 — Auth, Session, Tenant и Workspace

### 5.1. Auth/session storage

**web/lib/server/secrets.ts — readAuthBlock(), writeAuthBlock(), atomicWriteSecrets()**  
Blob SHA: bd64f275e8bd00c8e085faa0e2aadacd254abab9.

Auth block хранится в installation-global secrets.json, а не в Workspace secrets. Файл записывается через temporary file + rename с правами 0600; при production без master key запись fail-closed. Секреты и provider credentials шифруются envelope AES-256-GCM при корректной конфигурации master key.

**web/lib/server/auth.ts — createSession(), sessionContextOf(), dropSession(), dropUserSessions()**  
Blob SHA: d8a338365a9c86802b139f45c5f5344325196411.

Сессия содержит token, userId, createdAt и optional workspaceId. sessionContextOf() читает auth block из файла, ищет живую сессию и пользователя. Logout/revoke переписывает файл без соответствующего token/session.

Проблема для multi-instance: нет общей PostgreSQL/Redis session authority и нет distributed concurrency control. Если несколько хостов имеют собственные data directories — сессии расходятся. Если несколько процессов используют общий файл/volume — атомарный rename не решает lost update между конкурентными read-modify-write операциями. Поэтому межпроцессный logout/revoke и immediate session expiry не доказаны.

**Статус: REWORK.**

Целевое решение: durable shared session store, version/fencing и atomic revoke; либо единый session service. Cookie/session policy должна быть согласована с CSRF/origin policy, proxy trust, Secure, HttpOnly, SameSite, key rotation и audit. Текущий cookie — HttpOnly/SameSite=Lax; Secure зависит от x-forwarded-proto или AIWS_SECURE_COOKIE. Корректность proxy header sanitization в реальной инфраструктуре — NOT VERIFIED.

### 5.2. Различие principal и ролей

В текущем коде существуют отдельные понятия:

- account/session identity и legacy account role;
- Tenant role: tenant_admin / member;
- Workspace role: admin / manager / viewer;
- Platform Operator: отдельный durable grant.

Эти уровни не должны схлопываться в один enum или UI label. Tenant Admin получает Workspace admin authority для approved Workspaces в рамках Tenant; обычный Tenant member должен иметь Workspace membership. Platform Operator grant не наследуется от Tenant Admin или Workspace admin.

### 5.3. Tenant request resolver

**web/lib/server/tenant-context.ts — resolveTenantRequestContext()**  
Blob SHA: ca7f2d391646ae7d5e2efe0102a5950596791bbb.

Resolver проверяет:

- Tenant active;
- Tenant membership active;
- approved Workspace mapping;
- Tenant role tenant_admin либо Workspace membership с ролью admin/manager/viewer;
- default Workspace не принимается как Tenant context;
- DB error не должен приводить к legacy/global role fallback.

Он вызывается через runtime tenant context store и используется guardTenantApi.

**Критический gap:** SQL не выбирает generation_epoch и scope_generation_epoch и не сравнивает их. Следовательно, текущий request authorization может принять active membership с устаревшим scope generation, если остальные условия выполняются.

### 5.4. Где generation epoch проверяется

| Путь | Проверка | Доказательство |
|---|---|---|
| Tenant lifecycle projection | **Да** | tenant-context-store.ts:126–170 сравнивает String(scope_generation_epoch) и String(generation_epoch) |
| Основной Tenant request resolver | **Нет** | tenant-context.ts:40–63 не выбирает epoch; используется guardTenantApi |
| Workspace switch | **Косвенно вызывает resolver, но сам epoch не проверяет** | workspaces/switch/route.ts:24–36 |
| First Workspace provisioning | **Да** | tenant-first-workspace.ts:41–51 включает tm.scope_generation_epoch = t.generation_epoch |
| Additional Workspace provisioning | **Нет** | tenant-control-plane.ts:289–299 проверяет active Tenant Admin membership, но не epoch |
| Tenant activation | **Да, изменяет generation** | tenant-activation.ts:73–98 увеличивает Tenant generation и синхронизирует scope_generation_epoch memberships |
| TM/TAC request bridge | **Повторно вызывает W-3 resolver, который на baseline не проверяет epoch** | tx/context.ts:63–76 |

Это подтверждённая неоднородность инварианта. Это **не** доказательство exploitability: для такого вывода требуется воспроизведение stale membership и race сценария на disposable DB.

**Решение:** один authoritative predicate, который проверяет Tenant status, membership status, approved mapping, Tenant generation и membership scope generation; использовать его во всех request, switch, provisioning и command paths. Добавить stale/future epoch, revocation, activation/suspension race и concurrent mutation tests.

### 5.5. Tenant registration и activation

**POST /api/tenants/register**

- Session-only identity; actor берётся из session, а не из request body.
- Body: name, 1–100 chars.
- Создаёт pending Tenant + active tenant_admin membership + audit в одной transaction.
- Повторная регистрация возвращает replayed=true и HTTP 200; новая — HTTP 202.
- Multiple registrations → 409 tenant_registration_conflict.
- Platform approval обязателен перед активным Tenant/Workspace creation.

**POST /api/platform/tenants/{tenantId}/activate**

- Strict Platform Operator guard; open/demo mode не принимается.
- Body — пустой strict object.
- Tenant должен быть pending; должен сохраниться минимум один active Tenant Admin.
- Увеличивает generation_epoch, обновляет membership scope_generation_epoch и записывает audit transaction.
- Ошибки: 401, 403, 404, 409, 500.

**GET /api/platform/tenants/pending**

- Strict Platform Operator guard.
- Query: limit 1–100 (default 20), q до 100 chars, after до 512 chars.
- Cursor pagination; DTO содержит id, name, status, createdAt, generationEpoch, nextCursor, hasMore.
- Не должен возвращать PII, email, billing и membership lists.

### 5.6. Workspace discovery/switch/provisioning

**GET /api/workspaces** использует session guard, отдаёт additive response с workspaces, activeWorkspaceId, defaultWorkspaceId и lifecycle context. Projection включает kinds: legacy_default, tenant_pending_approval, tenant_active_no_workspace, workspace_selection_required, workspace_selected, tenant_unavailable, tenant_context_ambiguous. Capabilities — только UI guidance; mutation route должна независимо проверять authority.

**POST /api/workspaces/switch** проверяет session и вызывает durable Tenant resolver для не-default Workspace. Установка default compatibility Workspace снимает Workspace из сессии; последующий guardTenantApi не должен разрешить Tenant data без active Workspace.

**POST /api/workspaces** требует guardTenantApi admin и вызывает provisionTenantWorkspace(). Workspace, Workspace membership, Tenant mapping и audit создаются одной DB transaction. Но additional provisioning path не сравнивает epoch.

**POST /api/tenants/first-workspace** — отдельный session-only path, который самостоятельно выбирает ровно один active Tenant Admin scope, сравнивает epoch, проверяет отсутствие существующего approved Workspace, создаёт Workspace и переключает session. Replay возвращает существующий Workspace.

**Статус Tenant/Workspace: REWORK / BLOCKED** до закрытия epoch invariant и lifecycle/race tests.

---

## 6. Блок 3 — Авторизация и безопасность

### 6.1. Route guards

**web/lib/server/auth.ts — guardApi(), guardTenantApi, guardSessionApi(), guardSystemApi(), guardStrictPlatformOperatorApi()**  
Blob SHA: d8a338365a9c86802b139f45c5f5344325196411.

- guardTenantApi — alias guardApi.
- guardApi проверяет session, active Workspace, durable Tenant membership/mapping через resolver и Workspace role. Viewer допускается только для GET/HEAD; admin/manager constraints применяются по требованию route.
- guardSessionApi проверяет только account session. Он допустим для account endpoints и части lifecycle discovery, но не является Tenant data authorization.
- guardSystemApi / guardPlatformOperatorApi использует отдельный Platform Operator grant, но legacy open/demo mode может быть разрешён вне production или при явном AIWS_ALLOW_OPEN_MODE=1.
- guardStrictPlatformOperatorApi всегда fail-closed без auth block и не принимает open/demo mode; проверяет независимый active grant.

### 6.2. Положительные и отрицательные тесты

**web/tests/tenant-authorization-guard.test.ts** проверяет:

- valid durable Tenant context устанавливается в Workspace ALS;
- отсутствие mapping/membership даёт 403;
- DB unavailable даёт 503;
- viewer не может выполнить mutation;
- Tenant Admin/global account admin не получает Platform Operator автоматически;
- Platform Operator grant проверяется отдельно;
- API key должен быть явно Workspace-bound и пройти durable Tenant resolver.

**web/tests/security-fail-closed.test.ts** проверяет production open-mode behavior: без auth configuration бизнес API возвращает 503, после bootstrap отсутствие session даёт 401, явный demo opt-in ограничен AIWS_ALLOW_OPEN_MODE=1.

**web/tests/tenant-context.test.ts** проверяет approved mapping, active Tenant, membership, Workspace membership, default exclusion и DB failure. Но epoch test отсутствует, потому что основной resolver не загружает epoch.

Это хорошие unit/security tests для отдельных границ, но они не доказывают межпроцессную revocation, DB race behavior или полную route/action authorization.

### 6.3. Route inventory

**web/tests/tenant-route-guard-inventory.test.ts**  
Blob SHA: 5480887fb05c04daaf98c1a26067cc7d89b6a193.

Тест на baseline ожидает 127 route.ts files. Он анализирует экспортированные HTTP methods и требует, чтобы AST содержал один из известных boundary helpers (guardTenantApi, guardApi, guardSessionApi, strict Platform Operator guard, API-key guard, public mapping resolver и т.п.). Отдельно проверяет support incident strict guard, public booking mapping, Tenant registration, Tenant activation и Workspace provisioning.

Ограничение теста: helper presence не доказывает:

- что guard выполнен до чтения/записи чувствительных данных;
- что выбран правильный principal;
- что Workspace/Tenant scope соответствует объекту;
- что route требует конкретный atomic permission;
- что service повторно проверяет authority внутри transaction;
- что side effects атомарны;
- что все отрицательные cases покрыты реальным PostgreSQL.

### 6.4. Permissions и scope

**web/lib/server/saas/permissions.ts** содержит общий permissions helper, но сам факт наличия roles/permissions helper не означает, что каждый API route использует atomic permission registry. Большая часть legacy API защищается ролью admin/manager/viewer и методом HTTP; W-3 control-plane использует Tenant role + Workspace membership; Platform Operator использует отдельный grant; AI assistant domain имеет отдельные capability/action checks.

Нужна полная матрица:

route + method × principal × Tenant role × Workspace role × atomic permission × object scope (own/team/org) × service recheck × DB transaction/RLS × negative test.

### 6.5. Обязательные негативные сценарии

1. Anonymous / expired / revoked session.
2. Session valid, но нет Tenant membership.
3. Tenant suspended/closed/pending.
4. Mapping pending/revoked/ambiguous.
5. Stale/future scope generation.
6. Member без Workspace membership.
7. Viewer на POST/PATCH/DELETE.
8. Tenant Admin другого Tenant.
9. Platform Operator без отдельного grant.
10. Legacy global admin пытается открыть Tenant control-plane.
11. Cross-Tenant read/write/export/blob/search/restore.
12. API key для другого Workspace или отозванный key.
13. Revocation/activation race во время transaction.
14. DB unavailable до и после guard.
15. Cross-process session revoke и Workspace switch.

**Статус Authorization: REWORK.** Существующие guards и negative unit tests сохранить, но не принимать route authorization как закрытый пакет до полной матрицы и runtime tests.

---

## 7. Блок 4 — Серверные API-контракты

### 7.1. Общие типы и ошибки

**web/lib/api/types.ts**  
Blob SHA: fe4767aa321cc0bb024e69045b40c8556104cba9.

ApiErrorCode содержит 27 публичных HTTP transport codes. Domain decision codes и SQLSTATE намеренно не входят в этот union. ApiError несёт code, message, optional detail и retryAfterMs.

**web/lib/api/error-catalog.ts**  
Blob SHA: b7cb2f9be0ee7436f5fdf0900f6dd7b41e90fb5e.

Есть полный status map и fallback map. 409 без распознанного body.code превращается в duplicate. Retry-After parser поддерживает delta-seconds и HTTP date.

**web/lib/api/rest-adapter.ts**  
Blob SHA: 166ac3656ed8458d68107fb29d8af3fd6047c533.

Adapter выбирает recognized body.code, иначе fallback по HTTP status. Он не проверяет, соответствует ли известный body.code фактическому HTTP status. Следовательно, response 500 с body.code=forbidden будет классифицирован как forbidden; это API contract gap, а не доказательство текущей ошибки конкретного handler.

### 7.2. HTTP 409

В каталоге 409 используются для нескольких различных ситуаций:

- duplicate;
- conflict;
- first_workspace_conflict;
- incident_event_conflict;
- incident_key_conflict;
- tenant_not_pending;
- tenant_registration_conflict;
- tenant_admin_required.

Это не один пользовательский сценарий. UI должен сначала проверять endpoint-specific body.code, затем status fallback. Для legacy response без body.code fallback duplicate остаётся совместимостью, но не должен использоваться как универсальная retry instruction.

**Retry policy:**

- 401 — повторная аутентификация;
- 403 — не повторять без изменения прав/контекста;
- 409 — перечитать состояние и разрешить конфликт, не повторять mutation вслепую;
- 429 — уважать Retry-After только для replay-safe операции;
- 500/503/network failure — не повторять mutation автоматически без endpoint-specific idempotency/replay guarantee;
- никакого общего automatic retry в REST adapter нет.

### 7.3. Значимые API и потребители

| API | Вход / выход | Авторизация | Ошибки и повторы | UI consumer |
|---|---|---|---|---|
| GET /api/workspaces | Нет body. workspaces[], activeWorkspaceId, defaultWorkspaceId, context lifecycle projection | Session guard; список строится из durable Tenant context | 401/503; чтение можно обновить | WorkspaceSwitcher |
| POST /api/workspaces | {name}; {ok, workspace:{id,name,slug}}; 201 | guardTenantApi admin; service recheck Tenant Admin | 400/403/503; нет явного idempotency key | WorkspaceSwitcher additional Workspace flow |
| POST /api/workspaces/switch | {workspaceId|null}; {ok,activeWorkspaceId} | Session + durable resolver для не-default Workspace | 401/403/503; setter семантически повторяем, но session storage остаётся file-backed | WorkspaceSwitcher |
| POST /api/tenants/register | {name}; Tenant pending + membership + nextAction + replayed; 202 new / 200 replay | Session identity; actor из session | 400/401/409; registration serialized per user, replay handled | UI consumer не найден |
| POST /api/tenants/first-workspace | {name}; Workspace + activeWorkspaceId; 201 new / 200 replay | Session + transactional Tenant Admin/epoch check | 401/403/409/503; existing first Workspace replay | WorkspaceSwitcher |
| GET /api/platform/tenants/pending | limit, q, after; items[], nextCursor, hasMore | Strict Platform Operator grant | 400 invalid params/cursor; 503 storage unavailable | PendingTenantsView |
| POST /api/platform/tenants/{id}/activate | Empty object; tenant id/status/generationEpoch | Strict Platform Operator grant | 400/401/403/404/409/500; state transition guarded in transaction | PendingTenantsView |
| GET/POST/PATCH /api/saas/product-blocks/{block} | Block-specific DTO/actions; AI, Support, Onboarding, Commercial | guardTenantApi + block/action-level checks | 400/403/404/409/422/503/500 depending action; idempotency differs by action | SupportView; SaaS AI editor and SaaS Import consumer не найдены |
| POST /api/data/import | Snapshot text; ImportResult {imported,dropped} | guardTenantApi admin | 400/422/503 etc.; replaces valid collections, not SaaS Import job contract | Legacy import flow |
| GET/POST /api/collections/{collection}; GET/PUT/DELETE /api/collections/{collection}/{id} | Collection records; repository DTO | guardTenantApi; viewer read-only; route/service validation | Generic errorResponse; no generic idempotency for create | Main legacy CRM/application UI |
| POST /api/ai/reply | scope/task/message/agentId/history/images/attachments; AI response/usage/source | guardTenantApi | validation/forbidden/unavailable/rate_limit; provider timeout unknown outcome needs reconciliation | Legacy Agent/Test Chat; not a SaaS AI editor |
| POST /api/platform/support/incidents | incidentKey/title/severity/summary/publicVisible; incident + idempotent flag | Strict Platform Operator grant | 400/401/403/409; key replay allowed only for same content | Admin incident UI consumer not found |
| PATCH /api/platform/support/incidents/{id} | eventId/status/message/publicVisible; update result | Strict Platform Operator grant | 400/401/403/404/409; eventId replay requires same content | Admin incident UI consumer not found |
| GET/POST /api/backups and POST /api/backups/restore | system backup listing/create/restore | Legacy guardPlatformOperatorApi / system guard; separate workspace backup boundary | destructive restore semantics; must not retry blindly | Legacy system backup UI |

### 7.4. SaaS product-block DTO notes

**GET /api/saas/product-blocks/ai** возвращает assistants, knowledgeSources, assistantVersions и capability projection. Для assistant capability fields являются UI guidance; mutation routes должны повторно проверять полномочия. Provider/model catalog остаётся Workspace-scoped через текущий gateway credentials path; authoritative Tenant-scoped provider catalog не подтверждён.

**GET /api/saas/product-blocks/support** возвращает tickets, ticketEvents, slaPolicies, incidents, components, incidentUpdates, notificationSubscriptions, inAppNotifications и notificationDispatchEnabled=false.

**GET /api/saas/product-blocks/onboarding** возвращает onboarding runs/importJobs; запрос с importJobId возвращает job, summary, row outcomes, reconciliation и nextAfterRow. Import job сохраняет source digest и row outcomes; это отдельный SaaS contract, не legacy snapshot import.

**Commercial block** хранит legal documents/acceptances, commercial terms, invoices, payment attempts и retry state. В просмотренных handlers executionEnabled/issuanceEnabled/fiscalizationEnabled остаются false для отдельных payment/invoice actions. Это не live payment acceptance.

### 7.5. UI consumer map — точный UI HEAD b3af818

Найдено:

- WorkspaceSwitcher: GET /api/workspaces, POST /api/workspaces/switch, POST /api/tenants/first-workspace и POST /api/workspaces.
- PendingTenantsView: GET /api/platform/tenants/pending и POST /api/platform/tenants/{id}/activate.
- SupportView: GET и POST /api/saas/product-blocks/support; UI явно сообщает, что notification dispatch выключен.
- Legacy Agents UI: legacy Agent hooks и /api/ai/reply; это не подтверждает наличие SaaS AI editor consumer.
- Legacy Leads import: локальный parse/mapping и legacy Leads batch API; это не подтверждает consumer SaaS onboarding/import jobs.

Не найдено в просмотренном UI source snapshot:

- Tenant registration page/form consumer;
- SaaS Import job/upload/row-outcome consumer;
- SaaS AI assistant editor consumer для GET/POST/PATCH product-block ai;
- Platform incident create/update UI;
- Support notification read/ack UI.

Это consumer inventory, а не вывод, что соответствующая API-функция никогда не может использоваться другим клиентом.

### 7.6. API verdict

**KEEP + CONTRACT-FIRST** для общего API error catalog/types/adapter. До интеграции:

1. добавить consistency check известного body.code против HTTP status либо формально задокументировать исключения;
2. закрепить 409 endpoint-specific semantics;
3. публиковать request/response DTO для каждого SaaS block/action;
4. зафиксировать idempotency policy каждого mutation endpoint;
5. не считать generic fallback duplicate признаком безопасного повтора;
6. проверить UI consumers на точном CORE SHA.

---

## 8. Блок 5 — Остальные SaaS-зависимости

### 8.1. SaaS Import

Серверный Onboarding block имеет import job, source digest, row outcomes, replay/reconciliation и paging. Внутри route есть проверка Tenant Admin для просмотра row outcomes. Это существенная часть backend, но она не равна готовому UI consumer.

Legacy POST /api/data/import импортирует snapshot целиком; Legacy Leads import использует CSV/XLSX parser и batch collection route. Их нельзя называть SaaS Import pipeline.

**Статус: REWORK.** Нужны отдельные upload contract, storage boundary, job lifecycle, worker execution, per-row result contract, replay/idempotency, cancellation/timeout/reconciliation, quotas/size limits, retention и UI consumer. Подтвердить, что длительный импорт не зависит от HTTP request lifetime и process-local queue.

### 8.2. SaaS AI и AI accounting

Существуют две разные подсистемы.

**Provider usage capture:**

- ai/gateway.ts вызывает recordAiProviderUsage();
- пишет Tenant-scoped provider/model/token usage с operationId/idempotency key и outcome;
- при отсутствии usage в provider response используется estimateUsage();
- отдельная legacy daily usage/quota хранится в Workspace JSON file;
- ошибка сохранения provider usage логируется, но не превращает уже успешный provider response в retryable provider failure.

**AI credit runtime:**

- ai-credit-runtime.ts содержит issueAiCreditLot(), reserveAiUsage(), settleAiUsage(), releaseAiUsageReservation();
- использует PostgreSQL transactions, row locks, reservations, lots, ledger и idempotency;
- settlement списывает credits по lots, пишет in_flight_overage при превышении и фиксирует settled state;
- есть unit tests и opt-in PostgreSQL integration test с describe.skipIf(!enabled).

**Подтверждённый разрыв:** просмотренный AI execution path вызывает provider usage capture, но не показывает вызов reserveAiUsage()/settleAiUsage() вокруг provider operation. Наличие runtime functions и их tests не доказывает, что реальные AI calls резервируют и списывают credits.

**Статус: REWORK.** До monetized AI нужно связать один operation identity между provider attempt, usage event, TC operation (если применяется), reservation, settlement и reconciliation. Нужны политика estimated vs actual tokens, conversion rate, unknown provider outcome, retry/fallback attempts, overage/negative balance, period rollover/expiry, refund/correction и audit.

### 8.3. Support

Support block имеет Tenant-scoped ticket read/create, ticket events, incident projection, saved notification subscriptions, in-app incident notification records и SLA projection.

Но в DTO прямо возвращается notificationDispatchEnabled=false. UI сообщает, что автоматическая доставка выключена. В коде нет подтверждённого read/ack endpoint. Business calendar calculation помечен deferred; escalationRoles — вычисленная projection, а не факт доставки.

Platform incident authoring/update защищены strict Platform Operator guard и имеют idempotency:
- POST incidentKey: повтор допустим при том же содержимом, иначе 409;
- PATCH eventId: повтор допустим при совпадении incident/status/message/actor, иначе 409.

**Статус: REWORK.** Нужны durable outbox/worker, каналы доставки, recipient policy, retries/DLQ, read/ack state, SLA business calendar, escalation execution, audit и delivery observability. Пока dispatch=false, UI не должен показывать, что уведомления доставлены.

### 8.4. Platform Operator

Strict grant хранится отдельно от Tenant/Workspace roles. Pending Tenant list и activation используют strict guard. Support incident authoring/update также используют strict guard.

**Статус: KEEP WITH GAPS.** Необходимо завершить route/action matrix, привилегированную UI acceptance (direct URL, 401/403, mutation denial), audit evidence, operator grant provisioning/revocation и отдельный operational runbook. Legacy system guard не заменяет strict lifecycle guard.

### 8.5. CRM / Leads

Legacy CRM/Leads работает через Workspace-scoped snapshot/repository API. Это не эквивалентно принятой Tenant-level CRM permission model и Tenant-level quotas. В SaaS AI assistant execution CRM-class tasks в просмотренном baseline fail-closed, пока Tenant-scoped CRM authorization отсутствует.

**Статус: REWORK.** Нужны owner decision по CRM data scope (Tenant vs Workspace), atomic permissions, own/team/org visibility, Tenant-wide quota aggregation, operation-level authorization и безопасная интеграция SaaS AI. Не использовать legacy Workspace role как единственный источник Tenant-level CRM authority.

### 8.6. TM / TAC / Transaction Core

В baseline существуют:

- web/lib/server/tac/canonical.ts, issuer.ts, keys.ts, pool-hygiene.ts;
- web/lib/server/tx/context.ts, tm.ts, pool.ts;
- infra/txcore migrations TC-0101…TC-0108 и security layer;
- отдельный runtime pool на AIWS_TXCORE_DATABASE_URL;
- отдельный explicit gate AIWS_TXCORE_RUNTIME_ENABLED=true;
- checks non-superuser login, aiws_app membership, not migrator, no TAC key read, required RLS policies и required tables/functions;
- executeServerCommand() повторно разрешает W-3 Tenant context, затем вызывает executeCommand() через dedicated TC pool;
- TX-1/TX-2 поддерживают idempotency registration, replay/conflict, attempt fencing, TAC assertion, tenant/workspace generation fences, transactional audit/outbox, receipts и conservative unknown-COMMIT handling.

При отсутствии runtime flag pool fail-closed. В просмотренном ключевом SaaS product-block route используется legacy W-3 driver/transactions; это не доказательство, что весь бизнес runtime переведён на TC.

TC-W4-001 и TC-W4-002 — additive SQL scripts. Их comments запрещают применение staging/production без отдельного owner-approved migration plan. TC-W4-002 связывает AI usage reservation с TC operation identity, но само наличие файла не доказывает применение migration или фактическую интеграцию credit runtime.

**Статус: BLOCKED для runtime admission до отдельных gates.** Не включать флаг, не provisionить production DSN/TAC key и не применять W4 SQL в рамках этой работы.

### 8.7. TC-0201…TC-0205 / Data Owner mapping / OAD-05

В infra/txcore есть mapping contract, CSV schemas/templates, offline validators и synthetic tests. Это контракт и tooling для проверки входящего Data Owner package, а не доказательство получения signed real mapping rows.

Для imported/mapped identities необходимы: package provenance, signed digest, relationship review, tenant/workspace/user/membership crosswalk, duplicate/orphan checks, explicit acceptance и отдельное разрешение на apply. Greenfield self-service Tenant routes не следует автоматически блокировать требованиями импортного mapping, если они не используют imported identities.

OAD-05/system operations/null-tenant boundary остаётся отдельной зависимостью для worker/system operations. Нельзя использовать обычный Tenant TAC как системную идентичность.

### 8.8. Migrations / infrastructure

W-3 migrations и TXCore migrations — два разных механизма и две разные DB/runtime boundaries. W-3 schema version 7 запускается через PostgreSQL driver; TXCore имеет отдельный runner и отдельную app schema/security contract. W4 TC-W4-001/002 требуют owner-approved migration plan.

В репозитории есть backup/PITR workflow, PostgreSQL 16/17 test matrix и deployment scripts. Но этот code review не выполнял workflow и не доказывает готовность фактической инфраструктуры, credentials, DNS/DSN, role provisioning, TAC key custody или restore drill.

**Статус: REWORK / NOT VERIFIED.**

---

## 9. Подтверждённые проблемы

| ID | Приоритет | Проблема | Фактическое доказательство | Статус |
|---|---|---|---|---|
| C-01 | P0 | Process-local PostgreSQL KV/blob/search mirror + async write-behind | postgres.ts:18–30, 128–203, 214–237, 256–270, 275–314, 380–416 | BLOCKED |
| C-02 | P0 | Multi-instance lost update/stale read; no distributed mirror invalidation/version fence | store.ts:125–149; postgres.ts:479–484 | BLOCKED |
| C-03 | P0 | Session authority file-backed, not shared | secrets.ts:318–375; auth.ts:287–350 | REWORK |
| C-04 | P0 | Epoch absent from main request resolver | tenant-context.ts:40–63 vs tenant-context-store.ts:126–170 | REWORK |
| C-05 | P0 | Epoch absent from additional Workspace provisioning | tenant-control-plane.ts:287–302 vs tenant-first-workspace.ts:39–55 | REWORK |
| C-06 | P0 | No full route × method × principal × scope × permission matrix | tenant-route-guard-inventory.test.ts:87–138 | REWORK |
| C-07 | P1 | body.code and HTTP status are not cross-validated | rest-adapter.ts:25–39 | REWORK |
| C-08 | P1 | HTTP 409 fallback duplicate covers multiple conflict domains | error-catalog.ts:13–19, 34–45 | CONTRACT GAP |
| C-09 | P1 | Provider usage capture not wired to AI credit reserve/settle in inspected execution path | ai/gateway.ts:276–300, 380–405; ai-credit-runtime.ts:125–359 | REWORK |
| C-10 | P1 | SaaS AI provider catalog remains Workspace-scoped; no authoritative Tenant-scoped catalog confirmed | secrets.ts:331–339; ai/reply.ts SaaS execution path | NOT VERIFIED |
| C-11 | P1 | Support notification dispatch disabled; read/ack and business-calendar SLA execution absent | product-block route support GET DTO; SupportView contract | REWORK |
| C-12 | P1 | SaaS Import server job path has no confirmed UI consumer | product-block onboarding route; UI import-card legacy flow | NOT VERIFIED |
| C-13 | P1 | SaaS AI editor consumer not confirmed in UI | UI source tree b3af818; legacy Agent components/hooks | NOT VERIFIED |
| C-14 | P1 | Operational backup exists, but production RPO/RTO and restore evidence not confirmed | deploy/scripts/backup.sh, restore.sh, W01 workflow; no drill run in this review | NOT VERIFIED |
| C-15 | P1 | TM/TAC runtime is opt-in and separate; W4 migrations require separate approval | tx/pool.ts:35–74; TC-W4-001/002 comments | BLOCKED |
| C-16 | P1 | Coordination branch refs are stale relative to actual Git refs | Coordination BASELINE/INTEGRATION_STATUS vs Git branch refs | REWORK coordination record |

---

## 10. Предположения и вопросы, требующие проверки

Следующие пункты нельзя объявить доказанными только по статическому source review:

1. Реальное число production app instances, host topology, sticky-session/proxy behavior и фактический shared volume.
2. Используется ли общий filesystem для secrets.json на всех production nodes и как обеспечена его consistency.
3. Выполняются ли внешние backup jobs по расписанию, существует ли удалённая копия, кто хранит encryption key и когда последний раз выполнялся полный restore.
4. Реальные RPO/RTO и PITR retention.
5. Применены ли в конкретной среде все TC migrations и W4 additive scripts; в этой работе ни одна migration не применялась.
6. Provisioned ли dedicated TC DB role/DSN и TAC key для какого-либо разрешённого non-production environment; наличие env gate в коде не доказывает provisioning.
7. Получены ли подписанные TC-0201…TC-0205 real mapping packages и formal relationship review.
8. Есть ли реальные Tenant/Workspace mapping rows; schema и synthetic tests не доказывают customer enablement.
9. Полностью ли покрыты negative authorization cases для всех 127 API routes и всех exported methods.
10. Поведение route при race между authorization check и side effect, особенно для Workspace membership revocation, Tenant suspension и generation change.
11. Реальная нагрузка, pool budget, connection saturation, blob size distribution, search volume и worker throughput.
12. Реальный data residency / regional deployment posture; поле data_region или default value не является доказательством юридически корректной локализации всех data classes.
13. Какие UI screens будут owner-approved consumers для Tenant registration, SaaS Import, SaaS AI, Support admin operations и Tenant membership management.
14. Какие payment/AI provider integrations и live commercial operations разрешены; кодовые disabled flags не дают такого разрешения.

---

## 11. P0 blockers и P1 gaps

### 11.1. P0 — до интеграции базовых SaaS data paths

**P0-1 Storage topology and durability**

- Утвердить multi-instance как целевую topology или временно принять строго один active writer.
- Для multi-instance заменить authoritative process-local mirror/write-behind.
- Обеспечить synchronous DB commit для пользовательских mutations.
- Проверить конкурентные writes/read-after-write, crash/restart и blob/search consistency.

**P0-2 Shared Auth/Session authority**

- Выбрать shared durable session store/service.
- Определить atomic revoke, expiry, logout-all, account disable и cross-node visibility.
- Проверить CSRF/origin/proxy/cookie policy.
- Мигрировать legacy session state с rollback plan.

**P0-3 Unified Tenant generation fencing**

- Ввести единый resolver/service predicate.
- Добавить epoch comparison в request resolver и additional Workspace provisioning.
- Применить predicate к switch, API-key, TC bridge и mutation paths.
- Добавить stale/future epoch и race tests.

**P0-4 Authorization matrix**

- Построить полную route/method matrix.
- Зафиксировать principal, Tenant/Workspace scope, permissions и service recheck.
- Добавить runtime negative tests для direct route calls и cross-Tenant data access.
- Разделить account role, Tenant role, Workspace role и Platform Operator grant.

**P0-5 Authenticated acceptance safety**

- Не запускать destructive audit fixture.
- Использовать только одобренную local disposable aiws_audit fixture с явными gates.
- Не использовать CI/shared/remote/staging/production DB.
- Не выполнять fixture в рамках этого read-only review.

### 11.2. P1 — до включения соответствующих product blocks

- API error body/status consistency и endpoint-specific 409 handling.
- AI provider-attempt reconciliation и credit reserve/settle integration.
- Tenant-scoped AI provider catalog и secret lifecycle.
- Support outbox/dispatch/read-ack/business-calendar SLA.
- SaaS Import worker, idempotency, UI consumer и reconciliation.
- CRM Tenant scope, atomic permissions и org-level quota aggregation.
- TXCore/TAC approved runtime provisioning, real mapping and route-by-route admission.
- Operational backup/restore drill, RPO/RTO, key custody and regional strategy.
- Tenant registration and organization membership management UI/API contract.
- Outbox worker runtime, retry/DLQ and observability.

---

## 12. Рекомендуемая последовательность работ

| Шаг | Пакет | Зависимости | Результат / gate |
|---|---|---|---|
| 0 | Owner architecture decisions | Нет | Topology, durability, RPO/RTO, data region, object storage, session authority |
| 1 | P0-E Storage | Step 0 | DB-authoritative writes/reads, blob/search model, multi-instance acceptance |
| 2 | P0-A Auth/Session | Step 0–1 | Shared session authority, revoke/expiry, cross-instance acceptance |
| 3 | P0-B Tenant/Workspace | P0-A, P0-E | Unified epoch predicate, lifecycle/provisioning race tests |
| 4 | P0-C Authorization | P0-A, P0-B, P0-E | Full route/action matrix, negative runtime tests |
| 5 | P0-D API contracts | Parallel from Step 0; final alignment after 2–4 | DTO/error/idempotency/retry contract and UI consumer checks |
| 6 | TXCore/TAC admission slice | P0-A/B/C + Data Owner mapping + owner approvals + TC migration gate | One route family at a time; no blanket enablement |
| 7 | SaaS Import | P0-E, P0-B/C, durable worker/outbox | Durable job lifecycle and UI acceptance |
| 8 | SaaS AI accounting | P0-E, P0-B/C, provider catalog, approved commercial decisions | Provider attempt → usage → reservation → settlement/reconciliation |
| 9 | Support operations | P0-E, P0-B/C, outbox worker | Delivery/read-ack/SLA/escalation acceptance |
| 10 | CRM/Leads SaaS scope | P0-B/C, owner scope decision | Tenant-level data/permission/quota semantics |
| 11 | Integrated acceptance | All relevant gates | Multi-instance, browser, security, restore and operational acceptance |

API contract work can proceed in parallel, but it does not waive Storage/Auth/Tenant/Authorization gates. UI can continue development against pinned CORE SHA under CD-008; that does not make the API production-ready.

---

## 13. Owner decisions required

1. **Target topology:** multi-instance/multi-host from first SaaS release or a time-limited single-writer pilot?
2. **Durability:** must every successful mutation response guarantee DB COMMIT? Recommendation: yes.
3. **Session authority:** PostgreSQL, dedicated session service or another shared durable mechanism?
4. **Storage split:** which entities remain relational, which KV, which object storage?
5. **Object storage:** provider, region, versioning, encryption, retention, legal hold and GC policy?
6. **Data residency:** approved region per data class, backup region, logs/telemetry and AI provider data path?
7. **RPO/RTO:** numeric targets, retention, PITR window and restore drill cadence?
8. **Tenant epoch:** one authoritative equality invariant for every authenticated request and mutation?
9. **Roles/permissions:** which atomic permissions exist at launch and which own/team/org scopes apply?
10. **Tenant vs Workspace scope:** which business records and quotas are Tenant-wide and which are Workspace-specific?
11. **AI commercial accounting:** conversion, estimated vs actual usage, provider fallback attempts, unknown outcome, overage, period expiry and corrections?
12. **Support operations:** channels, delivery guarantees, read/ack semantics, business calendar, escalation and operational ownership?
13. **SaaS Import:** synchronous bounded operation or durable asynchronous job; maximum file/row limits, replay and retention?
14. **TM/TAC:** which route family first, what signed mapping and approval package, who provisions dedicated app role/DSN/TAC key?
15. **OAD-05:** how are system/null-Tenant operations represented and authorized?
16. **CRM:** Tenant-wide or Workspace-level data scope and quota; who can read own/team/org records?
17. **Production admission:** what exact test, security, migration, backup, owner approval and operational evidence is required before enabling each SaaS route?

---

## 14. Критерии готовности критических пакетов

### Storage — READY FOR MULTI-INSTANCE только если

- [ ] App instances не используют локальный authoritative KV/blob mirror.
- [ ] Mutation response возвращается после DB COMMIT.
- [ ] Concurrent update не теряет изменения; conflict/version behavior определён.
- [ ] Два независимых процесса и два независимых pools проходят read-after-write и concurrency tests.
- [ ] Crash между бизнес-операцией и async side effect безопасен.
- [ ] Blob bytes доступны всем instances; ownership и GC race-safe.
- [ ] Search rebuild восстанавливается из durable source/outbox.
- [ ] Migration job serial/expand-contract tested.
- [ ] Backup/PITR/restore drill подтверждает принятые RPO/RTO.
- [ ] Cross-Tenant/Workspace tests проходят для KV, relational, blob, search, export, backup и restore.

### Auth/Session — READY только если

- [ ] Session/account state хранится в shared durable authority.
- [ ] Logout/revoke/account disable видны на всех instances.
- [ ] Concurrent session updates не теряют изменения.
- [ ] Expiry, rotation, logout-all, compromised-session revoke tested.
- [ ] Cookie/CSRF/origin/proxy trust policy документирована и протестирована.
- [ ] Legacy session migration/rollback проверены.

### Tenant/Workspace — READY только если

- [ ] Один resolver проверяет Tenant status, membership, approved mapping и epoch.
- [ ] Request, switch, API-key и provisioning используют один invariant.
- [ ] Activation/suspension/revocation races tested.
- [ ] First/additional Workspace provisioning atomic и replay-safe.
- [ ] Ambiguous Tenant context всегда fail-closed.
- [ ] Real mapping identity source отделён от synthetic fixtures.

### Authorization — READY только если

- [ ] Есть полная route × method × principal × scope × permission matrix.
- [ ] Каждый mutation route имеет service-level authority check.
- [ ] Platform Operator grant независим от Tenant/Workspace role.
- [ ] Cross-Tenant/Workspace negative tests выполнены на реальном disposable PostgreSQL.
- [ ] API keys, public booking/webhooks и exports имеют отдельные documented boundaries.
- [ ] Статический route inventory дополнен runtime tests.

### API contracts — READY только если

- [ ] Для значимых routes закреплены method, input schema, output DTO и error codes.
- [ ] body.code/status consistency проверяется или exceptions задокументированы.
- [ ] 409 semantics endpoint-specific.
- [ ] Idempotency/replay/unknown outcome определены для каждой mutation.
- [ ] Retry guidance не провоцирует небезопасный повтор mutation.
- [ ] UI consumer tests выполняются против точного CORE SHA.

### SaaS AI — READY FOR MONETIZED EXECUTION только если

- [ ] Provider catalog и secret scope определены и соответствуют Tenant model.
- [ ] AI operation имеет стабильный operation identity.
- [ ] Reservation выполняется до/в рамках разрешённого execution flow.
- [ ] Provider attempt/usage сохраняются с outcome и idempotency.
- [ ] Settlement связывает фактическое usage с reservation/ledger.
- [ ] Unknown provider/commit outcomes reconciled без двойного списания.
- [ ] Overages, expiry, period reset и correction policy приняты владельцем.
- [ ] CRM-class tasks остаются fail-closed до отдельной CRM authorization.

### Support — READY FOR OPERATIONS только если

- [ ] Ticket lifecycle и audit определены.
- [ ] Notification outbox/worker доставляет события с retry/DLQ.
- [ ] Recipient-specific read/ack state существует.
- [ ] Business-calendar SLA вычисляется, а не только отображается как deferred.
- [ ] Escalation roles приводят к реальному delivery action.
- [ ] Delivery metrics, operator runbook и negative tests есть.

### TM/TAC — READY FOR ROUTE ADMISSION только если

- [ ] Owner-approved migration plan для точного TC/W4 SQL digest существует.
- [ ] Dedicated non-superuser app role/DSN provisioned в разрешённой среде.
- [ ] TAC key provisioning/rotation/revocation и custody приняты.
- [ ] TC-0201…TC-0205 mapping package подписан и принят, если route использует imported identities.
- [ ] OAD-05 system/null-Tenant boundary закрыт для system operations.
- [ ] Runtime gate включается только для конкретного approved route slice.
- [ ] PG16/PG17 tests, RLS drift, pool hygiene, unknown-COMMIT reconciliation и negative tests PASS на exact SHA.
- [ ] Owner separately authorizes environment execution.

---

## 15. Исторические CI evidence и ограничения

По ранее сохранённым результатам для точного CORE code SHA d9167b:

| Проверка | Run | Исторический результат | Что это доказывает / не доказывает |
|---|---|---|---|
| CORE main CI | 51943971561 | PASS | Базовый CI на указанном code SHA; не multi-instance runtime acceptance |
| W-0.1 migrations PG16/17 | 51943971576 | PASS | Migration suite; не production DR acceptance |
| W-4 TC/TX PG16/17 | 51943971560 | PASS | Disposable TC/TX acceptance на том SHA; не production provisioning или route admission |
| Push TC/TX PG16/17 | 51943963388 | PASS | Исторический push suite; не shared production environment |
| UI audit workflow | 51943971694 | SKIPPED | Не является PASS и не подтверждает authenticated UI acceptance |

Эти результаты привязаны к историческому code SHA d9167b. Текущий CORE HEAD ecb5b4 отличается от него только тремя аналитическими Markdown files, но в рамках этого задания новые workflow не запускались. Никакой новый PASS не заявляется.

Отдельный W01 backup/PITR workflow присутствует в репозитории, однако в рамках этого review он не запускался. Наличие workflow не означает, что production backup/restore проверен.

---

## 16. Источники и точные blob SHA

Все code findings ниже относятся к commit d9167b182e7834b15c46ec067194581534ce6164. SHA после пути — Git blob SHA файла на этом baseline.

### Storage / migrations / backup

| Файл | Blob SHA |
|---|---|
| web/lib/server/store.ts | 5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c |
| web/lib/server/storage/postgres.ts | ff71b65d031b811bc6fd0fa22b68a64bc9f73457 |
| web/lib/server/storage/pg-migrations.ts | 049b92785bfb51384ad6cdc0a996e04a8b4e568d |
| web/lib/server/storage/index.ts | 2464d2533859b50194daa3e411ca92beefe5c338 |
| web/lib/server/backups.ts | 60c21c9619c432194cfd7b9dada2f93d3cae959d |
| deploy/scripts/backup.sh | e393891caf480673db615cafdda5c17c4cc85355 |
| deploy/scripts/restore.sh | 2f57f825e1ace3fc667e29eee9ea5db8dd6898f7 |
| .github/workflows/w01-backup-restore.yml | workflow присутствует на baseline; не запускался в этом review |

### Auth / Tenant / Authorization

| Файл | Blob SHA |
|---|---|
| web/lib/server/auth.ts | d8a338365a9c86802b139f45c5f5344325196411 |
| web/lib/server/secrets.ts | bd64f275e8bd00c8e085faa0e2aadacd254abab9 |
| web/lib/server/tenant-context.ts | ca7f2d391646ae7d5e2efe0102a5950596791bbb |
| web/lib/server/tenant-context-store.ts | fd4a03b734b98baff7b197f433f8cdab1044c977 |
| web/lib/server/tenant-control-plane.ts | f833468665549a381153964f369ee07eef27bc7f |
| web/lib/server/tenant-first-workspace.ts | 4aa8b8d158896a4973c878de1109993062b3d76a |
| web/lib/server/tenant-registration.ts | 2f198a4da0f918750ddf99c50999a67a847e6668 |
| web/lib/server/tenant-activation.ts | 227ec5b18199abc82ce817af58768e7802d0aec5 |
| web/lib/server/workspaces/context.ts | d856f8a371e9a6a015b1a79efc7bc3c4e2d34307 |
| web/lib/server/saas/permissions.ts | e9c171e243e3a34708c5d60f7c0ed0002c4ffd1f |

### API / errors / routes

| Файл | Blob SHA |
|---|---|
| web/lib/api/types.ts | fe4767aa321cc0bb024e69045b40c8556104cba9 |
| web/lib/api/error-catalog.ts | b7cb2f9be0ee7436f5fdf0900f6dd7b41e90fb5e |
| web/lib/api/rest-adapter.ts | 166ac3656ed8458d68107fb29d8af3fd6047c533 |
| web/app/api/workspaces/route.ts | ace4f9f08417dae86cb58d7a7c4021cc33323cf2 |
| web/app/api/workspaces/switch/route.ts | 858007e5b5c5a70f302e4f9066bfb446683ae277 |
| web/app/api/tenants/register/route.ts | be9848e5f76d62e055d852277a94289df7e005c2 |
| web/app/api/tenants/first-workspace/route.ts | 16587c283b3830bbc9c3e3aff97b5e7f2cf37565 |
| web/app/api/platform/tenants/pending/route.ts | 6c323f8c2d1c4fe85702be067172e8f53764f3d8 |
| web/app/api/platform/tenants/[tenantId]/activate/route.ts | b7c953c59e0f25802f980c40bae13379e511f5dc |
| web/app/api/saas/product-blocks/[block]/route.ts | a11c64ecd9c6087fc6791c3b3777383f318a7feb |
| web/app/api/data/import/route.ts | 4eda816b774161266743e1ea68c78aaf9d00db99 |
| web/app/api/collections/[collection]/route.ts | a4ea89ed38c4cc4f3c1167af0c7d47a6c9556684 |
| web/app/api/ai/reply/route.ts | 8280a14ea7cefe8e2bb559f9779830e1033eb87c |
| web/app/api/platform/support/incidents/route.ts | 117572b40af658b457e9dcfcff80b33349328197 |
| web/app/api/platform/support/incidents/[incidentId]/route.ts | 660eed9c089e2d17a98b91d3d6bf7285e61a830e |

### AI / accounting / TM-TAC

| Файл | Blob SHA |
|---|---|
| web/lib/server/ai/gateway.ts | 20b83dae2458742619aff17933efe88f8c4e35ae |
| web/lib/server/ai/reply.ts | dc565ed081e487368221c790b6f993c310e01d10 |
| web/lib/server/saas/ai-provider-usage-runtime.ts | e7ed5a0bc5dc3537071f05bc3a65cbb7f04b0403 |
| web/lib/server/saas/ai-credit-runtime.ts | 605e313e9a40e0fe6faadae339f597c7da6bebd9 |
| web/lib/server/tx/pool.ts | 7084aa0b62014895e411464a64f8e2c520eed18d |
| web/lib/server/tx/tm.ts | df1c8d3b00cdcac5071e212fb9fa9f3194ba8d9e |
| web/lib/server/tac/canonical.ts | baseline source; TAC canonical payload |
| web/lib/server/tac/issuer.ts | baseline source; single-use TAC assertion |
| infra/txcore/tc0201_0205_mapping_contract.md | 913c55e4be65104da1c53019b93b359b406d3545 |
| infra/txcore/w4/TC-W4-001-tenant-control-fence-read-policy.sql | 200ab82b5aae33836679bbad76cf5a26392d51a2 |
| infra/txcore/w4/TC-W4-002-ai-usage-operation-integrity.sql | 15cd8deba7e6a51a346a63095c990317ef23924c |

### Tests

| Файл | Blob SHA |
|---|---|
| web/tests/tenant-route-guard-inventory.test.ts | 5480887fb05c04daaf98c1a26067cc7d89b6a193 |
| web/tests/tenant-authorization-guard.test.ts | e3be6606504c8a82767235bebc7efd3385376b5c |
| web/tests/tenant-context.test.ts | 5b083e5e6ef32fb2771c8a9d795402930099b718 |
| web/tests/security-fail-closed.test.ts | 011466febd530a8195e030813afcfc02d14fbe32 |
| web/tests/backup-drill.test.ts | 7fe311658c8a096aeb23e5b0f6666f01bfa06683 |
| web/tests/saas-ai-credit-runtime.test.ts | 2bc462b56b0a989afc9f4a336ccb287843303b34 |
| web/tests/saas-ai-credit-runtime-postgres.integration.test.ts | 17fa82ea8725065ba67cf220d2b11b5e915a58da |

### UI consumer snapshot

UI branch b3af8182774b78b69a516df03fcaea29de15320e:

| Файл | Blob SHA |
|---|---|
| web/components/layout/workspace-switcher.tsx | 113e5844af61a72968068ba35210a79666d8615d |
| web/components/platform/pending-tenants-view.tsx | c7284cba3876f3c4c2ae7f1211bf199eca1f5efc |
| web/components/support/support-view.tsx | 1274cefe2baeb7b533cfd6b3bb82f6cf78627b77 |
| web/components/leads/import-card.tsx | 1054e2202145e09479db274de5fc9a99a87c8e7e |
| web/app/(app)/platform/tenants/page.tsx | 720be63007fadfdaf7108098fe3e665fe2463db3 |
| web/app/(app)/support/page.tsx | 9a2c748c4c3220873ec9cc8319e5ce31b2780663 |
| web/lib/api/hooks.ts | fde1a9e374a83107e8abd8ddb9e073cef19944d4 |

---

## 17. Финальное решение CORE

### Текущая готовность

**CORE: NOT READY FOR FULL SAAS INTEGRATION / PRODUCTION ADMISSION.**

Базовые элементы существуют, но нельзя объединять их в одно утверждение «SaaS готов». Главные blockers — Storage multi-instance consistency, shared Auth/Session authority, generation fencing и полноценная route authorization matrix. После закрытия этих P0 gates можно последовательно принимать UI/API consumer packages и отдельные SaaS domains.

### Рекомендованные статусы

- Storage — **BLOCKED**.
- Auth/Session — **REWORK**.
- Tenant/Workspace — **REWORK / BLOCKED**.
- Authorization — **REWORK**.
- Shared API Contracts — **KEEP + CONTRACT-FIRST**.
- SaaS Import — **REWORK**.
- SaaS AI provider usage — **KEEP WITH GAPS**; AI credit integration — **REWORK**.
- Support — **REWORK**.
- Platform Operator — **KEEP WITH GAPS**.
- CRM/Leads SaaS scope — **REWORK**.
- TM/TAC — **BLOCKED for runtime admission**.
- Migrations/Backup/DR — **REWORK / NOT VERIFIED**.

### Ограничения выполненной работы

Выполнен только анализ. Не изменялись product code, tests, workflows, config, SQL, migrations или infrastructure. Не запускались опасные fixture, destructive backup/restore, database operation, CI workflow или deployment. Не выполнялись merge, rebase, cherry-pick, branch switch, PR modification или изменение main.

Коммит данного документа является только документационным commit и не изменяет SHA проверенного продуктового baseline d9167b182e7834b15c46ec067194581534ce6164.
