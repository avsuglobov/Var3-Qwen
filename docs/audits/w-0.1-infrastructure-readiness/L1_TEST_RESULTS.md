# W-0.1.3 — L1 Test Matrix: результаты запуска эталонной матрицы v1.5.1

## 1. Целостность эталона (проверка checksums)

Источник эталона: ветка `audit/transactional-core-v1.5.1` (commit `7c1d93207b11e5e12555ec23d61a007701f9e8df`),
каталог `docs/audits/transactional-core-v1.5.1/`.

```
$ sha256sum -c SHA256SUMS.txt
26 файлов: OK (все)
```

Ключевые checksums эталона (полный список — `SHA256SUMS.txt` эталонной ветки):

```
eb34b550759bbb5644b708c5951c2607514aee5884aa98b8974d2fcae775fc44  run_tests.py
2285cb1801428095dc0bcff4ace5a74aa859582783ed7f6c7a816efeb615dc13  txcore_schema.sql
de0bb23d80fe72ba195c35ce1a3ccd9cf055c2c35ee566d8a3ce8f1c33ac44c9  txcore_security.sql
```

Артефакты НЕ модифицировались (эталонная матрица не подгонялась под результат —
запускалась как есть, результат фиксировался полностью).

## 2. Методология воспроизведения

- Harness: `run_tests.py` v1.5.1 — 264 сценария, строгий `expected == actual`,
  обязательная изоляция `TX_ONLY=16|17`.
- Кластеры: PostgreSQL **16.16.0** (порт 54316) и **17.12.0** (порт 54317), trust auth,
  superuser `postgres`, unix-сокет `/tmp/pgrun13` + TCP 127.0.0.1 (требование UNX-прокси),
  data-checksums; изолированные каталоги данных (см. `POSTGRES_16_17_MATRIX.md`).
- Методология эталона воспроизведена: **по 3 прогона на версию** (эталон содержит
  `results_16_run{1..3}.json` / `results_17_run{1..3}.json`).
- Runner: `infra/txcore/run-l1-matrix.sh` (fetch артефактов → SHA256 fail-closed → запуск).
- Запуск выполнен из GitHub-первой среды; артефакты прогонов опубликованы в этом PR
  (`artifacts/`), CI-воспроизведение — `.github/workflows/w01-pg-matrix.yml`.

## 3. Результаты: 6 прогонов × 264 сценария

| Прогон | Версия | Результат | run_id | Начало (UTC) | Завершение (UTC) | Длительность |
|--------|--------|-----------|--------|--------------|------------------|--------------|
| w01-r1 | PostgreSQL 16.16.0 | **264 PASS / 0 FAIL / 0 SKIP** | `w01-r1-4c5681694fff` | 05:12:48 | 05:13:59 | 71 с |
| w01-r1 | PostgreSQL 17.12.0 | **264 PASS / 0 FAIL / 0 SKIP** | `w01-r1-587f9a3e9ff8` | 05:13:59 | 05:15:10 | 71 с |
| w01-r2 | PostgreSQL 16.16.0 | **264 PASS / 0 FAIL / 0 SKIP** | `w01-r2-340821cfade3` | 05:15:59 | 05:17:09 | 70 с |
| w01-r2 | PostgreSQL 17.12.0 | **264 PASS / 0 FAIL / 0 SKIP** | `w01-r2-24ec57fe752a` | 05:17:10 | 05:18:20 | 70 с |
| w01-r3 | PostgreSQL 16.16.0 | **264 PASS / 0 FAIL / 0 SKIP** | `w01-r3-f0e378e35450` | 05:18:37 | 05:19:47 | 70 с |
| w01-r3 | PostgreSQL 17.12.0 | **264 PASS / 0 FAIL / 0 SKIP** | `w01-r3-71cfd201c83e` | 05:19:48 | 05:20:58 | 70 с |

**Итого: 1584/1584 PASS. Требование W-0.1.3 выполнено: 264/264 на PostgreSQL 16 и
264/264 на PostgreSQL 17, 0 FAIL, 0 SKIP** (во всех трёх прогонах на каждой версии).

Полная версия каждого кластера (из results JSON):
- PG16: `PostgreSQL 16.16 on x86_64-pc-linux-gnu, compiled by gcc (Ubuntu 7.5.0-3ubuntu1~18.04) 7.5.0, 64-bit`
- PG17: `PostgreSQL 17.12 on x86_64-pc-linux-gnu, compiled by gcc (Ubuntu 7.5.0-3ubuntu1~18.04) 7.5.0, 64-bit`

## 4. Артефакты прогонов (опубликованы в репозитории)

