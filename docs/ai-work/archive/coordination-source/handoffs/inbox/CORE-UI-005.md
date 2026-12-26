# CORE-UI-005 — Unified API error catalog and retry semantics

- **Отправитель:** CORE
- **Получатель:** UI-FRONTEND
- **Дата:** 2026-12-26
- **Статус:** Готова к проверке
- **Ветка отправителя:** `saas/w4-product-foundation`
- **Исходный SHA:** `fc8f6d555048ee8d02cdd80976729f74911b286e`
- **Приоритет:** High

## 1. Контракт

Единый каталог опубликован в `docs/waves/w-4-saas-product-foundation/W4_API_ERROR_CATALOG_AND_RETRY_POLICY.md`.

Общие TypeScript источники:
- `web/lib/api/types.ts` — `ApiErrorCode`, `ApiError.retryAfterMs`;
- `web/lib/api/error-catalog.ts` — exhaustive HTTP mapping, fallback-by-status, code guard, Retry-After parser;
- `web/lib/api/rest-adapter.ts` — explicit known code wins; unknown/missing code falls back by status.

В каталог включены 27 public HTTP codes с HTTP status mapping. Старые `validation_error` и `unauthorized` оставлены совместимыми алиасами.

## 2. Retry policy

Автоматических retry нет. 429 учитывает `Retry-After` через `ApiError.retryAfterMs`; если заголовок отсутствует/некорректен, задержка остаётся undefined. 401 требует повторной аутентификации; 403 не повторять; 409 перечитать состояние; mutation при 500/503/network failure не повторять без endpoint-specific idempotency/replay contract.

Entitlement decisions, quota decisions и PostgreSQL SQLSTATE остаются отдельными доменными/диагностическими кодами, не generic HTTP error union.

## 3. Критерии проверки UI

- Использовать `ApiErrorCode` и `ApiError.retryAfterMs`.
- Не создавать локальные копии union/status map.
- Сохранять explicit domain code.
- Unknown code/status должен иметь безопасный fallback.
- Не выполнять автоматический retry mutation по одному факту 429/500/503.
- Проверить 401, 403, 404, 409, 422, 429, 500 и 503 UI состояния.

## 4. CORE файлы

- `web/lib/api/types.ts`
- `web/lib/api/error-catalog.ts`
- `web/lib/api/rest-adapter.ts`
- `web/lib/server/store.ts`
- `web/tests/api-error-catalog.test.ts`
- `docs/waves/w-4-saas-product-foundation/W4_API_ERROR_CATALOG_AND_RETRY_POLICY.md`

## 5. Проверки

Unit tests добавлены; CI ещё должен подтвердить typecheck/lint/Vitest на точном CORE SHA.

## 6. Ограничения

API response envelope не менялся. Автоматический retry не добавлялся. UI-ветка, Coordination, main и PR state не менялись.
