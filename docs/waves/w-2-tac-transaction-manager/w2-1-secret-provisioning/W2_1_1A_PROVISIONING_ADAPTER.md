# W2_1_1A — TAC Provisioning Adapter (TC-0301): реализация, использование, ограничения

**Подэтап:** W-2.1.1a (реализация; разрешение владельца — задание W-2.1.1a от 2026-12-17).
**Дата:** 2026-12-17. **База:** `main` @ `083ea2156c8c471203fb444644dd2baa01823dee`.
**Рабочая ветка:** `implementation/w2-1-1a-tac-provisioning-adapter` (создана непосредственно от актуального `main`).
**Нормативная база (не пересматривается):** OAD-04 §4/§16 (D-OAD-04-rev1), W-2.1.0 DESIGN §4.A/§4.1/§4.8, W-2.1.0 IMPLEMENTATION_PLAN §1 (W-2.1.1a), W-2.1.0 TEST_ACCEPTANCE_MATRIX (PS-01…PS-21), POSTGRES_MIGRATION_PLAN §3 TC-0301, SQL-контракт v1.5.1 (TC-0103, TC-0108), решение владельца OD-08 (вариант A).

---

## 1. Scope и границы W-2.1.1a

Реализовано ровно то, что разрешает задание W-2.1.1a — и ничего сверх него:

| В scope W-2.1.1a | Вне scope (НЕ реализовано) |
|---|---|
| Отдельный доверенный provisioning-adapter для TC-0301 (`infra/txcore/provision_tac_key.py`) | Генерация и доставка ключей, deployment-файлы 0600 (W-2.1.1b) |
| Безопасное получение секрета из защищённого источника (stdin / файл 0600) | Keyring backend `web/lib/server/tac/keys.ts` (W-2.1.1c) |
| Параметризованная передача секрета в PostgreSQL через psycopg bind-параметры | Ротация и отзыв (`--rotate`/`--revoke`, retire-операции) (W-2.1.1d) |
| Контрактная запись в `app.actor_context_keys` (INSERT `(key_id, secret, max_ttl_seconds=120, enabled=true)`) | KMS/Vault-интеграция, переход V2→V1 (OD-01/OAD-13) |
| Безопасное поведение при ошибках (fail-closed) | Runtime HMAC-интеграция и изменения W-2.2 Transaction Manager |
| Локальные тесты на эфемерных PostgreSQL 16 и 17 (`provision_tac_key_tests.py`, `run-provision-matrix.sh`) | Изменения `migration.schema_migrations`, SQL-контракта v1.5.1, грантов/ролей |
| Документация по использованию и ограничениям (настоящий документ) | Закрытие OD-03 / OD-05 (остаются у владельца) |

