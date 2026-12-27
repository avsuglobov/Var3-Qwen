# security-results — 2026-12-26-run-002

**Среда:** изолированная песочница, тестовые учётные записи, PostgreSQL 16.4 portable, без production-данных.

## 1. Runtime-пробы (все на main @ 338685f)

| Проверка | Статус | Доказательство |
|---|---|---|
| Authentication (bootstrap/login/logout; scrypt; сессии TTL 7d) | **PASS** | probe-tenant-lifecycle.out |
| Lockout: 5 неудач пары логин+IP, 15 мин | **PASS** (401×8 → 429 по IP-лимиту) | probe-file-driver-session.out |
| Rate limits: login 10/мин/IP; webhook 120/мин; pay 30/мин | **PASS** (429 + Retry-After) | там же; middleware.ts |
| CSRF-Origin: чужой Origin → 403; без Origin — мимо слоя | **PASS** | probe-csrf-headers.out |
| Cookie: HttpOnly; SameSite=Lax; Secure по HTTPS/env | **PASS** | там же |
| TAC-keyring гейт: нет env → exit(1) fail-closed | **PASS** (механизм) | server-startup-tac-rejection.log |
| Production-config гейт: PG без пароля/общеизвестный → блок запуска | **PASS** | server-pg-startup.log (первая попытка с trust-пользователем) |
| Master-key политика (prod без ключа — блок) | **PASS** (код+сообщение запуска) | там же |
| Утечка хэшей пользователей (AUDIT-001) | **PASS — исправлено** | probe-tenant-lifecycle.out (поля без хэшей) |
| IDOR межтенантный | **FAIL — КРИТИЧЕСКИЙ (AUDIT-008)** | probe-isolation-*.out |
| Изоляция default-namespace (AUDIT-005) | **PASS — исправлено (fail-closed 403)** | probe-file-driver-session.out |
| Заголовки безопасности приложения | **NOT APPLICABLE (nginx-слой)**: X-Frame-Options DENY, X-Content-Type-Options, Referrer-Policy, HSTS, CSP (unsafe-inline для script/style) | deploy/nginx/aiws.conf |
| SQL-injection | **PASS** (параметризованные запросы повсеместно; LIKE-проба поиска не выявила инъекций) | код-ревью; runtime-проба search |
| XSS | **PASS с оговоркой** (React-экранирование; dangerouslySetInnerHTML не используется — run-001; не перепроверено в этом прогоне: NOT RUN повторно) | — |
| Секреты в логах | **PASS** (сообщения об ошибках без значений; TAC/мастер-ключ не выводятся) | server-*.log |

## 2. Tenant isolation — сводка

- **Авторизационная граница (durable SQL): PASS** — membership/tenant/workspace резолвер, активные статусы, epochs, платформенный оператор отдельно; hostile switch 403; списки workspace не раскрывают чужие.
- **Граница данных: FAIL — КРИТИЧЕСКИЙ** — см. AUDIT-008: ALS-контекст теряется в Next-runtime; все авторизованные запросы читают/пишут общий default-пул.
- **Публичные маршруты (вебхуки/оплата/виджет)**: привязка workspace через реестр `aiws-route:*` в workspace_kv default + `resolvePublicRouteTenantWorkspace` — на postgres работает (200 с верным секретом, 401 без/неверного, 404 неизвестного); на file/sqlite — 404 всего (AUDIT-010).

## 3. Зависимости с известными уязвимостями

`npm audit` не выполнялся в этом прогоне (NOT RUN); package-lock содержит next 15.0.x, react 19, pg 8.23, better-sqlite3 12 — проверка CVE оставлена владельцу (рекомендация: `npm audit --omit=dev` в CI). run-001 фиксировал dependabot-обновления parse5/jsdom (PR #126 merged).

## 4. Прочее

- 2FA/TOTP + backup codes — юнит-тесты PASS; runtime-вход с 2FA — NOT RUN.
- API-keys: one-time секрет, хэш-хранение, prefix, workspace-привязка обязательна, аудит вызовов v1 — PASS (код+юнит); runtime-привязка данных ключа к workspace — **FAIL (AUDIT-009)**.
- Файловые операции (attachments/blobs) — параметризованы по workspace (postgres.ts) — код PASS; runtime-изоляция блобов — NOT RUN (лежит на том же ALS-механизме — под AUDIT-008).

## 5. Вывод

Механика безопасности аутентификации/лимитов/секретов зрелая и подтверждена runtime. **Критическая проблема — не аутентификация, а авторизация данных: изоляция tenant на data-слое отсутствует в runtime (AUDIT-008).** До устранения использовать систему в мультитенантном production нельзя.
