# W2_1_0_AUDIT_REPORT — Аудит текущего состояния и проектирование TAC Secret Provisioning

**Подэтап:** W-2.1.0 — read-only аудит и дизайн (без реализации; реализация — W-2.1.1, только по отдельному разрешению владельца).
**Режим работы:** строго read-only — без изменений кода, SQL, миграций, CI/CD; единственный допустимый git-артефакт — ветка `audit/w2-1-0-tac-secret-provisioning` от актуального `main` с документами W-2.1.0 (§3 задания W-2.1.0).
**Дата:** 2026-12-17.
**Задание:** PROMPT W-2.1.0 (read-only audit / design: TAC Secret Provisioning; разделы 3–11).

---

## 0. База аудита

| Параметр | Значение |
|---|---|
| Repository URL | https://github.com/avsuglobov/Var3-Qwen |
| **Исходный SHA `main` (HEAD на момент ответвления)** | **`75a850e5eddf1c6587073c01b4001ff35e26f349`** |
| Исходный Git tree SHA `main` | `2b136229ec7776bc9726980fba896cb621073129` |
| HEAD `main` — merge-коммит PR #66 «W-2.0 closeout and independent audit» | `75a850e` (2026-12-17) |
| Ветка аудита W-2.1.0 | `audit/w2-1-0-tac-secret-provisioning` (создана от `75a850e`; до добавления документов — идентичный tree, см. Приложение B) |
| Состояние рабочего дерева при клонировании | чистое (`git status --porcelain` — пусто); незавершённых изменений нет |
| Количество отслеживаемых файлов | **1179** на момент создания ветки (`git ls-files`; сводка полноты — Приложение A; доказательство сохранности — совпадение Git tree, Приложение B) |
| Способ верификации | свежий `git clone` по HTTPS (не устаревшая локальная копия); SHAs зафиксированы до создания ветки |

Правила сохранности соблюдены (§3.5 задания): существующие файлы не удалялись и не переименовывались; исходный код, SQL-миграции, конфигурация CI не изменялись; новые документы добавляются только в `docs/waves/w-2-tac-transaction-manager/w2-1-secret-provisioning/`; force push не используется; `main` не изменяется.

---

## 1. Проверенные компоненты и материалы (§6.1 задания)

Каждая строка — фактический источник в репозитории на SHA `75a850e`. Формат ссылок: `файл:строки`.

### 1.1. SQL-контракт TAC (применён волной W-1, верифицирован)

| Компонент | Источник | Фактическое состояние |
|---|---|---|
| Таблица `app.actor_context_keys` (группа J) | `infra/txcore/migrations/TC-0103-schema-BJ-core-tac.sql:414-422` | `key_id text PK`; `secret bytea NOT NULL CHECK (octet_length(secret) >= 32)`; `max_ttl_seconds integer NOT NULL DEFAULT 300 CHECK (BETWEEN 5 AND 3600)`; `enabled boolean DEFAULT true`; `created_at`; `retired_at timestamptz` (без удаления) |
| Таблица `app.actor_context_nonces` | `TC-0103:424-431` | `nonce text PK`; FK `key_id` с `ON DELETE CASCADE`; `expires_at`; индекс по `expires_at` |
| Таблица `app.actor_sessions` | `TC-0103:433-446` | PK `backend_pid`; привязка `(backend_pid, server_start)`; TTL-колонка `expires_at`; `scope ∈ {tenant, workspace}` |
| `app.fn_actor_establish` | `TC-0108:511-590` | SECURITY DEFINER; unknown/disabled `key_id` → 42501 (523-529); TTL-проверка `until` против `max_ttl_seconds` (530-534); валидация payload (535-539); проверка активного пользователя (547-550); каноническая строка `key_id|nonce|epoch|actor|tenant|workspace|scope` (552-557); HMAC-SHA256 через `public.hmac(...,'sha256')` (558-562); одноразовый nonce — `unique_violation` → 42501 (566-573); UPSERT `actor_sessions` с привязкой `pg_backend_pid()/pg_postmaster_start_time()` (574-587) |
| `app.fn_actor_session_clear` | `TC-0108:593-599` | удаление строки контекста своего backend (clear-on-return, ACT-13) |
| `app.fn_operator_establish` | `TC-0108:607-644` | операторский контекст без подписи — якорь `db_principal ↔ session_user`; TTL 15 минут (633) |
| `app.fn_session_context` / `fn_session_actor_id` / `fn_session_tenant_id` / `fn_session_workspace_id` / `fn_session_scope` | `TC-0108:650-676` | чтение контекста ТОЛЬКО из строки своего backend с `(pid, server_start, expires_at > now())` — fail-closed |

### 1.2. Ролевой контракт и грантовая модель (W-1)

