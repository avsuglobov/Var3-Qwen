# POSTGRES_MIGRATION_PLAN — Var3-Qwen Transactional Core Implementation v1.0.1

**Статус:** проектный документ (редакция v1.0.1 — исправлен порядок фазы 02 (P0-1), добавлена условная TC-0109 (P1-7), subscriptions-init перенесена в фазу 02; см. `CORRECTION_CHANGELOG.md`). Миграции НЕ применялись; применение — только после отдельного разрешения владельца репозитория (MIGRATION_REQUIREMENTS v1.5.1 §1).
**Архитектурная основа:** Transactional Core Physical Design v1.5.1 (`txcore_schema.sql`, `txcore_security.sql` — эталоны, изменению не подлежат).
**База:** main @ `13a13dcdd36749b759a915612a3653843f0005db`; существующая схема — 10 таблиц в `public` (`web/lib/server/storage/pg-migrations.ts:48-172`).

Идентификаторы миграций: `TC-<фаза><порядок>` (TC-0101…TC-0802), 32 миграции базового плана + 1 условная (TC-0109, только по решению OAD-18; счёт: фаза 01 — 8, 02 — 5, 03 — 2, 04 — 11, 05 — 2, 06 — 1, 07 — 1, 08 — 2). Порядок групп соответствует ТЗ с обоснованными изменениями (см. §1.2). Нумерация фазы 02 изменена v1.0.1 (P0-1): TC-0201 tenancy → TC-0202 users → TC-0203 memberships → TC-0204 каталоги (бывш. TC-0201) → TC-0205 подписки (бывш. TC-0503).

---

## 1. Стратегия

### 1.1. Принципы
1. **Expand/contract.** Сначала только добавление объектов (фаза 01 — пустые таблицы схемы `app`, не мешают legacy-схеме `public`), затем data-миграции с двойным ЧТЕНИЕМ (новое чтение после сверки; запись всегда в одно место), и только после подтверждённой миграции — contract (фаза 08: архивирование и удаление legacy).
2. **Запрет dual-write.** Ни одна сущность не пишется одновременно в старое и новое хранилище. Каждый write-path переключается атомарно feature-флагом (`AIWS_TX_ROUTES`); старый путь остаётся только для чтения до сверки. [PD §19.1]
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
| 2. Tenant/Workspace foundation | TC-0102 (DDL), TC-0201 (data: tenants/workspaces/контрольные строки/карты; БЕЗ memberships) | порядок внутри группы v1.0.1 (P0-1): tenancy → users → memberships |
| 3. Trusted Actor Context | TC-0103 (DDL групп B+J), TC-0301 (ключ) | TAC-таблицы создаются вместе с ядром B: `actor_sessions` не имеет FK на tenants, но общий порядок файла-эталона сохранён |
| 4. Membership и permissions | TC-0102 (DDL) + TC-0203 (data: memberships) | Отдельной DDL-миграции не требуется — таблицы группы A; memberships переносятся ТОЛЬКО после TC-0202/users (FK на users; P0-1) |
| 5. Operation ledger | TC-0103 | |
| 6. Transaction Manager | — (уровень приложения); TC-0302 (контекст системных операций) | |
| 7. Audit / Outbox / Inbox | TC-0103 | DDL; наполнение — с W-4/W-5 |
| 8. Tenant-owned business entities | TC-0104 (DDL), TC-0401…TC-0411 (data) | |
| 9. Billing и subscriptions | TC-0105 (DDL), TC-0204 (каталоги), TC-0205 (подписки-init), TC-0501/TC-0502 (data) | Каталоги и подписки-init — фаза 02/W-3 (entitlement-проверки операций W-3); invoices/usage — фаза 05 |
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


