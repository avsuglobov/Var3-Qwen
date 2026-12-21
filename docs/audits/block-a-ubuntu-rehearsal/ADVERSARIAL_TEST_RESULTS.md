# ADVERSARIAL_TEST_RESULTS.md — негативные тесты (A4 + B4)

**Дата:** 2026-12-21, HEAD `1606c1a6`. Все тесты — реальные исполнения; окружение — disposable socket-only кластеры PG 16.16/17.12 (скрипт `scripts/adversarial_db_suite.py`) и локальные контракты (`scripts/contract_adversarial.py`, `scripts/tac09_adversarial.py`). Полные логи: `evidence/log-adversarial-db-pg16-pg17.txt`, `evidence/log-contract-adversarial.txt`, `evidence/log-tac09-adversarial.txt`, `evidence/log-attestor-rehearsal.txt`.

Формат: **Команда → Ожидание → Факт → Доказательство**.

## 1. БД-атаки на SECURITY DEFINER routine (по PG16 и PG17 одинаково; показано PG16)

| # | Команда (суть) | Ожидание | Факт | Доказательство |
|---|---|---|---|---|
| ADV-подмена search_path | `SET search_path=pg_temp,public` + `CREATE TEMP TABLE actor_context_keys …(5 строк)` + `CREATE TEMP TABLE corrective_wave_journal …` затем вызов routine | APPLIED; чтения/записи идут в `app`/`ops`, не в тени | APPLIED, `active_key_count=1` (в тени было 5 строк) — подмена не сработала | log: `PG16-ADV1` (и `PG17-ADV1`) |
| ADV-временные таблицы с именами защищённых объектов | те же temp-тени | как выше | как выше | ADV1 |
| ADV-прямой доступ runner | `SET SESSION AUTHORIZATION ofq1_runner`; SELECT таблицы; SELECT/INSERT журнала; CREATE INDEX; SET ROLE | 42501 | все 42501 | DEN2–DEN6 |
| ADV-routine без EXECUTE | вызов routine до выдачи временного права | 42501 | 42501 «permission denied for function» | DEN1; повтор после отзыва — RVK2 |
| ADV-повтор permit/nonce (контракт) | `Ed25519ApprovalVerifier.consume_once` повторно с тем же approval | отказ | TrustUnavailable «nonce reservation failed or approval was replayed» | log-contract: AP-2 |
| ADV-неверный target identity | `'bad target!'` (пробел) | 22023 | 22023 | ADV2; `'x'*513` → 22023 (ADV3); `'not-a-uuid'::uuid` → 22P02 (ADV4) |
| ADV-неизвестный target (корректный формат) | вызов с `'adv-unknown-target-x'` после применения | P0001 «index exists without matching journal evidence» | P0001 (fail-closed; реестра target на сервере нет — см. F-06) | ADV6 |
| ADV-истёкший permit (контракт) | approval с `expires_at` в прошлом | отказ | TrustUnavailable «expired» | AP-3 |
| ADV-отсутствующий/неправильный audit ACK | sequenced ACK с неверной sequence/digest/durable/authenticated/signer | отказ | все отказы | ACK-2..ACK-6 |
| ADV-активный execution hold | gate: `commit_outcome_unknown()` | UNKNOWN + hold_required | UNKNOWN, hold_required=True; мутация из HOLD запрещена | GATE-2, GATE-5 |
| ADV-снятие hold неавторизованным | попытка найти/вызвать release | отсутствие API | `ExecutionGate` не имеет release/release_hold/clear_hold — снять hold нечем | GATE-6 |
| ADV-потеря соединения во время операции | routine в открытой tx, затем `os.close(conn.fileno())` (обрыв клиента) | откат DDL+журнала | индекс и журнал отсутствуют; повторный вызов — APPLIED (детерминированное восстановление) | ADV9, ADV10 |
| ADV-lock contention | сессия-помеха держит ROW EXCLUSIVE; вызов routine | 55P03 (5 c) | 55P03 через 5.0 с | ADV7 |
| ADV-ошибка записи журнала | (матрица) NOT VALID CHECK на outcome → вызов | 23514 + откат | 23514; индекс/журнал отсутствуют | лог матрицы: «forced journal constraint failure … PASS» |
| ADV-rollback после частичной ошибки | как выше | откат всех эффектов | подтверждено | там же + ADV9 |
| ADV-повреждённые/неполные evidence | TAC-09: bomb/усечённый/повреждённый gzip, oversized | отказ до ресурсоёмкой обработки | `artifact-gzip-size` (мгновенно), `artifact-gzip-incomplete`, `artifact-gzip-invalid`, `artifact-size` | log-tac09: TAC-GZ1/GZ2, TAC-SZ1 |
| ADV-повторное выполнение | повторный вызов с теми же параметрами | ALREADY_APPLIED, journal_rows=1 | так и есть | ADV5 |
| ADV-конкурентное выполнение | 2 потока, первый вызов на свежей БД | ровно один APPLIED, один ALREADY_APPLIED | statuses=['ALREADY_APPLIED','APPLIED'], journal_rows=1 | ADV8 |
| ADV-дрейф атрибутов роли | `ALTER ROLE ofq1_runner INHERIT` → вызов | 42501 «drift» | 42501; после NOINHERIT — снова работает | ADV11/ADV12 |
| ADV-искажённый одноимённый индекс | не-unique / другой predicate / другая колонка | P0001 «unsafe definition» | P0001 во всех трёх вариантах | IDX1–IDX3 |
| ADV-журнал без индекса (дизъюнкция) | вставка корректной строки журнала вручную, индекса нет | P0001 «disagreement» | P0001 | JRN1 |
| ADV-GAP: table-level ACL дрейф | `GRANT SELECT ON app.actor_context_keys TO ofq1_runner` → вызов | (по B03 §3.9 — отказ) | **отказа нет: ALREADY_APPLIED** — finding F-01 | GAP1 |
| ADV-GAP: PUBLIC EXECUTE после установки | `GRANT EXECUTE … TO PUBLIC` → вызов | (по B03 §3.2 — отказ) | **отказа нет** — finding F-02 | GAP2 |
| RVK: отзыв временного EXECUTE | `REVOKE` + `has_function_privilege` | false + 42501 | false + 42501 | RVK1–RVK4 (БД a/b/c обеих версий) |

