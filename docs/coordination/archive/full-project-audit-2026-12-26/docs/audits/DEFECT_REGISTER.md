# DEFECT_REGISTER — единый реестр дефектов аудита Var3-Qwen

**Ведётся с:** 2026-12-22 · **Правило:** ID постоянны и переиспользуются; повторно обнаруженная проблема НЕ получает новый ID. Классификация: Critical / High / Medium / Low / Informational. Статусы: OPEN / CONFIRMED / FIXED / WONT-FIX / NOT REPRODUCIBLE.
**Последняя актуализация:** 2026-12-27 (run-003, main @ a3126226) — все дефекты перепроверены на актуальном SHA (run-003: полная матрица изоляции 12 сценариев + e2e-подмножество + runtime-пробы); статистика e2e run-002 скорректирована (9 PASS / 9 FAIL / 1 BLOCKED, 19 наборов — см. runs/2026-12-27-run-003/e2e-statistics-correction.md).

Исторические регистры (`docs/audits/w2-0-final-audit/FINDINGS_REGISTER.md` — F-01…F-09) сохраняются как есть; их ID в этот реестр не переносятся (другая шкала, другой охват).

---

## AUDIT-001 — Medium — Security — раскрытие хэш-материала пользователей через API

- **Статус:** **FIXED** (run-002: код — явный маппинг `toPublic` → {id, login, role, createdAt}; runtime на postgres: `B3_users_fields: ["id","login","role","createdAt"]`; bootstrap-ответ `{ok, user{id,login,role}}`). **Повторно подтверждён в run-003 на main @ a3126226** (bootstrap/login-поля: id/login/role — хэшей нет; `runs/2026-12-27-run-003/evidence/probe-file-driver.out` F1).
- **Где (было):** `web/app/api/auth/users/route.ts` — тождественный `toPublic`.
- **История:** CONFIRMED (2026-12-22-run-001) → FIXED (2026-12-26-run-002, runtime+код) → FIXED подтверждён (2026-12-27-run-003).

## AUDIT-002 — High — Deployment/Operations — обязательный TAC-keyring не задокументирован; задокументированный путь запуска не работает

- **Статус:** **CONFIRMED (повторно, run-003, main @ a3126226)** — grep по `web/.env.example`, `.env.production.example`, `DEPLOY.md`, `web/README.md`, docker-compose, `web/e2e/lib/harness.mjs` — 0 упоминаний AIWS_TAC_*; runtime без переменных — `next start` завершается `process.exit(1)` (runs/2026-12-27-run-003/evidence/server-startup-tac-rejection.log; дополнительно воспроизведена fail-closed-ветка на некорректном keyring-секрете).
- **История:** CONFIRMED (run-001) → CONFIRMED (run-002) → CONFIRMED (run-003, актуальный SHA).

## AUDIT-003 — Medium — Quality/Process — дрейф e2e-наборов от UI и контрактов main

- **Статус:** **CONFIRMED (расширен, run-002; повторно подтверждён подмножеством 5/19 в run-003 на main @ a3126226)**. Из 19 запущенных наборов run-002 (корректива статистики run-003 — см. e2e-statistics-correction.md): **9 FAIL + 1 BLOCKED** (a11y требует собственный PG-сервис). Конкретика: overview — устаревший локатор `[data-kpi="Лиды за период"]`; dialogs — контраст WCAG AA 3.35/4.42 (реальная a11y-регрессия) + контракт «Ответ ИИ»; agents/documents — timeout ожидания текста «в разработке» (контракт AI изменён); ops — отсутствие «Бета»-бейджей; system — отступы диалога 0px; shell — skip-link/фокус-кольцо/кириллица AppSerif//team-redirect; clean-start — текст 503; api — 4 падения публичных вебхуков на file (см. AUDIT-010). Повторная проверка run-003: crm PASS(36), api FAIL (та же причина), overview FAIL (тот же локатор), clean-start FAIL (тот же контракт AI), a11y BLOCKED — идентично run-002 (web/ между базами идентичен).
- **История:** CONFIRMED (run-001, 5/12 наборов) → CONFIRMED (run-002, 9/19 + 1 BLOCKED) → CONFIRMED (run-003, подмножество 5/5 идентично).

## AUDIT-004 — Low — Testing — tac-keys юнит-тест требует живой PostgreSQL без skip-guard

