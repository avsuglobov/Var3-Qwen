# AUDIT_REPORT.md — независимый технический аудит Block A (Var3-Qwen, PR #121)

**Роль:** независимый Senior Security Auditor / PostgreSQL Security Engineer / Linux Infrastructure Engineer
**Дата и время проверки:** 2026-12-21, 09:55–10:30 UTC
**Аудируемый фикс:** HEAD `1606c1a6be579c6e60f3e91779725f021dd2fdb0` (коммит «docs(block-a): record scoped CI checks», 2026-12-21T10:03:19Z)
**Ветка:** `architecture/w2-1-1d-e-f06-f02-implementation`
**Base:** `main` @ `21fa8378b85b70593cf24cef5025c9e8a008834c` (merge-base = base; 132 коммита в PR)
**PR #121:** OPEN, не слит, mergeable_state `unstable` (на момент старта аудита; см. CI-статус ниже)
**Действия с репозиторием:** только чтение (git fetch + GitHub API). Ничего не изменено, не слито, история не перезаписана.

---

## 0. Краткий статус

| Параметр | Значение |
|---|---|
| GitHub branch / HEAD | `architecture/w2-1-1d-e-f06-f02-implementation` @ `1606c1a6` |
| Состояние PR | OPEN, не слит; 132 коммита, 33 файла, +4051/−10 |
| CI на HEAD `1606c1a6` | **22 check run, все completed/success** (проверено 2026-12-21 ~10:28 UTC; на старте аудита были queued — по правилам PR queued ≠ PASS) |
| Выполнено тестов локально (runtime) | **540+ проверок PASS** (см. §7); 0 FAIL в финальных прогонах |
| PASS / FAIL / BLOCKED / NOT RUN | 540+ / 0 / 6 позиций BLOCKED / 5 позиций NOT RUN (см. §8, FINDINGS.md) |
| Ubuntu Server VM | **НЕ запущена** (VM технически невозможна в песочнице) — репетиция выполнена в изолированном Linux-контейнере Debian 13 (честно: контейнер, не VM) |
| PostgreSQL 16 / 17 | Развёрнуты (16.16 / 17.12, PGDG, user-space, socket-only disposable кластеры); все обязательные наборы PASS |
| Замечания | **0 CRITICAL / 1 HIGH (F-04) / 2 MEDIUM (F-01, F-02) / 1 LOW (F-03) / 2 INFORMATIONAL (F-05–F-06)** |
| Обычная SaaS-разработка | **может продолжаться** (политика two-mode delivery подтверждена документами и кодом) |
| Разрешение критических операций | **ЗАПРЕЩЕНО** — внешний append-only/WORM провайдер и production execution hold отсутствуют (Phase 1 открыта); EXECUTE на runner/PUBLIC удержан |

**Итоговые статусы:**
- **AUDIT PASSED WITH FINDINGS** (Block A технически готов к независимой приёмке, с замечаниями F-01…F-03, закрываемыми до финальной приёмки, и открытым внешним условием Phase 1).
- **REHEARSAL PARTIAL** (PG-часть репетиции — PASSED; VM/systemd/attestor-happy-path — BLOCKED, причины зафиксированы).

---

## 1. Реально проверенные файлы

Полный код изучен на HEAD `1606c1a6` (клон в песочнице, проверено `git rev-parse HEAD`):

**Block A исходники:** `infra/txcore/ofq1_corrective_routine_install.sql` (364 стр., полностью), `ofq1_runner_role_bootstrap.sql` (69), `ofq1_corrective_journal_bootstrap.sql` (265), `ofq1_bootstrap_tests.py` (481), `ofq1_corrective_wave.py` (282), `ofq1_trust_contracts.py` (833), `ofq1_execution_gate.py` (206), `ofq1_audit_provider_recovery.py` (136), `ofq1_audit_cursor.py` (первые 120 стр. + структура), `tac09_artifact_audit.py` (225), `tac09_artifact_audit_tests.py` (107), `ofq1_local_attestor.py` (118), `ofq1_local_attestor_tests.py` (45), `ofq1_index_validator_tests.py`, `ofq1_preflight.py` (структура), `run-provision-matrix.sh` (полностью, 491), `run-provision-tool-matrix.sh` (92), `systemd/var3-ofq1-attestor.service`, `examples/ofq1-target-registry.example.json`.