**TC-0109 «append-only-extension» — УСЛОВНАЯ миграция (в базовый план НЕ входит; P1-7)**
- Цель: append-only триггеры для `recovery_log` и `lead_events` (Q-04/OAD-18; вариант A v1.0.1 — решение остаётся ОТКРЫТЫМ).
- Зависимости: TC-0108 + утверждение OAD-18 владельцем. Жёсткий дедлайн применения при утверждении: до TC-0401 (первая запись в `lead_events`).
- Объекты (по образцу `audit_events_append_only`): BEFORE UPDATE OR DELETE → EXCEPTION 23514 на `app.recovery_log` и `app.lead_events`; при необходимости — REVOKE UPDATE, DELETE ON app.lead_events FROM aiws_app (для `recovery_log` GRANT-защита уже есть: `txcore_security.sql:1058`).
- Обязательные сопровождающие: повторный прогон REPEAT-01…03; расширение матрицы негативными тестами (UPDATE/DELETE → 23514 из runtime-сессий для обеих таблиц); security review; запись в журнал миграций.
- До утверждения OAD-18 никакой документ комплекта не считает эти таблицы append-only (фактическая защита: `recovery_log` — GRANT; `lead_events` — только RLS).

### Фаза 02 — Tenancy → Users → Memberships → Каталоги → Подписки (data; волна W-3)

Порядок фазы исправлен v1.0.1 (P0-1): в v1.0 memberships переносились (TC-0202) ДО создания users (TC-0203), от которого зависели (FK `tenant_memberships.user_id`/`workspace_memberships.user_id` → users), — циклическая зависимость. Новый порядок строго линеен и ацикличен. Каждая миграция содержит предусловия (Pre) и постусловия (Post/Acceptance), правила повторного запуска и reconciliation ID.

**TC-0201 «tenancy-backfill»** (гейт: OAD-01/Q-01 — Blocker)
- Цель: перенос реестра в модель Tenant/Workspace БЕЗ memberships (memberships переносит TC-0203).
- Зависимости: TC-0108 (схема + security); решение OAD-01 (утверждённая карта workspace→tenant, судьба default-workspace, правила конфликтов, правило имён compat-tenants — SPEC §7.2).
- Pre: 264-матрица зелёная на целевой БД; карта соответствия утверждена владельцем (OAD-01); слепок фазы 01 заархивирован.
- Объекты: `tenants`, `tenant_control`, `workspaces` (+ `UNIQUE (id, tenant_id)` цели), `workspace_control` (generation=1, status='active'); карты соответствий `migration.legacy_workspace_map (legacy_ws_id PK, tenant_id, workspace_id, is_compat, mapped_at)` и `migration.legacy_tenant_map (legacy_key PK, tenant_id, tenant_kind)`; источники — `public.workspaces`, kv-ключи `aiws-ws:*` (file/sqlite-инсталляции), утверждённая карта OAD-01. Memberships НЕ создаются.
- Отображение: строго по утверждённой карте (SPEC §7.2): несколько workspace одной компании → один Tenant; неоднозначные/default → compat-tenant (`is_compat=true`); slug/name из карты; контрольные строки generation=1.
- Lock: чтение legacy (SHARE), запись в новые таблицы — contention нет.
- Data impact: N tenants + N workspaces + контрольные строки 1:1 + карты; идемпотентно: повтор — UPSERT по slug / (id, tenant_id) и PK карт; идентичные по контрольной сумме строки пропускаются.
- Повторный запуск после частичного сбоя: транзакция целиком либо батчи с журналом прогресса; повтор довыполняет только недостающее (по картам).
- Reconciliation ID: count(legacy workspaces) = count(legacy_workspace_map); SHA-256 канонизированных (legacy_ws_id, tenant_id, workspace_id, is_compat) совпадает с эталоном прогона; PK карт исключают дубли соответствий.
- Backward compatibility: полная — legacy-реестр остаётся источником для текущего кода до W-3 cutover.
- Rollback: DELETE созданных tenants каскадно + очистка карт (или слепок фазы 02).
- Validation: счётчики tenants/workspaces = карте; контрольные строки 1:1; контрольные суммы (name, slug).
- Post/Acceptance: 100% legacy-workspaces имеют карту; воркспейсы читаются в новом контуре (RLS-тестовые сессии); memberships отсутствуют (count=0) — переносятся TC-0203.

