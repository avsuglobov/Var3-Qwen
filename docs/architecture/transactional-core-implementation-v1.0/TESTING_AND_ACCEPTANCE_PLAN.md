# TESTING_AND_ACCEPTANCE_PLAN — Var3-Qwen Transactional Core Implementation v1.0

**Статус:** план тестирования. Тесты этой спецификации НЕ выполнялись (кроме базовой матрицы v1.5.1, выполненной его авторами: 6×264 PASS на PG 16.16/17.12 — артефакты в комплекте v1.5.1). Всё перечисленное ниже — обязательные гейты волн реализации.
**Связанные:** `IMPLEMENTATION_ROADMAP.md` (гейты волн), `TRACEABILITY_MATRIX.md` (трассировка), `ROLLBACK_AND_RECOVERY_PLAN.md`.

Структура: §1 — уровни и окружения; §2 — database-тесты; §3 — security; §4 — transaction; §5 — business consistency; §6 — operational; §7 — трассировка «требование → тест → волна».

---

## 1. Уровни и окружения

| Уровень | Где | Когда |
|---|---|---|
| L1. DB-контрактная матрица v1.5.1 (264) | чистые БД staging PG 16 + 17, `TX_ONLY` | W-1 после TC-0108; повторно после КАЖДОЙ миграции, затрагивающей RLS/гранты (PD §23) |
| L2. IMPL-юниты (TM, TAC, quota, воркеры) | vitest + live PG (паттерн `postgres-tenancy.test.ts`) | каждая волна |
| L3. e2e-сценарии приложения | Playwright (существующие 19 наборов — контракты API не меняются) | каждая волна |
| L4. Интеграционные сверки миграций (IMPL-MIG) | staging-копия production-данных | фазы 02–07 |
| L5. Operational-drill (IMPL-OPS) | staging-кластер | W-0 (базовый), перед каждым production-cutover, W-10 |

Для каждого теста ниже: ID · требование · сценарий · ожидаемый результат · PASS/FAIL · волна обязательности. Полные expected/actual для L1 — в `results_*.json` v1.5.1 (не дублируются).

## 2. Database tests (L1/L2)

| ID | Требование | Сценарий | Ожидание | PASS/FAIL | Волна |
|---|---|---|---|---|---|
| DB-T-01 | Установка схемы с нуля | TC-0102…0108 на чистую БД | 0 ошибок; BASE-01: ровно 62 таблицы | все счётчики = эталон | W-1 |
| DB-T-02 | Повторная установка | повторное применение обоих SQL-файлов | 0 ошибок; REPEAT-01: security-снапшот идентичен | снапшот == | W-1 |
| DB-T-03 | FK | вставка violate по каждой группе | 23503/23514 в соответствии с контрактом | SQLSTATE match | W-1 |
| DB-T-04 | Composite ownership | cross-tenant пары (FK-01…16) | отказ | отказ | W-1 |
| DB-T-05 | Индексы | EXPLAIN claim/reconciliation/квотных запросов | index scan, не seq scan на объёме 10⁵ строк | план использования | W-4 (перед pilot) |
| DB-T-06 | Идемпотентность миграций | повторный запуск каждой TC-xxxx | 0 изменений; пропуск применённых | checksum/журнал | все фазы |
| DB-T-07 | Частичный отказ миграции | kill миграции в середине (data-фаза) | откат батча; повтор довыполняет; состояние консистентно | сверка после повтора | W-3 (первая data-миграция) |
| DB-T-08 | Миграционный журнал | порядок/зависимости | раннер отказывает при нарушении порядка | error до применения | W-1 |

## 3. Security tests (L1 = v1.5.1 группы + L2 = IMPL-SEC)

Базовые группы v1.5.1, обязательные на W-1 и после каждого изменения RLS/грантов: RLS-01…45 (изоляция tenant/workspace, fail closed, cross-DML), OP-01…10, SCOPE-01…11, RLS-NULL-01…04, SPOOF-01…07, ACT-01…18 (TAC: подпись/replay/TTL/привязка), SGR-01…15 (lifecycle+гонка), LR-01…17 (дрейф LOGIN/REPLICATION), SD-01…03, ROLE-01…05, GRANT-01…07, MIGRATION-01…05, REPEAT-01…03. PASS-критерий каждой — строгий expected==actual v1.5.1.

Прикладные (IMPL-SEC):

