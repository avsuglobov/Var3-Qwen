# W-0.1.4 — Архитектура резервирования: physical backup + WAL/PITR (staging)

## 1. Проблема

Текущий прод-контур (`docker-compose.prod.yml` + `deploy/scripts/backup.sh`) содержит
**только логический слепок** (`pg_dump -Fc`, nightly 02:30). Это даёт RPO до 24 часов:
транзакции между дампами при потере данных восстановить невозможно. Наличие `pg_dump`
**не является** PITR (явное требование спецификации W-0.1).

## 2. Целевая архитектура (staging-проверено, прод — по отдельному разрешению)

```
                    ┌──────────────────────────────── prod/staging primary ──────────────┐
                    │  postgres (data-checksums)                                         │
                    │  archive_mode = on                                                 │
                    │  archive_command = 'test ! -f $ARCH/%f && cp %p $ARCH/%f'          │
                    │  archive_timeout = 30   (максимальная потеря: незавершённый сегмент)│
                    │  wal_level = replica, wal_compression = on                         │
                    └───────────────┬───────────────────────────────┬────────────────────┘
                                    │ физический base backup        │ непрерывный WAL-архив
                                    ▼                               ▼
                    ┌─────────────────────────┐     ┌───────────────────────────────┐
                    │ base backup (pg_base     │     │ WAL archive: 24-segment files │
                    │ backup -Fp -X none,      │     │ + .backup/.history, проверка  │
                    │ manifest SHA256,         │     │ непрерывности, retention      │
                    │ pg_verifybackup)         │     │ (например 14 дней)            │
                    └───────────────┬─────────┘     └──────────────┬────────────────┘
                                    │                              │
                                    ▼                              ▼
                    ┌────────────────────────────────────────────────────────────┐
                    │  restore target (ОТДЕЛЬНЫЙ экземпляр):                      │
                    │  cp base -> datadir; postgresql.auto.conf:                  │
                    │    archive_mode = off  (новые таймлайны не пишут в архив)   │
                    │    restore_command = 'cp $ARCH/%f %p'                       │
                    │    recovery_target_time = '<T>' | без цели (до конца архива)│
                    │  recovery.signal → восстановление → promote → amcheck       │
                    └────────────────────────────────────────────────────────────┘
```

Ключевые решения (обоснование):

1. **Физический base backup** — `pg_basebackup -Fp -X none` с манифестом SHA256;
   верификация `pg_verifybackup` (проверка каждого файла по манифесту). WAL за период
   backup берётся из архива (именно поэтому `-X none`), а не стримится — это
   одновременно и проверка работоспособности архивирования.
2. **WAL-архивирование** — `archive_command` на локальный каталог (в проде —
   offsite-каталог/rclone-remote, как уже сделано в `backup.sh` для дампов).
   `archive_timeout=30` ограничивает окно потери последнего незавершённого сегмента.
3. **Непрерывность архива** — обязательная проверка: все 24-сегментные файлы от
   START WAL backup'а до `last_archived_wal` присутствуют без разрывов (скрипт
   прерывает drill при первом же gap).
4. **PITR** — восстановление на отдельный экземпляр: `restore_command` + `recovery_target_time`
   + `recovery_target_action=promote`. Цель выбирается между контрольными вставками,
   точность проверяется контрольными суммами строк.
5. **Изоляция restore-инстансов** — `archive_mode = off` в `postgresql.auto.conf`
   restore-инстанса: его новые таймлайны (после promote) не попадают в общий архив.
   (Найдено и исправлено в ходе первого прогона drill: без этого сценарий «до конца
   архива» уходил по таймлайну соседнего restore-инстанса.)
6. **Целостность после восстановления** — `amcheck` (`--heapallindexed --parent-check`
   по всем таблицам/индексам — расширение из contrib), `convalidated` внешних ключей,
   md5-контрольные суммы строк.
7. **Retention** — рекомендуемая политика: WAL-архив 14 дней (синхронно с
   `AIWS_BACKUP_RETENTION_DAYS` прод-скрипта); base backup — 2 последних;
   архив-каталог offsite копируется тем же rclone-механизмом, что и дампы.

## 3. Конфигурация (staging, воспроизводимо)

