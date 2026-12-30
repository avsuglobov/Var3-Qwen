# database-results — 2026-12-26-run-002

**База:** main @ 338685f · **Среда:** PostgreSQL 16.4 (portable, порт 5510), база aiws_app (владелец aiws_audit).

## 1. Схема (pg-migrations.ts, PG_SCHEMA_VERSION=7)

40+ таблиц: ядро (workspaces, workspace_members, conversations, messages, leads, events, blobs, workspace_kv, search_docs) + SaaS control plane (saas_tenants, saas_tenant_workspaces, saas_tenant_memberships, saas_platform_operator_grants, saas_control_plane_audit) + коммерческий контур (saas_commercial_owner_approvals с иммутабельным trigger-стражем, saas_plan_catalog, saas_plan_versions с обязательными entitlement-полями, saas_tenant_subscriptions, saas_payment_attempts/retry_state/refund_requests/subscription_cancellations, saas_commercial_invoices/receipts/document_deliveries, saas_commercial_terms_versions, saas_tenant_legal_acceptances, ...) + AI-учёт (saas_ai_credit_lots/credit_ledger/usage_reservations/user_limits, saas_ai_provider_usage) + разрешения (saas_permissions, saas_tenant_roles/role_permissions/teams/role_assignments) + поддержка (support_sla_policies/tickets/events/incidents/notifications) + онбординг/импорт (saas_onboarding_templates/runs, saas_import_jobs/rows) + pg_schema_meta.

Качество схемы: параметризованный SQL везде в коде; составные PK (workspace_id, id) и индексы под per-tenant выборки; FK с ON DELETE CASCADE (данные) и RESTRICT (контрольные записи); CHECK-ограничения статусов и когерентности approved_at/by; tsvector 'russian' + GIN для поиска; advisory-lock сериализация миграции; идемпотентность CREATE IF NOT EXISTS. Миграция выполнилась на чистой базе за доли секунды, повторный запуск идемпотентен (интеграционные тесты PASS).

## 2. Сопоставление моделей/миграций/фактической схемы

Фактическая схема (psycopg/node-pg инспекция через приложения тестов) соответствует pg-migrations.ts; расхождений не зафиксировано. Демо/снапшот-модель (aiws-db-v2 в workspace_kv) — соответствует движку.

## 3. Изоляция данных — КРИТИЧЕСКИЙ результат

Runtime PostgreSQL (probe b2/c/d):
- строки wsA/wsB — ПУСТЫЕ (396 б: пустой снапшот);
- ВСЕ данные обоих тенантов — в `workspace_id='default'`, key `aiws-db-v2` (16362 б);
- cross-tenant read/write/delete подтверждены (LD-SEC1: A прочитал полное тело записи B, перезаписал; LD-AUD2 удалён из сессии A);
- списки/уведомления/профиль компании у A и B идентичны.

**Вывод: целостность и изоляция на уровне СУБД спроектированы (workspace_id-фильтры в драйвере), но runtime-привязка контекста workspace к запросам нарушена выше слоя драйвера (AUDIT-008).** Единственная точка подмены — общий default-workspace пул.

## 4. Транзакции/конкурентность

- tenant-registration/activation/first-workspace: транзакции + advisory locks; «ровно одна активация при конкурентности» — интеграционный тест PASS.
- write-behind (postgres) — код есть; graceful flush при SIGTERM; runtime-поведение — NOT RUN (требует длительных серий записи).
- блокировки: advisory (миграции, регистрация, грант оператора) — подтверждены применением.

## 5. Чувствительные данные

- Пароли — scrypt с солью в secrets.json (вне БД); 2FA-код бэкапы — хэши; секреты шифруются AES-256-GCM мастер-ключом (runtime: старт блокируется без ключа в production — проверено).
- Логи/ошибки не раскрывают значений секретов (сообщения fail-closed без значений).

## 6. Резервное копирование

- `/api/backups/*` + startBackupTicker — код-ревью PASS; runtime восстановление — NOT RUN (требует инфраструктуру бэкапов; в run-001 — NOT RUN также).

## 7. Вывод по Database

Схема спроектирована на высоком инженерном уровне и соответствует SaaS-модели; миграции и транзакционные механики подтверждены. **Критический пробой изоляции находится не в БД, а в потерянном ALS-контексте приложения (AUDIT-008)**; файловые/sqlite-драйверы нефункциональны для авторизованного режима (AUDIT-011).
