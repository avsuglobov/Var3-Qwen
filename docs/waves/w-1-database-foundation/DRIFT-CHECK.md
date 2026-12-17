# DRIFT-CHECK — периодическая проверка security-контракта (W-1, R1)

## Назначение

`infra/txcore/drift_check.py` сверяет ФАКТИЧЕСКОЕ состояние БД с эталоном
v1.5.1 и SPEC §3.3. Проверка ТОЛЬКО ОБНАРУЖИВАЕТ drift (никаких
автоматических исправлений БД без отдельного разрешения владельца);
критический drift = FAIL с категоризированной диагностикой, не маскируется
предупреждением.

Обнаруживает: изменение владельцев объектов; GRANT/REVOKE (таблицы, колонки,
функции, схема); RLS ENABLE/FORCE; политики (включая полные USING/WITH CHECK);
функции (побайтовый def-хэш, SECURITY DEFINER, search_path/proconfig,
EXECUTE-матрицу); триггеры (append-only и guard); атрибуты ролей
(SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/REPLICATION и др.); членства
(allowlist); PUBLIC-гигиену; SPEC §3.3 таймауты aiws_app. Категории в
диагностике: object ownership / RLS ENABLE+FORCE / GRANT-REVOKE / RLS
policies / SECURITY DEFINER functions / append-only triggers / role
attributes / role memberships / PUBLIC privileges.

## Модель безопасности (R1, 2026-12-17)

Изменение против исходной версии W-1: ранее эталонная БД строилась в КЛАСТЕРЕ
цели с фиксированным именем `w1_drift_reference` и `DROP DATABASE … WITH
(FORCE)` по нему — при ошибочно указанной цели это создавало риск удаления
посторонней/production-БД. Модель полностью переработана:

| Аспект | Правило R1 |
|---|---|
| Цель (target DSN) | Строго **read-only**: сессия открывается с `default_transaction_read_only=on`; проверка не создаёт/не изменяет/не удаляет НИЧЕГО в кластере цели. CREATEDB / SUPERUSER / BYPASSRLS на цели НЕ требуются |
| Эталон | Строится **только в отдельном изолированном reference-кластере** (`--reference-admin-dsn`): уникальное имя `w1drift_ref_<время>_<rand>` + ownership-маркер `app.w1_drift_ref_token` (pg_db_role_setting); DROP в конце — только после повторного доказательства владения |
| Чужая эталонная БД | Существующая БД без/с чужим маркером → **отказ** (не удаляется); CREATEDB нужен только принципалу reference-кластера |
| Изоляция кластеров | target и reference обязаны быть РАЗНЫМИ кластерами: сравнение `pg_control_system().system_identifier` ДО любых операций; совпадение = FAIL CLOSED |
| Production-подобная цель | Нелокальный хост в target DSN → **FAIL CLOSED до любых операций** (без сетевых обращений). Исключение — явный ручной флаг владельца `--allow-remote-target` (см. runbook ниже) |
| Секреты | DSN и пароли никогда не выводятся (stdout/stderr/json/report); тексты ошибок редактируются (redact) |

Альтернатива построению эталона: `--reference-dsn` — сравнение с УЖЕ готовой
эталонной БД (также обязана находиться в другом кластере).

Отказ построения эталона fail-closed контрактом (например, неизвестная
привилегированная LOGIN-роль в reference-кластере) фиксируется как
кластерный drift с диагностикой (exit 1).

## Расписание и CI

> **Статус применения (R1):** кодовая часть модели (drift_check.py,
> негативные тесты, драйвер run-w1-matrix.sh) запушена в ветку PR #64.
> Обновление САМОГО workflow `txcore-security-drift.yml` (reference-кластер
> 5433, шаг негативных тестов, удаление секрета) подготовлено в
> `artifacts/prepared-ci-fix/r1/` и **ожидает применения** — GitHub App
> не имеет разрешения Workflows (403 на `.github/workflows/**`); до
> применения патча drift-джобы CI на PR используют старые аргументы
> вызова и падают (fail-closed, не маскируются). Гейт `w1-matrix`
> (run-w1-matrix.sh) работает на новой модели без изменений workflow.

