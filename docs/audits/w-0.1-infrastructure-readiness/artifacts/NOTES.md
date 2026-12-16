# Артефакты W-0.1: описание

| Файл | Содержимое |
|------|------------|
| `results_16_w01-r{1,2,3}.json` | полные результаты L1-матрицы v1.5.1 на PostgreSQL 16.16.0 (264 сценария, per-test expected/actual, run_id, время, окружение) |
| `results_17_w01-r{1,2,3}.json` | полные результаты L1-матрицы на PostgreSQL 17.12.0 |
| `results_all_w01-r1.json` | суммарный JSON обоих версий за прогон r1 |
| `test-log-16-w01-r{1,2,3}.txt`, `test-log-17-w01-r{1,2,3}.txt` | логи прогонов (PASS/FAIL-строки, метаданные) |
| `pitr-drill-log.txt` | полный лог Restore Drill коммитуемым скриптом `infra/backup/pitr-staging.sh` (прогон 2026-12-16 05:42 UTC, PostgreSQL 17.12, DRILL_RESULT: ALL PASS) |
| `amcheck-a.txt`, `amcheck-logical.txt` | вывод `pg_amcheck --heapallindexed --parent-check` после PITR-восстановления и логического drill. **Пустой файл = чистый результат**: pg_amcheck не печатает ничего при отсутствии повреждений (код возврата 0 зафиксирован в drill-логе) |
| `monitoring-evidence-16.txt`, `monitoring-evidence-17.txt` | прогоны `infra/monitoring/pg-health-check.sh` на staging-контурах PG16/PG17 (VERDICT: OK) |
| `SHA256SUMS.txt` | контрольные суммы всех перечисленных артефактов |

Проверка целостности: `sha256sum -c SHA256SUMS.txt` из этого каталога.