- Скрипт: `infra/backup/pitr-staging.sh` (полностью автоматизированный drill,
  **fail-closed v2**: exit code проверяется для КАЖДОЙ обязательной операции —
  pg_amcheck, запуск/остановка каждого инстанса, SQL-операции, команды
  восстановления; любой сбой ⇒ exit != 0 и `DRILL_RESULT: FAIL`;
  `ALL PASS` — только при успехе всех проверок; RTO — монотонными часами
  `time.monotonic_ns()`; явный `SHOW server_encoding`=UTF8 на каждом инстансе;
  SHA коммита прогона и версия PostgreSQL фиксируются в логе).
  Негативный контроль: `infra/backup/test-negative-amcheck.sh` — подменённый
  pg_amcheck (всегда exit 3) обязан ронять drill.
- Параметры: `PITR_PG_BIN` (бинарники, требуется contrib amcheck), `PITR_WORKDIR`,
  порты 54318 (primary) / 54319 (PITR target) / 54320 (latest-WAL target), `PITR_SOCK`.
- Изоляция: кластеры в отдельных каталогах, отдельные порты, production не задействован,
  восстановление выполняется только на собственные тестовые экземпляры.

## 4. Результат staging-валидации (факт)

Полный отчёт с измерениями — `RESTORE_DRILL_REPORT.md`. Кратко (CI-прогоны
2026-12-16 07:24 UTC, run 49743377581, head `765ad3a`, PG 16.16 и PG 17.12 —
по одному полному drill на версию; оба `DRILL_RESULT: ALL PASS`, exit 0):

| Проверка | Результат |
|----------|-----------|
| base backup + manifest | PASS (`pg_verifybackup`: successfully verified, exit code проверен) |
| непрерывность WAL-архива | PASS (без разрывов, 3 сегмента от START WAL, `failed_count=0`) |
| PITR на `recovery_target_time` | PASS — 17 строк, партия #3 исключена, md5 совпал, timeline=2 (обе версии) |
| восстановление до конца архива | PASS — md5 == primary, **RPO = 0** |
| логический drill (`pg_dump`/`pg_restore`) | PASS — 22 строки, 3/3 constraints validated, amcheck exit 0 |
| amcheck после PITR и логического drill | exit 0 на обеих версиях (exit code обязателен) |
| `SHOW server_encoding` | UTF8 ×4 (primary, A, B, business_restored) на обеих версиях |
| негативный тест (подменённый pg_amcheck, exit 3) | PASS — drill роняется (exit 1, `DRILL_RESULT: FAIL`) на обеих версиях |
| RTO (монотонные часы `time.monotonic_ns`) | A: 1227.8/759.2 мс, B: 1317.4/338.1 мс, логический: 288.8/334.5 мс (PG16/PG17) — все значения неотрицательные (оценка для прод — см. RISKS) |

## 5. Внедрение в прод-контур (план, требует отдельного разрешения пользователя)

1. В `docker-compose.prod.yml` сервису `db` добавить команду/conf: `archive_mode=on`,
   `archive_command` на каталог volume `./volumes/wal-archive`, `archive_timeout=30`.
2. Base backup: cron-задача `pg_basebackup` (либо pgBackRest/WAL-G — отдельное решение
   с пользователем); манифест верифицировать `pg_verifybackup` после каждого backup.
3. Непрерывность архива + `pg_stat_archiver.failed_count` — в мониторинг
   (`infra/monitoring/pg-health-check.sh` уже проверяет, интеграция алертов —
   в `deploy/scripts/healthcheck-alert.sh`).
4. Periodic restore drill — `w01-backup-restore.yml` (staging) по расписанию.
5. RPO после внедрения: ≤ `archive_timeout` + лаг offsite-копирования (~минуты);
   RTO: время restore последнего base backup + повтор WAL (оценка по объёму данных).

## 6. Ограничения staging-проверки

- Первоначальный drill был исполнен на PostgreSQL 17.12 в песочнице; в раунде
  аудита PR #61 тот же скрипт (fail-closed v2) исполнен в CI на PG 16.16 и PG 17.12
  (`w01-backup-restore.yml`, все 4 job'а SUCCESS), логи обеих версий опубликованы
  в `artifacts/` с SHA коммита прогона и явными UTF8-проверками.
- Объём данных drill — синтетический (сотни строк); время RTO на проде будет
  доминироваться объёмом PGDATA и скоростью восстановления WAL (линейно от объёма).
- Offsite-копирование WAL в песочнице имитировано локальным каталогом; в проде —
  rclone/S3 (механизм уже есть в `backup.sh`).