**TC-0202 «users-backfill»** (гейт: OAD-02/Q-02 — Blocker)
- Цель: глобальные учётные записи `users`.
- Зависимости: TC-0108; TC-0201 (порядок фазы линеен); решение OAD-02 (сессии).
- Pre: TC-0201 применена и сверена; слепок после TC-0201 создан.
- Объекты: `users` (login, login_lower generated, pass_hash, pass_salt, email, display_name, status, totp_enabled); карта `migration.legacy_user_map (legacy_id PK, new_id uuid UNIQUE)`; источники — auth-блок secrets (users, apiKeys), `public.workspace_members` (логины участников для file/sqlite-инсталляций). TOTP-секреты и backup-коды остаются в существующем vault до OAD-06/Q-12 (колонок в контракте нет; расширение контракта не производится).
- Дубликаты и конфликты: дедупликация по `users_login_lower_uk` (структурная); «один login из нескольких источников»: совпадающий pass_hash → одна строка (merge); расхождение pass_hash → запись в отчёт расхождений и СТОП миграции до ручного решения (победитель автоматически НЕ выбирается).
- Lock/Data: INSERT/UPSERT по `users_login_lower_uk`; идемпотентно (повтор — пропуск идентичных по контрольной сумме).
- Повторный запуск: батчи + журнал; повтор довыполняет только недостающее.
- Reconciliation ID: count(users новых) = count(distinct logins источников); count(legacy_user_map) = count(users); SHA-256 канонизированных (legacy_id, new_id).
- Backward compatibility: полная (auth-блок secrets остаётся источником до W-3 cutover).
- Rollback: DELETE users + карта (или слепок).
- Validation: pass_hash переносится без изменений (совместимость проверки пароля); UK не нарушен.
- Post/Acceptance: логин всеми существующими пользователями на staging работает против БД; отчёт конфликтов пуст либо каждый конфликт закрыт решением владельца.

**TC-0203 «memberships-backfill»** (гейты: OAD-01 (правила ролей), OAD-02)
- Цель: `tenant_memberships` и `workspace_memberships`, связывающие УЖЕ существующие users, tenants, workspaces.
- Зависимости: TC-0201 (tenants/workspaces), TC-0202 (users). Порядок внутри: сначала tenant_memberships, затем workspace_memberships (FK `ws_members_tenant_member_fk (tenant_id, user_id)` → tenant_memberships).
- Pre: TC-0201 + TC-0202 применены; карты валидны (контрольные суммы сверены).
- Объекты: `tenant_memberships (tenant_id, user_id, role, status='active')`, `workspace_memberships (workspace_id, tenant_id, user_id, role, status='active')`; источники — `public.workspace_members`, kv `aiws-wsm:*`, глобальные роли auth-блока.
- Отображение ролей: workspace-роль admin/manager/viewer → `workspace_memberships.role` (admin/manager/viewer); tenant-уровень: admin → `tenant_admin`, manager → `manager`, viewer → `viewer`; глобальные админы auth-блока → `tenant_admin` своего tenant'а. Статус — 'active' (legacy не различает invited/suspended).
- Lock/Data: INSERT по PK (tenant_id, user_id)/(workspace_id, user_id); идемпотентно (повтор — UPSERT, идентичные пропускаются).
- Повторный запуск: батчи + журнал; повтор довыполняет только недостающее.
- Reconciliation ID: count(workspace_members legacy) = count(workspace_memberships новых); SHA-256 канонизированных (legacy_ws, legacy_user, role); состав участников каждого tenant совпадает с картой.
- Проверки отсутствующих/осиротевших записей (orphan) (pre-валидация, отдельная read-only транзакция ДО переноса): (а) membership с user, отсутствующим в `legacy_user_map` → orphan-отчёт + СТОП; (б) membership с tenant/workspace, отсутствующим в `legacy_workspace_map` → orphan-отчёт + СТОП; (в) workspace, принадлежащий иному tenant, чем в карте → нарушение соответствия + СТОП. Orphan-записи не переносятся и не отбрасываются молча — только отчёт + решение владельца.
- Backward compatibility: полная.
- Rollback: DELETE memberships по картам (или слепок).
- Validation: FK не нарушены; роли в допустимых enum; для каждой workspace_memberships существует tenant_memberships той же пары (tenant_id, user_id).
- Post/Acceptance: membership-матрица = legacy-матрице (сверка 100%); cross-tenant RLS-тесты зелёные; orphan-отчёт пуст либо разобран.