- **Статус:** **CONFIRMED (повторно, run-003, main @ a3126226)** — без PG: падение входит в «Tests 4 failed» (1476 passed / 49 skipped); с живым PG 16.4 в среде: 14/14 PASS (runs/2026-12-27-run-003/evidence/tac-keys-pg.out). Дефект — именно в отсутствии skip-гаранта по `DATABASE_URL`.
- **История:** CONFIRMED (run-001) → CONFIRMED (run-002) → CONFIRMED (run-003, актуальный SHA).

## AUDIT-005 — Medium — SaaS design — default-namespace доступен любому аутентифицированному без membership

- **Статус:** **FIXED (run-002, W-3.1 fail-closed; повторно подтверждён в run-003 на main @ a3126226)** — runtime на file-драйвере: сессия без workspace → все data-маршруты 403 «Активное Workspace не выбрано; доступ к данным Tenant запрещён» (runs/2026-12-27-run-003/evidence/probe-file-driver.out F3); workspaces-discovery требует PG. default как «рабочий» namespace для аутентифицированных закрыт. (Сопутствующее следствие доступности — AUDIT-011.)
- **История:** CONFIRMED (run-001) → FIXED (run-002) → FIXED подтверждён (run-003).

## AUDIT-006 — Medium — AuthZ — холодный кэш membership-ролей откатывается к глобальной роли

- **Статус:** **FIXED (run-002, в авторизационном пути; run-003 — без регрессий: код web/ неизменен, runtime-авторизация — роль из durable-резолвера, hostile switch 403)** — `apiContextOf` берёт роль только из ALS, установленного durable-резолвером guardApi; глобальная роль и `memberCache` в авторизации не участвуют. Остаток: `membershipRoleCached`/`memberCache` (`web/lib/server/workspaces/index.ts:176-191`) — мёртвый код (потребителей вне модуля нет) — рекомендовано удаление (Informational).
- **История:** CONFIRMED (run-001) → FIXED (run-002) → FIXED подтверждён (run-003; мёртвый код — остаток).

## AUDIT-007 — Low — DX/Test harness — падение финализации при внешнем BASE_URL

- **Статус:** **FIXED (run-002, код; run-003 — без регрессий: все 5 e2e-наборов прогонов завершились штатно)** — `stopServer(child)` guarded (`if (!child?.pid) return`), финализатор `if (server && server.exitCode === null) stopServer(server)`.
- **История:** CONFIRMED (run-001) → FIXED (run-002, код) → FIXED подтверждён (run-003).

---

## AUDIT-008 — Critical — Tenant isolation — runtime-пробой межтенантной изоляции данных (общий default-workspace)

- **Статус:** **CONFIRMED (runtime, 2026-12-26-run-002, postgres-контур; ПОВТОРНО ПОДТВЕРЖДЁН 2026-12-27-run-003 на main @ a3126226 — полная матрица 12 сценариев §3 техзадания run-003: cross-tenant read 200 / overwrite 200 / delete 204; списки и уведомления A и B идентичны; все данные в `workspace_kv(default,'aiws-db-v2')`)**
- **Где:** `web/lib/server/auth.ts` (`guardApi`: `enterWorkspaceContext` до первого await, но `als.enterWith` не достигает продолжения обработчика маршрута в runtime Next.js 15 production); `web/lib/server/store.ts` (`apiOf(currentWorkspaceId() ?? DEFAULT_WORKSPACE_ID)` — откат к default при пустом ALS); `web/lib/server/api-keys.ts` (`guardV1`: enterWith после await).
- **Суть:** в реальном сервере Next.js (production build) workspace-контекст, установленный guard-ами через `AsyncLocalStorage.enterWith`, НЕ распространяется на обработчик маршрута. Все data-операции выполняются в DEFAULT_WORKSPACE_ID. Доказано на живом PostgreSQL: строки workspace_kv тенантов A и B — пустые снимки (396 б); ВСЕ данные обоих тенантов — в одной строке `workspace_kv(workspace_id='default', key='aiws-db-v2')` (16362 б). Cross-tenant CRUD: пользователь A читает (200, полное тело с приватной заметкой), перезаписывает (200), удаляет (204) записи тенанта B; списки/уведомления/профиль компании у A и B идентичны.
- **Шаги воспроизведения (кратко):** bootstrap-админ → грант оператора → создать пользователей A и B → каждый регистрирует тенант → оператор активирует → каждый провижинит первый workspace → login+switch → B создаёт лид → A: GET /api/collections/leads/<id-B> → 200 с телом; PUT → 200; DELETE → 204.
- **Ожидаемое:** 404/403 на доступ к чужой записи; данные в workspace тенанта.
- **Фактическое:** 200/200/204; данные в default.
- **Доказательства:** `runs/2026-12-26-run-002/evidence/probe-isolation-b2.out`, `probe-isolation-cross-tenant.out`, `probe-isolation-c.out`, `pg-workspace-kv-state.out`, `als-experiment.out`.
- **Влияние на пользователя:** любой клиент видит и может изменить/удалить данные любого другого клиента.
- **Влияние на SaaS:** блокирует запуск в принципе; противоречит целевой модели изоляции.
- **Рекомендация:** установить контекст рабочим паттерном `runWithWorkspace(ws, () => handler())` (ALS.run — уже используется в публичных маршрутах и работает: вебхук B9 — 200) вместо enterWith в guard-ах; добавить обязательный e2e-тест изоляции (два пользователя/два workspace на реальном сервере) в CI; для юнит-контура — тест через next-подобную обвязку.
- **Впервые обнаружено:** 2026-12-26-run-002. **Повторная проверка:** 2026-12-27-run-003 (runs/2026-12-27-run-003/evidence/probe-isolation-matrix.out — S1…S12; скрипт — evidence/probes/probe-isolation-matrix.mjs). **Не воспроизводилось ранее:** run-001 проверял изоляцию на file-драйвере сценариями с прямым вызовом (юнит-стиль) и 18/18 PASS — пробой Next-runtime не был покрыт.
- **Нюанс run-003:** поиск (`/api/search`, driverSearch) не возвращает чужих записей, при том что списки/GET/PUT/DELETE — сквозные (см. RUN_REPORT run-003 §5).