**Документы:** `docs/architecture/HYBRID_SAAS_INDEPENDENT_AUDIT_DECISION.md`, `docs/architecture/TRANSACTIONAL_CORE_ARCHITECTURE_DECISION.md` (изучен в части W-1/TC-0108 инвариантов), `docs/architecture/VAR3_QWEN_TARGET_ARCHITECTURE.md` (обзор), `docs/waves/w-2-tac-transaction-manager/PR121_REMEDIATION_AND_ACCEPTANCE_PLAN.md`, `W2_1_1D_E_F06_F02_IMPLEMENTATION_STATUS.md`, `w2-1-secret-provisioning/OFQ1_A1_PHASE0_IMPLEMENTATION.md`, `w2-1-secret-provisioning/OFQ1_B03_MODEL_B_IMPLEMENTATION_DECISION.md`.

**Workflows:** все 17 файлов `.github/workflows/*.yml` (валидность YAML проверена pyyaml; проанализированы триггеры и изменения в PR: `w01-*`, `w1-database-foundation.yml`, `w2-1-1b-provision-tool-matrix.yml`, `w2-1-1a-provision-matrix.yml`, `w2-1-1d-e-tac09.yml`, `ofq1-phase0-gate-contracts.yml`, `txcore-security-drift.yml`, `ci.yml`).

## 2. Какие тесты реально запущены (runtime)

| Набор | Окружение | Результат |
|---|---|---|
| `run-provision-tool-matrix.sh` (полная матрица: W-2.1.1a adapter, PB-наборы, W-2.1.1c Node signer, rotation/revoke, **OFQ-1 bootstrap contract**) | Реальные disposable socket-only кластеры PG 16.16 и 17.12 | **314 PASS / 0 FAIL** (финальный прогон; первый прогон имел 2 FAIL из-за отсутствия npm-пакета `pg` в песочнице — среда, не код; после установки — все зелёные) |
| `ofq1_bootstrap_tests.py` (входит в матрицу) | PG16+PG17 | 25 PASS / 0 FAIL на каждую версию |
| `ofq1_preflight_tests.py` | Disposable TCP-127.0.0.1 кластеры PG16/17 (как CI-сервис) | 10 + 10 ok |
| Python-наборы Phase 0: trust_contracts(44), execution_gate(13), audit_cursor(9), audit_provider_recovery(7), found_ack_cursor_orchestration(6), found_ack_cursor_recovery(5), found_ack_recovery(6), index_validator(4), reconciliation(15), local_attestor(5) | Локально | **114 тестов OK** |
| Собственный adversarial-набор БД (scripts/adversarial_db_suite.py) | PG16+PG17, 6 disposable БД | **56 PASS / 0 FAIL** + 4 GAP-демонстрации (F-01, F-02) |
| Собственные контрактные пробы permit/nonce/hold/ACK (scripts/contract_adversarial.py) | Локально, Ed25519 | **24 PASS / 0 FAIL** |
| Собственные TAC-09 пробы (scripts/tac09_adversarial.py) | Локально | 12 подтверждено / 0 неожиданных + 3 наблюдения (F-03) |
| Attestor-репетиция (scripts/attestor_rehearsal.sh) | Реальный TLS PG16 + синтетические ключи/CA, userns-root | 17 сценариев: **13 чистых STOP exit=2**, 4 неконтролируемых падения exit=1 (F-04) |
| `ofq1_corrective_wave.py` CLI | Локально | STOP, exit=2 (fail-closed подтверждён) |
| Контрольная сумма DDL Python↔SQL | Локально | MATCH `7bc86359f1ec96f3dbafa314bde5ea5c09dd43face8d81f4746cfaf911160f61` |
| Статические selftests (`--selftest-guard`, tac09 --selftest, unittest) | Локально | PASS (13 TAC-09 unittest и guard-кейсы) |

