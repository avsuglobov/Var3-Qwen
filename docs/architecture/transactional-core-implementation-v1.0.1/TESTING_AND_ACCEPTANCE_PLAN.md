# TESTING_AND_ACCEPTANCE_PLAN — Var3-Qwen Transactional Core Implementation v1.0.1

**Статус:** план тестирования (редакция v1.0.1: добавлены обязательные группы M/TAC/TM/RB/PROD — §8; исправлены строки волн §7). Тесты этой спецификации НЕ выполнялись (кроме базовой матрицы v1.5.1, выполненной её авторами: 6×264 PASS на PG 16.16/17.12 — артефакты в комплекте v1.5.1). Всё перечисленное ниже — обязательные гейты волн реализации; §8 — план, а не отчёт о выполнении.
**Связанные:** `IMPLEMENTATION_ROADMAP.md` (гейты волн), `TRACEABILITY_MATRIX.md` (трассировка), `ROLLBACK_AND_RECOVERY_PLAN.md`.

Структура: §1 — уровни и окружения; §2 — database-тесты; §3 — security; §4 — transaction; §5 — business consistency; §6 — operational; §7 — трассировка «требование → тест → волна»; §8 — обязательные сценарии корректирующей ревизии v1.0.1 (M/TAC/TM/RB/PROD).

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
| W-2 | ACT/SPOOF (L1); TAC-01…TAC-10; TM-01…TM-12; IMPL-TAC/SEC-01…04; IMPL-TX-09…11; IMPL-OPS-05, 08 |
| W-3 | SGR/RLS (L1); M-01…M-08; IMPL-ID-01…03; IMPL-SEC-08; DB-T-06/07 |
| W-4 | TM/IDEMPOTENCY (L1); IMPL-TX-01…08, 14/15; IMPL-MIG-01; RB-01…RB-04 (репетиция сценариев отката на staging-копии); e2e leads |
| W-5 | UNX (L1); IMPL-INBOX/OUTBOX/WRK; IMPL-TX-12/13; IMPL-OPS-06, 09 |
| W-6 | e2e всех вертикалей; IMPL-MIG-02…08, 11; IMPL-SEC-06/07; IMPL-CH-*; RB-05…RB-08 (дрель восстановления) |
| W-7 | IMPL-BLOB-01…03; IMPL-PROJ-01…03; IMPL-MIG-09/10 |
| W-8 | IMPL-BILL-01…10; IMPL-AI-01…08; IMPL-MIG-12/13; PROD-01/02/08 |
| W-9 | IMPL-INT-01…02; IMPL-CH-06; IMPL-WRK (полные) |
| W-10 | IMPL-SEC-05; L1 полная; IMPL-OPS-04 (финальная дрель); сверки 30 дней |

**Правило включения волны в production:** все наборы волны PASS на staging (PG 16 и 17 для L1) + e2e зелёные + security review подписан + rollback-план волны проверен (минимум — документальная репетиция, для data-фаз — фактический откат на копии).

## 8. Обязательные сценарии корректирующей ревизии v1.0.1 (M/TAC/TM/RB/PROD)

Группы введены ревизией v1.0.1 (P0/P1-исправления). Это ПЛАН тестирования, а не отчёт: ни один сценарий ниже не выполнялся. Формат: ID · предусловия · действия · ожидаемый результат · отрицательный результат (наблюдение = FAIL) · проверяемый объект · PASS/FAIL-критерий · документ. Гейты: M → W-3; TAC/TM → W-2; RB → W-4/W-6 (репетиции); PROD → W-8 (реальные сущности) либо дизайн-сценарии OAD-21.

### 8.1. Migration (M-01…M-08) — гейт W-3, staging-копия production-данных

