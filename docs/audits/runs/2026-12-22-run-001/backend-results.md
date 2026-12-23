# Backend — результаты (2026-12-22-run-001)

**База:** `main` @ `16d9470c` · окружение: Node v24.23.0, npm 11.21.3, без Docker/PostgreSQL (root отсутствует).

## 1. Сборка и статические проверки

| Проверка | Команда | Результат | Вердикт |
|---|---|---|---|
| Typecheck | `npx tsc --noEmit` | exit 0, 0 ошибок | PASS (evidence/typecheck.log) |
| Юнит-тесты | `npx vitest run` | **1234 passed / 1 failed / 7 skipped** (96 файлов; 45.7–46.9s) | PASS с 1 BLOCKED (evidence/vitest-full.log) |
| Prod-сборка | `npx next build` | exit 0; все маршруты; middleware 35.4 kB; предупреждение «next start does not work with output: standalone» | PASS с оговоркой (Informational, см. AUDIT-002) |

Единственный провал vitest: `tests/tac-keys.test.ts > W-2.1.1c PostgreSQL HMAC byte-parity` — `connect ECONNREFUSED ::1:5432 / 127.0.0.1:5432` (тест требует живой PostgreSQL; skip-guard отсутствует → **AUDIT-004**).

## 2. Runtime-поведение сервера

| Сценарий | Факт | Вердикт |
|---|---|---|
| Старт `next start` без `AIWS_TAC_KEYRING_PATH`/`AIWS_TAC_ENV` | `[TAC] startup rejected; terminating server (fail-closed)` → `process.exit(1)` (evidence/server-startup-tac-rejection.log) | **FAIL → AUDIT-002** (сам гейт корректен; не задокументирован) |
| Старт с корректным TAC-keyring (0600, JSON, tac-YYYYMM-dev-001) | `Ready in 571ms`; `/api/health` 200; `/api/debug` 200 (при `AIWS_DEBUG=1`) | PASS |
| REST-контракт (CRUD/batch/complete/справочники/export/import/reset) | 45 ok в e2e:api до обрыва на финальном шаге | PASS (обрыв — AUDIT-007, harness-баг при внешнем BASE_URL, не продукт) |
| Ошибки слоя данных → HTTP | `errorResponse`: ApiError→400/404/409/422/503/429; прочее → 500 «Внутренняя ошибка сервиса» | PASS (код + наблюдение 500 при 400-валидации лида в раннем payload — подтверждает honest 500-границу) |
| `/api/debug` без `AIWS_DEBUG=1` | 404 (задокументированное отключение этапа 19) | PASS |
| Планировщики (auto-sync, mail, telegram, due, calendar, reports, outbound, workflows, backups, digest) | стартуют в `instrumentation.register()`; идемпотентность заявлена; runtime-верификация тиков — NOT RUN (нужны внешние системы) | NOT RUN |

## 3. Код-ревью ключевых подсистем

| Подсистема | Файл | Наблюдения |
|---|---|---|
| Auth/roles | `lib/server/auth.ts` | scrypt+timingSafe, lockout логин+IP (5→15мин), растущая задержка 0.25с×n (max 2s), роли admin/manager/viewer, guardApi ставит ALS-контекст ДО первого await — корректно |
| Workspace context | `lib/server/workspaces/context.ts` | AsyncLocalStorage; `runWithoutWorkspace` для глобального реестра; известный риск ALS↔setTimeout решён (`runWithWorkspace` в колбэках, ws фиксируется при постановке в очередь — postgres.ts:95) |
| Реестр workspaces | `lib/server/workspaces/index.ts` | PostgreSQL race «bootstrap обгоняет init» исправлен (`whenReady`); дефект smoke-теста №2 (FK workspace_kv) исправлен (`ensureWorkspace('default')`) |
| Хранилище | `lib/server/store.ts`, `storage/*` | namespace-суффикс `@@ws:<id>`; pg write-behind очередь с классификацией ретраев (RETRYABLE_PG_CODES), идемпотентные операции, flush-on-shutdown |
| Поиск | `search/index.ts` | PG: tsvector 'russian' + GIN строго per-workspace; file/sqlite: поиск для именованных workspace честно null (документированное ограничение) |
| Бэкапы | `lib/server/backups.ts` | full-copy только для системного суперадмина (`guardSystemApi`: админ default-workspace или legacy-админ) — ревью без runtime |
| Ошибки/логи | маршруты | консистентный `{code,message,detail?}`; внутренние ошибки логируются без секретов; `[TAC]`-сообщения не содержат material |

## 4. Аудит-логирование

- `/api/v1` — все вызовы (успех и отказы) в `auth.audit` (≤200, префикс ключа, без самого ключа) — подтверждено runtime (v1-probe2).
- Действия пользователей — `logAudit` (login/bootstrap/users); проверка выборочно: создание пользователя логируется («Создана учётная запись…», без паролей).

## 5. Ограничения

- PostgreSQL-контур (миграции, workspace_kv, blobs, write-behind, flush-on-shutdown) — **BLOCKED** (нет СУБД в среде); верифицировано статически.
- Конкурентность/нагрузка — NOT RUN.
- Интеграционные планировщики с внешними системами (mail/telegram/vk/avito) — NOT RUN (нужны тестовые учётки внешних систем; использование боевых запрещено регламентом).
