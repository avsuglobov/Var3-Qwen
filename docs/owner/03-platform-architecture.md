# Архитектура платформы

## Текущая архитектурная точка — 2026-12-26 21:32 UTC+07

CORE/W-4 и UI теперь находятся в main: W-4 merged через PR #127 (merge ede4e0c3), UI — через PR #131/#132 (merge chain ffb2d348 → ee76655f). Последующие 14 коммитов до main@bdf5fdc2 изменяли только инструкции и документацию; code snapshot остаётся ee76655f.

### Что теперь входит в main
- W-3.1 Tenant Control Plane и W-4 Tenant-scoped provisioning, server-derived context, fail-closed entitlement/subscription contracts.
- TAC/TX-1/TX-2: idempotency/replay/conflict, fencing, audit/outbox, receipts, least-privilege PostgreSQL app role, RLS и отдельный TC pool.
- Commercial plan/subscription/quota/AI-credit contracts, source entitlement outbox, relay и TC projection.
- UI Workspace selection, Tenant lifecycle/pending-Tenant consumer, общий API error catalog и Support read-only consumer.

### Границы, которые не сняты merge/CI
- TC-0101..0108 не включены в обычный application startup; TC-W4-001 остаётся отдельным additive extension с отдельным approval gate.
- W-3 TEXT identifiers и TC UUID требуют явной owner-approved карты; legacy non-UUID IDs fail closed, автоматического mapping нет.
- Нет доказательства shared/staging/production DDL, route cutover, deployment или live payment/AI provider activation.
- Сквозная CORE+UI приёмка не завершена: 53 сценария в CORE_UI_ACCEPTANCE_PLAN_20261226.md имеют статус NOT RUN.

### Следующий архитектурный gate
P0-E Storage topology/durability: PostgreSQL как source of truth, durable commit-before-success, multi-process consistency, optimistic concurrency, object/blob ownership, outbox/workers, backup/PITR/restore. Это пока подготовка ADR и owner choices, не разрешение на реализацию.


## Упрощённая схема
Клиент → интерфейс → серверная проверка пользователя/рабочего пространства/прав/тарифа → бизнес-логика и база данных → ответ клиенту.

Внешние интеграции и AI вызываются сервером через контролируемые интерфейсы.

## Основные понятия
- **Tenant:** клиент организации в SaaS.
- **Workspace:** рабочее пространство клиента.
- **Frontend:** пользовательская часть.
- **Backend:** серверная логика.
- **Database:** постоянное хранилище данных.
- **API:** контракт обмена данными между системами.

## Ключевые архитектурные требования
- изоляция данных и секретов клиентов;
- проверка прав на сервере, а не только в интерфейсе;
- единая политика аутентификации и авторизации;
- журналирование важных действий;
- резервное копирование и проверяемое восстановление;
- расширяемость без нарушения ядра платформы.

## Статус
Этот документ описывает назначение компонентов и целевые требования. Фактическую схему модулей, БД и инфраструктуры необходимо уточнять по текущему коду и развёртыванию.

## Актуализация архитектурного состояния — 2026-12-23

W-3.1 Tenant Control Plane merged в main через PR #123 (`f3fb58b`). В main находятся additive Tenant schema, durable Tenant resolver/context, control-plane primitives и route guards. Это не завершённая миграция существующих Workspace→Tenant связей: owner-approved mapping и production/staging cutover остаются отдельными воротами.

OAD-TCP-01 добавлен как отдельное архитектурное решение по Trial eligibility и защите от повторного Free Trial. Он задаёт четыре логических компонента и будущие требования, но не утверждает, что они реализованы.


## Implementation boundary update — 2027-01-02

CORE's current Tenant Lifecycle work includes W5 bindings/resolver, strict legacy projections and encrypted Workspace vault provider on prior tested commits. The current branch HEAD is newer and its W-4 acceptance is pending; these components remain branch-level work, not main product capability. Consumer migration remains gated on exact-HEAD PG16/PG17 tests, DB-backed secret resolver/RLS negative tests, approved Workspace/account bindings and projection backfill. Poller → webhook → UI/API cutover has not occurred. Storage multi-instance durability and shared session authority remain unproven; do not describe the platform as horizontally production-ready.


## Проверка архитектурного статуса — 2027-01-02 11:40 UTC+07

Существующий W-4/Tenant Control Plane/TC/TX/UI фундамент находится в main, но новые W5 resolver/vault provider изменения развиваются отдельно в CORE. Последний CORE HEAD `dcea9577ec2d49d3982f1b6910582364ce10efc0` не прошёл W-4 PG16/PG17 (#53249023366). Поэтому не описывать W5 integration binding и provider как принятые в main. Multi-instance Storage durability и shared session authority по-прежнему не доказаны; DB-backed resolver/projection backfill и owner-approved bindings остаются gates до poller → webhook → UI/API cutover.
