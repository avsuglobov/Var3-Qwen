# Артефакты W-0.1: описание

Логи L1-матрицы (results/test-log) — прогоны эталона Transactional Core v1.5.1 в песочнице
(3 прогона × 2 версии, методология эталона; CI-воспроизведение — `w01-pg-matrix.yml`).
Логи PITR/Restore Drill и негативного теста — CI-прогоны `w01-backup-restore.yml`
(run 4973377581... — см. точные run-id ниже) на GitHub Actions runner, PostgreSQL 16.16
и 17.12 (PGDG), head `765ad3a51932942667325a58231b194af93761d5` (SHA коммита прогона
зафиксирован внутри каждого drill-лога строкой `git commit (контекст прогона)`).

| Файл | Содержимое |
|------|------------|
| `results_16_w01-r{1,2,3}.json` | полные результаты L1-матрицы v1.5.1 на PostgreSQL 16.16.0 (264 сценария, per-test expected/actual, run_id, время, окружение) |
| `results_17_w01-r{1,2,3}.json` | полные результаты L1-матрицы на PostgreSQL 17.12.0 |
| `results_all_w01-r1.json` | суммарный JSON обеих версий за прогон r1 |
| `test-log-16-w01-r{1,2,3}.txt`, `test-log-17-w01-r{1,2,3}.txt` | логи L1-прогонов (PASS/FAIL-строки, метаданные) |
| `pitr-drill-log.txt` | полный лог Restore Drill CI-прогона на **PostgreSQL 16.16** актуальным скриптом `infra/backup/pitr-staging.sh` (fail-closed v2: проверка exit code pg_amcheck/стартов/остановок/SQL, монотонные часы `time.monotonic_ns`, явный `SHOW server_encoding` = UTF8 ×4, `failed_count=0`). Run 49743377581, job «PITR + Restore Drill на PG 16», 2026-12-16 07:24 UTC, DRILL_RESULT: ALL PASS |
| `pitr-drill-log-pg17.txt` | тот же drill на **PostgreSQL 17.12** (run 49743377581, job «PITR + Restore Drill на PG 17»), DRILL_RESULT: ALL PASS |
| `amcheck-a.txt`, `amcheck-logical.txt` | вывод `pg_amcheck --heapallindexed --parent-check` после PITR-восстановления и логического drill (прогон PG16; в прогоне PG17 — идентично пусто). **Пустой файл = чистый результат**: pg_amcheck не печатает ничего при отсутствии повреждений; код возврата 0 теперь проверяется скриптом явно (строки `amcheck(A): OK — exit 0` в drill-логах) |
| `pitr-negative-test-log-pg16.txt` | лог негативного теста `infra/backup/test-negative-amcheck.sh` на PG16: подменённый pg_amcheck (всегда exit 3) → drill завершается с кодом 1, DRILL_RESULT: FAIL → **NEGATIVE_TEST: PASS** (run 49743377581, job negative-amcheck PG16) |
| `pitr-negative-test-log-pg17.txt` | негативный тест на PG17 — аналогично |
| `pitr-negative-drill-log-pg16.txt` | drill-лог самого негативного прогона PG16: виден честный FAIL — `FAIL: pg_amcheck(A): exit=3 …` и `DRILL_RESULT: FAIL (exit=1)`; ALL PASS в негативном прогоне отсутствует |
| `pitr-negative-drill-log-pg17.txt` | то же для PG17 |
| `monitoring-evidence-16.txt`, `monitoring-evidence-17.txt` | прогоны `infra/monitoring/pg-health-check.sh` на staging-контурах PG16/PG17 (VERDICT: OK) |
| `SHA256SUMS.txt` | контрольные суммы всех перечисленных артефактов |

Проверка целостности: `sha256sum -c SHA256SUMS.txt` из этого каталога.

Историческая справка (прозрачность доказательной базы): прежний `pitr-drill-log.txt`
(песочница, PG 17.12, 2026-12-16 05:42 UTC) создан версией скрипта до введения
`initdb --encoding=UTF8` — кластер прогона имел SQL_ASCII. Этот лог не является
доказательством актуального UTF8-прогона и **заменён** логами CI-прогонов актуального
скрипта (замечание независимого аудита PR #61 №3); суммы прежнего лога сохранены в
истории git-коммитов этого каталога.
