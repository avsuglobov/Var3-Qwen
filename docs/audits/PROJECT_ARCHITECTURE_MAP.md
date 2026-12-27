# PROJECT_ARCHITECTURE_MAP — Var3-Qwen (main @ 338685f, аудит 2026-12-26)

## 1. Фактическая архитектура

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ Next.js 15 App Router (web/) — единое приложение (SSR + API routes)        │
│                                                                            │
│  Клиент (React 19):                                                        │
│   app/(app)/* — 16 разделов (overview, crm, leads, tasks, calendar,        │
│     dialogs, docs, agents, training, team, analytics, integrations,          │
│     storage, supply, support, platform/tenants, settings, help)            │
│   Публичные: /pay/[id], /rate/[token], /widget/[token], /book/[slug]        │
│   state: zustand + @tanstack/react-query; UI: Radix/tailwind/lucide         │
├────────────────────────────────────────────────────────────────────────────┤
│  middleware.ts: rate limits (pay/login/webhooks) + CSRF-Origin              │
├────────────────────────────────────────────────────────────────────────────┤
│  API routes (~130 route.ts): collections/reference/tenants/platform/        │
│   workspaces/ai/billing/api-keys/audit-log/search/export/backups/            │
│   integrations/mail/telegram/vk/avito/crm/calendar/hooks/webhooks/v1/…      │
│   Guards: guardApi(=guardTenantApi), guardSystemApi(=guardPlatformOperator),│
│           guardStrictPlatformOperatorApi, guardSessionApi, guardV1         │
├────────────────────────────────────────────────────────────────────────────┤
│  Серверный слой (web/lib/server, ~110 модулей):                            │
│   auth (сессии/scrypt/lockout) · workspaces (ALS-контекст) ·                │
│   tenant-context (durable SQL-резолвер) · tenant-{registration,activation,  │
│   first-workspace,control-plane} · saas/* (11 модулей контрактов+runtime)   │
│   tac/* (транзакционные ключи) · ai/* (gateway/production-guard/knowledge)  │
│   integrations (amocrm oauth, vk, avito, telegram, mail, caldav) ·          │
│   billing (invoices/yookassa/qrcode) · events bus · workflows · backups ·   │
│   search (FTS) · crypto (AES-256-GCM) · secrets · audit-log                 │
├────────────────────────────────────────────────────────────────────────────┤
│  Движок данных: snapshot aiws-db-v2 (lib/api/local-adapter)                │
│   поверх StorageDriver:                                                    │
│     ├─ file (.data/db.json) — dev/e2e                                      │
│     ├─ sqlite (better-sqlite3, .data/db.sqlite3) — дефолт env-примера      │
│     └─ postgres (pg) — production: 40+ таблиц (pg-migrations v7)             │
│   Мультитенантность: ALS-контекст workspace → суффикс @@ws:<id> (file/sql)  │
│   → workspace_id (pg); durable-граница — SQL-резолвер tenant/membership     │
└────────────────────────────────────────────────────────────────────────────┘
        ▲                                    ▲
        │ инфраструктура (вне web/):          │
   infra/txcore (SQL-миграции TC-01xx,       deploy/nginx (+ssl), docker-compose.prod,
   Python-инструменты аудита/профилирования) .github/workflows (21 workflow)
```

## 2. Ключевые потоки

- **Авторизованный запрос:** cookie-сессия → `guardApi`: ALS enterWith(workspace) → durable SQL-резолвер (saas_tenants/memberships/workspaces) → роль → обработчик → store → driver → БД. **⚠ AUDIT-008: ALS-контекст не достигает обработчика в Next-runtime → данные идут в default.**
- **Публичный маршрут (webhook/pay/widget):** token в URL → реестр `aiws-route:*` (workspace_kv default) → `resolvePublicRouteTenantWorkspace` → `runWithWorkspace(ws, fn)` (рабочий паттерн ALS.run) → обработка.
- **v1 API:** X-API-Key → guardV1 → (обязательная привязка ключа к workspace) → durable-резолвер → enterWith **после await** → обработчик. **⚠ AUDIT-009: тот же класс потери ALS.**
- **SaaS control plane:** register (pending) → оператор активирует → first-workspace → сессия привязывается → switch (членство проверяется).

## 3. Отклонения от целевой архитектуры (SaaS-концепция)

| Целевое | Фактическое |
|---|---|
| Изоляция данных tenant | Авторизация durable есть; **данные в runtime — общий default-пул (AUDIT-008)** |
| PostgreSQL как SaaS-БД | Реализовано; но file/sqlite остаются «документированным дефолтом» и неработоспособны в авторизованном режиме (AUDIT-011) |
| Саморегистрация клиентов | Отсутствует (AUDIT-012) |
| Тарифы/подписки+AI-потребление | Контракты+БД+runtime-тесты есть; гейты в data-операциях и провайдер платежей — частично/отсутствуют |
| Кастомизация/конструктор/расширения/marketplace | Не реализовано |

## 4. Технический долг (архитектурный)

1. ALS-паттерн enterWith в guardApi/guardV1 vs рабочий runWithWorkspace (run) — несогласованность, породившая критический дефект.
2. Мёртвый код memberCache/membershipRoleCached (после W-3.1).
3. e2e-контур не покрывает авторизованный мультитенантный режим (все наборы — открытый режим) — пробой был невидим.
4. Сосуществование трёх драйверов при фактически единственном жизнеспособном (postgres) для SaaS.
5. Дублирование ipOf (middleware vs auth) — осознанное (edge-runtime), но требует синхронизации.
