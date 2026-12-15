# Transactional Core Implementation Specification v1.0 — Var3-Qwen

**Статус:** проектная документация реализации (Implementation Specification v1.0). Не код, не миграция, не применённая схема. Любая реализация — только после отдельного разрешения владельца проекта.

## База

| Что | Значение |
|---|---|
| Ветка документации | `docs/transactional-core-implementation-v1.0` (единственный commit поверх `main`) |
| Базовый commit main | `13a13dcdd36749b759a915612a3653843f0005db` (merge PR #58, 2026-12-15) |
| Архитектурная основа | Transactional Core Physical Design **v1.5.1**: ветка `audit/transactional-core-v1.5.1`, commit `7c1d93207b11e5e12555ec23d61a007701f9e8df`, каталог `docs/audits/transactional-core-v1.5.1/` |
| Аудит приложения | read-only, тот же SHA main (подтверждено: v1.5.1 аудировал ту же ревизию) |

Итоговый вердикт комплекта: **READY WITH CHANGES** — реализация может начинаться с волн W-0…W-2 немедленно; волны W-3+ требуют закрытия решений-блокеров OAD-01…OAD-04 (см. `OPEN_ARCHITECTURE_DECISIONS.md`).

## Состав комплекта (16 файлов)

| # | Файл | Содержание |
|---|---|---|
| 1 | `README.md` | этот файл: назначение, база, статус, связи |
| 2 | `TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC.md` | главная спецификация: Database Foundation, TAC, Transaction Manager, изоляция Tenant/Workspace, billing/AI, интеграции, blobs/проекции, контракты кода |
| 3 | `IMPLEMENTATION_ROADMAP.md` | волны W-0…W-10 с гейтами, критериями приёмки, условиями остановки |
| 4 | `POSTGRES_MIGRATION_PLAN.md` | 31 миграция TC-0101…TC-0802: зависимости, lock/data impact, rollback, приёмка |
| 5 | `APPLICATION_MIGRATION_MAP.md` | перевод подсистем приложения без full rewrite: адаптеры, флаги, in-process состояния |
| 6 | `TRANSACTION_BOUNDARY_CATALOG.md` | результаты read-only аудита main: 39 путей записи (WP-01…WP-39), текущие границы TB-C0…C7, целевые границы TB-T01…T26, таблица подсистем |
| 7 | `SECURITY_IMPLEMENTATION_PLAN.md` | внедрение security-контракта v1.5.1: TAC-выпуск, гигиена пула, ключи, операторский контур, план security-тестов |
| 8 | `BILLING_AI_USAGE_IMPLEMENTATION.md` | платежи ЮKassa через inbox, резервирование/списание AI, защита от двойных списаний |
| 9 | `INBOX_OUTBOX_WORKER_DESIGN.md` | claim/lease/token-воркеры, retry/backoff/dead-letter, восстановление, мониторинг |
| 10 | `TESTING_AND_ACCEPTANCE_PLAN.md` | полная стратегия: database/security/transaction/business/operational тесты с гейтами волн |
| 11 | `ROLLBACK_AND_RECOVERY_PLAN.md` | откаты миграций и волн, runbook'ы (Unknown COMMIT, fencing, PITR, отказы провайдеров) |
| 12 | `OPEN_ARCHITECTURE_DECISIONS.md` | 20 открытых решений: 4 Blocker, 8 Important, 8 Deferrable (наследуют Q-01…Q-16 v1.5.1 + находки аудита) |
| 13 | `TRACEABILITY_MATRIX.md` | трассировка «PD v1.5.1 → SPEC → миграции → тесты → волны»; закрытие дефектов F-01…F-13 |
| 14 | `IMPLEMENTATION_WAVE_TEMPLATE.md` | шаблон заявки волны (12 обязательных пунктов) |
| 15 | `REVIEW_FINDINGS.md` | находки аудита v1.0, замечания реализации, честные ограничения |
| 16 | `SHA256SUMS.txt` | контрольные суммы всех файлов комплекта, кроме самого SHA256SUMS.txt |

## Карта чтения

- **Кратко о текущем состоянии и разрывах** → `TRANSACTION_BOUNDARY_CATALOG.md` §1 (таблица подсистем).
- **Как устроен целевой Core** → `TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC.md` (отсылки к v1.5.1 по каждому решению).
- **Каким порядком менять БД** → `POSTGRES_MIGRATION_PLAN.md` (31 миграция, expand/contract).
- **Каким порядком менять приложение** → `APPLICATION_MIGRATION_MAP.md` + `IMPLEMENTATION_ROADMAP.md` (волны).
- **Что должно быть доказано тестами** → `TESTING_AND_ACCEPTANCE_PLAN.md` (гейты волн).
- **Что решить до начала** → `OPEN_ARCHITECTURE_DECISIONS.md` (Blocker: OAD-01…OAD-04).
- **Соответствие v1.5.1** → `TRACEABILITY_MATRIX.md`.

## Правила, унаследованные от v1.5.1 (действуют и здесь)

1. SQL-контракты `txcore_schema.sql`/`txcore_security.sql` — эталоны; не изменяются (единственные санкционированные расширения — TC-0302 по PD §5.B/Q-05 и OAD-18 по Q-04, оба через отдельные миграции и решения).
2. Никаких production-миграций без отдельного разрешения владельца.
3. Каждая миграция, затрагивающая RLS/гранты, повторно верифицируется REPEAT-набором.
4. Честность статусов: выполненное отличается от запланированного (см. `REVIEW_FINDINGS.md` §4).
