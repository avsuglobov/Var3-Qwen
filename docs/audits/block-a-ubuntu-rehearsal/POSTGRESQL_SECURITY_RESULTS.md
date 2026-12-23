# POSTGRESQL_SECURITY_RESULTS.md — результаты PG16/PG17 (Задачи A2/B6)

**Проведено:** 2026-12-21, на HEAD `1606c1a6`. **Кластеры:** disposable, socket-only (или 127.0.0.1 для preflight), PG 16.16 и 17.12 (PGDG), непривилегированный пользователь, установка verbatim-файлами из репозитория.

## 1. Установка Model B (реальные шаги, выполненные на обеих версиях)

1. `ofq1_runner_role_bootstrap.sql` (кластерный уровень, от superuser): создание `ofq1_runner LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS` без пароля, с провенанс-комментарием; отказ при уже существующей роли; verify-блок атрибутов и членств. — **PASS (PG16/PG17)**.
2. Фикстура W-1: `CREATE ROLE aiws_migrator NOLOGIN …`; `CREATE SCHEMA app AUTHORIZATION aiws_migrator`; таблица `app.actor_context_keys` от `aiws_migrator`.
3. `ofq1_corrective_journal_bootstrap.sql`: DBA-only preflight (superuser, `aiws_migrator` NOLOGIN без членств, владелец TAC-таблицы = aiws_migrator, `ofq1_runner` безопасен, `ops` не существует → отказ от adoption); `CREATE SCHEMA ops AUTHORIZATION aiws_migrator`; журнал создан под `SET LOCAL ROLE aiws_migrator`; GRANT CONNECT (база) + USAGE (схема) runner; REVOKE всех прав на журнал от PUBLIC/runner; default privileges; отзыв всех прав runner в `app`; verify-блок (владельцы, отсутствие членств, отсутствие всех 7 табличных привилегий runner на журнал и TAC-таблицу, отсутствие посторонних table-level и column-level ACL, ACL схемы ops строго owner+runner USAGE, отсутствие CREATE у runner, атрибуты роли). — **PASS (PG16/PG17)**.
4. `ofq1_corrective_routine_install.sql`: preflight (DBA-суперпользователь, владелец ops/журнала = aiws_migrator, aiws_migrator NOLOGIN, runner безопасен и вне членств, routine не существует); создание SECURITY DEFINER routine с `SET search_path=pg_catalog`; `OWNER TO aiws_migrator`; `REVOKE ALL … FROM PUBLIC, ofq1_runner`; verify-блок (owner/prosecdef/proconfig, отсутствие runner EXECUTE, отсутствие PUBLIC EXECUTE через aclexplode). — **PASS (PG16/PG17)**.

## 2. Фактическое состояние после установки (системные каталоги + privilege checks)

| Объект/Проверка | PG16 | PG17 | Метод |
|---|---|---|---|
| routine owner = aiws_migrator | ✓ | ✓ | `pg_get_userbyid(p.proowner)` |
| prosecdef = true | ✓ | ✓ | `pg_proc.prosecdef` |
| proconfig содержит `search_path=pg_catalog` | ✓ | ✓ | `pg_proc.proconfig` |
| `has_function_privilege('ofq1_runner', routine,'EXECUTE')` = false после установки | ✓ | ✓ | privilege check |
| PUBLIC EXECUTE отсутствует (aclexplode, grantee=0) | ✓ | ✓ | privilege check |
| Runner: только CONNECT+ops USAGE; 7 табличных прав на журнал/TAC = false | ✓ | ✓ | `has_table_privilege` ×7 (матрица + bootstrap-verify) |
| `has_schema_privilege('ofq1_runner','ops','CREATE')` = false | ✓ | ✓ | privilege check |
| Членства runner (в обе стороны) = 0 | ✓ | ✓ | `pg_auth_members` |
| `aiws_migrator` NOLOGIN, без SUPERUSER и пр. | ✓ | ✓ | `pg_roles` |
| Владение ops/журнал/TAC = aiws_migrator | ✓ | ✓ | каталоги |

## 3. Негативные runtime-тесты (кратко; полный лог — evidence/log-adversarial-db-pg16-pg17.txt)

DEN1–DEN6, IDX1–IDX3, JRN1, ADV1–ADV12, GAP1–GAP2, RVK1–RVK4 — все на обеих версиях (детальная таблица в ADVERSARIAL_TEST_RESULTS.md). Итог: **28 PASS / 0 FAIL на каждую версию**.

## 4. Временный GRANT EXECUTE: выдан, зафиксирован, отозван (B6-требование)

| Шаг | Факт |
|---|---|
| Выдача | Только внутри disposable-БД (`advq1a_{16,17}`, `advq1b_{16,17}`, `advq1c_{16,17}`); каждая выдача напечатана в лог (`[GRANT] …`) |
| Использование | exercise routine (APPLIED/ALREADY_APPLIED), adversarial-сценарии |
| Отзыв | `REVOKE EXECUTE ON FUNCTION … FROM ofq1_runner` в каждой БД |
| Доказательство отзыва | `PG16/17-RVK1..4`: `has_function_privilege('ofq1_runner', …, 'EXECUTE') = false` + повторный вызов → **42501 permission denied** |
| Уничтожение окружения | `DROP DATABASE … WITH (FORCE)` (после term-backends), `DROP ROLE ofq1_runner`, `DROP ROLE aiws_migrator`, `pg_ctl stop -m immediate`, удаление run-root |
| Рабочее состояние | **Не содержит операционного GRANT** (проверено), в репозиторий никаких GRANT не вносилось |

Аналогично встроенный набор матрицы (`ofq1_bootstrap_tests.py`) выдаёт/отзывает временный EXECUTE внутри своей disposable-БД и доказывает отзыв проверкой `has_function_privilege=false` — PASS на PG16/PG17.

## 5. Основные результаты матрицы (для полноты)

- «PG16/PG17 OFQ-1 bootstrap contract: 25 PASS / 0 FAIL» — обе версии.
- «W-2.1.1d rotation/revoke: 15 PASS / 0 FAIL» — обе версии.
- PB-сценарии (28/29/30/31/32a/32b/34/35/37/38/21–27/42/43/44/45/46/49) — PASS (в т.ч. конкурентные гонки, SIGKILL-границы доставки, ENOSPC-before-publish).
- W-2.1.1c Node signer (fn_actor_establish) — PASS после установки npm-зависимости `pg` в песочнице (первый прогон: 2 FAIL из-за отсутствия пакета — дефект среды, не кода; задокументировано).
- HYG-скан артефактов (64-hex) — PASS.

## 6. Журнал-консистентность и запрет операционного EXECUTE

- Атомарность DDL+журнала: forced journal failure → SQLSTATE 23514, **индекс и строка журнала отсутствуют** (матрица, обе версии).
- Разрыв соединения в открытой транзакции → полный откат (ADV9, обе версии); повторный вызов детерминирован (ADV10).
- Идемпотентность: повторные вызовы дают ALREADY_APPLIED, одна строка журнала (ADV5); конкурентный первый вызов — ровно один APPLIED (ADV8).
- Операционный EXECUTE: **запрещён и отсутствует** — installer сознательно не выдаёт (selftest-guard отверг бы выдающий installer: «must not grant runner EXECUTE before external gates» — PASS).

## 7. Не выполнено в B6

- `drift_check_negative_tests.py` локально — NOT RUN (контракт требует отдельные target/reference admin-DSN; в CI на HEAD — SUCCESS).
- Поведение после перезагрузки сервера/VM — BLOCKED (нет VM/systemd).