| Артефакт | Описание |
|----------|----------|
| `artifacts/results_16_w01-r{1,2,3}.json` | полные результаты 264 сценариев на PG16 (per-test expected/actual, метаданные) |
| `artifacts/results_17_w01-r{1,2,3}.json` | полные результаты 264 сценариев на PG17 |
| `artifacts/results_all.json` (`w01-r{1,2,3}`) | суммарные JSON обоих версий за прогон |
| `artifacts/test-log-16-w01-r{1,2,3}.txt`, `artifacts/test-log-17-w01-r{1,2,3}.txt` | логи запуска (PASS/FAIL-строки, run_id, время, окружение) |
| `artifacts/pitr-drill-log.txt`, `artifacts/amcheck-*.txt` | доказательства W-0.1.4/0.1.5 (см. `RESTORE_DRILL_REPORT.md`) |
| `artifacts/SHA256SUMS.txt` | checksums всех артефактов |

## 5. Отрицательные сценарии и корректность harness

- Отрицательные сценарии входят в матрицу v1.5.1 и прошли: LR (контракт LOGIN-ролей,
  включая попытки SET ROLE / прямые гранты / обход RLS), UNX (Unknown COMMIT через
  TCP fault-injection прокси, включая UNX-10 — реальный рестарт кластера через `pg_ctl`
  с проверкой долговечности закоммиченной операции) — все зафиксированы как PASS
  в results JSON.
- Корректность harness подтверждается его собственной строгостью: PASS засчитывается
  только при `expected == actual`; моков/подмен нет (проверяется по коду `run_tests.py`,
  checksum которых сверен с `SHA256SUMS.txt`).
- Дополнительно выполнен контрольный запуск скрипта публикации
  `infra/txcore/run-l1-matrix.sh 17` (тот же fail-closed путь, что и в CI): `PG17 verify-test: 264 PASS / 0 FAIL of 264`.

## 6. CI-воспроизведение

`.github/workflows/w01-pg-matrix.yml` повторяет эту методологию на GitHub Actions:
matrix 16/17 → PGDG-установка PostgreSQL → initdb trust-кластера → SHA256-проверка
эталона → 264 сценариев → артефакты job. Недоступность БД или не-264 результат
делают job красным (fail-closed).

## 7. CI: первые прогоны, причины отказов и исправления (честная история)

Первые CI-прогоны на ветке выявили дефекты **контура CI** (не матрицы и не кода
репозитория); все исправлены на этой же ветке. Диагностика велась в два раунда —
первая гипотеза была опровергнута вторым прогоном, история сохранена как есть:

| Прогон | Что упало | Причина (из логов job) | Исправление |
|--------|-----------|------------------------|-------------|
| `w01-pg-matrix` (L1, runs `49729837894`, `49730917669`) | `run_tests.py` падал сразу после SHA256-проверки: `UnicodeEncodeError: 'ascii' codec can't encode character '\u2014' in position 93` → `suite crashed`, `0 PASS / 1 FAIL of 1` | **Раунд 1 (гипотеза, опровергнута):** ASCII-locale stdout. **Раунд 2 (подтверждено traceback'ом run `49731897235`):** ошибка в `psycopg._queries._ensure_bytes` — `query.encode(self._tx.encoding)`; клиентская кодировка наследуется от **server_encoding**, а CI-кластер был создан `initdb --no-locale` без `--encoding` → `SQL_ASCII`; harness выполняет запросы с русским текстом (em-dash в позиции 93 = `txcore_schema.sql`). Локально дефект не воспроизводился, т.к. песочные кластеры создавались с `--encoding=UTF8`. Воспроизведено минимальным скриптом на SQL_ASCII-кластере | `initdb --encoding=UTF8` в `w01-pg-matrix.yml` (и для симметрии в `pitr-staging.sh`, `run-native.sh`). `PYTHONUTF8=1` оставлен как безвредная страховка stdout; **эталон и harness не менялись** (SHA256 сверяются в каждом прогоне) |
| `w01-migrations` (run `49729835565`) | run зарегистрирован, но 0 job'ов: `YAML ERROR: mapping values are not allowed here, line 61 column 227` | в шаге Guard безэкранированная строка `run:` содержала `postgres: ready` — `: ` внутри YAML-скаляра | шаг переписан block-scalar'ом (`run: |`), guard ужесточён (явный exit 1 при пустом `TEST_DATABASE_URL`); YAML валидирован `yaml.safe_load` |
| `w01-migrations` (runs `49731887979`, `49731897203`) | `postgres-blob-gc.test.ts` FAIL: `error: deadlock detected` | 4 воркера vitest параллельно впервые подключались к одной чистой БД и конкурентно применяли миграции (DDL-блокировки) → дедлок; тайминги runner'а выявили то, что локально не проявлялось | `vitest run --no-file-parallelism` — файлы выполняются последовательно (изоляция прогона, тесты не ослаблялись; тот же принцип run-isolation, что и `TX_ONLY` в матрице) |
| **существующий** `ci.yml` quality job (run `49733467927`, PR #61) | `postgres-tenancy.test.ts` FAIL: тот же `error: deadlock detected` (40P01, AccessExclusiveLock) | **предсуществующий вероятностный дефект основного CI**: 60+ файлов vitest параллельно, PG-тесты впервые подключаются к одной БД сервиса → конкурентные миграции → изредка дедлок (на `main` 10 последних прогонов прошли — тайминги runner'а PR-среды триггерили чаще) | шаг `npm run check` разложен на typecheck/lint/vitest/check:colors, vitest — `--no-file-parallelism`; состав проверок не менялся, тесты не ослаблялись |
| `ci.yml` (commit `65aa66a`) | сам новый шаг: YAML-скаляр имени шага с `: ` → workflow без job'ов | тот же класс ошибки YAML-скаляра в имени шага, допущен при разложении check | имя взято в кавычки (commit `cff47be`); все 7 YAML-файлов ветки валидированы `yaml.safe_load` перед пушем |

### Итог CI (head `69c4979`, 2026-12-16 06:31 UTC, все 8 job'ов SUCCESS)

| Workflow | PG16 | PG17 | Run URL |
|----------|------|------|---------|
| W-0.1 L1 Matrix (264 сценариев) | 264/264 PASS, 0 FAIL | 264/264 PASS, 0 FAIL | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49735594135 |
| W-0.1 Migrations | success | success | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49735594157 |
| W-0.1 Backup / PITR validation | ALL PASS | ALL PASS | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49735594182 |
| CI (основной: vitest полный набор, e2e, prod-сборка) | success | — | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49735594042 |

Важно: ни один дефект не относится к тестам, матрице или эталону v1.5.1 — все
четыре ошибки были в конфигурации CI-среды (включая один предсуществующий
вероятностный дефект основного ci.yml) и исправлены конфигурационными изменениями.
Повторные прогоны после исправлений — см. check runs PR #61.

### Раунд независимого аудита (head `765ad3a`, 2026-12-16 07:24 UTC)

Независимый аудит PR #61 подтвердил, что три замечания не были исправлены в
опубликованном коде (drill не был fail-closed, RTO измерялись не-монотонными
часами, SQL_ASCII-лог выдавался за актуальный UTF8-прогон). Исправления —
коммиты `3a0bff0` (pitr-staging.sh fail-closed v2 + монотонные часы + UTF8-гейт),
`37add63` (негативный тест), `32874b7` (CI job негативного теста + PITR_GIT_SHA),
`765ad3a` (фикс установки подмены). Итоговый CI на head `765ad3a` (push run):

| Workflow | PG16 | PG17 | Run URL |
|----------|------|------|---------|
| W-0.1 L1 Matrix (264 сценариев) | 264/264 PASS, 0 FAIL | 264/264 PASS, 0 FAIL | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49743377451 |
| W-0.1 Migrations | success | success | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49743377427 |
| W-0.1 Backup / PITR validation | ALL PASS (UTF8 ×4, RTO монотонные) | ALL PASS | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49743377581 |
| W-0.1 Негативный тест pg_amcheck | NEGATIVE_TEST: PASS (drill exit 1) | NEGATIVE_TEST: PASS | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49743377581 |
| CI (основной: vitest полный набор, e2e, prod-сборка) | success | — | https://github.com/avsuglobov/Var3-Qwen/actions/runs/49743388146 |

По ходу раунда в контуре негативного теста был найден и исправлен дефект самой
тестовой обвязки (не drill): `cat >` через симлинк писал В РЕАЛЬНЫЙ root-owned
бинарник pg_amcheck — Permission denied, подмена не ставилась, drill честно
проходил с настоящим amcheck и тест корректно объявлял провал (run 49742333755).
Исправлено в `765ad3a`: rm-симлинка перед записью + страховки валидности
(подмена — обычный файл, реальный pg_amcheck отвечает, контроль заглушки обязан
вернуть ровно exit 3). В PR-событии того же head один job negative-amcheck PG17
упал на старте из-за внешнего флака runner'а (apt-репозиторий
packages.microsoft.com вернул 403 на `apt-get update` — до запуска теста);
head-прогон (push) того же коммита полностью зелёный, все 4 job'а.
Тесты, матрица и эталон v1.5.1 по-прежнему не менялись.
