# CORE / STORAGE-002 — Storage ADR, data map and implementation plan

- **Task ID:** STORAGE-002
- **Handoff ID:** CORE-STORAGE-002
- **Роль:** CORE — Architecture, Security, DB and System Changes
- **Статус:** READY FOR OWNER / COORDINATOR REVIEW; не является разрешением на реализацию
- **Дата:** 2026-12-26
- **Рабочая ветка:** `core/STORAGE-002`
- **База анализа / main SHA:** `338685f285629ebe1a45ffdf2e6877d0f839a65e`
- **Coordination SHA:** `6b83a8d686072b408d6c4b8d93e6a75a955fbb7e`
- **Task branch base SHA:** `338685f285629ebe1a45ffdf2e6877d0f839a65e`
- **Предыдущий Storage handoff:** [CORE-STORAGE-001.md](https://github.com/avsuglobov/Var3-Qwen/blob/core/STORAGE-001/docs/coordination/handoffs/inbox/CORE-STORAGE-001.md)
- **Файл:** `docs/coordination/handoffs/inbox/CORE-STORAGE-002.md`

> Документ фиксирует owner choices, целевое архитектурное решение и безопасный план следующей инженерной задачи. Он не описывает реализованное состояние и не разрешает менять продуктовый код, тесты, конфигурацию, миграции, инфраструктуру или выполнять deployment.

## 1. Executive decision

### 1.1 Owner choices — исходные обязательные ограничения

Получены в постановке владельца для этой задачи:

1. Первая поставка — **один экземпляр приложения**.
2. **Временный односерверный режим не допускается.** Один экземпляр — согласованная топология первой поставки, а не временная поблажка для небезопасного write-behind.
3. Подтверждать успешную запись можно **только после успешного PostgreSQL COMMIT**.
4. Регион хранения — **Российская Федерация**.
5. Аварийное восстановление — **экономичная модель**.

Эти решения приняты как входные требования данного ADR. В Coordination decisions register они не записывались: общие реестры Coordination не редактировались.

### 1.2 Рекомендуемое решение

**ADR-STORAGE-002 — ACCEPT AS DESIGN BASELINE, pending owner review of open parameters.**

- PostgreSQL — единственный authoritative store для структурированных продуктовых данных и состояния, требующего durable acknowledgement.
- Для первой поставки работает один экземпляр application runtime в РФ; PostgreSQL размещается как отдельная управляемая/операционная DB-служба в РФ. Это не означает, что база должна жить в памяти или на локальном диске app container.
- Все пользовательские мутации проходят через async command/repository path и завершаются только после DB COMMIT. При ошибке/неопределённом исходе commit приложение не возвращает success; повтор операции контролируется idempotency key.
- Process-local cache допустим только как производный, сбрасываемый и неавторитетный cache. Ни один успешный write/read-after-write не должен зависеть от stale in-memory snapshot.
- Конфликтующие обновления защищаются version/ETag или транзакционным row lock. Полная перезапись JSON snapshot не остаётся основной единицей конкурентной записи.
- Для файлов и больших бинарных объектов целевой вариант — S3-compatible object storage в РФ; PostgreSQL хранит metadata, ownership, hash, lifecycle и ссылки. До утверждения провайдера и тарифа это target recommendation, а не существующая инфраструктура.
- Search — PostgreSQL FTS на первом этапе; обновление производного индекса — через transactional outbox и идемпотентный worker. Поисковый индекс восстанавливаем из authoritative source.
- Schema changes выполняются отдельным release/migration job с отдельной DB role; web app runtime не выполняет DDL при старте.
- Экономичный DR: без постоянно работающей hot standby/второй app-инсталляции на старте; зашифрованные PostgreSQL base backups + непрерывное архивирование WAL в объектное хранилище РФ, отдельная копия metadata/объектов и master-key recovery procedure; восстановление на новый ресурс вручную по runbook. Частота, retention, RPO/RTO и цена остаются параметрами owner approval.

### 1.3 Что означает single-instance — и чего это не означает

- Для первой поставки: ровно один активный app instance/process обслуживает production traffic. Масштабирование приложения на несколько экземпляров не входит в первый release scope.
- PostgreSQL — отдельная durable service; app instance не является хранилищем данных.
- Не допускается временный режим, в котором успешная операция подтверждается до commit, а позже «когда-нибудь» будет устранена write-behind.
- Не требуется внедрять полноценную multi-instance orchestration в STORAGE-002 implementation. Однако схема данных, транзакции, outbox и отсутствие authoritative process-local state не должны создавать архитектурный тупик при последующем добавлении экземпляров.
- Single-instance не обеспечивает высокой доступности приложения: отказ app host приводит к перерыву до восстановления/перезапуска. Это сознательный availability/cost trade-off, а не гарантия zero downtime.

## 2. Current baseline and evidence

### 2.1 Live refs

| Ref | SHA | Проверка |
|---|---|---|
| `main` | `338685f285629ebe1a45ffdf2e6877d0f839a65e` | live HEAD; product code baseline |
| `Coordination` | `6b83a8d686072b408d6c4b8d93e6a75a955fbb7e` | live HEAD |
| `core/STORAGE-001` | `cbacf7872fe10ba82bc70a31e2894c20f6ccdf89` | 1 ahead / 0 behind main; only prior handoff file |
| `design/UI-BASELINE-001` | `ca1830737459c671991fdf30ab9635d7c923b432` | live ref checked |
| `core/STORAGE-002` | `338685f285629ebe1a45ffdf2e6877d0f839a65e` | created from exact live main; 0 ahead / 0 behind before this handoff |

Compare `main...Coordination`: diverged, Coordination 133 ahead / 1,130 behind, merge base `749a4048ad5149a409767a757aa6336c1cc1f78d`. Это разделение назначений; merge/rebase не выполнялись и не требуются.

### 2.2 Coordination documents read

На live Coordination прочитаны обязательные и применимые документы:
- `docs/coordination/AGENT_MANDATORY_GATE.md`;
- `docs/coordination/MASTER_DEVELOPMENT_ROADMAP.md`;
- `README.md`, `WORKSTREAMS.md`, `AI_TEAM_MODEL.md`;
- `PROJECT_NEXT_STEPS.md`, `BRANCH_SYNC_MATRIX.md`;
- `HANDOFF_REGISTER.md`, `HANDOFF_TEMPLATE.md`;
- `DECISIONS.md`, `BLOCKERS.md`;
- `INTEGRATION_STATUS.md`, `INTEGRATION_CONTRACTS.md`;
- `BASELINE.md`, `MIGRATION_REGISTER.md`;
- предыдущий Storage handoff `CORE-STORAGE-001.md` и связанный Storage remediation/architecture material в main.

Актуальные правила подтверждены: `main` — единственная продуктовая база; `Coordination` — источник задач/решений/блокировок; CORE — роль, не постоянная ветка; handoff сохраняется отдельным файлом в task branch; общие Coordination реестры агент не редактирует. В реестре исторически присутствует ARCH-001 как подготовка P0-E Storage ADR; этот handoff даёт технический результат по содержанию, но не переписывает и не закрывает запись координатора.

### 2.3 Source files inspected on exact main SHA

| Файл | Blob SHA | Фактическое назначение / проверенные участки |
|---|---|---|
| `web/lib/server/store.ts` | `5ea7b16a8a321bf9f3c0404da5ef8bd3ab1fa16c` | per-Workspace engines, driver creation, search debounce, globalThis singleton |
| `web/lib/server/storage/types.ts` | `f56e48f2731361185b935cb94a37d43ef40b7b88` | synchronous StorageDriver / StorageLike contract |
| `web/lib/server/storage/index.ts` | `2464d2533859b50194daa3e411ca92beefe5c338` | driver selection and defaults |
| `web/lib/server/storage/postgres.ts` | `ff71b65d031b811bc6fd0fa22b68a64bc9f73457` | process-local maps, write queue, PostgreSQL operations and transaction helper |
| `web/lib/server/storage/pg-migrations.ts` | `049b92785bfb51384ad6cdc0a996e04a8b4e568d` | schema version 7, core and SaaS schema, advisory lock |
| `web/lib/server/storage/sqlite-driver.ts` | `d9d6c0314efcc9f7ffc6251a9188c027dc678600` | local SQLite KV/blob/FTS5 and physical backup |
| `web/lib/server/storage/file-driver.ts` | `36424f5308fd55762e188cc4f966fb68bf79cd10` | JSON file + local attachments |
| `web/lib/server/storage/attachments.ts` | `be7000aa37a2209fc0b3458622e2419f8a3c83d3` | base64 extraction/hydration and SHA-256 blob refs |
| `web/lib/server/backups.ts` | `60c21c9619c432194cfd7b9dada2f93d3cae959d` | local JSON snapshots, secrets copy, optional driver backup |
| `web/lib/server/secrets.ts` | `bd64f275e8bd00c8e085faa0e2aadacd254abab9` | encrypted global/workspace secret files |
| `web/lib/server/auth.ts` | `d8a338365a9c86802b139f45c5f5344325196411` | sessions stored in global auth block in secrets.json |
| `web/lib/server/runs.ts` | `82485c8c7c7d79d479e181c4a33714118b7d78ae` | integration run journal file |
| `web/lib/stt/index.ts` | `e97486e43862bd2755949bd8b50d64ac51b4d087` | STT counters and traces in data directory |
| `web/lib/server/prefs.ts` | `4d6c00ab6b08b22edcf17d004146223ecfa287d2` | user preferences stored through driver KV |
| `web/lib/server/search/index.ts` | `c39e0b71323a9c270885c05c08acc8ad6796f6f6` | derived search documents and backend contracts |
| `web/lib/server/workspaces/context.ts` | `d856f8a371e9a6a015b1a79efc7bc3c4e2d34307` | AsyncLocalStorage Workspace request context |
| `deploy/scripts/backup.sh` | `e393891caf480673db615cafdda5c17c4cc85355` | pg_dump + local files, optional rclone copy |
| `deploy/scripts/restore.sh` | `2f57f825e1ace3fc667e29eee9ea5db8dd6898f7` | destructive database replacement and file restore |
| `docker-compose.prod.yml` | `e5ea9a5180a68be3a6f6a259ec33d4d1185a60d4` | one app service, PostgreSQL service, local bind volumes |
| `DEPLOY.md` | `619746bc1a347fa6b012ff25ced21e24c4d1cba7` | current documented deployment and backup configuration |
| `web/.env.example` | `5c6860e9116210fbceaa50256951b00c887d40b1` | local data directory, driver defaults, PG and key env variables |

## 3. Map of existing storage and data

### 3.1 Runtime and persistent stores

| Store / location | Data | Current authority / scope | Status against owner choices |
|---|---|---|---|
| PostgreSQL `workspaces`, `workspace_members` | Workspace registry and memberships | DB rows; Workspace-scoped | KEEP as DB foundation; Tenant mapping/auth invariants need separate validation |
| PostgreSQL `workspace_kv` | Legacy app snapshot JSON string per Workspace/key | DB row plus process-local KV mirror | REWORK: full snapshot writes + local mirror; not commit-before-success |
| PostgreSQL `conversations`, `messages`, `leads`, `events` | Relational/JSONB domain records | Schema exists; runtime use is mixed with legacy snapshot | REWORK / runtime table consumers must be inventoried before migration |
| PostgreSQL `saas_*` tables | Tenant mapping, membership, operator grants, audit, plans, subscriptions, credits, permissions/roles, AI, knowledge, support, imports, legal/commercial/payment records | Schema exists; not every table is proven active in current runtime | KEEP DB as intended authority; per-domain runtime and transaction coverage UNKNOWN until consumer inventory |
| PostgreSQL `blobs` | Binary attachments in BYTEA | Workspace-keyed DB rows plus process-local blob Map | REWORK: no object-store abstraction; local mirror/GC race concerns |
| PostgreSQL `search_docs` | Derived search documents, generated tsvector, GIN | Workspace-keyed derived index plus local docs Map/debounce | REWORK: not durable outbox-driven; rebuild and freshness contract needed |
| SQLite `.data/db.sqlite3` | Local KV, blobs and FTS5 | Default driver when `AIWS_DB_DRIVER` unset; local file | KEEP for dev/test only; not production authority for target |
| File `.data/db.json`, `.data/attachments/<sha256>` | JSON snapshot and attachment files | Explicit `AIWS_DB_DRIVER=file` | KEEP for dev/E2E only |
| Browser/local adapter and memory storage | Local/demo/test snapshot | `createLocalApi` / memory adapter; REST adapter is the app API path | KEEP for tests/offline/demo where intended; never authoritative for SaaS server mutations |
| Process memory | PG KV/blob/search mirrors, per-Workspace API engines, debounce timers, write queue | Process-local only | REWORK: may be disposable cache, never acknowledged source of truth |

### 3.2 Files outside PostgreSQL

| Path / key | Contents | Current behavior / recovery concern |
|---|---|---|
| `.data/secrets.json` | Global credentials, auth users and sessions, installation/global settings | Atomic file replacement; not part of PostgreSQL transaction |
| `.data/secrets-ws/<workspaceId>.json` | Workspace integration/AI/SMTP/Telegram/STT/CRM and other secret/config blocks | AES-256-GCM encrypted when master key available; outside DB |
| `.data/master.key` or `AIWS_MASTER_KEY` | Secret-encryption master key | Key is intentionally not inside backup archive; separate custody/recovery is mandatory |
| `.data/integration-runs.json` | Last up to 100 integration run records | Atomic JSON file; not part of DB transaction |
| `.data/setup-token` | Initial setup code | Local file; security-sensitive lifecycle |
| `.data/ai-traces/<workspace>.json` and STT state files | STT traces/counters | Local JSON files; bounded trace list; exact retention/backup policy needs confirmation |
| `.data/backups/*` | Application JSON snapshots and optional SQLite physical backups | Local filesystem; PostgreSQL driver does not implement the optional SQLite-style backup method |
| `volumes/pgdata` | PostgreSQL data directory in current Compose deployment | Host bind mount; availability and recovery depend on host/provider |
| `volumes/app-data` | Secrets, app-side data and other mutable files | Host bind mount; must be included in DR inventory |
| `backups/*` | Host-level encrypted/unencrypted backup archives | Produced by deploy script; optional offsite upload via rclone |

### 3.3 PostgreSQL schema domains (schema presence is not runtime adoption proof)

The migration file defines:
- Core Workspace/data: `workspaces`, `workspace_members`, `conversations`, `messages`, `leads`, `events`, `blobs`, `workspace_kv`, `search_docs` (`pg-migrations.ts:76-185`).
- Tenant/control plane: `saas_tenants`, `saas_tenant_workspaces`, `saas_tenant_memberships`, `saas_platform_operator_grants`, `saas_control_plane_audit`, owner approvals (`186-336`).
- Commercial/usage: plan catalog/versions, subscriptions, integrations, AI credit lots, usage reservations, credit ledger and limits (`338-691`).
- Authorization: permissions, Tenant roles, role permissions, teams, team membership and assignments (`692-771`).
- AI/Knowledge/Support/Onboarding/Import: provider usage, assistants/versions, knowledge sources/documents, Support tickets/events/incidents/notifications, onboarding runs, import jobs/rows (`772-1065`).
- Legal/commercial documents, payment attempts/retry/refunds/cancellations, support status/notifications, invoices/receipts/deliveries (`1066-1310`).

**Important:** a CREATE TABLE in migration is evidence of schema definition only. It does not prove that all application reads/writes use that table, that its transaction boundaries are correct, or that it is accepted for production.

### 3.4 Data ownership and regional boundary

- Existing SQL core tables generally carry `workspace_id` and Workspace foreign keys; SaaS tables additionally carry `tenant_id` where designed.
- `AsyncLocalStorage` propagates Workspace context inside one Node process. It is not, by itself, an authorization boundary.
- Current secret files are partitioned by Workspace, while auth/session state is installation-global in `secrets.json`.
- Current local bind volumes and optional rclone destination do not enforce Russian data residency. Exact region for DB, object storage, backups, logs, metrics, secrets/key management and support access is not encoded in current configuration.
- No S3/object-storage adapter was found in the inspected Storage modules. Existing `rclone` backup support is an operational copy path, not an application object-storage implementation.

## 4. ADR analysis — what fits and what does not

| Requirement | Current evidence | Assessment |
|---|---|---|
| One app instance for first delivery | `docker-compose.prod.yml` defines one `app` service; PostgreSQL is a separate `db` service | PARTIAL FIT as topology example; it is a self-hosted Compose design, not an approved RF provider/HA design |
| No temporary unsafe single-server mode | PG driver comment assumes one process per DB, but write-behind remains | DOES NOT FIT: single process does not excuse non-durable acknowledgement |
| Success only after PostgreSQL COMMIT | `StorageDriver` is synchronous; PG `setItem` updates Map and enqueues async write (`postgres.ts:382-407`); transaction helper exists (`422-452`) | DOES NOT FIT for legacy mutation path; direct SQL transaction path is a useful base, not universal |
| PostgreSQL authoritative source | Startup loads `workspace_kv`/blobs into Maps (`postgres.ts:214-236`); reads use local mirrors | DOES NOT FIT as strict DB-authoritative read model |
| Lost-update/concurrency safety | Whole JSON snapshot UPSERT at `postgres.ts:256-270`; no version predicate shown in this path | DOES NOT FIT for concurrent writers; single-instance reduces one class but not stale direct-SQL/cache and future worker interactions |
| Blob ownership/GC | BYTEA table + local Map; GC decisions use snapshot references (`postgres.ts:275-312`) | PARTIAL FIT for basic persistence; REWORK ownership, atomic metadata, GC and scale/cost |
| Search durability | `search_docs` + GIN exists; replacement is queued DELETE then INSERT (`postgres.ts:320-380`) | PARTIAL FIT for search engine; DOES NOT FIT for durable index lifecycle/rebuild guarantee |
| Migrations | advisory transaction lock and transactional migration (`pg-migrations.ts:49-74`) | FIT as concurrency guard; DOES NOT FIT as deployment lifecycle because migrations run during app driver startup |
| RF data region | Compose uses local volumes; backup rclone remote is optional and may target various providers (`backup.sh`) | DOES NOT FIT until all data planes/providers/regions are pinned and verified |
| Economical DR | `backup.sh` runs `pg_dump -Fc`, archives secrets/files, retention default 14 days, optional rclone; restore script replaces DB | PARTIAL FIT as manual cold restore foundation; DOES NOT prove WAL/PITR, RPO/RTO, offsite completion, key recovery or restore drill |
| Session persistence | auth sessions in global `secrets.json`, token in HttpOnly cookie (`auth.ts:11-12, 283-301`) | PARTIAL FIT for one instance with persistent encrypted volume; not a shared DB session authority or transactionally coordinated with Tenant membership |
| Other local state | integration runs, setup token, STT trace/counters stored under `AIWS_DATA_DIR` | REWORK inventory/backup/retention; ensure RF residency and no loss of business-critical state |

### 4.1 Commit-before-success gap

The primary blocker is not “multiple app servers” alone. The Storage abstraction is synchronous while PostgreSQL is asynchronous:
1. `setItem` updates the local Map;
2. persistence is enqueued;
3. request code can continue without awaiting PostgreSQL COMMIT;
4. failure may surface later through `flush`/health telemetry.

Therefore the current API cannot satisfy the owner’s acknowledgement rule merely by deploying one app instance. The mutation path needs an awaitable durable boundary. A route must return success only after the transaction commit is confirmed. On connection loss during COMMIT, outcome may be unknown; the API must not blindly retry a non-idempotent mutation.

### 4.2 Existing backup scripts — useful but insufficient

`deploy/scripts/backup.sh`:
- runs `pg_dump -Fc`;
- archives `secrets.json`, `secrets-ws/`, `attachments/` and `blobs/` if present;
- encrypts only if `BACKUP_ENCRYPTION_KEY` is set; otherwise warns that archive is plaintext;
- default retention is 14 days;
- optional `rclone` copy is not mandatory and does not pin an RF region;
- does not archive WAL continuously and therefore does not prove point-in-time recovery.

`deploy/scripts/restore.sh`:
- `--check` validates archive structure and pg_dump signature, not a live restore;
- normal restore terminates connections, drops/recreates DB and runs `pg_restore`;
- requires the original `AIWS_MASTER_KEY`, which is not in the archive;
- no completed restore drill evidence was executed in this task.

The scripts are a useful cold-restore starting point. Do not equate archive self-check with verified recoverability.

## 5. Target architecture proposal

### 5.1 First-release topology

```text
Users
  |
  v
TLS reverse proxy / ingress
  |
  v
ONE active Var3-Qwen application instance (RF)
  |             \
  |              \--> RF S3-compatible object storage
  |                    (large blobs; private bucket)
  |
  +--> PostgreSQL primary (RF)
         |-- authoritative relational/domain data
         |-- session/auth state (target after dedicated migration)
         |-- transactional outbox
         |-- PostgreSQL FTS/search metadata
         |
         +--> encrypted base backups + WAL archive --> RF backup bucket
```

- One active app instance in first release; no active-active app pool or hot standby.
- PostgreSQL and object storage are independent durable services in RF. A single VM with local database files is not the target architecture.
- App runtime has no DDL permissions. A separate controlled migration job has migration privileges.
- Backup scheduler is independent of request lifecycle; avoid relying on an in-process timer as the only backup trigger.
- No data, object, log, backup or key-management destination outside RF unless the owner explicitly approves a documented legal exception.

### 5.2 Write contract

1. Validate request and derive Tenant/Workspace from trusted server context.
2. Require idempotency key for externally retryable non-idempotent operations; persist key + request/result binding in the same DB transaction as the mutation.
3. Begin DB transaction; perform authorization-relevant checks and domain mutation; enforce FK/unique/check constraints and optimistic version.
4. Persist outbox event in the same transaction when a durable asynchronous side effect is required.
5. COMMIT.
6. Only after COMMIT success return success to caller.
7. If commit outcome is uncertain due connection loss, return a retry-safe/unknown outcome and require same idempotency key for reconciliation; never create a second logical operation.
8. Use bounded retries only for safe, known transient cases. Do not automatically replay arbitrary mutations after unknown commit outcome.

### 5.3 Concurrency and data model

- Move high-value mutable entities from whole-snapshot JSON to explicit repositories and relational rows in bounded vertical slices.
- Add version columns or equivalent ETag/compare-and-swap semantics for mutable aggregate/document records.
- A stale version returns a defined conflict (409) rather than silently overwriting.
- Keep bounded JSONB for flexible metadata/configuration where justified; do not make a whole CRM/conversation snapshot the unit of every update.
- Use DB constraints and tenant/workspace composite ownership keys. RLS may be evaluated as defence-in-depth, but must not replace server-side authorization or correct query scoping.
- Process caches are optional optimizations only; cache invalidation/versioning is not the consistency mechanism.

### 5.4 Blobs and attachments

Recommended target: private S3-compatible object storage physically in RF.
- PostgreSQL stores object metadata: tenant/workspace owner, object key, hash, size, media type, state, created/deleted timestamps and references.
- Upload flow uses generated opaque keys, size/type limits, content hash validation, pending/ready state and idempotent finalization.
- Metadata and domain reference changes commit in PostgreSQL before API success. If object upload succeeds but DB transaction fails, an orphan-cleanup process removes unreferenced pending objects after a safe grace period.
- Delete/GC is reference-count/state based and DB-coordinated; never delete from a stale process-local snapshot.
- Object access is private; short-lived signed URLs or server-mediated streaming follow authorization. Bucket listing is never an authorization mechanism.
- Small binary objects in BYTEA may remain only if benchmarked and owner-approved; do not assume BYTEA is cheaper without comparing DB storage, backup size, I/O and restore time.

### 5.5 Search and async work

- PostgreSQL FTS is the initial search backend; source records remain authoritative.
- Every mutation requiring reindex writes an outbox event in the same DB transaction.
- Worker claims durable events, applies idempotently and records attempt/state/version. Search projection is rebuildable.
- Search freshness SLA is not assumed; define it per use case. Security-sensitive permission changes/deletions must prevent stale search results from bypassing authorization.
- In the one-instance release, worker may run as a separately supervised process/job or a controlled worker loop, but its queue/state is persisted in PostgreSQL. It must survive app restart and must not depend on in-memory pending work.

### 5.6 Secrets, sessions and keys

- First-release minimum: secrets and auth data remain encrypted, with persistent RF storage and strict filesystem permissions; master key comes from a managed secret facility, not from the same backup archive.
- Follow-up target: session/auth state should move to a durable server-side DB store with expiry/revocation/version semantics; this is a related P0-A dependency, not silently included in a Storage-only code change.
- Integration/provider credentials require envelope encryption, key rotation/recovery runbook and strict access audit.
- Backup restoration must include encrypted secret files and the ability to recover the exact key version needed to decrypt them. Key backup/custody is separate from application data backup.

### 5.7 Migrations and roles

- Separate schema migration/release job from app startup.
- Runtime DB role: only required DML/EXECUTE permissions; no schema ownership or DDL.
- Migration role: scoped DDL and controlled secret access; used only by release job.
- Use expand → backfill → verify → switch reads/writes → contract. Maintain rollback compatibility until data conversion and verification are accepted.
- Preserve advisory lock as a guard against duplicate migration execution; it is not the rollout strategy itself.

## 6. Economical disaster recovery proposal

### 6.1 Proposed baseline (recommendation, not owner approval)

**Cold restore / manual recovery, no hot standby at launch.**
1. PostgreSQL base backup on a scheduled cadence.
2. Continuous WAL archiving to private encrypted object storage in RF for point-in-time recovery.
3. Object-store bucket for application blobs with versioning or an equivalent recoverable deletion policy; backup metadata/manifest and lifecycle configuration.
4. Encrypted copy of required secret files and configuration metadata; master key stored separately in a controlled key-management/secret system with a tested recovery procedure.
5. Monitoring for last successful base backup, WAL archive lag, object copy failures, free space and backup age.
6. Runbook restores PostgreSQL to a replacement DB, restores object/secret state to a compatible point, validates schema and tenant ownership, then starts one app instance.
7. No hot DB replica, standby app instance or cross-region replication in the economical baseline. Availability during restore is limited; RPO/RTO must be explicit and accepted.

### 6.2 Critical consistency point

PostgreSQL and object storage do not share one ACID transaction. Backup consistency must be achieved through a manifest/snapshot protocol:
- record DB backup/WAL recovery point and object-store inventory/version point;
- retain objects needed by all DB snapshots still inside the restore window;
- do not lifecycle-delete an object while any retained DB backup may still reference it;
- test restoring DB and objects together, not as separate successful commands.

### 6.3 What current scripts provide

Current host scripts already have a manual `pg_dump` + files archive + optional rclone pattern and destructive restore path. Reuse is possible after review, but it is not a completed PITR system. In particular, current script's optional offsite upload, optional encryption fallback and absent WAL archive are not acceptable as production DR controls without changes and acceptance.

### 6.4 Cost model — what must be priced

No provider pricing or numeric estimate is asserted in this ADR. Obtain quotes for:
- PostgreSQL compute class, RAM, storage, IOPS, backups/WAL storage, network and managed-service premium;
- RF object storage capacity, PUT/GET/LIST requests, versioning, lifecycle and retrieval/egress;
- backup retention and WAL volume under expected write rate;
- key-management service/HSM or equivalent secure key custody;
- monitoring/log retention and alert delivery;
- engineering/operations cost for restore runbook, drills and on-call response;
- optional pooler/connection proxy and future app replica cost;
- migration/backfill compute, temporary duplicate storage and potential downtime;
- object-store versus PostgreSQL BYTEA total cost at projected file sizes and access patterns.

## 7. STORAGE-002 implementation plan (proposal)

STORAGE-002 is the next bounded engineering programme proposed by CORE. It is **not authorised for implementation by this ADR**. Coordinator should split it into smaller task IDs/PRs after owner approval and dependency review.

| Order / slice | Scope and concrete files | Dependencies | Acceptance criteria |
|---|---|---|---|
| S2-00 — Freeze contracts & inventory | `web/lib/api/types.ts`, `web/lib/api/local-adapter.ts`, `web/lib/server/store.ts`, all server API routes consuming Store, `web/lib/server/storage/types.ts`; produce route→mutation→repository matrix | Owner accepts ADR; API/UI consumer inventory; exact route list and domain ownership | Every mutating route has named command, transaction boundary, idempotency/conflict behavior and error mapping; no unclassified direct writes |
| S2-01 — Durable async contract | `web/lib/server/storage/types.ts`, `web/lib/server/storage/postgres.ts`, `web/lib/server/store.ts`, `web/lib/api/types.ts`, `web/lib/api/local-adapter.ts`; new `web/lib/server/storage/repositories/*` and transaction helper | S2-00; API contract owner; test strategy and disposable PostgreSQL environment | A mutation promise resolves only after COMMIT; injected commit failure produces non-success; read-after-write sees committed value; no route can accidentally ignore a pending write |
| S2-02 — Domain repositories / snapshot exit | `web/lib/server/storage/pg-migrations.ts`; new repositories for conversations/messages, leads/events, preferences and document metadata; update exact API routes discovered in S2-00; `web/lib/server/store.ts` compatibility adapter | S2-01; domain data map; backfill/rollback strategy; UI contract compatibility | Domain writes are row/aggregate scoped, not whole-snapshot overwrite; optimistic version conflict returns 409; migration/backfill is idempotent and count/hash reconciled; export/import compatibility retained or deliberately versioned |
| S2-03 — Idempotency and concurrency | new idempotency repository/migration; affected API routes and command services; `web/lib/api/error-catalog.ts` if public error semantics change | S2-01 and S2-02; API-001 contract alignment | Same idempotency key + same request returns same logical result; key reuse with different request conflicts; concurrent stale version cannot silently overwrite; uncertain commit can be reconciled |
| S2-04 — Blob/object storage | `web/lib/server/storage/attachments.ts`, `web/lib/server/storage/types.ts`, `web/lib/server/storage/postgres.ts`, `web/lib/server/storage/pg-migrations.ts`; new `web/lib/server/storage/object-store/*`; upload/download routes | Owner selects RF provider/region; security review; object-size/cost limits; S2-01 | Tenant/Workspace ownership enforced; private access; hash/size verified; DB metadata commit before success; failed upload/DB commit leaves safely recoverable orphan; GC cannot delete referenced object; restore includes objects |
| S2-05 — Durable search/outbox | `web/lib/server/search/index.ts`, `web/lib/server/store.ts`, `web/lib/server/storage/pg-migrations.ts`, `web/lib/server/storage/postgres.ts`; new outbox repository/worker | S2-01/02; owner approves search freshness SLA | Domain mutation + outbox event atomic; worker survives restart; retries idempotent; full index rebuild matches source set; deleted/unauthorized content is not returned |
| S2-06 — Secrets/session persistence | `web/lib/server/secrets.ts`, `web/lib/server/auth.ts`, `web/lib/server/workspaces/context.ts`, auth/session migrations and relevant routes | Separate P0-A/Auth owner; key custody decision; tenant/session contract | Session create/revoke/expiry survives restart; concurrent requests cannot resurrect revoked session; key rotation and recovery verified; credentials remain tenant/workspace scoped |
| S2-07 — Migration release process | `web/lib/server/storage/pg-migrations.ts`, `web/lib/server/storage/postgres.ts`, `web/Dockerfile`, `docker-compose.prod.yml`, new release migration entrypoint/workflow and DB-role docs | DBA/Security review; rollback plan; deployment owner approval | App startup performs no DDL; migration job is single-flight, least privilege and observable; expand/contract compatibility proven across app versions; failed migration leaves safe state |
| S2-08 — RF backup/PITR/restore | `deploy/scripts/backup.sh`, `deploy/scripts/restore.sh`, `DEPLOY.md`, `docker-compose.prod.yml`, health/metrics integration; backup manifest/runbook | Selected RF DB/object providers; approved RPO/RTO/retention; key custody; S2-04 object storage | Backup and WAL monitoring alerts on missed windows; restore to clean isolated target recovers DB + objects + secrets; integrity and tenant checks pass; measured RPO/RTO recorded; no production destructive drill |
| S2-09 — Launch topology hardening | `docker-compose.prod.yml` or approved deployment manifests, `DEPLOY.md`, production config and health checks | S2-01…08 accepted; owner launch gate | Exactly one active app instance enforced operationally; PG is external authoritative service; RF placement verified; graceful shutdown does not substitute for commit-before-success; runbook and rollback tested |

### 7.1 Cross-cutting test acceptance

Before first production release:
- PostgreSQL commit-before-success on every mutating route in scope;
- process crash immediately before and after commit; API response semantics match durable outcome;
- transaction rollback on any failed domain mutation;
- concurrent updates with stale version produce deterministic conflict, no silent lost update;
- idempotent replay after timeout/connection loss;
- restart recovery with no dependency on in-memory pending queue;
- Workspace/Tenant positive and negative isolation for reads, writes, blobs, search, exports and async jobs;
- object ownership, orphan cleanup and referenced-object GC safety;
- search rebuild from authoritative source and deletion/permission-change behavior;
- migration upgrade/backward compatibility and rollback procedure;
- backup/PITR restore of DB + object data + secrets/key recovery to an isolated target;
- test evidence pinned to exact commit SHA and real disposable PostgreSQL. Unit tests alone are insufficient.

Multi-instance acceptance is a **future scale-out gate**, not a requirement to deploy multiple app instances in the first release. Before allowing a second app instance, repeat independent-process/pool tests for read-after-write, conflict handling, sessions, outbox claiming, cache safety, blob GC and recovery.

## 8. Risks and cost-sensitive trade-offs

| Risk | Why it matters | Cost/decision to evaluate |
|---|---|---|
| Single app instance is a single point of failure | No app-level HA; maintenance or host failure causes downtime | Cost of second app instance / managed platform versus accepted downtime |
| Managed PostgreSQL in RF | Reduces DBA burden but may cost more and provider features differ | Managed DB premium, PITR/WAL support, support access, SLA and region |
| Self-managed PostgreSQL | Lower apparent service fee, higher operational burden | VM, disk/IOPS, backups, patching, monitoring, DBA/on-call |
| S3-compatible storage | Better fit for large files and object lifecycle; adds another service | Capacity, requests, egress, versioning, minimum storage, retrieval, availability |
| BYTEA in PostgreSQL | Simpler initial transactions, but inflates DB and backup/restore | DB storage/IOPS, WAL volume, backup size and restore duration |
| Snapshot-to-relational migration | Existing data and API contracts need compatibility | Engineering effort, backfill runtime, temporary duplicate storage, downtime |
| Transactional outbox/workers | Reliable async delivery adds schema and operational complexity | Worker compute, retry volume, queue backlog monitoring |
| Search freshness | Async projection may be delayed | Required freshness SLA versus synchronous transaction/index cost |
| RF-only backups and key custody | Region restriction can narrow vendor choices | RF provider options, KMS/HSM availability, legal and operational review |
| Economical cold DR | Cheapest baseline but recovery is slower | Accepted RPO/RTO, manual effort, frequency of restore drills |
| Secrets/session migration | Files are currently outside DB and have independent key lifecycle | Key-management, migration, rotation and recovery engineering |
| DB connections | Current PG pool is max 10 per process; future workers/jobs add pools | Connection budget and whether PgBouncer/pooler is needed |

## 9. Questions requiring owner decision

The five top-level Storage decisions above are treated as received. These implementation parameters remain OPEN:

1. **RF provider and exact region:** which approved provider/region for PostgreSQL, object storage, backups, logs and key management? Must all copies stay in RF?
2. **RPO/RTO:** what maximum acceptable data loss and service restoration time for the economical cold-restore model? Without these, no DR design can be accepted or priced.
3. **Retention:** how many days of PITR/WAL, daily/weekly base backups and object versions must be retained?
4. **Managed or self-managed PostgreSQL:** is a managed RF DB acceptable, or is self-hosting required?
5. **Object storage on first release:** approve RF S3-compatible storage now, or require a measured BYTEA-first comparison? Recommendation is object storage for user files/knowledge documents.
6. **Data scale:** expected active tenants/users, DB size, write rate, attachment/document volume and monthly growth. Required for cost and capacity estimate.
7. **Search freshness:** which operations require immediate search visibility and what bounded delay is acceptable for ordinary indexing?
8. **Availability:** what downtime is acceptable for a single app instance, DB maintenance and manual DR restore?
9. **Key custody:** who owns recovery access to AIWS_MASTER_KEY/encryption keys, where escrow is stored, and what dual-control procedure is required?
10. **Data lifecycle:** retention/deletion rules for conversations, uploaded documents, AI traces, audit, backups and customer offboarding; legal/privacy approval for RF/152-FZ scope.

## 10. Dependencies and roadmap gates

- **Stage 0 / Gate 0:** this ADR and the UI baseline handoff are inputs to Coordinator’s integrated baseline. Findings need QA/Security review where they concern commit semantics, tenant isolation, secrets and DR.
- **P0-E Storage:** this ADR is the architecture decision proposal. It does not itself close P0-E; runtime implementation and acceptance remain.
- **P0-D API contracts:** S2-00/S2-01 must align DTO, 409, idempotency and retry semantics with actual UI consumers.
- **P0-A Auth/Session:** session persistence is currently file-backed and must be designed with the shared session authority work; do not fold this into Storage without a shared contract owner.
- **P0-B Tenant/Workspace fencing:** every repository, blob, search, backup/export and worker path must preserve server-derived Tenant/Workspace identity and generation fencing.
- **P0-C Authorization:** storage-level ownership constraints supplement but do not replace route/action permission checks.
- **Stage 2 AI Core:** conversation state, usage ledger, reservations and async AI jobs require durable commit, idempotency and outbox semantics.
- **Stage 3 Knowledge & Memory:** document/object lifecycle, permission-aware retrieval, deletion, reindex and restore depend on blob and search architecture.
- **Stage 7 Production readiness:** no Go until RF placement, restore drill, security/privacy review, monitoring and owner acceptance are complete.

## 11. Verification and change log

### Performed
- Read current Coordination gate, roadmap, workstreams, AI team model, handoff register, decisions, blockers, integration status/contracts, baseline, next steps, migration register and handoff template.
- Checked live refs and task branch base.
- Inspected Storage, PostgreSQL schema, secrets/auth, local data files, deployment, backup and restore source files on exact main SHA listed above.
- Compared existing STORAGE-001 report with current main baseline.
- Created short-lived task branch `core/STORAGE-002` from exact live main SHA.

### Not performed
- No product code, tests, configuration, SQL, migration, workflow, deployment manifest or infrastructure changed.
- No tests, CI, database connection, DDL, backup, restore, destructive fixture or production/staging action executed.
- No merge, rebase, cherry-pick, PR, force push or change to `main` / `Coordination`.
- No cloud provider, cost, RF residency or legal compliance claim independently verified.
- No multi-instance runtime acceptance claimed.

### Expected diff
Only this new Markdown handoff file. Confirmed after commit by comparing task branch to main.

## 12. Recommended next safe step

1. Coordinator reviews this handoff alongside DESIGN/UI-BASELINE-001.
2. Owner confirms open parameters needed to price RF PostgreSQL/object storage and cold DR, especially provider, RPO/RTO, retention and data scale.
3. QA/Security independently review commit-before-success, Tenant/Workspace ownership, secrets/key recovery and restore protocol.
4. Coordinator records accepted decisions and creates a bounded implementation Task ID for S2-01 (durable async mutation contract) only after owner approval.
5. No product-code work begins from this document alone.

**Final status: DESIGN PROPOSAL READY FOR REVIEW; implementation remains NOT AUTHORIZED.**
