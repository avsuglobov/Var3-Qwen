# Transactional Core Implementation Specification v1.0.1 — Var3-Qwen

**Статус:** проектная документация реализации (Implementation Specification v1.0.1 — корректирующая ревизия v1.0). Не код, не миграция, не применённая схема. Любая реализация — только после отдельного разрешения владельца проекта.

## База

| Что | Значение |
|---|---|
| Ветка документации | `docs/transactional-core-implementation-v1.0` (единственный commit поверх `main`) |
| Базовый commit main | `13a13dcdd36749b759a915612a3653843f0005db` (merge PR #58, 2026-12-15) |
| Архитектурная основа | Transactional Core Physical Design **v1.5.1**: ветка `audit/transactional-core-v1.5.1`, commit `7c1d93207b11e5e12555ec23d61a007701f9e8df`, каталог `docs/audits/transactional-core-v1.5.1/` |
| Аудит приложения | read-only, тот же SHA main (подтверждено: v1.5.1 аудировал ту же ревизию) |
| Исходная спецификация v1.0 | ветка `docs/transactional-core-implementation-v1.0`, commit `473c23c90a7c6cddd4f913c463469f5487d60976` (не изменялась; v1.0.1 создана непосредственно от этого commit) |

Итоговый вердикт комплекта v1.0.1: **READY WITH CHANGES**. Начать можно: **W-0** — только инвентаризация, подготовка окружения и безопасные read-only действия; **W-1** — Database Foundation (решений OAD не требует). **W-2 блокируется решением OAD-04** (Blocker: единая модель получения секрета TAC) — до его принятия допустимы только подготовительные действия, перечисленные в `IMPLEMENTATION_ROADMAP.md` (W-2, п.2). W-3+ — после закрытия OAD-01/02/03/06 и далее по гейтам волн (см. `OPEN_ARCHITECTURE_DECISIONS.md`). Формулировка v1.0 «W-0…W-2 немедленно» отозвана этой ревизией как противоречие (P1-4; см. `CORRECTION_CHANGELOG.md`).

## Состав комплекта (17 файлов)

| # | Файл | Содержание |
|---|---|---|
| 1 | `README.md` | этот файл: назначение, база, статус, связи |
| 2 | `TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC.md` | главная спецификация: Database Foundation, TAC, Transaction Manager, изоляция Tenant/Workspace, billing/AI, интеграции, blobs/проекции, контракты кода |
| 3 | `IMPLEMENTATION_ROADMAP.md` | волны W-0…W-10 с гейтами, критериями приёмки, условиями остановки |
| 4 | `POSTGRES_MIGRATION_PLAN.md` | 32 миграции TC-0101…TC-0802 (+1 условная TC-0109): зависимости, lock/data impact, rollback, приёмка |
| 5 | `APPLICATION_MIGRATION_MAP.md` | перевод подсистем приложения без full rewrite: адаптеры, флаги, in-process состояния |
| 6 | `TRANSACTION_BOUNDARY_CATALOG.md` | результаты read-only аудита main: 39 путей записи (WP-01…WP-39), текущие границы TB-C0…C7, целевые границы TB-T01…T26, таблица подсистем |
| 7 | `SECURITY_IMPLEMENTATION_PLAN.md` | внедрение security-контракта v1.5.1: TAC-выпуск, гигиена пула, ключи, операторский контур, план security-тестов |
| 8 | `BILLING_AI_USAGE_IMPLEMENTATION.md` | платежи ЮKassa через inbox, резервирование/списание AI, защита от двойных списаний |
| 9 | `INBOX_OUTBOX_WORKER_DESIGN.md` | claim/lease/token-воркеры, retry/backoff/dead-letter, восстановление, мониторинг |
| 10 | `TESTING_AND_ACCEPTANCE_PLAN.md` | полная стратегия: database/security/transaction/business/operational тесты с гейтами волн |
| 11 | `ROLLBACK_AND_RECOVERY_PLAN.md` | откаты миграций и волн, runbook'ы (Unknown COMMIT, fencing, PITR, отказы провайдеров) |
| 12 | `OPEN_ARCHITECTURE_DECISIONS.md` | 21 открытое решение: 4 Blocker, 8 Important, 9 Deferrable (наследуют Q-01…Q-16 v1.5.1 + находки аудита v1.0 + OAD-21 ревизии v1.0.1) |
| 13 | `TRACEABILITY_MATRIX.md` | трассировка «PD v1.5.1 → SPEC → миграции → тесты → волны»; закрытие дефектов F-01…F-13 |
| 14 | `IMPLEMENTATION_WAVE_TEMPLATE.md` | шаблон заявки волны (12 обязательных пунктов) |
| 15 | `REVIEW_FINDINGS.md` | находки аудита v1.0, замечания реализации, честные ограничения |
| 16 | `CORRECTION_CHANGELOG.md` | журнал корректирующей ревизии v1.0.1: исходные проблемы P0-1…P1-7, исправления, изменённые документы, влияние на миграции и волны, оставшиеся открытые вопросы |
| 17 | `SHA256SUMS.txt` | контрольные суммы всех файлов комплекта, кроме самого SHA256SUMS.txt |

## Карта чтения

- **Что изменилось в v1.0.1 и почему** → `CORRECTION_CHANGELOG.md`.
- **Кратко о текущем состоянии и разрывах** → `TRANSACTION_BOUNDARY_CATALOG.md` §1 (таблица подсистем).
- **Как устроен целевой Core** → `TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC.md` (отсылки к v1.5.1 по каждому решению).
- **Каким порядком менять БД** → `POSTGRES_MIGRATION_PLAN.md` (32 миграции + условная TC-0109, expand/contract).
- **Каким порядком менять приложение** → `APPLICATION_MIGRATION_MAP.md` + `IMPLEMENTATION_ROADMAP.md` (волны).
- **Что должно быть доказано тестами** → `TESTING_AND_ACCEPTANCE_PLAN.md` (гейты волн).
- **Что решить до начала** → `OPEN_ARCHITECTURE_DECISIONS.md` (Blocker: OAD-01…OAD-04).
- **Соответствие v1.5.1** → `TRACEABILITY_MATRIX.md`.

## Правила, унаследованные от v1.5.1 (действуют и здесь)

1. SQL-контракты `txcore_schema.sql`/`txcore_security.sql` — эталоны; не изменяются. Расширения базового плана: TC-0302 (санкционировано PD §5.B/Q-05, гейт OAD-05) и журнал `migration` (вне схемы `app`). Append-only триггеров для `recovery_log`/`lead_events` в контракте НЕТ (Q-04 открыт): OAD-18 остаётся ОТКРЫТЫМ решением (вариант A); его утверждение вводит отдельную условную миграцию TC-0109 — до этого ни один документ комплекта не вправе считать эти таблицы append-only (`recovery_log` защищён только на уровне GRANT, `lead_events` — только RLS).
2. Никаких production-миграций без отдельного разрешения владельца.
3. Каждая миграция, затрагивающая RLS/гранты, повторно верифицируется REPEAT-набором.
4. Честность статусов: выполненное отличается от запланированного (см. `REVIEW_FINDINGS.md` §4).

## Сохранность исходных комплектов

Ветки `main`, `docs/transactional-core-implementation-v1.0` и `audit/transactional-core-v1.5.1` при подготовке v1.0.1 не изменялись; каталог v1.0.1 создан в отдельной ветке непосредственно от commit `473c23c9`. При расхождениях приоритет: v1.5.1 (утверждённый контракт) → v1.0.1 (действующая редакция спецификации) → v1.0 (историческая, заменена v1.0.1).
