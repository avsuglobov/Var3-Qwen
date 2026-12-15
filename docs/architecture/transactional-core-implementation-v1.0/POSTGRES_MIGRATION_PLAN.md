# POSTGRES_MIGRATION_PLAN — Var3-Qwen Transactional Core Implementation v1.0

**Статус:** проектный документ. Миграции НЕ применялись; применение — только после отдельного разрешения владельца репозитория (MIGRATION_REQUIREMENTS v1.5.1 §1).
**Архитектурная основа:** Transactional Core Physical Design v1.5.1 (`txcore_schema.sql`, `txcore_security.sql` — эталоны, изменению не подлежат).
**База:** main @ `13a13dcdd36749b759a915612a3653843f0005db`; существующая схема — 10 таблиц в `public` (`web/lib/server/storage/pg-migrations.ts:48-172`).

Идентификаторы миграций: `TC-<фаза><порядок>` (TC-0101…TC-0802), 31 миграция. Порядок групп соответствует ТЗ с двумя обоснованными изменениями (см. §1.2).

---

## 1. Стратегия

### 1.1. Принципы
1. **Expand/contract.** Сначала только добавление объектов (фаза 01 — пустые таблицы схемы `app`, не мешают legacy-схеме `public`), затем data-миграции с двойным ЧТЕНИЕМ (новое чтение после сверки; запись всегда в одно место), и только после подтверждённой миграции — contract (фаза 08: архивирование и удаление legacy).
2. **Запрет dual-write.** Ни одна сущность не пишется одновременно в старое и новое хранилище. Каждый write-path переключается атомарно feature-флагом (`AIWS_TX_ROUTES`); старый путь остаётся только для чтения до свки. [PD §19.1]
3. **Schema migration ≠ data backfill.** DDL и перенос данных — всегда разные миграции (TC-01xx vs TC-02xx…TC-07xx).
4. **Идемпотентность миграций.** Каждая миграция безопасна к повторному выполнению (DDL — `IF NOT EXISTS`/`IF EXISTS` где применимо; data — UPSERT/по-ключу перенос с пропуском уже перенесённого; сверка контрольных сумм до и после).
5. **Частичный отказ.** Каждая миграция выполняется в одной транзакции (PostgreSQL транзакционный DDL) либо в явных батчах с журналированием прогресса в `migration.schema_migrations`. Отказ в середине → откат транзакции → база в состоянии «до миграции»; миграция повторяется целиком.
6. **Lock-дисциплина.** Миграционные сессии: `lock_timeout='5s'` + retry-цикл; новые таблицы/индексы — `CREATE ... IF NOT EXISTS` (без блокировок существующего); на живых таблицах — только `CONCURRENTLY`-совместимые операции. Legacy-таблицы `public` НЕ изменяются до фазы 08 (только чтение) — длинных блокировок нет.
7. **Целостность до/после.** Перед backfill и после: счётчики строк по коллекциям/таблицам + SHA-256 контрольные суммы канонизированных записей; расхождение → блокировка перехода волны.
8. **Контрольные точки.** После каждой фазы (01, 02, 03, 04…07, 08) — контрольная точка: полный прогон тестов этапа (см. `TESTING_AND_ACCEPTANCE_PLAN.md`), сверка, бэкап-дрель. Условие остановки — любое расхождение/FAIL.

### 1.2. Группы и порядок (соответствие ТЗ §7)