| ID | Предусловия | Действия | Ожидаемый результат | Отрицательный результат (FAIL) | Объект | PASS/FAIL | Документ |
|---|---|---|---|---|---|---|---|
| M-01 | TC-0201 применена; auth-блок/secrets доступен | выполнить TC-0202; сверить карты и строки | count(users)=count(distinct logins); pass_hash без изменений; map 1:1 | пропущен/лишний пользователь; изменён pass_hash | app.users, migration.legacy_user_map | 100% канонизированных пар совпадают | PMP TC-0202 |
| M-02 | TC-0201/0202 применены | попытка INSERT tenant_memberships с user_id вне legacy_user_map | 23503 (FK); orphan-отчёт; СТОП | строка перенесена либо молча отброшена | app.tenant_memberships | отказ + запись в отчёте | PMP TC-0203 |
| M-03 | TC-0201/0202 применены | попытка INSERT membership с tenant/workspace вне legacy_workspace_map | 23503 (FK); orphan-отчёт; СТОП | перенос с фантомным tenant | app.workspace_memberships (FK) | отказ + отчёт | PMP TC-0203 |
| M-04 | один login в двух источниках | вариант a: pass_hash совпадают; вариант b: различаются | a: одна строка (merge); b: конфликт-отчёт + СТОП, победитель не выбран автоматически | b: «тихое» слияние с произвольным pass_hash | app.users (UK login_lower) | a: 1 строка; b: СТОП с отчётом | PMP TC-0202 |
| M-05 | фаза 02 выполнена | повторный запуск TC-0201…TC-0205 целиком | 0 изменений; идентичные строки пропущены | повтор создаёт дубли/ошибки UK | миграции фазы 02, карты | no-op (журнал: skipped N) | PMP §1.1/§5 |
| M-06 | kill миграции в середине батча | откат батча → повторный запуск | база консистентна; повтор довыполняет; итог = эталон | потерянные/задвоенные строки после повтора | migration.schema_migrations, таблицы фазы | сверка 100% после повтора | PMP §5; DB-T-07 |
| M-07 | legacy workspace_member без user в карте | pre-валидация TC-0203 | orphan-отчёт; строка НЕ перенесена; СТОП до решения владельца | строка перенесена с NULL/фиктивным user | отчёт TC-0203, legacy_workspace_map | 0 молчаливых потерь | PMP TC-0203 |
| M-08 | карта соответствий заполнена | попытка повторной записи карты с другим new_id; попытка двух legacy_ws → один tenant вне карты | UK violation → СТОП | карта перезаписана; соответствие потеряно | migration.legacy_*_map (PK/UK) | отказ; карта неизменна | PMP TC-0201 |

### 8.2. TAC (TAC-01…TAC-10) — гейт W-2, staging (после OAD-04)

| ID | Предусловия | Действия | Ожидаемый результат | Отрицательный результат (FAIL) | Объект | PASS/FAIL | Документ |
|---|---|---|---|---|---|---|---|
| TAC-01 | TC-0301 применена; app_login сессия | SELECT secret FROM app.actor_context_keys под app_login | отказ (нет грантов; deny-all группа J) | секрет прочитан runtime-сессией | actor_context_keys (гранты) | отказ ACT-14/LR-12 | SPEC §4.2; SEC §2.3 |
| TAC-02 | app_login сессия | INSERT/UPDATE actor_context_keys (новый ключ, ротация) из приложения | отказ; провижининг доступен только deploy-принципалу | runtime создал/изменил ключ | actor_context_keys (DML) | отказ | SEC §2.3; MR §2.1 |
| TAC-03 | валидный TAC выпущен | использовать после истечения until | 42501/0 строк (истёкший контекст) | контекст принят | actor_sessions/nonces; ACT-03/04 | отказ | SPEC §4.1/4.3 |
| TAC-04 | TAC с nonce N уже использован | повторный establish с тем же nonce | отказ (одноразовость); security-событие | повторный контекст установлен | actor_context_nonces (PK) | отказ ACT-02 | SPEC §4.3 |
| TAC-05 | сессия пользователя A | TAC с подменённым actor_id (подпись A) | backend отклоняет до БД (несоответствие сессии); при прямой попытке — 42501 | контекст чужого actor установлен | tac/issuer; fn_actor_establish | отказ; алерт | SEC §2.1; MR §3.2 |
| TAC-06 | сессия пользователя A (tenant T1) | TAC с tenant/workspace другой компании (валидная подпись ключом платформы — тестовая инъекция) | establish отклонён (durable membership нет) ИЛИ 0 строк RLS | доступ к чужому tenant/workspace | fn_actor_establish; RLS-политики | 0 строк/отказ | SPEC §4.3; RLS-03/04 |
| TAC-07 | ключ key_id=X retired/не существует | establish с key_id=X | отказ (unknown/retired key) | контекст установлен | actor_context_keys (enabled/retired_at) | отказ ACT-05 | SPEC §4.2 |
| TAC-08 | выполнена ротация (новый key_id, старый не retired) | выпуск и establish токенов обоими key_id в окне дренажа | каждый key_id валидируется независимо; неоднозначности нет | токен старого ключа валиден после retired; нового — невалиден до enabled | actor_context_keys; issuer keyring | детерминизм по key_id | SEC §2.3 |
| TAC-09 | прогон W-2 с реальным секретом | сканирование логов приложения, CI, журнала миграций, дампов на значение секрета | секрет нигде не встречается | секрет найден в любом артефакте | логи/журналы/дампы | 0 вхождений | SEC §2.3; MR §2.4 |
| TAC-10 | ключ max_ttl=120 c | establish с until > now()+120 c | отказ (TTL > max_ttl) | контекст с превышением TTL принят | fn_actor_establish | отказ | SPEC §4.1; MR §2.2 |

