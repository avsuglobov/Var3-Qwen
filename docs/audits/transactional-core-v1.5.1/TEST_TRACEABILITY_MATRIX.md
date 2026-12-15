# TEST_TRACEABILITY_MATRIX — Transactional Core v1.5.1

Трассировка «требование ревизии → SQL-контракт → тесты → результат». Матрица: **264 теста × PostgreSQL 16.16 + 17.12 = 528 PASS на прогон; 3 независимых чистых прогона на каждой версии = 6 × 264 = 1584 PASS / 0 FAIL** (test-logs-final.txt, results_<ver>_run1..3.json). Каждый прогон исполняется строго на одной версии PostgreSQL (`TX_ONLY`, обязательный с v1.5.1). Каждая проверка сравнивает ожидаемое и фактическое значение (strict expected == actual); негативные тесты выполняют запрещённую операцию и проверяют отказ по SQLSTATE или фактическую невозможность получить полномочие.

Замечание об отрицательных тестах LOGIN-ролей (LR-05…17): успешность определяется не «SQL выполнился без ошибки», а (а) фактическим восстановлением атрибутов/ACL в каталоге и (б) реальным отказом при попытке использовать полномочие от имени LOGIN-роли (SET ROLE, SELECT, EXECUTE, CREATE ROLE/DATABASE, REPLICATION-соединение).

## 1. Сводка по группам

| Группа | Требование (раздел ТЗ ревизии) | Контракт | Тестов | PASS PG16.16 | PASS PG17.12 |
|---|---|---|---|---|---|
| BASE-01…06 | §12/§8 — состав схемы и инварианты DDL | 59 таблиц, счётчики FK/CHECK/триггеров, FORCE RLS | 6 | 6 | 6 |
| RLS-01…45 | §4/§8 — изоляция tenant/workspace по durable memberships, fail closed | tenant_workspace_app + session-функции TAC | 45 | 45 | 45 |
| OP-01…10 | §5 — операторские поверхности, content-проверки | fn_support_grant_allows | 10 | 10 | 10 |
| SCOPE-01…11 + RLS-NULL-01…04 | §5 — все 6 вариантов «грант × строка», NULL-workspace строки | fn_support_grant_allows | 15 | 15 | 15 |
| SPOOF-01…07 | §4/§5 — подмена GUC/идентичности бесполезна | TAC + session-binding оператора | 7 | 7 | 7 |
| ACT-01…18 | §4 — доверенная идентичность (TAC, неизменно с v1.4) | fn_actor_establish / fn_session_* / actor_sessions | 18 | 18 | 18 |
| SGR-01…15 | §5 — полный lifecycle support grant + гонка | fn_issue/approve/revoke + FOR UPDATE | 15 | 15 | 15 |
| IMM-00…13 | §6.3 — иммутабельность committed + append-only receipts | fn_guard_committed_operation + operation_receipts_append_only | 14 | 14 | 14 |
| SM-01…06 | §6.1/6.2 — attempt_count и переходы | fn_guard_operation_transition | 6 | 6 | 6 |
| OWN-01…14 | §7 — ownership/membership связи | составные FK + guard-триггеры | 14 | 14 | 14 |
| UNX-01…10 | **§9–12 v1.5 — настоящий Unknown COMMIT: TCP fault injection, loss ПОСЛЕ подтверждённого сервером COMMIT, полный негативный матрикс 1–10** | CommitLossProxy + RawPGClient (wire-протокол), контрольное соединение, pg_ctl restart | 10 | 10 | 10 |
| LR-01…17 | **§4–8 v1.5 + §7 v1.5.1 (P0-LR) — контракт LOGIN-ролей: инвентаризация, атрибуты, членства (вкл. pg_* и транзитивные), прямые привилегии, fail-closed drift, SET ROLE, REPLICATION-дрейф** | txcore_security.sql §1c + pg_auth_members/aclexplode/pg_roles | 17 | 17 | 17 |
| SD-01…03 | §8 — SECURITY DEFINER гигиена | search_path, pg_temp shadow | 3 | 3 | 3 |
| ROLE-01…05 | §8 — атрибуты функциональных ролей, allowlist, транзитивные memberships | ROLE_ALLOWLIST (+§1c v1.5) | 5 | 5 | 5 |
| GRANT-01…07 | §8 — PUBLIC-гигиена, EXECUTE-матрица, колонки | гранты v1.5 (вкл. TAC) | 7 | 7 | 7 |
| MIGRATION-01…05 | §8 — миграционная модель под FORCE RLS | aiws_migrator | 5 | 5 | 5 |
| TM-01…25 | §6 — машина состояний, TX-1/TX-2, receipts | operations/operation_receipts | 25 | 25 | 25 |
| TM-UNKNOWN-01/02, TM-RECOVERY-01/02, TM-FENCE-01 | §6.2 — rollback/reconciliation/fencing | durable registration + receipts | 5 | 5 | 5 |
| OUTBOX-01/02 | §6 — атомарность business+outbox+audit+receipt | TX-2 | 2 | 2 | 2 |
| IDEMPOTENCY-01/02 | §6 — дедупликация по ключу и request hash | частичный UK + конфликт хеша | 2 | 2 | 2 |
| FK-01…16 | §7 — составные ownership FK | 13 FK | 16 | 16 | 16 |
| DELETE-01…14 | §7 — column-list SET NULL, ledger RESTRICT | FK actions | 14 | 14 | 14 |
| REPEAT-01…03 | §11/§8 — идемпотентность security-контракта, drift, snapshot включая LOGIN-роли (v1.5) | security snapshot (attr+mem+grants+fn+policy) | 3 | 3 | 3 |
| **ИТОГО** | | | **264** | **264** | **264** |

