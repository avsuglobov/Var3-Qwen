# RUN_REPORT — 2026-12-26-run-002: независимый полный аудит проекта в main

**База:** `main` @ `338685f285629ebe1a45ffdf2e6877d0f839a65e` (2026-12-26T14:46:36Z)
**Ветка аудита:** `audit/full-project-main-audit-2026-12-26` (создана от того же SHA)
**Инициатива:** владелец (техзадание «VAR3-QWEN — INDEPENDENT FULL PROJECT AUDIT OF MAIN», 2026-12-26)
**Охват:** весь проект в main — инвентаризация, архитектура, backend, frontend, API, БД, интеграции, безопасность, tenant isolation, SaaS readiness.

---

## 1. Резюме прогона

Впервые аудит выполнен **с живым PostgreSQL 16.4 в среде аудита** (portable-бинарь zonky embedded-postgres; в run-001 pg-контур был BLOCKED). Это позволило проверить production-путь (`AIWS_DB_DRIVER=postgres`) runtime-уровня, полный жизненный цикл Tenant и изоляцию данных.

**Главный результат: обнаружен КРИТИЧЕСКИЙ дефект AUDIT-008 — runtime-пробой межтенантной изоляции данных на production-драйвере PostgreSQL.** Два независимых тенанта (A и B), каждый со своим подтверждённым Tenant + выделенным Workspace, фактически читают, перезаписывают и удаляют данные друг друга через `/api/collections/*`: все данные обоих тенантов физически лежат в ОДНОЙ строке `workspace_kv` (`workspace_id='default'`, ключ `aiws-db-v2`), тогда как их собственные workspace-строки остаются пустыми. Причина: контекст workspace (AsyncLocalStorage), устанавливаемый `guardApi`/`guardV1` через `als.enterWith`, не достигает продолжения обработчика маршрута в реальном runtime Next.js 15 (в юнит-тестах без Next — достигает; проверено отдельным экспериментом `evidence/als-experiment.out`). Слой store при пустом ALS откатывается к `DEFAULT_WORKSPACE_ID` — общий пул данных для всех арендаторов.

Позитивные результаты: typecheck 0 ошибок; 1476/1529 юнит-тестов зелёные; production-сборка проходит; PostgreSQL-контур (миграции, tenant lifecycle, commercial runtime) — интеграционные тесты PASS с живой СУБД; durable-авторизация (SQL-резолвер tenant/membership/platform operator) работает и fail-closed; CSRF-Origin, rate-limits, lockout, шифрование секретов, TAC-гейт — подтверждены runtime; 9 из 19 e2e-наборов зелёные.

## 2. Выполненные проверки и статусы