| Группа ТЗ | Миграции | Комментарий |
|---|---|---|
| 1. Environment и роли | TC-0101, TC-0108 | Роли создаются ПОСЛЕ таблиц (внутри txcore_security.sql: ALTER OWNER требует существующие объекты) — изменение порядка внутри группы обосновано зависимостью ownership-переноса |
| 2. Tenant/Workspace foundation | TC-0102 (DDL), TC-0202 (data) | |
| 3. Trusted Actor Context | TC-0103 (DDL групп B+J), TC-0301 (ключ) | TAC-таблицы создаются вместе с ядром B: `actor_sessions` не имеет FK на tenants, но общий порядок файла-эталона сохранён |
| 4. Membership и permissions | TC-0102 + TC-0202/TC-0203 (data) | Отдельной DDL-миграции не требуется — таблицы группы A |
| 5. Operation ledger | TC-0103 | |
| 6. Transaction Manager | — (уровень приложения); TC-0302 (контекст системных операций) | |
| 7. Audit / Outbox / Inbox | TC-0103 | DDL; наполнение — с W-4/W-5 |
| 8. Tenant-owned business entities | TC-0104 (DDL), TC-0401…TC-0411 (data) | |
| 9. Billing и subscriptions | TC-0105 (DDL), TC-0201 (каталоги), TC-0501/TC-0503 (data) | Каталоги тарифов/интеграций переносятся в фазу 02 (нужны для TC-0203 подписок и entitlement-проверок) |
| 10. AI usage и reservations | TC-0105 (DDL), TC-0502 (data) | |
| 11. Integrations и secrets | TC-0106 (DDL), TC-0601 (data) | |
| 12. Blobs и snapshots | TC-0107 (DDL), TC-0409/TC-0410 (data) | |
| 13. Search projections | TC-0107 (DDL), TC-0701 (первичная сборка) | |
| 14. Worker processing | TC-0302 | Единственная DDL-миграция группы: policy системного контекста (санкционирована PD §5.B/Q-05, гейт OAD-05) |
| 15. Перевод API на TX Core | — (приложение; см. APPLICATION_MIGRATION_MAP) | DB-изменений нет |
| 16. Удаление старых путей записи | TC-0801, TC-0802 | |

**Разрезы схем:** legacy-таблицы остаются в `public` (владелец — сервисный принципал БД), целевая схема — `app` (владелец `aiws_migrator`), журнал миграций — `migration` (TC-0101). Пересечений нет; конфликт имён исключён.

---

## 2. Применение миграций (операционный контракт)

- **Канал:** административный deploy-принципал (суперпользователь `postgres` — документированное исключение LOGIN-контракта v1.5.1 §1c) через раннер миграций; runtime-роли DDL выполнить не могут (MIGRATION-01…05).
- **Раннер:** последовательное применение по списку; каждая запись в `migration.schema_migrations (id, name, checksum, applied_at, applied_by, duration_ms)`; повторный запуск пропускает применённые (по id + checksum; несовпадение checksum → стоп с ошибкой).
- **Фазы 01:** после TC-0108 обязателен прогон матрицы v1.5.1 `run_tests.py` (264 теста, `TX_ONLY` на версию) на чистой копии схемы staging-БД (BASE/RLS/REPEAT-green — приёмка).
- **Бэкап:** перед каждой миграцией фаз 02+ — восстановленный pg_basebackup-стенд или pg_dump-слепок; restore-drill (IMPL-OPS-04) перед фазой 04 и перед TC-0801/0802.
- **Откат:** см. `ROLLBACK_AND_RECOVERY_PLAN.md` §2; краткие планы — в каждой миграции ниже.

---

## 3. Каталог миграций

Формат записи (все поля обязательны по ТЗ): ID · Название · Цель · Зависимости · Объекты · Lock impact · Data impact · Backward compatibility · Rollback · Validation · Acceptance criteria.

### Фаза 01 — Схема-фундамент (expand, без данных)

**TC-0101 «migration-ledger+env»**
- Цель: журнал миграций и верификация окружения.
- Зависимости: —.
- Объекты: schema `migration`; таблица `migration.schema_migrations (id text PK, name, checksum sha256, applied_at, applied_by, duration_ms)`; проверки: PG 16/17, расширение `pgcrypto` доступно, `max_prepared_transactions = 0`, таймауты роли (§3.3 SPEC) — как ALTER ROLE … SET для `aiws_app` (роли могут ещё не существовать — тогда проверки переносятся в TC-0108, что фиксируется в выводе раннера).
- Lock impact: нет (новые объекты).
- Data impact: нет.
- Backward compatibility: полная (приложение не знает о `migration`).
- Rollback: `DROP SCHEMA migration CASCADE`.
- Validation: `SELECT count(*) FROM migration.schema_migrations` = N после N применений.
- Acceptance: журнал создан; проверки окружения пройдены (версия, pgcrypto, prepared=0).