**TC-0204 «catalog-seed»** (гейт содержимого: OAD-03; бывшая TC-0201 v1.0 — перенумерована при исправлении P0-1)
- Цель: платформенные справочники: тарифы и интеграции.
- Зависимости: TC-0105, TC-0106, TC-0108; содержимое тарифов утверждает владелец (OAD-03).
- Объекты: `plans`, `plan_versions` (entitlements jsonb; seed-набор [NEW]: free/pro по текущим PLAN_LIMITS `web/lib/server/billing/usage.ts:124-127` как начальная точка), `integration_catalog`, `integration_versions` (по `web/lib/integrations/managed.ts`: amoCRM, Bitrix24, Telegram, VK, Avito, Wazzup24, Green-API, Salebot, Email, CalDAV — версия 1, scopes).
- Lock/Data: INSERT под `migrator_full`; десятки строк; идемпотентно (UPSERT по UK).
- Backward compatibility: полная (каталоги не читаются приложением до W-8/W-9; entitlement-проверки включаются с cutover операций W-3).
- Rollback: DELETE вставленных строк по ключам (или слепок).
- Validation: UK-уникальность; entitlements соответствуют утверждённому набору.
- Post/Acceptance: каталоги заполнены и сверены с утверждённым перечнем (OAD-03).

