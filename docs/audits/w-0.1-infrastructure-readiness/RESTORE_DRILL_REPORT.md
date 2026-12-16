# W-0.1.5 — Restore Drill: отчёт о тестовом восстановлении

Дата: **2026-12-16** (CI-прогоны 07:24 UTC, run
[49743377581](https://github.com/avsuglobov/Var3-Qwen/actions/runs/49743377581)),
среда: GitHub Actions (ubuntu-latest), полные PGDG-пакеты с contrib:
**PostgreSQL 16.16** (`16.16-1.pgdg26.04+1`) и **PostgreSQL 17.12**
(`17.12-1.pgdg26.04+1`) — по одному полному drill на каждую версию (jobs
«PITR + Restore Drill на PG 16» и «… PG 17»). Скрипт:
`infra/backup/pitr-staging.sh` — **fail-closed v2** (см. §8: проверка exit code
каждой обязательной операции, монотонные часы, кодировка UTF8). SHA коммита, в
контексте которого выполнялись прогоны: **`765ad3a51932942667325a58231b194af93761d5`**
— зафиксирован в каждом drill-логе (`PITR_GIT_SHA = github.sha`), версии PostgreSQL
напечатаны в первой строке каждого лога. Логи: `artifacts/pitr-drill-log.txt` (PG16)
и `artifacts/pitr-drill-log-pg17.txt` (PG17), выводы `pg_amcheck`:
`artifacts/amcheck-a.txt`, `artifacts/amcheck-logical.txt`.

> История доказательной базы: прежний лог (песочница, PG 17.12, 05:42 UTC) был
> создан версией скрипта до введения `initdb --encoding=UTF8` — кластер имел
> SQL_ASCII. Он не является доказательством актуального UTF8-прогона и **заменён**
> логами CI-прогонов актуального скрипта (замечание независимого аудита PR #61 №3);
> см. `artifacts/NOTES.md`.

## 0. Кодировка — явная проверка `SHOW server_encoding` (замечание аудита №3)

Скрипт выполняет `SHOW server_encoding` на **каждом** инстансе и завершает drill
ненулевым кодом при отклонении от UTF8 (`require_utf8`). Факты обоих CI-прогонов
(строки `server_encoding(...): UTF8` в логах):

| Инстанс | PG 16.16 | PG 17.12 |
|---------|----------|----------|
| primary | UTF8 | UTF8 |
| scenario A (PITR, после promote) | UTF8 | UTF8 |
| scenario B (до конца архива) | UTF8 | UTF8 |
| business_restored (логический drill) | UTF8 | UTF8 |

Кластер создаётся `initdb --encoding=UTF8 --data-checksums`; при явно заданной
кодировке initdb не печатает «derived encoding»-строку, поэтому доказательством
служат именно явные проверки `SHOW server_encoding` выше (и отказ скрипта при
любом ином значении).

## 1. Подготовка (до восстановления)

| Шаг | Факт (PG16; PG17 идентичен по структуре) |
|-----|------|
| Контрольные записи | синтетическая схема `business`: `orders` (PK id) ↔ `order_items` (FK order_id ON DELETE CASCADE), 3 партии вставок |
| Партия #1 (до base backup) | 10 строк, checksum `a6afccd27b6af30ec3b0e65a9afa9a3f` |
| Временные метки | все партии фиксируются UTC (`created_at` + метки drill-лога) |
| Ожидаемое состояние | на `target_time` = 17 строк (партии #1+#2), после target — 22 строки (#3 добавлена позже) |
| Контрольные суммы | md5 конкатенации `id:amount`: 17 строк → `2507e93f17dc93dec95ea9250ac612ba`, 22 строки (primary) → `35bf2327048bca3e0b125b40e70b0ea4` — совпали на обеих версиях |
| data checksums | включены на primary (`initdb --data-checksums`) |
| Base backup | `pg_basebackup -Fp -X none`, 23 MB, manifest SHA256, `pg_verifybackup`: **backup successfully verified** (PG16: 1871.0 мс) — exit code проверен |
| START WAL backup | `000000010000000000000002` (обязательная проверка извлечения) |
| WAL-архив | `archive_mode=on`, `archive_command=cp`, `archive_timeout=30`, `last_archived=000000010000000000000003`, **`failed_count=0` — обязательная проверка** |
| Непрерывность архива | все сегменты от START WAL до last_archived присутствуют без разрывов — PASS (3 сегмента) |

## 2. Сценарий A — PITR до заданной временной точки (отдельный экземпляр, порт 54319)

| Проверка | Ожидание | Факт (PG16 / PG17) | Статус |
|----------|----------|--------------------|--------|
| запуск restore-инстанса | pg_ctl start + соединение ≤ 30 с | стартовал, соединение принято (обязательная проверка) | PASS / PASS |
| recovery до `recovery_target_time` | promote ≤ 45 с | `2026-12-16 07:24:25.029917701+00` (PG16) / `2026-12-16 07:24:30.940200569+00` (PG17), `pg_is_in_recovery()` → false | PASS / PASS |
| `server_encoding` | UTF8 | UTF8 | PASS / PASS |
| строки партий #1+#2 | 17 | 17 | PASS / PASS |
| строки партии #3 (после цели) | 0 | 0 | PASS / PASS |
| md5 контрольная сумма | `2507e93f17dc93dec95ea9250ac612ba` | совпала | PASS / PASS |
| связи (FK) | 3 constraint, convalidated=true | 3/3 validated | PASS / PASS |
| timeline после promote | ≥ 2 | 2 | PASS / PASS |
| отсутствие повреждений | `pg_amcheck --heapallindexed --parent-check`, **exit 0** | exit 0, вывод 0 байт (`artifacts/amcheck-a.txt`) | PASS / PASS |
| остановка экземпляра | чистый stop + подтверждение | stopped: OK (обязательная проверка) | PASS / PASS |
| **RTO (copy+restore+promote+verify)** | измерено монотонными часами | **1227.8 мс** (PG16) / **759.2 мс** (PG17) — значения неотрицательные | — |

## 3. Сценарий B — восстановление до последнего архивированного WAL (порт 54320)

| Проверка | Ожидание | Факт (PG16 / PG17) | Статус |
|----------|----------|--------------------|--------|
| запуск restore-инстанса | pg_ctl start + соединение ≤ 30 с | стартовал (обязательная проверка) | PASS / PASS |
| recovery до конца архива | завершение ≤ 60 с | завершилось | PASS / PASS |
| `server_encoding` | UTF8 | UTF8 | PASS / PASS |
| все партии (включая #3) | 22 строки, batch3=5 | 22, batch3=5 | PASS / PASS |
| md5 == primary | `35bf2327048bca3e0b125b40e70b0ea4` | совпал | PASS / PASS |
| **RPO** | окно потери ≤ `archive_timeout` | **0 с** на момент среза архива (последняя архивированная транзакция восстановлена бит-в-бит) | PASS / PASS |
| остановка экземпляра | чистый stop + подтверждение | stopped: OK | PASS / PASS |
| RTO | измерено монотонными часами | **1317.4 мс** (PG16) / **338.1 мс** (PG17) | — |

## 4. Логический drill — `pg_dump -Fc` / `pg_restore` (паритет с `deploy/scripts/*`)

| Проверка | Ожидание | Факт (PG16 / PG17) | Статус |
|----------|----------|--------------------|--------|
| `pg_dump -Fc` signature | `PGDMP` | OK (8.0K custom-формат; обязательная проверка) | PASS / PASS |
| `pg_restore --exit-on-error` в отдельную БД `business_restored` | без ошибок | без ошибок (exit code проверен) | PASS / PASS |
| `server_encoding` restored-БД | UTF8 | UTF8 | PASS / PASS |
| строки | 22 | 22 | PASS / PASS |
| constraints validated | 3/3 | 3/3 | PASS / PASS |
| `pg_amcheck --heapallindexed --parent-check` | **exit 0** | exit 0, вывод 0 байт (`artifacts/amcheck-logical.txt`) | PASS / PASS |
| остановка инстансов B и primary | чистый stop | stopped: OK | PASS / PASS |
| RTO (dump+restore+amcheck) | измерено | **288.8 мс** (PG16) / **334.5 мс** (PG17) | — |

## 5. Отрицательный тест — подменённый pg_amcheck обязан ронять drill (замечание аудита №1)

`infra/backup/test-negative-amcheck.sh`: создаёт теневой каталог бинарников с
заглушкой `pg_amcheck`, которая при каждом вызове печатает
`simulated integrity failure…` и возвращает **exit 3**; `pitr-staging.sh`
запускается с `PITR_PG_BIN=подмена`. Тест fail-closed в обе стороны: drill обязан
завершиться с ненулевым кодом и `DRILL_RESULT: FAIL`; `ALL PASS` в логе отсутствовать;
если drill «прошёл» или упал по другой причине — тест провален.

| Версия | Заглушка | Drill | Факт |
|--------|----------|-------|------|
| PG 16.16 | контроль: exit 3 | **exit 1** | `FAIL: pg_amcheck(A): exit=3 …`, `DRILL_RESULT: FAIL (exit=1)`; **NEGATIVE_TEST: PASS** |
| PG 17.12 | контроль: exit 3 | **exit 1** | идентично |

Логи: `artifacts/pitr-negative-test-log-pg16.txt` / `-pg17.txt` (верdict теста) и
`artifacts/pitr-negative-drill-log-pg16.txt` / `-pg17.txt` (drill-лог самого
негативного прогона — виден честный FAIL и маркер DRILL_RESULT: FAIL).
CI-автоматизация: job `negative-amcheck` в `w01-backup-restore.yml` (PG16 + PG17).

## 6. Fail-closed v2 — что изменилось по замечаниям независимого аудита PR #61

1. **Exit code каждой обязательной операции проверяется** (замечание №1): `pg_amcheck`
   (после PITR и после логического восстановления — rc≠0 ⇒ FAIL+exit 1), запуск каждого
   инстанса (pg_ctl + `wait_ready` с дедлайном) и чистая остановка (`stop_verified`),
   все критические SQL-операции (`ON_ERROR_STOP=1` + проверка rc: схема/партии/суммы,
   `pg_switch_wal`, `pg_stat_archiver.failed_count=0`, `CREATE DATABASE`), команды
   восстановления (`pg_basebackup`, `pg_verifybackup`, `pg_dump`/`PGDMP`-signature,
   `pg_restore --exit-on-error`), извлечение START WAL. `DRILL_RESULT: ALL PASS`
   печатается только при успехе всех проверок; при любом ненулевом коде trap EXIT
   печатает `DRILL_RESULT: FAIL` и чистит инстансы.
2. **Монотонное измерение RTO** (замечание №2): `date +%s%3N` заменён на
   Python `time.monotonic_ns()` (CLOCK_MONOTONIC — не зависит от корректировок
   системного времени). Покрыты все три измерения — PITR по времени, восстановление
   до последнего WAL, логический drill (+ длительность base backup); отрицательное
   значение исключено по построению и дополнительно проверено assert'ом.
3. **Свежие доказательства** (замечание №3): прогоны текущим скриптом в CI на PG16 и
   PG17, явный `SHOW server_encoding`=UTF8 (§0), новые логи с SHA коммита прогона и
   версиями PostgreSQL, пересчитанные `SHA256SUMS.txt`. Старый SQL_ASCII-лог
   удалён из доказательной базы (см. преамбулу).

## 7. Воспроизводимые инструкции

```bash
# требуется PostgreSQL 16/17 + contrib (amcheck), например:
sudo apt-get install -y postgresql-16 postgresql-contrib-16
# позитивный drill (ожидается: DRILL_RESULT: ALL PASS; код возврата 0):
PITR_PG_BIN=/usr/lib/postgresql/16/bin bash infra/backup/pitr-staging.sh
# негативный тест (ожидается: NEGATIVE_TEST: PASS — drill роняется подменой):
PITR_PG_BIN=/usr/lib/postgresql/16/bin bash infra/backup/test-negative-amcheck.sh
```

Полные параметрические логи: `artifacts/pitr-drill-log.txt` (PG16),
`artifacts/pitr-drill-log-pg17.txt` (PG17); SHA256 — в `artifacts/SHA256SUMS.txt`
и `SHA256SUMS.txt` аудита.

## 8. Ссылки на подтверждающие артефакты и CI

- CI: run [49743377581](https://github.com/avsuglobov/Var3-Qwen/actions/runs/49743377581)
  (push, head `765ad3a51932942667325a58231b194af93761d5`, все 4 job SUCCESS:
  pitr PG16, pitr PG17, negative-amcheck PG16, negative-amcheck PG17).
- Логи drill + amcheck + негативные логи: `artifacts/` настоящего каталога.
- CI-автоматизация: `.github/workflows/w01-backup-restore.yml` (PG16 + PG17,
  артефакты jobов, `PITR_GIT_SHA=${{ github.sha }}`).
- Production-восстановление не выполнялось (запрещено спецификацией): drill строго
  staging-only, все экземпляры — на отдельных портах и в отдельных каталогах данных.

## 9. Замечания по RPO/RTO для прод-контура

- Измеренные значения (0.3–1.3 с на синтетическом объёме, 23 MB backup) не
  масштабируются линейно: для прод-объёма RTO будет доминироваться копированием
  PGDATA и повтором WAL (линейно от объёма базы) — R-13 в `RISKS_AND_LIMITATIONS.md`.
- RPO прод после внедрения PITR: ≤ `archive_timeout` (30 с) + лаг offsite-копирования.
- Текущий прод-RPO (без PITR, только nightly `pg_dump`): до 24 часов — риск R-2 в
  `RISKS_AND_LIMITATIONS.md`.

## 10. Корректирующий круг №2 — усиление проверщика WAL (2026-12-16, head `505714d`)

Второй раунд независимого аудита PR #61 выявил два дефекта в самом проверщике
непрерывности `wal_continuity.py` (используется drill'ом в шаге [5/9]) и один в
`pitr-safety.sh`; исправления — коммиты `99cf2ee`, `22c3000`, `d49b651`:

1. **Покрытие START WAL (ложный PASS)**: `_gaps()` начинала проверяемый диапазон
   с первого найденного сегмента ≥ START WAL — архив без стартового сегмента, но
   с более поздними сегментами, проходил проверку. Теперь первый обязательный
   сегмент диапазона — ровно START WAL: его отсутствие — FAIL с явным диагнозом
   (есть более поздние сегменты / только сегменты до старта).
2. **Многоуровневые Timeline history**: непосредственный родитель брался из
   ПЕРВОЙ записи T.history (старейший предок). По формату PostgreSQL
   (src/backend/access/transam/timeline.c, writeTimeLineHistory) файл .history
   перечисляет ВСЕХ предков от старейшего к новейшему, и непосредственный
   родитель — ПОСЛЕДНЯЯ запись; для цепочек 1→2→3 прежний код давал ложные
   FAIL/PASS. Теперь: цепочка обязана быть полной до timeline 1 (первая запись —
   timeline 1, parentTLI строго возрастают, switchpoint не убывают); инвариант
   writeTimeLineHistory (префикс истории потомка дословно равен полной истории
   непосредственного родителя); дочерний timeline обязан начинаться с сегмента
   switchpoint; непосредственный родитель обязан иметь сегменты до точки
   переключения; циклы исключены на этапе разбора (parentTLI < tli).
3. **WORKDIR-защита**: чёрный список запрещает не только сами каталоги, но и все
   их вложенные пути (`/etc/some-directory` — отказ); WORKDIR обязан лежать
   строго внутри единственной разрешённой staging-базы /tmp (сам /tmp — отказ);
   staging root повторно валидируется при каждом удалении.

### Доказательства круга №2

- **Песочница** (`artifacts/`, суффикс `-sandbox`): `test-wal-continuity.py` —
  **36/36 PASS** на PostgreSQL 16.16 и 17.12, включая набор D на РЕАЛЬНОМ архиве
  (initdb + archive_mode=on + pg_switch_wal: PASS на настоящих именах; FAIL при
  удалении среднего сегмента; FAIL при удалении START WAL — новое правило);
  drill на PostgreSQL 17.12 актуальным скриптом — **ALL PASS**
  (`pitr-drill-log-pg17-sandbox-r2.txt`, `PITR_GIT_SHA=505714d5b9cbf…`,
  11:55 UTC 2026-12-16).
- **CI** на head `505714d` (push): job'ы «PITR + Restore Drill на PG 16/17» и
  «Негативный тест pg_amcheck PG 16/17» — SUCCESS (run 49789383237); L1
  264/264 на обеих версиях (run 49789383312); миграции (run 49789383266);
  основной CI + e2e R4/R4b/R5 (run 49789394387). Drill в CI выполняет шаг [5/9]
  исправленным `wal_continuity.py` на обеих версиях.
- Ограничение (честно): три новых job'а для сьютов `test-wal-continuity.py` /
  `test-monitoring.sh` / `test-cleanup-safety.sh` пока не подключены к workflow —
  запись в `.github/workflows/*` отклонена GitHub API (403, GitHub App без scope
  `workflows`); готовый YAML задокументирован в `L1_TEST_RESULTS.md` §7, сьюты
  исполнены в песочнице на обеих версиях (артефакты).