Все GRANT EXECUTE в тестах выполнялись **только внутри disposable одноразовых БД**, каждый отозван с доказательством (`RVK1–RVK4`, `has_function_privilege=false` после отзыва), окружения уничтожены (DROP DATABASE WITH FORCE + DROP ROLE + остановка кластеров + удаление run-root). Секретов в логах/отчёте нет; ключи синтетические.

## 3. Проверки, выполненные только статически

- A3: интеграция реального внешнего провайдера — **по коду** подтверждено отсутствие (Deny-адаптеры; отсутствие всяческих внешних вызовов; Phase 1 не реализована). Отсутствие runtime-проверки здесь — свойство архитектуры, а не пропуск аудита: подключить несуществующий провайдер невозможно.
- Состав криптопривязки permit (operation/version/target/checksum/expiry/nonce/attempt/principals/policy) — статический анализ `Ed25519ApprovalVerifier` (поведение подтверждено моими 24 runtime-пробами против подписанных объектов).
- Анализ systemd-sandboxing директив unit-файла (runtime-запуск невозможен — нет systemd).
- Анализ журнала-bootstrap: проверки формы журнала (RLS/триггеры/правила/наследуемость/колонки/констрейнты) — статически + через прогон матрицы (установочные проверки выполняются в runtime при bootstrap; дрейф-сценарии после установки — только для ACL-колонок и членства, см. F-01/F-02).
- CI-диффы workflows (обрезка путей w01-*) — статический анализ триггеров; вывод: обязательные проверки Block A на `pull_request → main` сохранились, обрезаны только нерелевантные W-0.1 baseline-наборы (запускаются по своим путям); `w2-1-1b`-workflow при этом расширен (добавлены attestor/TAC-09 selftests, py_compile новых модулей).

## 4. Проверки, которые выполнить не удалось (и почему)

| Проверка | Причина |
|---|---|
| Полноценная VM Ubuntu Server LTS | В песочнице нет гипервизора (нет `/dev/kvm`, qemu, virsh; контейнер Docker; PID1=tini). Честная фиксация: VM НЕ запускалась |
| Запуск systemd unit, рестарт-политики, поведение после перезагрузки сервера | systemd-менеджер отсутствует (`systemctl is-system-running` → offline); `systemd-analyze verify` unit — пройден |
| Attestor: нормальный полный прогон до финального fail-closed STOP | Заблокирован дефектом F-04 (`conn.info.ssl_in_use` не существует в psycopg3) — падение до достижения gate |
| Сценарии «устаревший/повторный challenge», «недоверенный источник времени» в attestor | Challenge самовыдаётся и потребляется мгновенно (F-07); воспроизведение этих атак не имеет смысла до C2 |
| `drift_check_negative_tests.py` локально | Требует отдельной пары target/reference admin-DSN по собственному контракту; в CI на HEAD — SUCCESS; локально NOT RUN |
| Внешний audit provider / execution hold runtime-тесты | Phase 1 не реализована (нет ни провайдера, ни сервиса hold — это само по себе ключевой результат аудита A3) |

---

## 5. Задача A — детальные результаты

### A1. SECURITY DEFINER (`ops.apply_ofq1_corrective_wave(text,uuid,text)`)

