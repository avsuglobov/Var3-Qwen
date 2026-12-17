# W-1 «Database Foundation» — комплект волны

> **Актуальный статус (2026-12-17):** CI на PR #64, HEAD `474480e444435a3db5f101de1b2de4486e5b296c`, полностью зелёный: 26/26 check runs SUCCESS. R1 workflow-патч применён к обоим workflow одним commit. PR открыт, не слит; main не изменён. Подробности и run IDs — в `ACCEPTANCE-MATRIX.md` и финальной актуализации `R2-COMPLETION-REPORT.md`.

Реализация волны W-1 по `IMPLEMENTATION_ROADMAP.md` (Transactional Core
Implementation v1.0.1) и `POSTGRES_MIGRATION_PLAN.md` (фаза 01): полная целевая
схема PostgreSQL `app` + security-контракт v1.5.1 (expand, без данных, без
изменения поведения приложения), журнал миграций `migration` и раннер.

- База: `main` @ `b1dfd3bc5431e779a940dc438a419409eb2093f2` (W-0.2 слит, PR #63).
- Эталон: `audit/transactional-core-v1.5.1` @ `7c1d93207b11e5e12555ec23d61a007701f9e8df`
  (`txcore_schema.sql`, `txcore_security.sql` — неизменяемые; TC-0102…TC-0107 —
  побайтовые срезы, TC-0108 — побайтовая копия; проверяется
  `infra/txcore/verify_reference_slices.py`).
- Ветка: `implementation/w-1-database-foundation`.

## Состав комплекта

| Файл | Содержимое |
|---|---|
| `WAVE-APPLICATION.md` | заявка волны по `IMPLEMENTATION_WAVE_TEMPLATE.md` (12 разделов) |
| `MIGRATION-RUNBOOK.md` | процедура применения TC-0101…TC-0108 (включая пароли LOGIN-ролей и предусловия) |
| `ROLLBACK-RUNBOOK.md` | процедуры отката фазы 01 (снимок фазы 01, DROP, восстановление) — репетиция выполнена |
| `ACCEPTANCE-MATRIX.md` | 16 обязательных критериев W-1 + доказательства (локальные прогоны + CI) |
| `LEGACY-COMPATIBILITY-REPORT.md` | отчёт о совместимости с действующим приложением |
| `DRIFT-CHECK.md` | периодический security drift-check: модель безопасности R1 (read-only цель, изолированный reference-кластер, production — runbook), расписание, режимы, операции |
| `artifacts/` | компактные свидетельства локальных прогонов (264×2 L1, W-1 suite ×2, срезы) |

## Ключевые результаты (локальные прогоны, PostgreSQL 16.16 и 17.12 — версии эталона)

| Гейт | PG 16.16 | PG 17.12 |
|---|---|---|
| L1-матрица v1.5.1 (`run_tests.py`, TX_ONLY, эталонные SQL) | **264/264 PASS** | **264/264 PASS** |
| Побайтовая верификация срезов TC-0102…TC-0108 | OK | OK |
| W-1 suite (`w1_suite.py`, 38 проверок) | **38/38 PASS** | **38/38 PASS** |
| Каталожная эквивалентность миграция↔эталон (sha256 снапшота) | идентичны | идентичны |
| Rollback rehearsal | PASS | PASS |

CI-подтверждение: workflow `W-1 Database Foundation (PG16/PG17)` (job
`w1-matrix` × 2 версии + job `legacy-smoke` × 2 версии) и workflow
`Transactional Core security drift-check` (self-check + негативный контроль).
Артефакты прогонов приложены к CI-ранам (results JSON + логи).

## Изменённые/новые файлы волны

- `infra/txcore/migrations/TC-0101…TC-0108` (8 SQL-миграций; TC-0108 —
  побайтовая копия `txcore_security.sql`, sha256 `de0bb23d…`);
- `infra/txcore/migrate.py` — раннер миграций (журнал, checksum, advisory-lock,
  атомарность, fail-closed, SPEC §3.3);
- `infra/txcore/verify_reference_slices.py` — генератор/верификатор срезов;
- `infra/txcore/verify_schema.py` — детерминированный каталожный снапшот/сравнение;
- `infra/txcore/drift_check.py` — security drift-check (только обнаружение;
  модель безопасности R1: read-only цель, изолированный reference-кластер);
- `infra/txcore/drift_check_negative_tests.py` — 7 обязательных негативных
  тестов безопасности drift-check (R1);
- `infra/txcore/w1_suite.py` — 38 проверок волны (W1-22* — на модели R1);
- `infra/txcore/run-w1-matrix.sh` — fail-closed драйвер полного гейта;
- `.github/workflows/w1-database-foundation.yml`, `.github/workflows/txcore-security-drift.yml`
  (новые; существующие workflows не изменены);
- настоящий каталог.

Не изменялись: runtime-код приложения, схема `public`, артефакты v1.5.1,
существующие CI-workflows, производство.

## Корректирующий круг R1 (2026-12-17)

По замечаниям независимого ревью PR #64 (без изменения архитектуры v1.5.1 и
без расширения scope W-1):

