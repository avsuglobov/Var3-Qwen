# api-results — 2026-12-26-run-002

**База:** main @ 338685f · 130+ route.ts (полный перечень в PROJECT_COMPONENT_INVENTORY.md).

## 1. Инвентаризация API (группы)

auth (bootstrap/login/logout/profile/sessions/status/totp/users), collections (14 коллекций CRUD + batch + complete), reference, tenants (register/first-workspace), platform (tenants pending/activate, support/incidents), workspaces (+switch), search, data (demo/import/export/reset), export/[collection], ai (check/config/reply/status/teach/traces/transcribe/doc-summary), analytics (ai/csat), api-keys (+audit/[id]), audit-log (+export), events, notifications (+digest/smtp/test), backups (+workspace/download/restore), billing (claim/invoices/payments/settings/usage/test), pay/[token]/start, rate/[token], widget/[token] (config/messages/rate), hook/[id] (+messenger/telegram/payments по workspaceId), hooks, webhooks (avito/vk), integrations (sync/credentials/amocrm/check/auto-sync/runs), mail (poll/accounts/test/settings/reply/ai), telegram (bots/test/webhook/poll/reply/ai), vk/avito (config/test), calendar (accounts/ics/sync), crm (config/sync/test), routing/rules, workflows/test-run, onboarding/knowledge, outbound, company-profile, debug, health, book (slug/execute), v1 (leads/notifications/tasks).

## 2. Runtime-проверенные контракты (postgres-контур)

| Endpoint | Метод | Тест | Ожидание | Факт |
|---|---|---|---|---|
| /api/auth/bootstrap | POST | создание первого админа | 200 + cookie | 200 ✓ |
| /api/auth/login | POST | вход; перебор | 200 / 429 после лимита | ✓ |
| /api/auth/users | GET/POST | список/создание (оператор) | 200/201 без хэшей | ✓ (поля id/login/role/createdAt) |
| /api/tenants/register | POST | регистрация тенанта | 202 pending | ✓ |
| /api/platform/tenants/activate | POST | активация оператором | 200 active | ✓ |
| /api/tenants/first-workspace | POST | первый workspace | 201 + привязка сессии | ✓ |
| /api/workspaces (+switch) | GET/POST | список/переключение; враждебное | 200 / 403 | ✓ |
| /api/collections/leads | GET/POST | списки/создание | изоляция A/B | **ПРОБОЙ: общие данные (AUDIT-008)** |
| /api/collections/leads/[id] | GET/PUT/DELETE | IDOR | 404 | **200/204 кросс-тенант (AUDIT-008)** |
| /api/v1/leads | GET/POST | ключ к workspace | данные ws привязки | **данные в default (AUDIT-009)** |
| /api/hook/[id] | POST | публичный вебхук (pg) | 200 с секретом / 401 без | ✓ 200/401/404 |
| /api/events, /api/company-profile | GET | изоляция | свои данные | **общие (AUDIT-008)** |
| /api/search, /api/export | GET | изоляция | свои данные | **общие (AUDIT-008)** |
| /api/health | GET | health | 200 | ✓ |

## 3. Коды ответов и ошибки

Единый error-catalog (ApiError → HTTP) — юнит-тест PASS; 400/401/403/404/409/413/429/503 наблюдались runtime с корректными телами `{code, message}`.

## 4. Совместимость Frontend ↔ Backend

e2e-наборы (crm/tasks/leads/calendar/training и др.) — REST-контракт совместим (9/19 зелёные). Дрейфы: AI-ответ без провайдера («в разработке» → иная формулировка), виджет «Бета», текст 503 (AUDIT-003).

## 5. Идемпотентность/повторы

- Webhook — идемпотентность по телу (документировано); повторный POST 200 (не проверялось в этом прогоне — NOT RUN).
- bootstrap — 409 duplicate при повторе ✓ (runtime).
- Tenant register — replayed: true при повторе ✓ (интеграционный тест).

## 6. Вывод по API

Контракты и коды дисциплинированы; durable-авторизация маршрутов работает. **Но основная data-поверхность collections/v1/search/export в авторизованном мультенантном режиме работает с общим пулом default-workspace — изоляция endpoint-уровня отсутствует в runtime (AUDIT-008/009).** Публичные маршруты: PASS на postgres, FAIL на file/sqlite (AUDIT-010).