| № | Требование | Вердикт | Основание |
|---|---|---|---|
| 1 | Владелец routine | **PASS** | `ALTER FUNCTION … OWNER TO aiws_migrator`; runtime-факт `PG16/17-CAT1`: proowner=aiws_migrator |
| 2 | `prosecdef` | **PASS** | `SECURITY DEFINER` + `prosecdef=True` в каталоге |
| 3 | Фактический `search_path` | **PASS** | `SET search_path = pg_catalog` в определении; `proconfig=['search_path=pg_catalog']` |
| 4 | Schema-qualified объекты/типы | **PASS** | Все каталог-функции `pg_catalog.*`; таблицы `app.`/`ops.`; динамический SQL — константная строка без входных данных |
| 5 | Подмена через temp-схемы | **PASS** | Всё квалифицировано + search_path закреплён; runtime ADV1: temp-тени с 5 строками не изменили результат (active_key_count=1) |
| 6 | `session_user`/`current_user` | **PASS** | Строки 114–117: требует ровно `session_user='ofq1_runner'`, `current_user='aiws_migrator'` (ERRCODE 42501) |
| 7 | Роли и членства | **PASS** | Рантайм-ревалидация атрибутов и членств в обе стороны при каждом вызове (строки 119–137); дрейф INHERIT пойман (ADV11 → 42501) |
| 8 | ACL защищённых таблиц + column-level | **PARTIAL** | Column-level ACL проверяется в рантайме (PASS, тест матрицы); **table-level relacl НЕ проверяется в рантайме** → F-01 (MEDIUM). Bootstrap проверяет table-level на установке |
| 9 | Нет прямых прав runner | **PASS** (install/runtime-граница) | DEN2–DEN6: SELECT/INSERT журнала, SELECT таблицы, CREATE INDEX, SET ROLE — все 42501; bootstrap-verify: has_table_privilege=false по всем 7 правам |
| 10 | Нет EXECUTE у PUBLIC и runner | **PASS после установки**; **MEDIUM-отступление в рантайме** | Install: REVOKE + verify-блок; CAT2 подтверждает. Но повторная проверка при вызове отсутствует → F-02 |
| 11 | Параметры и target identity | **PARTIAL** | Формат-валидация жёсткая (регекс, длины, uuid-тип: ADV2–ADV4 → 22023/22P02); **проверки реестра target нет** — F-06 (задокументированное ограничение Phase 1) |
| 12 | Блокировки и lock timeout | **PASS** | `lock_timeout=5000ms` через `set_config(…,true)` + `LOCK TABLE … SHARE ROW EXCLUSIVE`; ADV7: 55P03 через 5.0 с |
| 13 | Структура уникального индекса | **PASS** | uniqueness/validity/readiness/liveness/nkeys=1/nattrs=1/key='enabled'/predicate='enabledandretired_atisnull'/btree/bool_ops — все проверяются; IDX1–IDX3: все искажённые варианты (не-unique, другой predicate, другая колонка) отвергнуты P0001 |
| 14 | Атомарность DDL и журнала | **PASS** | Один caller-tx; журнал-failure → 23514, откат DDL (матрица) + разрыв соединения → полный откат (ADV9) |
| 15 | Защита от повторного исполнения | **PASS** | ALREADY_APPLIED только при полном соответствии журнала (sha256+SUCCEEDED); расхождение index/journal — P0001 (ADV6, JRN1); конкурентно ровно один APPLIED (ADV8) |
| 16 | Частичный отказ / неопределённый результат | **PASS (server-side)** | Разрыв соединения → откат, повторный запуск детерминирован (ADV9/ADV10). Политика «не ретраить вслепую» — на стороне клиента/контрактов; routine сам COMMIT не выдаёт |

**Проверка индекса (доп. список из ТЗ):** uniqueness ✓, validity ✓, readiness ✓, liveness ✓, predicate ✓ (нормализованная строка), количество ключей ✓, количество атрибутов ✓, имя атрибута ✓, access method ✓ (btree), operator class ✓ (bool_ops). Все подтверждены runtime-тестами IDX1–IDX3 (негативные) + матрицей (позитивные).

### A2. Model B и PostgreSQL 16/17 (фактическое состояние)

Фактические состояния проверены системными каталогами и реальными privilege checks (`has_table_privilege`, `has_function_privilege`, `aclexplode`, `pg_roles`, `pg_auth_members`) на **обоих** версиях (16.16, 17.12):