**TC-0102 «schema-A-identity-tenancy»**
- Цель: группа A v1.5.1 — identity/tenancy.
- Зависимости: TC-0101.
- Объекты (дословный срез `txcore_schema.sql`, порядок сохранён): таблицы `users`, `tenants`, `tenant_memberships`, `workspaces`, `workspace_memberships`, `tenant_control`, `workspace_control`, `operator_accounts`, `support_grants`, `analytics_grants`, `recovery_log` + их UK/Check/индексы.
- Lock impact: нет (новые таблицы).
- Data impact: нет.
- Backward compatibility: полная.
- Rollback: DROP таблиц группы A (каскадно по FK).
- Validation: `SELECT count(*) FROM pg_tables WHERE schemaname='app'` ≥ 11; сверка FK/CHECK с эталоном.
- Acceptance: BASE-подгруппа по группе A зелёная (счётчики объектов совпадают с эталоном).

**TC-0103 «schema-BJ-core-tac»**
- Цель: Transactional Core + TAC.
- Зависимости: TC-0102 (FK на tenants/workspaces/users).
- Объекты: `operations`, `operation_receipts`, `transactional_inbox`, `transactional_outbox`, `audit_events`, `actor_context_keys`, `actor_context_nonces`, `actor_sessions`; триггеры `operations_committed_immutable`, `operations_transition_guard`, `receipts_match_operation`, `inbox_operation_scope_guard`, `outbox_operation_scope_guard`; индексы (`operations_reconciliation_idx`, claim-индексы inbox/outbox и др.).
- Lock/Data/Backward/Rollback: аналогично TC-0102 (новые объекты; DROP каскадно).
- Validation: счётчики триггеров/FK группы B+J; `SELECT 1 FROM app.operations LIMIT 0` (RLS ещё не включена — доступ через deploy-принципал).
- Acceptance: TM-подготовка: INSERT операций под migrator-политикой (после TC-0108) проходит матрицу TM-01…07.

**TC-0104 «schema-C-business»** — 19 таблиц группы C (`contacts`, `leads`, `lead_events`, `agents`, `conversations`, `messages`, `tasks`, `calendar_events`, `documents`, `workflows`, `workflow_runs`, `email_messages`, `channel_messages`, `knowledge_sources`, `supply_requests`, `supply_offers`, `notifications`, `notification_recipients`, `workspace_settings`) + триггеры `tasks_assignee_member_guard`, `calendar_assignee_member_guard`, `notification_recipients_member_guard`. Зависимости: TC-0102/0103 (FK-цепочки). Остальное аналогично.

**TC-0105 «schema-D-billing-ai»** — `plans`, `plan_versions`, `subscriptions`, `usage_reservations`, `ai_usage_ledger`, `invoices`, `invoice_status_history`, `payment_operations` + триггеры `usage_reservations_user_guard`, `ai_usage_ledger_user_guard`, `ledger_reservation_scope_guard`. Зависимости: TC-0102…0104. Остальное аналогично.

**TC-0106 «schema-E-integrations»** — `integration_catalog`, `integration_versions`, `tenant_integrations`, `secret_references`, `public_routes`, `integration_cursors`. Зависимости: TC-0102. Остальное аналогично.

**TC-0107 «schema-FG-blobs-projections»** — `blobs`, `message_attachments`, `document_attachments`, `workspace_snapshots`, `snapshot_blob_refs`, `search_documents`, `projection_checkpoints`. Зависимости: TC-0104 (FK на messages/documents). Остальное аналогично.

**TC-0108 «security-layer»**
- Цель: полный контракт безопасности v1.5.1.
- Зависимости: TC-0102…TC-0107 (ownership-перенос требует все таблицы).
- Объекты: применение `txcore_security.sql` целиком, as-is: функциональные роли (6), LOGIN-роли (8, §1c-контракт), `ALTER … OWNER TO aiws_migrator`, GRANT/REVOKE, RLS ENABLE+FORCE на всех 62 таблицах, политики (21 CREATE POLICY: `tenant_workspace_app`, `operator_grant_read/write`, `migrator_full`, `actor_sessions_self`, `users_*` и др.), 22 SD-функции, триггеры `tenant_memberships_guard`, `audit_events_append_only`, `ai_usage_ledger_append_only`, `invoice_status_history_append_only`, `operation_receipts_append_only`.
- Lock impact: краткие ACCESS EXCLUSIVE на каждую таблицу при ENABLE/OWNER — таблицы ПУСТЫЕ и не используются приложением (legacy работает в `public`); допустимо без обслуживания.
- Data impact: нет (кроме создания ролей).
- Backward compatibility: полная (legacy-пути не затронуты).
- Rollback: DROP ROLES (каскадно владения) + `DROP POLICY`/`DROP TRIGGER` — на практике: восстановление pg_dump-слепка фазы 01 (рекомендуемый путь: миграция TC-0108 обратима только слепком).
- Validation: полный прогон `run_tests.py` v1.5.1 на целевой БД (TX_ONLY, 264/264); REPEAT-01…03 (повторное применение — 0 drift).
- Acceptance: 264/264 PASS; security-снапшот детерминирован; LR-контракт LOGIN-ролей подтверждён; пароли LOGIN-ролей установлены администратором БД (MIGRATION_REQUIREMENTS §2b.2).

