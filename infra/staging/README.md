# W-0.1.2 — Staging PostgreSQL 16/17: запуск и остановка

Два независимых тестовых контура для проверки миграций, подключения приложения и
L1-матрицы. Контур = отдельная база, отдельные credentials, отдельный volume/каталог
данных, отдельный порт. Production-контейнер, production-volume и production
`DATABASE_URL` не используются.

## Вариант A — Docker (рекомендуемый, для сред с Docker)

```bash
cd infra/staging

# поднять (пароли генерируются на месте и не сохраняются в репозиторий)
STAGE16_PG_PASSWORD=$(openssl rand -hex 16) docker compose -f docker-compose.staging-pg16.yml up -d
STAGE17_PG_PASSWORD=$(openssl rand -hex 16) docker compose -f docker-compose.staging-pg17.yml up -d

# статус / логи
docker compose -f docker-compose.staging-pg16.yml ps
docker compose -f docker-compose.staging-pg17.yml logs db-stage17

# остановка (данные сохраняются) / полный снос (данные удаляются)
STAGE16_PG_PASSWORD=... docker compose -f docker-compose.staging-pg16.yml down
STAGE16_PG_PASSWORD=... docker compose -f docker-compose.staging-pg16.yml down -v
```

| | PG16 | PG17 |
|---|---|---|
| Строка подключения | `postgresql://aiws_stage16:<пароль>@127.0.0.1:54326/aiws_stage16` | `postgresql://aiws_stage17:<пароль>@127.0.0.1:54327/aiws_stage17` |
| Volume | `infra/staging/volumes/stage16-pgdata` | `infra/staging/volumes/stage17-pgdata` |
| Ports | loopback 54326 | loopback 54327 |

## Вариант B — нативный (среды без Docker, без root)

```bash
bash infra/staging/run-native.sh 16    # кластер на порту 54316
bash infra/staging/run-native.sh 17    # кластер на порту 54317
bash infra/staging/run-native.sh 16 stop   # остановка
```

Скачивает Zonky-бинарники (16.16.0 / 17.12.0) с Maven Central, создаёт отдельный
кластер в собственном каталоге (`W01_NATIVE_ROOT`, по умолчанию `/tmp/w01-native`),
trust-auth, только loopback. Использовался в песочнице для фактической валидации
(W-0.1.3: 6 прогонов L1-матрицы) — см. `docs/audits/w-0.1-infrastructure-readiness/POSTGRES_16_17_MATRIX.md`.

## Проверка миграций и подключения приложения

На контуре с запущенным PostgreSQL (любой вариант):

```bash
cd web
TEST_DATABASE_URL='postgresql://aiws_stage16:<пароль>@127.0.0.1:54326/aiws_stage16' \
AIWS_PG_LIVE_REQUIRED=1 npx vitest run \
  tests/postgres-tenancy.test.ts tests/postgres-reliability.test.ts \
  tests/postgres-blob-gc.test.ts tests/postgres-migrations-concurrency.test.ts
```

`AIWS_PG_LIVE_REQUIRED=1` — fail-closed: пропуск live-тестов при недоступной БД
завершается ошибкой, а не SKIP. Миграции применяются драйвером автоматически при
первом подключении (`web/lib/server/storage/pg-migrations.ts`).

## Изоляция от production

- Отдельные compose-проекты `aiws-w01-staging16` / `aiws-w01-staging17`; прод-стек
  (`aiws`) не упоминается в конфигурации staging.
- Пароли генерируются при запуске; в репозиторий не попадают; прод-credentials
  не используются.
- Порты проброшены только на `127.0.0.1`.
- Нативные кластеры живут в отдельных каталогах данных и пишут логи отдельно.

## Создание платных/внешних ресурсов

Не требуется: оба варианта используют локальные ресурсы. Облачные серверы и
платные услуги не создавались.
