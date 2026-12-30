# PROJECT_COMPONENT_INVENTORY — Var3-Qwen (main @ 338685f, аудит 2026-12-26)

## 1. Корневая структура

| Путь | Назначение | Состояние | Тесты | Документация |
|---|---|---|---|---|
| `web/` | Приложение AI Workspace (Next.js 15) | рабочее ядро | 139 файлов тестов + 19 e2e | web/README.md (98 КБ) |
| `infra/txcore/` | Транзакционное ядро: SQL-миграции TC-0101..0108, Python-инструменты (provision, аудит-курсоры, trust-контракты) | сопутствующий контур | w01/w-4 workflows | комментарии в коде |
| `infra/{backup,entitlements,monitoring,saas,staging}` | инфраструктурные материалы волн | сопутствующие | частично CI | — |
| `deploy/nginx` | конфигурация reverse-proxy (+ssl template) | эксплуатационный | — | DEPLOY.md |
| `docker-compose.prod.yml`, `web/Dockerfile` | прод-контур | эксплуатационный | — | DEPLOY.md |
| `.github/workflows` (21) | CI: ci.yml, w0x/w1/w2/w3/w4-*, ofq1-*, txcore-security-drift, ui-audit, ui-w4-acceptance | CI | — | — |
| `docs/` | ai-work, architecture, audits, coordination, owner, recap, redesign, waves | документация волн | — | — |
| `skills/`, `scripts/` (root) | вспомогательные инструменты среды разработки | вспомогательные | — | — |
| `MIGRATION.md` (105 КБ), `ROADMAP.md` (51 КБ), `DEPLOY.md` (42 КБ), `CHANGELOG.md`, `DEMO.md`, `AGENTS.md`, `Инструкция_по_развёртыванию…` | документы проекта | актуальность: частичная (TAC-переменных нет — AUDIT-002) | — | — |

## 2. Приложение web/ — компоненты

### 2.1 Страницы (app/)
26 page.tsx: overview, crm, leads, tasks, calendar, dialogs, docs, agents(+[id]), training, team, analytics, integrations, storage, supply, support, platform/tenants, settings(+connections, integrations), help, pay/[id], rate/[token], widget/[token], book/[slug], корневая. Все — серверные компоненты с клиентскими островами; состояние проверки — см. frontend-results.

### 2.2 API-маршруты (~130 route.ts)
Полный перечень групп: auth (9), collections (6×14 колл.), reference, tenants (2), platform (4), workspaces (2), ai (8), analytics (2), api-keys (4), audit-log (2), backups (5), billing (8), pay (1), rate (1), widget (4), hook (4), hooks (2), webhooks (3), integrations (7), mail (8), telegram (7), vk (2), avito (2), calendar (4), crm (3), routing (2), workflows (1), onboarding (1), outbound (1), company-profile (1), debug (1), health (1), book (2), v1 (3), search, data (4), events, notifications (4), csat (1), conversations (1). Состояние: см. api-results.

### 2.3 Серверные модули (web/lib/server, ~110 файлов)
- **Авторизация/сессии:** auth.ts (574 строк) — PASS runtime
- **Мультитенантность:** workspaces/context.ts (ALS), workspaces/index.ts (381, memberCache — мёртвый код), tenant-context.ts (105, durable), tenant-context-store.ts (272), tenant-registration/activation/first-workspace/control-plane — PASS runtime
- **SaaS:** saas/ 11 модулей (1939 строк) — контракты+runtime, интеграционные тесты PASS
- **Хранение:** storage/ (postgres 488, pg-migrations 1331, sqlite 111, file 96, attachments, shutdown, types) — PG PASS; file/sqlite FAIL (AUDIT-010/011)
- **AI:** ai/ (gateway, production-guard, reply, provider, knowledge, training, web-search, doc-text) — контракты в e2e дрейфуют
- **Интеграции:** telegram/ (9), mail/ (7), avito, vk, oauth-amocrm, integrations.ts, calendar/ (5), auto-sync — NOT RUN (внешние системы)
- **Прочее:** billing/ (5: yookassa, qrcode, usage, settings), tac/ (4), events/, workflows/, notify/, search/, crypto, secrets, audit-log, backup-codes, backups, api-keys, prefs, routes, routing, runs, store (206), hooks, widget, messenger, csat, notes, booking, outbound, channel-status, crm-triggers, production-config, setup-token, totp, webhook-sign, reports/, export/ (5)

### 2.4 Клиентские библиотеки (web/lib/)
api/ (adapters), crm/, hooks/, i18n/, ics/, importer/, integrations/ (типы), pdf/ (1.1 МБ генерации), schemas/ (40 КБ zod), selectors/ (172 КБ), stt/, stores/, mock-data/, constants, nav*, types, utils, wip (маркеры «Бета»).

### 2.5 Компоненты (web/components/) — 25 групп
agents, analytics, booking, calendar, charts, crm, dialogs, documents, layout, leads, onboarding, overview, platform, providers, storage, supply, support, system, tasks, team, theme, training, ui (примитивы), widget.

## 3. Специальные находки инвентаризации

- **Реализовано, но не используется:** memberCache/membershipRoleCached (после W-3.1); default-workspace совместимость для аутентифицированных (закрыта, но код совместимости остался: суффиксы/без-суффиксов).
- **Используется, но без достаточных тестов:** ALS-привязка данных к workspace — юнит-тесты есть, но покрывают вызовы вне Next-runtime; e2e-изоляции нет (корневая причина пропуска AUDIT-008 в CI).
- **Дублирование:** ipOf (middleware + auth — оправдано edge-runtime), id-генерация лидов (клиент/маршрут/v1), работа с workspace-суффиксами в двух слоях (движок+pg-драйвер).
- **Устаревшее/временное:** continuation-prompt.md (корень), screenshots_review/, «Бета»-маркеры lib/wip.ts vs фактический UI (дрейф e2e ops).
- **Невозможно проверить в этой среде:** внешние интеграции (amoCRM/VK/Avito/Telegram/Mail/CalDAV/ЮKassa), workload-производительность, txcore-Python-инструменты на живых таблицах (нет стендовых данных).

## 4. Ветки и PR (на момент аудита)

Открытых PR нет. Последние слияния: #131/#132 (UI frontend → main, 2026-12-26), #127 (W-4 SaaS Product Foundation, 2026-12-26), #125 (публикация аудита run-001), #123 (W-3.1 tenant mapping), #126 (dependabot parse5/jsdom). Ветки: main, Coordination, archive/2026-12-26/* (4), core/STORAGE-001/002, design/UI-* (2) — рабочие ветки архивированы после интеграции; отдельной содержательной ветки вне main нет (аудит-ветка — эта).