**TC-0205 «subscriptions-init»** (бывшая TC-0503 v1.0; перенесена в фазу 02 — следствие анализа зависимостей P0-1)
- Цель: базовая active-подписка (plan_version=free из TC-0204) для КАЖДОГО tenant из TC-0201.
- Обоснование переноса: операции волны W-3 (`tenants.workspaces.create` S-11 — лимит `workspaces.max`; `identity.member.invite` S-09 — лимит `users.active.max`) выполняют entitlement-проверки по активной подписке; без подписок проверки закрываются fail-closed и cutover W-3 невозможен.
- Зависимости: TC-0201 (tenants), TC-0204 (каталог).
- Объекты: `subscriptions` (status='active'; partial UK — одна активная на tenant).
- Lock/Data: INSERT по (tenant_id, plan_version); идемпотентно (tenant'ы с активной подпиской пропускаются).
- Повторный запуск: довыполняет только tenant'ы без подписки.
- Reconciliation: count(subscriptions active) = count(tenants из TC-0201).
- Backward compatibility: полная.
- Rollback: DELETE созданных подписок (или слепок).
- Validation: partial UK не нарушен; CHECK периодов корректен.
- Post/Acceptance: каждый tenant имеет ровно одну активную подписку free; entitlement-запрос в TX-2 возвращает значения free-плана.

**Отрицательные сценарии фазы 02 (обязательные тесты M-01…M-08 — `TESTING_AND_ACCEPTANCE_PLAN.md` §8):** membership с отсутствующим user → 23503 (FK) + orphan-отчёт + СТОП; membership с отсутствующим tenant → 23503 + СТОП; workspace, принадлежащий другому tenant → СТОП pre-валидации; повторная миграция одной записи → no-op (UPSERT, контрольная сумма совпадает); конфликт старого и нового ID (два legacy_id → один new_id вне UK карт) → нарушение UK → СТОП; частичный сбой → откат батча → повтор довыполняет; конфликт login с разными pass_hash → отчёт + СТОП; подписка без tenant → 23503.

### Фаза 03 — Включение ядра

**TC-0301 «tac-key-provisioning»** (гейт: OAD-04 — Blocker)
- Цель: ключ TAC для staging/production по единой модели SPEC §4.2 (P0-2).
- Зависимости: TC-0108; решение OAD-04 (источник секрета и процедура доставки).
- Объекты: `app.actor_context_keys` — INSERT `(key_id='tac-<yyyymm>-1', secret=<32+ байта>, max_ttl_seconds=120, enabled=true)` (MR §2.2: max_ttl ≤ 300, рекомендуется 60–120). INSERT выполняет доверенный provisioning-процесс (deploy-принципал) из секрета, сгенерированного во внешнем защищённом источнике (KMS/secret-manager); тот же секрет доставляется процессу backend как deployment-secret (в память). Backend НЕ читает секрет из БД; runtime-роли доступа к секрету не имеют (ACT-14, LR-12); секрет не попадает в журнал миграций, логи, дампы, crash-репорты (MR §2.4).
- Lock/Data: одна строка.
- Backward compatibility: полная.
- Rollback: `UPDATE actor_context_keys SET retired_at=now() WHERE key_id=…` (nonce-история сохраняется); при компрометации — provisioning новой строки ключа + деплой нового секрета, затем retired старой.
- Validation: `fn_actor_establish` с тестовым токеном — успех; без токена — 0 строк (RLS-01); SELECT секрета из runtime-сессии — отказ.
- Acceptance: ACT-01…05 зелёные на целевой БД; секрет существует только во внешнем источнике, памяти backend и внутри `actor_context_keys` (deny-all гранты); в логах и журнале миграций секрета нет.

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
| TC-0401 | leads-backfill | snapshot LEADS → `leads` (+ `lead_events` из `events[]`) | external_id → UK импорта `(workspace_id, channel, data->>'external_id')`; value → numeric(12,2); pipeline/stage-маппинг утверждает владелец | TC-0201, TC-0202 |
| TC-0402 | contacts-backfill | контакты лидов/диалогов → `contacts` | дедуп по UK `(workspace_id, lower(email))`/`(workspace_id, phone)`; CHECK «хотя бы один идентификатор» — строки без контактов отбрасываются в отчёт расхождений | TC-0401 |
| TC-0403 | conversations-backfill | snapshot CONVERSATIONS → `conversations` + `messages` | messages[] распаковка; UK `(workspace_id, channel, external_id)`; direction/author mapping | TC-0401 |
| TC-0404 | tasks-calendar-docs | TASKS/CALENDAR_EVENTS/DOCUMENTS → `tasks`/`calendar_events`/`documents` | documents_number_uk; assignee → users map (TC-0202) | TC-0202 |
| TC-0405 | agents-knowledge-workflows | AGENTS/KNOWLEDGE_SOURCES/WORKFLOWS → `agents`/`knowledge_sources`/`workflows` (+ `workflow_runs` из `.data/integration-runs.json` по принадлежности) | UK (workspace_id, name); instruction ≤ 5000 | TC-0202 |
| TC-0406 | notifications-backfill | NOTIFICATIONS → `notifications` + `notification_recipients` | recipients — по текущей видимости (всем ролям → все активные члены workspace на момент миграции) | TC-0202, TC-0203 |
| TC-0407 | settings-backfill | COMPANY_PROFILE + ONBOARDING → `workspace_settings` | profile — колонки; ONBOARDING — jsonb (Q-11 переходно) | TC-0201 |
| TC-0408 | supply-backfill | SUPPLY_REQUESTS/SUPPLY_OFFERS → `supply_requests`/`supply_offers` | FK offers→requests составной | TC-0401 |
| TC-0409 | blobs-backfill | blobs-хранилище драйвера + вложения DOCUMENTS → `blobs` + `message_attachments` + `document_attachments` | sha256 → UK (workspace_id, sha256); base64 вложения документов выносятся в blobs; ссылки диалогов — таблицы-связи; `gc_after = now()+7d` | TC-0403/0404 |
| TC-0410 | legacy-snapshots-import | workspace_kv снимки → `workspace_snapshots` + `snapshot_blob_refs` | read-only копия для сверки и отката; запись запрещена после импорта (флаг волны W-10) | TC-0409 |
| TC-0411 | email-channel-backfill | EMAILS → `email_messages`; TG_MESSAGES → `channel_messages` (channel='telegram') | UK (workspace_id, account_id, message_id) / (workspace_id, channel, account_id, external_chat_id, external_message_id); body ≤ 100 000 | TC-0202 |

Для каждой: Lock — нет contention (чтение legacy, запись в новые); Backward compatibility — полная; Rollback — DELETE по вертикали (или слепок фазы); Validation/Acceptance — сверка счётчиков и контрольных сумм 100%, e2e вертикали зелёный.

### Фаза 05 — Billing/AI (data)

| ID | Название | Источник → Цель | Специфика |
|---|---|---|---|
| TC-0501 | invoices-backfill | snapshot INVOICES → `invoices` + `invoice_status_history` (history[] → строки) | UK number/pay_token; status CHECK (`paid ⟺ paid_at`); payPaymentId → provider_payment_id |
| TC-0502 | ai-usage-backfill | `.data/ai-usage/<ws>*.json` → `ai_usage_ledger` (агрегаты дня как charge-строки, ai_operation_id синтетический `legacy-<ws>-<date>`) | append-only; период — от даты включения (перезалив с периода старта, PD §19.2); UK синтетических ключей защищает от дублей |

Общие атрибуты аналогичны фазе 04. Приёмка TC-0501: сверка с провайдером (выгрузка платежей ЮKassa за период) — 100% совпадение succeeded; TC-0502: сумма токенов по файлам = сумма ledger.

Примечание v1.0.1: subscriptions-init (бывшая TC-0503) перенесена в фазу 02 как TC-0205 (гейт W-3; см. обоснование выше).

### Фаза 06 — Интеграции (data)

**TC-0601 «integrations-secrets-backfill»**
- Цель: подключения и ссылки на секреты.
- Зависимости: TC-0204 (каталог), TC-0201 (tenants), TC-0108.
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
TC-0108 → TC-0301 [OAD-04]            (TAC-ключ; волна W-2)
TC-0108 → TC-0302 [OAD-05]            (системный контекст; волна W-5)
TC-0108 → TC-0109 [OAD-18] — УСЛОВНАЯ (в базовый план не входит; до TC-0401)

Фаза 02 (волна W-3; строго последовательно, циклов НЕТ — v1.0.1, P0-1):
TC-0108 ─[OAD-01]→ TC-0201 (tenancy) ─→ TC-0202 (users) [OAD-02]
        ─→ TC-0203 (memberships) ─→ TC-0204 (каталоги) [OAD-03: содержимое]
        ─→ TC-0205 (подписки)

Фаза 04: TC-0201+TC-0202 → TC-0401 → {TC-0402, TC-0403} → TC-0404 → TC-0405 → TC-0406 → TC-0407 → TC-0408 → TC-0409 → TC-0410 → TC-0411
Фаза 05: TC-0201+TC-0202+TC-0205 → TC-0501;  TC-0409 → TC-0502*
Фаза 06: TC-0201+TC-0204 → TC-0601
TC-0411 (все вертикали) → TC-0701
все фазы → TC-0801 → TC-0802
```
*TC-0502 зависит от завершения вертикалей только для завершённости периода; технически достаточно TC-0201 (карта workspace→tenant).

Проверка ацикличности: единственный путь входа в фазу 02 — из TC-0108; внутри фазы — линейная цепочка 0201→0202→0203→0204→0205; обратных рёбер нет (v1.0.1).

## 5. Повторное выполнение и частичные отказы (сводка)

- Все DDL-миграции фазы 01 — транзакция целиком (PostgreSQL DDL транзакционен): отказ = полный откат, повтор безопасен.
- Data-миграции — батчи с UPSERT/пропуском по контрольной сумме: повтор довыполняет только недостающее; прогресс фиксируется в `migration.schema_migrations` (applied_at, checksum скрипта).
- Порядок применения строгий (раннер проверяет зависимости по списку); пропуск миграции — ошибка раннера.
- Фаза 02 (v1.0.1): повторный запуск после частичного сбоя безопасен строго в порядке раннера TC-0201 → TC-0202 → TC-0203 → TC-0204 → TC-0205: каждая data-миграция идемпотентна по картам соответствия (`migration.legacy_*_map`) и UK; прогресс фиксируется в журнале; повтор довыполняет только недостающее. Reconciliation старых/новых ID: после TC-0201 и TC-0202 контрольные суммы карт (count + SHA-256 канонизированных пар) сверяются с источником; рассинхрон — стоп-условие фазы.
- Любой FAIL тестов после миграции — стоп-условие волны (`IMPLEMENTATION_ROADMAP.md`), откат по `ROLLBACK_AND_RECOVERY_PLAN.md`.

## 6. Чего этот план НЕ делает (честно)

- Не изменяет SQL-контракты v1.5.1: все DDL — дословные срезы эталонных файлов; расширения базового плана — TC-0302 (санкционировано PD §5.B/Q-05, гейт OAD-05) и журнал `migration` (вне схемы `app`). Условная TC-0109 (append-only recovery_log/lead_events) в базовый план НЕ входит и вводится только решением OAD-18 (P1-7).
- Не выполнялся на реальных данных: контрольные суммы и правила маппинга спроектированы, но их фактические значения будут зафиксированы на staging при выполнении IMPL-MIG-тестов.
- Не содержит миграций CI/CD, кода приложения и production-применения — это отдельные артефакты волн.