## AUDIT-009 — High — API (v1) — данные запроса по workspace-привязанному API-ключу пишутся/читаются в default-workspace

- **Статус:** **CONFIRMED (runtime + юнит-провал, run-002; ПОВТОРНО ПОДТВЕРЖДЁН run-003 на main @ a3126226 — v1-лид создан ключом, привязанным к wsA, размещён в `default | aiws-db-v2`; v1-список возвращает записи обоих тенантов; юнит-тест guardV1 падает — входит в «Tests 4 failed»)**
- **Где:** `web/lib/server/api-keys.ts` (`guardV1` вызывает `enterWorkspaceContext` после `await import(...)`/`resolveRuntimeTenantRequestContext` — по тем же причинам ALS не достигает `withV1`-обработчика); маршруты `/api/v1/*`.
- **Суть/доказательства:** юнит-тест «installs the durable Tenant context for a valid explicitly bound API key» падает (`workspaceContext()` → null); runtime на postgres: лид, созданный через v1-ключ, привязанный к wsA, обнаружен в `workspace_kv(default, 'aiws-db-v2')`. v1-список читает общий пул.
- **Влияние:** функциональная некорректность v1 API + доступ держателя ключа к данным default-пула.
- **Рекомендация:** тот же run()-паттерн; юнит-тест уже существует и корректно фиксирует дефект — включить в gate.
- **Впервые обнаружено:** 2026-12-26-run-002. **Повторная проверка:** 2026-12-27-run-003 (evidence/probe-isolation-matrix.out S9; evidence/vitest-summary.out).

## AUDIT-010 — High — Public routes — публичные маршруты (webhooks и др.) возвращают 404 на file/sqlite-драйверах

- **Статус:** **CONFIRMED (runtime, run-002; повторно подтверждён run-003 на main @ a3126226 — file: создание хука 201 (hook-804fe8ee) → приём с верным секретом 404 «Вебхук не найден»)**
- **Где:** `web/lib/server/workspaces/index.ts` (`publicRouteWorkspace`: `const pg = await pgDriver(); if (!pg) return null;` — «file/sqlite do not provide durable Tenant authorization»).
- **Суть/доказательства:** создание хука — 201; публичный приём с верным секретом — **404 «Вебхук не найден»** на file-драйвере (probe-file-driver-a: A1_receive_with_secret_status 404; e2e api.check: 4 FAIL-проверки приёма; юнит-падения hooks.test.ts ×2). На postgres — 200 (PASS).
- **Влияние:** dev/демо/e2e-среды (file/sqlite) не могут принимать вебхуки; деплой на sqlite/file — функциональный тупик публичного API.
- **Рекомендация:** честный 503 с пояснением «драйвер не поддерживает публичные маршруты» (вместо 404) и/или документировать ограничение; долгосрочно — решить судьбу file/sqlite (см. AUDIT-011).
- **Впервые обнаружено:** 2026-12-26-run-002. **Повторная проверка:** 2026-12-27-run-003 (runs/2026-12-27-run-003/evidence/probe-file-driver.out F7/F8).

