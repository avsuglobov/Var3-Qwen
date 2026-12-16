# W-0.1.1 — Инвентаризация инфраструктуры PostgreSQL

Аудит: **W-0.1 Infrastructure Readiness** (Var3-Qwen, ветка `infra/w-0.1-readiness`)
Дата: **2026-12-16**, база инвентаризации: `main` @ `d37d067616273879e5852e7a036be2ad80f657bc`
Метод: прямой осмотр кода и конфигураций в репозитории + проверка эталонных артефактов
v1.5.1 (SHA256) + фактические прогоны в изолированной staging-среде.

---

## 1. Сводная таблица

| # | Компонент | Что уже существует | Состояние | Что отсутствует / требуется изменить | Риск |
|---|-----------|--------------------|-----------|--------------------------------------|------|
| 1 | Docker / Docker Compose | `docker-compose.prod.yml` (прод-контур: `db` PostgreSQL 16 + `app` Next.js + `nginx`), `web/docker-compose.yml` (dev) | работает в проде | Compose-контуров staging PostgreSQL 16/17 **не было** → добавлены `infra/staging/` | — |
| 2 | PostgreSQL-образы и версии | прод: `postgres:16-alpine`; CI (`ci.yml`): service `postgres:16-alpine` | PG 16 только | **PostgreSQL 17 нигде не проверялся** → CI-матрица 16/17 добавлена | R-4 |
| 3 | Compose-конфигурации | прод: healthcheck `pg_isready`, порт БД наружу не проброшен, секреты из `.env` (без дефолтных паролей: `${POSTGRES_PASSWORD:?...}`) | работает | staging-конфигурации отсутствовали → `infra/staging/docker-compose.staging-pg1{6,7}.yml` | — |
| 4 | Миграции | `web/lib/server/storage/pg-migrations.ts`: `PG_SCHEMA_VERSION=1`, идемпотентно (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`), применяются автоматически при создании postgres-драйвера | работает | Отдельного CLI-раннера миграций нет (миграция == старт приложения); конкурентный запуск покрыт тестом | R-5 |
| 5 | Переменные окружения | `.env.production.example`, `web/.env.example`: `AIWS_DB_DRIVER` (sqlite\|file\|postgres), `DATABASE_URL`, `AIWS_MASTER_KEY`, `AIWS_REQUIRE_MASTER_KEY`, `AIWS_PG_WRITE_RETRIES/DELAY_MS/SHUTDOWN_FLUSH_MS` | документированы | Staging-переменные (`infra/staging/.env.example`) добавлены; прод-переменные не тронуты | — |
| 6 | Подключение приложения к PostgreSQL | `web/lib/server/storage/postgres.ts`: `pg.Pool` (`max: 10`), write-behind очередь с ретраями (дефолт 3, потолок 10), flush при SIGTERM 8 с, телеметрия очереди в `/api/health` | работает | Проверка на PG 17 не выполнялась → выполнена в W-0.1.2 (12/12 интеграционных тестов на 16 и 17) | R-8 |
| 7 | CI workflow | `.github/workflows/ci.yml` (`quality-and-tests`: typecheck+lint+vitest вкл. `postgres-tenancy` на реальном PG 16 service + прод-сборка; `security-e2e`: Playwright R4/R4b/R5), `ui-audit.yml` | работает | Нет отдельных job PG 17, L1-матрицы, миграций на 16+17, backup/restore → добавлены `w01-*.yml` | R-4 |
| 8 | Существующие PG integration tests | `web/tests/postgres-tenancy.test.ts`, `postgres-reliability.test.ts`, `postgres-blob-gc.test.ts`, `postgres-migrations-concurrency.test.ts` (берут `TEST_DATABASE_URL ?? DATABASE_URL`, fail-closed при `AIWS_PG_LIVE_REQUIRED=1`) | работают | — (использованы в W-0.1.2 как проверка staging) | — |
| 9 | Тесты Transactional Core v1.5.1 | ветка `audit/transactional-core-v1.5.1`: `docs/audits/transactional-core-v1.5.1/` — `run_tests.py` (264 сценария, строгий expected==actual), `txcore_schema.sql`, `txcore_security.sql`, 3 эталонных прогона на PG16 и PG17, `SHA256SUMS.txt` | **целостность подтверждена: 26/26 файлов SHA256 OK** | Артефакты не были воспроизводимы в CI → `infra/txcore/run-l1-matrix.sh` (fetch + SHA256 + запуск), CI `w01-pg-matrix.yml` | — |
| 10 | backup/restore scripts | `deploy/scripts/backup.sh`: `pg_dump -Fc` nightly (cron 02:30), retention 14 дней, опц. AES-256-CBC, опц. rclone offsite, самопроверка `tar -tzf`; `deploy/scripts/restore.sh`: drop/recreate + `pg_restore`, восстановление `.data`, chown, рестарт, health-проверка | работают | `pg_dump` — логический слепок: **это НЕ PITR** (наличие `pg_dump` не доказывает PITR) | R-1, R-2, R-3 |
| 11 | WAL/PITR | **отсутствуют**: `archive_mode` не настраивается, WAL-архивирование не ведётся, физических (base) backup нет, восстановление до точки во времени невозможно | отсутствует | Дизайн + staging-валидация добавлены (`PITR_DESIGN.md`, `infra/backup/pitr-staging.sh`, CI `w01-backup-restore.yml`) | R-1 |
| 12 | Мониторинг БД | `/api/health` (телеметрия storage-очереди), `deploy/scripts/healthcheck-alert.sh` (host-level) | частично | Внутренние показатели PostgreSQL (соединения, блокировки, дедлоки, WAL-архив, размеры) не собирались → `infra/monitoring/pg_health.sql` + `pg-health-check.sh` | R-9 |

## 2. Результаты проверки эталонной матрицы v1.5.1

- Источник: ветка `audit/transactional-core-v1.5.1` (commit `7c1d93207b11e5e12555ec23d61a007701f9e8df`), каталог `docs/audits/transactional-core-v1.5.1/`.
- Проверка целостности: `sha256sum -c SHA256SUMS.txt` — **26/26 файлов OK** (см. `L1_TEST_RESULTS.md` §1).
- Harness: `run_tests.py` v1.5.1 — 264 сценария; обязательная изоляция `TX_ONLY=16|17` (отказ стартовать без пина версии); соединение по unix-сокету `TX_PGHOST` (порты `TX_P16=54316`/`TX_P17=54317`, superuser `postgres`, trust auth), обязательный TCP 127.0.0.1 (fault-injection прокси UNX), реальный рестарт кластера в UNX-10 через `pg_ctl`.
- Эталонные прогоны в репозитории: `results_16_run{1,2,3}.json`, `results_17_run{1,2,3}.json` — по 3 прогона на версию; воспроизведено в W-0.1.3 той же методологией (6 прогонов).

## 3. Staging-контуры: изоляция

Требование W-0.1.2 — два независимых контура PostgreSQL 16 и 17. Выполнение:

| Свойство | Контур PG16 | Контур PG17 |
|----------|-------------|-------------|
| Docker (для сред с Docker) | `infra/staging/docker-compose.staging-pg16.yml`, проект `aiws-w01-staging16`, volume `./volumes/stage16-pgdata`, порт `127.0.0.1:54326` | `docker-compose.staging-pg17.yml`, проект `aiws-w01-staging17`, volume `./volumes/stage17-pgdata`, порт `127.0.0.1:54327` |
| Credentials | `aiws_stage16` / пароль генерируется локально (не коммитится) | `aiws_stage17` / отдельный пароль |
| Нативная альтернатива (среды без Docker) | `infra/staging/run-native.sh 16` → отдельный `initdb`-кластер в собственном каталоге, порт 54316 | `run-native.sh 17` → собственный каталог, порт 54317 |
| Доступ к production | нет (отдельные порты/каталоги/проекты, prod `DATABASE_URL` не используется) | нет |

Фактическая проверка миграций и подключения приложения выполнена на нативных кластерах
песочницы (PostgreSQL 16.16.0 и 17.12.0, Zonky-бинарники): свежесозданные базы `aiws16`/`aiws17`,
полный набор PG-интеграционных тестов приложения — **12/12 PASS на каждой версии**
(детали: `POSTGRES_16_17_MATRIX.md`). Docker-контуры в песочнице воспроизвести нельзя
(Docker недоступен) — это честно зафиксировано в `RISKS_AND_LIMITATIONS.md` (R-5);
эквивалентная валидация образов `postgres:16-alpine`/`postgres:17-alpine` выполняется в CI
(`w01-migrations.yml`, service-контейнеры).

## 4. Выводы

1. Стек TypeScript/Node.js + React/Next.js + PostgreSQL сохраняется, полный rewrite не требуется.
2. Критические пробелы до W-0.1: отсутствие PITR (R-1/R-2), отсутствие проверки PG17 (R-4),
   отсутствие автоматизированного restore-drill (R-3) — закрываются настоящим PR.
3. Существующие скрипты `deploy/scripts/*` и CI не изменяются; все дополнения добавлены
   в новых каталогах (`infra/`, `.github/workflows/w01-*.yml`, `docs/audits/w-0.1-*`).