## 2a. Замечания корректирующей ревизии v1.5 → изменения v1.5.1

| Дефект v1.5 (подтверждён) | Исправление v1.5.1 | Тест/доказательство | Результат |
|---|---|---|---|
| **P0-GIT** Ветка v1.5 опубликована commit-сиротой (нет родителя): v1.5 не наследует v1.4, GitHub Compare даёт «no common ancestor» | Ветка `audit/transactional-core-v1.5.1` создана строго от v1.4 commit `0f3a74a68953b288882bb8e1cb73fdd6bbaf8025`; один commit поверх v1.4 | `git rev-parse HEAD^` == v1.4 SHA; `git merge-base v1.4 v1.5.1` == v1.4 SHA; GitHub Compare — общий предок есть; ветки main/v1.3/v1.4/v1.5 не менялись (проверено до/после push) | см. финальный отчёт и раздел 23.0 дизайн-документа |
| **P0-TXONLY** Драйвер не задавал `TX_ONLY`: один вызов harness мог запустить ОБЕ версии PostgreSQL, включая кластер, чистота которого для данного прогона не доказана | `run_tests.py` (v1.5.1) требует `TX_ONLY` (16 или 17) и без него завершается кодом 2 — запуск двух версий стал структурно невозможен; фактический `TX_ONLY` записывается в JSON каждого прогона; драйвер передаёт `TX_ONLY`+`TX_RUN`+`TX_OUTDIR`+`TX_P16`+`TX_P17`+`TX_PGHOST` явно и проверяет соответствие версии кластера | environment.TX_ONLY в каждом из 6 JSON (проверяется consistency-checker); harness без TX_ONLY → exit 2 (проверено); проверка живой версии кластера против ожидаемой 16.16/17.12 в драйвере до и после прогона | PASS — 6/6 прогонов строго по одной версии |
| **P0-FAILFAST** Consistency-checker содержал безусловно истинное `nfail == 0 or all(...) or True` (FAIL не мог быть пойман), драйвер продолжал работу после FAIL и мог завершиться кодом 0 | Тавтология удалена; 18 строгих проверок (поля, уникальность run_id, версии, TX_ONLY, число тестов, дубли, FAIL/FATAL, поля строк, JSON↔лог в обе стороны, матрица в обе стороны, ровно 6 прогонов без лишних/недостающих, временные метки и порядок); драйвер завершается ненулевым кодом при любом инциденте из §5 и не переходит к следующему прогону | 8 негативных тестов checker'а (внесённый FAIL, удалённый из лога test ID, изменённый run_id, подменённая версия PG, удалённый JSON, дублирующийся ID, изменённый TX_ONLY, добавленный FATAL) — каждый даёт ненулевой код; позитивный прогон — код 0; негативные тесты драйвера (несоответствие версии кластера, неизвестные роль/БД) — код 1 и остановка | PASS (см. REVIEW_FINDINGS, ЧАСТЬ 1) |
| Пробел матрицы атрибутов: дрейф REPLICATION не имел отдельного негативного теста (инвентаризация LR-01 покрывала атрибут, но не доказательство фактического отказа) | Новый тест **LR-17**: op_login делается REPLICATION → security SQL нормализует → реальное REPLICATION-соединение (replication=database, wire-протокол) отклоняется PostgreSQL; положительный контроль: при активном дрейфе то же соединение принимается | LR-17 (expected `('ok', False, 'denied')`), прогон на PG16.16 и PG17.12 ×3 | PASS |