Статус OD-03 и OD-05 не изменяется этим подэтапом; решение OD-08 учтено по варианту A (метаданные provisioning — в протоколе adapter'а, журнал `migration.schema_migrations` — исключительно фазовый W-1).

## 2. Архитектура adapter'а

Adapter — **отдельный доверенный инструмент provisioning principal'а** (OAD-04 §16 п.2), запускаемый оператором из доверенной сессии; НЕ Next.js runtime, НЕ CI, НЕ миграционный раннер.

```mermaid
flowchart LR
  SRC["Защищённый источник секрета
  V2: stdin (pipe) или файл 0600
  (например openssl rand -hex 32)"]
  A["provision_tac_key.py
  W-2.1.1a provisioning-adapter
  (проверки формата key_id / длины секрета / прав файла 0600)"]
  DB[("PostgreSQL
  app.actor_context_keys
  (deny-all для runtime-ролей, TC-0108)")]
  P["stdout-протокол БЕЗ секрета
  (key_id, дата, env, оператор, результат;
  закрытое хранение — OD-02)"]
  SRC -- "секрет через stdin/файл (НЕ argv/env)" --> A
  A -- "INSERT ... VALUES (%s, %s, %s, %s)
  bind-параметры psycopg (Parse/Bind)" --> DB
  A -- "подтверждение SELECT по key_id БЕЗ колонки secret" --> DB
  A -- "безопасные метаданные" --> P
```

Одна транзакция: `INSERT` → подтверждающий `SELECT key_id, max_ttl_seconds, enabled, created_at` (без чтения секрета) → счётчик `enabled`-ключей. Любая ошибка откатывает транзакцию (fail-closed, DESIGN §4.A); частичное состояние исключено.

**Почему это не миграция:** раннер `infra/txcore/migrate.py` исполняет SQL без параметров (`apply_one(): cur.execute(it["sql"])`) и держит реестр строго `TC-0101…TC-0108`; передача TAC-секрета через него невозможна и запрещена (F-19, DESIGN §4.A). Файл `TC-0301-*.sql` в `infra/txcore/migrations/` не создаётся — INSERT реализуется только adapter'ом.

## 3. Интерфейс

```
python3 infra/txcore/provision_tac_key.py
  --dsn <admin DSN>            # provisioning-канал БД (документированное исключение
                               # `postgres`); также env TX_PROVISION_DSN.
                               # НЕ содержит TAC-секрет; пароль канала — .pgpass/файл
  --key-id tac-<yyyymm>-<env>-<N>   # конвенция W-2.1.0 DESIGN §4.1;
                                    # env ∈ dev|test|staging|production
  [--max-ttl 120]              # 5..300 (MR §2.2: ≤300; TC-0103 CHECK 5..3600;
                               # adapter жёстче контракта — MR), по умолчанию 120 (TC-0301)
  [--secret-file PATH]         # защищённый источник: файл 0600 (права проверяются)
  [--raw]                      # источник — сырые байты вместо hex-текста
  [--env test]                 # метка среды протокола; обязана совпасть с env-компонентом
                               # key_id (D-02 anti mix-up guard)
  [--operator NAME]            # исполнитель для протокола (по умолчанию — OS-пользователь)
```

Секрет — всегда **stdin** (по умолчанию) или `--secret-file`; через argv/env/SQL-текст он не проходит никогда.

### Примеры (runbook, V2-переходный вариант)

```bash
# 1) stdin (рекомендуемый путь): секрет существует только в памяти оператора
openssl rand -hex 32 | python3 infra/txcore/provision_tac_key.py \
  --dsn "postgresql://postgres@/aiws?host=dbhost" \
  --key-id tac-202612-prod-1 --env production

# 2) файл 0600 (если stdin-pipe невозможен): файл вне репозитория и бэкапов
umask 077 && openssl rand -hex 32 > /run/secrets/tac-202612-prod-1
python3 infra/txcore/provision_tac_key.py --dsn "$PGADMIN_DSN" \
  --key-id tac-202612-prod-1 --secret-file /run/secrets/tac-202612-prod-1
```

После успешного provisioning (exit 0) stdout содержит протокол операции **без значения секрета**:

```
[provision-tac-key] step=source-read source=stdin secret_bytes=32
[provision-tac-key] result=SUCCESS key_id=tac-202612-prod-1 max_ttl_seconds=120 enabled=true enabled_keys=1 env=production operator=… session_user=postgres created_at=2026-12-17T… pg_version="PostgreSQL 17.2 …"
```

Протокол оператора (дата, среда, key_id, исполнитель, результат) переносится в закрытое хранилище владельца (OD-02) — в репозиторий/PR не попадает.

## 4. Инварианты безопасности (реализованы и проверены тестами)

| # | Инвариант | Реализация | Тест |
|---|---|---|---|
| 1 | Секрет не в argv | только stdin/файл; argv содержит имена опций и DSN | PT-09 + PS-17 |
| 2 | Секрет не в env-переменных | adapter читает секрет только из stdin/файла; env используется ТОЛЬКО для DSN (не TAC-секрет) | по построению; PS-17 |
| 3 | Секрет не в SQL-тексте | SQL-константы с `%s`; значение — bind-параметр psycopg (extended protocol) | PT-08 (PS-19) |
| 4 | Секрет не в stdout/stderr/логах/traceback | adapter печатает только метаданные; исключения — краткие безопасные сообщения | PT-09 (PS-18/TH-01) |
| 5 | Подтверждение без чтения значения | `SELECT key_id, max_ttl_seconds, enabled, created_at` — колонка secret не выбирается | PT-02 |
| 6 | Журнал миграций не изменяется | adapter не обращается к `migration.schema_migrations`; snapshot до/после идентичен | PT-12 (PS-16/AU-02) |
| 7 | Раннер не изменён и не используется для секрета | sha256 `migrate.py` закреплён за базой main; `--list` видит только фазовый набор | PT-13/PT-14 (PS-15) |
| 8 | Нет `TC-0301-*.sql` в каталоге миграций | реестр TC-0101…TC-0108 не расширяется | PT-13 (PS-15) |
| 9 | Runtime-роли не имеют прав на группу J | deny-all v1.5.1 (TC-0108): `app_login`/`aiws_app` → 42501; `op_login` → 0 строк через FORCE RLS | PT-10/PT-11 (T-04-02/PS-08/PS-13) |
| 10 | Fail-closed при любой ошибке | одна транзакция; rollback; exit 1 ДО delivery; дубликат key_id → sqlstate 23505 | PT-04/PT-05/PT-06/PT-07 (PS-21) |
| 11 | Разделение principal'ов | adapter — provisioning principal (admin-канал); runtime не получает никаких новых полномочий | PS-20/PE-01 (матрица DESIGN §5 не изменяется) |
| 12 | Только синтетические секреты в тестах | `secrets.token_hex(32)` в памяти; не пишутся на диск/в логи | все PT |

Очистка памяти: значение секрета в adapter'е обнуляется в `finally` (best effort — Python не гарантирует освобождение всех промежуточных копий; осознанное ограничение V2-контура, зафиксированное в §6).

## 5. Поведение при ошибках (fail-closed) и коды выхода

| Сценарий | Стадия | Поведение |
|---|---|---|
| Не задан DSN | usage | exit 2, подсказка |
| Неверный формат `key_id` / `--env` ≠ env-компоненту / TTL вне 5..300 | `key-id-validate` / `ttl-validate` | exit 1 ДО чтения секрета и ДО подключения к БД |
| stdin — терминал / пуст / не-hex / файл не 0600 | `source-read` / `source-validate` | exit 1, секрет не передан никуда |
| Секрет < 32 Б (нарушение TC-0103 CHECK) или > 512 Б (политика adapter'а) | `source-validate` | exit 1 |
| БД недоступна | `db-connect` | exit 1, `psycopg.OperationalError` без деталей |
| Дубликат `key_id` | `db` | exit 1, `sqlstate=23505` в диагностике; транзакция откатилась |
| Любая иная ошибка сервера | `db` | exit 1, класс ошибки + SQLSTATE + diag-текст сервера (не содержит значений bind-параметров) |

Успех — exit 0; delivery ключа допустим только после SUCCESS-протокола (DESIGN §4.1: «delivery не выполняется для ключа, не подтверждённого в БД»). Adapter не реализует retire/ротацию (W-2.1.1d).

## 6. Ограничения (честно)

1. **Scope**: adapter выполняет только provision-INSERT. Retire/ротация/отзыв (`retired_at=now()`) — W-2.1.1d; генерация/доставка — W-2.1.1b; keyring — W-2.1.1c. Adapter сознательно не реализует `--rotate/--revoke/--dry-run`.
2. **Канал БД**: как и раннер W-1, adapter работает под административным принципалом (`postgres` — документированное исключение LOGIN-контракта v1.5.1 §1c). DSN передаётся через CLI/env — это DSN административного канала, НЕ TAC-секрет; пароль канала — по MIGRATION-RUNBOOK (.pgpass/файл, вне репозитория).
3. **Формат key_id**: adapter фиксирует конвенцию `tac-<yyyymm>-<env>-<N>` (рекомендация W-2.1.0 DESIGN §4.1, принятая W-2.1.0) и верхнюю границу 64 символа. Формат примера OAD-04 §6 (`tac-<yyyymm>-1`) adapter не принимает — ослабление возможно только отдельным решением владельца.
4. **Верхняя граница секрета** (512 Б) и жёсткий TTL-коридор (5..300) — политика adapter'а, строже CHECK'ов TC-0103; обоснование — fail-closed против мусорного ввода и MR §2.2.
5. **Python/память**: обнуление `bytearray` — best effort; полная гарантия отсутствия копий секрета в heap интерпретатора не даётся ни одним решением на Python. Для контура V2 это ограничение принято так же, как для runtime keyring (W-2.1.1c).
6. **Среды**: прогоны и приёмка W-2.1.1a — только локальные эфемерные БД. Staging — после D-11 и отдельного разрешения; production — вне W-2.1.
7. **Протокол операций** — stdout adapter'а; хранение — закрытое хранилище владельца (OD-02). Формальная форма runbook-протокола фиксируется в W-2.1.1e.

## 7. Тесты и запуск

Сьют: `infra/txcore/provision_tac_key_tests.py` (15 проверок на каждую версию PG; ниже — карта на задание §6 и матрицу W-2.1.0). Driver: `infra/txcore/run-provision-matrix.sh` — поднимает два throwaway-кластера (initdb, trust-auth, порты 54336/54337, datadir в `/tmp`), гоняет сьют, уничтожает кластеры; недоступная версия НЕ объявляется PASS (ее проверки маркируются `UNAVAILABLE`, exit 1).

```bash
# полный прогон на PG16 + PG17 (эфемерные кластеры создаются и уничтожаются драйвером)
bash infra/txcore/run-provision-matrix.sh provision-out

# или на уже поднятых кластерах
python3 infra/txcore/provision_tac_key_tests.py \
  --pg16-dsn "postgresql://postgres@/postgres?host=/tmp/provrun&port=54336" \
  --pg17-dsn "postgresql://postgres@/postgres?host=/tmp/provrun&port=54337"
```

| Тест | Задание W-2.1.1a §6 | Матрица W-2.1.0 | Содержание |
|---|---|---|---|
| PT-01 (×PG16, ×PG17) | п.1, п.2 | PS-01 | успешная запись синтетического ключа через stdin |
| PT-02 | п.3 | PS-01 | строка подтверждена по `key_id` без чтения значения; `octet_length(secret)==32`; `max_ttl_seconds==120`; `enabled==true` |
| PT-03 | п.1–2 | DESIGN §4.1 | счётчик enabled-ключей == 1 (норма) |
| PT-04 | п.4 | §4.1/PS-21 | дубликат `key_id` → отказ 23505, ровно одна строка, метаданные не изменены |
| PT-05 | п.5 | PS-21 | недоступность БД → fail-closed (exit 1, ничего не записано) |
| PT-06 | п.6 | §4.1 | неверный формат `key_id` → отказ до любого обращения к БД |
| PT-07 | п.7 | §4.1 | недопустимая длина секрета (31 Б и 513 Б) → отказ, БД не тронута |
| PT-08 | п.8 | PS-19 | SQL-текст — только placeholder `%s`; секрет уходит отдельным bind-параметром (перехват курсора psycopg); confirm-SQL не выбирает `secret` |
| PT-09 | п.9 | PS-18/TH-01 | значение секрета отсутствует в stdout/stderr всех запусков; traceback не печатается |
| PT-10 | п.10 | T-04-02/PS-08 | `app_login`/`aiws_app` → 42501 на `SELECT secret`/`UPDATE`; INSERT из runtime-роли → 42501 (пути провижининга из runtime нет) |
| PT-11 | п.10 | TAC-02/PS-13/PS-14 | `op_login` (blanket SELECT по дизайну v1.5.1 §6) видит 0 строк через FORCE RLS |
| PT-12 | п.11 | PS-16/AU-02 | `migration.schema_migrations` до/после идентичны (8 фазовых строк) |
| PT-13 | п.12 | PS-15 | нет `TC-0301-*.sql` в `migrations/`; реестр строго TC-0101…TC-0108; `migrate.py --list` на provisioning-БД не видит посторонних |
| PT-14 | п.13 | PS-15 | `infra/txcore/migrate.py` не изменён (sha256 закреплён за базой `main @ 083ea215…`) |
| PT-15 | п.1–4 | DESIGN §4.1 | после всех попыток (успех + дубликат + неверный key_id + неверная длина) таблица содержит ровно 2 provisioned ключа, обе enabled — ни одна неудачная попытка не оставила строку |

Требование «Если PG16/PG17 недоступны — не объявлять PASS»: драйвер/сьют маркируют проверки недоступной версии `UNAVAILABLE` и завершаются кодом 1; обходных режимов нет.

## 8. Трассировка

| Требование | Источник | Реализация |
|---|---|---|
| Отдельный adapter, не раннер | OAD-04 §16 п.1,5; DESIGN §4.A | `infra/txcore/provision_tac_key.py`; PT-13/PT-14 |
| Секрет из защищённого источника | OAD-04 §4 п.1; DESIGN §4.1 | stdin/файл 0600; PT-06/PT-07 |
| Bind-параметры вместо конкатенации | OAD-04 §16 п.2; DESIGN §4.A | SQL-константы `%s` + `cur.execute(sql, params)`; PT-08 |
| Контрактная запись TC-0301 | POSTGRES_MIGRATION_PLAN §3 TC-0301 | `INSERT (key_id, secret, max_ttl_seconds=120, enabled=true)`; PT-01/PT-02 |
| Fail-closed при ошибках | DESIGN §4.A/§4.1; AC-02 | одна транзакция + rollback; PT-04/05/06/07 |
| Журнал не трогается | OAD-04 §16 п.4; OD-08 (вариант A) | PT-12 |
| Runtime-изоляция сохраняется | TC-0108; ACT-14; T-04-02 | PT-10/PT-11 (гранты/RLS не изменяются) |
| Метаданные в протоколе adapter'а | DESIGN §4.8; OD-02 | stdout-протокол без секрета; PT-09 |