| ID | Требование | Сценарий | Ожидание | Волна |
|---|---|---|---|---|
| IMPL-SEC-01 | Единственная точка мутаций | попытка `pool.query('UPDATE app.…')` вне tx/workers | lint/CI блокирует; в рантайме — RLS отказ без TAC | W-2 |
| IMPL-SEC-02 | TAC не кэшируется | два запроса одной сессии | разные nonce; повторный establish; clear между | W-2 |
| IMPL-SEC-03 | 42501 не ретраится | establish с битой подписью ×2 | 2 разных nonce в логах; alarm-событие | W-2 |
| IMPL-SEC-04 | Утечка контекста пула | запрос A (tenant A) → release → запрос B (tenant B) на том же соединении | B видит только tenant B (clear отработал) | W-2 |
| IMPL-SEC-05 | Флаги не открывают legacy-запись | AIWS_TX_ENABLED=false после W-10 freeze | запись в legacy невозможна (REVOKE TC-0801) | W-10 |
| IMPL-SEC-06 | Токены публичных маршрутов | перебор pay/rate/widget/hook/avito токенов чужих workspace | 404/401; данные чужого ws недоступны | W-6 |
| IMPL-SEC-07 | Booking-гейт (OAD-09) | спам слотов/подстановка slug | RL; валидация; после решения OAD-09 — секрет/капча | W-6 |
| IMPL-SEC-08 | Операторская консоль | полный SGR-сценарий живым оператором (issue→approve→revoke) | доступ появляется/исчезает; аудит полный | W-3 |

## 4. Transaction tests (L1 = TM/IDEMPOTENCY/OUTBOX/UNX группы v1.5.1 + L2 = IMPL-TX)

Базовые: TM-01…25 (TX-1/TX-2, дедуп, конфликты, конкурентные claim, запрещённые переходы, system-операции), TM-UNKNOWN-01/02, TM-RECOVERY-01/02, TM-FENCE-01, OUTBOX-01/02, IDEMPOTENCY-01/02, UNX-01…10 (TCP fault-injection: after/before/mid-commit, известный rollback, повтор key+hash / key+другой hash, параллельные повторы, lease, рестарт PG).

Прикладные:

| ID | Требование | Сценарий | Ожидание | Волна |
|---|---|---|---|---|
| IMPL-TX-01 | TX-1 регистрация | POST pilot команда | operations registered; ответ после TX-2 commit | W-4 |
| IMPL-TX-02 | TX-2 commit-before-ACK | перехват ответа до commit | клиент не получает 200 до подтверждённого COMMIT | W-4 |
| IMPL-TX-03 | Дубликат idempotency key | повтор ×3 | один эффект; replay receipt; attempt_count не растёт при replay | W-4 |
| IMPL-TX-04 | Тот же key, другой hash | мутация payload | 409; хеш не изменён | W-4 |
| IMPL-TX-05 | Конкурентные запросы (same key) | 10 параллельных | ровно один executing; остальные busy/replay; эффект ×1 | W-4 |
| IMPL-TX-06 | Rollback бизнес-ошибки | validation в шаге 8-10 | статус registered; повтор выполняет | W-4 |
| IMPL-TX-07 | Падение процесса до/во время TX-2 | SIGKILL приложения | durable registered; повтор/resciliation → один эффект | W-4 |
| IMPL-TX-08 | Unknown COMMIT (приложение) | прокси-обрыв COMMIT (инструмент UNX-класса на staging) | 503 retry-same-key; повтор → receipt либо выполнение; ×1 эффект | W-4 |
| IMPL-TX-09 | Reconciliation | искусственные registered старше timeout | failed/resolved по правилам; audit | W-2 |
| IMPL-TX-10 | Reconciliation vs executor | гонка | FOR UPDATE сериализует; двойного эффекта нет (TM-12/13) | W-2 |
| IMPL-TX-11 | Fencing quarantine | quarantine во время TX-2 | post-quarantine записи отклонены; generation+1; recovery_log | W-2 |
| IMPL-TX-12 | Stale worker (claim) | зависший executor после переклейма | условный UPDATE = 0 строк; результат отброшен | W-5 |
| IMPL-TX-13 | Expired lease | lease 30 c истёк | re-claim; attempts++ | W-5 |
| IMPL-TX-14 | Bounded re-arm | failed → повтор клиента | registered → executing; attempt_count < 10 | W-4 |
| IMPL-TX-15 | Committed иммутабелен | UPDATE committed-операции по каждому полю | 23514 (IMM-аналог через приложение) | W-4 |

## 5. Business consistency tests (L2/L4)