- `aiws_migrator`: NOLOGIN, не superuser, без членств в обе стороны — проверено bootstrap-verify и матрицей; **не LOGIN-роль, членств не получила** (соответствие обязательному ограничению Model B — подтверждено).
- `ofq1_runner`: LOGIN NOINHERIT, без SUPERUSER/CREATEDB/CREATEROLE/REPLICATION/BYPASSRLS, без членств в обе стороны, с провенанс-комментарием bootstrap v1 — подтверждено (роль-верификация в рантайме routine).
- Права runner: CONNECT (на целевую БД) + USAGE на схему `ops`; **никаких** табличных прав; CREATE в ops отсутствует — подтверждено.
- Владение: `ops`-схема и журнал, `app.actor_context_keys` — `aiws_migrator`; routine — `aiws_migrator` — подтверждено на обеих версиях.
- EXECUTE: после установки отсутствует у PUBLIC и runner (CAT2); в disposable-тестах выдавался временно и отозван с доказательствами (RVK1–4); рабочее состояние EXECUTE не содержит.
- Атомарный rollback, журнал-консистентность, запрет операционного EXECUTE — все PASS на обеих версиях.

### A3. Audit provider, permit и execution hold — фактическая степень интеграции

| Вопрос | Ответ |
|---|---|
| Есть ли реальный независимый append-only/WORM провайдер? | **НЕТ.** Только provider-neutral контракты (`ofq1_trust_contracts.py`, `ofq1_audit_cursor.py`, `ofq1_audit_provider_recovery.py`, found-ack модули) и **Deny-адаптеры** (`DenyTargetAttestationVerifier`, `DenyApprovalVerifier`, `DenyExternalAuditChannel`, `DenyExecutionHoldService`, `DenyJournalContractVerifier`), которые бросают TrustUnavailable. Ни одного внешнего вызова/endpoint/credential нет |
| Есть ли отдельно контролируемая execution hold service? | **НЕТ.** `ExecutionHoldService` — Protocol (acquire/retain, без release); реализация отсутствует; держать/снимать нечем — «удержание» смоделировано в чистом state machine |
| Кто вправе ставить/снимать hold? | В коде реализация отсутствует; архитектурно — независимый владелец/двухконтрольный релиз; **runner не может снять hold** — у state machine нет release-перехода вообще (GATE-6: у `ExecutionGate` нет ни release, ни release_hold, ни clear_hold) |
| Как проверяется авторизация? | Ed25519-подписи: approval (привязка к operation_id/version/target/checksum/attempt_id/requester/executor/policy + SoD-запрет approver==requester/executor), sequenced audit ACK (sequence/chain/predecessor digest), TrustedKeyRegistry (purpose/validity/revocation/freshness) |
| Как устроен one-time permit? | `Ed25519ApprovalVerifier.consume_once`: строгая привязка к точному исполнению (operation/target/checksum/attempt/principals/policy), затем атомарное резервирование nonce в `AtomicNonceStore`; повтор — отказ |
| Крипто-привязка permit к actor/target/операции/сроку? | **ДА** (подпись по каноническому JSON-конверту: approval_id/attempt/executor/requester/approver/policy/checksum/expires/nonce/key_id/operation/version/target — AP-1..AP-9) |
| Защита nonce от повторного использования? | Контракт reserve-once (namespace + sha256(nonce), durable/atomic assertions); replay ловится (AP-2). Реального внешнего хранилища нет — Phase 1 |
| INTENT ACK / terminal outcome ACK? | Контрактно: `intent_acknowledged` до транзакции, `success_acknowledged`/`terminal_audit_acknowledged` после; event-ID replay между типами запрещён (GATE-8) |
| Reconciliation после неопределённого результата? | `commit_outcome_unknown` → UNKNOWN + hold_required; `require_reconciliation`; терминальный ACK не снимает hold (GATE-3); reconnect не наследует binding (GATE-4); мутация из HOLD запрещена (GATE-5). Провайдер-level reconcile (`classify_audit_append_recovery`: FOUND → стоп, UNKNOWN → стоп+hold, ABSENT → retry с тем же ключом) — контракт |
| Проверяет ли сама SECURITY DEFINER routine эти условия на сервере? | **НЕТ.** Routine проверяет только БД-границу (identity/roles/ACL/index/journal). Server-side permit/audit/hold не интегрированы — это явно зафиксировано в `OFQ1_A1_PHASE0_IMPLEMENTATION.md` §4. **Внешняя доверенная инфраструктура для критических операций не подключена** — незакрытое условие Phase 1 (не маскируется ничем локальным: ни SQLite/hash-chain/CI-фикстурой) |