### Фаза 02 — Tenancy/Identity и каталоги (data)

**TC-0201 «catalog-seed»**
- Цель: платформенные справочники: тарифы и интеграции.
- Зависимости: TC-0105, TC-0106, TC-0108.
- Объекты: `plans`, `plan_versions` (entitlements jsonb — содержимое тарифов утверждает владелец, OAD-03; seed-набор [NEW]: free/pro по текущим PLAN_LIMITS `web/lib/server/billing/usage.ts:124-127` как начальная точка), `integration_catalog`, `integration_versions` (по `web/lib/integrations/managed.ts`: amoCRM, Bitrix24, Telegram, VK, Avito, Wazzup24, Green-API, Salebot, Email, CalDAV — версия 1, scopes).
- Lock/Data: INSERT под `migrator_full`; объём — десятки строк.
- Backward compatibility: полная (приложение не читает каталоги до W-8/W-9).
- Rollback: DELETE вставленных строк по ключам (или слепок).
- Validation: UK-уникальность; entitlements соответствуют утверждённому владельцем набору.
- Acceptance: каталоги заполнены и сверенны с утверждённым перечнем.

**TC-0202 «tenancy-backfill»** (гейт: OAD-01/Q-01 — Blocker)
- Цель: перенос реестра в модель Tenant/Workspace.
- Зависимости: TC-0108, TC-0201 (для entitlement-проверок), решение OAD-01.
- Объекты: `tenants`, `tenant_control`, `workspaces` (+`UNIQUE (id, tenant_id)` цели), `workspace_control`, `tenant_memberships`, `workspace_memberships`; источник — `public.workspaces`, `public.workspace_members`, kv-ключи `aiws-ws:*`/`aiws-wsm:*` (для file/sqlite-инсталляций), auth-блок secrets (глобальные роли).
- Отображение (рекомендация Q-01, вариант compat-tenant): каждый существующий workspace → отдельный tenant (slug = ws slug, name = ws name) + workspace с тем же человекочитаемым именем; `workspace_members.user_id` → `users` (или map на созданных в TC-0203); роли admin/manager/viewer → обеих membership-таблиц; `tenant_control`/`workspace_control` generation=1 status='active'. Default-workspace → tenant `compat-default` [если OAD-01 утвердит compat-вариант].
- Lock: чтение legacy (SHARE), запись в новые таблицы — нет contention.
- Data impact: N tenants, N workspaces, M memberships; idempotent: повтор — UPSERT по slug/(id,tenant_id), пропорционально меняющиеся строки отсутствуют.
- Backward compatibility: полная — legacy-реестр остаётся источником для текущего кода до волны W-3 cutover.
- Rollback: DELETE созданных tenants каскадно (или слепок фазы 02).
- Validation: счётчики: tenants = кол-во workspace реестра; memberships = кол-во workspace_members; контрольные суммы (name, slug, role) по каждой строке.
- Acceptance: сверка 100% строк; воркспейсы доступны в новом контуре (чтение через RLS-тестовые сессии).

**TC-0203 «identity-backfill»** (гейт: OAD-02/Q-02 — Blocker)
- Цель: учётные записи и связь сессий.
- Зависимости: TC-0202.
- Объекты: `users` (login, login_lower generated, pass_hash, pass_salt, status; totp_enabled); ТOTP-секреты и backup-коды остаются в существующем vault до решения OAD-06/Q-12 (в `users` контракта нет колонок для них — расширение контракта не производится). Сессии: по OAD-02 — либо таблица (расширение контракта — отдельное решение), либо сохранение текущего cookie-механизма на переходный период [NEW рекомендация: текущие cookie-сессии сохраняются, но проверка членства переносится в БД при каждом запросе через TAC].
- Lock/Data: INSERT/UPSERT `users` по `users_login_lower_uk`; маппинг user_id legacy → uuid фиксируется в backfill-таблице `migration.legacy_user_map (legacy_id, new_id)` для последующих backfill-фаз.
- Backward compatibility: полная (auth-блок secrets остаётся источником до W-3 cutover).
- Rollback: DELETE users + map.
- Validation: счётчик users = счётчику auth.users; pass_hash переносится без изменений (совместимость проверки пароля).
- Acceptance: логин всеми существующими пользователями на staging работает против БД; членства соответствуют TC-0202.