| Компонент | Источник | Фактическое состояние |
|---|---|---|
| 6 функциональных NOLOGIN-ролей | `TC-0108:60-75` | `aiws_migrator`, `aiws_app`, `aiws_readonly`, `aiws_operator`, `aiws_rls_helper (BYPASSRLS)`, `aiws_grant_admin`; нормализация NOLOGIN+NOSUPERUSER+… на каждом применении (79-99) |
| LOGIN-контракт (8 ролей, v1.5 P0-LR) | `TC-0108:157-355` | allowlist: `app_login→aiws_app`; `op_login/op2_login/op3_login→aiws_operator` (+`op3_login→aiws_grant_admin`); `ro_login/bi_login→aiws_readonly`; `ga_login/ga2_login→aiws_grant_admin` (182-189, 193-195). Атрибуты нормализуются при каждом прогоне (208-214); прямые ACL LOGIN-ролей в `app` отзываются на каждом прогоне (249-253); fail-closed верификация атрибутов/членств/транзитивной достижимости/остаточных ACL/чужих привилегированных LOGIN (255-353) |
| Создание LOGIN-ролей без паролей | `TC-0108:209-213` | «passwordless; **production provisioning MUST set credentials**» (211) — пароли задаются администратором БД вне миграции |
| Гранты группы J | `TC-0108:390-395` | `SELECT` на `actor_context_keys`, `SELECT/INSERT/DELETE` на nonces, полный CRUD на `actor_sessions` — **только** `aiws_rls_helper`; `REVOKE ALL ON SCHEMA app FROM PUBLIC` (365); runtime-роли (`aiws_app`) грантов на группу J не имеют; deny-all: «No RLS policies exist on these tables (deny-all for runtime roles)» (`TC-0103:411`) |
| Миграционный журнал | `TC-0101:29-41` | `migration.schema_migrations (id, name, checksum sha256, applied_at, applied_by, duration_ms)`; записывается раннером в той же транзакции, что и DDL; административная поверхность без доступа runtime |
| Fail-closed верификация окружения | `TC-0101:50-106` | PG 16/17, pgcrypto, `max_prepared_transactions=0`, UTF8 — иначе EXCEPTION; серверная конфигурация раннером не меняется |
| Раннер `migrate.py` | `MIGRATION-RUNBOOK:55-68`; `infra/txcore/migrate.py:330-343`, `:229-272` | строгий порядок TC-0101…TC-0108; сверка checksum; advisory lock; fail-closed при неизвестном состоянии журнала; DSN — аргумент `--dsn` либо env `TX_MIGRATE_DSN`. `apply_one()` выполняет SQL-текст миграции **без передачи параметров**: `cur.execute(it["sql"])` (`migrate.py:254`); реестр строго равен фазовому набору TC-0101…TC-0108 — любой иной состав прерывает раннер отказом реестра (`migrate.py:144-148`); fail-closed валидация журнала допускает только точный префикс фазовых id (`migrate.py:167-189`) |
| Единственный привилегированный LOGIN | `MIGRATION-RUNBOOK:19-21`; `TC-0108:196-201` | кластерный bootstrap-принципал `postgres` (exemption), любая иная привилегированная LOGIN прерывает deployment |

### 1.3. Документы и принятые решения (не пересматриваются)

