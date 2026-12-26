# ADR-STORAGE-002 — PostgreSQL durable storage, single-instance first release

- **Статус:** архитектурная база для дальнейшего проектирования; owner constraints приняты, технические детали и реализация требуют отдельных gates.
- **Дата:** 2026-12-26.
- **Owner decision record:** [OWNER-STORAGE-DECISIONS-001](../decisions/OWNER-STORAGE-DECISIONS-001.md).
- **Подробный CORE handoff / evidence:** [CORE-STORAGE-002](../handoffs/inbox/CORE-STORAGE-002.md).
- **Предшествующий аудит:** [CORE-STORAGE-001](../handoffs/inbox/CORE-STORAGE-001.md).
- **Связанный UI анализ:** [DESIGN-UI-SCENARIO-MAP-001](../handoffs/inbox/DESIGN-UI-SCENARIO-MAP-001.md).

## Контекст и текущая проблема

На проверенном `main@338685f285629ebe1a45ffdf2e6877d0f839a65e` PostgreSQL driver содержит process-local KV/blob/search mirrors и асинхронную write-behind очередь. Обычная синхронная snapshot-мутация может вернуть ответ до подтверждённой записи в PostgreSQL. Наличие отдельных SQL transaction paths не делает этот контракт универсальным.

Это не доказывает потерю данных в production, но не удовлетворяет owner requirement «успех только после COMMIT».

## Решение / целевое направление

1. Первая поставка — один активный app instance; PostgreSQL — отдельное durable хранилище и authoritative source of truth.
2. Любая пользовательская мутация подтверждается только после успешного PostgreSQL COMMIT. При commit failure/неопределённом исходе не выдавать success; повтор и reconciliation должны быть idempotent.
3. Process memory — только сбрасываемый неавторитетный cache. Read-after-write не зависит от устаревшего process-local snapshot.
4. Доменные изменения — через async command/repository path, транзакции и row/aggregate-level updates; version/ETag или row locks защищают конфликтующие записи.
5. Файлы/крупные бинарные объекты — целевой private object storage в РФ; PostgreSQL хранит metadata/ownership/hash/lifecycle. Провайдер и BYTEA comparison остаются открытыми.
6. Поиск — PostgreSQL FTS на первом этапе; обновление индекса через durable transactional outbox, с идемпотентной обработкой и возможностью rebuild.
7. Миграции — отдельный release job и отдельная DB role, не DDL при старте web app.
8. DR — экономичная cold/manual restore модель как предложение; PITR/WAL, object/secret recovery должны быть согласованы как единый restore protocol.

## Не входит в принятое решение

Не утверждены провайдеры, бюджет, RPO/RTO, backup cadence/retention, допустимый downtime, object storage vendor, размеры/нагрузка, key custody. Они остаются owner decisions. Multi-instance deployment не входит в первый релиз, но архитектура не должна полагаться на authoritative process-local state.

## Этапы разработки — план, не разрешение на выполнение

| Порядок | Этап | Результат и критерий выхода |
|---:|---|---|
| 0 | Domain/write inventory | Каждая mutating route связана с domain, command, transaction boundary, idempotency и error mapping; нет неучтённых write paths. |
| 1 | Durable async mutation contract | Promise/API success только после COMMIT; injected commit failure — non-success; rollback, read-after-write и crash-after-success проверены на disposable PostgreSQL. |
| 2 | Domain repositories / snapshot exit | Доменные записи не перезаписывают весь snapshot; backfill idempotent, counts/hashes reconciled, совместимость API проверена. |
| 3 | Idempotency & concurrency | Same key/same payload replays; same key/different payload conflicts; stale version не теряет обновление. |
| 4 | Blob/object lifecycle | Tenant/Workspace ownership, private access, hash/size checks, durable metadata, safe orphan cleanup/GC и совместимый restore. |
| 5 | Search/outbox | Domain mutation + outbox атомарны; worker переживает restart; index rebuild соответствует source; delete/permission changes не раскрывают stale results. |
| 6 | Secrets/session dependency | Отдельный согласованный Auth/Session контракт; revoke/expiry/restart/key recovery проверены. |
| 7 | Migration/release process | Отдельный least-privilege migration job, expand/backfill/verify/switch/contract, rollback совместимость. |
| 8 | RF backup/PITR/restore | DB + objects + secrets/key восстановлены на изолированный target; integrity/tenant checks и измеренные RPO/RTO задокументированы. |
| 9 | Single-instance launch gate | Один активный app instance enforced; RF evidence для всех data-bearing services; runbook/rollback/monitoring приняты. |

## Обязательные общие acceptance gates

- exact commit SHA для каждого результата;
- реальная disposable PostgreSQL, а не только mocks;
- commit-before-success и commit-failure injection на каждом изменяющем route;
- rollback, restart, crash/recovery, read-after-write;
- конкурентные обновления и idempotent replay;
- Tenant/Workspace positive и negative isolation для records, blobs, search, exports и async jobs;
- backup/restore DB + objects + secrets + key recovery на отдельном target;
- отсутствие destructive production/shared environment tests;
- отдельная owner approval перед каждым implementation slice.

**Текущий статус:** дизайн-основа зафиксирована. STORAGE implementation и production acceptance не начаты и не разрешены.
