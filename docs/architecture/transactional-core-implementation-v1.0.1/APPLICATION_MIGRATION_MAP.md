# APPLICATION_MIGRATION_MAP — Var3-Qwen Transactional Core Implementation v1.0.1

**Статус:** проектный документ. Перевод приложения — только после отдельного разрешения владельца; код в этой задаче не изменялся.
**База:** main @ `13a13dcdd36749b759a915612a3653843f0005db` (read-only аудит, `TRANSACTION_BOUNDARY_CATALOG.md`).
**Принцип:** постепенный перевод, БЕЗ full rewrite. Каждый write-path переключается feature-флагом; REST-контракты сохраняются; legacy остаётся read-only до сверки; dual-write запрещён.

Флаги (единый реестр [NEW]): `AIWS_TX_ENABLED` (Kill-Switch: false → всё на legacy), `AIWS_TX_ROUTES` (перечень включённых namespaces), `AIWS_TX_READS` (чтение из новых таблиц), `AIWS_TX_WORKERS` (воркеры inbox/outbox/projection/gc), `AIWS_TX_CHANNEL_INGEST` (входящие каналов через inbox). Обратное переключение любого флага безопасно, пока волна не переведена в contract-фазу.

---

## 1. Карта по подсистемам

### 1.1. `createLocalApi` (движок снимка) — `web/lib/api/local-adapter.ts`
- **Текущее:** 17 коллекций + COMPANY_PROFILE одним JSON; `persist()` пишет снимок целиком; Zod-валидация; `createMany`, `courses.complete`, `importJSON/reset/loadDemo`.
- **Целевое:** движок остаётся ЧИТАТЕЛЕМ legacy на переходный период (`AIWS_TX_READS=false`) и удаляется на W-10. Все мутации переходят на `tx/tm.ts` (CommandSpec). Zod-схемы `web/lib/schemas/index.ts` сохраняются как валидация payload команд (шаг 4 протокола).
- **Интерфейсы сохраняются:** клиентский `Api` (`web/lib/api/types.ts`) и REST `collections/*` — без изменений контракта.
- **Интерфейсы меняются:** серверная реализация `getServerStore().api` → за адаптером `LegacyReadAdapter` (чтение) / маршруты мутаций → `executeCommand`.
- **Адаптер:** `readAdapter.ts` [NEW] — читает новые таблицы и отдаёт их в форме коллекций движка (тот же тип `Api`), пока frontend не переведён на новые endpoints по вертикалям. После перевода вертикали фронтенд переключается на прямые endpoints, адаптер сужается.
- **Переходный период:** волна W-4 (leads) → W-6 (все вертикали). Срок жизни адаптера — до W-10.
- **Отключение legacy:** после TC-0801 (30 дней без legacy-записей).
- **Тесты:** IMPL-TX-01…08 (команды), IMPL-READ-01…03 (паритет чтения старое/новое), e2e-наборы `crm/leads/dialogs/tasks/...` без изменений (контракт API неизменен).
- **Готовность:** все e2e вертикали зелёные на новом пути; сверки контрольных сумм 100%.

### 1.2. `StorageLike` и драйверы — `web/lib/server/storage/*`
- **Текущее:** `StorageDriver extends StorageLike` (file/sqlite/postgres); postgres — write-behind (F-01/F-02); blobs/GC/search в драйвере.
- **Целевое:** PostgreSQL-драйвер остаётся для: (а) чтения legacy `workspace_kv` до W-10; (б) dev/e2e-режимов sqlite/file — сохраняются полностью. Новый путь записи — `tx/tm.ts` на прямом пуле (`pg` Pool → TAC → RLS), минуя write-behind.
- **Сохраняются:** интерфейс `StorageDriver` для dev-режимов; `attachments.ts` (extract/hydrate) переиспользуется при backfill (TC-0409) и в blob-командах.
- **Меняются:** `postgres.ts` — очередь персистентности не используется новыми путями (остаётся для legacy-записи, удаляется W-10); GC `gcBlobs` (WP-23) отключается флагом `AIWS_TX_WORKERS` с переходом на `gc-worker.ts` (§1.11).
- **Тесты:** IMPL-STOR-01…03 (чтение legacy после включения TX без изменений; изоляция контуров).
- **Готовность к удалению write-behind (W-10):** 30 дней `writeHealth().pending == 0` в production.

