# API_AUDIT — Var3-Qwen (main @ 338685f, аудит 2026-12-26)

Актуальный прогон: `runs/2026-12-26-run-002/api-results.md`. Настоящий документ — сводная позиция по домену.

## 1. Инвентаризация

~130 route.ts (полный перечень — PROJECT_COMPONENT_INVENTORY §2.2): auth, collections (14), tenants/platform, workspaces, ai (8), billing (8), api-keys, audit-log, search/export, backups (5), интеграции (amocrm/vk/avito/telegram/mail/calendar/crm), публичные (hook/hooks/webhooks/pay/rate/widget/book), v1, служебные (debug/health/data).

## 2. Состояние (run-002)

- **Контракты/коды:** единый ApiError-catalog; runtime наблюдал 200/201/202/400/401/403/404/409/413/429/503 с корректными телами.
- **Durable-авторизация маршрутов:** PASS (guard-и + SQL-резолвер).
- **Изоляция data-эндпоинтов:** **FAIL (AUDIT-008/009)** — collections/v1/search/export/events/company-profile в мультитенантном авторизованном режиме работают с общим default-пулом.
- **Публичные маршруты:** postgres — PASS (секрет/токен + workspace-граница через реестр); file/sqlite — FAIL 404 (AUDIT-010).
- **Совместимость с Frontend:** 9/19 e2e-наборов зелёные; дрейфы контрактов AI и маркеров UI (AUDIT-003).

## 3. Рекомендации

1. Исправить ALS-изоляцию (AUDIT-008/009).
2. Синхронизировать e2e-контракты с текущими сообщениями (или фиксировать коды, а не тексты).
3. Версионировать API-контракт (v1 есть; документировать публичный контракт для SaaS-клиентов).