### Фаза 03 — Включение ядра

**TC-0301 «tac-key-provisioning»**
- Цель: ключ TAC для staging/production.
- Зависимости: TC-0108.
- Объекты: `app.actor_context_keys` — INSERT `(key_id='tac-<yyyymm>-1', secret=<32 байта из KMS/openssl rand>, max_ttl_seconds=120, enabled=true)`; secret в журнал/логи не попадает.
- Lock/Data: одна строка.
- Backward compatibility: полная.
- Rollback: `UPDATE actor_context_keys SET retired_at=now() WHERE key_id=…` (nonce-история сохраняется).
- Validation: `fn_actor_establish` с тестовым токеном — успех; без токена — 0 строк (RLS-01).
- Acceptance: ACT-01…05 зелёные на целевой БД; секрет хранится только в KMS/secret-источнике backend.

**TC-0302 «system-operations-context»** (гейт: OAD-05/Q-05 — Important; волна W-5)
- Цель: policy доступа `aiws_app` к системным операциям (tenant IS NULL).
- Зависимости: TC-0108; решение OAD-05 (форма: GUC `app.system_op` по PD §5.B или выделенная роль `aiws_worker` — выбор фиксирует состав миграции).
- Объекты: `CREATE POLICY operations_system_app ON app.operations FOR SELECT TO aiws_app USING (tenant_id IS NULL AND current_setting('app.system_op', true)='1')` (вариант A, PD §5.B) ЛИБО роль `aiws_worker` + членство + политики (вариант B) — по решению; дополнение LR-матрицы.
- Lock: краткий ACCESS EXCLUSIVE на `operations` (таблица в production ещё не используется для клиентских операций на момент W-5; воркеры переходят позже).
- Backward compatibility: полная для клиентских путей.
- Rollback: DROP POLICY / DROP ROLE (по варианту).
- Validation: системная TX-2 под контекстом проходит; клиентские строки системой не видны; RLS-матрица дополнена тестом.
- Acceptance: обновлённая матрица v1.5.1 + новый тест зелёные; security review подписан.

### Фаза 04 — Бизнес-данные (backfill по вертикалям; общий паттерн)

Общий контракт фазы: источник — JSON-снимки `workspace_kv` (ключ `aiws-db-v2` + `@@ws:<id>`) + blobs-хранилище; перенос — `migrator_full` батчами ≤ 10 000 строк на транзакцию, идемпотентно (UPSERT по PK/UK, пропуск идентичных по контрольной сумме); legacy остаётся read-only-источником для чтения до cutover волны; после каждой вертикали — сверка (счётчик + SHA-256 канонизированных записей) и e2e-прогон на staging.