| # | Проверка | Статус | Доказательство |
|---|---|---|---|
| 1 | Typecheck (`tsc --noEmit`) | **PASS** (0 ошибок, 14.5 c) | `evidence/typecheck.out` |
| 2 | Юнит-тесты (`vitest run`, без PG) | **FAIL** (1476 passed / 4 failed / 49 skipped; файлы: hooks×2, tac-keys×2, tenant-authorization-guard×1) | `evidence/vitest-summary.out` |
| 3 | Юнит-тесты tac-keys + интеграционные tenant-lifecycle + saas-commercial-runtime (живой PG 16.4) | **PASS** (6+14 тестов) | `evidence/vitest-summary.out` |
| 4 | Production-сборка (`next build`) | **PASS** | `evidence/build.out` |
| 5 | Запуск сервера без TAC-keyring | **FAIL по ожиданию** — `process.exit(1)`, fail-closed (AUDIT-002 подтверждён) | `evidence/server-startup-tac-rejection.log` |
| 6 | Запуск сервера с TAC (file, открытый режим) | **PASS** (Ready 624ms, /api/health 200) | `evidence/probe-file-driver-a.out` |
| 7 | Запуск сервера на PostgreSQL (production-контур) | **PASS** (Ready 573ms; потребовал настоящий пароль БД — fail-closed production guard сработал) | `evidence/server-pg-startup.log` |
| 8 | Жизненный цикл Tenant: bootstrap → operator grant (скрипт) → register (202 pending) → activate (200) → first-workspace (201) | **PASS** (A и B) | `evidence/probe-tenant-lifecycle.out` |
| 9 | Операторские маршруты (`/api/platform/tenants/pending`) | **PASS** (200 после гранта; до гранта — 503) | `evidence/probe-tenant-lifecycle.out` |
| 10 | **Изоляция данных tenant A/B (collections, IDOR, запись, удаление)** | **FAIL — КРИТИЧЕСКИЙ пробой (AUDIT-008)** | `evidence/probe-isolation-b2.out`, `probe-isolation-cross-tenant.out`, `pg-workspace-kv-state.out` |
| 11 | Hostile switch A→workspace B | **PASS** (403, durable-резолвер) | `evidence/probe-isolation-b2.out` |
| 12 | Список workspace пользователя A не раскрывает B | **PASS** | там же |
| 13 | Неаутентифицированный доступ к данным | **PASS** (401) | там же |
| 14 | v1 API с привязанным к workspace ключом | **FAIL** — данные пишутся в default-workspace, не в привязанный (AUDIT-009) | `probe-isolation-b2.out`, `pg-workspace-kv-state.out` |
| 15 | Публичный приём вебхука на PostgreSQL | **PASS** (200 с верным секретом) | `evidence/probe-tenant-lifecycle.out` (B9) |
| 16 | Публичный приём вебхука на file-драйвере | **FAIL** — 404 для существующего hook (AUDIT-010) | `probe-file-driver-a.out`, `e2e-api.out` |
| 17 | Авторизованный режим на file-драйвере | **FAIL** — все data-маршруты 403/503 (AUDIT-011) | `evidence/probe-file-driver-session.out` |
| 18 | CSRF (чужой Origin) | **PASS** (403) | `evidence/probe-csrf-headers.out` |
| 19 | Rate limits (login 10/мин на IP; перебор) | **PASS** (401×8 → 429) | `probe-file-driver-session.out` |
| 20 | Cookie-флаги (HttpOnly, SameSite=Lax; Secure по HTTPS/env) | **PASS** | `evidence/probe-csrf-headers.out` |
| 21 | Утечка хэшей пользователей (AUDIT-001) | **PASS — ИСПРАВЛЕНО** (поля только id/login/role/createdAt, runtime) | `probe-tenant-lifecycle.out` (B3) |
| 22 | default-namespace без membership (AUDIT-005) | **PASS — ИСПРАВЛЕНО** (403 «Активное Workspace не выбрано», fail-closed) | `probe-file-driver-session.out` |
| 23 | 19 e2e-наборов браузерных/REST | **9 PASS / 8 FAIL / 1 BLOCKED** (см. §4) | `evidence/e2e-*.out` |
| 24 | Заголовки безопасности уровня приложения | **NOT APPLICABLE** (на уровне nginx: X-Frame-Options DENY, nosniff, HSTS, CSP; CSP с unsafe-inline) | `deploy/nginx/aiws.conf` |

## 3. Изоляция тенантов — детали критического дефекта (AUDIT-008)

Сценарий (полный протокол — `evidence/probe-isolation-cross-tenant.out` и `probe-isolation-b2.out`):

1. Tenant B (сессия в wsB, после switch) создаёт лид `LD-SEC1` «СЕКРЕТ-B-тенант» c заметкой «приватные данные тенанта B» — 201.
2. Tenant A (сессия в wsA) читает `GET /api/collections/leads/LD-SEC1` — **200 с полным телом** (value 777, note «приватные данные тенанта B»).
3. Tenant A перезаписывает запись — 200; Tenant B видит свою запись переименованной в «ПЕРЕЗАПИСАНО-А».
4. (Ранее, probe b2) Tenant A удалил лид B (`LD-AUD2`) — 204; списки/уведомления/профиль компании у A и B идентичны (`D_notifA_equals_B: true`).

БД (доказательство размещения): `workspace_kv` — все данные обоих тенантов в `default | aiws-db-v2` (16362 б); строки wsA/wsB (`aiws-db-v2@@ws:<uuid>`) — пустые снимки по 396 б.

Корневая причина: `guardApi` (`web/lib/server/auth.ts`) устанавливает ALS-контекст через `enterWorkspaceContext` до первого await, `guardV1` — после await; в реальном runtime Next.js 15 (production build) `enterWith` не достигает продолжения обработчика — `currentWorkspaceId()` в `getServerStore().api` возвращает null → `apiOf(DEFAULT_WORKSPACE_ID)` → общий пул. Юнит-тесты проходят потому, что маршруты вызываются напрямую в vitest без Next-обвязки; все e2e-наборы работают в открытом режиме (default workspace), поэтому пробой не покрыт ни одним контуром. Рабочий паттерн в кодовой базе есть: публичные маршруты используют `runWithWorkspace(ws, fn)` (ALS `.run()`), и он работает (вебхук B9 — 200).