### 8.3. Transaction Manager (TM-01…TM-12) — гейты W-2 (юниты)/W-4 (pilot)

| ID | Предусловия | Действия | Ожидаемый результат | Отрицательный результат (FAIL) | Объект | PASS/FAIL | Документ |
|---|---|---|---|---|---|---|---|
| TM-01 | операция registered | claim → домен → commit | registered→executing→committed; attempt_count +1 ровно на claim | attempt_count изменился вне claim; переходы вне whitelist | app.operations (guard) | статусы/счётчик соответствуют | SPEC §5.2/§5.2.1 |
| TM-02 | registered, attempt_count ≥ 10, возраст > retention | reconciliation-проход | registered→failed; attempt_count без изменения; audit | attempt_count изменён; переход без FOR UPDATE | app.operations; audit_events | переход + audit | SPEC §5.3 |
| TM-03 | registered, возраст > command_timeout, без повторов | reconciliation-проход | registered→expired; audit | статус не изменился либо изменился без блокировки | app.operations | переход + audit | SPEC §5.3 |
| TM-04 | операция failed, attempt_count < 10 | повтор клиента (TX-1) | атомарный re-arm failed→registered; attempt_count без изменения | неатомарный re-arm; счётчик изменён | app.operations (guard) | переход атомарен | SPEC §5.2 шаг 3b |
| TM-05 | операция expired, attempt_count < 10 | повтор клиента → claim → commit | expired→registered→executing→committed; эффект ×1 | второй бизнес-эффект; отказ валидного повтора | app.operations + домен | ровно один эффект | SPEC §5.2.1 |
| TM-06 | операция failed/expired | ДВА параллельных запроса с одним key+hash | ровно один получает право (re-arm+claim); второй — busy либо replay | оба выполнили; оба получили executing | operations (строчная блокировка) | один executing | SPEC §5.2.1 пр.5 |
| TM-07 | операция существует (key K, hash H1) | запрос с key K и hash H2 | 409 Conflict; request_hash не изменён | новая операция создана; hash перезаписан | operations (UK) | 409 | SPEC §5.5 |
| TM-08 | операция failed, attempt_count = 10 | повтор клиента с тем же key | 410 (окончательно разрешено); re-arm отклонён | re-arm выполнен; 11-я попытка | operations (guard) | отказ re-arm | SPEC §5.2 шаг 3b |
| TM-09 | операции в разных статусах | попытки запрещённых переходов: registered→committed напрямую; failed→executing; committed→registered; UPDATE attempt_count вне claim | 23514 на каждый | любой запрещённый переход выполнен | fn_guard_operation_transition | все отказы | SPEC §5.2.1 |
| TM-10 | TX-2 выполняется; контрольная строка quarantined (generation+1) | завершение старого worker'а после потери generation | старый worker не завершает операцию (FOR SHARE/claim-условия); post-quarantine записи отклонены | запись с устаревшей generation принята | workspace_control; operations | 0 записей со старой generation | SPEC §5.7 |
| TM-11 | TX-2 на COMMIT; прокси рвёт соединение (UNX-инструмент) | повтор тем же key; независимая проверка | committed→replay ИЛИ registered→выполнение; эффект ×1 | двойной эффект; слепой повтор новым key создал дубль | operations, receipts | один эффект | SPEC §5.4; ROLLBACK §3.1-C |
| TM-12 | операция committed | UPDATE каждого поля committed-строки | 23514 на каждое поле (терминальность) | любое поле committed изменено | fn_guard_committed_operation | все отказы | SPEC §5.2.1 |

### 8.4. Rollback/Recovery (RB-01…RB-08) — репетиции W-4/W-6 на staging-копии