| ID | Название | Источник → Цель | Специфика | Зависимости |
|---|---|---|---|---|
| TC-0401 | leads-backfill | snapshot LEADS → `leads` (+ `lead_events` из `events[]`) | external_id → UK импорта `(workspace_id, channel, data->>'external_id')`; value → numeric(12,2); pipeline/stage-маппинг утверждает владелец | TC-0202/0203 |
| TC-0402 | contacts-backfill | контакты лидов/диалогов → `contacts` | дедуп по UK `(workspace_id, lower(email))`/`(workspace_id, phone)`; CHECK «хотя бы один идентификатор» — строки без контактов отбрасываются в отчёт расхождений | TC-0401 |
| TC-0403 | conversations-backfill | snapshot CONVERSATIONS → `conversations` + `messages` | messages[] распаковка; UK `(workspace_id, channel, external_id)`; direction/author mapping | TC-0401 |
| TC-0404 | tasks-calendar-docs | TASKS/CALENDAR_EVENTS/DOCUMENTS → `tasks`/`calendar_events`/`documents` | documents_number_uk; assignee → users map (TC-0203) | TC-0203 |
| TC-0405 | agents-knowledge-workflows | AGENTS/KNOWLEDGE_SOURCES/WORKFLOWS → `agents`/`knowledge_sources`/`workflows` (+ `workflow_runs` из `.data/integration-runs.json` по принадлежности) | UK (workspace_id, name); instruction ≤ 5000 | TC-0203 |
| TC-0406 | notifications-backfill | NOTIFICATIONS → `notifications` + `notification_recipients` | recipients — по текущей видимости (всем ролям → все активные члены workspace на момент миграции) | TC-0203 |
| TC-0407 | settings-backfill | COMPANY_PROFILE + ONBOARDING → `workspace_settings` | profile — колонки; ONBOARDING — jsonb (Q-11 переходно) | TC-0202 |
| TC-0408 | supply-backfill | SUPPLY_REQUESTS/SUPPLY_OFFERS → `supply_requests`/`supply_offers` | FK offers→requests составной | TC-0401 |
| TC-0409 | blobs-backfill | blobs-хранилище драйвера + вложения DOCUMENTS → `blobs` + `message_attachments` + `document_attachments` | sha256 → UK (workspace_id, sha256); base64 вложения документов выносятся в blobs; ссылки диалогов — таблицы-связи; `gc_after = now()+7d` | TC-0403/0404 |
| TC-0410 | legacy-snapshots-import | workspace_kv снимки → `workspace_snapshots` + `snapshot_blob_refs` | read-only копия для сверки и отката; запись запрещена после импорта (флаг волны W-10) | TC-0409 |
| TC-0411 | email-channel-backfill | EMAILS → `email_messages`; TG_MESSAGES → `channel_messages` (channel='telegram') | UK (workspace_id, account_id, message_id) / (workspace_id, channel, account_id, external_chat_id, external_message_id); body ≤ 100 000 | TC-0203 |

Для каждой: Lock — нет contention (чтение legacy, запись в новые); Backward compatibility — полная; Rollback — DELETE по вертикали (или слепок фазы); Validation/Acceptance — сверка счётчиков и контрольных сумм 100%, e2e вертикали зелёный.

### Фаза 05 — Billing/AI (data)

| ID | Название | Источник → Цель | Специфика |
|---|---|---|---|
| TC-0501 | invoices-backfill | snapshot INVOICES → `invoices` + `invoice_status_history` (history[] → строки) | UK number/pay_token; status CHECK (`paid ⟺ paid_at`); payPaymentId → provider_payment_id |
| TC-0502 | ai-usage-backfill | `.data/ai-usage/<ws>*.json` → `ai_usage_ledger` (агрегаты дня как charge-строки, ai_operation_id синтетический `legacy-<ws>-<date>`) | append-only; период — от даты включения (перезалив с периода старта, PD §19.2); UK синтетических ключей защищает от дублей |
| TC-0503 | subscriptions-init | для каждого tenant — `subscriptions` (active, plan_version=free из TC-0201) | partial UK — одна активная на tenant |

Общие атрибуты аналогичны фазе 04. Приёмка TC-0501: сверка с провайдером (выгрузка платежей ЮKassa за период) — 100% совпадение succeeded; TC-0502: сумма токенов по файлам = сумма ledger.

### Фаза 06 — Интеграции (data)

**TC-0601 «integrations-secrets-backfill»**
- Цель: подключения и ссылки на секреты.
- Зависимости: TC-0201 (каталог), TC-0202 (tenants), TC-0108.
- Объекты: `tenant_integrations` (enabled/disabled по текущим блокам), `secret_references` (external_ref = указатель на запись в существующем AES-256-GCM vault; plaintext НЕ переносится и не создаётся), `integration_cursors` (mail UID, telegram offset из secrets-блоков), `public_routes` (из kv `aiws-route:*`).
- Data impact: N подключений; cursors переносятся с offset/UID как есть (окно дедупа после переключения — inbox UK).
- Rollback: DELETE по ключам.
- Acceptance: каждое активное подключение имеет catalog-версию и secret_reference; cursors равны текущим; вебхуки резолвятся через `public_routes`.

### Фаза 07 — Проекции

**TC-0701 «search-initial-build»**
- Цель: первичная сборка `search_documents` из новых таблиц + `projection_checkpoints`.
- Зависимости: TC-0401…TC-0411 (все вертикали).
- Объекты: `search_documents` (UPSERT по (workspace_id, doc_key)), `projection_checkpoints` (projection_name='search_v1', scope per-workspace).
- Data: полный rebuild (паттерн replaceAll сохранён как процедура rebuild); идемпотентен.
- Rollback: DELETE/TRUNCATE search_documents + checkpoints (проекция производная).
- Acceptance: полнота поиска = parity с legacy-индексом на staging (сравнение выдачи по фиксированному набору запросов ≥ 99%); rebuild-процедура воспроизводима.

