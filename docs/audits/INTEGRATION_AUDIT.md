# INTEGRATION_AUDIT — Var3-Qwen (main @ 338685f, аудит 2026-12-26)

Актуальный прогон: `runs/2026-12-26-run-002/integration-results.md`. Сводная позиция по домену.

## 1. Состояние (run-002)

- **Внутренние сквозные цепочки:** 9/19 e2e-наборов зелёные (crm/tasks/leads/calendar/training/onboarding/security-наборы); полная HTTP-цепочка SaaS-жизненного цикла тенанта на живом PostgreSQL — PASS (register→activate→first-workspace→switch→data-гейты).
- **Критический разрыв цепочки:** после durable-гейтов data-слой теряет workspace-контекст (AUDIT-008/009) — вся мультитенантная data-цепочка замкнута на общий default-пул.
- **Внешние интеграции** (amoCRM/VK/Avito/Telegram/Mail/CalDAV/ЮKassa): **NOT RUN** — нет тестовых стендов; кодовая структура изолирована, секреты через AES-GCM.
- **Идемпотентность/восстановление:** bootstrap 409 при повторе ✓; register replayed ✓; переживание перезапуска сервера данных ✓ (e2e api); внешние retry — NOT RUN.

## 2. Рекомендации

1. Исправить AUDIT-008/009 — единственная интеграционная блокирующая проблема.
2. Стенды для внешних интеграций (sandbox-аккаунты amoCRM/VK/Avito/Telegram/почта) для следующего прогона.
3. Контрактные тесты публичных webhook-эндпоинтов (токен/подпись) на pg-контуре в CI.
