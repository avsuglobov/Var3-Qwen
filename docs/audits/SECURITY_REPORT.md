# SECURITY_REPORT — Var3-Qwen (main @ 338685f, аудит 2026-12-26, run-002)

Полные протоколы — `runs/2026-12-26-run-002/evidence/`; сводка прогона — `runs/2026-12-26-run-002/security-results.md`.

## 1. Итоговая оценка

| Область | Статус | Комментарий |
|---|---|---|
| Authentication | **PASS** | scrypt+соль; сессии HttpOnly/Lax/TTL; lockout login+IP; задержка перебора; 2FA TOTP + backup-коды (юнит PASS) |
| Authorization (durable) | **PASS** | SQL-резолвер tenant/membership/workspace на каждый запрос; роль только из резолвера; fail-closed 403/503 |
| **Tenant data isolation** | **FAIL — CRITICAL** | **AUDIT-008: данные всех тенантов в общем default-пуле; cross-tenant CRUD подтверждён** |
| API-key authorization | **PARTIAL/FAIL** | привязка ключа к workspace обязательна (PASS), но данные v1 идут в default (AUDIT-009) |
| IDOR | **FAIL** | через общий пул (следствие AUDIT-008) |
| CSRF | **PASS** | Origin-проверка в middleware для state-changing /api/* (кроме hook/v1); 403 подтверждён |
| Rate limiting | **PASS** | login 10/мин/IP, webhook 120/мин, pay 30/мин; 429+Retry-After runtime |
| Session management | **PASS** | TTL 7д; logout удаляет токен; 2FA-сессии; Secure-флаг по HTTPS/env |
| Secrets | **PASS** | AES-256-GCM с AAD; мастер-ключ обязателен в prod (блок старта); TAC-keyring fail-closed |
| Заголовки | **PASS (nginx-слой)** | XFO DENY, nosniff, Referrer-Policy, HSTS, CSP (с unsafe-inline) |
| SQL-injection | **PASS** | параметризация повсеместно (код-ревью; runtime-проба поиска) |
| XSS | **PASS (runtime NOT RUN повторно)** | React-экранирование; dangerouslySetInnerHTML нет (run-001) |
| SSRF / десериализация | **NOT RUN** | внешние интеграции без стендов; флаг для следующего прогона |
| Файлы/attachments | **PASS (код) / NOT RUN (runtime)** | blobs по workspace_id (pg) — зависит от того же ALS (AUDIT-008 класс) |
| Зависимости (CVE) | **NOT RUN** | npm audit не входил в прогон; рекомендация CI |
| Утечки в логах | **PASS** | сообщения без значений секретов |

## 2. Критические проблемы безопасности (порядок устранения)

1. **AUDIT-008 (Critical)** — межтенантный доступ к данным через общий default-пул (ALS-обрыв в Next-runtime). Любой аутентифицированный участник любого тенанта читает/изменяет/удаляет данные всех тенантов (доказано: чтение тела «СЕКРЕТ-B-тенант» пользователем A, перезапись, удаление).
2. **AUDIT-009 (High)** — v1 API пишет данные в default вместо workspace привязки ключа.
3. **AUDIT-002 (High, эксплуатационный)** — обязательный TAC-keyring не документирован → воспроизводимый деплой невозможен; fail-closed работает, но не объяснён нигде в env-примерах/DEPLOY.
4. **AUDIT-010/011 (High)** — file/sqlite: публичные маршруты 404 + авторизованный режим 403/503 — эксплуатационные тупики при «документированном дефолте» sqlite.

## 3. Позитивная механика (подтверждено runtime)

- Fail-closed гейты: TAC, мастер-ключ, пароль БД в production, 503 при инициализации, 403 без workspace, 401 без сессии.
- Lockout/429/CSRF/HttpOnly — все сработали в пробах.
- Платформенный оператор — отдельная грант-модель с двухсторонним подтверждением (approved_by ≠ executed_by ≠ target) и иммутабельными approval-записями с триггером-стражем в БД.

## 4. Рекомендации

1. Немедленно устранить AUDIT-008: перевести установку контекста на рабочий паттерн `runWithWorkspace(ws, () => handler())` (обёртка всего обработчика) вместо `enterWith` в guard-е — как уже сделано в публичных маршрутах; добавить e2e-изоляционный тест «два пользователя/два workspace на реальном сервере» в обязательный CI.
2. Ввести e2e-пробу изоляции в CI (не только юнит) — юнит-контур пропустил дефект.
3. Документировать TAC/DB/master-ключ переменные (AUDIT-002).
4. Провести npm audit и включить в CI.
5. Проверить SSRF-поверхности внешних интеграций в следующем прогоне (стенды).