**Итог: PG16 28 PASS / 0 FAIL; PG17 28 PASS / 0 FAIL.** Оба GAP зашиты как findings, не как PASS.

## 2. Контрактные атаки permit/nonce/hold/ACK (24 PASS)

AP-1..AP-9 (permit: валидный, replay, истёкший, не-тот target/operation/checksum, битая подпись, SoD-нарушение, окно действия), GATE-1..GATE-8 (lifecycle, UNKNOWN→HOLD, reconnect, запрет мутации из HOLD, отсутствие release-API, порядок фаз, replay event-ID), ACK-1..ACK-6 (sequence, durable, authenticated, predecessor, event digest, валидный). — Полная таблица в `evidence/log-contract-adversarial.txt`.

## 3. TAC-09 атаки (12 + 3 наблюдения)

PASS: gzip-bomb (300MB→отказ мгновенно), oversized (64MB+1 → до чтения), повреждённый gzip, malformed UTF-16 (BOM+непарный суррогат), вложенное base64(gzip(base64)) — детект, gzip(secret) — детект, keyring 0644/symlink/TTL — отказы. Наблюдения (зафиксированные обходы): BOM-less UTF-16 hex/raw secret не детектируется (F-03); усечённый base64-токен игнорируется by design (документировано в коде).

## 4. Attestor-сценарии (B4) — реальные исполнения под userns-root, синтетика, TLS PG16

| # | Сценарий | Ожидание | Факт | Код возврата |
|---|---|---|---|---|
| S1 | Нормальный запуск (валидный dev-target, TLS PG жив) | STOP в точке «operational OFQ-1 execution is disabled» (exit 2) | **падение `AttributeError: 'ConnectionInfo' object has no attribute 'ssl_in_use'`** (F-04) | 1 |
| S2 | Запуск не от root | STOP «root privileges required» | STOP | 2 |
| S3 | Отсутствует ключ | STOP OSError | STOP FileNotFoundError | 2 |
| S4 | Повреждённый ключ (16 байт) | STOP «key must be exactly 32» | STOP | 2 |
| S5 | Ключ mode 0644 | STOP «must be root-owned … 0600» | STOP | 2 |
| S6 | Незарегистрированный target | STOP «target is not enrolled» | STOP | 2 |
| S7 | target environment=prod | STOP «stage/prod targets are fail-closed» | STOP | 2 |
| S8 | Битый JSON реестра | STOP «invalid target registry JSON» | STOP | 2 |
| S9 | DSN без verify-full | STOP «…must match TLS server name and enforce sslmode=verify-full» | STOP | 2 |
| S10 | DSN без sslrootcert | STOP «direct TCP TLS and … sslrootcert are mandatory» | STOP | 2 |
| S11 | PG недоступен (порт 9) | STOP OperationalError | STOP (connection refused) | 2 |
| S12 | Битая инкарнация | STOP «incarnation is invalid» | STOP | 2 |
| S13 | Повреждённое sqlite-состояние | STOP sqlite3.DatabaseError | STOP «file is not a database» | 2 |
| S14 | SIGKILL mid-run + повтор | отсутствие частичных эффектов; детерминизм | процесс падает сам (быстрее таймера) из-за F-04; повтор — то же падение; частичных эффектов нет (см. RECOVERY) | —/1 |
| S15 | Неверный server_address в реестре | STOP «address differs» | **падение F-04** (достигается позже проверки адреса — недостижимо до исправления F-04) | 1 |
| S16 | Неверный login_role в реестре | STOP «principal differs» | **падение F-04** (аналогично) | 1 |
| S17 | Подключение без TLS (sslmode=disable) | STOP | STOP (отказ на этапе conninfo) | 2 |

Дополнительные факты: challenge-база после прогона — 4 записи, все consumed (one-use работает); в `var3_dev` — **0 пользовательских таблиц** (ни одной мутации за все 17 сценариев); группа/мир не получают доступ к ключам (0600/0700 проверены).

**Вывод по B4:** система отказывает безопасно (13/17 чистых STOP; 4 падения — один и тот же функциональный дефект F-04, не ослабляющий границы, но делающий attestor неработоспособным на его единственном предусмотренном пути). Разрешающего (permissive) режима не наблюдается ни в одном сценарии.
