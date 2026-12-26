# CORE-UI-004 — Operator pending Tenant discovery API

- **Отправитель:** CORE
- **Получатель:** UI-FRONTEND
- **Дата:** 2026-12-26
- **Статус:** Готова к проверке
- **Ветка отправителя:** `saas/w4-product-foundation`
- **Исходный SHA:** `fc8f6d555048ee8d02cdd80976729f74911b286e`
- **Приоритет:** High

## 1. Контекст

UI-CORE-002 принят CORE. Существующий activation mutation не даёт Platform Operator обнаружить ожидающие Tenant.

## 2. Новый read endpoint

`GET /api/platform/tenants/pending?limit=20&after=<cursor>&q=<search>`

- Только `guardStrictPlatformOperatorApi`; обычный Tenant Admin и legacy open/demo mode не получают доступ.
- Только строки с `saas_tenants.status='pending'`.
- `limit`: default 20, диапазон 1–100.
- `q`: необязательный поиск по имени, до 100 символов.
- `after`: непрозрачный Base64URL cursor с `created_at|id`; некорректный cursor → 400.
- Стабильная сортировка `created_at DESC, id DESC`.

Ответ:
- `items[]`: `id, name, status, createdAt, generationEpoch` (decimal string);
- `nextCursor`: string|null;
- `hasMore`: boolean.

Никакие email, user IDs, billing details или membership lists не возвращаются. Endpoint read-only; активация остаётся отдельным `POST /api/platform/tenants/{tenantId}/activate` с независимой серверной проверкой Platform Operator grant.

## 3. Изменённые CORE файлы

- `web/app/api/platform/tenants/pending/route.ts`
- `web/lib/server/tenant-context-store.ts`
- `web/tests/platform-pending-tenants.route.test.ts`

## 4. Критерии проверки UI

- Не использовать endpoint без Platform Operator session.
- Не считать Tenant Admin ролью Platform Operator.
- Показывать только поля из safe DTO.
- Поддерживать empty/loading/error, cursor pagination и повторное обновление списка.
- После activation обновлять очередь через GET; не считать успешный HTTP ответ proof of дальнейшего Tenant доступности без обновления.
- Не отправлять PII/billing поля, которых нет в DTO.

## 5. Проверки CORE

Route/helper tests добавлены, ожидают CI. Локальный runtime прогон в этой сессии не выполнялся.

## 6. Ограничения

Endpoint не активирует Tenant, не выдаёт Platform Operator grants и не включает реальные Tenant. UI-ветка, Coordination, main и PR state не менялись.
