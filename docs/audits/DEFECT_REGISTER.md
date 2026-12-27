# DEFECT_REGISTER — единый реестр дефектов аудита Var3-Qwen

**Ведётся с:** 2026-12-22 · **Правило:** ID постоянны и переиспользуются; повторно обнаруженная проблема НЕ получает новый ID. Классификация: Critical / High / Medium / Low / Informational. Статусы: OPEN / CONFIRMED / FIXED / WONT-FIX / NOT REPRODUCIBLE.
**Последняя актуализация:** 2026-12-26 (run-002, main @ 338685f) — перепроверены все предыдущие дефекты на текущем SHA; добавлены AUDIT-008…012.

Исторические регистры (`docs/audits/w2-0-final-audit/FINDINGS_REGISTER.md` — F-01…F-09) сохраняются как есть; их ID в этот реестр не переносятся (другая шкала, другой охват).

---

## AUDIT-001 — Medium — Security — раскрытие хэш-материала пользователей через API

- **Статус:** **FIXED** (run-002: код — явный маппинг `toPublic` → {id, login, role, createdAt}; runtime на postgres: `B3_users_fields: ["id","login","role","createdAt"]`; bootstrap-ответ `{ok, user{id,login,role}}`).
- **Где (было):** `web/app/api/auth/users/route.ts` — тождественный `toPublic`.
- **История:** CONFIRMED (2026-12-22-run-001) → FIXED (2026-12-26-run-002, runtime+код).

## AUDIT-002 — High — Deployment/Operations — обязательный TAC-keyring не задокументирован; задокументированный путь запуска не работает

- **Статус:** **CONFIRMED (повторно, run-002)** — `web/.env.example`, `.env.production.example`, `DEPLOY.md`, `web/README.md`, docker-compose, `web/e2e/lib/harness.mjs` не содержат `AIWS_TAC_KEYRING_PATH`/`AIWS_TAC_ENV` (grep — 0). Runtime воспроизведён на main @ 338685f: без переменных `next start` завершается `process.exit(1)` (evidence/server-startup-tac-rejection.log). e2e-наборы стартуют только потому, что аудитор экспортировал TAC-переменные в env процесса.
- **История:** CONFIRMED (run-001) → CONFIRMED (run-002, изменений нет).

## AUDIT-003 — Medium — Quality/Process — дрейф e2e-наборов от UI и контрактов main

- **Статус:** **CONFIRMED (расширен, run-002)**. Из 19 запущенных наборов: 8 FAIL + 1 BLOCKED (a11y требует собственный PG-сервис). Конкретика текущего SHA: overview — устаревший локатор `[data-kpi="Лиды за период"]`; dialogs — контраст WCAG AA 3.35/4.42 (реальная a11y-регрессия) + контракт «Ответ ИИ»; agents/documents — timeout ожидания текста «в разработке» (контракт AI изменён); ops — отсутствие «Бета»-бейджей; system — отступы диалога 0px; shell — skip-link/фокус-кольцо/кириллица AppSerif//team-redirect (a11y-регрессии продолжаются с run-001); clean-start — текст 503; api — 4 падения публичных вебхуков на file (см. AUDIT-010).
- **История:** CONFIRMED (run-001, 5/12 наборов) → CONFIRMED (run-002, 8/19 + 1 BLOCKED).

## AUDIT-004 — Low — Testing — tac-keys юнит-тест требует живой PostgreSQL без skip-guard

- **Статус:** **CONFIRMED (повторно, run-002)** — без PG: `ECONNREFUSED` (2 падения из 1529). С живым PG 16.4 в среде: 14/14 тестов PASS — дефект именно в отсутствии skip-гаранта по `DATABASE_URL`.
- **История:** CONFIRMED (run-001) → CONFIRMED (run-002; тесты сами PASS при наличии СУБД).

## AUDIT-005 — Medium — SaaS design — default-namespace доступен любому аутентифицированному без membership

- **Статус:** **FIXED (run-002, W-3.1 fail-closed)** — runtime на file-драйвере: сессия без workspace → все data-маршруты 403 «Активное Workspace не выбрано; доступ к данным Tenant запрещён»; workspaces-discovery требует PG. default как «рабочий» namespace для аутентифицированных закрыт. (Сопутствующее следствие доступности — AUDIT-011.)
- **История:** CONFIRMED (run-001) → FIXED (run-002).

## AUDIT-006 — Medium — AuthZ — холодный кэш membership-ролей откатывается к глобальной роли