| Документ | Статус | Ключевое для W-2.1.0 |
|---|---|---|
| `docs/architecture/transactional-core-oad-decisions-v1.0/OAD-04-TAC-SECRET-PROVISIONING.md` | **Утверждён** владельцем — merge PR #63 от 2026-12-16 (`b1dfd3b`); строка статуса: OAD-04:3 | Единая модель: секрет рождается во внешнем защищённом источнике; deploy-принципал (НЕ runtime) делает контрактный INSERT в `app.actor_context_keys` и доставляет секрет в память backend (§4:47-55); целевой источник V1 (KMS), переходный V2 (deployment-secret: файл 0600 сервис-аккаунта / инъекция оркестратора); «просто env» НЕ безопасен (§3:40, §8:111-119); ротация ≥90 дней, 6 шагов, дренаж ≤ max_ttl 120 c, `retired_at` без удаления (§7:94-107); аварийная ротация — retire до деплоя нового (§7:107); гигиена артефактов (§8); fail-closed при отсутствии секрета (§10:136); аудит-протокол без значения секрета (§11:141-145); тесты T-04-01…15 (§12); OQ-04-1 (KMS), OQ-04-2 (Ed25519), **OQ-04-3 (изоляция секретов сред — детализируется настоящим W-2.1.0)** (§15:191-197) |
| `docs/architecture/transactional-core-oad-decisions-v1.0/DECISION-LOG.md:46-56` | D-OAD-04 — запись журнала | класс Blocker; гейт W-2 (TC-0301); правило изменения решений (§3:70-74) |
| `docs/waves/w-2-tac-transaction-manager/W2_OPEN_DECISIONS.md:18-24` | **D-02 — ПРИНЯТО владельцем 2026-12-17** | отдельные TAC secret values и отдельные keyring для Development/Test/Staging/Production; один секрет не используется в нескольких окружениях; production-секрет недоступен разработчикам, CI и Staging; раздельные полномочия provisioning/delivery/rotation/revoke; все операции аудируются; секреты запрещено помещать в GitHub, логи, CI; единый KMS допустим при раздельных секретах/keyring/namespace/политиках; dev/test — эфемерные; конкретный провайдер и пошаговый runbook — задача W-2.1 |
| `W2_OPEN_DECISIONS.md:26-30` | D-11 (гейт staging, W-2.2+) | применение W-1 к staging — только после установки паролей 8 LOGIN-ролей (`docs/waves/w-1-database-foundation/MIGRATION-RUNBOOK.md:99-113` — блокирующее условие); пароли задаёт DB-админ по защищённому каналу, «единый пароль для всех ролей запрещён»; секреты в CI запрещены — staging-прогоны ACT/SPOOF выполняются вне CI-секретов |
| `W2_OPEN_DECISIONS.md:79-82` | OQ-04-1 / OQ-04-2 | выбор KMS не блокирует волны (V2 полностью работоспособен); Ed25519 — вне базового плана |
| `docs/waves/w-2-tac-transaction-manager/W2_READINESS_REPORT.md` | W-2.0-CLOSE (PR #66) | §3.1 — TAC/TM в `web/` отсутствуют полностью; §3.2 — SQL-контракт применён и верифицирован; §9 — критерии входа W-2.1 (строка 229); §11 — статусы D-01…D-13 (строки 260-266); R-09 «Нет инфраструктуры секрета TAC» (строка 196); R-17 «Секреты в CI запрещены» (строка 204) |
| `W2_IMPLEMENTATION_DESIGN.md` | проект W-2.0 | §2.1 — криптосхема без изменений (HMAC-SHA256, канонизация, `key_id` — пример `tac-<yyyymm>-1`, «не обязательный формат с env-суффиксом; уникальность key_id требуется в пределах БД», стр. 35); §2.3 — `tac/keys.ts` keyring ТОЛЬКО в памяти, fail-closed старт (стр. 53-55); §4 — механизм провижининга W-2.1 по OAD-04, `key_id='tac-<yyyymm>[-<env>]-1'` допустим, изоляция сред по D-02 (стр. 138) |
| `W2_IMPLEMENTATION_PLAN.md:16-30` | план W-2.1 | объём: TC-0301 (формат по `POSTGRES_MIGRATION_PLAN.md:196-204`), delivery, `web/lib/server/tac/keys.ts`, ротация/отзыв, аудит, TAC-09-сканер; критерии выхода (стр. 30); staging — только после D-11; production вне W-2.1 |
| `docs/architecture/transactional-core-oad-decisions-v1.0/SECURITY-REQUIREMENTS.md:46-64` | SR-16…SR-20 | SR-16 единая модель; SR-17 гигиена (env не безопасен по умолчанию); SR-18 ротация ≥90 дней + немедленно при компрометации, retired без удаления; SR-19 гигиена пула; SR-20 deny-all группы J; матрица хранения чувствительных данных (§3:57-64): «Секрет TAC — внешний источник + память backend + actor_context_keys (deny-all); НЕ в логах/дампах/CI/репозитории/журнале миграций» |
| `docs/architecture/transactional-core-implementation-v1.0.1/POSTGRES_MIGRATION_PLAN.md:196-204` | TC-0301 спека | INSERT `(key_id='tac-<yyyymm>-1', secret=<32+ байта>, max_ttl_seconds=120, enabled=true)`; rollback `UPDATE ... SET retired_at=now()`; validation T-04-01…03; секрет не попадает в журнал/логи/дампы |

### 1.4. Код приложения и текущая конфигурация секретов

| Компонент | Источник | Фактическое состояние |
|---|---|---|
| TAC/TM в `web/` | grep по `web/lib`, `web/app` (`actor_context_keys`, `fn_actor_establish`, `tac/`) | **0 вхождений** — код TAC/TM отсутствует (независимо подтверждает `W2_READINESS_REPORT.md` §3.1:74). Проверка выполнена по всему дереву `web/lib` и `web/app` |
| Подключение к PostgreSQL (легаси) | `web/.env.example` (комментарии «postgres — мультитенантный контур»); `docker-compose.prod.yml:53` | `DATABASE_URL` — единый пользователь (`aiws`), пароль из env compose (`${POSTGRES_PASSWORD:?…}`); 8-ролевой контракт W-1 приложением пока не используется (переключение пулов — W-2.3, `W2_IMPLEMENTATION_DESIGN.md:109`) |
| Легаси-vault секретов | `web/lib/server/secrets.ts`; `web/.env.example` (шапка); `web/tests/secrets-crypto.test.ts` | интеграционные credentials в `.data/secrets.json` (AES-256-GCM `AIWS_MASTER_KEY`); production без ключа НЕ стартует — fail-closed (`AIWS_REQUIRE_MASTER_KEY="1"`, `docker-compose.prod.yml:56`); вне периметра TAC-секрета (относится к OAD-06/OAD-13) |
| Прод-доставка секретов (легаси) | `docker-compose.prod.yml:12-15,27-29,49-56`; `.env.production.example` | `.env` рядом с compose (chmod 600 рекомендован, строка 3 примера): `POSTGRES_PASSWORD`, `AIWS_MASTER_KEY`, `BACKUP_ENCRYPTION_KEY`, `ALERT_TG_BOT_TOKEN`. Обязательная проверка пустых значений в compose (`:?`) и приложении (`assertProductionConfig` — комментарий `.env.production.example:17`) |
| Гигиена репозитория | `.gitignore:11-31` | `.env`, `.secrets/`, `.data*`, `*.env*` (кроме `!.env.example`, `!.env.production.example`) вне git; проверка трекинга: секретоподобные файлы в индексе отсутствуют (только примеры с пустыми значениями — `.env.production.example:11,18,24,37`; `web/.env.example`) |
| Staging-контур W-0.1.2 | `infra/staging/README.md:13-15,61-68` | отдельные БД `aiws_stage16/17`, пароли генерируются на месте и не сохраняются, loopback-only, изоляция от прод-стека; single-user модель (ещё не 8 LOGIN-ролей) |
| Backups | `deploy/scripts/backup.sh`; `.env.production.example:21-24` | шифрование архива `BACKUP_ENCRYPTION_KEY` (если не задан — открыто + loud warning); pg_dump приложения не должен содержать группу J — требование OAD-04 §8:116 («группа J исключена из дампов приложения; dumps выполняет DB-админ») |

### 1.5. CI/CD (существующая конфигурация не меняется)

| Workflow | Триггеры (`.github/workflows/…`) | Секреты |
|---|---|---|
| `ci.yml:9-13` | push в `main`, PR в `main` | нет `secrets.*`; локальный PG16 сервис-контейнер с тестовыми `aiws:aiws` (стр. 20-38) |
| `txcore-security-drift.yml:36-44` | schedule (пн 04:00 UTC), PR в `main` (paths `infra/txcore/**`, сам workflow), `workflow_dispatch` | нет `secrets.*`; production-DSN удалён из CI (R1, стр. 22-25, 163-169: «CI не хранит и не передаёт production-DSN»); target read-only; негативные тесты fail-closed (129-161) |
| `ui-audit.yml` | PR в `main` (paths web UI), dispatch | — |
| `w01-backup-restore.yml`, `w01-migrations.yml`, `w01-pg-matrix.yml` | PR в `main`; **push в ветки `infra/**` и `audit/**`**; dispatch | локальные эфемерные PG-кластеры |
| `w1-database-foundation.yml` | PR в `main`; push в `implementation/**`; dispatch | локальные эфемерные PG-кластеры |

**Следствие для W-2.1.0:** push ветки `audit/w2-1-0-tac-secret-provisioning` попадает под шаблон `audit/**` и **автоматически запускает** `w01-backup-restore`, `w01-migrations`, `w01-pg-matrix` (конфигурация CI не меняется — §3.5 задания). Ручные запуски не производились; фактический результат автопрогонов зафиксирован в финальном отчёте W-2.1.0. Документационные изменения (`docs/**`) не влияют на их исход, т.к. три workflow проверяют W-1-инфраструктуру на локальных эфемерных кластерах.

---

## 2. Подтверждённые факты (F-01…F-20)

| ID | Факт | Источник |
|---|---|---|
| F-01 | Репозиторий публичен (анонимный HTTPS clone и страница репозитория доступны без аутентификации) | клонирование без credentials; `https://github.com/avsuglobov/Var3-Qwen` → HTTP 200 |
| F-02 | База аудита: `main` @ `75a850e5eddf1c6587073c01b4001ff35e26f349`, tree `2b136229ec7776bc9726980fba896cb621073129`, 1179 файлов, рабочее дерево чистое | §0; Приложение B |
| F-03 | SQL-контракт группы J (TAC-хранилище) и TAC-функций применён волной W-1 и верифицирован (26 обязательных проверок) | `TC-0103:397-447`; `TC-0108:473-676`; `W2_READINESS_REPORT.md` §3.2 |
| F-04 | Группа J deny-all для runtime-ролей: гранты только `aiws_rls_helper`; `REVOKE ALL ... FROM PUBLIC`; прямые ACL LOGIN-ролей в `app` отзываются на каждом прогоне | `TC-0108:365,390-395,249-253`; `TC-0103:411` |
| F-05 | `fn_actor_establish`: unknown/disabled key → 42501; TTL против `max_ttl_seconds`; HMAC-SHA256 проверяется в БД; nonce одноразовый (replay → 42501) | `TC-0108:523-573` |
| F-06 | Контракт секрета: ≥32 байта CSPRNG; `max_ttl_seconds` 5..3600 (default 300); стартовое значение 120 c по TC-0301/OAD-04; TTL токена ≤ max_ttl | `TC-0103:414-422`; `POSTGRES_MIGRATION_PLAN.md:196-204`; `OAD-04:29` |
| F-07 | 8 LOGIN-ролей создаются БЕЗ паролей; «production provisioning MUST set credentials»; пароли задаёт DB-админ по защищённому каналу, уникальные, единый пароль запрещён; повторное применение TC-0108 НЕ сбрасывает пароли | `TC-0108:209-213`; `MIGRATION-RUNBOOK.md:99-113` |
| F-08 | Миграции — только через административный deploy-принципал `postgres` (документированное исключение); журнал миграций атомарен и не содержит секрета | `MIGRATION-RUNBOOK.md:3-7,55-68`; `OAD-04:86` |
| F-09 | Код TAC/TM в приложении отсутствует (W-2.2/W-2.3 не начаты); никакие маршруты не переключены | grep `web/lib`, `web/app` — 0 вхождений; `W2_READINESS_REPORT.md` §3.1 |
| F-10 | Текущий (легаси) контур секретов: `DATABASE_URL` (один пользователь `aiws`) + `AIWS_MASTER_KEY` из env compose; отдельного канала для TAC-секрета нет | `docker-compose.prod.yml:49-56`; `web/.env.example` |
| F-11 | CI-триггеры: `ci.yml` — только `main`; drift — расписание/PR(paths)/dispatch; `w01-*` — дополнительно push в `audit/**`, `infra/**` | `ci.yml:9-13`; `txcore-security-drift.yml:36-44`; `w01-*.yml` секции `on:` |
| F-12 | Ни один workflow не использует `secrets.*` GitHub; production-DSN удалён из CI (R1); все PG-кластеры CI — локальные эфемерные с trust/тестовыми credentials | grep `secrets\.` по `.github/workflows/` — 0 вхождений; `txcore-security-drift.yml:22-25,163-169` |
| F-13 | Staging-контур W-0.1.2 существует как локальные контуры PG16/17 (Docker/нативные), пароли генерируются на месте, изоляция от прод | `infra/staging/README.md:13-15,61-68` |
| F-14 | Инфраструктура KMS/secret-manager в репозитории отсутствует (ни кода, ни конфигурации) — подтверждает R-09 W-2.0 | сводка Приложения A; `W2_READINESS_REPORT.md:196` |
| F-15 | Гигиена git: `.env`, `.secrets/`, `.data*` вне индекса; в репозитории нет реальных секретов (только примеры с пустыми значениями) | `.gitignore:11-31`; проверка трекинга §1.4 |
| F-16 | Статусы решений: OAD-04 утверждён (PR #63, `b1dfd3b`); D-01 закрыт (синхронизация реестра/журнала); D-02 принято 2026-12-17; D-11 — гейт staging W-2.2+ (детали — за владельцем); D-12/D-13 — порядок работы ветки и источник фикстур | `OAD-04:3`; `DECISION-LOG.md:46-56`; `W2_OPEN_DECISIONS.md:14-30,100-101,109-112`; `W2_READINESS_REPORT.md:260-266` |
| F-17 | `key_id` уникален в пределах БД; префикс `tac-<yyyymm>[-<env>]-N` — рекомендуемый формат; env-суффикс допустим (не обязателен) | `W2_IMPLEMENTATION_DESIGN.md:35,138`; `W2_IMPLEMENTATION_PLAN.md:21` |
| F-18 | Тестовые гейты секрета TAC канонизированы: T-04-01…15 (OAD-04 §12), TAC-01…10, ACT-01…18 — без переименований (D-07) | `OAD-04:147-166`; `W2_TEST_ACCEPTANCE_MATRIX.md:67-82,115-134` |
| F-19 | Существующий миграционный раннер **не поддерживает** parameterized provisioning: SQL выполняется без параметров (`migrate.py:254`), реестр строго TC-0101…TC-0108 (`migrate.py:144-148` — файл `TC-0301-*.sql` в `migrations/` прервал бы все прогоны раннера), валидация журнала допускает только точный префикс фазовых id (`migrate.py:167-189` — строка TC-0301 в `migration.schema_migrations` остановила бы последующие прогоны). Передача TAC-секрета через раннер невозможна без изменения кода и **не входит в его контракт — это НЕ дефект W-1 migration runner**; отдельный provisioning-adapter — проектное решение W-2.1.0, реализация и проверка — W-2.1.1 | `infra/txcore/migrate.py:53,144-148,167-189,229-272,254`; `MIGRATION-RUNBOOK.md:55-68`; `POSTGRES_MIGRATION_PLAN.md:196-204` |
| F-20 | Пароли 8 LOGIN-ролей — отдельная категория секретов (контур B) с отдельным процессом управления и отдельным ответственным: роли создаются миграцией без паролей («production provisioning MUST set credentials»), пароли задаёт DB-админ по защищённому каналу; контур B **не входит** в периметр W-2.1 и не исполняется средствами TAC provisioning | `TC-0108:209-213`; `MIGRATION-RUNBOOK.md:99-113`; `OAD-04:72` (строка DB-админ); DESIGN §1.3 |

---

## 3. Обнаруженные пробелы (G-01…G-12)

Каждый пробел сформулирован как «не обнаружено в проверенном периметре». Проверенный периметр указан явно; отсутствие механизма в непроверенных внешних системах (хосты, VPS, секрет-хранилища вне репозитория) не утверждается (§8 задания).

| ID | Пробел | Проверенный периметр | Последствие для W-2.1 |
|---|---|---|---|
| G-01 | KMS/secret-manager отсутствует (F-14) | manifest репозитория; `infra/`, `web/lib/` | W-2.1 стартует на переходном V2 (файл 0600/инъекция оркестратора) — это допустимо и не блокирует волны (`W2_OPEN_DECISIONS.md:79-82`); переход V2→V1 — OQ-04-1/D-03 |
| G-02 | Формат и раскладка deployment-secret для keyring backend не определены: нигде не заданы имя/путь/владелец/права файла 0600, порядок per-env размещения, способ доставки в контейнер | `OAD-04:85-87`; `W2_IMPLEMENTATION_DESIGN.md:53`; `docker-compose.prod.yml` (TAC-секрета нет); `infra/` | Дизайн — `W2_1_0_SECRET_PROVISIONING_DESIGN.md` §4.3; реализация — W-2.1.1 |
| G-03 | Пароли 8 LOGIN-ролей (контур B): процедура генерации/доставки/хранения/ротации описана только принципами (`MIGRATION-RUNBOOK.md:99-113`); контур B — отдельный процесс DB-админа, **вне периметра W-2.1.1** | `MIGRATION-RUNBOOK.md:99-113`; `W2_OPEN_DECISIONS.md:26-30` | Границы — DESIGN §1.3 (Out of Scope); исполнение — DB-админ; критичность: D-11 гейт staging (W-2.2+) |
| G-04 | Аудит-протокол провижининга: состав записи задан (дата, key_id, исполнитель, checksum — OAD-04:90), но форма, место хранения и право записи протокола не определены; репозиторий публичный (F-01) | `OAD-04:90,141-145` | Дизайн — DESIGN §4.8; решение владельца — OD-02 (`W2_1_0_OPEN_DECISIONS.md`) |
| G-05 | Мониторинг секрета (счётчик enabled-ключей, возраст ключа, 42501-шторм) задан требованиями, реализация отсутствует (код W-2.4 не написан) | `OAD-04:143`; `SECURITY-REQUIREMENTS.md:78-89` | Входит в W-2.4 (не W-2.1); зафиксировано в плане |
| G-06 | Легаси-канал секретов (env compose) не отвечает требованию OAD-04 §8 для TAC-секрета — применяется пока только к легаси-секретам; специального риска для TAC нет (TAC-секрет ещё не существует), но контур `.env`-файлов является типовым вектором межсредового копирования | `docker-compose.prod.yml:12-15,49-56`; `OAD-04:111` | Модель угроз — THREAT_MODEL §4 (TP-06/TP-08); целевой уход от env — OAD-13 (после W-9), вне W-2.1 |
| G-07 | `migrate.py` принимает DSN аргументом `--dsn` — пароль в argv виден в process list; поддержка env `TX_MIGRATE_DSN` уже есть | `infra/txcore/migrate.py:330-343` | Рекомендация в runbook: использовать env/`.pgpass`; без изменения кода (изменение — только в W-2.1.1 при разрешении) |
| G-08 | «Эфемерные» dev/test-секреты (D-02): срок жизни, способ генерации, правило утилизации не конкретизированы | `W2_OPEN_DECISIONS.md:22`; `W2_IMPLEMENTATION_PLAN.md:23` | Дизайн — DESIGN §4.4 + ISOLATION_MATRIX §3 |
| G-09 | Репозиторий публичен (F-01): любые документы W-2.1 автоматически публичны; протоколы runbook и инцидент-отчёты в публичный репозиторий помещать нельзя без решения владельца | F-01; `OAD-04:90` | Решение владельца — OD-02 |
| G-10 | Путь доставки файла 0600 в контейнер backend (volume/secrets/inject) в prod-compose отсутствует — будет проектироваться в W-2.1.1 | `docker-compose.prod.yml` | Входит в объём W-2.1.1 (DESIGN §5) |
| G-11 | Механизм передачи секрета в provisioning-операции: существующий раннер не поддерживает параметризованное выполнение и не может принять TC-0301 (F-19); передача секрета через `migrate.py`, SQL-файл, argv или env запрещена; допустимый механизм — параметризованный интерфейс драйвера (bind-параметры psycopg) в отдельном provisioning-adapter'е — **не реализован, проектируется настоящим комплектом** | `migrate.py:53,254,144-148,167-189` | Дизайн — DESIGN §4.A; реализация и проверка — W-2.1.1a (план) |
| G-12 | Документ W-2.0 называет `migrate.py` «раннером TC-0301» (`W2_IMPLEMENTATION_DESIGN.md:143`); OAD-04 §6 (шаг 2) упоминает «журнал миграций» как контроль TC-0301-INSERT — при текущем контракте раннера (F-19) строка TC-0301 в `migration.schema_migrations` невозможна без поломки fail-closed префикса. Документы W-2.0/OAD настоящим заданием не изменяются; синхронизация формулировок — решение владельца | `W2_IMPLEMENTATION_DESIGN.md:143`; `OAD-04:86`; `migrate.py:144-148,167-189` | Решение владельца — OD-08 (`W2_1_0_OPEN_DECISIONS.md`); в модели W-2.1.0 метаданные provisioning — протокол adapter'а без секрета (DESIGN §4.A) |

---

## 4. Не подтверждено (недостаточно информации; §8 задания)

| ID | Что именно не подтверждено | Почему |
|---|---|---|
| U-01 | Фактическое состояние общих сред (staging/production хосты, применена ли W-1 на staging, установлены ли пароли ролей) | Подключение к Staging/Production запрещено заданием (§4); репозиторий таких сведений не содержит |
| U-02 | Наличие/выбор KMS вне репозитория (облачные сервисы, self-hosted Vault у владельца) | Вне репозитория; OQ-04-1 открыт |
| U-03 | Персональный состав ролей (кто DB-админ, кто deploy-принципал, кто операторы) | Не зафиксировано в репозитории; требуется решение владельца (OD-03) |
| U-04 | Существование внешних секретов платформы (Telegram-токен алертинга, YooKassa и т.п.) и их хранилище | Значения заведомо вне репозитория (`.env.production.example` пуст; F-15); контур — легаси-vault/OAD-13 |

---

## 5. Согласованность с принятыми решениями (проверка §9 задания)

| Решение | Проверка соответствия | Статус |
|---|---|---|
| OAD-04 (D-OAD-04) | Настоящий комплект не меняет единую модель: внешний источник → deploy-принципал → INSERT `actor_context_keys` + delivery в память backend; runtime-инвариант сохранён; ротация/аварийная — по §7 OAD-04; гигиена — по §8 | Соответствует |
| D-02 (изоляция сред) | Проектируются 4 независимых keyring/секрета; production недоступен dev/CI/staging; раздельные полномочия; аудит; запрет GitHub/логи/CI | Соответствует (детализация — ISOLATION_MATRIX) |
| D-11 (staging) | Никаких действий против staging в W-2.1.0 не выполняется и не требуется; пароли LOGIN-ролей (контур B) не создаются и не запрашиваются — внешняя зависимость DB-админа, не смешивается с TAC secret lifecycle (DESIGN §1.3); staging-контур вынесен в план W-2.2 за отдельным разрешением (D-11 не блокирует W-2.1.0 и локальную работу W-2.1.1) | Соответствует |
| Разделение schema migration / TAC provisioning | Комплект не приписывает раннеру передачу секрета: дизайн вводит отдельный provisioning-adapter (DESIGN §4.A), раннер не изменяется, реестр/фазовый журнал W-1 не затрагиваются (F-19); реализация и проверка механизма — W-2.1.1 | Соответствует (уточнение W-2.1.0) |
| D-05…D-10 (нормализации W-2.0) | Канонические ID тестов (T-04-*, TAC-*, ACT-*) используются без переименований; «SPEC §3.3» понимается как v1.0.1 §3.3 (deployment timeouts); GUC-контракты не упоминаются | Соответствует |
| D-12 (порядок работы ветки) | Ветка создана от актуального `main` с фиксацией SHA; документы — единственные изменения; commit/push — в пределах разрешённого подэтапа W-2.1.0 | Соответствует |
| SQL-контракт v1.5.1 | Не меняется; TC-0301 только проектируется (формат по `POSTGRES_MIGRATION_PLAN.md:196-204`) | Соответствует |

---

## Приложение A. Сводка полноты исходного Git tree (SHA `75a850e`)

**Доказательство сохранности исходного среза — совпадение Git tree, а не перечисление путей.** На момент создания ветки `audit/w2-1-0-tac-secret-provisioning` отслеживаемых файлов было **1179**; Git tree исходного `main` — `2b136229ec7776bc9726980fba896cb621073129`; Git tree ветки до добавления документов совпал с ним побайтово (совпадение SHA дерева — см. Приложение B).

Ниже приведена **сводка** состава дерева (каталоги верхнего уровня, детализация по подкаталогам, полные списки — только для не-web каталогов верхнего уровня). Это **не полный перечень** всех 1179 путей; полный перечень воспроизводим командой `git ls-tree -r --name-only 75a850e5eddf1c6587073c01b4001ff35e26f349` (или `git ls-files` на этом SHA) и намеренно не дублируется в документе, чтобы не выдавать искусственный/неполный список за полный манифест.

### A.1. Сводка по каталогам верхнего уровня

| Каталог | Файлов | Каталог | Файлов |
|---|---|---|---|
| (корень) | 14 | docs/ | 298 |
| .github/ | 7 | infra/ | 30 |
| deploy/ | 5 | scripts/ | 30 |
| skills/ | 167 | web/ | 628 |
| **Итого** | **1179** | | |

### A.2. Корень (14 файлов, полный список)

`.env.production.example`, `.gitattributes`, `.gitignore`, `CHANGELOG.md`, `DEMO.md`, `DEPLOY.md`, `MIGRATION.md`, `ROADMAP.md`, `bun.lock`, `continuation-prompt.md`, `docker-compose.prod.yml`, `package-lock.json`, `package.json`, `Инструкция_по_развёртыванию_AI_Workspace.md`

### A.3. .github/ (7, полный список)

`.github/workflows/ci.yml`, `.github/workflows/txcore-security-drift.yml`, `.github/workflows/ui-audit.yml`, `.github/workflows/w01-backup-restore.yml`, `.github/workflows/w01-migrations.yml`, `.github/workflows/w01-pg-matrix.yml`, `.github/workflows/w1-database-foundation.yml`

### A.4. infra/ (30, полный список)

`infra/backup/`: `pitr-safety.sh`, `pitr-staging.sh`, `test-cleanup-safety.sh`, `test-monitoring.sh`, `test-negative-amcheck.sh`, `test-wal-continuity.py`, `wal_continuity.py` (7)
`infra/monitoring/`: `pg-health-check.sh`, `pg_health.sql` (2)
`infra/staging/`: `.gitignore`, `README.md`, `docker-compose.staging-pg16.yml`, `docker-compose.staging-pg17.yml`, `run-native.sh` (5)
`infra/txcore/`: `drift_check.py`, `drift_check_negative_tests.py`, `migrate.py`, `verify_reference_slices.py`, `verify_schema.py`, `w1_suite.py`, `run-l1-matrix.sh`, `run-w1-matrix.sh` (8)
`infra/txcore/migrations/`: `TC-0101-migration-ledger-env.sql`, `TC-0102-schema-A-identity-tenancy.sql`, `TC-0103-schema-BJ-core-tac.sql`, `TC-0104-schema-C-business.sql`, `TC-0105-schema-D-billing-ai.sql`, `TC-0106-schema-E-integrations.sql`, `TC-0107-schema-FG-blobs-projections.sql`, `TC-0108-security-layer.sql` (8)

### A.5. deploy/ (5, полный список)

`deploy/nginx/aiws-ssl.conf.template`, `deploy/nginx/aiws.conf`, `deploy/scripts/backup.sh`, `deploy/scripts/healthcheck-alert.sh`, `deploy/scripts/restore.sh`

### A.6. scripts/ (30, полный список)

`scripts/__pycache__/guide_content1.cpython-312.pyc`, `scripts/__pycache__/guide_content2.cpython-312.pyc`, `scripts/build_audit_index.py`, `scripts/build_guide.py`, `scripts/build_pdf_font.py`, `scripts/contrast_check.js`, `scripts/dom_check.js`, `scripts/guide_content1.py`, `scripts/guide_content2.py`, `scripts/guide_shot7.mjs`, `scripts/guide_shots.mjs`, `scripts/ics_check.js`, `scripts/io_check.js`, `scripts/jsdom_harness.js`, `scripts/lib/ics_validate.js`, `scripts/lib/offline_fonts.js`, `scripts/lib/xlsx_build.js`, `scripts/mobile_check.js`, `scripts/pdf_check.js`, `scripts/r5-block4-changes.md`, `scripts/regress_buttons.js`, `scripts/regress_data.js`, `scripts/regress_docs.js`, `scripts/regress_ics.js`, `scripts/regress_import.js`, `scripts/regress_learn.js`, `scripts/regress_render.js`, `scripts/regress_rest.js`, `scripts/render_check.js`, `scripts/v2_check.js`

### A.7. docs/ (298; по подкаталогам)

| Подкаталог | Файлов | Примечание |
|---|---|---|
| docs/architecture/ | 48 | в т.ч. комплекты `transactional-core-implementation-v1.0(.1)/`, `transactional-core-oad-decisions-v1.0/` (11 файлов OAD-комплекта), `TRANSACTIONAL_CORE_ARCHITECTURE_DECISION.md`, `VAR3_QWEN_TARGET_ARCHITECTURE.md`, `SAAS_ROADMAP.md`, `POSTGRES_DURABLE_STORAGE_REMEDIATION_PLAN.md` |
| docs/audits/ | 51 | исторические аудиты (в т.ч. transactional-core v1.3/v1.4/v1.5/v1.5.1, w-0.1) |
| docs/recap/ | 57 | рекапы этапов |
| docs/redesign/ | 95 | UI-редизайн (в т.ч. 6 файлов с не-ASCII именами — `Диалоги (светлая).png` и др.; git хранит их в quoted-форме `core.quotepath`) |
| docs/waves/ | 47 | `w-1-database-foundation/` (10 файлов + artifacts), `w-2-tac-transaction-manager/` (6 файлов W-2.0), прочие волны |
| Итого docs/ | 298 | |

### A.8. web/ (628; по подкаталогам)

| Подкаталог | Файлов | Подкаталог | Файлов |
|---|---|---|---|
| web/app | 153 | web/components | 115 |
| web/e2e | 21 | web/lib | 153 |
| web/public | 9 | web/screenshots_review | 34 |
| web/scripts | 27 | web/styles | 2 |
| web/tests | 99 | web/ (корень) | 15 |

### A.9. skills/ (167)

Каталог навыков агента (SKILL.md и вспомогательные файлы) — к контуру секретов TAC отношения не имеет; учтён в манифесте для полноты.

---

## Приложение B. Отчёт о проверке полноты ветки (§3.4 задания)

| Проверка | Результат |
|---|---|
| Исходная ветка клонирования — именно `main` | ✔ `git branch --show-current` = `main`; `git remote show origin` → «HEAD branch: main» |
| Полный SHA исходного HEAD зафиксирован | ✔ `75a850e5eddf1c6587073c01b4001ff35e26f349` |
| Ветка создана от этого HEAD (не от исторической/рабочей ветки) | ✔ `git checkout -b audit/w2-1-0-tac-secret-provisioning` от свежесклонированного `main`; SHA ветки до добавления документов = SHA `main` |
| Git tree ветки == Git tree `main` до добавления документов | ✔ tree SHA ветки `2b136229ec7776bc9726980fba896cb621073129` == tree SHA `main` `2b136229ec7776bc9726980fba896cb621073129` (совпадение SHA дерева = побайтовая идентичность полного среза, включая скрытые файлы и служебные каталоги) |
| Количество и перечень файлов совпадают | ✔ `git ls-files \| wc -l` = 1179 в обеих точках; `git diff --stat main audit/w2-1-0-tac-secret-provisioning` — пусто |
| Пропущенные/неожиданно изменённые файлы | ✔ не обнаружены (diff пуст; sparse checkout не использовался; файлы не собирались вручную) |
| История сохранена через обычное ветвление Git | ✔ ветвление `git checkout -b` от `main` (полная общая история; нулевые манипуляции файлами) |
| Рабочее дерево чистое перед началом аудита | ✔ `git status --porcelain` — пусто |

**Критерий допуска к работе (§3.4): исходный Git tree ветки полностью совпал с Git tree исходного `main` — доступ к аудиту разрешён.**

---

## Приложение C. Границы аудита

- Аудит охватывает только содержимое репозитория на SHA `75a850e` и публичные метаданные GitHub; среда Staging/Production, внешние секрет-хранилища и рабочие станции персонала не проверялись (запрещено §4 задания).
- Отсутствие найденного механизма утверждается только для проверенного периметра (§3, столбец «проверенный периметр»).
- Операции с реальными секретами не выполнялись; существующие секреты не запрашивались и не публиковались; единственные изменения в ветке W-2.1.0 — документы данного комплекта.
