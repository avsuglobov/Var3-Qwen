# CORE-UI-006 — Safe authenticated disposable UI audit fixture

- **Отправитель:** CORE
- **Получатель:** UI-FRONTEND
- **Дата:** 2026-12-26
- **Статус:** Готова к проверке
- **Ветка отправителя:** `saas/w4-saas-product-foundation`
- **Исходный SHA:** `f65e09f7230442bc1047278ee81b37a4359d8049`
- **Приоритет:** High

## 1. Реализация

Добавлен `web/scripts/ui-audit-fixture.mjs` и описание `web/scripts/UI_AUDIT_FIXTURE.md`.

Fixture требует:
- `AIWS_TEST_FIXTURE_ENABLED=1`;
- PostgreSQL;
- DATABASE_URL host localhost и DB name `aiws_audit`;
- app base URL localhost.

## 2. Trust boundary

Через настоящие HTTP endpoints создаются:
- synthetic Tenant Admin account: `POST /api/auth/users` + `POST /api/auth/login`;
- Tenant pending: `POST /api/tenants/register`;
- отдельный synthetic viewer account: `POST /api/auth/users` + login;
- first Workspace: `POST /api/tenants/first-workspace`;
- second Workspace: `POST /api/workspaces`;
- membership, mappings и lifecycle audit rows создаются штатными server services.

Единственный прямой SQL seed — independent `saas_platform_operator_grants` для synthetic viewer account, поскольку public grant-management API отсутствует. Seed выполняется в одной транзакции с audit record и только после жёсткой проверки local `aiws_audit` database. Platform Operator login затем проходит обычную session и strict operator guard, а Tenant activation — штатный HTTP endpoint.

Ни Tenant, ни Workspace, ни Tenant membership, ни Workspace membership, ни Workspace mapping не создаются прямым SQL.

## 3. UI integration

UI harness может заменить прежнюю `provisionAuditTenant()` direct-SQL логику импортом `provisionUiAuditFixture()`. Использовать:
- `tenantAdminCookie` для Tenant UI/browser context;
- `operatorCookie` для Platform Operator UI;
- `workspaceIds` для selection сценариев.

Не сохранять cookies, generated passwords или DATABASE_URL в логах/artifacts.

## 4. Проверки

Добавлены `web/tests/ui-audit-fixture-safety.test.mjs` для opt-in/local DB/host guard. Full HTTP fixture ещё требует запуска в disposable PG CI.

## 5. Ограничения

Fixture не предназначен для staging/production и не меняет production auth. UI-ветка не изменялась. CORE не редактировал UI audit harness; UI должен выполнить адаптацию самостоятельно после проверки передачи.