### Фаза 08 — Contract (удаление legacy; необратимая фаза)

**TC-0801 «legacy-readonly-freeze»**
- Цель: гарантированное прекращение записи в legacy после 30 дней стабильной работы (PD §19.3 шаг 9).
- Зависимости: все волны W-1…W-9 приняты; 30 дней без legacy-чтений в метриках; backup-drill выполнен.
- Объекты: `REVOKE` на запись legacy-таблиц у сервисного принципала БД (приложение уже не пишет — ревок как барьер); журнал миграций фиксирует дату freeze.
- Rollback: повторная выдача грантов (только по решению владельца).
- Acceptance: мониторинг подтверждает 0 write-запросов к `public.workspace_kv|blobs|search_docs|workspaces|workspace_members` за 30 дней.

**TC-0802 «legacy-drop»**
- Цель: удаление legacy-таблиц.
- Зависимости: TC-0801 + отдельное разрешение владельца; полный pg_basebackup перед выполнением.
- Объекты: `DROP TABLE public.workspace_kv, public.blobs, public.search_docs, public.conversations, public.messages, public.leads, public.events, public.workspaces, public.workspace_members, public.pg_schema_meta` + `DROP TABLE app.workspace_snapshots, app.snapshot_blob_refs` (legacy-снимки; PD §16.3 — удаляются на шаге 9).
- Lock: ACCESS EXCLUSIVE (окно обслуживания).
- Data impact: необратимо; до выполнения — экспорт в архив (pg_dump таблиц) в external storage.
- Rollback: восстановление из архива (только данные, не путь записи).
- Acceptance: схема `public` не содержит legacy-таблиц; `app` — полна; полный прогон матрицы v1.5.1 + IMPL-набора зелёный.

---

## 4. Сводная таблица зависимостей

```text
TC-0101 → TC-0102 → TC-0103 → TC-0104 → TC-0105 → TC-0106 → TC-0107 → TC-0108
                                                    │ (после 0108: 264-тест матрица обязательна)
TC-0108 → TC-0201 → TC-0202 [OAD-01] → TC-0203 [OAD-02] → TC-0301
TC-0108 → TC-0302 [OAD-05]
TC-0203 → TC-0401 → {TC-0402, TC-0403} → TC-0404 → TC-0405 → TC-0406 → TC-0407 → TC-0408 → TC-0409 → TC-0410 → TC-0411
TC-0203 → TC-0501;  TC-0409 → TC-0502*;  TC-0201+TC-0202 → TC-0503
TC-0201+TC-0202 → TC-0601
TC-0411 (все вертикали) → TC-0701
все фазы → TC-0801 → TC-0802
```
*TC-0502 зависит от завершения вертикалей только для завершённости периода; технически достаточно TC-0203.

## 5. Повторное выполнение и частичные отказы (сводка)

- Все DDL-миграции фазы 01 — транзакция целиком (PostgreSQL DDL транзакционен): отказ = полный откат, повтор безопасен.
- Data-миграции — батчи с UPSERT/пропуском по контрольной сумме: повтор довыполняет только недостающее; прогресс фиксируется в `migration.schema_migrations` (applied_at, checksum скрипта).
- Порядок применения строгий (раннер проверяет зависимости по списку); пропуск миграции — ошибка раннера.
- Любой FAIL тестов после миграции — стоп-условие волны (`IMPLEMENTATION_ROADMAP.md`), откат по `ROLLBACK_AND_RECOVERY_PLAN.md`.

## 6. Чего этот план НЕ делает (честно)

- Не изменяет SQL-контракты v1.5.1: все DDL — дословные срезы эталонных файлов; единственное расширение — TC-0302 (санкционировано PD §5.B/Q-05) и журнал `migration` (вне схемы `app`).
- Не выполнялся на реальных данных: контрольные суммы и правила маппинга спроектированы, но их фактические значения будут зафиксированы на staging при выполнении IMPL-MIG-тестов.
- Не содержит миграций CI/CD, кода приложения и production-применения — это отдельные артефакты волн.
