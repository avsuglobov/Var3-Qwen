# CORE-UI-003 — Tenant/Workspace lifecycle projection

- **Отправитель:** CORE
- **Получатель:** UI-FRONTEND
- **Дата:** 2026-12-26
- **Статус:** Готова к проверке
- **Ветка отправителя:** `saas/w4-product-foundation`
- **Исходный SHA:** `a1a4f14123e2e17eb458fde57e91111bffb3fec8`
- **Приоритет:** High

## 1. Контекст

UI-CORE-001 принят CORE. Прежний `GET /api/workspaces` не различал legacy/default, Tenant pending, active Tenant без Workspace и выбор Workspace.

## 2. Контракт

`GET /api/workspaces` сохраняет прежние поля:
- `workspaces`
- `activeWorkspaceId`
- `defaultWorkspaceId`

Добавлено поле `context`:
- `kind`: `legacy_default | tenant_pending_approval | tenant_active_no_workspace | workspace_selection_required | workspace_selected | tenant_unavailable | tenant_context_ambiguous`
- `tenantStatus`: `pending | active | suspended | closed | null`
- `tenantRole`: `tenant_admin | member | null`
- `capabilities.canProvisionFirstWorkspace`: boolean
- `capabilities.canCreateWorkspace`: boolean

Capabilities — только UI guidance. Серверные mutation routes повторно проверяют session, Tenant membership, role, active state и mapping.

Правила:
- без Tenant membership: `legacy_default`;
- pending Tenant с активным membership: `tenant_pending_approval`;
- active Tenant без approved Workspace: `tenant_active_no_workspace`; только Tenant Admin получает `canProvisionFirstWorkspace=true`;
- доступные Workspace при отсутствии выбора: `workspace_selection_required`;
- выбранный Workspace подтверждается повторным durable resolver: `workspace_selected`;
- revoked/suspended/stale membership, closed/suspended Tenant или недоступный выбранный Workspace: `tenant_unavailable`;
- несколько Tenant контекстов без разрешимого выбранного Workspace: `tenant_context_ambiguous`.

`canCreateWorkspace` включается только после выбора подтверждённого Workspace для Tenant Admin, поскольку существующий `POST /api/workspaces` требует Workspace-scoped Tenant context. Для первого Workspace используется `POST /api/tenants/first-workspace`.

## 3. Изменённые CORE файлы

- `web/app/api/workspaces/route.ts`
- `web/lib/server/tenant-context-store.ts`
- `web/tests/tenant-lifecycle-projection.test.ts`
- `web/tests/workspaces-lifecycle.route.test.ts`

## 4. Критерии проверки UI

- Сохранить обработку старых полей ответа.
- Не выводить Tenant Admin-only действия из client-side role labels.
- При `tenant_active_no_workspace` показывать first-Workspace flow только если серверный capability true.
- При `workspace_selection_required` требовать явный выбор; не выбирать первый Workspace автоматически.
- При `tenant_unavailable` и `tenant_context_ambiguous` не показывать provisioning actions.
- Проверить неизвестный `context.kind` безопасным fallback.
- Не считать capability разрешением для mutation; обрабатывать серверные 401/403/409/503.

## 5. Проверки CORE

Unit/route tests добавлены, но пока ожидают CI. Локальный runtime прогон в этой сессии не выполнялся.

## 6. Ограничения

Не создавались новые UI файлы, не менялись UI-ветка, Coordination, main, миграции, RLS или production runtime. PR #127 остаётся Draft.
