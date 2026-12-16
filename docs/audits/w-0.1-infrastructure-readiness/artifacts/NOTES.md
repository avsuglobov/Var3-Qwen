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

## Корректирующий круг W-0.1 №2 (2026-12-16, база 4fdd87a → head 505714d)

Независимый аудит PR #61 (круг №2) выявил три остаточных дефекта; исправления и
доказательства круга (коммиты `99cf2ee` — START WAL, `22c3000` — многоуровневые
Timeline history, `f2f4816` — 36 тестов парсера, `d49b651` — чёрный список по
префиксу + шлюз staging-баз, `505714d` — матрица WORKDIR в cleanup-тестах):

- задача №1: `_gaps()` не требовала наличия именно START WAL (ложный PASS при
  отсутствии стартового сегмента, если более поздние сегменты присутствуют);
- задача №2: непосредственный родитель Timeline брался из ПЕРВОЙ записи
  T.history (старейший предок), а не из ПОСЛЕДНЕЙ (формат PostgreSQL
  writeTimeLineHistory) — для цепочек 1→2→3 давало ложные FAIL/PASS;
- задача №3: чёрный список WORKDIR проверялся точным совпадением — вложенный
  путь `/etc/some-directory` проходил проверку.

Новые артефакты круга №2 (прежние имена логов не менялись; суффикс `-sandbox`
обозначает прогон в песочнице агента, вне GitHub Actions):

| Файл | Содержимое |
|------|------------|
| `wal-continuity-test-pg16-sandbox.txt`, `wal-continuity-test-pg17-sandbox.txt` | полный сьют `infra/backup/test-wal-continuity.py`: **36/36 PASS** на PostgreSQL 16.16 и 17.12 (наборы A: покрытие START WAL ×12; B: многоуровневые Timeline history ×12; C: разбор имён/историй ×6; D: РЕАЛЬНЫЙ архив от initdb+archive_mode+pg_switch_wal ×6 — PASS на настоящих именах, FAIL при удалении среднего сегмента, FAIL при удалении START WAL) |
| `cleanup-safety-test-pg16-sandbox.txt`, `cleanup-safety-test-pg17-sandbox.txt` | `test-cleanup-safety.sh`: **62/62 PASS** (сцены 1–8 + сцена 3b: матрица валидации WORKDIR из 13+ обязательных негативных сценариев — вложенные пути чёрного списка, сам /tmp, корень и вложенные каталоги репозитория, симлинки, разрешённый staging root) на PG16/PG17; нулевое воздействие доказано снимками файлов + SHA256 до/после |
| `monitoring-fail-closed-pg16-sandbox.txt`, `monitoring-fail-closed-pg17-sandbox.txt` | `test-monitoring.sh`: **9/9 PASS** на PG16/PG17 (регрессия: fail-closed контур мониторинга не затронут кругом №2) |
| CI L1-матрица v1.5.1 на head `505714d` (run 49789383312, fail-closed гейт «264 PASS / 0 FAIL» + SHA256-гейт эталона): **264/264 PASS на PG16 и PG17** — регрессия круга №2 подтверждена в CI. Дополнительный песочный прогон w01-r4 тем же runner'ом: run_id `w01-r4-82de0fc1fca5` (PostgreSQL 16.16, 264/264, 11:30:18–11:31:28 UTC) и `w01-r4-29570f44455b` (PostgreSQL 17.12, 264/264, 11:31:34–11:32:44 UTC); полные results-JSON обоих песочных прогонов сохранены в среде агента (в репозиторий не включены — CI-прогон является первичным доказательством) |
| `pitr-drill-log-pg17-sandbox-r2.txt` | Restore Drill актуальным скриптом (с исправленным `wal_continuity.py` и `pitr-safety.sh`) на PostgreSQL 17.12, контекст прогона `PITR_GIT_SHA=505714d5b9cbf…`, **DRILL_RESULT: ALL PASS** |
| `w01-backup-restore-r2-proposed.yml` | ГОТОВЫЙ к применению workflow для задачи №4 круга №2: три обязательных job'а (`wal-continuity-parser` — полный сьют test-wal-continuity.py вкл. набор D на реальном PostgreSQL; `monitoring-fail-closed`; `cleanup-safety`) матрицей PG16+PG17, без continue-on-error/`|| true`/SKIP, с upload'ом артефактов. Валидирован `yaml.safe_load`; запись в `.github/workflows/*` отклонена GitHub API (403 — GitHub App агента без scope `workflows`), поэтому файл лежит здесь как артефакт-передача: достаточно скопировать в `.github/workflows/w01-backup-restore.yml` одним коммитом |

CI-прогоны круга №2 на head `505714d` (push в `infra/**`, три workflow + основной
CI — см. таблицу в `L1_TEST_RESULTS.md` §7, круг №2).

Ограничение круга №2 (зафиксировано честно): подключение трёх новых тестовых
job'ов (`wal-continuity-parser`, `monitoring-fail-closed`, `cleanup-safety`) к
`.github/workflows/w01-backup-restore.yml` **не выполнено**: запись в файлы
`.github/workflows/*` отклонена GitHub API с 403 «Resource not accessible by
integration» — GitHub App, через который работает агент, имеет scope `contents`,
но не `workflows` (политика GitHub: изменение workflow-файлов требует отдельного
scope). Готовый YAML — артефакт `w01-backup-restore-r2-proposed.yml` (выше);
новые тесты при этом реально исполнены на обеих
версиях PostgreSQL в песочнице (артефакты выше). Подключение job'ов — одно
коммит-действие для обладателя scope `workflows`.

Историческая справка (прозрачность доказательной базы): прежний `pitr-drill-log.txt`
(песочница, PG 17.12, 2026-12-16 05:42 UTC) создан версией скрипта до введения
`initdb --encoding=UTF8` — кластер прогона имел SQL_ASCII. Этот лог не является
доказательством актуального UTF8-прогона и **заменён** логами CI-прогонов актуального
скрипта (замечание независимого аудита PR #61 №3); суммы прежнего лога сохранены в
истории git-коммитов этого каталога.
