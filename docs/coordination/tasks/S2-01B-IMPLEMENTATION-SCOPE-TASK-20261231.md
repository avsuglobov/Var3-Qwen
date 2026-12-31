# Задание ИИ CORE: S2-01B — Implementation Scope / Schema Foundation

**Дата:** 2026-12-31  
**Документационная ветка:** `Coordination`  
**Основание:** S2-00 Storage Inventory, S2-01 Design Proposal, S2-01A Contract Freeze Decisions  
**Статус:** ASSIGNED — SCOPE PREPARATION ONLY

## 1. Решение владельца

Владелец утвердил рекомендации D-01…D-10 из S2-01A как архитектурное направление и рекомендуемые defaults. Это разрешает подготовить точный scope следующего этапа, но не является разрешением менять код, DDL, миграции, тесты, CI или базы данных.

Зафиксировать approval в отчёте. Не объявлять автоматически закрытыми параметры, для которых S2-01A требует конкретных численных или эксплуатационных значений (retention, retry budgets, lease timings, pool budgets, RPO/RTO, provider list и т. п.). Такие параметры перечислить как OPEN с рекомендуемыми значениями и последствиями.

## 2. Задача

Подготовить точный, исполнимый план S2-01B — Schema Foundation, достаточный для отдельного решения владельца о начале реализации.

S2-01B должен заложить совместимую основу для последующих вертикалей Transaction Manager и Durable Outbox, но не включать включение новых command paths или внешнюю доставку событий.

## 3. Обязательный анализ

1. **Migration authority:** подтвердить application `pg-migrations.ts` как единственный исполняемый migration runner; провести inventory TC-0101…TC-0108/W-4, указать overlap, переносимые объекты и disposition каждого migration-файла. Не запускать второй runner.
2. **Tenant fencing:** предложить физические control entities, ownership matrix, lifecycle/generation fields, FK/constraints, lock protocol и индексы. Отметить сущности, ownership которых ещё не подтверждён.
3. **Operation receipts:** определить таблицу/ключи/constraints, версионирование request hash, состояния, безопасный result reference, retention и expiry/tombstone protocol.
4. **Outbox:** определить event envelope, immutable identity, Tenant/Workspace scope, aggregate identity/sequence, delivery state model, индексы и retention; не обещать глобальный commit order.
5. **Lease/fencing:** определить durable claim fields, owner/token/generation, DB-clock expiry, renewal и compare-and-set predicates для всех переходов.
6. **Security/roles:** предложить migration/runtime/worker/operator roles и минимальные grants; явно описать RLS как отдельный defense-in-depth вопрос.
7. **Compatibility:** описать expand-first migration, schema version/checksum, startup drift handling, mixed-version compatibility и безопасный rollback без удаления receipts/outbox.
8. **Operational limits:** указать параметры, требующие выбора владельца: retention, lease/heartbeat, retry limits, pool budgets, RPO/failover и provider idempotency.
9. **Acceptance:** разложить соответствующие сценарии из S2-01 (включая migration, Tenant isolation, receipt, atomicity, lease и concurrency) на конкретные тесты PG16 и PG17.

## 4. Требуемые deliverables

Создать документ:

`docs/coordination/design/S2-01B-SCHEMA-FOUNDATION-IMPLEMENTATION-SCOPE-20261231.md`

Он должен содержать:
- точный список таблиц, колонок, constraints, indexes и migration steps;
- file-by-file список предполагаемых изменений с обоснованием;
- migration inventory TXCore с решением по каждому файлу;
- роли БД и grants;
- последовательность expand/migrate/verify;
- тестовую матрицу PG16/PG17 и fault/concurrency cases;
- rollout/rollback и operational risks;
- список OPEN параметров, требующих решения владельца;
- явные non-goals и exit criteria;
- отдельную оценку, что можно реализовать в S2-01B, а что должно остаться в S2-01C и далее.

## 5. Границы

Разрешено:
- читать актуальный исходный код, миграции, тесты и конфигурацию;
- проверять историю и существующие архитектурные документы;
- готовить схемы, SQL-псевдокод, таблицы и acceptance criteria;
- сохранять документацию только в существующей ветке `Coordination`.

Запрещено:
- менять исходный код, DDL, миграции или тесты;
- применять миграции или подключаться для изменения баз данных;
- менять CI/workflows или запускать deployment;
- создавать рабочие ветки и PR;
- менять `main`;
- запускать TXCore migration bundle параллельно с application migration runner;
- включать command path, worker delivery или provider side effects.

## 6. Обязательная исходная точка

Перед анализом получить актуальный HEAD ветки `main` и целевой рабочей ветки CORE, затем зафиксировать оба SHA в документе. Не использовать устаревшие SHA из предыдущих отчётов как текущие. Рабочую ветку не создавать и не менять.

## 7. Проверка публикации

Сохранить результат отдельным коммитом в `Coordination`, повторно прочитать опубликованный файл и подтвердить:
- commit SHA, путь и URL;
- что учтено решение владельца по D-01…D-10;
- что неразрешённые операционные параметры остались OPEN;
- что код, миграции, тесты, CI, БД и `main` не изменялись.

## 8. Критерий завершения

Владелец получает конкретный file-by-file и schema-level scope S2-01B, тестовую матрицу и список оставшихся решений, после чего может отдельно разрешить реализацию. До такого разрешения никаких изменений кода/DDL/тестов не выполнять.
