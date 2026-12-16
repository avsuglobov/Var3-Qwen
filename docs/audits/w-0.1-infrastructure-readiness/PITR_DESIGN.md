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
  fail-closed: код возврата 0 только при ALL PASS).
- Параметры: `PITR_PG_BIN` (бинарники, требуется contrib amcheck), `PITR_WORKDIR`,
  порты 54318 (primary) / 54319 (PITR target) / 54320 (latest-WAL target), `PITR_SOCK`.
- Изоляция: кластеры в отдельных каталогах, отдельные порты, production не задействован,
  восстановление выполняется только на собственные тестовые экземпляры.

## 4. Результат staging-валидации (факт)

Полный отчёт с измерениями — `RESTORE_DRILL_REPORT.md`. Кратко (2026-12-16, PG 17.12):

| Проверка | Результат |
|----------|-----------|
| base backup + manifest | PASS (`pg_verifybackup`: successfully verified) |
| непрерывность WAL-архива | PASS (без разрывов, 3+ сегментов от START WAL) |
| PITR на `recovery_target_time` | PASS — 17 строк, партия #3 исключена, md5 совпал |
| восстановление до конца архива | PASS — md5 == primary, **RPO = 0** |
| логический drill (`pg_dump`/`pg_restore`) | PASS — 22 строки, 3/3 constraints validated, amcheck clean |
| amcheck после PITR | clean (heap + indexes) |
| RTO (физический, мс-точность) | 205–721 мс на данных drill (оценка для прод — см. RISKS) |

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

- Drill выполнен на PostgreSQL 17.12 (Debian-бинарники с contrib amcheck); конфигурация
  версия-агностична, в CI (`w01-backup-restore.yml`) тот же скрипт исполняется на PG 16 и 17.
- Объём данных drill — синтетический (сотни строк); время RTO на проде будет
  доминироваться объёмом PGDATA и скоростью восстановления WAL (линейно от объёма).
- Offsite-копирование WAL в песочнице имитировано локальным каталогом; в проде —
  rclone/S3 (механизм уже есть в `backup.sh`).
