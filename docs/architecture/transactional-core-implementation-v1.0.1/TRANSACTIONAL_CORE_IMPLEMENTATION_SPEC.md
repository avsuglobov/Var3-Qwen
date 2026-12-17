# TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC — Var3-Qwen Implementation Specification v1.0.1

**Статус:** проектная спецификация реализации (редакция v1.0.1 — корректирующая ревизия v1.0; перечень исправлений — `CORRECTION_CHANGELOG.md`). Не код, не миграция, не применённая схема. Реализация — только после отдельного разрешения владельца проекта (правило v1.5.1 MIGRATION_REQUIREMENTS §1).
**Архитектурная основа:** Transactional Core Physical Design v1.5.1 (ветка `audit/transactional-core-v1.5.1`, commit `7c1d93207b11e5e12555ec23d61a007701f9e8df`; SQL-контракты `txcore_schema.sql` + `txcore_security.sql` — байт-в-байт, изменению не подлежат).
**База аудита текущего приложения:** `main` @ `13a13dcdd36749b759a915612a3653843f0005db` (read-only; см. `TRANSACTION_BOUNDARY_CATALOG.md`).
**Связанные документы:** `POSTGRES_MIGRATION_PLAN.md` (миграции TC-xxxx), `APPLICATION_MIGRATION_MAP.md` (перевод подсистем), `SECURITY_IMPLEMENTATION_PLAN.md`, `BILLING_AI_USAGE_IMPLEMENTATION.md`, `INBOX_OUTBOX_WORKER_DESIGN.md`, `TESTING_AND_ACCEPTANCE_PLAN.md`, `IMPLEMENTATION_ROADMAP.md` (волны W-0…W-10), `OPEN_ARCHITECTURE_DECISIONS.md` (OAD-01…OAD-21).

Обозначение источников решений: **[PD]** — Physical Design v1.5.1 (раздел), **[CODE]** — факт текущего кода main (файл:строки), **[NEW]** — новое проектное предложение данной спецификации (не утверждено в v1.5.1; вынесено в `OPEN_ARCHITECTURE_DECISIONS.md`, если требует решения владельца).

---

## 1. Назначение и границы

### 1.1. Назначение
Спецификация определяет, как реализовать Transactional Core v1.5.1 в существующем Next.js-монолите Var3-Qwen: физическую схему PostgreSQL, доверенный контекст актора (TAC), единый Transaction Manager (TX-1/TX-2), inbox/outbox-воркеры, модель Tenant/Workspace, billing/AI usage, интеграции/secrets, blobs/проекции — с поэтапной миграцией без остановки сервиса и без dual-write.

### 1.2. Вне рамок
- Пересмотр архитектурных решений v1.5.1 (запрещён без обнаружения критического противоречия; противоречий аудитом не обнаружено).
- Микросервисное разбиение: Control Plane и Runtime остаются модулями одного приложения [PD §2.4].
- Frontend: REST-контракт `collections/*` сохраняется адаптером на переходный период [PD §19.1].

### 1.3. Принципы (наследуются [PD §1.2])
1. Единственный источник истины — PostgreSQL; кэши/индексы/проекции — производные, rebuildable.
2. Подтверждение успеха клиенту — только после подтверждённого COMMIT (никакого write-behind ACK).
3. Изоляция Tenant/Workspace принудительна на уровне БД (RLS + FORCE + составные FK), а не приложения.
4. Идентичность — только подписанный TAC; GUC не участвуют в авторизации.
5. Идемпотентность — durable (UK + request_hash + receipts), не в памяти процесса.
6. Внешние эффекты — только через transactional outbox (at-least-once + идемпотентные получатели).
7. Expand/contract: каждый шаг обратим или имеет явную точку остановки.

---

## 2. Компонентная структура backend [NEW]

Новые модули изолируются от legacy-кода; существующие файлы не переписываются целиком — переключение путей записи идёт по feature-флагам (см. `APPLICATION_MIGRATION_MAP.md`).

```
web/lib/server/tx/            # Transactional Core (новое)
  tm.ts                       # Transaction Manager: executeCommand() — TX-1/TX-2, шаги 0-14
  operation.ts                # регистрация/claim/receipt/rearm (SQL-обёртки)
  fencing.ts                  # контрольные строки, quarantine/recovery runbook API
  reconciliation.ts           # периодический проход (operations, leases)
  errors.ts                   # классификация: retryable / conflict / unknown-outcome
  context.ts                  # контекст команды: tenant/workspace/scope/principal
tac/
  issuer.ts                   # выпуск TAC-токена (HMAC-SHA256, canonical string)
  keys.ts                     # keyring в памяти: секрет доставляет provisioning-процесс (внешний защищённый источник; без чтения из БД), ротация key_id
  pool-hygiene.ts             # fn_actor_session_clear на возврат соединения в пул
workers/
  outbox-worker.ts            # claim/lease/доставка/retry/dead-letter
  inbox-worker.ts             # claim/lease/обработка входящих
  projection-worker.ts        # search_documents + checkpoints
  gc-worker.ts                # blobs GC + retention DELETE (батчи)
  integration-worker.ts       # поллинг каналов (telegram/mail/calDAV) → inbox
billing/
  quota.ts                    # reserve/settle/expire (advisory lock, математика [PD §14.2])
```

Feature-флаги (env, единый реестр): `AIWS_TX_ENABLED` (глобальный Kill-Switch — все маршруты на legacy), `AIWS_TX_ROUTES=<namespace,...>` (перечень включённых команд), `AIWS_TX_READS` (чтение из новых таблиц). Флаги управляют ТОЛЬКО выбором пути; состояние флага не влияет на данные — обратное переключение безопасно, пока не начат backfill следующей волны.

**Соединения с БД [NEW]:** два пула: `app` (роль `app_login` → `aiws_app`, max 10) и `workers` (роль `app_login`, отдельный пул 2–4 [PD §18.1]). Миграции — отдельный административный канал (`aiws_migrator` через deploy-принципал, см. `POSTGRES_MIGRATION_PLAN.md` §2). `SET ROLE` не используется; PgBouncer transaction mode допускается после IMPL-OPS-нагрузочного теста (OAD-20).

---

## 3. Database Foundation