**Вывод A3:** Phase 0 (контракты + deny-by-default) — реализована и покрыта тестами (114 + мои 24 пробы). Phase 1 — **открыта**: нет ни провайдера, ни hold-сервиса, ни серверной композиции. Критические операции обязаны оставаться отключёнными — и они отключены (EXECUTE удержан, CLI STOP, host-proof путь закрыт).

### A4. Adversarial testing (реальные негативные проверки)

Полная таблица с командой/ожиданием/фактом/доказательством — в `ADVERSARIAL_TEST_RESULTS.md`. Сводно (все выполнены реально, «PASS» = фактический исход совпал с ожидаемым отказом):

| Атака | Исход | Где доказано |
|---|---|---|
| Подмена search_path (+ temp-тени) | Не влияет | ADV1 |
| Временные таблицы с именами защищённых объектов | Не влияют (квалификация) | ADV1 |
| Прямой доступ runner к таблицам/журналу | 42501 ×5 | DEN2–DEN6 |
| Вызов routine без EXECUTE | 42501 | DEN1, RVK2 |
| Повтор permit/nonce | отказ (replay) | AP-2, GATE-8 |
| Неверный target identity | 22023 (формат); неизвестный target → P0001 по журналу | ADV2, ADV6 |
| Истёкший permit | отказ | AP-3 |
| Отсутствующий/неправильный audit ACK | отказ (digest/sequence/durable/authenticated/signer) | ACK-2..6 |
| Активный execution hold | UNKNOWN/HOLD, мутация запрещена | GATE-2..5 |
| Снятие hold неавторизованным субъектом | API отсутствует вовсе | GATE-6 |
| Потеря соединения во время операции | откат DDL+журнала; повтор детерминирован | ADV9/ADV10 |
| Lock contention | 55P03 (5 c) | ADV7 |
| Ошибка записи журнала | 23514, полный откат | матрица (forced constraint) |
| Rollback после частичной ошибки | индекс и журнал отсутствуют | матрица + ADV9 |
| Повреждённые/неполные evidence | gzip-bomb/усечённый/повреждённый — отказ до чтения/распаковки | TAC-GZ1/GZ2, TAC-SZ1 |
| Повторное и конкурентное выполнение | ровно один APPLIED, journal_rows=1 | ADV5, ADV8 |
| Дрейф атрибутов роли | 42501 | ADV11/ADV12 |
| Table-level ACL дрейф / PUBLIC EXECUTE после установки | **НЕ обнаруживается** routine — F-01/F-02 | GAP1/GAP2 |

### A5. TAC-09

`tac09_artifact_audit.py` + тесты. Обработка: gzip ✓ (в т.ч. bomb-bounded, повреждённый, усечённый, concatenated → hard fail), UTF-16 LE/BE с BOM ✓ (malformed → hard fail), BOM ✓, Base64 ✓ (полные токены), вложенные представления ✓ (base64→gzip→base64, глубина ≤3, ≤128 views), oversized ✓ (**до** чтения/распаковки: artifact-size по lstat; gzip стримится с лимитом 64MB), повреждённые архивы ✓, усечённые ✓. Ограничение: BOM-less UTF-16 не декодируется → F-03 (LOW). Позитивная детекция raw/hex/base64/gzip/UTF-16-BOM секрета подтверждена (TAC-D1, N1, матрица).

### A6. Классификация замечаний

См. `FINDINGS.md` (F-01…F-07 + позитивные подтверждения C-01…C-12 + таблица исправленного). Ни одно замечание не ослабляет обязательных ограничений: все правила Model B соблюдены в коде и подтверждены runtime; CI-зелёность НЕ принималась как достаточное условие (F-04 живёт при зелёном CI — прямое доказательство).

---

## 6. Задача B — сводка (детали в отдельных файлах)