- **Статус:** **FIXED (run-002, в авторизационном пути)** — `apiContextOf` берёт роль только из ALS, установленного durable-резолвером guardApi; глобальная роль и `memberCache` в авторизации не участвуют. Остаток: `membershipRoleCached`/`memberCache` (`web/lib/server/workspaces/index.ts:176-191`) — мёртвый код (потребителей вне модуля нет) — рекомендовано удаление (Informational).
- **История:** CONFIRMED (run-001) → FIXED (run-002; мёртвый код — остаток).

## AUDIT-007 — Low — DX/Test harness — падение финализации при внешнем BASE_URL

- **Статус:** **FIXED (run-002, код)** — `stopServer(child)` guarded (`if (!child?.pid) return`), финализатор `if (server && server.exitCode === null) stopServer(server)`.
- **История:** CONFIRMED (run-001) → FIXED (run-002, код).

---

## AUDIT-008 — Critical — Tenant isolation — runtime-пробой межтенантной изоляции данных (общий default-workspace)

- **Статус:** **CONFIRMED (runtime, 2026-12-26-run-002, postgres-контур)**
- **Где:** `web/lib/server/auth.ts` (`guardApi`: `enterWorkspaceContext` до первого await, но `als.enterWith` не достигает продолжения обработчика маршрута в runtime Next.js 15 production); `web/lib/server/store.ts` (`apiOf(currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID)` — откат к default при пустом ALS); `web/lib/server/api-keys.ts` (`guardV1`: enterWith после await).
- **Суть:** в реальном сервере Next.js (production build) workspace-контекст, установленный guard-ами через `AsyncLocalStorage.enterWith`, НЕ распространяется на обработчик маршрута. Все data-операции выполняются в DEFAULT_WORKSPACE_ID. Доказано на живом PostgreSQL: строки workspace_kv тенантов A и B — пустые снимки (396 б); ВСЕ данные обоих тенантов — в одной строке `workspace_kv(workspace_id='default', key='aiws-db-v2')` (16362 б). Cross-tenant CRUD: пользователь A читает (200, полное тело с приватной заметкой), перезаписывает (200), удаляет (204) записи тенанта B; списки/уведомления/профиль компании у A и B идентичны.
- **Шаги воспроизведения (кратко):** bootstrap-админ → грант оператора → создать пользователей A и B → каждый регистрирует тенант → оператор активирует → каждый провижинит первый workspace → login+switch → B создаёт лид → A: GET /api/collections/leads/<id-B> → 200 с телом; PUT → 200; DELETE → 204.
- **Ожидаемое:** 404/403 на доступ к чужой записи; данные в workspace тенанта.
- **Фактическое:** 200/200/204; данные в default.
- **Доказательства:** `runs/2026-12-26-run-002/evidence/probe-isolation-b2.out`, `probe-isolation-cross-tenant.out`, `probe-isolation-c.out`, `pg-workspace-kv-state.out`, `als-experiment.out`.
- **Влияние на пользователя:** любой клиент видит и может изменить/удалить данные любого другого клиента.
- **Влияние на SaaS:** блокирует запуск в принципе; противоречит целевой модели изоляции.
- **Рекомендация:** установить контекст рабочим паттерном `runWithWorkspace(ws, () => handler())` (ALS.run — уже используется в публичных маршрутах и работает: вебхук B9 — 200) вместо enterWith в guard-ах; добавить обязательный e2e-тест изоляции (два пользователя/два workspace на реальном сервере) в CI; для юнит-контура — тест через next-подобную обвязку.
- **Впервые обнаружено:** 2026-12-26-run-002. **Не воспроизводилось ранее:** run-001 проверял изоляцию на file-драйвере сценариями с прямым вызовом (юнит-стиль) и 18/18 PASS — пробой Next-runtime не был покрыт.

## AUDIT-009 — High — API (v1) — данные запроса по workspace-привязанному API-ключу пишутся/читаются в default-workspace

- **Статус:** **CONFIRMED (runtime + юнит-провал, run-002)**
- **Где:** `web/lib/server/api-keys.ts` (`guardV1` вызывает `enterWorkspaceContext` после `await import(...)`/`resolveRuntimeTenantRequestContext` — по тем же причинам ALS не достигает `withV1`-обработчика); маршруты `/api/v1/*`.
- **Суть/доказательства:** юнит-тест «installs the durable Tenant context for a valid explicitly bound API key» падает (`workspaceContext()` → null); runtime на postgres: лид, созданный через v1-ключ, привязанный к wsA, обнаружен в `workspace_kv(default, 'aiws-db-v2')`. v1-список читает общий пул.
- **Влияние:** функциональная некорректность v1 API + доступ держателя ключа к данным default-пула.
- **Рекомендация:** тот же run()-паттерн; юнит-тест уже существует и корректно фиксирует дефект — включить в gate.
- **Впервые обнаружено:** 2026-12-26-run-002.

