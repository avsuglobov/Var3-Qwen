# W-0.1 — Матрица приёмки

База: `main` после merge PR #62 — `a7f2d29224fd290f41643e27cada8fd6430ef6c0`.
Дата: 2026-12-16. Проверено по фактическим GitHub Actions на PR head `fe84bd3b290f7514e7da1c66bafaed31d07b0fe9`; PR #62 включён в `main`.

| # | Критерий приёмки (спецификация W-0.1) | Статус | Доказательство |
|---|----------------------------------------|--------|----------------|
| 1 | Ветка `infra/w-0.1-readiness` создана от актуального `main` | **PASS** | база ветки = `d37d067` (HEAD `main` на момент создания) |
| 2 | Все результаты опубликованы в GitHub, история коммитов сохраняется | **PASS** | логические коммиты перечислены в PR; история не переписывается |
| 3 | Основная работа W-0.1 слита, дополнительные обязательные CI-гейты включены в `main` | **PASS** | PR #61 слит (`a18e8f9`); PR #62 слит merge commit `a7f2d29` |
| 4 | W-0.1.1 Инвентаризация: таблица существует/работает/отсутствует/риски | **PASS** | `ENVIRONMENT_INVENTORY.md` (12 компонентов + риски) |
| 5 | W-0.1.2 Staging PG16/17: отдельные базы, credentials, volumes, воспроизводимый запуск | **PASS** | `infra/staging/` (compose × 2 + нативный runner); фактические контуры: `POSTGRES_16_17_MATRIX.md` §1 |
| 6 | W-0.1.2 Проверка миграций и подключения приложения | **PASS** | 12/12 интеграционных тестов на PG16 и PG17 (`POSTGRES_16_17_MATRIX.md` §2) |
| 7 | W-0.1.3 Эталонная матрица найдена, целостность проверена | **PASS** | `sha256sum -c SHA256SUMS.txt` — 26/26 OK (`L1_TEST_RESULTS.md` §1) |
| 8 | W-0.1.3 264/264 PASS на PostgreSQL 16 | **PASS** | 3 прогона, run_id в `L1_TEST_RESULTS.md` §3; JSON+логи в `artifacts/` |
| 9 | W-0.1.3 264/264 PASS на PostgreSQL 17 | **PASS** | 3 прогона, run_id там же |
| 10 | W-0.1.3 0 FAIL, 0 SKIP, без подмены mock-тестами | **PASS** | 1584/1584 PASS; harness v1.5.1 запущен без изменений (SHA256), strict expected==actual |
| 11 | W-0.1.3 Логи, версия PG, commit SHA, run_id, время, checksums сохранены в GitHub | **PASS** | `artifacts/` (results JSON × 6 + logs × 6 + SHA256SUMS), run_id/времена — в JSON |
| 12 | W-0.1.4 WAL/PITR: физический base backup, WAL-архив, непрерывность, restore на отдельный экземпляр, PITR до точки | **PASS** | `PITR_DESIGN.md` + `RESTORE_DRILL_REPORT.md` + CI-логи `artifacts/pitr-drill-log.txt` (PG16) / `pitr-drill-log-pg17.txt` (PG17) — оба `DRILL_RESULT: ALL PASS` |
| 13 | W-0.1.4 Не ограничиваться проверкой существования backup-файлов | **PASS** | фактическое восстановление на 2 отдельных экземплярах с amcheck (exit code проверен) и контрольными суммами |
| 14 | W-0.1.5 Restore Drill: контрольные записи, метки времени, checksums, RPO/RTO | **PASS** | `RESTORE_DRILL_REPORT.md` (RPO=0 с; RTO 288.8–1317.4 мс, монотонные часы, оба значения неотрицательные) |
| 15 | W-0.1.6 Мониторинг: pool, connections, долгие транзакции, дедлоки, блокировки, миграции, место, WAL-archive failures, recovery | **PASS** | `infra/monitoring/pg_health.sql` (9 проверок) + `pg-health-check.sh` (fail-closed) + прогоны на обоих контурах |
| 16 | W-0.1.7 CI: отдельные job PG16, PG17, L1, migration tests, backup/restore, WAL parser, monitoring fail-closed, cleanup safety | **PASS** | На PR head `fe84bd3b290f7514e7da1c66bafaed31d07b0fe9`: три новых job-группы прошли на PG16/17 (6/6); PITR и negative-amcheck также прошли на PG16/17 |
| 17 | W-0.1.7 Fail-closed: недоступность БД ≠ SKIP | **PASS** | `AIWS_PG_LIVE_REQUIRED=1` в миграциях; SHA256+«264 PASS»-гейты в матрице; drill fail-closed v2 (exit code каждой обязательной операции, включая pg_amcheck) + негативный тест с подменённым pg_amcheck (обе версии: drill роняется, exit 1) |
| 18 | W-0.1.7 Все обязательные проверки выполняются из GitHub Actions | **PASS** | Один и тот же PR head `fe84bd3b290f7514e7da1c66bafaed31d07b0fe9`: backup/PITR [49812459634] — 10 jobs; migrations [49812459574] — 2; L1 [49812459593] — 2; основной CI+E2E [49812459597] — 2. Итого 4 workflow, 16/16 jobs SUCCESS |
| 19 | Структура документации: 10 обязательных файлов | **PASS** | все файлы настоящего каталога (без пустых файлов-заглушек) |
| 20 | Не изменять production-конфигурацию, схему и бизнес-данные | **PASS** | PR #61/62 затрагивают инфраструктурные скрипты, CI и документацию; production-конфигурация и бизнес-данные не менялись |
| 21 | Не публиковать секреты (пароли, токены, ключи, прод-credentials) | **PASS** | staging-пароли генерируются при запуске; trust-auth только staging; данные drill — синтетика |
| 22 | Не ослаблять/не удалять тесты; эталонную матрицу не менять | **PASS** | существующие suites не тронуты; SHA256 эталона сверены, артефакты неизменны |
| 23 | Ограничения прямо указаны со статусом | **PASS** | `RISKS_AND_LIMITATIONS.md` (R-5, R-7, R-13–R-15 + остающиеся риски) |
| 24 | Платные/внешние ресурсы не создавались | **PASS** | только локальные ресурсы песочницы (Maven Central/PGDG — публичные бесплатные загрузки) |

## Текущий статус

- **24/24 критерия PASS.**
- №16 и №18 закрыты: все три новых обязательных job прошли на PG16/PG17 (6/6); все четыре workflow на PR head `fe84bd3b290f7514e7da1c66bafaed31d07b0fe9` завершились SUCCESS (16/16 jobs).
- №3 закрыт: PR #62 слит в `main` merge commit `a7f2d29224fd290f41643e27cada8fd6430ef6c0`.
- Оставшиеся риски (R-8, R-10–R-12) — вне объёма W-0.1, план в `RISKS_AND_LIMITATIONS.md`.
- Ограничения валидации зафиксированы; R-7 закрыт: актуальный drill выполнялся в CI на обеих версиях с явными UTF8-проверками.
- **Вердикт: W-0.1 принят — все 24/24 критерия PASS; обязательные CI-гейты включены в `main`.**