### 1.3. Реестр workspace — `web/lib/server/workspaces/index.ts`
- **Текущее:** прямые SQL INSERT в `public.workspaces`/`workspace_members` (WP-25/26), kv-фолбэк, memberCache, `activeWorkspaceIds` для планировщиков.
- **Целевое:** операции `tenants.create` / `tenants.workspaces.create` (S-11) / `identity.member.invite` (S-09) через TM; чтение реестра — SELECT из `app.workspaces`/`workspace_memberships` под TAC.
- **Сохраняются:** API-маршруты `/api/workspaces*` (контракт ответов), `workspaceBySlug` (публичная запись).
- **Меняются:** `createWorkspace`/`addMember` → вызовы TM; memberCache удаляется (чтение membership из БД в TX-2; RLS выполняет проверку принудительно); `activeWorkspaceIds` → SELECT (для integration-worker).
- **Переходный период:** W-3: включён режим «новый реестр для чтения» (`AIWS_TX_READS`), запись через TM; до сверки TC-0201/TC-0203 — запись в оба реестра ЗАПРЕЩЕНА, работает только один (после cutover — новый; legacy только читается).
- **Тесты:** IMPL-ID-01…03; RLS-03/04/13/14 регресс; e2e `shell`, `team`.
- **Готовность:** инвайты/роли/отзыв работают через БД; cross-tenant доступ невозможен (SEC-тесты).

### 1.4. Авторизация и сессии — `web/lib/server/auth.ts`, `secrets.ts` (auth-блок)
- **Текущее:** cookie-сессии в secrets.json (TTL 7 дней), TOTP/backup-codes, lockouts, API-ключи (sha256), guardApi/guardV1/guardSystemApi; open-mode.
- **Целевое:** учётные записи — `app.users` (TC-0202); memberships — TC-0203; проверка пароля — без изменений алгоритма (pass_hash переносится as-is); на каждый запрос — выпуск TAC (backend подписывает после собственной аутентификации — MIGRATION_REQUIREMENTS §3); membership-часть авторизации выполняет PostgreSQL RLS. Cookie-сессии сохраняются как transport аутентификации до решения OAD-02. TOTP-секреты/backup-коды — в vault до OAD-06. API-ключи: проверка остаётся (sha256 + префикс), данные ключей переносятся в платформенное хранилище по решению OAD (переходно — остаются в secrets; доступ v1 через TAC после идентификации принципала ключа).
- **Сохраняются:** все маршруты `/api/auth/*`, 2FA-механика, lockout-политики, `guardApi` как первый барьер (аутентификация), CSRF/Origin middleware, rate-limits.
- **Меняются:** `guardApi` после успешной аутентификации готовит TAC-токен (issuer) и кладёт в контекст запроса; `membershipRoleCached` удаляется; эффективная роль — из БД (TX-2 шаг 8) + RLS.
- **Тесты:** IMPL-TAC-01…08 (выпуск/привязка/гигиена пула/ошибки 42501), SEC-RLS-перенабор v1.5.1, e2e `security-r4/r4b/r5`.
- **Готовность:** вход/2FA/сессии работают; spoofing-тесты (ACT-06/07/08, SPOOF-01/02) зелёные на staging.

### 1.5. Прямые SQL-пути (WP-21…WP-29)
- **Текущее:** перечислены в `TRANSACTION_BOUNDARY_CATALOG.md` §2.2.
- **Целевое:** каждый поглощается соответствующей границей TB-T (§4 каталога): kv → таблицы вертикалей; blobs → TB-T + gc-worker; search_docs → проекция; реестр → TM; aiws-route → `public_routes`; FK-guard/pg_schema_meta → удаляются (W-10).
- **Правило [NEW]:** lint-правило + code review запрещают `pool.query` с INSERT/UPDATE/DELETE вне `tx/` и `workers/` (белый список файлов); нарушение — блокирующее на CI с W-2.