## AUDIT-010 — High — Public routes — публичные маршруты (webhooks и др.) возвращают 404 на file/sqlite-драйверах

- **Статус:** **CONFIRMED (runtime, run-002)**
- **Где:** `web/lib/server/workspaces/index.ts` (`publicRouteWorkspace`: `const pg = await pgDriver(); if (!pg) return null;` — «file/sqlite do not provide durable Tenant authorization»).
- **Суть/доказательства:** создание хука — 201; публичный приём с верным секретом — **404 «Вебхук не найден»** на file-драйвере (probe-file-driver-a: A1_receive_with_secret_status 404; e2e api.check: 4 FAIL-проверки приёма; юнит-падения hooks.test.ts ×2). На postgres — 200 (PASS).
- **Влияние:** dev/демо/e2e-среды (file/sqlite) не могут принимать вебхуки; деплой на sqlite/file — функциональный тупик публичного API.
- **Рекомендация:** честный 503 с пояснением «драйвер не поддерживает публичные маршруты» (вместо 404) и/или документировать ограничение; долгосрочно — решить судьбу file/sqlite (см. AUDIT-011).
- **Впервые обнаружено:** 2026-12-26-run-002.

## AUDIT-011 — High — Deployment — авторизованный режим приложения неработоспособен на file/sqlite (документированный дефолт — тупик)

- **Статус:** **CONFIRMED (runtime, run-002)**
- **Где:** дизайн W-3.1 (tenant-авторизация и workspace-discovery требуют PostgreSQL) vs `web/.env.example` (`AIWS_DB_DRIVER=sqlite` — дефолт без указания «demo-only»).
- **Суть/доказательства:** на file-драйвере после bootstrap+login: все data-маршруты 403 «Активное Workspace не выбрано»; `/api/workspaces` — 503 «Tenant Workspace discovery requires the PostgreSQL control plane»; `/api/auth/users` — 503 «Проверка полномочий платформенного оператора временно недоступна»; switch — 503 (probe-file-driver-session.out). Свежая установка по документированному примеру (sqlite) после создания первого админа не может ничего сделать.
- **Влияние:** воспроизводимость деплоя по документации = тупик; в связке с AUDIT-002 «задокументированный запуск» невозможен двумя независимыми способами.
- **Рекомендация:** в env-примерах пометить sqlite/file как demo-only (или вернуть поддержку: оперативный fallback-резолвер для file/sqlite); DEPLOY.md — обязательность postgres + DATABASE_URL для рабочего контура.
- **Впервые обнаружено:** 2026-12-26-run-002.

## AUDIT-012 — Medium — SaaS onboarding — отсутствует публичная саморегистрация учётных записей

- **Статус:** **CONFIRMED (инвентаризация маршрутов, run-002)**
- **Где:** `web/app/api/auth/*` — только bootstrap (первый админ), login, logout, profile, sessions, status, totp, users (только платформенный оператор). `/api/tenants/register` требует уже существующую сессию.
- **Суть:** новый SaaS-посетитель не может создать себе учётную запись: аккаунты создаёт только платформенный оператор через `/api/auth/users`. Воронка «саморегистрация → тенант → активация оператором» не начинается с первого шага. (Интеграционный тест создаёт пользователей библиотечной функцией напрямую — HTTP-пути нет.)
- **Влияние на SaaS:** масштабирование клиентской базы требует ручного создания каждой учётной записи оператором.
- **Рекомендация:** спроектировать публичный signup (с captcha/подтверждением email по выбору владельца) до коммерческого запуска; как минимум — документировать текущую операторскую модель онбординга.
- **Впервые обнаружено:** 2026-12-26-run-002.

---

## Сводка (после run-002)

| Критичность | Кол-во | ID |
|---|---|---|
| Critical | 1 | AUDIT-008 |
| High | 4 | AUDIT-002, AUDIT-009, AUDIT-010, AUDIT-011 |
| Medium | 2 | AUDIT-003, AUDIT-012 |
| Low | 1 | AUDIT-004 |
| Informational | 0 (остаток: мёртвый кэш AUDIT-006) | — |
| FIXED в текущем main | 4 | AUDIT-001, AUDIT-005, AUDIT-006, AUDIT-007 |