Полный DDL-контракт — `txcore_schema.sql` (62 таблицы: 59 + 3 TAC) и `txcore_security.sql` (роли, гранты, RLS, SD-функции) v1.5.1, применяются as-is через миграции TC-0102…TC-0108. Ниже — контракт эксплуатации, а не пересказ DDL.

### 3.1. Роли и вход

| Роль | Тип | Назначение | Кто подключается |
|---|---|---|---|
| `aiws_migrator` | NOLOGIN, без членов, owner схемы `app` и всех таблиц | DDL и data-миграции под `migrator_full` (FORCE RLS сохраняется) | никто (только `SET ROLE` из админ-сессии deploy-принципала) |
| `aiws_app` | NOLOGIN | runtime DML, одна permissive-политика на таблицу, контекст только через TAC | `app_login` (пул `app` и `workers`) |
| `aiws_readonly` | NOLOGIN | платформенные каталоги + SD-агрегат `fn_analytics_usage_monthly` | `ro_login`, `bi_login` |
| `aiws_operator` | NOLOGIN | support-консоль: SELECT по гранту, UPDATE при scope read_write | `op_login`, `op2_login`, `op3_login` |
| `aiws_grant_admin` | NOLOGIN | авторизация lifecycle-функций грантов | `ga_login`, `ga2_login`, `op3_login` |
| `aiws_rls_helper` | NOLOGIN, **BYPASSRLS** (единственное обоснованное исключение) | owner 21 функций контекста: 16 SECURITY DEFINER + 5 SECURITY INVOKER; ещё 11 guard-функций принадлежат `aiws_migrator` (32 функции в `app` всего) | никто |

LOGIN-контракт (8 учётных записей, атрибуты нормализуются при каждом применении security SQL, fail-closed): `app_login`, `op_login`, `op2_login`, `op3_login` (dual-role), `ro_login`, `bi_login`, `ga_login`, `ga2_login`. Добавление нового staff-логина = изменение контракта (SECURITY_CONTRACT §1b + LR-матрица), не ручной GRANT. Периодическое применение `txcore_security.sql` по расписанию — обязательное эксплуатационное требование (drift-контроль, MIGRATION_REQUIREMENTS §2b).

### 3.2. Схема, владение, инварианты
- Схема `app`, owner `aiws_migrator`. 8 групп таблиц: A identity/tenancy (11), B transactional core (5), C бизнес-домен (19), D billing/AI (8), E integrations/secrets (6), F blobs/снимки (5), G projections (2), J TAC (3) [PD §3.1].
- Ownership-triple: каждый workspace-scoped потомок → родитель через `(tenant_id, workspace_id, parent_id)`; родители имеют `UNIQUE (tenant_id, workspace_id, id)`. Tenant-scoped — `(tenant_id, parent_id)`. Составные FK с column-list `SET NULL (<колонки>)`; append-only леджер — `RESTRICT` [PD §6.1].
- FORCE ROW LEVEL SECURITY на всех таблицах; `row_security=off` не обходится (RLS-42/43).
- Типы: `uuid` (gen_random_uuid), `timestamptz`, `xid8`, `numeric(12,2)`, `bytea(32)` для request_hash, `jsonb` только для конфигураций [PD §5].
- Партиционирование: на старте отсутствует; условия и схемы будущего ввода — [PD §18.3] (ledger HASH, audit RANGE monthly, условия по объёму/bloat).
- `max_prepared_transactions = 0` — обязательное требование окружения (миграция TC-0101 проверяет); мониторинг `pg_prepared_xacts` (0 строк; WARN при появлении, CRITICAL при возрасте > 15 мин).

### 3.3. Таймауты (обязательные, per-role `ALTER ROLE … SET` [NEW], значения [PD §7.5])

| Параметр | Значение | Область |
|---|---|---|
| `statement_timeout` | 5 s | `aiws_app` (TX-2) |
| `lock_timeout` | 2 s | `aiws_app` (TX-2) |
| `idle_in_transaction_session_timeout` | 30 s | `aiws_app` |
| TX-1 statement_timeout | 1 s | выставляется сессией TM перед TX-1 |
| `statement_timeout` воркеров | 30 s | пул workers (внешние вызовы вне TX — TX-2 воркера всё же ≤ 5 s) |

### 3.4. Migration-модель
Единственный путь DDL — `aiws_migrator`; data-backfill под `migrator_full USING(true)` без отключения FORCE RLS; runtime не может выполнить DDL (MIGRATION-01…05). Порядок миграций — `POSTGRES_MIGRATION_PLAN.md`.

---

## 4. Trusted Actor Context (TAC)

Полный контракт — v1.5.1 §13.2, SECURITY_CONTRACT §2, MIGRATION_REQUIREMENTS §2–§4. Здесь — реализационные решения backend.

### 4.1. Механизм (без изменений контракта)
1. После аутентификации пользователя (текущий механизм сессий сохраняется до решения OAD-02) backend на КАЖДЫЙ запрос формирует payload `(key_id, nonce, until, actor_id, tenant_id, workspace_id, scope)` и подписывает каноническую строку `key_id|nonce|<unix-epoch until>|actor|tenant|workspace|scope` HMAC-SHA256 (hex) — побайтово идентично `app.fn_actor_establish`.
2. `nonce` — случайный 128-bit hex, одноразовый (одноразовость проверяет БД через `actor_context_nonces`).
3. `until = now + TTL`, TTL ≤ `max_ttl_seconds` ключа; стартовое значение 120 c (рекомендация v1.5.1 60–120 c [MIGRATION_REQUIREMENTS §2.2]).
4. TX-2 шаг 6: `SELECT app.fn_actor_establish($1…$8)` — до первого обращения к данным. Ошибка 42501 НЕ ретраится с тем же nonce; логируется как security-событие.
5. На возврате соединения в пул — `app.fn_actor_session_clear()` (обязательная гигиена; ACT-13). Реализация [NEW]: обёртка пула `tac/pool-hygiene.ts` перехватывает release() и выполняет clear в том же соединении.
6. GUC `app.actor_id`/`app.tenant_id`/`app.workspace_id`/`app.ws_scope`/`app.operator_id` — инертны; в коде TX-модуля не устанавливаются и не читаются (ACT-06/08, SPOOF-01/02).

### 4.2. Ключи и единая модель получения секрета (унифицировано v1.0.1, P0-2)