### 1.6. Платёжные маршруты — `web/app/api/billing/**`, `web/app/api/pay/**`, `web/app/api/hook/payments/**`
- **Текущее:** счёт в снимке; `/start` создаёт платёж ЮKassa и перезаписывает `payPaymentId`; вебхук — обратный GET без таймаута; гонки; нет refund-обработки (см. каталог §5.2).
- **Целевое:** S-03/S-04/S-05: приём вебхука через `transactional_inbox` (TX-1w, source='yookassa'; HTTP 2xx только после COMMIT приёма); применение — TX-2 (payment_operations UK, invoice state machine, invoice_status_history, audit, outbox `invoice.paid`); создание платежа — outbox-воркер с Idempotence-Key = operation_id; GET-верификация у провайдера — до TX-2 (вне транзакции), с таймаутом [NEW: 10 c, AbortController — устраняет зависание, найденное аудитом].
- **Сохраняются:** публичные маршруты `/pay/[token]`, `/api/billing/claim`, QR; ручное подтверждение владельцем (`PATCH /api/billing/invoices/[id]`).
- **Меняются:** `/start` — не создаёт платёж напрямую: регистрирует операцию `billing.payment.initiate`, платёж создаёт воркер; повторный `/start` с тем же invoice возвращает существующий платёж (дедуп по UK provider_payment_id + статус invoice) — устраняет двойную оплату.
- **Тесты:** IMPL-BILL-01…10 (вкл. гонку параллельных доставок — теперь сериализуется inbox UK + claim; повторный /start; UNX-поведение).
- **Готовность W-8:** reconciliation с провайдером 100% на staging-периоде; двойных списаний нет (T9-аналог для платежей).

### 1.7. Вебхуки каналов — telegram/vk/avito/messenger/hooks
- **Текущее:** верификация секретами (сохранить), дедуп кольцами/пересбором Set (WP-31), запись напрямую в движок.
- **Целевое:** обработчик вебхука = TX-1w приём в `transactional_inbox` (UK `(tenant, source, external_event_id)` — durable дедуп, замена колец) → 200 → inbox-worker применяет (TB-T20/T21): channel_messages/conversations/leads + outbox (авто-ответ, `lead.created`). Poller'ы (telegram/mail/calDAV) — `integration-worker`: тот же inbox (source='telegram-poll'/'mail'/'caldav', external_event_id = update_id/UID/event uid).
- **Сохраняются:** маршруты и верификация секретов (X-Telegram-Bot-Api-Secret-Token, VK secretKey, Avito токен, messenger секрет, HMAC generic hooks); текущие схемы полезных нагрузок.
- **Меняются:** дедуп-кольца и cursors в secrets → `integration_cursors` (TC-0601); проверка «синхронно до ответа» заменяется inbox-приёмом (после COMMIT приёма ответ 200 — повторная доставка безопасна).
- **Тесты:** IMPL-INBOX-01…08, IMPL-CH-01…05.
- **Готовность W-5/W-6:** повторные доставки не создают дублей (inbox UK); бёрст 10× одного события — одна строка.

### 1.8. AI usage — `web/lib/server/ai/gateway.ts`, `billing/usage.ts`
- **Текущее:** файлы day/month plaintext; два контура квот; обходы шлюза (tgAi, mail-AI, `/api/ai/transcribe` — аудит-находка).
- **Целевое:** S-07/S-08: `ai.usage.reserve` (TX-2 short, advisory lock, INSERT usage_reservations) → COMMIT → внешний вызов LLM (вне транзакции, существующие таймауты/ретраи/fallback шлюза сохраняются) → `ai.usage.settle` (CAS + ledger charge, UK). STT — тот же цикл. Обходы устраняются: tgAi/mail-AI/transcribe переводятся на шлюз [NEW — код-изменение волн W-8]; трейсы → audit_events (или отдельная проекция — решение W-8).
- **Сохраняются:** профили провайдеров, fallback, scrubPii, retry-политики, `AIWS_*` env шлюза.
- **Меняются:** файлы `.data/ai-usage/*` — read-only после TC-0502; квоты читаются из entitlement подписки; пороги `usage.threshold` — outbox-события.
- **Тесты:** IMPL-AI-01…08 (вкл. гонку 3 параллельных резервов, overage-политика по OAD-08, expired-reserve по конфигу).
- **Готовность W-8:** двойное списание невозможно (UK ledger); доступная квота детерминирована (advisory lock).

