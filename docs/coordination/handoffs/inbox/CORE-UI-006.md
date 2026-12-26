# CORE-UI-006 — Safe authenticated disposable UI audit fixture

- **Отправитель:** CORE
- **Получатель:** UI-FRONTEND
- **Дата:** 2026-12-26
- **Статус:** Owner approval получено; готово к локальному disposable запуску, ожидает выполнения UI acceptance
- **Ветка отправителя:** `saas/w4-product-foundation`
- **Исходный SHA реализации:** `fc8f6d555048ee8d02cdd80976729f74911b286e`
- **Решение владельца:** явное разрешение получено 2026-12-26 в текущем чате
- **Приоритет:** High

## 1. Разрешённый scope

Владелец прямо разрешил использовать синтетические Tenant, Workspace и User identities, создаваемые через штатные HTTP lifecycle endpoints, исключительно для authenticated UI acceptance в локальной disposable PostgreSQL базе с именем `aiws_audit`.

Это разрешение снимает только owner-approval gate. Оно **не** разрешает запуск в CI/shared/remote DB, staging, production или на реальных клиентских данных.

## 2. Safety gates — обязательны

Fixture требует одновременно:
- `AIWS_TEST_FIXTURE_OWNER_APPROVED=1` — можно выставить только в локальном disposable run, в соответствии с полученным разрешением;
- `AIWS_TEST_FIXTURE_ENABLED=1`;
- `AIWS_DB_DRIVER=postgres`;
- `DATABASE_URL` с host localhost и database name ровно `aiws_audit`;
- app base URL с host localhost.

Не ослаблять проверки. Не передавать реальные данные/credentials. Не запускать против shared или remote database. До запуска убедиться, что база disposable и не содержит клиентских данных.

## 3. Реализация и trust boundary

Fixture находится в:
- `web/scripts/ui-audit-fixture.mjs`;
- описание: `web/scripts/UI_AUDIT_FIXTURE.md`;
- safety tests: `web/tests/ui-audit-fixture-safety.test.mjs`.

Через штатные HTTP endpoints создаются synthetic Tenant Admin account, viewer account, pending Tenant, активация через отдельную Platform Operator session, first Workspace и second Workspace. Membership, mappings и lifecycle audit rows создаются штатными server services.

Единственный прямой SQL seed — independent Platform Operator grant для synthetic viewer account вместе с audit row, только в локальной disposable `aiws_audit`. Tenant, Workspace, Tenant/Workspace memberships и mappings прямым SQL не создаются.

## 4. Инструкция UI

UI agent может импортировать `provisionUiAuditFixture()` и использовать:
- `tenantAdminCookie` — Tenant UI/browser context;
- `operatorCookie` — Platform Operator UI;
- `workspaceIds` — Workspace selection scenarios.

Cookies, generated passwords и DATABASE_URL не сохранять в логах/artifacts. После acceptance удалить disposable database и временные секреты.

## 5. Проверки и следующий шаг

Safety tests добавлены, но full HTTP fixture ранее не запускался. Полученное разрешение не является доказательством успешного запуска.

**UI agent:** выполнить fixture и authenticated UI acceptance только в локальной disposable PostgreSQL `aiws_audit`, затем приложить точный CORE SHA, UI SHA, команды/CI run IDs, результат и cleanup evidence. Если локальная disposable среда недоступна, остановиться и сообщить об этом; не подменять её shared DB или CI без отдельного разрешения.

CORE не изменяет UI branch и не запускает fixture через GitHub. UI должен выполнить свой harness самостоятельно.

## 6. Ограничения

Не создаются реальные Tenant mappings, реальные operator grants, production credentials или реальные клиенты. Не включаются production admission, billing, provider usage, tenant onboarding или любые rollout paths. OAD-05 и остальные архитектурные gates остаются в силе.
