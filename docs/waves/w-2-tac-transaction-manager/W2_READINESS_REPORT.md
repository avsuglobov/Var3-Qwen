# W2_READINESS_REPORT — Отчёт готовности подэтапа W-2.0 (Readiness, Audit, Implementation Design)

**Волна:** W-2 «Transaction Manager + Trusted Actor Context» (каркас, без включения на клиентских маршрутах)
**Подэтап:** W-2.0 — readiness, аудит и проектирование. Единственный подэтап, разрешённый настоящим заданием.
**Дата:** 2026-12-17
**Режим работы:** strictly read-only — анализ репозитория без изменений кода, SQL, миграций, CI, веток, commit и push.

---

## 1. Repository / проверенная базовая точка W-2.0 (исторический срез)

| Параметр | Значение |
|---|---|
| Repository URL | https://github.com/avsuglobov/Var3-Qwen |
| Ветка аудита W-2.0 | `main` |
| **SHA main на момент первоначального аудита W-2.0** | **`d75f0f07358d8d17023f119b717233171718dca0`** |
| Верификация исторической базы | Двумя независимыми путями: GitHub API (`list_commits`) и локальный `git clone` + `git rev-parse HEAD` — значения совпали. На тот момент HEAD был merge-коммитом PR #64 «Accept W-1 Database Foundation after all 26 required checks passed» (2026-12-17T00:27:31Z). Это историческая точка аудита, не текущий HEAD. |
| **Актуальный SHA main после принятия W-2.0** | **`86271a12aaa756fb73ef56079bdacb4966baee31`** — merge-коммит PR #65; повторно проверен при публикации W-2.0-CLOSE. |
| SHA из задания | `d75f0f07358d8d17023f119b717233171718dca0` — исходная база задания W-2.0; не обозначает текущий HEAD. |
| Эталон v1.5.1 | ветка `audit/transactional-core-v1.5.1` @ `7c1d93207b11e5e12555ec23d61a007701f9e8df`; SHA256 ключевых артефактов сверен с `docs/audits/transactional-core-v1.5.1/SHA256SUMS.txt` (эталонной ветки) — **совпадение по всем проверенным файлам** (см. §3.2). |
| `TC-0108-security-layer.sql` | sha256 `de0bb23d80fe72ba195c35ce1a3ccd9cf055c2c35ee566d8a3ce8f1c33ac44c9` — **побайтово равен** эталонному `txcore_security.sql` v1.5.1. Срезы TC-0102…TC-0107 — verbatim-срезы `txcore_schema.sql` (подтверждено в W-1: slice-verify OK ×7, PG16/17). |

**Приёмка W-1 (состояние на HEAD):** PR #64 слит владельцем; 16/16 критериев матрицы приёмки PASS; на PR-HEAD `474480e444435a3db5f101de1b2de4486e5b296c` — 26/26 GitHub check runs SUCCESS; R1-патч двух workflow применён (numstat `91/45` и `44/19` сверены с живыми файлами). Приёмка W-1 **не является** разрешением на применение миграций к production (ACCEPTANCE-MATRIX.md:37,152; MIGRATION-RUNBOOK.md:3-7,99-113).

---

## 2. Изученные спецификации и материалы (полные списки путей)

### 2.1 Комплект Implementation Specification v1.0.1 (`docs/architecture/transactional-core-implementation-v1.0.1/`)

| Файл | Ключевое для W-2 |
|---|---|
| `TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC.md` (63 KB, 407 строк) | §4.1 TAC-механизм; §4.2 единая модель секрета (P0-2); §5.1–5.8 TX-1/TX-2, state machine, reconciliation, Unknown COMMIT, fencing, таймауты; §12 контракт кода; §13 пределы. |
| `IMPLEMENTATION_ROADMAP.md` | Волна W-2 (12 обязательных пунктов, стр. 40–52): цель, гейт OAD-04, scope, запреты, acceptance, stop-условия. |
| `TESTING_AND_ACCEPTANCE_PLAN.md` | §7 гейт волны W-2: источник дословно указывает «ACT/SPOOF (L1); TAC-01…TAC-10; TM-01…TM-12; IMPL-TAC/SEC-01…04; IMPL-TX-09…11; IMPL-OPS-05, 08»; для трассировки в настоящем отчёте ID нормализованы по D-07: IMPL-SEC-01…04 и IMPL-TAC-06…08 (pool-hygiene, SECURITY_IMPLEMENTATION_PLAN §2.2). §8.2/§8.3 — новые наборы TAC-01…10, TM-01…12. |
| `SECURITY_IMPLEMENTATION_PLAN.md` | §2.1 issuer-протокол; §2.2 pool-hygiene; §2.3 модель секрета; группы SEC-SPOOF/SEC-TAC/SEC-POOL. |
| `POSTGRES_MIGRATION_PLAN.md` | TC-0301 (tac-key-provisioning, стр. 196–204) — миграция волны W-2. |
| `OPEN_ARCHITECTURE_DECISIONS.md` | Реестр: OAD-04 — Blocker, гейт W-2/TC-0301 (стр. 32–37,133). |
| `README.md`, `CORRECTION_CHANGELOG.md`, `TRACEABILITY_MATRIX.md`, `APPLICATION_MIGRATION_MAP.md` | Вердикт v1.0.1 «READY WITH CHANGES»; исправления P0-2/P1-4; трассировка. |
| Комплект v1.0 (предыдущая ревизия) | `docs/architecture/transactional-core-implementation-v1.0/` — изучен выборочно для контроля эволюции. |

### 2.2 Комплект OAD-решений W-0.2 (`docs/architecture/transactional-core-oad-decisions-v1.0/`)

`README.md`, `OAD-01-TENANT-MAPPING.md`, `OAD-02-SESSIONS-API-KEYS.md`, `OAD-03-TARIFFS-MONETIZATION.md`, `OAD-04-TAC-SECRET-PROVISIONING.md`, `SECURITY-REQUIREMENTS.md` (SR-16…SR-20), `ACCEPTANCE-CRITERIA.md` (гейт W-2: OAD-04 AC-01…08; XC-03/04/07/08), `CROSS-OAD-CONSISTENCY.md`, `DECISION-LOG.md`, `TRANSACTION-BOUNDARIES.md` (TB-M06), `DATA-MODEL.md`.

