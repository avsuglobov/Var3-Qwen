# W-0.1.2 + W-0.1.3 — Staging PostgreSQL 16/17 и матрица запусков

## 1. Контуры staging

Два независимых контура развёрнуты и проверены (детали конфигурации и запуска —
`infra/staging/README.md`, конфиги — `infra/staging/*.yml`, нативная альтернатива —
`infra/staging/run-native.sh`).

### Фактическое исполнение в песочнице (нативный вариант)

| Свойство | Контур PG16 | Контур PG17 |
|----------|-------------|-------------|
| Бинарники | Zonky embedded 16.16.0 | Zonky embedded 17.12.0 |
| Каталог данных | `/home/z/my-project/pg/data16` (отдельный) | `/home/z/my-project/pg/data17` (отдельный) |
| Порт | 54316 | 54317 |
| Unix-сокет | общий каталог `/tmp/pgrun13` (требование harness), TCP 127.0.0.1 | тот же |
| Доступ | только loopback | только loopback |
| Production credentials | отсутствуют | отсутствуют |
| Производственный контур | не затронут (прод-кластер не подключался) | не затронут |

### Docker-вариант (для сред с Docker)

`infra/staging/docker-compose.staging-pg16.yml` (проект `aiws-w01-staging16`,
`postgres:16-alpine`, volume `volumes/stage16-pgdata`, loopback 54326, credentials
`aiws_stage16`) и `docker-compose.staging-pg17.yml` (проект `aiws-w01-staging17`,
`postgres:17-alpine`, volume `volumes/stage17-pgdata`, loopback 54327, credentials
`aiws_stage17`). В песочнице Docker недоступен — Docker-контуры не запускались
локально; эквивалентная валидация образов выполняется в CI
(`.github/workflows/w01-migrations.yml`, service-контейнеры `postgres:16-alpine`
и `postgres:17-alpine`). Ограничение зафиксировано в `RISKS_AND_LIMITATIONS.md` (R-5).

## 2. Проверка миграций и подключения приложения (требование W-0.1.2)

На каждом контуре создана чистая база (`aiws16` / `aiws17`), приложение подключено
как драйвер `postgres` (`DATABASE_URL` → `TEST_DATABASE_URL`), миграции применены
автоматически (`web/lib/server/storage/pg-migrations.ts`, идемпотентные,
`PG_SCHEMA_VERSION=1`), затем выполнен полный набор PG-интеграционных тестов
приложения с fail-closed флагом `AIWS_PG_LIVE_REQUIRED=1`:

| Тест-файл | Что проверяет | PG16 | PG17 |
|-----------|---------------|------|------|
| `postgres-tenancy.test.ts` | изоляция арендаторов, конкурентные записи, русский полнотекстовый поиск, персистентность | PASS | PASS |
| `postgres-reliability.test.ts` | write-behind очередь, ретраи, flush при SIGTERM | PASS | PASS |
| `postgres-blob-gc.test.ts` | сборка мусора blob-вложений | PASS | PASS |
| `postgres-migrations-concurrency.test.ts` | конкурентное применение миграций | PASS | PASS |
| **Итого** | **12/12 PASS на каждой версии** | **12/12** | **12/12** |

Время прогонов: 2026-12-16 05:16:16 UTC (PG16, 2.38 с) и 05:16:22 UTC (PG17, 2.09 с).

## 3. L1-матрица на staging (W-0.1.3)

Характеристики кластеров для L1-матрицы (требования harness v1.5.1): trust auth,
superuser `postgres`, unix-сокет + TCP 127.0.0.1 (fault-injection прокси), возможность
реального рестарта через `pg_ctl` (UNX-10).

Результаты: **264/264 PASS на PG16 и 264/264 на PG17 (× 3 прогона, итого 1584/1584)**
— детально в `L1_TEST_RESULTS.md`.

## 4. Воспроизводимость

- Нативно (среда без root/Docker): `bash infra/staging/run-native.sh 16 && bash infra/staging/run-native.sh 17`.
- Docker: compose-файлы из `infra/staging/`.
- L1: `bash infra/txcore/run-l1-matrix.sh 16 [label] [outdir]` и `... 17 ...` (SHA256 fail-closed).
- CI: `w01-pg-matrix.yml`, `w01-migrations.yml` (матрица 16/17, fail-closed).