- **CI**: собственные job'ы волны (legacy-smoke, drift-check) переведены с
  postgres-сервис-контейнеров на PGDG-кластер — R1-версии обоих workflow
  подготовлены и проверены (готовые копии + точный патч:
  `artifacts/prepared-ci-fix/r1/`). **Применение к реальным файлам
  `.github/workflows/` заблокировано правами** — GitHub App интеграция
  возвращает 403 «Resource not accessible by integration» на
  `.github/workflows/**` (нет разрешения Workflows); требуется выдать
  интеграции право **Workflows: read and write** либо применить патч
  вручную (инструкции — `artifacts/prepared-ci-fix/r1/README.md`).
  Кодовая часть фикса (run-w1-matrix.sh: изолированный reference-кластер)
  применена полностью.
- **Drift-check**: новая модель безопасности — цель строго read-only
  (CREATEDB/SUPERUSER/BYPASSRLS не требуются), эталон строится ТОЛЬКО в
  отдельном изолированном reference-кластере (уникальное имя +
  ownership-маркер; DROP только после доказательства владения),
  production-like DSN — FAIL CLOSED, секрет production-цели из CI удалён
  (production — ручной runbook владельца). Негативные тесты безопасности
  (7 сценариев): `infra/txcore/drift_check_negative_tests.py`.
- **Аудит `branches: ain]`**: дефект никогда не существовал в
  workflow-файлах (артефакт отображения, ошибочно зафиксированный в тексте
  W-1); все триггеры корректны — `branches: [main]` (байтовая проверка).
- Проверки на новой модели: **CI на ветке PR — полный гейт зелёный ×2**
  (L1 264/264 + W-1 suite 38/38, W1-22* на R1-модели) и legacy-smoke ×2;
  локально на PostgreSQL 16.16/17.12 — drift self-check PASS ×2
  (snapshot-хэши воспроизводимы: `39f0dae1…` / `8a7a8c33…`), негативный
  контроль ×2, негативные тесты безопасности 9/9 ×2, slice-verify +
  26/26 checksums — артефакты `artifacts/pg{16,17}/r1-*`
  (drift-доказательства); полный отчёт — `R1-CORRECTIVE-REPORT.md`.


## Финальный статус после R1-патча

Подготовленный R1-патч применён 2026-12-17 в commit `474480e444435a3db5f101de1b2de4486e5b296c`: изменены только два workflow-файла волны. Drift-check PG16/PG17 и все обязательные негативные тесты теперь исполняются в CI и проходят. На этом HEAD GitHub сообщает 26/26 успешных check runs; W-1 suite 38/38 и L1 264/264 на обеих версиях. Прежний раздел о блокировке правами GitHub App ниже описывает историческое состояние до применения патча и больше не является текущим статусом.