## AUDIT-011 — High — Deployment — авторизованный режим приложения неработоспособен на file/sqlite (документированный дефолт — тупик)

- **Статус:** **CONFIRMED (runtime, run-002; повторно подтверждён run-003 на main @ a3126226 — file: workspaces/users/switch 503, data-маршруты 403 после логина)**
- **Где:** дизайн W-3.1 (tenant-авторизация и workspace-discovery требуют PostgreSQL) vs `web/.env.example` (`AIWS_DB_DRIVER=sqlite` — дефолт без указания «demo-only»).
- **Суть/доказательства:** на file-драйвере после bootstrap+login: все data-маршруты 403 «Активное Workspace не выбрано»; `/api/workspaces` — 503 «Tenant Workspace discovery requires the PostgreSQL control plane»; `/api/auth/users` — 503 «Проверка полномочий платформенного оператора временно недоступна»; switch — 503 (probe-file-driver-session.out). Свежая установка по документированному примеру (sqlite) после создания первого админа не может ничего сделать.
- **Влияние:** воспроизводимость деплоя по документации = тупик; в связке с AUDIT-002 «задокументированный запуск» невозможен двумя независимыми способами.
- **Рекомендация:** в env-примерах пометить sqlite/file как demo-only (или вернуть поддержку: оперативный fallback-резолвер для file/sqlite); DEPLOY.md — обязательность postgres + DATABASE_URL для рабочего контура.
- **Впервые обнаружено:** 2026-12-26-run-002. **Повторная проверка:** 2026-12-27-run-003 (runs/2026-12-27-run-003/evidence/probe-file-driver.out F3–F6).

## AUDIT-012 — Medium — SaaS onboarding — отсутствует публичная саморегистрация учётных записей

- **Статус:** **CONFIRMED (инвентаризация маршрутов, run-002; повторно подтверждён run-003 на main @ a3126226 — каталог `web/app/api/auth/` без изменений: публичного signup нет)**
- **Где:** `web/app/api/auth/*` — только bootstrap (первый админ), login, logout, profile, sessions, status, totp, users (только платформенный оператор). `/api/tenants/register` требует уже существующую сессию.
- **Суть:** новый SaaS-посетитель не может создать себе учётную запись: аккаунты создаёт только платформенный оператор через `/api/auth/users`. Воронка «саморегистрация → тенант → активация оператором» не начинается с первого шага. (Интеграционный тест создаёт пользователей библиотечной функцией напрямую — HTTP-пути нет.)
- **Влияние на SaaS:** масштабирование клиентской базы требует ручного создания каждой учётной записи оператором.
- **Рекомендация:** спроектировать публичный signup (с captcha/подтверждением email по выбору владельца) до коммерческого запуска; как минимум — документировать текущую операторскую модель онбординга.
- **Впервые обнаружено:** 2026-12-26-run-002. **Повторная проверка:** 2026-12-27-run-003 (инвентаризация каталога маршрутов).

---

## Сводка (после run-003, main @ a3126226)

| Критичность | Кол-во | ID | Статус (× прогонов подтверждения) |
|---|---|---|---|
| Critical | 1 | AUDIT-008 | CONFIRMED (run-002 + run-003, полная матрица) |
| High | 4 | AUDIT-002, AUDIT-009, AUDIT-010, AUDIT-011 | CONFIRMED (оба прогона) |
| Medium | 2 | AUDIT-003, AUDIT-012 | CONFIRMED (оба прогона) |
| Low | 1 | AUDIT-004 | CONFIRMED (оба прогона) |
| Informational | 0 (остаток: мёртвый кэш AUDIT-006) + 5 новых наблюдений run-003 вне реестра (см. runs/2026-12-27-run-003/coverage-gap-report.md §3) | — | — |
| FIXED (подтверждены повторно run-003) | 4 | AUDIT-001, AUDIT-005, AUDIT-006, AUDIT-007 | FIXED подтверждён |

Новые ID в run-003 не назначались: повторно обнаруженных проблем — без изменений (правило реестра); новые наблюдения (SSRF-поверхность, отсутствие suspend/close-маршрутов, неподключённость entitlement-гейтов, поведение поиска, привязка сессии при повторном логине, хронология SHA main 2026-12-27: a3126226 → временно 338685f2 → снова a3126226) вынесены в coverage-gap-report как требования к CORE/UI и решения владельца — вне шкалы дефектов реестра (по классификации — наблюдения аудита, а не подтверждённые дефекты с шагами воспроизведения; назначение ID — решение владельца при ревью).