| ID | Предусловия | Действия | Ожидаемый результат | Отрицательный результат (FAIL) | Объект | PASS/FAIL | Документ |
|---|---|---|---|---|---|---|---|
| RB-01 | вертикаль на TX; receipts вертикали = 0; контрольные суммы = backfill | сценарий A: возврат флага + (опционально) откат data-миграции | возврат маршрута безопасен; e2e legacy зелёный; счётчики = backfill | потеря/дубль строк при возврате | флаги; таблицы вертикали | критерий A выполнен + e2e | ROLLBACK §3.1-A |
| RB-02 | вертикаль на TX; receipts > 0 (есть новые записи) | попытка процедуры «простого возврата» | критерий A НЕ выполняется → действует сценарий B; безусловный возврат блокирован процедурой | возврат флага без восстановления → потеря новых данных | receipts; контрольные суммы | возврат выполнен только по B | ROLLBACK §3.1 |
| RB-03 | новые записи в PG (сценарий B) | остановка путей → экспорт → обратное преобразование → импорт в legacy → сверка → возврат | двусторонняя сверка 100%; receipts/audit/outbox/billing сохранены | доменные строки потеряны; receipts удалены | таблицы вертикали; app.operation_receipts и др. | сверка 100% + сохранность | ROLLBACK §3.1-B |
| RB-04 | cutover-окно; обрыв COMMIT | сценарий C: независимое подключение; повтор тем же key | состояние определено (committed→replay / registered→выполнение); эффект ×1 | слепой повтор новым key создал второй эффект | operations/receipts | один эффект | ROLLBACK §3.1-C; SPEC §5.4 |
| RB-05 | нагрузка cutover; PostgreSQL останавливается | ожидание восстановления; повтор запросов | операции остаются registered (durable); после восстановления — reconciliation; потери нет | операции потеряны; требуется ручный разбор > протокола | operations; reconciliation | 0 потерь после восстановления | ROLLBACK §4.3/§4.4 |
| RB-06 | basebackup+WAL доступны | PITR до точки T; generation+1 | схема цела; L1-выборка зелёная; восстановленное состояние отличается барьером | схема повреждена; старые worker'ы пишут в восстановленное состояние | restore; workspace_control | L1 зелёная | ROLLBACK §4.5; IMPL-OPS-02 |
| RB-07 | после restore/отката | reconciliation-проход + сверка карт | receipts↔operations согласованы; карты целы; расхождений 0 | CRITICAL-расхождение без алерта | receipts/operations; legacy_*_map | 0 расхождений | SPEC §5.3; PMP фаза 02 |
| RB-08 | после RB-03/RB-06 | сверка billing/AI: повтор IMPL-MIG-12/13 выборки | ledger без дублей/потерь; сверки воспроизводимы | задвоенные charge; потерянные платежи | ai_usage_ledger; payment_operations | сверка 100% | BILLING §6/§7 |

### 8.5. Product foundation (PROD-01…PROD-08) — W-8 (реальные сущности) / OAD-21 (дизайн-сценарии)

| ID | Предусловия | Действия | Ожидаемый результат | Отрицательный результат (FAIL) | Объект | PASS/FAIL | Документ |
|---|---|---|---|---|---|---|---|
| PROD-01 | TC-0205 (подписки), TC-0204 (каталог) | entitlement-запрос в TX-2 до/после смены тарифа (S-06) | значение = entitlement активной подписки; после S-06 — новой версии | значение из потребления/флагов; устаревшая версия после смены | subscriptions, plan_versions | соответствие активной подписке | SPEC §11.1; BILLING §9 |
| PROD-02 | план P версии V1 опубликован | изменение тарифа → V2; подписка остаётся на V1 до S-06 | versioned-тарифы: подписка не «перепрыгивает» версию молча | подписка изменилась без S-06/audit | plan_versions (UK) | версия подписки управляется только S-06 | SPEC §11.1 |
| PROD-03 | OAD-21 принят (модель модулей) | доступ к модулю вне entitlement | доступ закрыт; audit отказа | модуль доступен без entitlement | модель модулей (будущая) | отказ | SPEC §11.1/§11.4 |
| PROD-04 | модель tenant API keys (OAD-21) | ключ tenant A обращается к workspace tenant B | 404/0 строк; audit | доступ через границы | API-ключи (будущие); RLS | отказ | SPEC §11.3 |
| PROD-05 | модель tenant-конфигураций (OAD-21) | чтение/запись конфигураций двух tenant | изоляция полная (RLS-модель) | утечка конфигурации между tenant | конфигурации (будущие) | изоляция | SPEC §11.2 |
| PROD-06 | manifest модуля версии M требует платформу ≥ X | подключение несовместимой версии | отказ по матрице совместимости; audit | несовместимый модуль подключён | каталог/manifests (будущие) | отказ | SPEC §11.3 |
| PROD-07 | модуль/ключ активны | отзыв (revoke) | доступ закрывается немедленно; audit перехода | доступ сохраняется после отзыва | lifecycle (будущие) | закрыт | SPEC §11.3/§11.4 |
| PROD-08 | реальные сущности контракта | выполнить переходы тариф/подписка + (при OAD-21) ключ/модуль/конфигурация | каждый переход пишет audit_events | переход без audit | audit_events | 100% переходов с audit | SPEC §11.1–11.4 |

**Статус групп:** M/TAC/TM/RB — обязательные гейты соответствующих волн (§7); PROD-01/02/08 выполняются на сущностях контракта в W-8; PROD-03…07 — дизайн-сценарии, выполняются после принятия OAD-21 и появления сущностей (план, не текущая возможность).
