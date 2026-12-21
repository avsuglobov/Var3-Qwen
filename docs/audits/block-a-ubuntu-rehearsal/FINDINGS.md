# FINDINGS — список дефектов и приоритетов

**Аудируемый HEAD:** `1606c1a6be579c6e60f3e91779725f021dd2fdb0` (PR #121, ветка `architecture/w2-1-1d-e-f06-f02-implementation`, base `main` @ `21fa8378b85b70593cf24cef5025c9e8a008834c`)
**Дата проверки:** 2026-12-21 (10:00–10:30 UTC)
**Классификация:** CRITICAL / HIGH / MEDIUM / LOW / INFORMATIONAL

Сводка: **0 CRITICAL, 1 HIGH, 2 MEDIUM, 1 LOW, 2 INFORMATIONAL.**

---

## F-01 (MEDIUM) — SECURITY DEFINER routine не проверяет table-level relacl на защищённых таблицах в рантайме

| Поле | Значение |
|---|---|
| Файл/место | `infra/txcore/ofq1_corrective_routine_install.sql`, строки 154–196 (блок проверок), отсутствует проверка `pg_class.relacl` для `app.actor_context_keys` и `ops.corrective_wave_journal` |
| Воспроизведение | В disposable-базе после установки routine: `GRANT SELECT ON TABLE app.actor_context_keys TO ofq1_runner;` затем вызов routine → **APPLIED/ALREADY_APPLIED, дрейф НЕ обнаружен**. Доказательство: `evidence/log-adversarial-db-pg16-pg17.txt`, записи `PG16-GAP1`/`PG17-GAP1`. Аналогично для журнала. Column-level ACL при этом проверяется (тест `routine rejects target column-level ACL drift` — PASS). |
| Влияние | Компрометация владельца/DBA после установки может выдать runner прямые права SELECT на TAC-ключи или журнал; routine продолжит работать, серверной защиты нет. Требование B03 §3.9 «fail closed on … ACL drift» выполнено частично. |
| Вероятность эксплуатации | Низкая (требуется DBA-привилегия для выдачи GRANT), но дрейф ACL — заявленный к защите сценарий |
| Рекомендуемое исправление | В рантайм-проверках routine добавить проверку table-level ACL обеих защищённых таблиц (по аналогии с существующей проверкой column-level ACL: любая запись relacl с grantee<>owner → RAISE EXCEPTION) |
| Обязательный регрессионный тест | `GRANT SELECT ON app.actor_context_keys TO ofq1_runner` → routine обязана вернуть 42501; то же для `ops.corrective_wave_journal` |
| Блокирует приёмку Block A | Да, для финальной приёмки A4 (критерий B03 §3.9); не блокирует deny-by-default позу (EXECUTE удержан) |

Компенсирующий контроль: периодический `txcore-security-drift.yml` (drift-check v1.5.1, еженедельно, jobs на HEAD прошли SUCCESS в CI) — обнаруживает дрейф, но не мгновенно и не в момент вызова.

## F-02 (MEDIUM) — routine не перепроверяет собственный ACL (PUBLIC/runner EXECUTE) при вызове

| Поле | Значение |
|---|---|
| Файл/место | `infra/txcore/ofq1_corrective_routine_install.sql`, строки 81–306 (тело routine); проверка `REVOKE`/aclexplode выполнена только в install-time DO-блоке (строки 314–362) |
| Воспроизведение | После установки: `GRANT EXECUTE ON FUNCTION ops.apply_ofq1_corrective_wave(text,uuid,text) TO PUBLIC;` → вызов routine продолжает работать. Доказательство: `PG16-GAP2`/`PG17-GAP2` — outcome ALREADY_APPLIED, исключения нет. |
| Влияние | Утрата инстал-тайм инварианта «PUBLIC не имеет EXECUTE» не будет замечена самим routine; защита остаётся только у drift-check job. |
| Вероятность эксплуатации | Низкая (нужны права на GRANT); но это прямое требование B03 §3.2/§3.9 |
| Рекомендуемое исправление | В начале routine проверять `has_function_privilege('public', routine, 'EXECUTE')` и отсутствие EXECUTE у всех ролей, кроме активного runner (в disposable-тесте допускать сам runner до отзыва). |
| Обязательный регрессионный тест | `GRANT EXECUTE … TO PUBLIC` → routine обязана вернуть исключение; в тесте последующий REVOKE |
| Блокирует приёмку Block A | Да, для финальной приёмки A4 (в связке с F-01); текущая позиция deny-by-default не нарушена |

## F-03 (LOW) — TAC-09 не декодирует UTF-16 без BOM: секрет в BOM-less UTF-16 ускользает от сканера

| Поле | Значение |
|---|---|
| Файл/место | `infra/txcore/tac09_artifact_audit.py`, `_decoded_views`, строки 80–88 (UTF-16 декодируется только при наличии BOM `\xff\xfe`/`\xfe\xff`) |
| Воспроизведение | Артефакт с hex-секретом в UTF-16LE **без** BOM → `inspect_artifact` возвращает clean=True, matches=0. Доказательство: `evidence/log-tac09-adversarial.txt`, `TAC-B1`/`TAC-B2` (raw-секрет с чередующимися NUL — также не детектируется). |
| Влияние | Утечка секрета в нетипичной для логов кодировке не будет помечена TAC-09. |
| Вероятность эксплуатации | Низкая (нестандартная кодировка в логах/артефактах) |
| Рекомендуемое исправление | Эвристика на чередование `\x00` при высокой доле printable-ASCII (или явный reject артефактов с признаками BOM-less UTF-16). |
| Обязательный регрессионный тест | hex-секрет в UTF-16LE/BE без BOM → FAIL сканера |
| Блокирует приёмку Block A | Нет (D0/D1 — Block D); учесть в Block D acceptance |

Подтверждено при этом: gzip-бомба (300MB нулей) отклоняется ДО избыточной распаковки (`artifact-gzip-size`), 64MB+1 артефакт отклоняется до чтения, повреждённый/усечённый gzip и concatenated members — hard fail, malformed UTF-16 (непарный суррогат с BOM) — hard fail, вложенность base64→gzip→base64 ловится (глубина ≤3, ≤128 views).

## F-04 (HIGH) — локальный attestor падает с необработанным AttributeError на рабочем TLS-пути

| Поле | Значение |
|---|---|
| Файл/место | `infra/txcore/ofq1_local_attestor.py`, строка 86: `if not conn.info.ssl_in_use:` |
| Воспроизведение | Реальный disposable PG16 с TLS (синтетический CA, `sslmode=verify-full`), валидная конфигурация target — attestor подключается и немедленно падает: `AttributeError: 'ConnectionInfo' object has no attribute 'ssl_in_use'` (psycopg 3.3.10; атрибут отсутствует в API psycopg3). Exit code 1, traceback в stderr. Доказательство: `evidence/log-attestor-rehearsal.txt`, сценарии S1, S15, S16, повторный запуск S14. |
| Влияние | Единственный предусмотренный путь attestor (TLS-проверка живого подключения) не работает; `main()` не ловит `AttributeError` (список: WaveError, OSError, psycopg.Error, sqlite3.Error, KeyError) → неконтролируемое падение. Мутаций не происходит (fail-closed «по факту», а не по замыслу). CI этого не ловит: `ofq1_local_attestor_tests.py` — offline-тесты без TLS-подключения; job «Local Ubuntu attestor offline tests» в CI остаётся зелёным. |
| Вероятность эксплуатации | Не уязвимость; функциональный дефект доступности. |
| Рекомендуемое исправление | Заменить на поддерживаемый API (например, проверка через `conn.execute("SHOW ssl")`/`pg_stat_ssl` или `conn.info.parameter_status(...)`), добавить `AttributeError` не нужно — правильное исключение WaveError; добавить offline-стаб/интеграционный тест с TLS-кластером в матрицу. Соответствует уже запланированному в PR Block C1 («fix psycopg TLS inspection using the supported connection API»). |
| Обязательный регрессионный тест | Интеграционный: disposable TLS-кластер → attestor доходит до финального STOP «operational OFQ-1 execution is disabled», exit=2, без traceback |
| Блокирует приёмку Block A | Не блокирует Block A; **блокирует Block C (F-02 attestor) и полную Ubuntu-репетицию** |

## F-05 (LOW) — рассинхронизация runner_version между SQL routine и CLI

| Поле | Значение |
|---|---|
| Файл/место | `infra/txcore/ofq1_corrective_routine_install.sql` строка 292 (`'0.2.0'`) против `infra/txcore/ofq1_corrective_wave.py` строка 25 (`RUNNER_VERSION = "0.1.0"`) |
| Воспроизведение | Статическое сравнение; журнал записи пишет разные значения в зависимости от пути исполнения |
| Влияние | Неоднородность evidence (двух «реализаций» одной операции); на безопасность не влияет |
| Рекомендуемое исправление | Единый источник версии (константа, сверяемая PB-49-parity тестом) |
| Блокирует приёмку Block A | Нет |

## F-06 (INFORMATIONAL) — target_identity валидируется только формально, реестра на серверной стороне нет

| Поле | Значение |
|---|---|
| Файл/место | `infra/txcore/ofq1_corrective_routine_install.sql`, строки 139–146 |
| Факты | Регекс `^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$` гарантирует формат, но не принадлежность зарегистрированному target; подтверждено тестами ADV6 (неизвестный, но корректный target → routine фиксирует отказ по журналу, но сама проверка реестра отсутствует). Это **задокументированное проектом ограничение** (A1 Phase 0: «routine does not yet verify external ACK/permit/hold server-side»), до Phase 1 — внешний boundary. |
| Блокирует приёмку Block A | Нет (сознательно отложено до Phase 1); закрывается интеграцией server-side permit/audit/hold |

## F-07 (INFORMATIONAL) — challenge в attestor самовыдаётся и потребляется в момент создания

| Поле | Значение |
|---|---|
| Файл/место | `infra/txcore/ofq1_local_attestor.py`, `consume_challenge` (строки 53–59) |
| Факты | Challenge генерируется процессом attestor и немедленно помечается consumed (rowcount==1); «challenge authority must be independent of the process consuming it» (Block C2 требования) не выполнено. Проект сам это фиксирует: «A local self-issued challenge … is not proof», attestor заявлен как unaccepted implementation candidate. |
| Блокирует приёмку Block A | Нет (Block C); должен быть закрыт до приёмки F-02 |

---

## Позитивные подтверждения (важнейшие, с доказательствами)

| ID | Факт | Доказательство |
|---|---|---|
| C-01 | Владелец routine — `aiws_migrator`, `SECURITY DEFINER`, `proconfig=['search_path=pg_catalog']` | `PG16/17-CAT1` в adversarial-логе; CI-джобы |
| C-02 | EXECUTE runner/PUBLIC отсутствует после установки | `PG16/17-CAT2`, `RVK1/RVK2/RVK3/RVK4` (отзыв доказан, has_function_privilege=false) |
| C-03 | Runner не имеет ни одного табличного права, только ops USAGE | `routine has only ops USAGE…` PASS в матрице; DEN2–DEN6 |
| C-04 | Враждебный search_path + temp-тени не влияют на routine | ADV1 (active_key_count=1 при 5 строках в temp-тени); аналогичный PASS в матрице |
| C-05 | Дрейф атрибутов роли/членства ловится в рантайме | ADV11/ADV12; матрица: membership drift PASS |
| C-06 | Атомарность DDL+журнал | матрица: SQLSTATE 23514 + индекс и строка журнала отсутствуют; ADV9 (разрыв соединения) |
| C-07 | Идемпотентность/повтор без повторного DDL | ADV5 (journal_rows=1), ADV8 (конкурентно ровно один APPLIED) |
| C-08 | Lock timeout 55P03 | ADV7 (5.0 с) |
| C-09 | Структура индекса проверяется полностью (validity/uniqueness/ready/live/nkeys/nattrs/name/predicate/am/opclass) | IDX1–IDX3 PASS (все вариации отвергнуты) |
| C-10 | CLI fail-closed (exit 2, ни одной БД не открыто) | `log-cli-failclosed-and-checksum.txt` |
| C-11 | Контрольная сумма DDL Python↔SQL совпадает | `7bc86359…` обе стороны (PB-49 parity) |
| C-12 | Внешний провайдер аудита/hold НЕ подключен (Phase 1 открыт) — критические операции отключены | статический аудит A3 + документы проекта; договорено как заданное ограничение |

## Уже исправленные замечания (по материалам PR/документации и воспроизведению)

| Замечание | Доказательство исправления |
|---|---|
| Тест-порядок atomic rollback (раньше после успешного создания индекса) — исправлен коммитом `74ffac63` | Мой прогон матрицы на HEAD `1606c1a6` — forced journal failure (23514) до первого APPLIED, индекс/журнал откатились (PASS) |
| TAC-09 экранированные сигнатуры gzip/UTF-16 не распознавались — сканер переписан | selftest PASS; adversarial пробы GZ2/U1/N1 PASS; CI job «TAC-09 scanner safety tests» SUCCESS на HEAD |
| Фикстура aiws_migrator в изолированной матрице (role not exists) — исправлено в `85308ab` | Мой полный прогон матрицы прошёл без ошибки UndefinedObject |
| Отсутствие member/членство runner — проверяется bootstrap + рантайм | Матрица PASS; ADV11 |
| Model B installer не выдаёт EXECUTE — selftest запрещает | `ofq1_bootstrap_tests.py --selftest-guard` PASS («must not grant runner EXECUTE») |

## Блокировки/невыполненное (см. NEXT_STEPS.md)

1. Полноценная VM Ubuntu Server — в песочнице невозможна (нет KVM/hypervisor; контейнер Debian 13) — подробности в `UBUNTU_SERVER_ENVIRONMENT.md`.
2. systemd-запуск unit — невозможен (нет systemd-менеджера; `systemctl is-system-running` = offline; unit-файл валиден по `systemd-analyze verify`).
3. Attestor рабочий путь — заблокирован дефектом F-04.
4. Внешний append-only/WORM провайдер и production execution hold — отсутствуют (Phase 1) — критические операции разрешить нельзя.
5. drift_check_negative_tests локально — NOT RUN (требует отдельной пары target/reference кластеров по собственному контракту; в CI на HEAD — SUCCESS).
