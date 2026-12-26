# CORE-UI-006 — Safe authenticated disposable UI audit fixture

- **Отправитель:** CORE
- **Получатель:** UI-FRONTEND
- **Дата:** 2026-12-26
- **Статус:** Заблокирована — требуется отдельное явное одобрение владельца на синтетические Tenant/Workspace/User identities
- **Ветка отправителя:** `saas/w4-product-foundation`
- **Исходный SHA:** `a1a4f14123e2e17eb458fde57e91111bffb3fec8`
- **Приоритет:** High

## 1. Реализация

Добавлен `web/scripts/ui-audit-fixture.mjs` и описание `web/scripts/UI_AUDIT_FIXTURE.md`.

Fixture требует:
- явное решение владельца, разрешающее синтетические Tenant/Workspace/User identities для UI audit;
- `AIWS_TEST_FIXTURE_OWNER_APPROVED=1`;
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

Добавлены `web/tests/ui-audit-fixture-safety.test.mjs` для owner approval, opt-in, local DB и host guard. Full HTTP fixture **не запускался**. UI не должен импортировать или запускать fixture до отдельного явного одобрения владельца на синтетические identity.

## 5. Ограничения

Fixture не предназначен для staging/production и не меняет production auth. UI-ветка не изменялась. CORE не редактировал UI audit harness; UI должен выполнить адаптацию самостоятельно после проверки передачи.


## 7. Текущее решение по запуску

Несмотря на техническую изоляцию и HTTP lifecycle, fixture создаёт синтетические User, Tenant и Workspace сущности. Это требует отдельного явного одобрения владельца проекта. Пока оно не получено, owner-approval env gate должен оставаться выключенным; authenticated UI acceptance остаётся заблокированной.