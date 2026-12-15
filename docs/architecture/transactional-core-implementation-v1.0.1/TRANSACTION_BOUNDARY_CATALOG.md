# TRANSACTION_BOUNDARY_CATALOG — Var3-Qwen Transactional Core Implementation v1.0.1

**Статус:** проектный документ (Implementation Specification v1.0), не код и не применённая миграция.
**База аудита:** `main` @ `13a13dcdd36749b759a915612a3653843f0005db` (merge PR #58, 2026-12-15), read-only.
**Архитектурная основа:** Transactional Core Physical Design v1.5.1 (ветка `audit/transactional-core-v1.5.1`, commit `7c1d93207b11e5e12555ec23d61a007701f9e8df`).
**Связанные документы комплекта:** `TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC.md`, `POSTGRES_MIGRATION_PLAN.md`, `APPLICATION_MIGRATION_MAP.md`, `TESTING_AND_ACCEPTANCE_PLAN.md`.

Метод: чтение исходного кода (read-only), трассировка реальных цепочек вызовов от HTTP-маршрутов, планировщиков и вебхуков до физической записи; сопоставление с инвентарём v1.5.1 §2.2 (v1.5.1 аудировал тот же SHA main — все 12 позиций его инвентаря подтверждены и дополнены). Ссылки `файл:строки` проверены по актуальному коду.

---

## 1. Сводная таблица подсистем

| Подсистема | Текущее состояние (main @ 13a13dcd) | Целевое состояние (v1.5.1) | Разрыв | Зависимости | Приоритет |
|---|---|---|---|---|---|
| Хранение данных | Один JSON-снимок на workspace: ключ `aiws-db-v2` (+`@@ws:<id>`), 17 коллекций + COMPANY_PROFILE; драйверы sqlite (дефолт)/file/postgres (`web/lib/api/local-adapter.ts:71-320`, `web/lib/server/store.ts:108-148`) | Построчные таблицы схемы `app` (62 таблицы v1.5.1), транзакционный доступ через TX-1/TX-2 | Принципиальный: снимок ↔ реляционная модель; нет таблиц под бизнес-сущности | TC-0102…TC-0107, backfill-миграции | P0 |
| PostgreSQL-драйвер | Write-behind кэш: зеркало в памяти, сериальная очередь персистентности, автокоммит-операторы, ретраи 3 (`web/lib/server/storage/postgres.ts:91-197`) | Прямые синхронные транзакции TX-1/TX-2 под ролью `aiws_app` через TAC | Принципиальный: ACK до записи; нет транзакций | W-1 (схема), W-2 (TM) | P0 |
| Схема БД | 10 таблиц в `public` (workspaces, workspace_members, workspace_kv, blobs, search_docs, conversations, messages, leads, events, pg_schema_meta); `conversations/messages/leads/events` — пустой каркас без INSERT (`web/lib/server/storage/pg-migrations.ts:48-172`) | Схема `app`: 59+3 таблиц, FORCE RLS, роли, составные FK | Полная замена схемы; `CREATE TABLE IF NOT EXISTS` без версионирования (F-13) | TC-0101…TC-0108 | P0 |
| Tenant-модель | Отсутствует: «арендатор» = workspace-ключ снимка; один пользователь может состоять в workspace разных «компаний» без границ владения (F-06); default-режим без membership | users/tenants/tenant_memberships/workspaces/workspace_memberships + control-строки | Модель владения данных | TC-0201…TC-0203, OAD-01/Q-01 | P0 |
| Авторизация | Cookie-сессии в `secrets.json` (токен 64 hex, TTL 7 дней), роли admin/manager/viewer, guardApi/guardV1/guardSystemApi; memberCache в процессе (`web/lib/server/auth.ts`, `web/lib/server/workspaces/index.ts:180-187`) | `users` в БД + TAC (HMAC-SHA256, nonce, TTL ≤ 300 c) + RLS по durable memberships; операторы — отдельный домен | Идентичность в файлах ↔ TAC; GUC/сессии — вне БД | TC-0202 (users), W-2, OAD-02/Q-02 | P0 |
| Идемпотентность команд | Отсутствует (F-10): повтор запроса создаёт дубликаты; исключение — ленивые UK-дедупы коллекций движка по `id` | `operations`/`operation_receipts`, UK `(tenant, namespace, key)`, request_hash, replay receipt | Полное отсутствие durable-механизма | W-2, W-4 | P0 |
| Платежи | INVOICES в снимке; вебхук ЮKassa верифицируется обратным GET (без подписи — F-09 подтверждён как осознанное решение), без таймаута fetch, гонка параллельных доставок, перезапись `payPaymentId` повторным `/start`, нет обработки refund/canceled; план `pro` недостижим (нигде не активируется) | payment_operations + invoice_status_history + transactional_inbox (source='yookassa'), атомарность invoice+payment+audit+outbox в TX-2 | Нет ledger, нет атомарности, нет подписи вебхука | W-8, OAD-03/OAD-10 | P0 |
| AI usage | Файлы `.data/ai-usage/<ws>.json` (сутки) и `<ws>-month.json` (месяц), plaintext; квоты двух контуров (шлюз+тариф); tgAi/mail-AI/transcribe идут мимо шлюза без учёта (`web/lib/server/ai/gateway.ts:179-196`, `billing/usage.ts:83-101`, `telegram/ai.ts:95-122`) | usage_reservations + ai_usage_ledger (append-only), advisory-lock математика квоты, reserve→call→settle | Нет транзакционности, обходы учёта, файлы вместо ledger | W-8 | P0 |
| События/уведомления | Шина `emitEvent`: колокольчик (снимок — надёжно), SMTP/webhook — fire-and-forget at-most-once без ретраев; workflow-правила в процессе эмиттера (`web/lib/server/events/bus.ts:132-175`) | transactional_outbox (атомарно с TX-2) + outbox-worker c claim/lease/retry/dead-letter | at-most-once ↔ at-least-once | W-5 | P1 |
| Вебхуки каналов | Дедуп: VK/Avito — кольцевые буферы 200 в secrets (F-08), messenger — 100; telegram/mail — полный пересбор Set из коллекций на каждый тик; generic hook — без дедупа by design | transactional_inbox, UK `(tenant, source, external_event_id)` | Кольцевые буферы переполняются при бёрсте; полные пересборы растут с объёмом | W-5 | P1 |
| Фоновые задачи | 11 таймеров в одном процессе (`web/instrumentation.ts:37-60`), runLocks/memberCache/rate-limit — in-process (F-07), один инстанс на БД | Воркеры с claim/lease/claim_token, N инстансов, reconciliation-джоба | Одноинстансность | W-5, W-9 | P1 |
| Интеграции/secrets | Каталог зашит в код (`web/lib/integrations/managed.ts`); credentials в AES-256-GCM-файлах `.data/secrets[-ws/<id>].json`; курсоры и OAuth-токены в secrets-блоках | integration_catalog/versions (платформа) + tenant_integrations + secret_references (plaintext никогда в БД) + integration_cursors | Нет каталога в БД, нет ссылочной модели секретов | W-9, OAD-13/Q-09 | P1 |
| Blobs/вложения | Вложения диалогов — blob-хранилище драйвера (sha256), GC по ссылкам последнего снимка (класс дефекта dc168b9, hotfix не в main — F-03 активен); вложения документов — base64 в снимке | blobs + message_attachments/document_attachments + grace-period GC без refcount | GC небезопасен; нет таблиц-связей | W-7 | P0 |
| Поиск | Индекс — полная перестройка из снимка, debounce 150 мс: SQLite FTS5 / memory-scan / PG tsvector `search_docs` per-workspace | search_documents — проекция из outbox-событий с checkpoint, rebuild из источника истины | Синхронная перестройка в write-path ↔ асинхронная проекция | W-7 | P2 |
| Аудит | Файлы `.data/audit/<ws>.json`, ≤5000 записей, append-only по отсутствию API изменения (`web/lib/server/audit-log.ts:90-95`) | audit_events в БД (append-only триггером), RLS | Файл ↔ таблица; нет связи с операциями | W-1 (схема), наполнение с W-4 | P1 |
| Бэкапы | JSON-копии снимков+secrets в `.data/backups`, физическая копия только SQLite; для PG — хостовый `deploy/scripts/backup.sh` (pg_dump) | pg_basebackup + WAL (PITR) обязательны; restore-drill перед каждым этапом | PITR не настроен как процесс | W-0, IMPL-OPS-тесты | P1 |
| Миграции | `CREATE TABLE IF NOT EXISTS` при старте драйвера, без версионирования (F-13) | Версионированные миграции TC-xxxx под `aiws_migrator` с ledger | Нет механизма миграций | TC-0101 | P0 |
| CI | Node 22, vitest + live PostgreSQL 16 (postgres-tenancy, postgres-reliability), Playwright security-r4/r4b/r5; полный e2e — локально | + регресс-набор v1.5.1 (264 теста) на каждую миграцию; тесты TM на staging | Нет DB-контрактных тестов в CI | W-0 | P1 |
| Открытый API v1 | API-ключи (sha256 в secrets), X-API-Key/Bearer, rate 60/мин in-process, workspace фиксируется при выпуске ключа | Через TM с TAC; ключи — платформенная сущность с аудитом | Механизм ключей вне БД | W-6 | P2 |

---

## 2. Каталог путей записи (write paths) текущего main

Обозначения: **TB** — транзакционная граница (см. раздел 3); «движок» = `createLocalApi` → `persist()` → `storage.setItem(STORAGE_KEY, JSON-снимок целиком)` (`web/lib/api/local-adapter.ts:79-82,124`); «очередь» = write-behind очередь PostgreSQL-драйвера.

### 2.1. Мутации через движок снимка (все драйверы)

| ID | Путь | Инициатор | WS-контекст / права | Механизм записи | TB | Побочные эффекты | Риск обхода TX Core | Целевая миграция |
|---|---|---|---|---|---|---|---|---|
| WP-01 | REST `POST/PUT/DELETE /api/collections/*` (14 коллекций) | HTTP, сессия (guardApi; viewer — только GET) | ALS из сессии; manager+ для мутаций | движок (снимок целиком) | TB-0 | `lead.created` (leads POST), CSAT-заявка+CRM-триггер (статус «Обработано»), аудит (agents) | Высокий: вся бизнес-доменная запись | W-4/W-6: по вертикалям на TX-2, namespace `crm.*`, `tasks.*` и т.д. |
| WP-02 | `PUT /api/company-profile` | HTTP, сессия | ALS; guardApi | движок | TB-0 | — | Средний | `workspace_settings` в TX-2 |
| WP-03 | `POST /api/collections/courses/[id]/complete` | HTTP, сессия | ALS | движок (COURSES+CERTIFICATES одной записью) | TB-0 | сертификат | Средний | Q-11: переходно workspace_settings.jsonb; полноценно — после решения |
| WP-04 | `POST /api/data/import|reset|demo` | HTTP, admin | ALS | движок (полная замена снимка) | TB-0 | search rebuild | Высокий (деструктивно) | Импорт → пакетная TX-2 `data.import` с операцией; reset/demo — dev/e2e только |
| WP-05 | `POST /api/ai/teach`, `POST /api/ai/doc-summary` | HTTP, сессия | ALS | движок (agents.knowledge / documents.summary) | TB-0 | — | Средний | `agents`/`documents` в TX-2 |
| WP-06 | Ответы ИИ в каналах: `POST /api/telegram/[id]/reply|ai`, `/api/mail/[id]/reply|ai`, `/api/messenger/conversations/[id]/reply` | HTTP, сессия | ALS | движок (TG_MESSAGES/EMAILS/CONVERSATIONS) + внешний вызов провайдера | TB-0, TB-6 | sendMessage/SMTP | Высокий: внешний вызов и запись не связаны | TB-канального ответа: outbox после commit |
| WP-07 | Telegram ingest (poller `getUpdates` + webhook `/api/hook/telegram/...`) | Планировщик 5 c / вебхук (секрет бота) | `runWithWorkspace`/путь URL | движок (TG_MESSAGES, автолиды) | TB-0 | `telegram.received`, `lead.created`, авто-ответ | Высокий | `channel.message.ingest` через inbox (S-13/S-14-протокол), таблицы channel_messages+leads |
| WP-08 | Mail ingest (poller IMAP, UID-курсор) | Планировщик 60 c (фактический интервал блока, дефолт 120 c) | `runWithWorkspace` | движок (EMAILS, автолиды) | TB-0 | `email.received`, `lead.created` | Высокий | inbox source=`mail`, email_messages |
| WP-09 | VK webhook `/api/webhooks/vk/[ws]` (secretKey, кольцо 200) | Вебхук (секрет) | путь URL | движок (CONVERSATIONS, лиды) | TB-0 | `lead.created`, авто-ответ, CSAT | Высокий | inbox source=`vk`, channel_messages |
| WP-10 | Avito webhook `/api/webhooks/avito/[ws]/[token]` (токен 192 бита, кольцо 200) | Вебхук (токен URL) | путь URL | движок (CONVERSATIONS, лиды) + STT | TB-0, TB-6 | авто-ответ | Высокий | inbox source=`avito` |
| WP-11 | Messenger webhook `/api/hook/messenger/[ws]/[ch]` (секрет, кольцо 100) | Вебхук (секрет) | путь URL | движок (CONVERSATIONS, лиды) + STT | TB-0, TB-6 | авто-ответ | Высокий | inbox source=`messenger:<provider>` |
| WP-12 | Виджет `POST /api/widget/[token]/messages` (токен wgt-, Origin, RL 30/12 мин) | Публичный HTTP | `publicRouteWorkspace("widget")` | движок (CONVERSATIONS, LEADS) + LLM | TB-0, TB-6 | `lead.created`, handoff | Высокий | TB-16 `widget.message.send` |
| WP-13 | Онлайн-запись `POST /api/book/[slug]` (публичный slug, БЕЗ секрета) + `/api/book/execute` (manager) | Публичный HTTP / сессия | slug→ws / ALS | движок (CALENDAR_EVENTS, LEADS) | TB-0 | `lead.created`, CRM-триггер | Высокий + слабый гейт | TB-17 `booking.slot.create` (см. OAD-09) |
| WP-14 | Workflow scheduler (тик 1 мин, `last_run_at` после действия) | Планировщик | `runWithWorkspace` | движок (LEADS/NOTIFICATIONS/TASKS + lastRunAt) | TB-0 | `notifyManager` и др. | Высокий | системная операция `workflow.rule.run` (tenant NULL, Q-05) |
| WP-15 | Колокольчик шины (`notifications.create`) | emitEvent (синхронно) | контекст эмиттера | движок (NOTIFICATIONS) | TB-0 | — | Высокий | notifications в TX-2 эмитирующей операции |
| WP-16 | Заметки `POST /api/conversations/[id]/notes` | HTTP, manager | ALS | движок (conversations.notes) | TB-0 | `member.mentioned` | Средний | `conversations` в TX-2 |
| WP-17 | CRM sync (триггеры + `POST /api/crm/sync`) | HTTP/фоновый | ALS | движок (crmSync-поля) + внешний CRM API | TB-0, TB-6 | `crm.sync.failed` | Высокий | TB-19 `integration.sync.run` (outbox) |
| WP-18 | CalDAV sync (poller 60 c, push/pull) | Планировщик | `runWithWorkspace` | движок (CALENDAR_EVENTS) + CalDAV API | TB-0, TB-6 | — | Высокий | inbox/outbox, calendar_events |
| WP-19 | Открытый API v1 (`/api/v1/leads|tasks|notifications`) | HTTP, API-ключ | `guardV1`→ALS | движок | TB-0 | аудит v1 | Высокий | Те же namespaces через TM |
| WP-20 | CSAT: заявки при закрытии диалога, оценка `/api/rate/[token]`, resend | Каналы/публичный HTTP | токен rt- | блок csat secrets + движок | TB-0, TB-5 | кнопки TG | Средний | TB-18 `csat.rate` (в рамках домена — решение по хранению в OAD) |

### 2.2. Прямой SQL в PostgreSQL (мимо движка)

| ID | Путь | Инициатор | WS-контекст / права | Механизм | TB | Побочные эффекты | Риск обхода | Целевая миграция |
|---|---|---|---|---|---|---|---|---|
| WP-21 | write-behind kv: `workspace_kv` UPSERT/DELETE всей JSON-строки снимка (`postgres.ts:250-265`) | Очередь (любая мутация движка) | ws фиксирован при постановке | одиночный автокоммит-оператор | TB-1 | `ensureWorkspaceRow` перед записью | Корневой путь записи; заменяется целиком | TC-04xx backfill → чтение/запись новых таблиц; `workspace_kv` → legacy read-only |
| WP-22 | blobs: INSERT ON CONFLICT DO NOTHING (`postgres.ts:269-287`) | extractBlobs при setItem | ws текущий | одиночный автокоммит | TB-2 | — | Дублирование GC-логики | blobs/message_attachments в TX-2 (S-01…, §16.1 v1.5.1) |
| WP-23 | blobs GC: DELETE по ссылкам последнего снимка (`postgres.ts:294-308`) | setItem | ws текущий | одиночный автокоммит | TB-2 | data loss при рассинхроне ссылок (F-03, dc168b9) | Дефект активен в main | GC v1.5.1 §16.2 (grace period, NOT EXISTS по таблицам-связям, advisory lock) |
| WP-24 | search_docs: DELETE all + INSERT per doc (`postgres.ts:314-336`) | очередь (search sync) | ws текущий | серия автокоммитов | TB-3 | индекс временно пуст | Не атомарно; в write-path | Проекция из outbox, checkpoint, rebuild (v1.5.1 §17) |
| WP-25 | Реестр: `INSERT INTO workspaces` (`workspaces/index.ts:159`) | `POST /api/workspaces` (admin) | глобальный (вне ALS) | одиночный автокоммит | TB-4 | — | Мимо движка | S-11 `tenants.workspaces.create` в TX-2 |
| WP-26 | Реестр: `workspace_members` UPSERT (`workspaces/index.ts:193-197`) | addMember (создание ws/бустрап) | глобальный | одиночный автокоммит | TB-4 | memberCache | Мимо движка | S-09/S-11 memberships в TX-2 |
| WP-27 | Публичные маршруты: `workspace_kv` default `aiws-route:*` (`workspaces/index.ts:334-338`) | registerPublicRoute (webhook/pay/apikey/widget/rate) | global default | одиночный автокоммит | TB-1 | — | Мимо движка | `public_routes` (v1.5.1 5.E) |
| WP-28 | FK-guard: idempotent INSERT workspaces (`pg-migrations.ts:32-46`) | flushKv/putBlob/search перед записью | ws | одиночный автокоммит | TB-4 | — | Создаёт фантомные workspace | Удаляется вместе с write-behind (W-10) |
| WP-29 | `pg_schema_meta` UPSERT версии схемы (`pg-migrations.ts:168-171`) | migratePostgres при старте | глобальный | одиночный автокоммит | TB-4 | — | Нет версионирования изменений | migration ledger TC-0101 |
| WP-30 | user-prefs: kv-ключи `aiws-pref:<user>:<key>` (`web/lib/server/prefs.ts:46,82`) | `GET/PUT/DELETE /api/user-prefs/*` | ws контекста | через kv-хранилище (для PG — WP-21) | TB-1 | — | Мимует доменную модель | TB-22: отдельная системная операция или jsonb users-профиля (OAD) |

### 2.3. Файлы вне БД (все драйверы)

| ID | Путь | Инициатор | Что пишет | TB | Риск обхода | Целевая миграция |
|---|---|---|---|---|---|---|
| WP-31 | `.data/secrets.json` + `.data/secrets-ws/<wsId>.json` (AES-256-GCM конверт, tmp+rename 0600) (`web/lib/server/secrets.ts:189-238`) | auth (users/sessions/apiKeys/аудит ≤200/lockouts), настройки каналов/интеграций, cursors, dedup-кольца, csat, webhooks, widget, routing | Учётные записи, сессии, ключи, курсоры, дедуп — вне БД | TB-5 | P0 (F-04): идентичность и durable-состояния вне транзакционного контура | TC-0202: users/поддержка сессий (OAD-02); TC-0203: memberships; TC-0601: tenant_integrations/secret_references/integration_cursors; кольца → inbox |
| WP-32 | `.data/ai-usage/<ws>.json`, `<ws>-month.json` (`gateway.ts:179-196`, `usage.ts:83-101`) | каждый успешный LLM/STT вызов | суточные/месячные счётчики plaintext | TB-5 | P0 (F-05): квоты без транзакционности | ai_usage_ledger + usage_reservations (S-07/S-08) |
| WP-33 | `.data/ai-traces/<ws>.json` ≤200 (`gateway.ts:199-207`) | LLM/STT вызовы | трейсы | TB-5 | низкий (диагностика) | трейсы → audit_events/отдельная проекция (решение W-8) |
| WP-34 | `.data/audit/<wsId>.json` ≤5000 (`audit-log.ts:90-95`) | logAudit (24 действия) | аудит append-only | TB-5 | P1: вне БД, нет связи с операциями | audit_events (с W-4 каждая TX-2 пишет audit) |
| WP-35 | `.data/integration-runs.json` ≤100 (`runs.ts:33-40`) | прогоны интеграций | журнал прогонов | TB-5 | P2 | workflow_runs/lead_events/audit_events по принадлежности (v1.5.1 19.2) |
| WP-36 | `.data/crm-status/<ws>.json` (`web/lib/crm/index.ts:286-301`) | CRM-вызовы | lastError/lastOkAt | TB-5 | P2 | tenant_integrations-статусы/audit |
| WP-37 | `.data/backups/backup-*.json` + `db-backup-*.sqlite` (`backups.ts:73-118`) | тикер 24 ч / вручную | копии снимков+secrets; PG физически не покрывается | TB-5 | P1: PG-бэкап — только хостовый pg_dump | pg_basebackup+WAL (PITR), IMPL-OPS |
| WP-38 | `.data/setup-token`, `.data/master.key` (`setup-token.ts`, `crypto.ts`) | старт сервера | одноразовый код/мастер-ключ | TB-5 | by design (bootstrap) | сохраняются как есть; TAC-ключ — отдельный провижининг (TC-0301) |
| WP-39 | SQLite/file: `.data/db.sqlite3` (kv+fts+blobs), `.data/db.json`, `.data/attachments/<sha256>` | движок (мутации) | снимок/blobs | TB-5 | dev/e2e-режимы; в production — postgres | остаются до W-10 для dev; production-контур только PG |

**Итого путей записи: 39** (20 через движок, 10 прямого SQL, 9 файловых). Дополнительные in-process состояния (memberCache, runLocks, rate-limit, search debounce, engines-кэш) — не пути записи, но блокируют мультиинстансность (F-07) и каталогизированы в `APPLICATION_MIGRATION_MAP.md` §5.

---

## 3. Текущие транзакционные границы (каталог TB-C)

| ID | Граница | Где | Свойства |
|---|---|---|---|
| TB-C0 | Отсутствует | движок снимка: read-modify-write в памяти + асинхронная очередь | ACK клиенту до фактической записи (F-01); «последний записавший выигрывает» (F-02); потеря очереди при падении (ретраи 3, затем операция теряется с логом) |
| TB-C1 | Одиночный автокоммит UPSERT/DELETE | `workspace_kv` (WP-21/27/30) | атомарна одна строка kv; снимок и его производные (blobs WP-22, search WP-24) — разные операторы, некоординированы |
| TB-C2 | Одиночный автокоммит INSERT/DELETE | blobs (WP-22/23) | см. выше |
| TB-C3 | Серия автокоммитов DELETE+INSERT | search_docs (WP-24) | окно пустого индекса; не атомарно |
| TB-C4 | Одиночные автокоммиты реестра | workspaces/workspace_members (WP-25/26/28/29) | создание ws и membership — отдельные операторы (гонка init-драйвера документирована в коде) |
| TB-C5 | Файловая атомарность tmp+rename | все файлы WP-31…WP-39 | атомарен один файл; пары файлов (usage-день/месяц) и файл+снимок — некоординированы |
| TB-C6 | Внешний вызов без транзакции | ЮKassa (без таймаута), LLM (таймаут есть), SMTP, Telegram/VK/CRM API | эффект внешней системы не связан с локальным состоянием (перезапись payPaymentId, повторные платежи) |
| TB-C7 | Fire-and-forget промисы | SMTP/webhook шины, workflow-правила, CRM-триггеры | at-most-once; потеря при падении процесса |

**Приложение не выполняет ни одного явного `BEGIN…COMMIT`** — все SQL-операторы PostgreSQL-драйвера идут в автокоммите. Утверждение «система уже использует PostgreSQL Transactional Core» не подтверждается кодом.

---

## 4. Целевые транзакционные границы (каталог TB-T)

Основа: 15 сценариев v1.5.1 §8 (S-01…S-15), протокол TX-1/TX-2 (v1.5.1 §7). Ниже — полный каталог с привязкой к namespaces, таблицам, миграциям и тестам. Формат каждой границы: шаги TX-1 → TX-2 (fencing → авторизация → claim → домен → audit → outbox → receipt → COMMIT) соответствует `TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC.md` §5; здесь фиксируются состав доменных изменений и внешние эффекты.

| ID | Namespace операции | Сценарий | Доменные таблицы в TX-2 | Outbox-события | Внешние эффекты (вне TX) | Тесты (минимум) | Волна |
|---|---|---|---|---|---|---|---|
| TB-T01 | `crm.leads.create` | S-01: создание лида | leads, lead_events | `lead.created` | — | IMPL-TX-01…06; v1.5.1 TM-набор | W-4 |
| TB-T02 | `crm.contacts.create` | S-02 | contacts | `contact.created` | — | IMPL-TX-07 | W-6 |
| TB-T03 | `billing.payment.webhook` | S-03: первичный вебхук ЮKassa | transactional_inbox (TX-1w), payment_operations, invoices, invoice_status_history, subscriptions (при необходимости) | `invoice.paid` | GET-верификация платежа у провайдера ДО TX-2 | IMPL-BILL-01…05 | W-8 |
| TB-T04 | `billing.payment.webhook` (повтор) | S-04 | inbox UK-дедуп; payment_operations UK | — | — | IMPL-BILL-06 | W-8 |
| TB-T05 | `billing.payment.initiate` | S-05: старт оплаты | payment_operations, invoices | `payment.create_requested` | создание платежа ЮKassa — outbox-воркером, Idempotence-Key = operation_id | IMPL-BILL-07…09 | W-8 |
| TB-T06 | `billing.plan.change` | S-06: смена тарифа | subscriptions (старая→cancelled, новая→active) | `plan.changed` | уведомления после commit | IMPL-BILL-10 | W-8 |
| TB-T07 | `ai.usage.reserve` | S-07 | usage_reservations (advisory quota-lock, TCS) | — | AI-вызов после commit, вне TX | IMPL-AI-01…04 | W-8 |
| TB-T08 | `ai.usage.settle` | S-08 | usage_reservations (CAS), ai_usage_ledger | — | — | IMPL-AI-05…08 | W-8 |
| TB-T09 | `identity.member.invite` | S-09: приглашение | users (если новый), tenant_memberships (invited) | `member.invited` | email — outbox | IMPL-ID-01 | W-3 |
| TB-T10 | `identity.member.remove` | S-10: удаление участника | tenant_memberships (suspended), workspace_memberships (CASCADE) | `user.removed` | инвалидация сессий — outbox | IMPL-ID-02 | W-3 |
| TB-T11 | `tenants.workspaces.create` | S-11 | workspaces, workspace_control (generation=1), workspace_memberships | `workspace.created` | — | IMPL-ID-03 | W-3 |
| TB-T12 | `integrations.disable` | S-12 | tenant_integrations (disabled), secret_references (по решению) | `integration.disabled` | in-flight поллинг проверяет статус в TX записи | IMPL-INT-01 | W-9 |
| TB-T13 | `system.worker.task` | S-13: фоновая задача воркера | inbox/outbox claim-строки + домен | по задаче | внешние вызовы вне TX | IMPL-OUTBOX/INBOX-набор | W-5 |
| TB-T14 | `system.inbox.retry` | S-14: повторная обработка inbox | transactional_inbox | — | — | IMPL-INBOX-05…07 | W-5 |
| TB-T15 | `system.reconciliation.pass` | S-15: восстановление/сверка | operations (registered→failed/expired), workspace/tenant_control (recovery), recovery_log | — | — | IMPL-TX-12…15 | W-2 |
| TB-T16 | `channels.widget.message` | Виджет: сообщение клиента | conversations, messages, leads (+резерв AI при ответе) | `lead.created`, `ai.handoff.required` | LLM-вызов после commit (reserve→call→settle) | IMPL-CH-01 | W-6 |
| TB-T17 | `booking.slot.create` | Онлайн-запись (публичная страница + директива ИИ) | calendar_events, leads | `lead.created` | CRM-триггер — outbox | IMPL-CH-02 | W-6 |
| TB-T18 | `csat.rate` | Оценка качества | домен CSAT (таблица или workspace_settings — OAD) | `csat.rated` | — | IMPL-CH-03 | W-6 |
| TB-T19 | `integrations.sync.run` | Прогон интеграции (amoCRM/Bitrix24 и др.) | leads/contacts/conversations (результаты), integration_cursors | `sync.finished` | CRM API — outbox-воркером | IMPL-INT-02 | W-9 |
| TB-T20 | `channels.mail.ingest` | Входящее письмо | email_messages, leads (автолид) | `email.received`, `lead.created` | — | IMPL-CH-04 | W-6 |
| TB-T21 | `channels.<provider>.ingest` | Входящие Telegram (poll/webhook)/VK/Avito/messenger | channel_messages, conversations, messages, leads | `telegram.received` и др. | авто-ответ — outbox | IMPL-CH-05 | W-6 |
| TB-T22 | `system.prefs.set` | Пользовательские настройки (kv aiws-pref:*) | целевое хранилище — OAD (workspace_settings.jsonb / users-профиль) | — | — | IMPL-CH-06 | W-9 |
| TB-T23 | `crm.conversations.update` | Обновление диалога (в т.ч. notes, handoff) | conversations, messages, notifications (упоминания) | `member.mentioned` | — | IMPL-TX-08 | W-6 |
| TB-T24 | `search.projection.apply` | Применение проекции поиска воркером | search_documents, projection_checkpoints | — | — | IMPL-PROJ-01…03 | W-7 |
| TB-T25 | `blobs.gc.pass` | Проход GC blobs | blobs (DELETE по v1.5.1 §16.2) | — | — | IMPL-BLOB-01…03 | W-7 |
| TB-T26 | `data.import.apply` | Импорт данных (замена /api/data/import) | все бизнес-таблицы пакете операций | `data.import.finished` | — | IMPL-MIG-контрольные суммы | W-6 |

Итого целевых границ: **26** (15 базовых v1.5.1 + 11 дополнительных, выявленных аудитом main: виджет, запись, CSAT, sync-прогон, mail/channel ingest, prefs, conversations.update, projection, GC, import).

**Правила для всех границ (единый контракт):** TX-1 — INSERT `operations` (UK-дедуп, request_hash sha256); TX-2 — `fn_actor_establish` → fencing (FOR SHARE контрольных строк) → авторизация по durable memberships → claim (единственный инкремент attempt_count) → доменные изменения → `audit_events` → `transactional_outbox` → `operation_receipts` + статус committed → COMMIT; ответ клиенту — только после подтверждённого COMMIT либо классифицированного Unknown COMMIT (повтор с тем же key). Полные SQL-шаблоны — `TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC.md` §5 (машина состояний — §5.2.1).

---

## 5. Критические цепочки (примеры трассировки)

### 5.1. Входящее сообщение виджета (WP-12) — текущая цепочка
`POST /api/widget/[token]/messages` → токен → `publicRouteWorkspace("widget")` → `runWithWorkspace(ws)` → `handleWidgetMessage` → `getServerStore().api.conversations.create/update` (движок, снимок целиком) → `persist()` → `withFaults.setItem` → `driver.setItem` → зеркало в памяти + `enqueue(flushKv)` → очередь → `pool.query(UPSERT workspace_kv)` (автокоммит) → параллельно `extractBlobs`→`putBlob`(WP-22), `gcBlobs`(WP-23), debounce search (WP-24) → `aiReply` (LLM, внешний, без квот-резерва в БД) → ответ. Разрывы: ACK до записи (F-01), GC по последнему снимку (F-03), LLM-вызов до/вне транзакции, событие шины fire-and-forget.

### 5.2. Вебхук ЮKassa (WP-31/движок) — текущая цепочка
`POST /api/hook/payments/[ws]` → чтение блока payments (secrets-файл) → `invoiceByPayToken` (движок, снимок) → `yookassaFetchPayment` GET (внешний, без таймаута) → `invoices.update(status:paid)` (движок) → `logAudit` (файл WP-34) → `emitEvent("invoice.paid")` (колокольчик в снимок; SMTP/webhook fire-and-forget). Разрывы: проверка статуса и update разнесены await'ом (гонка параллельных доставок), payPaymentId может быть перезаписан повторным `/start`, нет ledger, нет транзакции.

### 5.3. Создание workspace (WP-25/26) — текущая цепочка
`POST /api/workspaces` (admin) → `pgDriver()` (ожидание готовности) → `existsSlug` → `INSERT INTO workspaces` (автокоммит) → `addMember` → memberCache.set (in-process) → `INSERT INTO workspace_members ON CONFLICT DO UPDATE` (автокоммит). Разрывы: два оператора без транзакции; memberCache без инвалидации; нет tenant-уровня; нет fencing/control-строк.

---

## 6. Сводка для плана миграций

| Целевая группа | Поглощаемые write paths | Миграции | Волна |
|---|---|---|---|
| Identity/Tenancy | WP-25, WP-26, WP-28, WP-31 (auth-часть) | TC-0201, TC-0202, TC-0203 (+TC-0204/0205) | W-3 |
| Transactional Core (operations/receipts) | все командные пути получают TX-1/TX-2 | TC-0103, W-2 каркас | W-2…W-4 |
| Inbox | WP-07…WP-13 (входящие), WP-31 (кольца дедупа) | — (схема TC-0103), воркеры W-5 | W-5 |
| Outbox | TB-C6/TB-C7 (SMTP/webhook/уведомления) | — (схема TC-0103), воркеры W-5 | W-5 |
| Бизнес-домен | WP-01…WP-20 | TC-0401…TC-0411 | W-4, W-6 |
| Blobs/GC | WP-22, WP-23, WP-39 | TC-0409, TC-0410 | W-7 |
| Billing/AI | WP-32, WP-33, платежные маршруты | TC-0501, TC-0502 (подписки — TC-0205/W-3) | W-8 |
| Integrations/secrets | WP-31 (интеграционные блоки), WP-35, WP-36 | TC-0601 | W-9 |
| Projections | WP-24 | TC-0701 | W-7 |
| Decommission | WP-21, WP-24, WP-27, WP-28, WP-29 | TC-0801, TC-0802 | W-10 |

Детали миграций (lock impact, rollback, приёмка) — `POSTGRES_MIGRATION_PLAN.md`; адаптеры и feature-флаги — `APPLICATION_MIGRATION_MAP.md`.