- **CI на PR**: workflow `txcore-security-drift.yml` — self-check (применить
  TC-0101…TC-0108 раннером → drift-check PASS обязателен; эталон — в
  изолированном reference-кластере) + негативный контроль (внесённый drift
  ОБЯЗАН дать FAIL с диагностикой) + **7 негативных тестов безопасности**
  (`infra/txcore/drift_check_negative_tests.py`; fail-closed: тот же
  кластер, production-like DSN, чужая эталонная БД, права, недоступная цель,
  гигиена логов) на PostgreSQL 16 и 17.
- **Расписание**: cron `0 4 * * 1` (каждый понедельник 04:00 UTC = 11:00
  Asia/Tomsk) — тот же набор. Политика: FAIL рана = инцидент для разбора
  владельцем (проверка не исправляет БД сама).
- **Production НЕ подключается из CI** (R1): секрет `TX_DRIFT_TARGET_DSN`
  из workflow удалён; CI не хранит и не передаёт production-credentials и
  не может изменить production (на цели проверка read-only, эталон строится
  в изолированном CI-кластере раннера).

## Ручной запуск

```bash
# цель — миграционная БД; эталон строится в ИЗОЛИРОВАННОМ reference-кластере
# (reference-admin-dsn указывает на maintenance-БД, например postgres)
python3 infra/txcore/drift_check.py --target "postgresql://postgres@HOST:PORT/DB" \
  --build-reference --reference-admin-dsn "postgresql://postgres@REF_HOST:REF_PORT/postgres" \
  --json drift-report.json --report drift-report.txt

# цель против УЖЕ готовой эталонной БД (другой кластер)
python3 infra/txcore/drift_check.py --target <DSN> --reference-dsn <REF_DSN>
```

Выход: 0 — PASS; 1 — FAIL (drift с диагностикой) либо **FAIL CLOSED**
(нарушение модели безопасности: production-like цель без
`--allow-remote-target`, тот же кластер для цели и эталона, чужая эталонная
БД, недоступная цель и т.п.).

### Production-режим (runbook владельца)

1. Поднять изолированный reference-кластер (initdb, trust) рядом с
   оператором — НЕ в production-кластере.
2. Явно подтвердить подключение production-цели флагом
   `--allow-remote-target` (обходит только проверку «нелокальный хост»;
   цель по-прежнему read-only, эталон — только в изолированном кластере,
   production-like DSN без флага = FAIL CLOSED).
3. Прогнать `drift_check.py --target <PROD_DSN> --allow-remote-target
   --build-reference --reference-admin-dsn <REF_ADMIN_DSN>`.
4. Никакие правки production не выполняются проверкой; ремедиация — только
   решение владельца (ниже).

### Негативные тесты безопасности (обязательные)

```bash
TX_NEG_TARGET_ADMIN=<admin DSN тестового целевого кластера> \
TX_NEG_REF_ADMIN=<admin DSN изолированного reference-кластера> \
  python3 infra/txcore/drift_check_negative_tests.py
```

7 обязательных сценариев R1 (плюс контроль кластера и гигиена), фактическое
поведение на реальных кластерах: тот же кластер; production-like DSN;
чужая эталонная БД; своя эталонная БД; недостаточно прав; недоступная
цель; отсутствие паролей/секретов в логах. Ожидаемый итог:
`ALL NEGATIVE DRIFT TESTS PASSED` (9/9 с контрольными).

## Действия при drift

1. FAIL рана — не заглушать: выгрузить артефакт (`drift-report.json/txt`,
   `drift-negative-tests.txt`), зафиксировать время и целевую среду.
2. Диагностика по категориям (владельцы/гранты/RLS/политики/функции/триггеры/
   роли/PUBLIC).
3. Ремедиация — только по решению владельца: повторное применение
   `txcore_security.sql` (TC-0108) на целевой БД восстанавливает контракт
   (REPEAT-02/03; доказано W1-22d: после внесённого drift повторное
   применение даёт 0 расхождений). Кластерные роли нормализуются тем же
   SQL (§1c). Проверка САМА ничего не исправляет — в R1 целевой кластер
   вообще не изменяется drift-check'ом (read-only).
4. После ремедиации — повторный прогон drift-check (PASS обязателен) и
   разбор причины drift (кто/когда изменил состояние; аудит
   `support_grant.*` и журнал миграций).