| ID | Требование | Сценарий | Ожидание | Волна |
|---|---|---|---|---|
| IMPL-BILL-01…10 | см. `BILLING_AI_USAGE_IMPLEMENTATION.md` §7 | платежный цикл, гонки, повторы, canceled, план | таблица §7 указанного документа | W-8 |
| IMPL-AI-01…08 | см. там же | reserve/settle/gонки/expired/обходы | таблица §7 | W-8 |
| IMPL-OUTBOX-01…09 / IMPL-INBOX-01…08 / IMPL-WRK-01…06 | см. `INBOX_OUTBOX_WORKER_DESIGN.md` §9 | атомарность/retry/dead/stale/lease | таблица §9 | W-5 |
| IMPL-BLOB-01 | GC с «висячими» ссылками (класс dc168b9) | blob без связей + grace period | удалён только по всем NOT EXISTS; связанные живы | W-7 |
| IMPL-BLOB-02 | RESTRICT от таблиц-связей | DELETE blob с активной ссылкой | отказ | W-7 |
| IMPL-BLOB-03 | Атомарная публикация | rollback TX-2 с blob | blob+ссылка отсутствуют | W-7 |
| IMPL-PROJ-01…03 | проекция идемпотентна/rebuild parity/лаг | outbox ×2, rebuild, монитор | без дублей; parity ≥99%; алерт | W-7 |
| IMPL-MIG-01 | Сверка leads | TC-0401: счётчики+SHA-256 до/после | 100% совпадение канонизированных записей | W-4 |
| IMPL-MIG-02…11 | Сверка остальных вертикалей | TC-0402…TC-0411 аналогично | 100%; расхождения — стоп волны | W-6/W-7 |
| IMPL-MIG-12 | Сверка платежей | TC-0501 против выгрузки ЮKassa | 100% succeeded | W-8 |
| IMPL-MIG-13 | Сверка usage | TC-0502 суммы токенов файлы==ledger | 100% | W-8 |
| IMPL-CH-01…06 | виджет/booking/csat/mail/channel ingest/prefs | границы TB-T16…TB-T22 | эффекты ×1 при повторах; идемпотентность | W-6/W-9 |
| IMPL-READ-01…03 | паритет чтения legacy/новое (адаптер `readAdapter`) | одни и те же выборки через снимок и через новые таблицы (pilot-tenant) | идентичные канонизированные ответы | W-4…W-6 (каждая вертикаль) |
| IMPL-STOR-01…03 | изоляция контуров хранения | чтение legacy `workspace_kv` после включения TX; dev-драйверы sqlite/file не затронуты | legacy-чтение байт-в-байт; dev-режимы работают | W-4, W-10 |

## 6. Operational tests (L5)

| ID | Требование | Сценарий | Ожидание | Волна |
|---|---|---|---|---|
| IMPL-OPS-01 | Backup | pg_basebackup + WAL-архив | базовая линия создана; расписание работает | W-0 |
| IMPL-OPS-02 | PITR | восстановление на точку времени T-5 мин | БД на состоянии T; схема цела | W-0, повтор перед фазой 04 |
| IMPL-OPS-03 | Restore | полный restore + прогон L1-матрицы | 264/264 на восстановленной | W-0 |
| IMPL-OPS-04 | Restore-drill регламент | упражнение по runbook | время < RPO/RTO цели (утверждает владелец) | перед каждым production-cutover |
| IMPL-OPS-05 | Failover / рестарт PG | рестарт кластера под нагрузкой | TX-протокол корректно классифицирует; UNX-10-аналог; TAC переestablish | W-2 |
| IMPL-OPS-06 | Рестарт воркеров | kill воркеров под нагрузкой | lease-восстановление; без дублей; глубина очередей возвращается | W-5 |
| IMPL-OPS-07 | Нагрузочный smoke | 500 rps команд, p95 | p95 < 500 мс (цель); 0 FAIL; RLS-планы индексные | перед каждым production-cutover (R-25-impl) |
| IMPL-OPS-08 | Пул соединений | 2 пула, пики, PgBouncer (если введён) | нет утечек; clear-on-return; R-14-impl | W-2 (PgBouncer — OAD-20) |
| IMPL-OPS-09 | Observability | дашборд метрик §8 INBOX_OUTBOX | все метрики собираются; алерты доставляются | W-5 |
| IMPL-OPS-10 | Retention-задания | батчи DELETE по всем классам | без длинных транзакций; bloat в норме | W-6+ |

## 7. Сводная трассировка «волна → обязательные наборы»

| Волна | Обязательные наборы (все PASS = гейт) |
|---|---|
| W-0 | IMPL-OPS-01…03 |
| W-1 | L1-матрица 264 × PG16/17; DB-T-01…04, 08 |
| W-2 | ACT/SPOOF (L1); IMPL-TAC/SEC-01…04; IMPL-TX-09…11; IMPL-OPS-05, 08 |
| W-3 | SGR/RLS (L1); IMPL-ID-01…03; IMPL-SEC-08; DB-T-06/07; IMPL-MIG старт |
| W-4 | TM/IDEMPOTENCY (L1); IMPL-TX-01…08, 14/15; IMPL-MIG-01; e2e leads |
| W-5 | UNX (L1); IMPL-INBOX/OUTBOX/WRK; IMPL-TX-12/13; IMPL-OPS-06, 09 |
| W-6 | e2e всех вертикалей; IMPL-MIG-02…08; IMPL-SEC-06/07; IMPL-CH-* |
| W-7 | IMPL-BLOB-01…03; IMPL-PROJ-01…03; IMPL-MIG-09/10 |
| W-8 | IMPL-BILL-01…10; IMPL-AI-01…08; IMPL-MIG-11/12 |
| W-9 | IMPL-INT-01…02; IMPL-CH-06; IMPL-WRK (полные) |
| W-10 | IMPL-SEC-05; L1 полная; IMPL-OPS-04 (финальная дрель); сверки 30 дней |

**Правило включения волны в production:** все наборы волны PASS на staging (PG 16 и 17 для L1) + e2e зелёные + security review подписан + rollback-план волны проверен (минимум — документальная репетиция, для data-фаз — фактический откат на копии).
