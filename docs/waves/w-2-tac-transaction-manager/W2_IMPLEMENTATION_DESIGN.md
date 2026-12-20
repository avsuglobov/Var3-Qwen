# W2_IMPLEMENTATION_DESIGN — Целевой дизайн W-2 (Transaction Manager + Trusted Actor Context)

**Статус:** проект реализации подэтапов W-2.1…W-2.5 (не реализация). W-2.0 завершён на проектировании; никакой код не написан.
**Историческая база аудита W-2.0:** `main` @ `d75f0f07358d8d17023f119b717233171718dca0`. **Актуальный main после принятия W-2.0:** `86271a12aaa756fb73ef56079bdacb4966baee31` (PR #65; проверен при W-2.0-CLOSE). Таблица состояния ниже описывает проверенный аудитом срез; PR #65 не менял TAC/TM SQL-контракт. Контракт — Transactional Core Physical Design v1.5.1 @ `7c1d93207b11e5e12555ec23d61a007701f9e8df` (неизменяем, применяется as-is); спецификация — Implementation Spec v1.0.1; решения — OAD-01…04 (W-0.2, PR #63).
**Принцип проектирования:** не придумывать собственную криптосхему и протоколы — только перенос утверждённого контракта в код приложения (`web/lib/server/`). Каждое решение ниже снабжено источником (файл:строка).

---

## 1. Что уже есть и что строит W-2

| Компонент | Состояние на `main` | Кто создаёт |
|---|---|---|
| SQL-контракт TAC (GROUP J: `actor_context_keys`, `actor_context_nonces`, `actor_sessions`; `fn_actor_establish`, `fn_actor_session_clear`, `fn_operator_establish`, `fn_session_*`) | **Применён** (TC-0103:397-446; TC-0108:511-676), верифицирован W-1 | — (не создаётся, не меняется) |
| SQL-контракт TM (GROUP B: `operations`, `operation_receipts`, `transactional_inbox|outbox`, `audit_events`, guard-триггеры; `tenant_control`/`workspace_control` generation) | **Применён** (TC-0102:132-151; TC-0103:20-395) | — (не создаётся, не меняется) |
| Роли, RLS (199 политик, ENABLE+FORCE ×59), таймауты SPEC §3.3 (5s/2s/30s) | **Применён** (TC-0108) | — |
| Провижининг секрета TAC (deploy-принципал, INSERT, delivery, ротация/отзыв) | **Отсутствует** | W-2.1 |
| Код TAC (issuer, keyring, pool-hygiene) | **Отсутствует** | W-2.2 |
| Код TM (tx/: tm, operation, fencing, reconciliation, errors, context; два пула) | **Отсутствует** | W-2.3 |
| CI-гейты W-2 | **Отсутствуют** (есть только W-1/W-0.1 гейты) | W-2.4 |
| Полная тестовая матрица W-2 | **Отсутствует** | W-2.2…W-2.5 |

Файлы W-2 (новые, все — в `web/lib/server/`): `tac/issuer.ts`, `tac/keys.ts`, `tac/pool-hygiene.ts`, `tac/canonical.ts` (канонизация + фикстуры), `tx/tm.ts`, `tx/operation.ts`, `tx/fencing.ts`, `tx/reconciliation.ts`, `tx/errors.ts`, `tx/context.ts`, `tx/pools.ts`, тесты `web/tests/tac-*.test.ts`, `web/tests/tx-*.test.ts`. Имена файлов — проект размещения по SPEC §2 (стр. 38–56); «имена файлов могут уточняться при реализации без изменения контрактов» (SPEC §13 п.4, стр. 406). Никакие существующие маршруты на TM/TAC не переключаются (запрет ROADMAP W-2 п.5 и задания §4.4).

---

## 2. Trusted Actor Context (TAC) — точный перенос контракта

### 2.1 Криптосхема (без изобретений)

| Параметр | Значение | Источник |
|---|---|---|
| Алгоритм | HMAC-SHA256; БД проверяет `public.hmac(convert_to(canon,'UTF8'), secret, 'sha256')` | TC-0108:558-562 |
| Каноническая строка | `key_id \| nonce \| floor(extract(epoch from until))::bigint::text \| coalesce(actor,'-') \| coalesce(tenant,'-') \| coalesce(workspace,'-') \| scope` | TC-0108:552-557 |
| Подпись | hex; сверка `v_mac IS DISTINCT FROM decode(p_signature,'hex')` | TC-0108:559-562 |
| Ключ | `actor_context_keys.secret bytea` ≥32 байт CSPRNG; `max_ttl_seconds` ≤300, стартовое значение 120. `tac-<yyyymm>-1` — пример `key_id`, не обязательный формат с env-суффиксом; уникальность `key_id` требуется в пределах БД | TC-0103:414-422; OAD-04 §6 шаг 2 |
| Nonce | 128-bit CSPRNG, одноразовый, хранится в `actor_context_nonces` (повтор → 42501) | SPEC §4.1; TC-0108:566-573 |
| TTL | `until = now + TTL`, TTL ≤ max_ttl ключа; стартовое 120 c | SPEC §4.1 (стр. 112); CORRECTION_CHANGELOG C-4 |
| Поля токена | `(key_id, nonce, until, actor_id, tenant_id, workspace_id, scope)`; `scope ∈ {tenant, workspace}`; workspace NULL ⇔ scope='tenant' | TC-0108:535-539 |
| Роль в токене | **Отсутствует** — авторизация всегда по durable memberships (RLS), повышение через подмену роли невозможно by design | THREAT_MODEL №1/№6; SECURITY_CONTRACT §2 п.6 |

Требование задания «не придумывать собственную криптографическую схему» выполняется literally: единственная свобода реализации — побайтовая идентичность канонизации в TypeScript и hex-кодирование.

### 2.2 Привязка контекста (по утверждённой спецификации)

- Установка — **вызов `SELECT app.fn_actor_establish(...)` внутри TX-2, до первого обращения к данным** (SPEC §5.2 шаг 6; дизайн v1.5.1 §7.2 шаг 6, стр. 738-744).
- Хранение контекста — строка `app.actor_sessions`, привязанная к **соединению**: `(backend_pid, pg_postmaster_start_time())`; UPSERT `ON CONFLICT (backend_pid) DO UPDATE` (TC-0108:574-587). Transaction-local GUC в утверждённом контракте **отсутствует** — GUC `app.*` инертны с v1.4 (P0-ID-1; TC-0108:476-490). Расхождение с формулировкой задания (§4.3 «transaction-local GUC») зафиксировано как D-05 — следуем спецификации.
- Инвалидация: рестарт PostgreSQL — автоматически (server_start не совпадает); TTL — `expires_at`; очистка — `app.fn_actor_session_clear()` на возврате соединения в пул (ACT-13; TC-0108:593-599).
- Отказ establish — ERRCODE **42501** (или 22023 по санити): **не ретраить с тем же nonce**, логировать security-событие, повторный establish с новым nonce на новом соединении (OAD-04 §10; SPEC §4.1 п.4).

### 2.3 Компоненты W-2.2

**`tac/keys.ts` — keyring (только в памяти).**
- Структура: `Map<key_id, {secret: Buffer, maxTtlSeconds}>`; загрузка при старте процесса из deployment-secret (V2: файл 0600 сервис-аккаунта либо инъекция оркестратора; «просто env» запрещён — OAD-04 §8); перечитывание при деплое/ротации.
- Инварианты (OAD-04 §4 п.3, SR-16): runtime **НИКОГДА** не читает секрет из БД; в приложении нет административных DB-сессий; провижининг/ротация из runtime недоступны; секрет не логируется, не попадает в дампы/CI/репозиторий (гигиена §8; TAC-09-сканирование).
- Отсутствие секрета при старте → **запуск останавливается fail-closed** (fallback отсутствует — OAD-04 §10).

**`tac/issuer.ts` — выпуск TAC на каждый запрос (SECURITY_PLAN §2.1).**
1. Аутентификация пользователя существующим механизмом (cookie-сессия/API-ключ) — до выпуска токена.
2. Проверка соответствия actor/tenant/workspace сессии сервером; идентификаторы tenant/workspace — из карт/сессии/ключа, **не из payload** (CROSS §5:97).
3. Формирование payload `(key_id, nonce=128-bit CSPRNG, until=now+TTL(≤120 c), actor, tenant, workspace, scope)`; вычисление HMAC-SHA256(hex) побайтово идентично `fn_actor_establish`.
4. Вызов `fn_actor_establish` внутри TX-2 (шаг 6 executeCommand).
Запреты: кэширование токенов между запросами; выпуск без аутентификации; логирование nonce+подписи парой (SECURITY_PLAN §2.1 п.6).

**`tac/pool-hygiene.ts` — гигиена пула (SECURITY_PLAN §2.2; ACT-13; IMPL-SEC-04).**
- Обёртка над клиентом пула: перехват `release()` → выполнение `SELECT app.fn_actor_session_clear()` **в том же соединении** до возврата в пул; при ошибке clear — соединение уничтожается (не возвращается с возможно живым контекстом).
- Пул не зависит от `DISCARD ALL`/`RESET` («в v1.4 больше ничего не значит для авторизации» — MIGRATION_REQUIREMENTS §6.3).

**`tac/canonical.ts` — канонизация + юнит-фикстуры.**
- Юнит-тест канонизации на фикстурах ACT-набора v1.5.1 (векторы `key_id|nonce|epoch|actor|tenant|ws|scope` из `run_tests.py` `_hmac_sig()` — строки 195-200; результат сверяется с ожиданиями эталона).

---

## 3. Transaction Manager (TM) — точный перенос протокола

### 3.1 executeCommand(cmd): TX-1 + TX-2 (SPEC §5.1–5.2, шаги 0–14)

**Предусловия каждого вызова:** аутентификация пройдена (шаг 0, вне БД); контекст tenant/workspace вычислен сервером из сессии/ключа/маршрута (шаг 1, идентификаторы из payload не доверяются); `request_hash = sha256(canonicalJSON(payload))` (шаг 2); `idempotency_key` — заголовок `Idempotency-Key` либо серверное правило namespace.

**TX-1 «register»** (≤1 c, `SET LOCAL statement_timeout='1s'`; SPEC §5.1 стр. 148-150):
1. `INSERT INTO app.operations (tenant_id, workspace_id, command_namespace, idempotency_key, request_hash) VALUES (...) ON CONFLICT (tenant, namespace, key) [WHERE tenant IS NOT NULL] DO NOTHING RETURNING operation_id, status`.
2. Конфликт: другой `request_hash` → **409 IDEMPOTENCY-02** (проверяется первым); committed+тот же hash → replay из `app.operation_receipts` (200); registered → к выполнению; failed/expired → bounded re-arm в той же TX-1 при `attempt_count < 10`, иначе **410**; строка заблокирована живой TX-2 → **409 busy/retry-after**.
3. `COMMIT TX-1` (durable-регистрация до бизнес-транзакции).

**TX-2 «execute»** (`statement_timeout 5 s` (ALTER ROLE, SPEC §3.3), `SET LOCAL lock_timeout='2s'`, READ COMMITTED; шаги SPEC §5.2 стр. 195-219):
- Шаг 6 — `SELECT app.fn_actor_establish($1…$8)` (см. §2);
- Шаг 7 — fencing: `SELECT generation, status FROM app.workspace_control WHERE workspace_id=$1 FOR SHARE` (tenant-операции — `tenant_control`); `status='active'` и ожидаемая generation; нарушение → ROLLBACK → 409/503;
- Шаг 8 — авторизация: durable membership + роль + entitlement в этой же TX (OAD-03 §4.2);
- Шаг 9 — claim: `UPDATE app.operations SET status='executing', last_attempt_at=now(), attempt_count=attempt_count+1 WHERE operation_id=$1 AND status='registered'`; `rowCount=0 → ROLLBACK`;
- Шаг 10 — доменные изменения;
- Шаг 11 — `INSERT INTO app.audit_events(...)` + `INSERT INTO app.transactional_outbox(...)` с `created_in_operation`;
- Шаг 12 — `INSERT INTO app.operation_receipts(..., committed_xid = pg_current_xact_id())` + `UPDATE app.operations SET status='committed', committed_at=now() WHERE operation_id=$1`;
- Шаг 13 — `COMMIT`;
- Шаг 14 — ответ клиенту из receipt.

**Правила ошибок (SPEC §5.2 стр. 224):** бизнес-ошибка в шагах 8–12 → ROLLBACK (durable-статус остаётся `registered`); потеря соединения на шаге 13 → Unknown COMMIT (§3.4); ошибка до COMMIT TX-1 → повтор TX-1 (идемпотентен).

### 3.2 Машина состояний (SPEC §5.2.1; контракт в TC-0103:66-170)

`registered → executing|failed|expired`; `executing → committed` (только внутри TX-2); `failed|expired → registered` (bounded re-arm, attempt_count<10) `| failed`; `committed` — терминален и иммутабелен (23514 от guard-триггеров). `attempt_count` растёт **только** в claim-UPDATE ровно на +1 (SM-инварианты; `fn_guard_operation_transition` — TC-0103:92-126).

### 3.3 Компоненты W-2.3

- **`tx/tm.ts`** — `executeCommand(cmd: CommandSpec<P,R>)`: orchestration TX-1/TX-2, результат `{kind:'committed'|'replay'|'conflict'|'busy'}`; контракт кода SPEC §12: `TxHandle` не покидает TX-2; внешние вызовы внутри execute запрещены; идемпотентный ключ обязателен.
- **`tx/operation.ts`** — SQL-обёртки register/claim/receipt/re-arm (все запросы параметризованы).
- **`tx/fencing.ts`** — FOR SHARE чтение контрольных строк, проверка generation; quarantine-интерфейс runbook (generation+1, `recovery_log`, обязательная запись) — только для операторского инструментария, не runtime-маршрутов.
- **`tx/reconciliation.ts`** — периодическая задача (каждые 30 c, конфигурируемо; SPEC §5.3): батч `LIMIT 50` по `operations_reconciliation_idx` (`status IN ('registered','expired','failed') AND registered_at < now()-command_timeout`); для каждой — отдельная TX c `lock_timeout='5s'`, `SELECT … FOR UPDATE`; правила переходов committed→resolved / failed/expired+audit(system actor); блокировка не получена → пропустить; сверка receipt↔operations → CRITICAL-алерт.
- **`tx/errors.ts`** — классификация `retryable / conflict / unknown-outcome`; 40P01 → один retry TX-2, затем отказ (SPEC §5.8); 42501 → без ретрая (security-событие); Unknown COMMIT → 503 + retry-same-key.
- **`tx/context.ts`** — контекст команды (tenant/workspace/scope/principal), никогда из payload.
- **`tx/pools.ts`** — два пула: `app` (пользователь `app_login`, роль `aiws_app`, max 10) и `workers` (пользователь `app_login`, 2–4, структура; воркеры — W-5/OAD-05). Миграции — через существующий административный канал `migrate.py` (deploy-принципал `postgres`). `SET ROLE` не используется. PgBouncer transaction mode — только после OAD-20 нагрузочного теста (SPEC §2, стр. 61).

### 3.4 Unknown COMMIT (SPEC §5.4)

Доказательство COMMIT — строка `operation_receipts` (MVCC); доказательство НЕ-COMMIT — `FOR UPDATE` на operations + `registered` + неизменный attempt_count; `pg_xact_status(xid8)` — только диагностика. Клиенту при обрыве — 503 + retry-same-key (не новый ключ). Слепой повтор с новым key после Unknown COMMIT ЗАПРЕЩЁН.

### 3.5 Порядок блокировок (SPEC §5.8)

1. `pg_advisory_xact_lock(hashtextextended('quota:'||tenant_id,0))` — только billing; 2. `tenant_control`; 3. `workspace_control`; 4. строка operations (claim); 5. доменные строки по PK.

### 3.6 Структурное журналирование (без секретов)

Требования дискретны по спецификации (отдельного раздела в v1.0.1 нет — зафиксировано в W-2.0): логирование 42501 как security-события + алерт на рост; запрет логирования секрета/токенов и пары nonce+подпись; durable-аудит — `app.audit_events` в шаге 11; CRITICAL-алерт reconciliation-расхождений. Реализация: JSON-строки вида `{op:'tx2', operation_id, tenant_id, workspace_id, namespace, status, duration_ms, error_class}` — **без** actor-токенов, nonce, подписей, секретов, SQL-значений.

---

## 4. Провижининг секрета TAC (W-2.1) — по OAD-04 (без изменений)

Механизм (OAD-04 уже утверждён merge PR #63; синхронизация реестра/журнала (D-01) выполнена 2026-12-17 (W-2.0-CLOSE); D-02 принято владельцем 2026-12-17. Базовые прогоны — локальные эфемерные БД; staging — только после D-11 и отдельного разрешения; production — вне W-2.1):

| Шаг | Действие | Контроль |
|---|---|---|
| 1 | Генерация секрета: 32+ байта CSPRNG во внешнем источнике (KMS — целевой V1; файл 0600 сервис-аккаунта — переходный V2) | Секрет не проходит через репозиторий/CI |
| 2 | Provisioning INSERT: `(key_id='tac-<yyyymm>-1', secret, max_ttl_seconds=120, enabled=true)` под deploy-каналом (миграция TC-0301) | Журнал миграций: id/checksum/applied_at/applied_by; секрета в журнале НЕТ |
| 3 | Доставка того же секрета в backend (deployment-secret; keyring в памяти) | Гигиена OAD-04 §8 |
| 4 | Валидация: `fn_actor_establish` с тестовым токеном — успех; запрос без токена — 0 строк (RLS-01); `SELECT secret` из runtime-сессии — отказ | T-04-01…03; TAC-01 |
| 5 | Прогон ACT/SPOOF/SEC-TAC/IMPL-TAC на staging (PG16/17) | Гейты W-2 |
| 6 | Протокол runbook (дата, key_id — не секрет, исполнитель, checksum миграции) | Аудит OAD-04 §11 |

- **Изоляция сред (D-02 — принято владельцем 2026-12-17):** отдельные TAC secret values и отдельные keyring для development/test/staging/production; один секрет не используется в нескольких окружениях. Production-секрет недоступен разработчикам, CI и Staging. Для каждого окружения отдельные полномочия provisioning/доставки/ротации/отзыва; операции аудируются. Секреты не помещаются в GitHub, логи и CI. Единый KMS/Secret Manager допустим при раздельных секретах, keyring/namespace и политиках доступа. Dev/test-секреты эфемерные; staging/production provisioning — по защищённому runbook. Конкретный провайдер и пошаговый runbook уточняются в W-2.1. Формат `key_id` не требует env-суффикса; уникальность — в пределах БД.
- **Ротация плановая (≥90 дней):** новый секрет в KMS → INSERT новой строки key_id (enabled) → деплой секрета в backend (rolling restart) → подтверждение отсутствия отказов establish → дренаж ≤ max_ttl (120 c) → `retired_at` старой строки (nonce-история сохраняется); оба ключа в окне enabled (TAC-08).
- **Аварийная (компрометация):** старый ключ `retired_at` НЕМЕДЛЕННО (до деплоя нового; окно отказов 42501 допустимо), затем шаги 1–6; ретраи с compromised-ключом бессмысленны.
- **Поведение при несовпадении ключей:** рассинхрон keyring/БД → отказ establish с этим key_id (детерминизм по key_id, TAC-08); деплой секрета устраняет; потеря секрета при старте → запуск останавливается fail-closed, автоматического fallback НЕТ.
- **Аудит провижининга:** протокол runbook на каждый шаг (без значения секрета); журнал миграций (checksum); runtime security-события (отказы establish) — в логах приложения с алертом; мониторинг: счётчик enabled-ключей (норма 1; 2 — окно ротации; >2 — инцидент), возраст ключа, 42501-шторм.
- **Раннер TC-0301:** `infra/txcore/migrate.py` (deploy-принципал `postgres`); формат TC-0301 — по POSTGRES_MIGRATION_PLAN v1.0.1 стр. 196-204; TC-0301 разрешён на локальных эфемерных БД; staging — только после D-11 и отдельного разрешения; production не входит в W-2.1 (OAD-04 §6).

---

## 5. Интеграция с существующим кодом (границы W-2)

1. **Никакие маршруты не переключаются на TM/TAC** (ROADMAP W-2 п.5; задание §4.4). TM/TAC — изолированный инфраструктурный слой, доказываемый изолированными тестами.
2. Существующий write-behind (`postgres.ts`) и ALS-контекст (`workspaces/context.ts`) не изменяются; tx/ использует собственные пулы (`tx/pools.ts`), отдельные от синглтона `__aiwsPgDriver`.
3. Lint-правило SQL-мутаций (IMPL-SEC-01): `pool.query` с INSERT/UPDATE/DELETE в схему `app` вне `tx/` и `workers/` — блокирующее на CI с W-2 (APPLICATION_MIGRATION_MAP стр. 52).
4. Флаги `AIWS_TX_ENABLED`/`AIWS_TX_ROUTES`/`AIWS_TX_READS` — «управляют ТОЛЬКО выбором пути; состояние флага не влияет на данные» (SPEC §2 стр. 59); rollback волны W-2 — `AIWS_TX_ENABLED=false` (структурно ничего не включено).
5. Системные операции (null-tenant) — НЕ включаются до решения OAD-05 (W-5): доступ `aiws_app` к null-tenant строкам отсутствует → fail closed; `app.system_op` GUC не вводится.
6. Отсутствие доверенного контекста → отказ (fail-closed), не режим совместимости: без TAC RLS даёт 0 строк; establish-ошибка 42501 не ретраится с тем же nonce (XC-08; SECURITY_PLAN §2.2).

---

## 6. Свойства безопасности дизайна (сводно)

| Свойство | Механизм |
|---|---|
| Подделка user_id/tenant/workspace невозможна без секрета | HMAC-SHA256 над канонической строкой; секрет недоступен runtime (ACT-14) |
| Replay | одноразовый nonce (PK `actor_context_nonces`, повтор → 42501) + TTL |
| Подмена GUC клиентским SQL | GUC инертны (v1.4 P0-ID-1); контекст только через `fn_session_*` от `actor_sessions` |
| Кросс-соединение / после транзакции | привязка `(backend_pid, pg_postmaster_start_time())`; clear-on-return; TTL ≤120 c |
| Повышение через membership/роль | авторизация по durable memberships в RLS независимо от приложения; роль в TAC не подписывается |
| Утечка секрета | keyring только в памяти; deny-all на GROUP J; гигиена артефактов (TAC-09); провижининг не из runtime |
| Конкурентное выполнение | claim (единственный инкремент attempt_count), UK идемпотентности, fencing generation |
| Unknown COMMIT | receipts + reconciliation; retry-same-key |

Угрозы и контрмеры детально — `W2_SECURITY_THREAT_MODEL.md`; тесты — `W2_TEST_ACCEPTANCE_MATRIX.md`; план подэтапов — `W2_IMPLEMENTATION_PLAN.md`.

---

## 7. Чего W-2 сознательно НЕ делает

- Не применяет миграции к staging/production без отдельного разрешения; не создаёт TC-0301 до W-2.1 (с разрешением).
- Не меняет SQL-контракт v1.5.1 (запрет задания §7.5); не ослабляет RLS; не выдаёт runtime привилегий ради зелёных тестов.
- Не включает TM/TAC на клиентских маршрутах; не переписывает приложение; не трогает бизнес-логику/UI/тарифы.
- Не реализует воркеры outbox/inbox (W-5), системные операции (OAD-05), асимметричную подпись (OQ-04-2), PgBouncer (OAD-20).
- Не начинает W-3.

**Проект следует утверждённым спецификациям без собственных криптографических/протокольных решений. D-05 закрыт нормативно: формулировка задания не отменяет контракт connection-bound actor_sessions; другие действительно открытые решения перечислены в `W2_OPEN_DECISIONS.md`.**


## 8. Уточнение механизма TC-0301 (OD-08, вариант A)

TC-0301 — отдельная доверенная provisioning-операция, а не SQL-файл для текущего migration runner. `infra/txcore/migrate.py` остаётся фазовым runner'ом TC-0101…TC-0108 и не принимает/не передаёт TAC-секрет. Отдельный adapter W-2.1.1 выполняет контрактный INSERT/UPDATE в `app.actor_context_keys` через параметризованный интерфейс драйвера (или другой отдельно проверенный безопасный механизм); секрет не попадает в SQL-текст, argv, env, migration journal, логи или дампы. Runtime principal остаётся без административных DB-сессий и доступа к секрету. `migration.schema_migrations` — только фазовый журнал W-1. Подробная запись: OAD-04 §16, DECISION-LOG D-OAD-04-rev1.

## Runtime versus infrastructure clarification — 2026-12-20

Verified baseline: `6a390a94ff57a718a5faf9b680ecd3dec37bbc4a`.

Distinguish three layers: (1) `web/` remains on the legacy application request path; complete TAC issuer/session binding and Transaction Manager runtime were not verified. (2) `infra/txcore/` contains OFQ-1 preflight, pure lifecycle/state-machine, trust-contract and reconciliation helper components; these are not a mutating executor or production adapters. (3) TC-0101…TC-0108 provide SQL foundation; their presence does not prove application runtime integration or deployment to any target database. PR #69 is the limited W-2.1.1a adapter; PRs #80–#102 are OFQ-1 increments and must not be conflated with W-2.2/W-2.3 completion. Existing authorization gates remain effective.
