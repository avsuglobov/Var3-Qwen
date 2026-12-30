# Перепроверка дефектов реестра — run-003 (main @ a3126226)

Полная перепроверка всех дефектов `DEFECT_REGISTER.md` на актуальном main. Для каждого: статус, метод, доказательство. Детали сценариев — `RUN_REPORT.md` §5–§6; полные протоколы — `evidence/`.

## AUDIT-008 — Critical — межтенантная изоляция данных

- **Статус:** **CONFIRMED (повторно, runtime, 2026-12-27-run-003, main @ a3126226)**
- **Метод:** полная матрица 12 сценариев §3 техзадания на чистой БД (portable PG 16.4, драйвер postgres, production-сборка): два тенанта A/B (register 202 → activate 200 → first-workspace 201 → switch 200), приватные записи (201), собственное чтение (200/200).
- **Результат:** A читает лид B — **200 с приватной заметкой**; A перезаписывает лид B — **200**, B видит подменённый контент; A удаляет лид B — **204**, запись исчезает у владельца; B симметрично удаляет лид A (204); **списки A и B идентичны**; уведомления идентичны; v1-лид (ключ привязан к wsA) размещён в default-пуле; **все маркеры (лиды A, секрет B, v1-лид, мишень удаления) — в единственной строке `workspace_kv(default,'aiws-db-v2')` (2298 б)**.
- **Доказательства:** `evidence/probe-isolation-matrix.out` (S1–S12, P1–P10), скрипт `evidence/probes/probe-isolation-matrix.mjs`.
- **Отличия от run-002:** нет (код web/ идентичен — единственное отличие main — infra/txcore/run-l1-matrix.sh). Поведение воспроизведено в точности; дополнительный нюанс — поиск (driverSearch) не возвращает чужих записей, списки/GET — возвращают.

## AUDIT-009 — High — v1 API: данные по workspace-ключу пишутся/читаются из default

- **Статус:** **CONFIRMED (повторно, runtime + юнит)**
- **Метод/результат:** v1-ключ создан в сессии A (workspace wsA активен; POST /api/api-keys 201, ключ привязан к wsA по контракту); POST /api/v1/leads → 201 (LD-0001); SQL: лид размещён в `default | aiws-db-v2`; GET /api/v1/leads → возвращает записи ОБОИХ тенантов из общего пула. Юнит-тест `tests/tenant-authorization-guard.test.ts` «installs the durable Tenant context for a valid explicitly bound API key» — падает (входит в 4 failed vitest) — дефект зафиксирован собственным тест-контуром проекта.
- **Доказательства:** `evidence/probe-isolation-matrix.out` (S9), `evidence/vitest-summary.out`.

## AUDIT-010 — High — публичные маршруты 404 на file/sqlite

- **Статус:** **CONFIRMED (повторно, runtime)**
- **Метод/результат:** file-драйвер, открытый режим: POST /api/hooks {name} → 201 (hook-804fe8ee, секрет выдан); POST /api/hook/hook-804fe8ee с верным `X-Webhook-Secret` → **404 «Вебхук не найден»** (publicRouteWorkspace на file/sqlite возвращает null — «file/sqlite do not provide durable Tenant authorization»). На postgres тот же контракт — 200 (run-002 B9).
- **Доказательства:** `evidence/probe-file-driver.out` (F7/F8).

## AUDIT-011 — High — авторизованный режим неработоспособен на file/sqlite

- **Статус:** **CONFIRMED (повторно, runtime)**
- **Метод/результат:** file-драйвер после bootstrap+login (200): GET /api/workspaces → 503 «Tenant Workspace discovery requires the PostgreSQL control plane»; GET /api/auth/users → 503 «Проверка полномочий платформенного оператора временно недоступна»; POST /api/workspaces/switch → 503; data-маршруты → 403 «Активное Workspace не выбрано». Свежая установка по документированному дефолту — тупик.
- **Доказательства:** `evidence/probe-file-driver.out` (F3–F6).

## AUDIT-002 — High — обязательный TAC-keyring не документирован