### 1.9. События и уведомления — `web/lib/server/events/bus.ts`, `notify/*`
- **Текущее:** колокольчик (снимок), SMTP/webhook fire-and-forget at-most-once; workflow-правила синхронно в эмиттере.
- **Целевое:** все внешние доставки — `transactional_outbox` (запись атомарна с доменом в TX-2); outbox-worker доставляет (at-least-once, идемпотентные получатели: webhook-получатель проверяет `event_id` [NEW — добавляется в payload]); SMTP — с retry/backoff/dead-letter. Колокольчик → `notifications`/`notification_recipients` в TX-2 (гарантии membership — триггер). Workflow-правила: триггер события → outbox → workflow-worker выполняет действие как системную операцию (TB-T13, после OAD-05); `lastRunAt`-дедуп сохраняется + UK операций.
- **Сохраняются:** коды событий (18) как `event_type`; тумблеры; SMTP-настройки; HMAC-подпись исходящих вебхуков (`webhook-sign.ts`).
- **Тесты:** IMPL-OUTBOX-01…09 (атомарность, retry, dead-letter, stale worker).
- **Готовность W-5:** прерывание процесса между commit и доставкой не теряет событие (воркер доносит).

### 1.10. Фоновые задачи — `web/instrumentation.ts` (11 таймеров)
- **Текущее:** in-process таймеры, runLocks, globalThis-идемпотентность; один инстанс (F-07).
- **Целевое:** задачи делятся на: (а) поллинг каналов → `integration-worker` (курсоры в БД, N инстансов); (б) периодические проверки (due/reminders/reports/outbound/digest) → системные операции с inbox-подобным claim (по расписанию через `workflows.last_run_at`-паттерн или inbox next_attempt_at) [NEW: конкретная схема — W-9, детали в INBOX_OUTBOX_WORKER_DESIGN.md §5]; (в) reconciliation — `tx/reconciliation.ts`; (г) backup ticker — сохраняется (хостовое бэкап-окружение, вне TX-ядра). Таймеры `instrumentation.ts` гасятся флагом `AIWS_TX_WORKERS` по мере перевода соответствующих задач.
- **Сохраняются:** интервалы и конфигурация (из блоков → БД); идемпотентность тиков.
- **Меняются:** runLocks → claim-протоколы БД; memberCache/rate-limit in-process → rate-limit остаётся на nginx/middleware (per-IP не требует общего состояния) + скользящее окно ключей API — сохраняется in-process до OAD (N-инстансов требует общего счётчика — вынесено в OAD-20/нагрузку).
- **Тесты:** IMPL-WRK-01…06 (два инстанса воркеров: один claim, нет дублей; рестарт воркера: lease истёк → re-claim).

### 1.11. Файлы и blob-хранилище
- **Текущее:** вложения диалогов — blobs драйвера; GC по последнему снимку (F-03 активен, hotfix dc168b9 не в main); вложения документов — base64 в снимке; `.data/*`-файлы (WP-31…39).
- **Целевое:** `app.blobs` + таблицы-связи; публикация атомарна в TX-2; GC — `gc-worker` по v1.5.1 §16.2 (grace 7 дней, NOT EXISTS по трём таблицам-связям, advisory lock, батчи); RESTRICT — вторая линия. Файлы вне БД после миграции: `.data/master.key`+`AIWS_MASTER_KEY` (сохраняется), setup-token (сохраняется), TAC-секрет (внешний KMS/secret-manager; доставляется provisioning-процессом в память backend, без чтения из БД; §4.2 SPEC), vault секретов интеграций (сохраняется до OAD-13; в БД — только `secret_references`).
- **Сохраняются:** формат `blob:<sha256>` в API-ответах на переходный период; hydrate при чтении legacy.
- **Тесты:** IMPL-BLOB-01…03 (GC с «висячими» ссылками — regression на класс dc168b9; grace period; RESTRICT).
- **Готовность W-7:** дефект F-03 закрыт архитектурно (GC не смотрит на снимки).