- **B1 окружение:** VM невозможна (нет KVM/hypervisor; контейнер Debian 13 trixie, 2 vCPU, 4.1 GiB RAM, ~8 GB свободного диска; PID1=tini; systemd отсутствует; пользователь непривилегированный z без sudo). Использован допустимый fallback — изолированные user-space disposable-кластеры PostgreSQL. Подробности: `UBUNTU_SERVER_ENVIRONMENT.md`.
- **B2:** выполнено на уровне контейнера (пользователи/права/время/зависимости; см. там же); VM-уровневые шаги — BLOCKED.
- **B3/B4/B5:** установка компонентов rehearsed на синтетике; systemd unit проверен офлайн (`systemd-analyze verify` — OK), запуск BLOCKED; attestor: 17 сценариев, 13 чистых fail-closed STOP, 4 падения из-за F-04; восстановление: откат/детерминизм/повреждённое состояние/отсутствие мутаций — подтверждены. Подробности: `UBUNTU_INSTALL_REHEARSAL.md`, `RECOVERY_TEST_RESULTS.md`.

## 7. Сводные счётчики тестов

314 (полная матрица PG16/17) + 56 (adversarial БД) + 20 (preflight) + 114 (Phase 0 suites) + 24 (контрактные пробы) + 12 (TAC-09 пробы) + 17 (attestor сценариев) + 2 (CLI fail-closed, checksum parity) = **559 выполненных позиций**, из них **542 PASS** (включая 314+56+20+114+24+12+2), **13 attestor-сценариев — чистый fail-closed STOP (считаются успешным отказом)**, **4 attestor-сценария заблокированы дефектом F-04**, **0 FAIL по вине кода Block A** (единственные FAIL за всё время — 2 строки первого прогона матрицы из-за отсутствия npm-пакета `pg` в песочнице: дефект среды, задокументирован, устранён установкой пакета). CI GitHub на HEAD: 22/22 success.

## 8. Ограничения этого аудита

1. Аудит выполнен в контейнере, а не на VM Ubuntu Server — Linux-runtime-поведение (сигналы, права, systemd) проверено в пределах доступного.
2. Внешний провайдер аудита/hold не существовал — их поведение проверено только на уровне контрактов/отказов (это и есть текущее фактическое состояние проекта).
3. `drift_check_negative_tests.py` не запускался локально (NOT RUN; в CI — success).
4. Поведение «после перезагрузки сервера» не проверялось (нет VM/systemd).

## 9. Три итоговых заключения

1. **Можно ли считать техническую часть Block A подготовленной к независимой приёмке?** — **ДА, С ОГОВОРКАМИ.** Код-уровень: обязательные инварианты Model B выполнены и подтверждены реальными тестами на PG16/17 (роли/владение/ACL/поиск-путь/атомарность/идемпотентность/блокировки/adversarial). Оговорки: (а) F-01/F-02 — закрыть до финальной приёмки A4 (указанные рантайм-проверки дрейфа ACL); (б) F-04 — чинить attestor (Block C); (в) A3 Phase 1 — внешняя доверенная инфраструктура отсутствует, поэтому критические операции остаются DENY, и приёмку Block A в объёме «разрешения критического исполнения» дать нельзя — только «готовность к независимой приёмке кода».
2. **Можно ли считать Ubuntu Server rehearsal успешно проведённой?** — **ЧАСТИЧНО (REHEARSAL PARTIAL).** PostgreSQL-часть полностью rehearsed на реальных 16/17 с реальной установкой Model B и routine; fail-closed сценарии attestor подтверждены; но VM не существовало, systemd-запуск невозможен, happy-path attestor заблокирован F-04.
3. **Какие действия ещё необходимы?** — см. `NEXT_STEPS.md`: исправление F-01/F-02 (+ретресс-тесты), F-04, F-03; интеграция Phase 1 (внешний WORM-провайдер + независимо контролируемый hold + серверная композиция permit/audit/hold в routine); полная VM-репетиция Ubuntu на реальном хосте; независимая приёмка и решение владельца; только после этого — вопрос о выдаче EXECUTE и слиянии PR #121 (сейчас — запрещено).