**Факты контракта v1.5.1 (не изменяются):** `actor_context_keys(key_id, secret bytea ≥ 32, max_ttl_seconds, enabled, retired_at)`; секрет хранится в таблице, потому что `fn_actor_establish` проверяет HMAC на стороне БД; «secret … is NOT readable by any runtime role (no SELECT grants; only the SECURITY DEFINER functions of aiws_rls_helper touch these tables)» (schema, группа J); секрет генерируется при провижининге из KMS/secret-источника (MIGRATION_REQUIREMENTS §2.1), не логируется и не попадает в дампы (§2.4); `max_ttl_seconds` ≤ 300, рекомендуется 60–120 (§2.2); целевая асимметрия — §4 (MR): приватный ключ только в backend/KMS, в БД — публичный.

**Единая модель получения (единственная для v1.0.1; заменяет два противоречивых варианта v1.0 — чтение секрета из БД административной сессией backend'а и «KMS/env» без определённого провижининга):**
1. Секрет создаётся и мастерится во внешнем защищённом источнике — KMS/secret-manager либо эквивалентном защищённом механизме; НЕ в конфигах репозитория.
2. Доверенный provisioning/deployment-процесс (deploy-принципал; **НЕ Next.js runtime**) при развёртывании: (а) выполняет контрактный INSERT строки ключа в `app.actor_context_keys` (schema группа J; MR §2.1) — БД нужна копия секрета для проверки подписи; (б) доставляет тот же секрет процессу backend как deployment-secret (инъекция при старте).
3. Backend (`tac/keys.ts`) держит секрет ТОЛЬКО в памяти (keyring: key_id → secret), перечитывает при деплое/ротации; **НИКОГДА не читает секрет из БД** — в приложении нет административных DB-сессий; runtime-роли секрета не видят (ACT-14, LR-12). Административные полномочия (включая провижининг и ротацию ключей) находятся ВНЕ Next.js runtime.
4. PostgreSQL в переходной HMAC-схеме хранит секрет только внутри `actor_context_keys` под deny-all грантами (контрактное требование проверяемости подписи); runtime-login'ы не имеют доступа к секрету, равно как SUPERUSER/BYPASSRLS/CREATEROLE. Буквальное «в БД — только публичные метаданные ключей» достигается в целевой асимметричной схеме (§4.5): приватный ключ — только в KMS, в БД — публичный ключ.
5. Ротация (MR §2.3): новый секрет в KMS → provisioning INSERT новой строки `key_id` (enabled) → деплой секрета в backend → после дренажа контекстов (≤ max_ttl) старая строка `retired_at` (nonce-история сохраняется); ≥ 90 дней и немедленно при подозрении компрометации. Ротация не создаёт двусмысленности: `key_id` в payload однозначно выбирает ключ; retired/unknown `key_id` — отказ (ACT-05).
6. Восстановление/аварийная ротация — runbook `SECURITY_IMPLEMENTATION_PLAN.md` §2.3.

**Гигиена deployment-секрета (env НЕ считается безопасным по умолчанию):** источник — secret manager либо файл с правами 0600, доступный только сервис-аккаунту процесса; секрет обязан отсутствовать в: логах приложения (stdout/stderr), core-дамперах (отключены/отфильтрованы), crash-репортах, диагностических endpoint'ах (запрещено выводить env/секреты; диагностика — за операторской аутентификацией), pg_dump-выгрузках, репозитории и CI-логах.
- Запрещено: логировать секрет/токены, включать в дампы, кэшировать TAC-токены между запросами, читать `actor_context_keys` из runtime-сессий, выполнять провижининг/ротацию ключей из приложения.
- Утверждение переходного варианта источника (KMS-провайдер vs защищённый deployment-secret) и план перехода к асимметрии — OAD-04 (Blocker, гейт W-2/TC-0301).

### 4.3. Replay, TTL, привязка
Защита обеспечивается БД: одноразовый nonce (ACT-02), TTL ≤ max_ttl (ACT-03/04), неизвестный/retired ключ — отказ (ACT-05), привязка строки `actor_sessions` к `(backend_pid, pg_postmaster_start_time())` — перезапуск сервера инвалидирует все контексты; RLS `actor_sessions_self`; прямая запись в TAC-таблицы запрещена (ACT-15). Остаточный риск PID-reuse закрывается дисциплиной пула: clear-on-return + короткий TTL [PD §13.2, THREAT_MODEL §4.3].

### 4.4. Operator identity
Операторский контекст — `app.fn_operator_establish(tenant, workspace, scope)` под привязкой `operator_accounts.db_principal ↔ session_user` (ACT-16…18). Backend НЕ подписывает операторские контексты. Разделение actor identity (TAC, end-user) и operator identity (DB-привязка) — строгое; операторские сессии используют отдельный пул с LOGIN `op_login`/`op2_login`/`op3_login` [NEW].

### 4.5. Целевая асимметричная схема
Производственная цель — Ed25519/RSA (приватный ключ только в KMS, в БД публичный) — отдельная миграция + обновление ACT-тестов (MIGRATION_REQUIREMENTS §4). В реализации — переходный HMAC-SHA256 по единой модели §4.2; асимметричный перевод не блокирует волны, однако ПЕРЕХОДНЫЙ источник секрета — предмет OAD-04 (Blocker, гейт W-2).

---

## 5. Transaction Manager (Unit of Work)

Контракт — [PD §7]. Ниже — точный исполняемый протокол модуля `tx/tm.ts`.

### 5.1. Двухтранзакционная модель
- **TX-1 «register»** (≤ 1 s): durable-регистрация намерения; INSERT ONLY.
- **TX-2 «execute»** (statement_timeout 5 s, lock_timeout 2 s, READ COMMITTED): fencing, авторизация, claim, домен, audit, outbox, receipt.

### 5.2. Алгоритм `executeCommand(cmd)` [PD §7.2, дословно шаги]

```text
Шаг 0.  Аутентификация principal (сессия/API-key — вне БД) [CODE: текущий guardApi/guardV1].
Шаг 1.  Контекст tenant/workspace вычисляется сервером из сессии/ключа/маршрута;
        ID из payload не доверяются.
Шаг 2.  request_hash = sha256(canonicalJSON(payload));
        idempotency_key = клиентский заголовок Idempotency-Key ЛИБО серверное правило
        namespace (например, webhook: `source:external_event_id`) [PD §11.1].

TX-1:   BEGIN; SET LOCAL statement_timeout='1s';
        INSERT INTO app.operations (tenant_id, workspace_id, command_namespace,
                 idempotency_key, request_hash)
        VALUES (…) 
        -- tenant-команда:
        ON CONFLICT (tenant_id, command_namespace, idempotency_key)
             WHERE tenant_id IS NOT NULL DO NOTHING
        RETURNING operation_id, status;
        -- системная команда (tenant_id NULL): ON CONFLICT (command_namespace,
        -- idempotency_key) WHERE tenant_id IS NULL DO NOTHING.
        3a. вставка удалась → status='registered'.
        3b. конфликт → SELECT существующей строки:
            · request_hash отличается → 409 Conflict (IDEMPOTENCY-02). КОНЕЦ —
              проверяется ПЕРВОЙ, независимо от статуса.
            · request_hash совпадает, status='committed' → SELECT из
              app.operation_receipts → вернуть сохранённый результат (200 replay). КОНЕЦ.
            · request_hash совпадает, status='registered' → продолжить с шага 4
              (тот же operation_id; claim по контракту — только из registered).
            · request_hash совпадает, status IN ('failed','expired') →
              bounded re-arm АТОМАРНО в этой же TX-1 (§5.2.1):
              UPDATE app.operations SET status='registered'
               WHERE operation_id=$1 AND status IN ('failed','expired')
                 AND attempt_count < 10;
              rowCount=1 → шаг 4; rowCount=0 → повторный SELECT строки:
              registered (конкурирующий retry выиграл гонку) → шаг 4;
              executing/строка заблокирована живой TX-2 → 409 busy / retry-after;
              failed/expired при attempt_count ≥ 10 → операция окончательно
              разрешена: 410 Gone (новая попытка — только новый idempotency key).
            · строка заблокирована живой TX-2 (lock_timeout) → 409 busy / retry-after.
        COMMIT TX-1.

Шаг 4.  Прикладная валидация payload (zod) — вне БД.

TX-2:   BEGIN; SET LOCAL statement_timeout='5s', lock_timeout='2s';
Шаг 6.  SELECT app.fn_actor_establish(key_id, nonce, until, actor, tenant,
            workspace, scope, signature);   -- TAC; для воркеров — системный контекст
        (системные операции — см. §5.6).
Шаг 7.  Fencing: SELECT generation, status FROM app.workspace_control
            WHERE workspace_id=$1 FOR SHARE;         -- tenant-операции: tenant_control
        проверка status='active' (и ожидаемой generation, если протокол команды её
        передаёт). Порядок блокировок: tenant_control → workspace_control → operations →
        доменные строки. Нарушение → ROLLBACK → 409/503.
Шаг 8.  Авторизация: durable membership + роль + entitlement (в этой же TX).
Шаг 9.  Claim: UPDATE app.operations SET status='executing', last_attempt_at=now(),
            attempt_count=attempt_count+1
         WHERE operation_id=$1 AND status='registered';
        rowCount=0 → ROLLBACK → повторить шаг 3b (результат зафиксирован либо
        операция на reconciliation). Единственная точка инкремента attempt_count.
Шаг 10. Доменные изменения (INSERT/UPDATE/DELETE по таблицам группы C/D/E/F).
Шаг 11. INSERT INTO app.audit_events (…);
        INSERT INTO app.transactional_outbox (event_type, payload, …) для каждого
        внешнего эффекта; created_in_operation = operation_id.
Шаг 12. INSERT INTO app.operation_receipts (operation_id, tenant_id, workspace_id,
            command_namespace, idempotency_key, request_hash, result_code,
            result_payload, committed_xid = pg_current_xact_id());
        UPDATE app.operations SET status='committed', committed_at=now()
         WHERE operation_id=$1;               -- переход executing→committed
Шаг 13. COMMIT.
Шаг 14. Ответ клиенту из receipt (подтверждённый результат). Выброс outbox-воркером
        — асинхронно после commit.
```

**Ошибки:** бизнес-ошибка в шагах 8–12 → ROLLBACK (durable-статус остаётся `registered`; `executing` не долговечен); клиенту 4xx/5xx; повтор с тем же key безопасен. Потеря соединения на шаге 13 → Unknown COMMIT (§5.4). Ошибка до COMMIT TX-1 (включая re-arm) → операция не изменена, повторить TX-1.

### 5.2.1. Машина состояний `operations` (контракт v1.5.1; приведено v1.0.1, P0-3)

Статусы (CHECK в schema): `registered`, `executing`, `committed`, `failed`, `expired`. `executing` существует ТОЛЬКО внутри TX-2 (записывается claim-UPDATE и откатывается вместе с транзакцией); долговечные статусы — registered/committed/failed/expired. Полная таблица разрешённых переходов (всё прочее — 23514 от `fn_guard_operation_transition` / `fn_guard_committed_operation`):

| Переход | Инициатор | Условия | attempt_count | Аудит |
|---|---|---|---|---|
| registered → executing | TX-2 шаг 9 (claim) | условный UPDATE `WHERE status='registered'`; ЕДИНСТВЕННЫЙ оператор инкремента | ровно +1 | — |
| executing → committed | та же TX-2, шаг 12, атомарно с INSERT receipt | CHECK `committed ⟺ committed_at` | без изменения | receipt |
| executing → registered | НЕ переход: ROLLBACK TX-2 восстанавливает долговечное значение | — | — | — |
| registered → failed | reconciliation | попытки исчерпаны (`attempt_count ≥ max_attempts`) ИЛИ возраст > retention, после `FOR UPDATE` | без изменения | audit (system actor) |
| registered → expired | reconciliation | возраст > command_timeout, команда не подлежит немедленному повтору, после `FOR UPDATE` | без изменения | audit (system actor) |
| failed/expired → registered | повтор клиента (TX-1 шаг 3b) либо оператор | bounded re-arm: `attempt_count < max_attempts (10)`; атомарный условный UPDATE; конкурирующие retry сериализуются строчной блокировкой | без изменения | audit (rearm) |
| failed/expired → failed | reconciliation | только метаданные (resolved_at) | без изменения | audit (system actor) |
| committed → * | ЗАПРЕЩЕНО | `committed` терминален и неизменяем; исправления — НОВЫЕ операции | — | попытка → 23514 |

Обязательные правила: (1) один реальный execution attempt увеличивает attempt_count ровно на 1 (только claim); (2) повтор с тем же key и тем же request_hash не создаёт вторую операцию (UK TX-1); (3) тот же key с другим request_hash → 409; (4) re-arm атомарен (внутри TX-1; строчная блокировка); (5) два конкурирующих retry не могут одновременно получить право исполнения (проигравший — busy либо replay); (6) worker, потерявший fencing generation, не завершает операцию (§5.7: FOR SHARE контрольной строки блокирует quarantine до завершения in-flight TX-2 ≤ 7 c; после commit quarantine новые TX-2 не стартуют, статус control-строки ≠ active отклоняет claim-подготовку); (7) `committed` неизменяем; (8) Unknown COMMIT не считается ни rollback, ни успехом без reconciliation (§5.4); (9) `expired` не означает автоматически, что бизнес-операция не была выполнена — эффект мог быть создан повторной попыткой с другим key; статус устанавливает только reconciliation по доказательствам (receipt/домен).

Матрица повторов по источнику сбоя:
- известный rollback TX-2 → статус `registered` → claim тем же key;
- известный `failed` → bounded re-arm (попытки < 10) → claim; попытки ≥ 10 → 410, новая операция с новым key;
- истечение lease воркера inbox/outbox → строка воркера re-claim'ится; связанная операция (если регистрировалась) — `registered` → claim тем же key;
- потеря worker (SIGKILL) → TX-2 откатилась → `registered` → claim тем же key (или reconciliation);
- Unknown COMMIT → §5.4: receipt есть → replay; `FOR UPDATE` + `registered` + неизменный attempt_count → выполнение; слепой повтор с новым key ЗАПРЕЩЁН;
- восстановление после quarantine → generation+1; `registered`-операции доступны к claim после перевода control-строки в `active`.

### 5.3. Reconciliation [PD §9.6; приведено v1.0.1]
Джоба `tx/reconciliation.ts`, каждые 30 c (конфигурируемо): выборка `status IN ('registered','expired','failed') AND registered_at < now() - command_timeout ORDER BY registered_at LIMIT 50` (индекс `operations_reconciliation_idx` контракта покрывает ровно эти три статуса); для каждой — отдельная TX с `lock_timeout='5s'`: `SELECT … FOR UPDATE` (получение блокировки = доказательство завершения живой TX-2 [PD §9.3]); повторное чтение после блокировки:
- `committed` → resolved_at (если NULL);
- `registered`, attempt_count < max_attempts (10) → оставить (клиент может повторить; resolved_at=NULL);
- `registered`, attempt_count ≥ 10 ИЛИ возраст > retention → `failed` + resolved_at + audit (system actor);
- `registered`, возраст > command_timeout и команда не подлежит немедленному повтору → `expired` + resolved_at + audit (system actor) [переход «registration aged out» таблицы переходов];
- `failed`/`expired` → только метаданные (resolved_at; переход failed/expired → failed) + audit.
Блокировка не получена → пропустить до следующего прохода. `expired` НЕ трактуется автоматически как «бизнес-эффекта нет» (§5.2.1, правило 9). Сверка receipt↔operations — CRITICAL-алерт при расхождении (теоретически невозможно: обе записи в одной TX-2).

### 5.4. Unknown COMMIT [PD §9]
- Доказательство COMMIT — строка `operation_receipts` (MVCC); доказательство НЕ-COMMIT — `FOR UPDATE` + `registered` + неизменный attempt_count.
- `pg_xact_status(xid8)` — только диагностика (мониторинг), не механизм решения.
- Повтор клиента с тем же key: committed → replay receipt (без мутации); registered → claim и выполнение. Ровно один бизнес-эффект в обоих исходах (UNX-01…10).
- Клиенту при обрыве — 503 + retry-same-key (не новый ключ).

### 5.5. Идемпотентность и матрица повторов [PD §11.2]

| Повтор | Результат |
|---|---|
| тот же key + hash, committed | 200 + сохранённый result_payload |
| тот же key + hash, registered | возобновление: claim (attempt_count+1 — единственная точка инкремента) |
| тот же key + hash, failed/expired | bounded re-arm (атомарно, attempt_count < 10) → claim; при attempt_count ≥ 10 → 410 (новая попытка — новый key) |
| тот же key, другой hash | 409 Conflict |
| параллельные, тот же key | claim-UPDATE сериализует; проигравший — 409 busy либо replay после commit |
| повторный webhook | inbox UK → 200 без применения |
| повторный settlement | reservations CAS → прежний итог |

### 5.6. Системные операции (scheduler/воркеры)
Системные операции — строки `operations` с `tenant_id IS NULL` (CHECK scope-pair: tenant и workspace оба NULL) и отдельный partial UK `(command_namespace, idempotency_key) WHERE tenant_id IS NULL`. Регистрация и выполнение — из пула `workers` под `app_login`.

Доступ `aiws_app` к null-tenant строкам в утверждённом security SQL отсутствует (политик для tenant IS NULL нет → fail closed). Physical Design v1.5.1 §5.B прямо предусматривает: policy null-tenant `tenant_id IS NULL AND current_setting('app.system_op', true)='1'` — «добавляется в реализационной фазе; см. Q-05». Это единственное место, где GUC допускается контрактом, и только для системных строк: клиентские данные (tenant_id NOT NULL) остаются исключительно под TAC-RLS, `app.system_op` на них не влияет.

До принятия решения OAD-05 (роль `aiws_worker` и точная форма системного контекста — Q-05) системные операции в runtime НЕ включаются: scheduler-команды продолжают работать по legacy-пути. Включение системных TX-операций — часть волны W-5 и требует: (а) решения OAD-05; (б) расширения security SQL новой политикой в отдельной миграции TC-xxxx с обновлением группы тестов RLS/LR; (в) security review. Само расширение санкционировано дизайн-документом v1.5.1 (реализационная фаза), поэтому не является изменением утверждённого контракта, но подлежит явной верификации REPEAT-набором после применения.

### 5.7. Fencing [PD §10]
Контрольные строки `tenant_control`/`workspace_control` (`status` active/degraded/unknown/quarantined/recovering + монотонный `generation` ≥ 1). Каждая TX-2 записи — `FOR SHARE` + `status='active'`. Quarantine: `FOR UPDATE`, `generation+1`, обязательная строка `recovery_log`. Гарантия: новые TX-2 не стартуют после commit quarantine; in-flight завершаются в пределах statement+lock timeout (≤ 7 s); немедленная остановка — `pg_terminate_backend` (аварийная мера оператора, протокол §5.4 корректно разбирает исходы). Runbook — `ROLLBACK_AND_RECOVERY_PLAN.md` §4.

### 5.8. Порядок блокировок (глобальный, против deadlock) [PD §14.3]
1. `pg_advisory_xact_lock(hashtextextended('quota:'||tenant_id, 0))` — только billing-операции;
2. `tenant_control` FOR SHARE/UPDATE; 3. `workspace_control` FOR SHARE/UPDATE; 4. строка `operations` (claim); 5. доменные строки в порядке PK. На 40P01 — один retry TX-2, затем отказ.

---

## 6. Transactional Inbox / Outbox (кратко; полностью — INBOX_OUTBOX_WORKER_DESIGN.md)

- Атомарная запись outbox в TX-2 (шаг 11) — событие существует ⟺ операция committed (OUTBOX-01/02).
- Claim-протокол: `FOR UPDATE SKIP LOCKED`, `claim_token uuid`, `lease_until = now()+30 s`, `attempts++`; результат — условный UPDATE по токену (rowCount=0 → результат отброшен, устаревший воркер не перезаписывает чужой — T8c/d, UNX-08).
- Retry/backoff: `next_attempt_at` (экспоненциально, потолок 15 мин); dead-letter после `max_attempts` (outbox: колонка, дефолт 20; inbox: 10 [NEW, согласовано с max attempt_count операций]); мониторинг глубины/возраста/dead.
- Inbox: UK `(tenant_id, source, external_event_id)` — durable дедуп вебхуков (замена кольцевых буферов WP-31); TX-1w отвечает 2xx только после COMMIT приёма.
- Порядок событий: глобальный порядок не гарантируется и не требуется (at-least-once, идемпотентные обработчики); per-aggregate порядок обеспечивается UK-дедупами получателей.

---

## 7. Tenant / Workspace изоляция

### 7.1. Жизненный цикл (сценарии S-09/S-10/S-11 + RLS-контракт §13.3)
- **Создание Tenant [NEW]:** операция `tenants.create` (platform admin, системный контур): `tenants` + `tenant_control` (generation=1) + первую `tenant_memberships` (tenant_admin) создателя — одна TX-2. Slug UK.
- **Создание Workspace (S-11):** TCS FOR UPDATE → проверка entitlement `workspaces.max` → INSERT `workspaces` + `workspace_control` (generation=1) + `workspace_memberships` (creator, role admin) + audit + outbox `workspace.created`. Заменяет WP-25/26.
- **Приглашение (S-09):** TCS → лимит `users.active.max` → INSERT `users` (если новый; существующий — по UK `users_login_lower_uk`) + `tenant_memberships` (status='invited', invited_by) → outbox приглашения (email). Доступ только после accept (status='active').
- **Смена ролей:** UPDATE `tenant_memberships`/`workspace_memberships` роли — только manager+ (триггер `tenant_memberships_guard`, RLS-44: viewer не повышает сам себя); эскалация self-role запрещена.
- **Отзыв/удаление (S-10):** TCS FOR UPDATE → `tenant_memberships.status='suspended'` (не физическое удаление); `workspace_memberships` удаляются FK CASCADE; attribution-колонки (assignee/author) — SET NULL-семантика; outbox `user.removed` инвалидирует сессии. Физическое удаление `users` — отдельная privacy-операция (OAD-11/Q-07).
- **Accept invite:** приглашённый завершает только собственный invite (self + status='invited' → 'active').
- **Cross-tenant prevention:** структурно — составные FK `(workspace_id, tenant_id) → workspaces` (FK-11/12) и ownership-triple; RLS — единая политика `tenant_workspace_app` (tenant AND workspace проверки по durable memberships); операторский контур — `fn_support_grant_allows` (tenant-wide ⇔ tenant-wide грант; workspace-грант не открывает tenant-wide строки — SCOPE-01…11, RLS-NULL-01…04).
- **Operator access:** только через `support_grants` (issued→approved→revoked; dual control: issuer ≠ approver ≠ beneficiary; CHECK + функции `fn_issue/approve/revoke_support_grant`, EXECUTE только `aiws_grant_admin`; FOR UPDATE против гонок approve/revoke — SGR-15). Грант: reason 4–1000, `expires_at > granted_at`, отзыв терминален. Аудит `support_grant.issued/approved/revoked`.
- **Dual control:** подтверждение гранта вторым оператором обязательно; самовыдача запрещена (SGR-13/14).
- **Аудит:** все lifecycle-операции — `audit_events` в TX-2.

### 7.2. Миграция текущей модели (переработано v1.0.1, P1-5)

**Целевая логическая модель (инвариант, не зависит от решений миграции):** Tenant — независимая клиентская компания; Workspace принадлежит ровно одному Tenant (составной FK `(id, tenant_id)`); один Tenant может содержать несколько Workspaces; пользователь глобален (`users`, UK `login_lower`) и может иметь memberships в нескольких Tenants; права и роли пользователя независимы в каждом Tenant (`tenant_memberships.role` ∈ {tenant_admin, manager, viewer}; `workspace_memberships.role` ∈ {admin, manager, viewer}); Tenant Admin управляет только своим Tenant; роли SaaS-оператора отделены от клиентских (operator_accounts/support_grants, §4.4); support-доступ — scoped, временный, отзываемый, аудируемый.

**Формальное определение compat-tenant (единственное; термин используется только в этом смысле):** compat-tenant — временный Tenant, создаваемый миграцией TC-0201 для legacy-workspace, реальная клиентская принадлежность которого не установлена или неоднозначна. Обладает полной изоляцией и биллинг-привязкой, как любой Tenant; НЕ является целевым состоянием и подлежит ручной reconciliation по процедуре ниже. Правило имён compat-tenants утверждается в OAD-01.

**Слои переноса (не смешиваются):**
1. Целевая модель — фиксирована выше.
2. Временная compatibility mapping: TC-0201 фиксирует соответствия в `migration.legacy_workspace_map (legacy_ws_id → tenant_id, workspace_id, is_compat)`; карта — вход ручной reconciliation и приёмки W-3.
3. Правила определения реальной клиентской компании: подготовительный read-only анализ (W-3) группирует legacy-workspaces по признакам владельца (учётные записи админов/владельца, платёжная история и реквизиты, домены email, пересечение участников); результат — ПРОЕКТ карты workspace→tenant, в котором нескольким workspace одной компании соответствует один Tenant. Автоматических решений нет: карту утверждает владелец (OAD-01, Blocker).
4. Мульти-workspace компании: переносятся в ОДИН Tenant с несколькими Workspaces (TC-0201); memberships — tenant_memberships + workspace_memberships каждого workspace (TC-0203).
5. Конфликтные/неоднозначные данные (несколько кандидатов-компаний, аномальный/пустой реестр, default-workspace) → compat-tenant с пометкой в карте. Автоматическое превращение каждого Workspace в отдельный Tenant БЕЗ утверждённой карты ЗАПРЕЩЕНО.
6. Ручная reconciliation: оператор (`ga_login`) переводит compat-tenant в целевое состояние отдельной операцией с audit; перенос workspace между Tenant — операция будущего дизайна (не в объёме v1.0.1); неразрешимые случаи остаются в OAD-01 (Blocker) до решения владельца.

Роли переносятся TC-0203: admin → `tenant_admin` (tenant) + `admin` (workspace); manager/viewer — аналогично. Сессии — OAD-02; судьба default-workspace — OAD-01.

---

## 8. Billing и AI usage (кратко; полностью — BILLING_AI_USAGE_IMPLEMENTATION.md)

- Каталог `plans` → `plan_versions` (entitlements jsonb, UK (plan_id, version)) — переносится TC-0204 (seed, содержимое утверждает владелец — OAD-03); подписки `subscriptions` (partial UK — одна активная на tenant) — инициализация TC-0205 в фазе 02/W-3 (entitlement-проверки операций `tenants.*`/`identity.member.*` требуют живых подписок); смена тарифа — S-06 в одной TX-2 (старая → cancelled, новая → active).
- Квота: `available = L − settled_used − active_reserved`; reserve/settle — короткие TX-2 под `pg_advisory_xact_lock('quota:'||tenant_id)`; reserve разрешён ⟺ available ≥ tokens (T9: 2 из 3 параллельных резервов при L=1000).
- `usage_reservations` (UK ai_operation_id; CAS settle `WHERE status='reserved'`) + `ai_usage_ledger` append-only (direction charge|correction; UK (ai_operation_id, direction, source_operation_id)) — защита от двойного списания структурная.
- AI-вызов провайдера — ВСЕГДА вне DB-транзакции: TX-2 reserve → COMMIT → внешний вызов → TX-2 settle. Неопределённый исход после таймаута — консервативный charge = reserved (источник reconciliation); поздний фактический результат — корректирующая запись.
- Платежи: ЮKassa через transactional_inbox (source='yookassa'); TX-1w приём → TX-2 применение (payment_operations UK (provider, provider_payment_id), invoice state machine, invoice_status_history, audit, outbox); повторный GET-верификация у провайдера ДО TX-2 (внешний вызов вне транзакции); Idempotence-Key = operation_id при создании платежа (S-05 — через outbox-воркера).
- Overage-политика — OAD-08; политика истёкших резервов `on_expired_reserve: release|charge` — конфиг (v1.5.1 §14.4).

## 9. Integrations и secrets (кратко; полностью — SECURITY_IMPLEMENTATION_PLAN.md §6 + APPLICATION_MIGRATION_MAP.md)

- Платформенный каталог `integration_catalog`/`integration_versions` (control-plane); Tenant подключает только каталогизированное (`tenant_integrations`, UK (tenant_id, integration_id)).
- `secret_references.external_ref` — ссылка на существующий AES-256-GCM vault (`web/lib/server/secrets.ts`) на переходный период; plaintext-credentials в БД не хранятся никогда (колонок для них нет). Целевое KMS — OAD-13.
- `integration_cursors` (PK (tenant_integration_id, cursor_kind)) — durable курсоры поллинга вместо secrets-блоков; `public_routes` (PK (route_kind, route_id)) — реестр публичных маршрутов вместо `aiws-route:*` kv-ключей.
- Ротация секретов: `secret_references.rotated_at/key_version`; отключение интеграции — S-12; воркеры проверяют статус подключения в TX записи.
- Допустимость версий/тарифов: подключение интеграции проверяет catalog-версию и entitlement тарифа в TX-2.

## 10. Snapshots, blobs, projections

- **Переходная стратегия JSONB:** снимок `aiws-db-v2` сохраняется read-only в `workspace_snapshots` (+ `snapshot_blob_refs`) после backfill (TC-0410) — источник для сверки; запись в legacy после cutover волны запрещена флагом; таблицы удаляются TC-0802.
- **Blobs:** `blobs` (UK (workspace_id, sha256), CHECK db_bytea ⟺ content XOR external_ref, `gc_after` grace period 7 дней) + `message_attachments`/`document_attachments` (PK (owner_id, blob_id), составные FK, ON DELETE RESTRICT от blob). Публикация blob + первая ссылка — атомарно в TX-2; внешняя загрузка — outbox (at-least-once).
- **GC без refcount (урок dc168b9, F-03):** DELETE только при `gc_after < now()` AND NOT EXISTS (message_attachments | document_attachments | snapshot_blob_refs); advisory-lock GC; батчи; RESTRICT — вторая линия. Заменяет WP-23.
- **Проекции:** `search_documents` (tsvector 'russian' GIN, UK (workspace_id, doc_key)) — асинхронное обновление projection-воркером из outbox-событий; `projection_checkpoints` (UK (projection_name, scope_type, scope_id), sentinel scope_id='0'); идемпотентный UPSERT; rebuild из авторитетных таблиц (существующий паттерн replaceAll сохраняется как rebuild-процедура). Проекции НЕ источник истины: сбой воркера = отставание поиска, не потеря данных.
- Поисковый индекс и кэш никогда не становятся источником истины: мониторинг лага checkpoint; alert при отставании > 5 мин.

---

## 11. Продуктовый фундамент (архитектурные требования; введено v1.0.1)

Раздел фиксирует требования к фундаменту долгосрочных продуктовых возможностей Var3-Qwen (тарифная кастомизация, визуальный конструктор, открытый API/расширения, marketplace). Это ТРЕБОВАНИЯ и зависимости, а не физическая модель: новые production-таблицы и миграции в v1.0.1 НЕ вводятся; окончательная физическая модель каждой возможности — отдельный design review (OAD-21).

### 11.1. Тарифная кастомизация
Шесть независимых понятий, которые не смешиваются: (1) план/тариф — `plans`/`plan_versions` (versioned; UK (plan_id, version); статус draft/published/retired); (2) entitlement — ключ-значение версии плана (`ai.period_tokens`, `workspaces.max`, `users.active.max`, `leads.max`, `integrations.max` + будущие ключи); (3) usage limit — действующее значение лимита tenant'а = entitlement активной подписки (per-tenant overrides — будущего дизайна); (4) usage ledger — фактическое потребление (`ai_usage_ledger`, append-only); (5) фактическое потребление — только ledger/резервы, не «счётчики в памяти»; (6) право доступа — проверяется в TX-2 по активной подписке/entitlement, независимо от объёма потребления. Требования: versioned-тарифы (изменение тарифа = новая `plan_version`; подписки остаются на своей версии до перехода); смена тарифа без потери данных (S-06: старая → cancelled, новая → active в одной TX-2; ledger не переносится и не теряется); audit изменений тарифа и подписок; разрешённые модули, доступность API, уровни кастомизации, ограничения расширений/скриптов — entitlement-ключи будущих версий плана; feature flags платформы управляют видимостью ПО, но НЕ заменяют entitlement-проверки в TX-2. Каталог — TC-0204 (содержимое — OAD-03).

### 11.2. Визуальный конструктор (будущие сущности)
Контракты, которые ядро обязано сохранить: tenant-specific configurations (изоляция по tenant_id, составные FK, RLS); versioned configurations (draft/published; опубликованная версия иммутабельна); publication/draft lifecycle (публикация — операция TX-2 с audit); валидация перед публикацией (отдельный шаг до транзакции публикации); rollback опубликованной конфигурации (переход на предыдущую версию — новая операция, не edit); permission checks (draft — manager+; публикация — admin+/tenant_admin); audit всех переходов; tenant isolation сквозная. Реализация конструктора вне объёма v1.0.1 (зависимость — OAD-21).

### 11.3. API и расширения
Архитектурная готовность: tenant API keys (платформенная сущность; scoped permissions — разрешения ключа ≤ ролей владельца; аудит выпуска/отзыва; ключ привязан к tenant+workspace и не пересекает границы); API versioning (версионированные пространства имён команд; сосуществование версий на переходный период); rate limits (per-key счётчики с учётом мультиинстансности — OAD-20); extension manifests (декларативное описание модуля: id, версия, требуемые разрешения, совместимость с версиями платформы); module versions + compatibility rules (матрица совместимости — атрибут каталога); approval lifecycle (draft → review → published → revoked; каждый переход — audit); secret isolation (секреты расширений — только через `secret_references`/vault, plaintext в БД исключён).

### 11.4. Marketplace (отложено)
На первом этапе допускаются только собственные модули платформы. Классы модулей (разделение обязательно): (1) доверенный platform module — выполняется в основном процессе в рамках контракта; (2) собственный tenant module — конфигурации/скрипты tenant'а в пределах entitlement и sandbox-политики; (3) сторонний developer module — БУДУЩЕЕ: произвольное исполнение стороннего кода в основном процессе приложения ЗАПРЕЩЕНО; обязательны модель изоляции/sandbox (отдельный процесс/рантайм), подписанные пакеты, версионирование, декларированные разрешения, отзыв (revocation) и аудит. Marketplace НЕ входит в первую реализацию Transactional Core и не блокирует волны W-0…W-10; физическая модель — OAD-21.

### 11.5. Границы раздела
Новых production-таблиц/миграций нет. Обязательства для будущего design review (OAD-21): совместимость с RLS-моделью (изоляция tenant), операции только через TX-1/TX-2, entitlement-проверки в TX-2, audit lifecycle, отсутствие путей записи в обход TM. Тесты фундамента — PROD-01…08 (`TESTING_AND_ACCEPTANCE_PLAN.md` §8; план, не выполнение).

## 12. Контракты кода (TypeScript) [NEW]

```ts
// tx/tm.ts — единственная точка выполнения команд
export interface CommandSpec<P, R> {
  namespace: string;                     // "crm.leads.create" | "billing.payment.webhook" | ...
  system?: boolean;                      // tenant_id IS NULL (scheduler/воркеры)
  idempotencyKey(payload: P, ctx: Ctx): string;
  canonical(payload: P): string;         // канонизация для request_hash (стабильная: ключи отсортированы)
  authorize(ctx: Ctx, payload: P): Promise<void>;       // шаг 8 (доп. проверки поверх RLS)
  execute(tx: TxHandle, ctx: Ctx, payload: P): Promise<{ code: string; payload: R }>; // шаги 10-11
  outbox(tx: TxHandle, ctx: Ctx, result: R): Promise<OutboxEvent[]>;                  // шаг 11
}
export async function executeCommand<P, R>(spec: CommandSpec<P, R>, req: CommandRequest<P>): Promise<CommandResult<R>>;
// CommandResult: {kind:'committed', receipt} | {kind:'replay', receipt} | {kind:'conflict'} | {kind:'busy'}
```

Правила: (1) никакой код вне `tx/` не выполняет SQL-мутации к схеме `app` (lint-правило + ревью); (2) `TxHandle` не покидает TX-2 (тип не экспортируется наружу); (3) внешние вызовы запрещены внутри execute (async-хуки + ревью); (4) идемпотентный ключ обязателен для всех мутаций.

## 13. Честные границы спецификации

1. SQL-контракты v1.5.1 не выполнялись на реальных данных приложения — только на чистых тестовых БД (v1.5.1: 6×264 PASS). Перенос данных проектируется, но не проверен (IMPL-MIG-тесты обязательны).
2. Нагрузочные характеристики per-row RLS-функций, PgBouncer, 500 rps — NOT VERIFIED (v1.5.1 §18.5, R-25-impl обязательна до production-включения).
3. Асимметричная подпись TAC, KMS, auth-proxy — целевые состояния (OAD-04/OAD-13/OAD-19), не часть v1.0 реализации.
4. Модули `tx/`, `tac/`, `workers/` — проект размещения; имена файлов могут уточняться при реализации без изменения контрактов.
5. Продуктовый фундамент (§11) — требования и зависимости; физическая модель не спроектирована (OAD-21) и не входит в волны W-0…W-10.