### 2.3 Эталон Transactional Core v1.5.1 (ветка `audit/transactional-core-v1.5.1` @ `7c1d93207…`)

`docs/audits/transactional-core-v1.5.1/`: `TRANSACTIONAL_CORE_PHYSICAL_DESIGN.md` (258 KB — изучен полностью, 1816+ строк), `THREAT_MODEL.md` (14 векторов), `SECURITY_CONTRACT.md`, `SECURITY_RLS_MATRIX.md`, `TEST_TRACEABILITY_MATRIX.md`, `run_tests.py` (264 теста; ACT-01…18 — стр. 1669–1753; SPOOF-01…07 — стр. 848–880), `txcore_schema.sql` (81 126 B), `txcore_security.sql` (74 856 B), `README.md`, `results_16/17_run1-3.json`, `test-log-*`, `SHA256SUMS.txt`.

### 2.4 Волна W-1 и инфраструктура

`docs/waves/w-1-database-foundation/`: `ACCEPTANCE-MATRIX.md`, `README.md`, `DRIFT-CHECK.md`, `MIGRATION-RUNBOOK.md`, `ROLLBACK-RUNBOOK.md`, `LEGACY-COMPATIBILITY-REPORT.md`, `WAVE-APPLICATION.md`, `R2-COMPLETION-REPORT.md` + артефакты `artifacts/pg16|pg17/*`. CI: `.github/workflows/` — все 7 файлов (`ci.yml`, `txcore-security-drift.yml`, `ui-audit.yml`, `w01-backup-restore.yml`, `w01-migrations.yml`, `w01-pg-matrix.yml`, `w1-database-foundation.yml`). Миграции: `infra/txcore/migrations/TC-0101…TC-0108` (все 8, TC-0108 — 1459 строк полностью). Инструменты: `infra/txcore/{migrate.py, drift_check.py, drift_check_negative_tests.py, w1_suite.py, verify_schema.py, verify_reference_slices.py, run-w1-matrix.sh, run-l1-matrix.sh}`.

### 2.5 Код приложения

`web/lib/server/storage/postgres.ts`, `storage/index.ts`, `pg-migrations.ts`, `shutdown.ts`; `web/lib/server/auth.ts`, `api-keys.ts`, `secrets.ts`; `web/lib/server/workspaces/{index.ts, context.ts}`; `web/lib/server/store.ts`, `web/middleware.ts`, `web/instrumentation.ts`; тесты `web/tests/postgres-{tenancy,reliability,blob-gc,migrations-concurrency}.test.ts`; `web/.env.example`, `web/package.json`; выборочные API-маршруты (`api/collections/[collection]`, `api/user-prefs/[key]`, `api/workspaces*`, `api/auth/login`, `api/webhooks/vk/[workspaceId]`).

### 2.6 Верификация целостности эталона (SHA256, выполнена в W-2.0)

| Файл | SHA256 (вычислен) | SHA256SUMS.txt | Статус |
|---|---|---|---|
| `txcore_schema.sql` | `2285cb1801…` | `2285cb1801…` | OK |
| `txcore_security.sql` | `de0bb23d80…` | `de0bb23d80…` | OK |
| `run_tests.py` | `eb34b55075…` | `eb34b55075…` | OK |
| `TRANSACTIONAL_CORE_PHYSICAL_DESIGN.md` | `9702f41e37…` | `9702f41e37…` | OK |
| `THREAT_MODEL.md` | `02f518da73…` | `02f518da73…` | OK |
| `SECURITY_CONTRACT.md` | `4662542040…` | `4662542040…` | OK |
| `TEST_TRACEABILITY_MATRIX.md` | `454db06e3e…` | `454db06e3e…` | OK |

---

## 3. Фактическое состояние TM/TAC

### 3.1 В приложении (`web/`) — отсутствует полностью

Доказательства (grep по всем исходникам `web/`):

