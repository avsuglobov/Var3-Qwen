# CORE 180-этапная миссия — архитектурная карта и инвентаризация (stages 11–20)

**Дата:** 2026-12-28. **База анализа:** `core/P0-tenant-isolation-preparation` @ `183c471348242412a2cc4e7b6b0aa481be29f7e3` + ветка миссии `core/CORE-180-STAGE-MISSION-20261228` (PR #162, merge `c3a9ff16`).
**Метод:** прямое чтение исходного кода локально (git clone @ точный SHA), инвентаризация каталогов, чтение guards/драйверов/миграций/workflows; вспомогательные сводки — AST-аудит workflow'а (`scripts/core-tenant-ast-audit.mjs`) и route-inventory теста.

## 1. Карта приложений, сервисов, входов (stage 11)

| Компонент | Расположение | Роль |
|---|---|---|
| Next.js 15 web-app (единственное приложение) | `web/` (app router; 16 UI-разделов, REST `/api/*`) | фронтенд + бэкенд в одном Node-процессе |
| REST API | `web/app/api/**/route.ts` — 127 route-файлов (инвентарь тестом `tests/tenant-route-guard-inventory.test.ts`, счётчик зафиксирован) | публичные (`/api/hook/*`, `/api/pay/*`, `/api/book/*`, webhook-каналы), v1 (`/api/v1/leads|tasks|notifications`, X-API-Key), авторизованные (`guardApi`), сессионные (`guardSessionApi`), системные (`guardSystemApi`/`guardStrictPlatformOperatorApi`) |
| Хранилище данных | `web/lib/server/storage/` — драйверы: postgres (`pg`, workspace_kv-модель), sqlite (better-sqlite3), file (JSON-снимок) | движок снимка `aiws-db-v2` (Zod-валидация) с ns `@@ws:<id>`; blob-хранилище; FTS-поиск (tsvector russian GIN / FTS5 / линейный) |
| Секреты | `web/lib/server/secrets.ts` — `.data/secrets.json` (глобальный auth-блок) + `.data/secrets-ws/<wsId>.json` (по-тенантные блоки: LLM-ключи, боты, IMAP/SMTP, вебхуки) | AES-256-GCM конверт с AIWS_MASTER_KEY, атомарная запись, права 0600 |
| Фоновые планировщики | `web/instrumentation.ts` (register): auto-sync, mail/telegram pollers, due/calendar/reminders/reports/outbound checkers, workflow scheduler, backup ticker, digest; TAC keyring + setup-token + production-config проверки fail-closed при старте | все планировщики обходят активные workspace через `runWithWorkspace` |
| txcore контроль-плейн (durable) | `infra/txcore/` (TC-0101..0108, migrate.py, sha256-журнал `migration.schema_migrations`, advisory-lock, fail-closed) | `app.*` схема: tenants/memberships/workspaces/controls, billing/AI-учёт (plans, subscriptions, usage_reservations, ai_usage_ledger, invoices, payment_operations), RLS-слой TC-0108 |
| Web saas контроль-плейн | `web/lib/server/storage/pg-migrations.ts` + `web/lib/server/saas/` | `saas_*` схема: tenants/workspaces/memberships/operator grants/audit, plan_catalog+versions, subscriptions, AI credit lots/reservations/ledger, support/onboarding/import/legal/payments |
| W-4 entitlement pipeline | `infra/entitlements/` + `infra/saas/w4/*.sql` + `infra/txcore/w4/*.sql` | commercial.* outbox (HMAC-подписанные события) → app.ai_entitlement_* (event_receipts, projection, quarantine, emergency_denials); идемпотентные приёмки, freshness, replay-квитанции |
| CI/CD | `.github/workflows/`: `ci.yml` (обязательный, 4 job), `core-hosted-e2e.yml` (AST + Tenant PG16/17 + quality + REST E2E + required-gate), плюс прикладные w*/ofq1* | hosted runners, PG16/17 service containers, npm ci, точный event SHA checkout |
| Инфраструктура деплоя (вне миссии) | `deploy/`, `docker-compose.prod.yml`, `Инструкция_по_развёртыванию_AI_Workspace.md` | production deployment не выполнялся (§4.2) |

## 2. Карта зависимостей (stage 12)

Browser (React 19, TanStack Query) → REST `/api/*` → guard (auth → durable Tenant resolver → ALS) → store engine (`getServerStore()`; PostgreSQL/SQLite/file) + secrets-ws + search index + events bus (колокольчик, per-workspace в снимке) → планировщики (setTimeout-циклы, обходят workspace) → внешние: AI-провайдеры (LLM-шлюз, через ключи secrets-ws; eval:ai — мок в dry-run), SMTP/IMAP, Telegram/Avito/VK/amoCRM (интеграционные ключи per-workspace), CalDAV. Вызовов внешних платёжных провайдеров в runtime-коде миссии не выполнялось (YooKassa-конфиг — Tenant-side, см. §5).

## 3. Доменные сущности и tenant scope (stage 13)

Данные Tenant-клиентов: LEADS/CONVERSATIONS/TASKS/MAIL/DOCUMENTS/AGENTS/KB/COURSES/… (снимок `aiws-db-v2`, per-workspace ns `@@ws:<id>` / PG `workspace_kv(workspace_id)`) — владелец: workspace; blob-вложения (PG `blobs`, per-workspace) — workspace; search_docs — per-workspace; секреты-интеграции — per-workspace (файл secrets-ws); вебхуки — per-workspace (secrets-ws) + публичные id-отображения (`registerPublicRoute`, таблица workspace_kv default — `payTokenOf` и т.п.); платформенные: пользователи/сессии/API-ключи/аудит (глобальный secrets.json), saas_* / app.* контроль-плейн — per-tenant/org; platform operator grants, контроль-плейн-аудит — глобально.

## 4. Фактическая модель против целевой shared SaaS (stage 14)

Соответствует: один процесс/инфраструктура; данные клиентов изолированы workspace-namespace (суффикс ключа / workspace_id) + durable resolver авторизации (saas_tenant_memberships ↔ saas_tenant_workspaces mapping approved) + fail-closed guards. Расхождения — см. §7 (ранжированный список).

## 5. Tenant / Organization / Workspace (stage 15)

Модель: Tenant (saas_tenants; UUID; статусы pending/active/suspended/closed; generation_epoch) ≡ организация-клиент; Workspace (workspaces; TEXT id; legacy-таблица) — рабочая область внутри Tenant; связка `saas_tenant_workspaces` (workspace_id PK → tenant, mapping_state pending_review|approved, approved_at/by) — 1 workspace : 1 tenant (PK по workspace), уникальность (tenant_id, workspace_id); членство `saas_tenant_memberships` PK (tenant_id, user_id), роли tenant_admin|member, статусы active|suspended|revoked (revoked_at NOT NULL констрейнтом). Пользователи — глобальные записи auth-блока (login/passHash), сессия несёт активный workspaceId (`switchSessionWorkspace` через /api/workspaces/switch, durable-проверка). Cardinality: пользователь может состоять в нескольких Tenant; Tenant Admin входит в любой approved Workspace тенанта (resolver: LEFT JOIN workspace_members, tenant_admin → workspaceRole=admin).

## 6. Жизненный цикл tenant-контекста (stages 16–17)

Создание: `guardApi` (auth.ts:439) — синхронно до первого await `enterWorkspaceContext(ctx.workspaceId из сессии)`; durable-резолв (`resolveTenantRequestContext` — SQL без кеша, отзыва/суспенз действуют со следующего запроса); мерж роли/tenant в тот же store (`updateWorkspaceContext`, auth.ts:461). Вариант: `withTenantWorkspace` — повторный резолв + обработчик целиком в `runWithWorkspace`. v1: `guardV1` — wsId только из записи ключа (`workspaceId` ключа обязателен, default запрещён — 403), обработчик в `runWithWorkspace` (`withV1`). Публичные маршруты: `publicRouteWorkspace`/`resolvePublicRouteTenantWorkspace` — только approved mapping + active tenant. Фоновые: `runWithWorkspace(ws, ...)` обходом активных workspace; таймеры поиска восстанавливают контекст `runWithWorkspace`. Очистка: `runWithoutWorkspace` для глобальных операций (секреты/auth/реестр). Fail-closed контракт (stage 17): нет auth-блока в production → 503 (`openModeAllowed`); нет сессии → 401; сессия без workspace → 403 «Активное Workspace не выбрано»; отсутствие membership/mapping → 403; недоступность resolver → 503; ALS вне контекста → default namespace только для не-tenant (снимки/тесты), для маршрутов v1 default запрещён. Единый ALS: `web/lib/server/workspaces/context.ts` (единственный экземпляр AsyncLocalStorage).

## 7. Инвентарь БД-точек и ранжированные расхождения (stages 19–20)

Точки записи: драйверы (postgres.ts: пул, write-behind очередь, миграции при старте), txcore migrate.py, saas pg-migrations, AST-инвентарь store-доступов (`store-callsites.json`, route-reachability `route-store-reachability.json`). Raw SQL: параметризованные (`$n`) повсеместно — SQL-injection поверхностей не найдено (в т.ч. quota-runtime — фиксированный switch). Расхождения, ранжированные:

| # | Расхождение | Угроза | Статус в миссии |
|---|---|---|---|
| R1 | CI: hosted-acceptance не выполняется на целевой CORE-ветке (триггеры) | обязательный приём не доказан на точном SHA | патч готов (`CORE-180-WORKFLOW-PATCH-AND-BLOCKER-20261228.md`), применение блокировано отсутствием `workflows`-права App — ВНЕШНИЙ БЛОКЕР |
| R2 | Real-HTTP двухтенантная приёмка отсутствовала | пробой изоляции мог бы остаться невидимым (AUDIT-008-тип) | ЗАКРЫТО кодом: `web/e2e/tenant-http.check.mjs` + скрипт `e2e:tenant-http` (PR #162); запуск в CI — блокер R1 |
| R3 | Квоты Starter (3 пользователя) и CRM-лимиты: `assertTenantResourceQuota` существует и протестирован, но не подключён к HTTP-маршрутам | превышение квот тарифа в продакшене | gap уровня реализации; решение владельца (аудит run-003: «решения за владельцем») — НЕ самовольничается; зафиксировано в traceability-матрице |
| R4 | Двойной контроль-плейн (app.* txcore ↔ saas_* web ↔ commercial.* W-4) — три представления подписки | расхождение состояний, сложность сверки | архитектурный факт; сверка W-4 проекций покрыта `test_entitlement_projection` (PG16/17 job зелёный); конвергенция — решение владельца |
| R5 | AI credits: нет expiry-sweeper'а и периодического резета job'ом; `evaluateAiSettlement` не вызывается из `settleAiUsage` | остаток «истекает» логикой выборки lot'ов, но нет явного job; неоднозначность против согласованного решения | зафиксировано в отчёте F/BL-011; решения OAD-03/08, OQ-03-1 — за владельцем |
| R6 | `saas_*` таблицы без RLS (изоляция на уровне приложения) | ошибка кода могла бы открыть cross-tenant read | компенсируется: параметризованный SQL + per-workspace ключи + guards + adversarial-тесты; RLS существует в txcore TC-0108 (app.*) и TC-W4-001 acceptance-only; включение RLS на saas_* — вместе с решением владельца о runtime DDL (BL-010/TC-W4-001 boundary) |
| R7 | AST-аудит описательный: не фейлится на guard-нарушения (enforce живёт в vitest route-inventory тесте) | новый маршрут может появиться без boundary-вызова | компенсировано инвентарным тестом (127 маршрутов, счётчик + классификация boundary-вызовов per-method); усиление AST — предложение владельцу |

Положительные инварианты: безусловные FK tenant-скопов (workspace_kv/blobs/search_docs → workspaces ON DELETE CASCADE; saas_tenant_workspaces RESTRICT); PK (workspace_id, key) — глобальные конфликты ключей невозможны; уникальные индексы (tenant_id, workspace_id); append-only journalы (ai_usage_ledger, outbox_events, event_receipts, control_plane_audit) с идемпотент-ключами.
