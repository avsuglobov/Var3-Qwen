# W-0.1.5 — Restore Drill: отчёт о тестовом восстановлении

Дата: **2026-12-16** (финальный прогон 05:42 UTC), среда: изолированные staging-кластеры
песочницы (PostgreSQL 17.12, Debian-бинарники с contrib; конфигурация версия-агностична,
в CI повторяется на PG 16 и 17). Скрипт: `infra/backup/pitr-staging.sh` (fail-closed,
контрольный прогон скрипта публикации выполнен после его финализации — отчёт основан
на нём). Лог прогона: `artifacts/pitr-drill-log.txt`.

## 1. Подготовка (до восстановления)

| Шаг | Факт |
|-----|------|
| Контрольные записи | синтетическая схема `business`: `orders` (PK id) ↔ `order_items` (FK order_id ON DELETE CASCADE), 3 партии вставок |
| Партия #1 (до base backup) | 10 строк, checksum `a6afccd27b6af30ec3b0e65a9afa9a3f`, t0 зафиксировано |
| Временные метки | все партии фиксируются UTC (`created_at` + метки drill-лога) |
| Ожидаемое состояние | на `target_time` = 17 строк (партии #1+#2), после target — 22 строки (#3 добавлена позже) |
| Контрольные суммы | md5 конкатенации `id:amount` по всем строкам: 17 строк → `2507e93f17dc93dec95ea9250ac612ba`, 22 строки (primary) → `35bf2327048bca3e0b125b40e70b0ea4` |
| data checksums | включены на primary (`initdb --data-checksums`) |
| Base backup | `pg_basebackup -Fp -X none`, 23 MB, manifest SHA256, `pg_verifybackup`: **successfully verified** (1111 мс) |
| START WAL backup | `000000010000000000000002` |
| WAL-архив | `archive_mode=on`, `archive_command=cp`, `archive_timeout=30`, `last_archived=000000010000000000000003`, `failed_count=0` |
| Непрерывность архива | все сегменты от START WAL до last_archived присутствуют без разрывов — PASS (3 сегмента) |

## 2. Сценарий A — PITR до заданной временной точки (отдельный экземпляр, порт 54319)

| Проверка | Ожидание | Факт | Статус |
|----------|----------|------|--------|
| восстановление из base + WAL-архива | подъём до `recovery_target_time = 2026-12-16 05:42:40.732992813` | поднялся, `pg_is_in_recovery()` → false после promote | PASS |
| строки партий #1+#2 | 17 | 17 | PASS |
| строки партии #3 (после цели) | 0 | 0 | PASS |
| md5 контрольная сумма | `2507e93f17dc93dec95ea9250ac612ba` | совпала | PASS |
| связи (FK) | 3 constraint, convalidated=true | 3/3 validated | PASS |
| отсутствие повреждений | amcheck heap+indexes clean | clean (`artifacts/amcheck-a.txt`) | PASS |
| timeline после promote | > 1 | 2 | PASS |
| **RTO (copy+restore+promote+verify)** | измерено | **721 мс** (в параллельном прогоне 05:31 — 373 мс) | — |

## 3. Сценарий B — восстановление до последнего архивированного WAL (RPO, порт 54320)

| Проверка | Ожидание | Факт | Статус |
|----------|----------|------|--------|
| все партии (включая #3) | 22 строки | 22, batch3=5 | PASS |
| md5 == primary | `35bf2327048bca3e0b125b40e70b0ea4` | совпал | PASS |
| **RPO** | окно потери ≤ `archive_timeout` | **0 с** на момент среза архива (последняя архивированная транзакция восстановлена бит-в-бит) | PASS |
| RTO | измерено | **188 мс** (в параллельном прогоне — 353 мс) | — |

## 4. Логический drill — `pg_dump -Fc` / `pg_restore` (паритет с `deploy/scripts/*`)

| Проверка | Ожидание | Факт | Статус |
|----------|----------|------|--------|
| `pg_dump -Fc` signature | `PGDMP` | OK (8.0K custom-формат) | PASS |
| `pg_restore --exit-on-error` в отдельную БД `business_restored` | без ошибок | без ошибок | PASS |
| строки | 22 | 22 | PASS |
| constraints validated | 3/3 | 3/3 | PASS |
| amcheck (`--heapallindexed --parent-check`) | clean | clean (`artifacts/amcheck-logical.txt`) | PASS |
| RTO (dump+restore+amcheck) | измерено | **357 мс** | — |

## 5. Воспроизводимые инструкции

Примечание: `artifacts/amcheck-a.txt` и `artifacts/amcheck-logical.txt` пусты по
содержимому — это «чистый» вывод `pg_amcheck` (инструмент ничего не печатает при
отсутствии повреждений; код возврата 0 и успешные шаги drill зафиксированы в
`artifacts/pitr-drill-log.txt`).

```bash
# требуется PostgreSQL 16/17 + contrib (amcheck), например:
sudo apt-get install -y postgresql-16 postgresql-contrib-16
PITR_PG_BIN=/usr/lib/postgresql/16/bin bash infra/backup/pitr-staging.sh
# ожидаемый финал лога: DRILL_RESULT: ALL PASS; код возврата 0
```

Полный параметрический лог прогона: `artifacts/pitr-drill-log.txt` (SHA256 — в
`artifacts/SHA256SUMS.txt` и `SHA256SUMS.txt` аудита).

## 6. Ссылки на подтверждающие артефакты и CI

- Лог drill + amcheck-артефакты: `artifacts/` настоящего каталога.
- CI-автоматизация: `.github/workflows/w01-backup-restore.yml` (PG16 + PG17, artifacts job).
- Production-восстановление не выполнялось (запрещено спецификацией): drill строго staging-only,
  все экземпляры — на отдельных портах и в отдельных каталогах данных.

## 7. Замечания по RPO/RTO для прод-контура

- Измеренные значения (сотни мс) соответствуют синтетическому объёму; для прод-объёма
  RTO будет доминироваться копированием PGDATA и повтором WAL (линейно от объёма базы).
- RPO прод после внедрения PITR: ≤ `archive_timeout` (30 с) + лаг offsite-копирования.
- Текущий прод-RPO (без PITR, только nightly `pg_dump`): до 24 часов — риск R-2 в
  `RISKS_AND_LIMITATIONS.md`.