## 4. e2e-наборы (19 запущенных)

| Набор | Итог | Причина падения |
|---|---|---|
| api | **FAIL** (42 ok / 4 fail) | публичный webhook 404 на file-драйвере (AUDIT-010) |
| crm | **PASS** (36) | — |
| tasks | **PASS** (25) | — |
| leads | **PASS** (32) | — |
| calendar | **PASS** (28) | — |
| training | **PASS** (38) | — |
| onboarding-wizard | **PASS** (21) | — |
| security-r4 / r4b / r5 | **PASS** (22/9/16) | — |
| overview | **FAIL** | устаревший локатор `[data-kpi="Лиды за период"]` (AUDIT-003) |
| dialogs | **FAIL** (54 ok / 3 fail) | контраст WCAG AA (3.35/4.42 — реальная a11y-регрессия), контракт «Ответ ИИ» |
| agents | **FAIL** (34 ok) | waitForFunction timeout на тексте «в разработке» (контракт AI) |
| documents | **FAIL** (19 ok) | waitForFunction timeout на «в разработке» (контракт AI-саммари) |
| ops | **FAIL** (35 ok / 2 fail) | бейдж «Бета» отсутствует (дрейф UI) |
| system | **FAIL** (55 ok / 1 fail) | отступы диалога ключей 0px |
| shell | **FAIL** (23 ok / 4 fail) | a11y-регрессии: skip-link, фокус-кольцо, шрифт AppSerif без кириллицы, /team redirect |
| clean-start | **FAIL** (17 ok / 1 fail) | текст 503 ai_not_configured (контракт) |
| a11y | **BLOCKED** | набор требует собственный PostgreSQL-сервис (`AIWS_DB_DRIVER=postgres` в наборе) |
| прочие | **NOT RUN** | вне области (задача аудита — основные модули) |

AUDIT-003 (дрейф e2e) подтверждён и расширен; реальные a11y-регрессии (контраст dialogs, skip-link, фокус-кольцо, кириллица в шрифте) продолжают «тонуть» в шуме.

## 5. Статусы предыдущих дефектов (run-001) на текущем SHA

| ID | Прошлый статус | Текущий статус | Комментарий |
|---|---|---|---|
| AUDIT-001 (passHash утечка) | CONFIRMED | **FIXED** (runtime: поля id/login/role/createdAt; код: явный маппинг `toPublic`) | проверено на PG-runtime, `probe-tenant-lifecycle.out` B3 |
| AUDIT-002 (TAC не документирован) | CONFIRMED | **CONFIRMED** | env-примеры/DEPLOY.md/harness не содержат AIWS_TAC_*; runtime exit(1) воспроизведён |
| AUDIT-003 (дрейф e2e) | CONFIRMED | **CONFIRMED** (расширен) | 8 FAIL-наборов + a11y BLOCKED |
| AUDIT-004 (tac-keys без skip-guard) | CONFIRMED | **CONFIRMED** (частично) | без PG падает ECONNREFUSED; с PG 14 тестов PASS |
| AUDIT-005 (default-namespace) | CONFIRMED | **FIXED** (W-3.1 fail-closed) | 403 «Активное Workspace не выбрано» |
| AUDIT-006 (холодный кэш membership) | CONFIRMED | **FIXED** (авторизация) | роль только из durable-резолвера; memberCache — мёртвый код |
| AUDIT-007 (harness kill(null)) | CONFIRMED | **FIXED** | stopServer(null)-guard + финализатор с проверкой |

Новые дефекты: **AUDIT-008 (Critical)**, **AUDIT-009 (High)**, **AUDIT-010 (High)**, **AUDIT-011 (High)**, **AUDIT-012 (Medium)** — полный текст в `DEFECT_REGISTER.md`.

## 6. Ограничения прогона

- Внешние интеграции (amoCRM, VK, Avito, Telegram-боты, IMAP-почта, ЮKassa) — NOT RUN (нет тестовых учётных данных внешних систем).
- Нагрузочные испытания — NOT RUN.
- Тенанты suspended/closed runtime-сценарии — NOT RUN (проверены кодом и интеграционным тестом активации).
- e2e-набор a11y — BLOCKED (требует собственный PG-сервис набора).
- Скриншоты браузера не фиксировались (headless-среда; текстовые протоколы).

## 7. Воспроизводимость

Команды, окружение (включая рецепт portable PostgreSQL 16.4) — `TEST_ENVIRONMENT.md` (раздел run-002). Контроль целостности: `SHA256SUMS.txt` (34 файла evidence).