---

## 2. Порядок перевода по волнам (сводка; детали — IMPLEMENTATION_ROADMAP.md)

| Волна | Подсистемы (из §1) | Миграции | Ключевой критерий готовности |
|---|---|---|---|
| W-2 | TM-каркас, TAC, пул-гигиена (§1.4 частично) | TC-0301 | TM-юниты + ACT/TM-тесты на staging |
| W-3 | Реестр+identity (§1.3, §1.4) | TC-0201, TC-0202, TC-0203, TC-0204, TC-0205 | логин/membership через БД; RLS-изоляция |
| W-4 | Пилот leads (§1.1 leads, §1.5) | TC-0401 | `crm.leads.create` e2e; идемпотентные повторы |
| W-5 | Inbox/outbox + вебхуки + часть задач (§1.7, §1.9, §1.10) | TC-0302 | повторные доставки без дублей; доставки без потерь |
| W-6 | Вертикали CRM/Comms (§1.1) | TC-0402…TC-0408, TC-0411 | сверки 100%; e2e вертикалей |
| W-7 | Blobs + поиск (§1.11, проекции) | TC-0409, TC-0410, TC-0701 | GC-регрессия; parity поиска |
| W-8 | Billing + AI (§1.6, §1.8) | TC-0501, TC-0502 (подписки — TC-0205/W-3) | платежная сверка; квотная гонка |
| W-9 | Интеграции/secrets + задачи (§1.10) | TC-0601 | cursors в БД; N-инстансов |
| W-10 | Decommission (§1.1/1.2 legacy) | TC-0801, TC-0802 | 30 дней без legacy; DROP |

## 3. Инвентаризация in-process состояний (замена при мультиинстансности)

| Состояние | Файл:строки | Замена |
|---|---|---|
| memberCache | `workspaces/index.ts:180` | чтение БД в TX-2; RLS |
| runLocks (`__aiwsRunLocks`) | `integrations.ts:42-60` | claim-протокол inbox/outbox |
| rate-limit `hits` | `lib/rate-limit.ts:10` | middleware (per-IP) сохраняется; per-key — OAD-20 |
| `__aiwsV1Rate` | `api-keys.ts:26` | OAD-20 |
| `__aiwsTgRate` | `telegram/outbound.ts:27` | сохраняется per-instance (лимиты провайдера) + идемпотентность отправки |
| search debounce/pending | `store.ts:58-89` | projection-worker (checkpoint) |
| engines Map | `store.ts:128` | чтение из БД (кэш запроса — опционально, инвалидация по версии) |
| memberCache инвалидация | отсутствует | не требуется (кэша нет) |

## 4. Риски перевода и их закрытие

| Риск | Закрытие |
|---|---|
| Регрессия API-контрактов | e2e-наборы без изменений запускаются на каждой волне (контракт неизменен) |
| Окно «чтение новое/запись старая» | Запрещено: cutover атомарный per-вертикаль; между волнами вертикаль либо вся в legacy, либо вся в TX |
| Потеря событий при переходе шины | Двойной режим запрещён; переключение шины — после inbox-приёма (события, принятые до cutover, дорабатываются старым путём) |
| Производительность RLS на объёмах | IMPL-OPS-07 нагрузочный дым до каждого production-cutover; индексы покрытий — v1.5.1 §18.2 |
| Человеческий фактор флагов | Один реестр флагов; граф зависимостей волн; CI-проверка недопустимых комбинаций [NEW] |