1. **Transaction Manager — НЕТ.** Единственные `BEGIN`/`COMMIT`/`ROLLBACK` во всём `web/` — в миграции схемы: `web/lib/server/storage/pg-migrations.ts:68,196,201`. Все операции данных — автокоммитные одиночные statements. Приложение — write-behind-зеркало (`web/lib/server/storage/postgres.ts:18-26`): чтение из памяти, запись через сериальную очередь `enqueue`/`drain` (`postgres.ts:124-197`) с ретраями. Многостейтментная перестройка поискового индекса (`postgres.ts:324-333`) — серия автокоммитов (частичность при сбое). Хелперов вида `withTransaction`/`tx_begin`/Transaction Manager нет (0 совпадений grep).
2. **Trusted Actor Context — НЕТ.** `set_config` / `current_setting` / `RLS` / `app.user_id` / `app.tenant` — **0 совпадений** в `web/`. Идентичность — cookie `aiws_session` (`web/lib/server/auth.ts:37`), непрозрачный токен (не JWT), серверный lookup в глобальном auth-блоке `.data/secrets.json` (`web/lib/server/secrets.ts:318-320`; блок глобален на все workspace — `secrets.ts:19-20`). Контекст — `AsyncLocalStorage` `WorkspaceRequestContext` (`web/lib/server/workspaces/context.ts:31,53-55`), workspace_id — из cookie-сессии (membership-проверка при switch — `web/app/api/workspaces/switch/route.ts:24-46`). `fn_actor_establish` / `actor_sessions` из приложения не вызываются; таблицы GROUP J не используются.
3. **Единственный HMAC в web/** — подпись ИСХОДЯЩИХ вебхуков (`web/lib/server/webhook-sign.ts:14-16`) — к TAC отношения не имеет.
4. **Переменных TAC в env нет** (`web/.env.example` — только `DATABASE_URL`, `AIWS_PG_*`, `AIWS_MASTER_KEY` и пр.).

### 3.2 В SQL-контракте W-1 (применён, верифицирован) — готов полностью

Все объекты существуют в миграциях TC-0101…TC-0108 (в скобках — файл:строка):

- **GROUP J (TAC-хранилище):** `app.actor_context_keys(key_id text PK, secret bytea ≥32, max_ttl_seconds int DEFAULT 300 CHECK 5..3600, enabled, retired_at)` — TC-0103:414-422; `app.actor_context_nonces(nonce text PK, key_id FK ON DELETE CASCADE, established_at, expires_at + expiry_idx)` — TC-0103:424-431; `app.actor_sessions(backend_pid int PK, server_start timestamptz, actor_id, tenant_id, workspace_id, scope CHECK ('tenant','workspace'), established_at, expires_at, nonce + expiry_idx)` — TC-0103:433-446. Секрет недоступен runtime-ролям (deny-all; GRANT SELECT только `aiws_rls_helper` — TC-0108:392).
- **Функции TAC:** `app.fn_actor_establish(p_key_id text, p_nonce text, p_until timestamptz, p_actor uuid, p_tenant uuid, p_workspace uuid, p_scope text, p_signature text) RETURNS boolean` — SECURITY DEFINER, владелец `aiws_rls_helper`, `SET search_path = app, pg_temp` — TC-0108:511-590 (проверка ключа 523-529 → TTL 530-534 → санити 535-539 → active user 547-550 → канонизация 552-557 → `public.hmac(convert_to(canon,'UTF8'), v_secret,'sha256')` vs `decode(p_signature,'hex')` 558-562 → housekeeping 563-565 → INSERT nonce 566-573 (повтор → 42501 «context replay rejected») → UPSERT сессии `ON CONFLICT (backend_pid)` 574-587); `app.fn_actor_session_clear() → void` — TC-0108:593-599; `app.fn_operator_establish(tenant, workspace, scope)` — TC-0108:607-644 (TTL 15 мин, якорь `operator_accounts.db_principal ↔ session_user`); `app.fn_session_context()/fn_session_actor_id()/fn_session_tenant_id()/fn_session_workspace_id()/fn_session_scope()` — SECURITY INVOKER — TC-0108:650-676.
- **GUC-контекст устранён by design (v1.4, P0-ID-1):** `current_setting` в авторизации отсутствует; `set_config('app.*')` «has NO effect on authorization anymore» (TC-0108:489-490). Наследованные GUC `app.actor_id/app.tenant_id/app.workspace_id/app.ws_scope/app.operator_id` — инертны (сохранены только для spoof-тестов).
- **GROUP B (ядро транзакций):** `app.operations` (state machine `registered|executing|committed|failed|expired`, partial UK идемпотентности tenant/system, `operations_reconciliation_idx`) — TC-0103:20-64; `app.operation_receipts` (`committed_xid xid8` — доказательство COMMIT) — TC-0103:175-214; `app.transactional_inbox/outbox` (claim_token, lease_until, max_attempts 20/10) — TC-0103:248-373; `app.audit_events` (append-only) — TC-0103:377-395; guard-триггеры и функции `fn_guard_operation_transition`, `fn_guard_committed_operation` — TC-0103:92-170.
- **Fencing:** `app.tenant_control`/`app.workspace_control` (`status`, монотонный `generation ≥ 1`) — TC-0102:132-151; `app.recovery_log` — TC-0102:251-263.
- **Роли:** 6 функциональных NOLOGIN (`aiws_migrator`, `aiws_app`, `aiws_readonly`, `aiws_operator`, `aiws_rls_helper` — BYPASSRLS, `aiws_grant_admin`) + 8 LOGIN (`app_login`, `op_login`, `op2_login`, `op3_login`, `ro_login`, `bi_login`, `ga_login`, `ga2_login`) с allowlist-контрактом членств (LR-01…17) — TC-0108:58-355.
- **RLS:** ENABLE+FORCE на всех 59 таблицах; 199 политик; пермиссивная `tenant_workspace_app` для `aiws_app` (чтение контекста только через `fn_session_*`) — TC-0108:1110-1411; `actor_sessions_self` — TC-0108:1409-1411; deny-all для `actor_context_keys/nonces`.
- **SECURITY DEFINER:** 16 функций `SECURITY DEFINER` + 5 `SECURITY INVOKER` (`fn_session_*`) = 21 функция у владельца `aiws_rls_helper` (TC-0108:953-977; проверено подсчётом); плюс 11 guard-функций у `aiws_migrator`; всего 32 функции в схеме `app` (счётчик W1-02).
- **SPEC §3.3 deployment timeouts:** `aiws_app`: `statement_timeout='5s'`, `lock_timeout='2s'`, `idle_in_transaction_session_timeout='30s'` — применяются раннером в post_apply_hooks внутри транзакции TC-0108 (`infra/txcore/migrate.py:68-72,206-227`); сверка — `drift_check.py:76-80`, тест W1-18.

### 3.3 В инфраструктуре/CI — контур готов

Migration runner (`migrate.py`: журнал+checksum, advisory-lock, fail-closed); security drift-check (`drift_check.py` + `drift_check_negative_tests.py`, CI `txcore-security-drift.yml`: PR-гейт + cron `0 4 * * 1`, негативные тесты с grep-маркером `ALL NEGATIVE DRIFT TESTS PASSED`); L1-матрица 264×PG16/17 (`w01-pg-matrix.yml`, `run-l1-matrix.sh`); W-1 гейт (`w1-database-foundation.yml`: w1-matrix + legacy-smoke на PGDG-кластерах 16/17); `legacy-smoke` прогоняет 4 vitest-набора приложения на БД со схемой W-1 и проверяет «схема W-1 не повреждена приложением» (59 таблиц / журнал 8/8).

---

## 4. Фактическая модель подключений PostgreSQL и actor context (Next.js)

| Аспект | Факт (файл:строка) |
|---|---|
| Библиотека | node-postgres `pg@^8.23.1` (`web/package.json:56`) |
| Пул | **один на процесс**: `new Pool({ connectionString: url, max: 10 })` — `web/lib/server/storage/postgres.ts:86`; без `idleTimeoutMillis`, `connectionTimeoutMillis`, `ssl` |
| Синглтон | `globalThis.__aiwsPgDriver` — `postgres.ts:442-448` (кэш на процесс, защита от dev-HMR) |
| Режим | write-behind: очередь персистентности `enqueue→drain` с `runWithRetries` (`postgres.ts:124-197`); чтение только из in-memory зеркала (`getItem` — `postgres.ts:376-379`) |
| Транзакции | только автокоммит; единственная транзакция — миграция схемы `pg-migrations.ts:68/196/201` (advisory-lock 1095325523) |
| Идентичность | cookie `aiws_session` → непрозрачный токен (256+ бит, `auth.ts:287`) → lookup в `.data/secrets.json` (глобальный auth-блок, `secrets.ts:318-320`); пароли scrypt+timingSafeEqual (`auth.ts:64-68`); токен сессии сравнивается `===` (`auth.ts:338`) |
| Роль в запросе | `guardApi` (`auth.ts:415-438`): `wsRole = membershipRoleCached(...)` (синхронный кэш); **фолбэк `wsRole ?? ctx.user.role` — `auth.ts:423-425`**; контекст `enterWorkspaceContext(ctx.workspaceId ?? DEFAULT_WORKSPACE_ID, ...)` — **default-режим совместимости** (комментарий в `auth.ts`) |
| workspace_id | из cookie-сессии (ставится при bootstrap/switch с membership-проверкой); API-ключи — из привязки ключа (`api-keys.ts:117`); вебхуки — из URL-пути (`web/app/api/webhooks/vk/[workspaceId]/route.ts:31-36`) |
| SQL-изоляция | только `WHERE workspace_id = $1` в каждом запросе + ALS-контекст; **RLS на таблицах приложения нет** (DDL `pg-migrations.ts:75-188` без ENABLE ROW LEVEL SECURITY) |
| Тесты БД | 4 набора реального PG (`TEST_DATABASE_URL ?? DATABASE_URL`, fail-closed при `AIWS_PG_LIVE_REQUIRED=1`): tenancy (изоляция A/B, конкурентность, персистентность), reliability (классификация ошибок, ретраи), blob-gc, migrations-concurrency |

---

## 5. Точки подмены / потери контекста (аудит кода)

| # | Точка | Место | Описание |
|---|---|---|---|
| S-1 | Фолбэк роли без membership | `web/lib/server/auth.ts:423-425` | `guardApi` использует синхронный кэш `membershipRoleCached`; при холодном процессе/пустом кэше роль берётся из глобальной роли учётной записи (`wsRole ?? ctx.user.role`) — пользователь с глобальной ролью admin действует администратором без подтверждения membership в БД. |
| S-2 | Default-режим совместимости | `auth.ts` (enterWorkspaceContext `ctx.workspaceId ?? DEFAULT_WORKSPACE_ID`) | Отсутствие workspace-контекста не приводит к отказу — подставляется default-workspace. Для нового TM/TAC-слоя это запрещено (fail-closed обязателен); в legacy-маршрутах остаётся до W-3. |
| S-3 | workspaceId из URL-пути | `web/app/api/webhooks/vk/[workspaceId]/route.ts:31-36` (аналогично др. вебхуки) | Контекст ставится прямо из URL; защита — только пер-воркспейс секрет. Осознанная модель публичных вебхуков, но формальная точка подстановки идентификатора. |
| S-4 | Глобальное состояние на процесс | `postgres.ts:91-93` (зеркала kv/blobs/docs всех тенантов в одной памяти), `store.ts:128` (engines), `workspaces/index.ts:180` (memberCache) | Кэши без TTL-инвалидации по отзыву; корректность опирается на допущение «один инстанс процесса на БД». |
| S-5 | Write-behind durability | `postgres.ts:380-387`; признание в `web/.env.example:52-53` | Ответ клиенту до COMMIT в PostgreSQL — потеря при сбое процесса. |
| S-6 | Проглатываемые ошибки | `postgres.ts:130-133,190-194`; `audit-log.ts:139-142`; `login/route.ts:92` | Фоновые сбои логируются, но не прерывают/не эскалируются — контекст ошибки теряется. |
| S-7 | Чтение blobs только из памяти | `postgres.ts:289-292` | Внешние изменения БД не видны до рестарта; тесты персистентности это подтверждают. |
| S-8 | Глобальный auth-блок | `secrets.ts:19-20,318-320` | Один файл `secrets.json` на все воркспейсы — компрометация файла = все арендаторы (смягчено AES-256-GCM master key). |

**Вывод:** идентичность пользователя и workspace_id никогда не берутся из body/query маршрутов (хороший задел), но БД не получает криптографически подтверждённого контекста актора, а серверный контекст опирается на кэш с фолбэком — т.е. на доверие к процессу, а не к проверяемому контракту. Именно это устраняет TAC.

---

## 6. Архитектурная схема целевого W-2

```
┌──────────────────────── Next.js runtime (web/lib/server/) ─────────────────────────┐
│                                                                                    │
│  tac/ (W-2.2)                                tx/ (W-2.3)                          │
│  ├── issuer.ts — выпуск TAC на каждый         ├── tm.ts — executeCommand()         │
│ │    запрос: (key_id, nonce 128-bit             │    TX-1 register (≤1 s)          │
│ │    CSPRNG, until=now+120 c, actor,            │    TX-2 execute (5 s/2 s,        │
│ │    tenant, workspace, scope)                  │    READ COMMITTED), шаги 0–14    │
│ │    HMAC-SHA256(hex) побайтово                 ├── operation.ts — register/claim/  │
│ │    идентично fn_actor_establish               │    receipt/re-arm (SQL-обёртки)   │
│  ├── keys.ts — keyring key_id→secret          ├── fencing.ts — FOR SHARE на        │
│ │    ТОЛЬКО в памяти; секрет из                 │    tenant_control/workspace_       │
│ │    deployment-secret; НИКОГДА не              │    control; generation            │
│ │    из БД; reload при деплое/ротации           ├── reconciliation.ts — каждые 30 c,│
│  └── pool-hygiene.ts — перехват                │    батч 50, FOR UPDATE            │
│ │    release(): app.fn_actor_session_clear()   ├── errors.ts — retryable /         │
│ │    в том же соединении                       │    conflict / unknown-outcome     │
│                                                └── context.ts — tenant/workspace/   │
│  Пулы (W-2.3): pool app — app_login→aiws_app, max 10 │ scope/principal команды     │
│                pool workers — app_login, 2–4 (структура; воркеры — W-5/OAD-05)      │
└────────────────────────────────────────────────────────────────────────────────────┘
         │ deployment-secret (инъекция при старте, файл 0600/KMS; НЕ env, НЕ из БД)
┌────────┴────────┐                                        │ SQL
│ Provisioning     │                            ┌──────────▼───────────────────────┐
│ (W-2.1, deploy-  │                            │ PostgreSQL: схема app (W-1,       │
│ принципал, НЕ    │──INSERT actor_context_keys──│  TC-0101…TC-0108 применены)      │
│ runtime): гене-  │  (tac-<yyyymm>-1, secret     │  GROUP J: keys(deny-all)/nonces/ │
│ рация секрета    │   ≥32 B, max_ttl 120 c)     │  actor_sessions(backend_pid,      │
│ CSPRNG ≥32 B;    │  + доставка в keyring        │  server_start, TTL)              │
│ ротация ≥90 д;   │                            │  fn_actor_establish (SD, HMAC) /  │
│ отзыв retired_at │                            │  fn_actor_session_clear           │
│ Аудит: runbook   │                            │  GROUP B: operations/receipts/     │
│ (дата,key_id,    │                            │  inbox|outbox/audit_events         │
│ checksum, без    │                            │  fencing: generation; RLS 199      │
│ значения секрета)│                            │  политик ENABLE+FORCE ×59; GUC    │
└──────────────────┘                            │  инертны; контекст → fn_session_* │
                                                └───────────────────────────────────┘
CI (W-2.4): w2-гейт в GitHub Actions — PG16/17, ACT/SPOOF/TAC/TM-наборы, drift-check
неизменен, обязательные gates без ослабления; secrets в CI отсутствуют.
```

Полное проектирование — в `W2_IMPLEMENTATION_DESIGN.md`; угрозы — в `W2_SECURITY_THREAT_MODEL.md`.

---

## 7. Таблица найденных рисков

| ID | Риск | Источник (файл:строка / документ) | Критичность | Статус для W-2 |
|---|---|---|---|---|
| R-01 | Роль-фолбэк без membership в `guardApi` (S-1) — эскалация привилегий после рестарта | `web/lib/server/auth.ts:423-425` | Высокая | Не чинить в W-2 (legacy); TAC-слой обязан быть fail-closed; закрытие — W-3 |
| R-02 | Default-режим совместимости workspace (S-2) | `auth.ts` (enterWorkspaceContext) | Высокая | Для TM/TAC запрещён (fail-closed по SPEC/OAD); legacy остаётся до W-3 |
| R-03 | Единственный пул на процесс без TLS/таймаутов пула смешивает все контексты | `web/lib/server/storage/postgres.ts:86` | Средняя | W-2.3 обязан создать отдельные пулы app/workers с гигиеной clear-on-return |
| R-04 | Write-behind: ответ до COMMIT (durability gap) | `postgres.ts:380-387`; `.env.example:52-53` | Средняя | TM TX-1/TX-2 — отдельный путь; write-behind не трогается в W-2 |
| R-05 | Отсутствие RLS на таблицах приложения | `pg-migrations.ts:75-188` | Высокая (текущий контур) | По плану: данные переезжают в схему `app` в W-3+; W-2 не включает маршруты |
| R-06 | Проглатываемые ошибки фоновых путей | `postgres.ts:190-194` и др. | Средняя | TM вводит свою классификацию ошибок и обязательное журналирование |
| R-07 | Допущение «один инстанс на БД» | комментарии `postgres.ts:24-26` | Средняя | Для TM/TAC-пула не требуется; воркеры — W-5 |
| R-08 | Статусы OAD в source-of-truth не синхронизированы с merge PR #63 | OPEN_ARCHITECTURE_DECISIONS.md; DECISION-LOG.md | Средняя | **Устранено 2026-12-17 (D-01, W-2.0-CLOSE):** реестр и журнал помечают OAD-01…04 как Утверждено (основание — merge PR #63, 2026-12-16); повторное решение владельца не требовалось |
| R-09 | Нет инфраструктуры секрета TAC: KMS отсутствует, env-механизм считается небезопасным (OAD-04 §8) | `web/.env.example`; OAD-04 §3/§8 | Средняя | Переходный V2 (deployment-secret 0600/оркестратор) допустим по OAD-04 |
| R-10 | Пароли 8 LOGIN-ролей не установлены на общих средах — блокирующее условие применения W-1 к staging | `MIGRATION-RUNBOOK.md:99-113` | Высокая | Предусловие staging-прогонов W-2.2+ (решение владельца) |
| R-11 | Компрометация backend-процесса → валидные TAC-токены (остаточный риск v1.5.1 THREAT_MODEL §4) | `THREAT_MODEL.md:49-55` | Принятый | Смягчение: TTL ≤120 c, nonce, deny-all, аудит; полн. закрытие — асимметрия (OQ-04-2) |
| R-12 | Симметричный HMAC: секрет хранится в БД (deny-all) — компромисс грантовой модели раскрывает секрет | `THREAT_MODEL.md` §4(2); TC-0108:497-503 | Принятый | Целевая асимметрия Ed25519 — отдельное решение OQ-04-2 |
| R-13 | PID-reuse в пределах TTL при нечистом возврате соединения | `THREAT_MODEL.md` §4(3); TC-0108:497-510 | Низкая | Закрывается дисциплиной пула: clear-on-return + TTL (ACT-13, IMPL-SEC-04) |
| R-14 | Несогласованность терминологии/счётчиков SECURITY DEFINER в документации и SQL | SECURITY_CONTRACT.md; WAVE-APPLICATION.md; TC-0108 | Низкая | SQL TC-0108 — норматив; документационная нормализация D-06 |
| R-15 | Тест-ID коллизия: TM-01…25 (L1 v1.5.1) и TM-01…12 (IMPL v1.0.1 §8.3) | `TEST_TRACEABILITY_MATRIX.md`; TESTING §8.3 | Низкая | Требуется квалификатор в именах CI-джобов (решение W-2.4) |
| R-16 | Значения TTL тестового harness (max_ttl 1800/TAC_TTL 600) ≠ прод-рекомендация (ключ 120, потолок 300) | `run_tests.py:84,170-172` vs SPEC §4.1 | Низкая | Зафиксировать при переносе фикстур: prod-ключи ≤300, стартовый 120 |
| R-17 | Секреты в CI запрещены — ACT/SPOOF на staging нельзя прогонять с секретами в CI-артефактах | OAD-04 §8:111-119 | Средняя | Порядок staging-прогонов — решение владельца (D-11) |

---

## 8. Таблица зависимостей

| Зависимость | Тип | Состояние | Следствие для W-2 |
|---|---|---|---|
| W-1 Database Foundation (схема `app`, security-слой, роли, таймауты, журнал миграций) | Вход | **ПРИНЯТА** (PR #64 слит, 16/16 PASS, 26/26 checks) | SQL-контракт TAC/TM физически существует и верифицирован |
| Эталон v1.5.1 (SQL + тесты 264) | Контракт | Неизменяемый (SHA256 OK) | W-2 не меняет SQL-контракт v1.5.1 (запрет §7.5 задания) |
| OAD-04 (секрет TAC) | Гейт W-2 | Утверждён владельцем merge PR #63 по правилу DECISION-LOG; статусная запись в реестре v1.0.1 синхронизирована (2026-12-17, W-2.0-CLOSE) | Документационная синхронизация выполнена (D-01); повторное решение владельца не требовалось |
| OAD-01/02/03 | Гейт W-3 | Утверждены merge PR #63 по правилу DECISION-LOG; статусы в журнале синхронизированы (2026-12-17, W-2.0-CLOSE) | Не отменяет открытые implementation-вопросы OQ-01-2/OQ-01-4/OQ-03-1 и гейты W-3 |
| Staging PostgreSQL 16/17 + пароли LOGIN-ролей | Среда | Не подтверждено; пароли — блокирующее условие (R-10) | Предусловие W-2.2/W-2.5 прогонов |
| TC-0301 (провижининг ключа) | Миграция волны W-2 | Не существует (по плану) | Создаётся в W-2.1; production — только при приёмке волны |
| W-3 (Identity/Tenancy: users/memberships, TC-0201…TC-0205) | Выход W-2 → вход W-3 | Не начата (запрещено в W-2) | TAC-06 (чужой tenant) на живых данных частично зависит от W-3; гейт W-2 не требует; W-2 обязан передать W-3 протокол TM/TAC (ROADMAP W-2 п.12) |
| OAD-05 (системные операции, null-tenant) | Гейт W-5 | Открыт | `app.system_op` GUC в W-2 НЕ вводится; workers-пул — только структура |
| CI-гейты W-1 (drift-check, L1-матрица) | Инфраструктура | Активны (PR-гейт + cron понедельник 04:00 UTC) | W-2.4 добавляет гейты, не ослабляя существующие |
| Приложение (web/) | Интеграция | TM/TAC отсутствуют; write-behind | W-2 НЕ включает маршруты; перевод — последующие волны (W-4+) |

---

## 9. Критерии готовности каждого следующего подэтапа (сводно; детально — `W2_IMPLEMENTATION_PLAN.md`)

| Подэтап | Критерий входа (перед началом) | Критерий выхода (приёмка) |
|---|---|---|
| W-2.1 TAC secret provisioning | Синхронизация реестра/журнала OAD-04 после уже состоявшегося утверждения PR #63 (D-01) — **выполнена 2026-12-17 (W-2.0-CLOSE)**; остаются: реализация принятой изоляции секретов сред по D-02 + отдельное разрешение владельца | Провижининг-механизм: среда-изолированные ключи (запрет одного секрета на все окружения), INSERT deploy-принципалом, delivery в keyring, отказ при отсутствии/неверном секрете (fail-closed старт), ротация/отзыв отрепетированы, аудит-runbook, T-04-01…15 |
| W-2.2 TAC implementation | W-2.1 принят | issuer+establish на staging PG16/17: ACT/SPOOF зелёные, TAC-03…10, TTL/nonce/привязка к соединению, спуфинг/релей-тесты |
| W-2.3 Transaction Manager | W-2.2 принят | tx/ модули + два пула + гигиена: executeCommand TX-1/TX-2, fencing, reconciliation, классификация ошибок, IMPL-SEC-01…04, IMPL-TX-09…11, TM-01…12 (юниты), reconciliation стабильна 24 ч |
| W-2.4 Security integration + CI | W-2.3 принят | Объединение TAC+TM; CI-гейты W-2 (PG16/17) без ослабления W-1 гейтов; L1 264 пере-прогон; drift-check без изменений контракта; совместимость с W-1 доказана |
| W-2.5 Acceptance | W-2.4 принят | Полная матрица (`W2_TEST_ACCEPTANCE_MATRIX.md`): негативные, конкурентные, pool hygiene, ротация TAC, rollback/отказоустойчивость на реальных PG 16 и 17; итоговый отчёт; приёмка владельцем |

Ни один подэтап не принимается автоматически по факту завершения предыдущего (правило P1-4 v1.0.1 и задание W-2 §5).

---

## 10. Противоречия и расхождения (документация ↔ код ↔ документы)

Полный перечень с решениями владельца — `W2_OPEN_DECISIONS.md`. Ключевые:

1. **Статус OAD-01…04:** владелец явно принял W-0.2 и разрешил merge PR #63; PR слит. По правилу DECISION-LOG.md это является утверждением решений. D-01 — не повторное решение владельца, а несинхронизированная запись трассировки: реестр v1.0.1 и DECISION-LOG.md следовало привести в соответствие до W-2.1 (выполнено 2026-12-17, W-2.0-CLOSE). Открытые implementation-вопросы OAD-01…03 для W-3 остаются отдельными гейтами.
2. **Привязка TAC:** действует утверждённая спецификация: actor_sessions привязана к соединению, establish выполняется внутри TX-2, clear-on-return обязателен, GUC app.* инертны. Это не открытое решение владельца; transaction-local GUC не добавляется.
3. **Счётчик SECURITY DEFINER:** в TC-0108 16 SECURITY DEFINER + 5 SECURITY INVOKER функций у aiws_rls_helper; ещё 11 guard-функций входят в общий счётчик 32 функций, но не должны автоматически считаться SECURITY DEFINER. SQL — норматив; документация требует уточнения.
4. **Прикладные test-ID:** использовать IMPL-SEC-01…04 из TESTING_AND_ACCEPTANCE_PLAN §3 и IMPL-TAC-06…08 из SECURITY_IMPLEMENTATION_PLAN §2.2; обозначение IMPL-TAC/SEC-01…04 не является каноническим.
5. **Перечень ACT в GUC-инертности:** нормативные проверки инертности GUC — ACT-06 и ACT-08 (SPEC §4.1 п.6); ACT-07 отдельно проверяет невозможность runtime выпустить контекст без секрета. Полный обязательный регрессионный набор — ACT-01…18. → D-08.
6. **Коллизия тест-ID TM-*** (L1 25 тестов v1.5.1 vs IMPL 12 тестов v1.0.1): наборы различаются квалификаторами `TM-L1-*` и `TM-IMPL-*`, исходные номера сохраняются. → R-15/D-09.
7. **Deployment timeouts:** ссылка означает `TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC.md` v1.0.1 §3.3; это deployment-конфигурация, применяемая migration runner и проверяемая drift-check отдельно от байт-контракта SQL. В Physical Design v1.5.1 §3.3 такого раздела нет. → D-10.
8. **TTL в harness (1800/600) vs прод-рекомендация (120, ≤300)** — R-16, учитывать при переносе фикстур.

Противоречий, требующих изменения SQL-контракта v1.5.1, **не обнаружено** — контракт применяется as-is.

---

## 11. Открытые решения владельца (сводно)

Полный перечень с контекстом и рекомендуемыми ответами — `W2_OPEN_DECISIONS.md`:

- **D-01** — синхронизация реестра/журнала с уже состоявшимся утверждением OAD-04 — **выполнена 2026-12-17 (W-2.0-CLOSE)**.
- **D-02 — ПРИНЯТО владельцем 2026-12-17:** отдельные TAC-секреты и keyring для dev/test/staging/production; production недоступен разработчикам, CI и staging; отдельные полномочия и аудит. Реализационный runbook входит в W-2.1.
- **D-03/D-04** — OQ-04-1 (KMS, не блокирует), OQ-04-2 (Ed25519, вне базового плана).
- **D-05** — закрытое нормативное уточнение: реализация следует connection-bound actor_sessions и clear-on-return; решение владельца не требуется.
- **D-06…D-10** — нормализация счётчиков, test-ID, ACT-набора, TM-коллизий и ссылок на SPEC; не новые архитектурные решения и не изменение SQL.
- **D-11** — staging-контур: доступность PG 16/17, установка паролей LOGIN-ролей (блокирующее условие), порядок staging-прогонов ACT/SPOOF без секретов в CI.
- **D-12** — workers-пул: подтверждение scope (структура в W-2; системные операции — OAD-05/W-5).
- **D-13** — источник фикстур канонизации issuer (run_tests.py/results_*.json эталонной ветки).

---

## 12. Состав комплекта документов W-2.0

| Документ | Назначение |
|---|---|
| `W2_READINESS_REPORT.md` | Настоящий отчёт: базовая точка, состояние, риски, зависимости, вердикт |
| `W2_IMPLEMENTATION_DESIGN.md` | Целевая архитектура W-2: компоненты tac/ и tx/, протоколы, интеграция |
| `W2_SECURITY_THREAT_MODEL.md` | Модель угроз W-2: 14 векторов эталона + W-2-специфичные, контрмеры, остаточные риски |
| `W2_TEST_ACCEPTANCE_MATRIX.md` | Тестовая матрица: ACT-01…18, SPOOF-01…07, TAC-01…10, TM-01…12, IMPL-*, T-04-*, пул-сценарии; критерии PASS/FAIL; PG16/17 |
| `W2_OPEN_DECISIONS.md` | Открытые решения владельца с рекомендуемыми ответами |
| `W2_IMPLEMENTATION_PLAN.md` | План W-2.1…W-2.5: объём, файлы, артефакты, гейты, стоп-условия, порядок веток/PR |

---

## 13. Заключение

**Вердикт: READY WITH CONDITIONS.**

Обоснование:
1. Архитектурный базис W-2 полностью готов: W-1 принят и слит (схема `app`, security-контракт v1.5.1 байт-в-байт, роли, RLS, таймауты, CI-гейты активны); эталон v1.5.1 верифицирован по SHA256; TM/TAC в приложении отсутствуют — W-2 строит их с нуля поверх готового контракта, что соответствует заданию (не включать на маршруты).
2. Условия: (а) синхронизация source-of-truth реестра/журнала OAD-04 с уже состоявшимся утверждением PR #63 (D-01) — **выполнена 2026-12-17 (W-2.0-CLOSE)**; остаются реализация принятых требований изоляции секретов (D-02) в W-2.1; (б) staging PG16/17 и пароли LOGIN-ролей (D-11) обязательны до staging-прогонов W-2.2+ и не блокируют проектирование W-2.1.0 или локальную эфемерную работу W-2.1.1; (в) D-05…D-10 нормализованы в документации W-2.0-CLOSE и **не являются входным блокером W-2.1.0**; соответствующие ID/терминология обязательны до связанных тестовых гейтов W-2.2…W-2.4. Отдельное разрешение владельца на W-2.1.0 и отдельно на реализацию W-2.1.1 обязательно.
3. Незакрытых технических блокеров, требующих изменения SQL-контракта v1.5.1 или перепроектирования, не обнаружено.

---

**Историческая фиксация на момент первоначального отчёта W-2.0 (2026-12-17):** W-2.0 завершён; реализация W-2.1 не начиналась; на тот момент изменения кода, SQL, миграций, CI, веток, commit и push в рамках W-2.0 не выполнялись. Последующая публикация документационных изменений в отдельной review-ветке описана в §14 и не меняет этот исторический факт. Отдельное разрешение владельца на W-2.1 по-прежнему обязательно.

---

## 14. Финальное закрытие W-2.0 (пост-приёмка; внесено W-2.0-CLOSE 2026-12-17)

| Параметр | Значение |
|---|---|
| Принятие W-2.0 | Владелец слил PR #65 «docs(w-2.0): publish readiness documents and fix booking ID collision» 2026-12-17T05:31:40Z; merge-коммит `86271a12aaa756fb73ef56079bdacb4966baee31` — актуальный HEAD `main`. Принятие W-2.0 не является разрешением на W-2.1/W-2.2 и не заменяет отдельные разрешения по каждому подэтапу (§9; правило P1-4 v1.0.1). |
| Состав PR #65 | 8 файлов: 6 документов W-2.0 (включая настоящий отчёт) + минимальный фикс генерации booking-ID (`web/lib/server/booking.ts`, `web/tests/booking.test.ts`); SQL, миграции и CI не изменялись. |
| Условие (а) §13 — D-01 | **Выполнено 2026-12-17 (W-2.0-CLOSE):** реестр `OPEN_ARCHITECTURE_DECISIONS.md`, журнал `DECISION-LOG.md` (записи D-OAD-01…04) и статусные строки комплекта `transactional-core-oad-decisions-v1.0/` синхронизированы с фактом утверждения — merge PR #63 от 2026-12-16 (`b1dfd3b`). Повторное утверждение OAD-04 не запрашивалось. |
| Условие (а) §13 — D-02 | Принято владельцем 2026-12-17: изоляция TAC-секретов по окружениям (см. `W2_OPEN_DECISIONS.md` D-02). Реализация — в W-2.1. |
| Замечания N-1…N-3 финального аудита W-2.0 | Исходные формулировки не найдены в репозитории, PR #65, комментариях, ревью или issues. По решению владельца от 2026-12-17 замечания считаются утраченными и неактуальными; их содержание не реконструируется и не переносится в W-2.1 как требования. Если первоисточник будет найден позднее, он регистрируется как новое замечание с повторной оценкой актуальности. |
| Остающиеся гейты | D-11 (staging PG16/17 + пароли LOGIN-ролей) — до staging-прогонов W-2.2+; отдельное разрешение владельца требуется для каждого подэтапа; D-05…D-10 — документальная нормализация выполнена в настоящей корректировке, не блокирует W-2.1.0 и должна соблюдаться при соответствующих тестовых гейтах. W-2.1 и W-3 не начаты. |

Закрытие W-2.0 фиксирует документационное состояние; архитектура TAC/Transaction Manager, SQL-контракт v1.5.1, RLS и security-контракт настоящими правками не изменялись (изменены только Markdown-документы).

Приложение: все проверенные SHA, пути, функции и SQL-объекты перечислены выше с точными файл:строка. Дополнительные точные ссылки — в остальных пяти документах комплекта.


## 15. Уточнение OAD-04 / TC-0301 после решения OD-08 (2026-12-17)

Владелец принял вариант A: TAC secret provisioning является отдельной доверенной операцией provisioning-adapter, а не schema migration через `infra/txcore/migrate.py`. Существующий runner остаётся ограниченным фазовым реестром TC-0101…TC-0108; `migration.schema_migrations` остаётся фазовым журналом W-1. Provisioning не записывает в этот журнал строку TC-0301 или значение секрета. Безопасные метаданные фиксируются отдельным протоколом. Подробный нормативный addendum — OAD-04 §16 и D-OAD-04-rev1 в DECISION-LOG.md.

Исправленные семь документов W-2.1.0 в каталоге `w2-1-secret-provisioning/` являются каноническими версиями и заменяют опубликованные `*.corrected.md` копии в `audit-evidence/`. W-2.1.0 остаётся документальным этапом; adapter не реализован. W-2.1.1 не начинается без отдельного разрешения владельца.


## 16. Формальная приёмка W-2.1.0 (2026-12-17)

**Статус: ПРИНЯТ ВЛАДЕЛЬЦЕМ / FORMALLY ACCEPTED.** Основание: независимая повторная проверка исправлений B-01/H-01/M-01/M-02; решение владельца OD-08 — вариант A; публикация канонических документов и синхронизация OAD-04/W-2 через PR #67, слитый в main коммитом 1b0ae9e52c691c5c8f3e4e6ff1369d5c79b1656a.

| Контроль | Результат |
|---|---|
| B-01 — отдельный provisioning-adapter; migration runner не передаёт секрет | PASS — описано в DESIGN §4.A; реализация отложена до W-2.1.1 |
| H-01 — TAC lifecycle отделён от паролей 8 LOGIN-ролей | PASS — контур B вне W-2.1; D-11 остаётся внешней зависимостью для staging |
| M-01 — пять принципалов и модель файла 0600 | PASS — единая модель; механизм доставки остаётся OD-05 |
| M-02 — корректная характеристика source tree evidence | PASS |
| OD-08 — вариант A | ПРИНЯТ владельцем; зафиксирован как D-OAD-04-rev1 / D-14 |
| Канонические документы | 7 исправленных документов находятся в w2-1-secret-provisioning/; evidence сохранены в audit-evidence/ |
| GitHub CI PR #67 | PASS — 5 workflow runs, 20 jobs, все completed/success: CI (2), W-0.1 Backup/PITR (10), W-0.1 Migrations PG16/17 (2), W-0.1 L1 Matrix (2), W-1 Database Foundation PG16/17 (4) |
| Diff PR #67 | 25 файлов, только документация и audit evidence; codeChanges = 0 |
| Слияние | PR #67 merged; main = 1b0ae9e52c691c5c8f3e4e6ff1369d5c79b1656a |

**Ограничения и остаточные условия:** W-2.1.0 является read-only audit/design/documentation этапом; он не доказывает работоспособность provisioning-adapter, поскольку adapter не реализован и секреты не создавались. OD-01…OD-07 остаются открытыми/отложенными в пределах, указанных в W2_1_0_OPEN_DECISIONS.md; в частности OD-05 (доставка/владение deployment-файлом) и OD-03 (разделение принципалов/dual control) должны быть закрыты до соответствующих реализационных операций. D-11 нужен до staging-прогонов последующих этапов, но не блокировал W-2.1.0.

**Решение по следующему этапу:** W-2.1.0 закрыт и принят. **W-2.1.1 НЕ начат и НЕ разрешён настоящей записью.** Перед его началом требуется отдельное явное разрешение владельца на конкретный объём W-2.1.1; обязательны локальные эфемерные PG16/17, fail-closed и секрет-гигиена. Staging/Production, реальные секреты, KMS/Vault и PostgreSQL LOGIN credentials остаются вне текущего разрешения.

## Current-state supplement — 2026-12-20

Verified baseline: `6a390a94ff57a718a5faf9b680ecd3dec37bbc4a`.

W-1 SQL foundation and isolated PostgreSQL CI evidence exist; this is not staging/production deployment evidence. PR #69 provides a limited W-2.1.1a provisioning adapter and does not close the full keyring lifecycle or OD-05. PRs #80–#102 add OFQ-1 preflight and helper contracts/tests; they do not establish a mutating SQL executor or production adapters for key registry, durable nonce storage, approval issuance/revocation, external audit or hold enforcement. Complete TAC issuer/session binding and Transaction Manager integration in `web/` were not verified. W-3 Tenant API/migration and subscription runtime were not verified as implemented in the application. CI evidence is isolated test evidence, not operational verification or independent security acceptance. OD-05 remains open unless superseded by a newer explicit owner decision.