- **Статус:** **CONFIRMED (повторно)**
- **Метод/результат:** grep `AIWS_TAC_KEYRING_PATH|AIWS_TAC_ENV` по `web/.env.example`, `.env.production.example`, `DEPLOY.md`, `web/README.md`, docker-compose, `web/e2e/lib/harness.mjs` — **0 упоминаний** на main @ a3126226. Runtime: `next start` без переменных → `[TAC] startup rejected; terminating server (fail-closed)` → **exit code 1**. Дополнительно run-003 воспроизвёл и «malformed»-ветку валидации keyring (некорректный secret — отказ запуска) — fail-closed подтверждён на трёх состояниях.
- **Доказательства:** `evidence/server-startup-tac-rejection.log`; grep-протоколы в RUN_REPORT §6.

## AUDIT-003 — Medium — дрейф e2e-наборов

- **Статус:** **CONFIRMED (повторно, e2e-подмножество 5/19)**
- **Метод/результат:** crm — PASS (36); api — FAIL (публичные вебхуки на file, = AUDIT-010); overview — FAIL (устаревший локатор `[data-kpi="Лиды за период"]`); clean-start — FAIL (контракт AI 503 «в разработке»); a11y — BLOCKED (набор требует собственный PG-сервис). Результаты идентичны run-002 (web/ не менялся); статистика run-002 скорректирована: 19 = 9 PASS / 9 FAIL / 1 BLOCKED (см. `e2e-statistics-correction.md`).
- **Доказательства:** `evidence/e2e-crm.out`, `evidence/e2e-api.out`, `evidence/e2e-overview.out`, `evidence/e2e-clean-start.out`, `evidence/e2e-a11y.out`.

## AUDIT-012 — Medium — нет публичной саморегистрации

- **Статус:** **CONFIRMED (повторно, инвентаризация маршрутов)**
- **Метод/результат:** `web/app/api/auth/` — bootstrap, login, logout, profile, sessions, status, totp, users (операторский). Публичного signup нет; `/api/tenants/register` требует существующую сессию. SaaS-воронка не начинается с первого шага.
- **Доказательства:** инвентаризация каталога маршрутов на main @ a3126226 (RUN_REPORT §6).

## AUDIT-004 — Low — tac-keys без skip-гаранта по DATABASE_URL

- **Статус:** **CONFIRMED (повторно)**
- **Метод/результат:** без PG — падение входит в «Tests 4 failed»; с живым PG 16.4 — **14/14 PASS** (`evidence/tac-keys-pg.out`). Дефект — именно в отсутствии skip-гаранта.
- **Доказательства:** `evidence/vitest-summary.out`, `evidence/tac-keys-pg.out`.

## FIXED — повторные подтверждения (требование: FIXED допускается только при повторной проверке)

| ID | Повторная проверка run-003 | Результат |
|---|---|---|
| AUDIT-001 (утечка хэшей) | runtime file-драйвер: bootstrap/login-ответ | **FIXED подтверждён** — поля id/login/role (пароль/хэш отсутствуют) |
| AUDIT-005 (default-namespace) | runtime file-драйвер: data-маршруты сессии без workspace | **FIXED подтверждён** — 403 «Активное Workspace не выбрано» |
| AUDIT-006 (холодный кэш ролей) | код web/ неизменен с run-002 (фикс в авторизации) + runtime-поведение авторизации (hostile switch 403, роль из durable-резолвера во всех пробах) | **FIXED подтверждён** (без регрессий) |
| AUDIT-007 (harness kill(null)) | код web/ неизменен с run-002; все 5 e2e-наборов run-003 завершились штатно (финализатор не падал) | **FIXED подтверждён** (без регрессий) |

## Сводка после run-003

| Критичность | Кол-во | ID |
|---|---|---|
| Critical | 1 | AUDIT-008 (CONFIRMED ×2 прогона) |
| High | 4 | AUDIT-002, AUDIT-009, AUDIT-010, AUDIT-011 |
| Medium | 2 | AUDIT-003, AUDIT-012 |
| Low | 1 | AUDIT-004 |
| FIXED (подтверждены повторно) | 4 | AUDIT-001, AUDIT-005, AUDIT-006, AUDIT-007 |
| Informational | 0 (+5 новых наблюдений run-003 вне реестра, см. coverage-gap-report §3) | — |
