# saas-results — 2026-12-26-run-002

**Целевая концепция (из техзадания):** общая SaaS-инфраструктура, изоляция tenant, тарифы и подписки, подписка + AI-потребление, уровни кастомизации, визуальный конструктор, API, расширения/скрипты/собственные модули, архитектурная готовность к marketplace.

## 1. Фактически реализовано и подтверждено runtime (postgres)

| Механизм | Статус | Доказательство |
|---|---|---|
| Tenant Resolver (SQL, per-request, без кэша) | **PASS** | tenant-context.ts; probe hostile switch 403 |
| Tenant lifecycle: register → pending → activate (оператор) → first workspace | **PASS** | probe-tenant-lifecycle.out |
| Tenant admin / member; workspace role admin/manager/viewer | **PASS** | резолвер; интеграционные тесты |
| Платформенный оператор (отдельный грант, строгие guard-ы) | **PASS** | grant-platform-operator.mjs; активация только оператором |
| Планы: каталог/версии/entitlements (ai.period_tokens, workspaces.max, users.active.max, leads.max, integrations.max) | **PASS** (контракт+runtime-тесты) | saas-commercial-runtime интеграционный тест |
| Подписки: только active + published версия + период; owner-approval с иммутабельностью | **PASS** | тот же тест; триггер-страж БД |
| AI-учёт: credit lots/ledger/reservations/usage, привязка к tenant | **PASS** (контракты+юнит) | saas/ai-credit-*; интеграционный тест |
| Биллинг-заготовка: invoices/receipts/payments; ЮKassa-модуль | PARTIAL (код; runtime NOT RUN — внешний провайдер) | billing/* |

## 2. Реализовано, но сломано в runtime

| Механизм | Статус | Доказательство |
|---|---|---|
| **Изоляция данных tenant** | **FAIL — КРИТИЧЕСКИЙ (AUDIT-008)** | probe-isolation-*.out |
| Workspace-привязка v1 API-ключей | **FAIL (AUDIT-009)** | там же |

## 3. Отсутствует / не реализовано (пробелы, не PASS)

| Механизм | Статус | Комментарий |
|---|---|---|
| Публичная саморегистрация учётных записей (SaaS signup) | **GAP (AUDIT-012)** | аккаунты создаёт только bootstrap (первый админ) и платформенный оператор; /api/tenants/register требует уже существующую сессию |
| Тарифные гейты на data-маршрутах (лимиты leads/users/workspaces/integrations при операциях) | **PARTIAL**: контракт и quota-runtime есть; включение в маршруты — только отдельные точки; runtime-проверка NOT RUN | saas/quota-runtime.ts, route-integration-gate.ts |
| Визуальный конструктор / кастомизация по тарифам | **NOT IMPLEMENTED** | следов в кодовой базе main нет |
| Расширения / скрипты / пользовательские модули | **NOT IMPLEMENTED** (API-ключи и продукт-блоки есть; пользовательских скриптов нет) | — |
| Marketplace / сторонние разработчики | **NOT IMPLEMENTED** | — |
| Биллинг-провайдер (реальные платежи) | **PARTIAL** (ЮKassa-модуль; тестовый endpoint; runtime NOT RUN) | — |
| AI-тарификация по факту потребления | PARTIAL: учёт есть, тарификация (конвертация usage → счёт) — заготовка | — |

## 4. Tenant isolation — итог

**Авторизационная модель (кто может войти в какой workspace) — зрелая и runtime-подтверждённая. Изоляция данных (что видно после входа) — отсутствует в runtime: общий default-пул.** Детали — security-results.md и DEFECT_REGISTER (AUDIT-008).

## 5. Вывод по SaaS readiness

Фундамент control-plane (тенанты/подписки/планы/учёт) спроектирован строго и подтверждён интеграционными тестами на живой СУБД. Однако: (1) критический пробой изоляции данных блокирует любую эксплуатацию с реальными клиентами; (2) отсутствует вход саморегистрации; (3) коммерческие поверхности (гейты лимитов в операциях, биллинг-провайдер, кастомизация, расширения) — не реализованы. **Проект не является SaaS-ready; ближайший блокер — AUDIT-008.**