## 2. Трассировка замечаний ревизии v1.4 → изменения v1.5 → тесты

| Замечание v1.4 | Изменение v1.5 | Тесты | Результат |
|---|---|---|---|
| **P0-LR** Разрешённые LOGIN-роли не проходили проверку атрибутов и привилегий (нормализация затрагивала только функциональные роли aiws_*) | txcore_security.sql §1c: (1) нормализация атрибутов всех 8 LOGIN-ролей на каждом запуске; (2) memberhip-гигиена до точного контракта (revoked неразрешённые, granted отсутствующие разрешённые); (3) отзыв прямых привилегий в schema app; (4) fail-closed верификация (атрибуты, точное множество членств, транзитивная достижимость, остаточные ACL, неизвестные привилегированные LOGIN — abort скрипта) | LR-01…17, REPEAT-01…03 (snapshot расширен атрибутами LOGIN-ролей), ROLE-01…05 | PASS / PASS ×3 прогона на каждой версии |
| **P1-UNK** UNK-01 v1.4 не доказывал успешный COMMIT с потерей ответа: разрыв по таймеру, допускал повтор TX-2, проходил в обоих исходах | run_tests.py v1.5: TCP-proxy CommitLossProxy — пересылает COMMIT серверу, ЖДЁТ CommandComplete('COMMIT') (протокольное доказательство фиксации), только затем удаляет ответ и RST клиенту; контрольное соединение фиксирует durable-состояние ДО повтора; fallback-ветка удалена | UNX-01 (loss после подтверждённого COMMIT), UNX-02 (loss до COMMIT), UNX-03 (обрыв COMMIT в середине сообщения), UNX-04 (известный rollback), UNX-05 (повтор key+hash → сохранённый результат, без дубликатов), UNX-06 (key+другой hash → конфликт), UNX-07 (два параллельных повтора), UNX-08 (повтор после истечения lease), UNX-09 (сбой reconciliation без частичных эффектов), UNX-10 (реальный рестарт PostgreSQL) | PASS / PASS ×3 |
| **P1-RUNS** Заявление о трёх прогонах не было подтверждено отдельными результатами каждого запуска | 6 независимых чистых прогонов из кластера без ролей и без БД (v15_clean_runs.py), отдельные results_<ver>_run<N>.json и test-log-<ver>_run<N>.txt с run_id, временем старта/финиша, длительностью каждого теста, версией сервера и средой; программная проверка согласованности JSON↔логи↔матрица | вся матрица; v15_verify_consistency.py | CONSISTENT (6 прогонов × 264; негативные тесты checker'а — см. 2a) |
| Принятые решения v1.4 (TAC, HMAC+nonce, TTL, RLS, support grants, dual-control, state machine, immutable committed, composite FK, ownership, outbox/inbox, изоляция) | Не изменялись; изменения v1.5 — только §1c security SQL и тестовый harness | ACT-01…18, SGR-01…15, IMM/SM, OWN, OUTBOX, BASE, SD/ROLE/GRANT/MIGRATION | PASS / PASS |

## 3. Полный список тестов (264)

Полные строки expected/actual — в `results_<ver>_run1..3.json` (машиночитаемо) и `test-logs-final.txt` (человеко-читаемо). Краткий индекс:

| ID | Описание (кратко) | PG16 | PG17 |
|---|---|---|---|
| BASE-01…BASE-06 | 59 таблиц; счётчики FK/CHECK/триггеров; platform set; FORCE RLS | PASS ×6 | PASS ×6 |
| RLS-01…RLS-45 | изоляция, fail closed, self-service, cross-workspace/tenant DML | PASS ×45 | PASS ×45 |
| OP-01…OP-10 | операторские поверхности по грантам | PASS ×10 | PASS ×10 |
| SCOPE-01…SCOPE-11 | грант × строка: 6 вариантов + NULL-workspace строки | PASS ×11 | PASS ×11 |
| RLS-NULL-01 | NULL-workspace строки: операторский доступ только по tenant-wide гранту | PASS ×1 | PASS ×1 |
| RLS-NULL-02 | NULL-workspace строки: операторский доступ только по tenant-wide гранту | PASS ×1 | PASS ×1 |
| RLS-NULL-03 | NULL-workspace строки: операторский доступ только по tenant-wide гранту | PASS ×1 | PASS ×1 |
| RLS-NULL-04 | NULL-workspace строки: операторский доступ только по tenant-wide гранту | PASS ×1 | PASS ×1 |
| SPOOF-01…SPOOF-07 | GUC/идентичность: подмена не влияет на авторизацию | PASS ×7 | PASS ×7 |
| ACT-01…ACT-18 | TAC: подпись, nonce, TTL, привязка к backend, операторский контекст | PASS ×18 | PASS ×18 |
| SGR-01…SGR-15 | support grant lifecycle: 13 проверок + гонка approve/revoke | PASS ×15 | PASS ×15 |
| IMM-00…IMM-13 | иммутабельность committed-операций и receipts | PASS ×14 | PASS ×14 |
| SM-01…SM-06 | переходы статусов и attempt_count | PASS ×6 | PASS ×6 |
| OWN-01…OWN-14 | ownership: integrations, recipients, assignees, usage user | PASS ×14 | PASS ×14 |
| UNX-01 | TCP proxy: COMMIT доставлен, CommandComplete('COMMIT') получен прокси, ответ удалён; контрольное соединение доказывает durable-состояние при UNKNOWN клиенте | PASS ×1 | PASS ×1 |
| UNX-02 | разрыв ДО отправки COMMIT: rollback, повтор коммитит ровно один раз | PASS ×1 | PASS ×1 |
| UNX-03 | обрыв COMMIT в середине сообщения: rollback, повтор коммитит ровно один раз | PASS ×1 | PASS ×1 |
| UNX-04 | известный rollback (клиент видел ответ): повтор ровно один раз | PASS ×1 | PASS ×1 |
| UNX-05 | повтор после UNKNOWN с тем же key+hash: исходная операция и сохранённый результат, без дубликатов | PASS ×1 | PASS ×1 |
| UNX-06 | повтор с тем же key и другим request hash: конфликт, хеш не изменился | PASS ×1 | PASS ×1 |
| UNX-07 | два параллельных повтора: ровно один исполнитель, attempt_count==1 | PASS ×1 | PASS ×1 |
| UNX-08 | повтор после истечения lease outbox: отказ при живом lease, re-claim после истечения с новым токеном | PASS ×1 | PASS ×1 |
| UNX-09 | сбой reconciliation в середине: без частичных эффектов, повтор ровно один раз | PASS ×1 | PASS ×1 |
| UNX-10 | реальный рестарт PostgreSQL: durable-состояние переживает restart, повтор возвращает сохранённый результат | PASS ×1 | PASS ×1 |
| LR-01 | инвентаризация: атрибуты 8 LOGIN-ролей = безопасный контракт (каталог) | PASS ×1 | PASS ×1 |
| LR-02 | инвентаризация: членства 8 LOGIN-ролей = контракт точно | PASS ×1 | PASS ×1 |
| LR-03 | инвентаризация: транзитивная достижимость внутри разрешённых групп | PASS ×1 | PASS ×1 |
| LR-04 | инвентаризация: ноль прямых ACL в schema app | PASS ×1 | PASS ×1 |
| LR-05 | drift SUPERUSER на app_login: нормализация + фактическая невозможность читать TAC-ключи | PASS ×1 | PASS ×1 |
| LR-06 | drift BYPASSRLS на app_login: нормализация + RLS реально работает | PASS ×1 | PASS ×1 |
| LR-07 | drift CREATEROLE на ga_login: нормализация + CREATE ROLE запрещён | PASS ×1 | PASS ×1 |
| LR-08 | drift CREATEDB на bi_login: нормализация + CREATE DATABASE запрещён | PASS ×1 | PASS ×1 |
| LR-09 | членство aiws_migrator у ga_login: отозвано; SET ROLE запрещён; разрешённая группа работает | PASS ×1 | PASS ×1 |
| LR-10 | членство pg_read_all_data у ro_login: отозвано, привилегий нет | PASS ×1 | PASS ×1 |
| LR-11 | транзитивная цепочка op2_login→lr_mid_role→aiws_rls_helper: оба звена отозваны, SET ROLE запрещён | PASS ×1 | PASS ×1 |
| LR-12 | прямой GRANT на app.actor_context_keys app_login: отозван, доступ запрещён | PASS ×1 | PASS ×1 |
| LR-13 | прямой EXECUTE fn_issue_support_grant app_login: отозван, вызов запрещён | PASS ×1 | PASS ×1 |
| LR-14 | комбинированный drift: один перезапуск security SQL чинит всё, snapshot детерминирован | PASS ×1 | PASS ×1 |
| LR-15 | неизвестная привилегированная LOGIN-роль: скрипт fail-closed (abort), после удаления — успех | PASS ×1 | PASS ×1 |
| LR-16 | матрица SET ROLE: ни один LOGIN не входит в migrator/helper; своя группа работает | PASS ×1 | PASS ×1 |
| LR-17 | drift REPLICATION на op_login: нормализация + реальный отказ REPLICATION-соединения (wire-протокол; при активном дрейфе принимается — положительный контроль) | PASS ×1 | PASS ×1 |
| SD-01…SD-03 | SECURITY DEFINER: search_path/shadow | PASS ×3 | PASS ×3 |
| ROLE-01…ROLE-05 | функциональные роли: NOLOGIN, без опасных атрибутов, allowlist | PASS ×5 | PASS ×5 |
| GRANT-01…GRANT-07 | PUBLIC-гигиена, EXECUTE-матрица, column grants | PASS ×7 | PASS ×7 |
| MIGRATION-01…MIGRATION-05 | миграции под FORCE RLS | PASS ×5 | PASS ×5 |
| TM-01…TM-25 | машина состояний, TX-1/TX-2, receipts, конкуренты | PASS ×25 | PASS ×25 |
| TM-UNKNOWN-01…TM-FENCE-01 | rollback/разрыв до COMMIT, reconciliation, fencing | PASS ×5 | PASS ×5 |
| OUTBOX-01…OUTBOX-02 | атомарность business+outbox+audit+receipt | PASS ×2 | PASS ×2 |
| IDEMPOTENCY-01…IDEMPOTENCY-02 | дедуп ключа и конфликт хеша | PASS ×2 | PASS ×2 |
| FK-01…FK-16 | составные ownership FK | PASS ×16 | PASS ×16 |
| DELETE-01…DELETE-14 | column-list SET NULL, ledger RESTRICT | PASS ×14 | PASS ×14 |
| REPEAT-01…REPEAT-03 | идемпотентность security SQL, drift-ремедиация, snapshot (вкл. LOGIN-роли) | PASS ×3 | PASS ×3 |
