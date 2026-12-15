# Var3-Qwen — Физическая модель PostgreSQL Transactional Core и границы транзакций

**Статус:** проект физического дизайна к реализации; реализация не начинается без отдельного разрешения владельца
**Версия:** 1.5.1 (корректирующая ревизия публикации v1.5: восстановлена корректная Git-ancestry от v1.4; изоляция PostgreSQL-прогонов — обязательный `TX_ONLY` на каждый запуск; fail-fast драйвера и consistency-checker без тавтологий; добавлен LR-17 REPLICATION-дрейф. Все корректные решения v1.5 сохранены; `txcore_schema.sql` и `txcore_security.sql` не изменялись)
**Дата:** 15 декабря 2026 г. (редакция v1.5.1)
**Базовый репозиторий:** https://github.com/avsuglobov/Var3-Qwen, ветка `main` @ `13a13dcd`
**Целевые версии PostgreSQL:** 16.x и 17.x (v1.5.1 фактически проверено на 16.16 и 17.12, **264 теста × 2 версии × 3 независимых чистых прогона = 6 прогонов, 1584 PASS / 0 FAIL**, каждый прогон строго одной версии — `TX_ONLY`; история: v1.5 — 263×2×3, прогоны повторены в v1.5.1 после исправления изоляции; v1.4 — 238×2×3; v1.3 — 170×2×3; v1.2 — 84×2; v1.1 — 16.15/17.11; см. раздел 23)
**Связанные документы:**
- [TRANSACTIONAL_CORE_ARCHITECTURE_DECISION.md](./TRANSACTIONAL_CORE_ARCHITECTURE_DECISION.md) — принятое целевое направление (приоритет 1)
- [VAR3_QWEN_TARGET_ARCHITECTURE.md](./VAR3_QWEN_TARGET_ARCHITECTURE.md) — общая целевая архитектура (приоритет 2)
- [SAAS_ROADMAP.md](./SAAS_ROADMAP.md) — дорожная карта (приоритет 2)
- `POSTGRES_DURABLE_STORAGE_REMEDIATION_PLAN.md` — исторический аудит старой C+B/write-behind модели; **не** является целевой архитектурой

**Правила работы агентов:** этот документ описывает проект, а не реализацию. Изменение кода, миграций, тестов и CI на его основании требует отдельного разрешения. Любая реализация обязана проходить матрицу тестирования из раздела 20 на реальном PostgreSQL 16/17.

---

## 0. История изменений

### 0.a. Таблица изменений v1.5 → v1.5.1 (текущая корректирующая ревизия)

| № | Область | Дефект v1.5 (подтверждён) и исправление v1.5.1 | Доказательство |
|---|---|---|---|
| 1 | **Git ancestry (P0)** | Ветка `audit/transactional-core-v1.5` была опубликована commit-сиротой (без родителя) — v1.5 не наследовала v1.4, GitHub Compare возвращал «no common ancestor». v1.5.1: новая ветка `audit/transactional-core-v1.5.1` создана строго от v1.4 commit `0f3a74a68953b288882bb8e1cb73fdd6bbaf8025`; один итоговый commit; история существующих веток не переписывалась | `git rev-parse HEAD^` == v1.4 SHA; `git merge-base v1.4 v1.5.1` == v1.4 SHA; GitHub Compare — общий предок есть; ветки main/v1.3/v1.4/v1.5 не изменялись (проверка до/после push) |
| 2 | **Изоляция прогонов (P0)** | Драйвер v1.5 не задавал `TX_ONLY`: один вызов harness запускал ОБЕ версии PostgreSQL, включая кластер, чистота которого для данного прогона не была доказана. v1.5.1: harness требует `TX_ONLY` (16/17; без него — exit 2) и записывает фактическое значение в JSON; драйвер передаёт `TX_ONLY`/`TX_RUN`/`TX_OUTDIR`/`TX_P16`/`TX_P17`/`TX_PGHOST` явно и проверяет живую версию кластера (16.16/17.12) до и после прогона; запуск второй версии стал структурно невозможен | `environment.TX_ONLY` в каждом из 6 JSON; проверка в consistency-checker; отказ harness без TX_ONLY (проверено, exit 2) |
| 3 | **Fail-fast (P0)** | Consistency-checker содержал тавтологию `nfail == 0 or all(...) or True` — FAIL не мог быть обнаружен; драйвер печатал FAIL и продолжал, завершаясь кодом 0. v1.5.1: тавтология удалена; 18 строгих проверок (поля, уникальность run_id, версии, TX_ONLY, число тестов, дубли, FAIL/FATAL, JSON↔лог в обе стороны, матрица в обе стороны, ровно 6 прогонов, временные метки и порядок); драйвер завершается ненулевым кодом при любом инциденте §5 (exit≠0, JSON отсутствует/не разбирается/устарел, run_id, версия, число тестов, FAIL, FATAL, лог, JSON↔лог, очистка) и не переходит к следующему прогону | 8 негативных тестов checker'а (внесённый FAIL, удалённый из лога test ID, изменённый run_id, подменённая версия PG, удалённый JSON, дублирующийся ID, изменённый TX_ONLY, добавленный FATAL) — каждый даёт ненулевой код; позитивный прогон — 0; негативные тесты драйвера (чужая версия на порту, неизвестная роль/БД) — exit 1 с именем объекта и остановка серии |
| 4 | **REPLICATION-дрейф (пробел негативной матрицы)** | В матрице атрибутов не было отдельного негативного теста REPLICATION. Новый тест LR-17: op_login делается REPLICATION → security SQL нормализует → реальное REPLICATION-соединение (startup-параметр `replication=database`) ОТКАЗАНО PostgreSQL; при активном дрейфе то же соединение принимается (положительный контроль работоспособности пробы) | LR-17 PASS на PG16.16 и PG17.12 ×3 прогона |
| 5 | Документы | Матрица 263 → 264 (6×264 = 1584 PASS / 0 FAIL); REVIEW_FINDINGS — ЧАСТЬ 1 (дефекты v1.5 и их закрытие); README v1.5.1; трассировка — LR-17 и раздел 2a. Архитектурные решения, `txcore_schema.sql`, `txcore_security.sql` — без изменений (v1.5.1 не переписывает архитектуру) | диффы комплектов v1.5 → v1.5.1 |

Замечание о честности: результаты шести прогонов v1.5 больше не используются как доказательство (дефект изоляции); все шесть прогонов выполнены заново в v1.5.1 с исправленным драйвером на изолированных кластерах.

### 0.b. Таблица изменений v1.4 → v1.5 (историческая; реализована в комплекте v1.5)

| № | Область | Изменение v1.5 | Контракт/тесты |
|---|---|---|---|
| 1 | **LOGIN-роли (P0-LR)** | Новый раздел `txcore_security.sql` §1c «LOGIN-ROLE CONTRACT»: инвентаризация 8 разрешённых LOGIN-ролей из самого скрипта; нормализация атрибутов (LOGIN/INHERIT/NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOREPLICATION/NOBYPASSRLS) при каждом применении; memberhip-гигиена до точного контракта (отзыв неразрешённых, включая `pg_*`-псевдороли и промежуточные роли транзитивных цепочек; выдача отсутствующих разрешённых); отзыв прямых ACL LOGIN-ролей в схеме `app`; fail-closed верификация — неизвестная привилегированная LOGIN-роль прерывает применение скрипта | §13.5a; LR-01…16, REPEAT-01…03 |
| 2 | **Unknown COMMIT (P1)** | UNK-01 v1.4 заменён группой UNX: TCP-proxy `CommitLossProxy` (режимы after-commit / before-commit / mid-commit) + wire-протокольный клиент `RawPGClient`; в after-commit proxy получает `CommandComplete('COMMIT')` от сервера ДО удаления ответа (протокольное доказательство фиксации); контрольное соединение фиксирует durable-состояние до повтора; fallback-ветка harness удалена; негативный матрикс 1–10 закрыт (UNX-01…10), включая реальный рестарт PostgreSQL (UNX-10) | §9/§23.0; UNX-01…10 |
| 3 | **Воспроизводимость (P1)** | Шесть независимых чистых прогонов (PG16/17 × run1..3): перед каждым прогоном кластер очищается от всех контрактных ролей и тестовых БД; отдельные `results_<ver>_run<N>.json` (метаданные прогона: run_id, время старта/финиша, версия сервера, среда; длительность каждого теста) и `test-log-<ver>-<run>.txt`; сводный `test-logs-final.txt`; программный consistency-checker (JSON↔логи↔матрица) | §23.0; 6×263 PASS / 0 FAIL |
| 4 | Тесты | Матрица 238 → 263: −UNK-01 (недоказуемый), +LR-01…16, +UNX-01…10; метаданные прогонов в JSON; harness сохраняет коды ошибок и длительности | раздел 20/23 |
| 5 | Документы v1.5 | SECURITY_CONTRACT (§1b контракт LOGIN-ролей, §10 обновлённая граница Unknown COMMIT), SECURITY_RLS_MATRIX (§4 соответствие LOGIN-ролей модели), THREAT_MODEL (угрозы 12–14: атакующий с разрешённым LOGIN, эскалация в migrator/helper, Unknown COMMIT), MIGRATION_REQUIREMENTS (§2b провижининг LOGIN-ролей), REVIEW_FINDINGS (ЧАСТЬ 1: закрытие замечаний v1.4), TEST_TRACEABILITY_MATRIX (263 теста, группы LR/UNX), README | комплект v1.5 |
| 6 | Принятые решения v1.4 | **Без изменений**: TAC (HMAC+nonce+TTL+backend-привязка), RLS-политики, support grants и dual-control, автомат operations, иммутабельность committed, composite FK, ownership rules, outbox/inbox, изоляция tenant/workspace. `txcore_schema.sql` не изменялся | ACT/SGR/IMM/SM/OWN/OUTBOX/BASE — идентичные результаты 6/6 прогонов |

Замечания v1.4, которые закрыты и чем: P0-LR — LR-01…16; P1-UNK — UNX-01…10; P1-RUNS — шесть прогонов + consistency-checker (REVIEW_FINDINGS.md, ЧАСТЬ 1). Исторические замечания v1.4 не удалялись.

### 0.0. Таблица изменений v1.3 → v1.4

| № | Область | Изменение | Контракт/тесты |
|---|---|---|---|
| 1 | Идентичность (P0) | Введён Trusted Actor Context (TAC): контекст сессии устанавливается только через `app.fn_actor_establish` с проверкой HMAC-SHA256 (секрет в `app.actor_context_keys`, недоступен runtime), одноразовый nonce, TTL, привязка `(backend_pid, pg_postmaster_start_time())`; ВСЕ GUC (`app.actor_id/tenant_id/workspace_id/ws_scope`) исключены из решений об авторизации; новые таблицы `actor_context_keys`, `actor_context_nonces`, `actor_sessions` (59 таблиц вместо 56) | §13.2/13.4; ACT-01…18 |
| 2 | Идентичность (P0) | Операторский контекст — `app.fn_operator_establish` через доверенную привязку `db_principal ↔ session_user`; GUC-проверка `app.operator_id` удалена из `fn_assert_trusted_operator` (GUC игнорируется: SPOOF-01/02) | §13.4; ACT-16…18, SPOOF-01/02 |
| 3 | Гранты (P0) | Полный lifecycle-тест на чистом операторе: нет гранта → 0; не утверждён → 0; утверждён → доступ; отзыв единственного гранта → 0; истечение → 0; повторный revoke — no-op; re-approve отозванного запрещён; workspace-грант не открывает другой workspace; READ не пишет; self-issue/DML запрещены; dual control; **гонка approve/revoke** (FOR UPDATE, детерминированный финал) | §13.7; SGR-01…15 |
| 4 | State machine (P0/P1) | `fn_guard_operation_transition` v1.4: attempt_count меняется ровно на +1 ТОЛЬКО в claim-UPDATE; same-status UPDATE не меняет attempt_count; полная таблица переходов | §7.7; SM-01…06 |
| 5 | State machine (P0/P1) | Иммутабельность committed-операции целиком (триггер `fn_guard_committed_operation`, 12 полей); receipts append-only (REVOKE UPDATE/DELETE + триггер) | §7.7/§9; IMM-00…13 |
| 6 | Ownership (P1) | `tenant_integrations`: версия обязана принадлежать выбранной интеграции (`integ_versions_id_integ_uk` + составной FK); `notification_recipients`: составные membership-FK + триггер активных членств; `tasks`/`calendar_events`: assignee обязан быть активным членом workspace; `usage_reservations`/`ai_usage_ledger`: формализован NULL-user (системное потребление) и требование membership для NOT NULL | §6.1; OWN-01…14 |
| 7 | Unknown COMMIT (P1) | Реальный эксперимент UNK-01: raw-socket, разрыв после отправки COMMIT, reconciliation подтверждает committed и отсутствие двойного эффекта; категория TCP fault-injection остаётся NOT VERIFIED | §9/§23; UNK-01 |
| 8 | Тесты | Матрица расширена 170 → 238 тестов (новые группы ACT, SGR, IMM, SM, OWN, UNK); 238×2×3 = 1428 PASS / 0 FAIL | раздел 20/23 |
| 9 | Документы v1.4 | Новые обязательные артефакты: THREAT_MODEL.md, MIGRATION_REQUIREMENTS.md, REVIEW_FINDINGS.md, SECURITY_RLS_MATRIX.md (генерируется из каталогов); SECURITY_CONTRACT.md и TEST_TRACEABILITY_MATRIX.md переписаны | комплект v1.4 |

### 0.1. Таблица изменений v1.2 → v1.3

| # | Класс | Изменение v1.3 | Основание / проверка |
|---|---|---|---|
| 1 | P0 RLS (5.1) | Устранена кросс-tenant утечка в `tenants_operator_read`, `tm_operator_read`, `subs_operator_read`: коррелированные подзапросы с `sg.tenant_id = tenant_id` / `sg.tenant_id = id` резолвили левую часть во **внутреннюю** таблицу `support_grants` (предикат всегда истинен → любой действующий грант оператора открывал чужой tenant). v1.3: подзапросов нет — политика вызывает `app.fn_support_grant_allows(<row>.tenant_id, NULL, …)`, ссылка на строку — типизированный параметр | S-5.1; OP-01…OP-10 |
| 2 | P0 RLS (5.2) | `fn_support_grant_allows` разделён на проверку владения строки и проверку действия: tenant-wide строка (`workspace_id IS NULL`) требует **tenant-wide** гранта; workspace-строка — tenant-wide грант ИЛИ грант именно её workspace. Workspace-грант никогда не открывает tenant-wide строки | S-5.2; SCOPE-01…11, RLS-NULL-01…04 |
| 3 | P0 trust (5.3) | Доверенная идентификация оператора: `operator_accounts.db_principal` (защищённая привязка PostgreSQL LOGIN → операторский аккаунт, управление только у migrator/админа); `app.fn_operator_from_session()` резолвит оператора из `session_user`. `app.operator_id` — не доказательство личности: при несовпадении с доверенной идентичностью функция жизненного цикла завершается отказом 42501; без привязки — отказ 42501 | S-5.3; SPOOF-01…07 |
| 4 | P0 grant lifecycle (5.4) | Подтверждение двухстороннее и усиленное: CHECK `support_grants_approver_ne_operator` (approver ≠ бенефициар — дефект v1.2, найден аудитом v1.3) + проверка в функции; approve отклоняется для отозванного (23514) и истёкшего (22023) гранта; revoke терминален; повторный approve/revoke — no-op | S-5.4; SPOOF-06, RLS-19/20/27/28 |
| 5 | P0 escalation (5.5) | `aiws_operator` потерял UPDATE на `operator_accounts` (политика `operator_self` FOR ALL заменена на `operator_self_read` FOR SELECT по доверенной привязке); self-issue гранта запрещён функцией (23514); выдача/подтверждение/отзыв — только через SECURITY DEFINER функции с проверкой доверенной идентичности | S-5.5; GRANT-03, SPOOF-02…06, RLS-29/30 |
| 6 | P0 roles (6.2) | Membership-hygiene переведена на **allowlist**: пары `(группа, логин)` — полный разрешённый набор; любое иное членство в функциональных ролях отзывается при каждом применении (в т.ч. «чужой» логин в `aiws_grant_admin`); функциональные роли не могут быть членами других ролей | S-6.2; ROLE-02…05, REPEAT-02 |
| 7 | P1 FK (7.2) | 13 составных FK с `ON DELETE SET NULL` при NOT NULL `tenant_id/workspace_id` переведены на PostgreSQL column-list форму `SET NULL (<nullable колонка>)` — удаление родителя больше не пытается обнулить ownership-колонки; для append-only `ai_usage_ledger` действие заменено на `ON DELETE RESTRICT` (FK-действие не имеет права мутировать append-only историю) | S-7.2; DELETE-01…14 |
| 8 | P1 FK (7.1) | `support_grants.workspace_id` — составной ownership FK `(workspace_id, tenant_id) → workspaces (id, tenant_id)` (bare-id FK позволял грант на workspace чужого tenant) | S-7.1; FK-11 |
| 9 | Схема (5.3) | `operator_accounts`: колонка `db_principal` + CHECK формы + partial UNIQUE (`operator_accounts_principal_uk`) — один DB-принципал привязан не более чем к одному операторскому аккаунту | S-5.3; BASE-03/05 |
| 10 | Тесты (9) | BASE-01 проверяет точный состав 56 таблиц; BASE-02…04 сверяют число FK/CHECK/триггеров с исходником контракта; REPEAT-01…03 — полный security-снапшот (политики с USING/WITH CHECK, гранты таблиц/колонок/функций, атрибуты ролей, memberships, prosrc-hash, констрейнты, триггеры, индексы, owners) до/после re-run и после seeded-drift; снапшот детерминирован (сортировка ACL по `(роль, привилегия)`) | S-9.1/9.2; BASE-01…06, REPEAT-01…03 |
| 11 | Тесты (11) | Матрица расширена 84 → 170 тестов: новые группы OP, SCOPE, RLS-NULL, SPOOF, ROLE, GRANT, MIGRATION, DELETE, IDEMPOTENCY, TM-UNKNOWN, TM-RECOVERY, TM-FENCE, OUTBOX, REPEAT; строгий expected == actual сохранён | раздел 20 |
| 12 | Ограничение (8.3) | TCP fault-injection во время COMMIT **не реализован** — заявлен отдельным ограничением; simulated drop происходит до COMMIT (известный rollback). Unknown COMMIT не объявляется полностью проверенным | S-8.3; 20.6 [R], 23.5 |

### 0.2. Таблица изменений v1.1 → v1.2

| # | Класс | Изменение v1.2 | Основание / проверка |
|---|---|---|---|
| 1 | P0 RLS | Permissive-политики `tenant_isolation_app` + `workspace_scope_app` (OR-объединение) заменены **одной** политикой `tenant_workspace_app` на таблицу: tenant И workspace проверяются совместно, обе привязаны к durable-членствам (`tenant_memberships` / `workspace_memberships`), а не к «голым» GUC. Для tenant-глобального scope требуется роль manager+ | RLS-02…RLS-06 |
| 2 | P0 RLS | `aiws_readonly`: убраны `USING (true)` и все SELECT-гранты на клиентские таблицы. Аналитика — только через SECURITY DEFINER агрегат `fn_analytics_usage_monthly`, разрешённый durable-строкой `analytics_grants` (tenant + DB-login + срок + отзыв) | RLS-31…RLS-36 |
| 3 | P0 RLS | Операторский доступ разделён: `operator_grant_read` (scope read/read_write) и `operator_grant_write` (FOR UPDATE, только read_write); INSERT/DELETE бизнес-строк — без политик (запрещено). Grant содержит `workspace_id` (NULL = весь tenant, но явная строка); grant на один workspace не открывает другие | RLS-17…RLS-28 |
| 4 | P0 RLS | `support_grants_own` (FOR ALL) заменён на `support_grants_own_read` (FOR SELECT); DML-гранты оператора на `support_grants`/`analytics_grants` отозваны. Выдача/подтверждение/отзыв — только через SECURITY DEFINER функции `fn_issue/_approve/_revoke_support_grant`, авторизованные членством `session_user` в `aiws_grant_admin`; самоподтверждение запрещено CHECK и функцией; всё аудируется в `audit_events` | RLS-19…RLS-30, RLS-39 |
| 5 | P0 trust | Идентификация vs авторизация разделены: caller-settable GUC — только идентификация; каждая привилегированная проверка опирается на durable-строку или членство роли `session_user`. Подмена `app.tenant_id`/`app.workspace_id` бесполезна без membership-строки; подмена `app.operator_id` — без durable grant | RLS-03/04/11/17/18 |
| 6 | P0 RLS | `users`: раздельные политики self-read / comember-read / self-insert / self-update; чувствительные колонки (`status`, `pass_hash`, `pass_salt`, `totp_enabled`) не имеют UPDATE-гранта для `aiws_app`; смена пароля — через `fn_user_change_password` с доказательством старого хэша; смена роли memberships — trigger-guard | RLS-11…RLS-15, RLS-44 |
| 7 | P0 SECDEF | Аудит SECURITY DEFINER завершён: 11 функций, владелец `aiws_rls_helper`, `SET search_path = app, pg_temp`, без dynamic SQL, EXECUTE отозван у PUBLIC и выдан точечно; helper получил **явные минимальные** табличные/колоночные гранты (в v1.1 функции были бы неработоспособны: грантов не было вовсе) | SD-01/02, RLS-37/38 |
| 8 | P0 SECDEF | `aiws_migrator`: FORCE RLS больше не блокирует data-миграции — явные политики `migrator_full USING (true)` на все таблицы; BYPASSRLS runtime-ролям не выдаётся; отключение FORCE RLS как способ не используется | RLS-42 |
| 9 | P0 roles | Блок нормализации ролей: NOLOGIN/NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOREPLICATION/BYPASSRLS переутверждаются при каждом запуске; hygiene membersки (runtime-роли не могут SET ROLE в привилегированные); повторное применение скрипта идемпотентно | RLS-41, SD-03 |
| 10 | P0 TM | Машина состояний `operations` формализована: переходы разрешены trigger-стражем `fn_guard_operation_transition`; `executing` существует только внутри TX-2 и не является долговечным; re-arm `failed/expired → registered` ограничен; `committed` терминален | TM-08/09/14…18 |
| 11 | P0 TM | Идемпотентная регистрация: `ON CONFLICT` с корректным inference-предикатом для обоих partial unique индексов (`WHERE tenant_id IS NOT NULL` / `WHERE tenant_id IS NULL`); конкурентная регистрация даёт ровно одну строку; system-level и tenant-level ключи не конфликтуют | TM-01…TM-07 |
| 12 | P0 TM | Unknown COMMIT (TX-1/TX-2) подтверждён тестами и дополнен: конфликт хэша, окна аварийного завершения, конкурентные claim/reconciliation с lock_timeout; проигравший claimant не может выполнить команду после COMMIT победителя | TM-08…TM-13 |
| 13 | P1 FK | Составные ownership FK доведены до конца: `operation_receipts → operations` (метаданные, 6 колонок), `transactional_inbox/outbox → operations` (tenant + workspace-guard), `ai_usage_ledger → usage_reservations`, `payment_operations → transactional_inbox`, `snapshot_blob_refs → workspace_snapshots`; добавлены UNIQUE-цели | FK-01…FK-10 |
| 14 | P1 NULL | Nullable-семантика system-level операций согласована: `operation_receipts.tenant_id` допускает NULL, CHECK `(tenant_id IS NULL) = (workspace_id IS NULL)` на обеих таблицах, system dedup — partial UK (в v1.1 full UK молча допускал дубли system receipts: NULL различимы в UNIQUE) | FK-01, TM-23…25 |
| 15 | P1 receipt | Метаданные receipt приравнены к operation ограничениями БД: составная FK по 6 колонкам + триггер `fn_receipt_matches_operation` (IS NOT DISTINCT FROM, покрывает NULL-scope) | TM-20…TM-25 |
| 16 | RLS fail-closed | Все политики используют `NULLIF(current_setting(…, true), '')::uuid`: сброс/пустая строка GUC эквивалентны отсутствию контекста (0 строк), а не ошибке каста | RLS-01 |

### 0.3. Таблица изменений v1.0 → v1.1

| # | Класс | Изменение v1.1 | Основание |
|---|---|---|---|
| 1 | P0-1 | Unknown COMMIT полностью переработан: введена двухтранзакционная модель «durable регистрация (`operations`) → бизнес-транзакция (`TX-2` + `operation_receipts`)». Регистрация операции фиксируется в отдельной транзакции **до** бизнес-транзакции и переживает её rollback. Состояние регистрации и результат бизнес-команды разделены. Receipt создаётся только внутри `TX-2`, поэтому его существование является доказательством COMMIT | Раздел 9; тесты T4/T5/T7 |
| 2 | P0-1 | Добавлен формальный протокол reconciliation для «зарегистрированных, но не разрешённых» операций через `SELECT … FOR UPDATE` на строке `operations`: получение блокировки доказывает завершение любой конкурирующей `TX-2`, после чего статус `registered` доказуемо означает «не зафиксировано» | Раздел 9.6; тест T7 |
| 3 | P0-1 | `pg_xact_status(xid8)` понижен до вспомогательного инструмента диагностики: зафиксированы ограничения (NULL для старых XID, prepared-транзакции выглядят как `in progress`, XID известен только после фиксации); добавлено требование типа `xid8` для `committed_xid` (прямое приведение `bigint → xid8` в PostgreSQL невозможно — подтверждено тестом) | Раздел 9.5; эксперименты P2, T16 |
| 4 | P0-2 | Prepared transactions исключены из обязательной архитектуры. Основной вариант — обычный 1PC + operation ledger + reconciliation. Автоматический COMMIT/ROLLBACK prepared-транзакции по возрасту **запрещён**; подтверждено экспериментально, что `pg_prepared_xacts` не несёт данных о бизнес-исходе | Раздел 9.8; эксперимент P2 |
| 5 | P0-3 | Найдены и устранены дефекты DDL-контракта v1.0: индекс `operation_receipts` по несуществующей колонке `scope_id`; повторное объявление PK в `contacts`; несоответствие составных FK и UNIQUE в `messages`/`conversations`; выражения `coalesce()` в PK `projection_checkpoints`; отсутствие UNIQUE-целей для составных FK в `workspaces`, `notifications`, `messages`, `blobs`, `tenant_integrations`, `supply_requests`, `agents`, `leads`, `documents`, `invoices` | Разделы 5–6; файлы `txcore_schema.sql` (проверка сборкой на PG16/17) |
| 6 | P0-3 | Введена единая конвенция «ownership-triple»: каждая дочерняя таблица ссылается на родителя через FK `(tenant_id, workspace_id, parent_id)` → родитель `UNIQUE (tenant_id, workspace_id, id)`; каждый workspace-owning потомок ссылается на `workspaces (id, tenant_id)`. Полный DDL-контракт выполнен на PostgreSQL 16.15 и 17.11 без ошибок | Раздел 6.1; тесты T3 |
| 7 | P0-4 | Раздел 18 (partitioning) переписан: на старте — обычные таблицы без партиционирования. RANGE-партиционирование `ai_usage_ledger` с глобальной дедупликацией признано несовместимым (проверено: UNIQUE без ключа партиционирования отклоняется). Если партиционирование потребуется: `ai_usage_ledger` — HASH по `ai_operation_id` (глобальная уникальность сохраняется, проверено), `audit_events` — RANGE по `occurred_at`. Заданы количественные критерии ввода | Раздел 18; эксперименты P4 |
| 8 | P1-1 | Расчёт квоты AI usage сформулирован математически однозначно: `available = limit − settled_used − active_reserved`; сериализация reserve/settle через `pg_advisory_xact_lock` на tenant; гонка reserve/settle покрыта тестом (3 параллельных резерва по 400 токенов при лимите 1000 → ровно 2 успеха) | Раздел 14; тест T9 |
| 9 | P1-2 | Протоколы claim для inbox/outbox переработаны: `locked_by` + `claim_token` (uuid) + `lease_until` + условная запись результата `WHERE claim_token = $token AND status='processing'`. Устаревший worker после потери lease **не может** перезаписать результат — доказано тестом T8c | Раздел 12; тесты T8a–e |
| 10 | P1-3 | Введена полная tenant/workspace referential integrity: составные FK для всех клиентских связей (leads↔contacts, messages↔conversations, payment_operations↔invoices, workflow_runs↔workflows, secret_references↔tenant_integrations, usage_reservations/ai_usage_ledger↔workspaces, blobs, snapshots, notifications, inbox/outbox, audit_events). Полиморфные ссылки `owner_table + owner_pk` заменены на явные таблицы-связи `message_attachments`, `document_attachments`, `snapshot_blob_refs` | Раздел 4; тест T3 |
| 11 | P1-4 | Модель ролей переработана: `aiws_migrator` (owner), `aiws_app` (runtime, без BYPASSRLS), `aiws_readonly`, `aiws_operator` (support, только при наличии durable-строки в `support_grants`), `aiws_rls_helper` (owner минимальных SECURITY DEFINER функций). FORCE RLS на всех tenant-таблицах. Подтверждено: session-переменные не являются доверенной идентичностью; операторский доступ проверяется RLS-policy по таблице `support_grants`, а не по значению GUC | Раздел 13; тесты T1/T2/T11–T14 |
| 12 | P1-4 | Задокументировано ограничение PostgreSQL: `SET ROLE` проверяет членство относительно **session_user**, а не current_user — в сессии суперпользователя цепочки `SET ROLE` неограничены. Runtime-приложение обязано подключаться как `aiws_app` напрямую (session_user = aiws_app); тест T12 выполняется через `SET SESSION AUTHORIZATION` | Раздел 13.6; тест T12 |
| 13 | — | Добавлен раздел 23 с фактическими результатами технической проверки: схема из 55 таблиц создана с нуля на PostgreSQL 16.15 и 17.11; 46 поведенческих тестов + 14 специализированных экспериментов выполнены и пройдены | Раздел 23 |
| 14 | — | Добавлены: матрица владения Tenant/Workspace (раздел 4), 15 бизнес-сценариев с полными границами транзакций (раздел 8), план миграции из текущей write-behind архитектуры с явным запретом unsafe dual-write (раздел 19), незакрытый hotfix `dc168b9` зафиксирован как активный дефект вне рамок задачи (раздел 19.4) | Разделы 4, 8, 19 |
| 15 | — | Append-only поверхности (`audit_events`, `ai_usage_ledger`, `invoice_status_history`) защищены и trigger'ом (REJECT UPDATE/DELETE), и отзывом GRANT; проверено тестом T10 | Разделы 5, 13; тест T10 |

**Вердикт версии v1.1: READY WITH CHANGES** — документ пригоден для написания ТЗ на реализацию; список оставшихся изменений и открытых решений приведён в разделах 21–22.

---

## 1. Назначение и архитектурные принципы

### 1.1 Назначение документа

Документ определяет физическую модель данных PostgreSQL Transactional Core Var3-Qwen: полный DDL-контракт, роли и RLS, границы транзакций для всех бизнес-команд, протоколы обработки неопределённого исхода COMMIT, идемпотентности, inbox/outbox, fencing, а также план постепенного перехода от текущей write-behind архитектуры. Документ пригоден для независимого аудита и последующего написания ТЗ на реализацию.

### 1.2 Принципы (наследуются от архитектурного решения, конкретизируются здесь)

1. **PostgreSQL — единственный source of truth** транзакционного бизнес-состояния. Локальные кэши, JSON-снимки и производные проекции не являются авторитетными источниками для бизнес-решений.
2. **Commit-before-success.** Подтверждённый успех клиенту возвращается только после подтверждённого COMMIT. Ответ на неопределённый исход — `503 Unknown outcome`, с требованием повторить команду с тем же idempotency key.
3. **Атомарная бизнес-единица.** Доменные изменения, receipt, audit event и outbox event фиксируются одной транзакцией (`TX-2`), если относятся к одной бизнес-операции. Регистрация намерения выполняется отдельной транзакцией (`TX-1`) — это осознанное исключение, обеспечивающее переживание rollback (см. раздел 9).
4. **Durable idempotency.** Повтор команды распознаётся по устойчивому ключу; одинаковый key + одинаковый request hash → вернуть сохранённый результат; одинаковый key + другой hash → конфликт `409`.
5. **PostgreSQL-enforced fencing.** Проверка generation/status tenant/workspace выполняется в той же транзакции, что и изменение, через блокировку контрольной строки.
6. **Tenant isolation everywhere.** RLS как второй рубеж, составные FK как структурная гарантия, прикладная авторизация как первый рубеж.
7. **Derived data is rebuildable.** Projections не являются источником истины; у каждой есть checkpoint и процедура rebuild.
8. **No exactly-once claim для внешних эффектов.** Внешние побочные эффекты доставляются по семантике at-least-once; получатели/адаптеры обязаны быть идемпотентными. Документ намеренно не заявляет exactly-once.
9. **Bounded resources.** Все очереди, ретраи, lease, транзакции и блокировки имеют лимиты, таймауты и мониторинг.
10. **Доказуемость.** Каждое критичное утверждение этого документа подкреплено либо фактическим выполнением на PostgreSQL 16/17 (раздел 23), либо официальной документацией; непроверенные утверждения помечены явно.

### 1.3 Вне рамок документа

- Реализация кода Transaction Manager, миграций и воркеров.
- Выбор конкретного внешнего object storage для blobs (определён интерфейс, см. раздел 16).
- Продуктовые решения по тарифам, ценам и retention-срокам (влияют на константы, не на структуру).

---

## 2. Текущая архитектура и findings

### 2.1 Фактическое состояние на момент написания (main @ `13a13dcd`)

Приложение — модульный монолит на Next.js. Всё доменное состояние живёт в **одном JSON-снимке** на workspace: ключ `aiws-db-v2` (с суффиксом `@@ws:<id>` для не-default workspace), движок `createLocalApi` перезаписывает снимок целиком при каждой записи (`web/lib/api/local-adapter.ts:71-320`).

PostgreSQL-драйвер — write-behind кэш: состояние процесса в памяти (kv-зеркало, blobs, поисковые документы), каждая запись ставится в очередь персистентности и уходит в PostgreSQL сериально (`web/lib/server/storage/postgres.ts:91-134`). Контракт драйвера синхронный, ошибки очереди не роняют процесс; при исчерпании ретраев операция теряется с записью в лог (`postgres.ts:183-197`).

### 2.2 Инвентарь источников записи (write paths)

| # | Путь | Файл:строки | Что пишет | Класс |
|---|---|---|---|---|
| 1 | write-behind kv | `storage/postgres.ts:250-265` | `workspace_kv` (весь JSON-снимок) | прямой SQL |
| 2 | blobs | `storage/postgres.ts:269-308` | `blobs`, GC: `DELETE FROM blobs` | прямой SQL |
| 3 | поиск | `storage/postgres.ts:314-370` | `search_docs` (delete+insert перестройкой) | прямой SQL |
| 4 | реестр workspace | `server/workspaces/index.ts:159` | `INSERT INTO workspaces` | прямой SQL |
| 5 | members | `server/workspaces/index.ts:193-197` | `INSERT INTO workspace_members` | прямой SQL |
| 6 | публичные маршруты | `server/workspaces/index.ts:334-338` | `workspace_kv` default-области `aiws-route:*` | прямой SQL |
| 7 | FK-guard | `storage/pg-migrations.ts:32-46` | `ensureWorkspaceRow` (idempotent INSERT) | прямой SQL |
| 8 | бизнес-коллекции | движок снимка | 17 коллекций + COMPANY_PROFILE одним JSON | через снимок |
| 9 | auth/sessions | `server/secrets.ts:318-372`, `server/auth.ts` | файл `secrets.json` (вне БД) | файл |
| 10 | AI usage | `server/ai/gateway.ts:154-181`, `server/billing/usage.ts:50-101` | файлы `.data/ai-usage/*.json` | файл |
| 11 | webhook-дедуп | `telegram/handle.ts`, `vk/handle.ts`, `avito/handle.ts`, `mail/ingest.ts`, `messenger.ts` | secrets-блоки (кольцевые буферы ≤100–200) | файл |
| 12 | фоновые задачи | `instrumentation.ts:12-66` + 10 таймеров | снимок, secrets, файлы | in-process |

Схема PostgreSQL (`pg-migrations.ts:49-162`) содержит 10 таблиц; при этом `conversations`, `messages`, `leads`, `events` создаются, но **не имеют ни одного вызова INSERT** — это пустой каркас, а фактические данные лежат в `workspace_kv` одной JSONB-строкой.

### 2.3 Findings (дефекты текущей архитектуры)

Severity: **P0** — угроза потери/порчи данных или нарушения изоляции; **P1** — блокирует мультиинстансность/надёжность; **P2** — качество и эксплуатация.

| ID | Sev | Finding | Место | Влияние на целевой дизайн |
|---|---|---|---|---|
| F-01 | P0 | Write-behind очередь теряет незаписанные операции при падении процесса; ACK клиенту отдаётся до фактической записи в PG | `postgres.ts:124-197`, `store.ts` | Нарушает commit-before-success; в целевой модели каждая бизнес-команда синхронна через `TX-2` |
| F-02 | P0 | «Последний записавший выигрывает»: конкурентные команды перезаписывают снимок целиком,lost-update между сущностями | `postgres.ts:25-26`, `store.ts` | Целевая модель — построчные таблицы, конкурентность на уровне строк |
| F-03 | P0 | Snapshot GC blobs удаляет вложения по ссылкам из последнего снимка; класс дефекта dc168b9 (hotfix не в main) — data loss при несовпадении ссылок | `postgres.ts:294-308` | Целевой GC — по таблицам-связям с grace period, без refcount (раздел 16) |
| F-04 | P0 | Секреты, auth, сессии — вне PostgreSQL (файлы), в postgres-режиме остаются на файловой системе контейнера | `secrets.ts:26-27`, `docker-compose.prod.yml:62-64` | Целевые таблицы: `users`, `operator_accounts`, `secret_references`; plaintext остаётся в отдельном vault |
| F-05 | P0 | AI usage ledger и квоты — в плоских JSON-файлах, без транзакционности и конкурентного контроля | `ai/gateway.ts:154-181`, `billing/usage.ts:50-101` | Целевые таблицы `usage_reservations`, `ai_usage_ledger` + математика раздела 14 |
| F-06 | P0 | Tenant как понятие отсутствует: «арендатор» = workspace-ключ снимка; один user может состоять в workspace разных «компаний» без границ владения | `workspaces/context.ts:31`, реестр | Целевая модель User/Tenant/Workspace с независимыми membership (разделы 4, 5.A) |
| F-07 | P1 | Полная одноинстансность: memberCache, runLocks, rate-limit Map, планировщики — в процессе; два инстанса недопустимы | `workspaces/index.ts:177-187`, `integrations.ts:41-60`, `api-keys.ts:15-26` | Целевые протоколы claim/lease допускают N воркеров; кэши заменяются чтением БД |
| F-08 | P1 | Webhook-дедуп — кольцевые буферы в secrets-блоках (≤100–200 записей) — повторная доставка старого события применяется повторно | `telegram/handle.ts:117`, `vk/handle.ts:32` | Целевая `transactional_inbox` с durable UNIQUE дедупликацией |
| F-09 | P1 | Вебхуки ЮKassa не подписаны — подделываемые; валидация через обратный GET | `billing/yookassa.ts:141-154` | Сохраняется, но переносится в inbox-протокол с `source='yookassa'` |
| F-10 | P1 | Нет durable идемпотентности команд: повтор запроса при потере ответа создаёт дубликаты сущностей | движок снимка | `operations`/`operation_receipts` (разделы 9, 11) |
| F-11 | P1 | Платежи не имеют независимого ledger: факт оплаты — только `invoice.status/payPaymentId/history[]` | `schemas/index.ts:489-503` | `payment_operations` + `invoice_status_history` |
| F-12 | P2 | Задержка flush (write-behind) даёт окно, когда API отвечает 200 при незаписанных данных; `/api/health` только после факта | `postgres.ts:402-410` | Убирается синхронной моделью |
| F-13 | P2 | Миграции драйвера — `CREATE TABLE IF NOT EXISTS` без версионирования изменений схемы | `pg-migrations.ts:48-172` | Целевой порядок миграций — разделы 6, 19 |

### 2.4 Ограничения, принятые как данность

- Постепенная миграция без переписывания; существующие REST-контракты `collections/*` сохраняются на переходный период через адаптер.
- Один deployment на старте (Control Plane и Runtime в одном приложении) — целевая схема работает в рамках одного PostgreSQL.
- Демо/совместимость-режим «default workspace» поддерживается отдельным tenant-«compat» при переносе данных (раздел 19).

---

## 3. Целевая модель данных

### 3.1 Обзор

Целевая схема — `app` в одном PostgreSQL, **59 таблиц** в восьми группах (v1.2: + `analytics_grants`; v1.4: + TAC-группа J `actor_context_keys`, `actor_context_nonces`, `actor_sessions`):

- **A. Identity и tenancy (11, v1.2):** `users`, `tenants`, `tenant_memberships`, `workspaces`, `workspace_memberships`, `tenant_control`, `workspace_control`, `operator_accounts`, `support_grants` (+`workspace_id`, `approved_by/at`), **`analytics_grants` (новая)**, `recovery_log`
- **B. Transactional Core (5):** `operations`, `operation_receipts`, `transactional_inbox`, `transactional_outbox`, `audit_events`
- **C. Бизнес-домен (19):** `contacts`, `leads`, `lead_events`, `agents`, `conversations`, `messages`, `tasks`, `calendar_events`, `documents`, `workflows`, `workflow_runs`, `email_messages`, `channel_messages`, `knowledge_sources`, `supply_requests`, `supply_offers`, `notifications`, `notification_recipients`, `workspace_settings`
- **D. Billing и AI usage (8):** `plans`, `plan_versions`, `subscriptions`, `usage_reservations`, `ai_usage_ledger`, `invoices`, `invoice_status_history`, `payment_operations`
- **E. Integrations и secrets (6):** `integration_catalog`, `integration_versions`, `tenant_integrations`, `secret_references`, `public_routes`, `integration_cursors`
- **F. Blobs и снимки (5):** `blobs`, `message_attachments`, `document_attachments`, `workspace_snapshots` (legacy), `snapshot_blob_refs`
- **G. Projections (2):** `search_documents`, `projection_checkpoints`

Соответствие текущим коллекциям снимка приведено в разделе 19.2 (карта переноса).

### 3.2 ER-диаграмма (ядро)

```mermaid
erDiagram
    tenants ||--o{ workspaces : "tenant_id"
    tenants ||--o{ tenant_memberships : ""
    users ||--o{ tenant_memberships : ""
    workspaces ||--o{ workspace_memberships : "(id,tenant_id)"
    tenant_memberships ||--o{ workspace_memberships : "(tenant_id,user_id)"
    tenants ||--|| tenant_control : "fencing"
    workspaces ||--|| workspace_control : "fencing"
    workspaces ||--o{ recovery_log : ""
    tenants ||--o{ operations : ""
    workspaces ||--o{ operations : "(id,tenant_id)"
    operations ||--|| operation_receipts : "committed only"
    tenants ||--o{ transactional_inbox : ""
    tenants ||--o{ transactional_outbox : ""
    tenants ||--o{ audit_events : ""
    workspaces ||--o{ contacts : ""
    contacts ||--o{ leads : "(t,w,id)"
    agents ||--o{ leads : "(t,w,id)"
    leads ||--o{ conversations : "(t,w,id)"
    conversations ||--o{ messages : "(t,w,id)"
    messages ||--o{ message_attachments : ""
    blobs ||--o{ message_attachments : "(w,t,id)"
    leads ||--o{ invoices : "(t,w,id)"
    invoices ||--o{ invoice_status_history : ""
    invoices ||--o{ payment_operations : "(t,w,id)"
    transactional_inbox ||--o{ payment_operations : "inbox_event_id"
    tenants ||--o{ subscriptions : ""
    plans ||--o{ plan_versions : ""
    plan_versions ||--o{ subscriptions : ""
    tenants ||--o{ usage_reservations : ""
    tenants ||--o{ ai_usage_ledger : ""
    usage_reservations ||--o{ ai_usage_ledger : "reservation_id"
    tenants ||--o{ tenant_integrations : ""
    tenant_integrations ||--o{ secret_references : "(id,tenant_id)"
    tenant_integrations ||--o{ integration_cursors : "(id,tenant_id)"
    workspaces ||--o{ workspace_snapshots : "legacy"
    workspace_snapshots ||--o{ snapshot_blob_refs : ""
    tenants ||--o{ search_documents : "derived"

```

### 3.3 Классы согласованности

| Класс | Таблицы | Требование |
|---|---|---|
| Строго транзакционный | operations, operation_receipts, tenant/workspace_memberships, tenant/workspace_control, subscriptions, usage_reservations, invoices, payment_operations | фиксация в `TX-2`, commit до подтверждения успеха |
| Транзакционный + событие | leads, contacts, conversations, messages, tasks, workflows, documents + outbox | домен + audit + outbox атомарно |
| Append-only журнал | audit_events, ai_usage_ledger, invoice_status_history, lead_events | только INSERT; UPDATE/DELETE запрещены trigger'ом и GRANT |
| Очереди | transactional_inbox, transactional_outbox | claim/lease протоколы, dead-letter, retention |
| Производные | search_documents, projection_checkpoints, workspace_snapshots (legacy) | rebuildable, не источник истины |
| Внешние эффекты | AI provider, ЮKassa, SMTP, Telegram | вне DB-транзакции; at-least-once; идемпотентные получатели |

---

## 4. Владение данными: Tenant / Workspace / платформа

### 4.1 Правила

- **User** — глобальная учётная запись (`users`), не принадлежит ни одному Tenant. Доступ к данным каждого Tenant — только через отдельное явное `tenant_memberships` этого Tenant.
- **Tenant** — компания-клиент, обязательная граница владения: `tenant_id NOT NULL` на каждой клиентской таблице.
- **Workspace** — принадлежит ровно одному Tenant; workspace-scoped сущности несут пару `(tenant_id, workspace_id)` с составным FK на `workspaces (id, tenant_id)`.
- **Оператор платформы** — `operator_accounts`, отдельный security domain; доступ к клиентским данным только при наличии durable подтверждённой строки в `support_grants` (tenant/workspace/scope/срок/отзыв).
- **Платформенные каталоги** (`plans`, `plan_versions`, `integration_catalog`, `integration_versions`, `projection_checkpoints`) — глобальные, без tenant_id; RLS не применяется, запись — только migrator/control-plane.

### 4.2 Матрица владения

| Таблица | Владелец | tenant_id | workspace_id | NULL workspace допустим |
|---|---|---|---|---|
| users | платформа (глобальный реестр) | — (RLS по membership) | — | — |
| tenants | платформа | self | — | — |
| tenant_memberships | Tenant | NOT NULL | — | — |
| workspaces | Tenant | NOT NULL | self | — |
| workspace_memberships | Tenant+Workspace | NOT NULL | NOT NULL | нет |
| tenant_control / workspace_control | платформа-операции | NOT NULL | NOT NULL (для ws_control) | — |
| operator_accounts | платформа | — | — | — |
| support_grants | платформа | NOT NULL | — | — |
| analytics_grants | платформа | NOT NULL | — | — |
| operations | Tenant (или платформа для системных команд) | NULL для системных | nullable | да (системные) |
| operation_receipts | Tenant (или платформа для system-операций) | NULL для системных (v1.2) | nullable | да |
| transactional_inbox / outbox | Tenant | NOT NULL | nullable | да |
| audit_events | Tenant | NOT NULL | nullable | да |
| contacts, leads, lead_events, agents, conversations, messages, tasks, calendar_events, documents, workflows, workflow_runs, email_messages, channel_messages, knowledge_sources, supply_requests, supply_offers, notifications, workspace_settings | Tenant+Workspace | NOT NULL | NOT NULL | нет |
| notification_recipients | Tenant+Workspace | NOT NULL | NOT NULL | нет |
| subscriptions, usage_reservations, ai_usage_ledger, tenant_integrations, secret_references, integration_cursors | Tenant | NOT NULL | nullable | да (tenant-level ресурс; workspace — атрибуция) |
| invoices | Tenant+Workspace | NOT NULL | NOT NULL | нет |
| payment_operations | Tenant+Workspace | NOT NULL | NOT NULL | нет |
| plans, plan_versions, integration_catalog, integration_versions | платформа | — | — | — |
| public_routes | платформа-реестр | NOT NULL | NOT NULL | нет |
| blobs, message_attachments, document_attachments | Tenant+Workspace | NOT NULL | NOT NULL | нет |
| workspace_snapshots, snapshot_blob_refs (legacy) | Tenant+Workspace | NOT NULL | NOT NULL | нет |
| search_documents | Tenant+Workspace (derived) | NOT NULL | NOT NULL | нет |
| projection_checkpoints | платформа | — (scope_id) | — | — |

### 4.3 Правила cross-workspace связей

Допустимые связи **строго внутри одного workspace** (контакт → лид → диалог → сообщение → вложение). Cross-workspace бизнес-связи запрещены структурой составных FK. Исключений два, оба явные:

1. `messages.author_user_id → users(id)` — автор глобальный; FK одноцелевой, но межtenant-утечка данных невозможна: сама строка messages принадлежит workspace, а RLS ограничивает чтение.
2. `usage_reservations.user_id`, `tasks.assignee_user_id` — атрибуция на глобального пользователя; аналогично.

Если когда-либо потребуется реальный cross-workspace перенос сущности (например, перенос лида между workspace одного Tenant), это будет отдельная операция с копированием строк и сохранением tenant_id, а не FK через границы.

### 4.4 Полиморфные ссылки

Полиморфные ссылки `owner_table + owner_pk` в целевой модели не используются: они не обеспечивают FK-защиту. Замена:

| Было бы полиморфным | Целевая таблица-связь | FK-защита |
|---|---|---|
| вложения сообщений | `message_attachments` | FK → messages (t,w,id) и FK → blobs (w,t,id) |
| вложения документов | `document_attachments` | FK → documents (t,w,id) и FK → blobs |
| ссылки снимка на blobs | `snapshot_blob_refs` | FK → workspace_snapshots и FK → blobs |
| поисковые документы на сущности | `search_documents.source_entity+source_id` | **осознанное исключение**: проекция производна и rebuildable; FK нет, разрыв ссылки безопасен и устраняется rebuild (раздел 17) |

---

## 5. Физическая схема: таблицы и их контракт

Каждая таблица ниже имеет: назначение, владельца, PK/UK/FK/CHECK, индексы, правила удаления, RLS-класс. Полный исполняемый DDL — раздел 6.

Соглашения типов: id — `uuid` (`gen_random_uuid()`); время — `timestamptz`; XID — `xid8` (не `bigint`: прямое приведение bigint→xid8 невозможно, подтверждено на 16/17); деньги — `numeric(12,2)`; хэши запросов — `bytea` (32 байта, SHA-256); гибкие конфигурации — `jsonb` только там, где это действительно конфигурация.

### 5.A Identity и tenancy

#### `users`
- **Назначение:** глобальный реестр учётных записей платформы.
- **Владелец:** платформа; доступ aiws_app — себя и co-members текущего tenant (RLS policy `users_self_and_comembers`).
- **PK** `id`; **UK** `users_login_lower_uk ON (login_lower)` (генерируемая колонка `lower(login)`, STORED).
- **CHECK** `status IN ('active','disabled')`, длина login 1–128.
- **Индексы:** PK; login_lower unique.
- **Удаление:** только через lifecycle-политику платформы; memberships каскадно.
- **RLS:** FORCE; политика self + membership через SECURITY DEFINER helper `fn_actor_is_tenant_member` (см. 13).

#### `tenants`
- **Назначение:** компании-клиенты, основная граница владения.
- **PK** `id`; **UK** `slug`.
- **CHECK** `status IN ('active','suspended','closed')`.
- **Удаление:** CASCADE на все tenant-данные (эксплуатационно — только архивирование/закрытие статуса).

#### `tenant_memberships`
- **Назначение:** явное независимое членство пользователя в Tenant.
- **PK** `(tenant_id, user_id)`; FK → tenants, users (CASCADE).
- **CHECK** `role IN ('tenant_admin','manager','viewer')`; `status IN ('invited','active','suspended')`.
- **Индекс:** `(user_id)` для «моих компаний».
- **RLS:** FORCE, `tenant_isolation_app`.

#### `workspaces`
- **Назначение:** рабочие пространства внутри Tenant.
- **PK** `id`; **UNIQUE `(id, tenant_id)`** — обязательная цель составных FK `(workspace_id, tenant_id)`; **UK** `(tenant_id, slug)`.
- **CHECK** `status IN ('active','archived')`.
- **Удаление:** CASCADE всех workspace-данных через составные FK; удаление — только после квотирования/архива.

#### `workspace_memberships`
- **Назначение:** доступ пользователя к конкретному Workspace.
- **PK** `(workspace_id, user_id)`; **FK** `(workspace_id, tenant_id) → workspaces (id, tenant_id)` CASCADE; **FK** `(tenant_id, user_id) → tenant_memberships` CASCADE — гарантирует, что пользователь состоит в том же Tenant.
- **CHECK** `role IN ('admin','manager','viewer')`; `status`.
- **RLS:** FORCE; tenant + workspace policies.

#### `tenant_control` / `workspace_control`
- **Назначение:** контрольные строки fencing: статус (`active/degraded/unknown/quarantined/recovering`) и монотонный `generation`.
- **PK** `tenant_id` / `workspace_id`; workspace_control дополнительно FK `(workspace_id, tenant_id) → workspaces` и FK `tenant_id → tenant_control`.
- **CHECK** `generation >= 1`.
- **RLS:** FORCE tenant policy (контрольные строки доступны только операционному контексту; aiws_app читает, пишет — только recovery-путь с аудитом).
- **Обновление:** только транзакционно с записью в `recovery_log`.

#### `operator_accounts`
- **Назначение:** операторы SaaS (saas_owner/saas_admin/tech_admin/support_admin/billing_admin) — отдельный домен, никогда не смешивается с tenant membership.
- **PK** `id`; **UK** `login_lower`.
- **v1.3 (доверенная привязка):** колонка `db_principal` — имя PostgreSQL LOGIN-принципала, аутентифицированного сервером; partial UNIQUE допускает одну активную привязку на принципал. Управление привязкой — только `aiws_migrator`/DB-админ (runtime-роли не имеют DML-грантов на таблицу); оператор видит только свою строку.
- **RLS:** политика `operator_self_read` (FOR SELECT, строка = `app.fn_operator_from_session()`); UPDATE-политики и UPDATE-грант для aiws_operator отсутствуют.

#### `support_grants`
- **Назначение:** durable временные полномочия оператора на конкретный Tenant (scope read/read_write, reason, срок, отзыв). Единственный источник истины для операторского доступа: RLS-policy aiws_operator проверяет **эту таблицу**, а не session-переменную.
- **PK** `id`; FK tenants/operator_accounts; **CHECK** `expires_at > granted_at`, `revoked_at >= granted_at`, длина reason 4–1000.
- **Индексы:** `(tenant_id, revoked_at, expires_at)`, `(operator_id, revoked_at, expires_at)`.
- **RLS:** aiws_app не имеет GRANT вовсе; aiws_operator видит только свои гранты.
- **Retention:** закрытые гранты хранятся ≥ 1 год (аудит доступа).
- **v1.2:** `workspace_id` (NULL = весь tenant, но явная строка), `approved_by/approved_at` — независимое подтверждение другим оператором: CHECK `approved_by <> granted_by`, `approved_at >= granted_at`. Политики оператора действуют только по подтверждённым, не отозванным, не истёкшим строкам; DML оператора отозван — жизненный цикл через SECURITY DEFINER функции (13.7).
- **v1.3:** `workspace_id` защищён составным ownership FK `(workspace_id, tenant_id) → workspaces (id, tenant_id)` — грант не может указывать на workspace чужого tenant (FK-11); добавлен CHECK `support_grants_approver_ne_operator` (approver ≠ бенефициар гранта); семантика scope формализована в `fn_support_grant_allows` (13.3): tenant-wide строка требует tenant-wide гранта, workspace-грант действует только в своём workspace.

#### `analytics_grants` (v1.2)
- **Назначение:** допуск BI-логина к агрегатам одного tenant. `(tenant_id, principal)` UNIQUE, `principal` = имя DB-логина; срок/отзыв/аудит как у support_grants. Row-level данные недоступны в принципе — только SECURITY DEFINER агрегатные функции (13.8).

#### `recovery_log`
- **Назначение:** append-only доказательства смен generation (quarantine/recovery).
- **PK** `id`; FK `(workspace_id, tenant_id) → workspaces`; CHECK actor_type.
- Append-only: UPDATE/DELETE запрещён GRANT (рекомендуется триггер как у audit_events — решение из открытых вопросов Q-04).

### 5.B Transactional Core

#### `operations`
- **Назначение:** durable регистрация намерения выполнить операцию (P0-1). Создаётся в `TX-1` **до** бизнес-транзакции и переживает её rollback. Единая точка идемпотентности.
- **Владелец:** Tenant (для системных команд — `tenant_id IS NULL`, отдельный partial unique).
- **PK** `operation_id`; **UK** `(tenant_id, command_namespace, idempotency_key) WHERE tenant_id IS NOT NULL`; **UK** `(command_namespace, idempotency_key) WHERE tenant_id IS NULL`.
- **FK** `(workspace_id, tenant_id) → workspaces (id, tenant_id)` RESTRICT.
- **CHECK** `request_hash` 32 байта; `status IN ('registered','executing','committed','failed','expired')`; `attempt_count >= 0`; `status='committed' ⟺ committed_at IS NOT NULL`. Статус `'executing'` пишется только внутри `TX-2` и откатывается вместе с ней — durable-состояния: registered/committed/failed/expired.
- **Индексы:** `(status, registered_at) WHERE status IN ('registered','expired','failed')` — очередь reconciliation; `(workspace_id, registered_at)`.
- **Удаление:** только retention-политикой после разрешения исхода (registered→failed/expired), с учётом retention из 18.4.
- **RLS:** FORCE, tenant policy; системные операции (tenant_id NULL) доступны aiws_app только системному контексту (policy null-tenant: `tenant_id IS NULL AND current_setting('app.system_op', true)='1'` — добавляется в реализационной фазе; см. Q-05).

#### `operation_receipts`
- **Назначение:** зафиксированный результат бизнес-команды. Создаётся только в `TX-2`; **существование строки доказывает COMMIT** (MVCC: строка видна только после фиксации транзакции, которая её вставила).
- **PK** `operation_id` FK → operations RESTRICT; **UK** `(tenant_id, command_namespace, idempotency_key)` (исправление v1.0: индекс только по существующим колонкам, колонки `scope_type/scope_id` не используются).
- **FK** `(workspace_id, tenant_id) → workspaces` RESTRICT.
- **Колонки:** `request_hash bytea`, `result_code`, `result_payload jsonb`, `committed_xid xid8 NOT NULL` (значение `pg_current_xact_id()` внутри `TX-2` — диагностика; не является механизмом разрешения unknown), `committed_at`.
- **Индексы:** UK idempotency; `(workspace_id, command_namespace, committed_at)`; `committed_at` (retention-очистка).
- **Удаление:** retention после истечения окна клиентских ретраев; удаление разрешено только для `operations.status='committed'`.
- **RLS:** FORCE, tenant policy.

#### `transactional_inbox` — см. раздел 12.
#### `transactional_outbox` — см. раздел 12.
#### `audit_events`
- **Назначение:** append-only журнал критичных действий.
- **PK** `id`; FK `(workspace_id, tenant_id) → workspaces` CASCADE; CHECK actor_type, длина action.
- **Индексы:** `(tenant_id, occurred_at)`, `(workspace_id, occurred_at)`, `(workspace_id, entity_type, entity_id) WHERE entity_id IS NOT NULL`.
- Append-only: GRANT только INSERT; триггер `audit_events_append_only` отклоняет UPDATE/DELETE (проверено T10).
- **Retention:** раздел 18.4.

### 5.C Бизнес-домен

Все таблицы группы C: `tenant_id NOT NULL` FK tenants CASCADE; составной FK `(workspace_id, tenant_id) → workspaces` CASCADE; `UNIQUE (tenant_id, workspace_id, id)` как цель дочерних FK. Кратко, отличительные контракты:

#### `contacts`
- **PK** `id` (исправление v1.0: PK объявлен один раз; `UNIQUE (tenant_id, workspace_id, id)` — отдельное ограничение для дочерних FK).
- **UK:** `(workspace_id, lower(email)) WHERE email IS NOT NULL`; `(workspace_id, phone) WHERE phone IS NOT NULL`.
- **CHECK:** хотя бы один контактный идентификатор (email/phone/telegram).

#### `leads`
- FK `contact_id` — составной `(tenant_id, workspace_id, contact_id) → contacts` ON DELETE SET NULL; FK `agent_id` аналогично → agents.
- **UK** `(workspace_id, channel, (data->>'external_id')) WHERE data->>'external_id' IS NOT NULL` — идемпотентный импорт из CRM/каналов.
- `value numeric(12,2) CHECK >= 0`.

#### `lead_events`
- Append-only дочерняя таблица (замена встроенного `events[]`); FK `(tenant_id, workspace_id, lead_id)` CASCADE.

#### `agents`
- **UK** `(workspace_id, name)`; instruction ≤ 5000 символов; role enum sales/support/supply/hr/rop.

#### `conversations`
- **UNIQUE `(tenant_id, workspace_id, id)`** — обязательная цель составного FK из `messages` (исправление v1.0).
- **UK** `(workspace_id, channel, external_id) WHERE external_id IS NOT NULL` — дедупликация провайдерских диалогов.
- FK contact/lead/agent — составные, SET NULL.

#### `messages`
- **FK** `(tenant_id, workspace_id, conversation_id) → conversations (tenant_id, workspace_id, id)` CASCADE (исправление v1.0: составной FK согласован с UNIQUE родителя).
- `UNIQUE (tenant_id, workspace_id, id)` — цель FK из `message_attachments`.
- CHECK `text IS NOT NULL OR data IS NOT NULL`.

#### `tasks`, `calendar_events`, `documents`, `knowledge_sources`, `supply_requests`, `supply_offers`, `workspace_settings`
- Стандартный ownership-triple; `documents_number_uk (workspace_id, doc_type, number)`; `supply_offers.request_id` — составной FK → supply_requests; `workspace_settings` — PK `workspace_id` + FK `(workspace_id, tenant_id)` (профиль компании из COMPANY_PROFILE).

#### `workflows`, `workflow_runs`
- `workflows`: UK `(workspace_id, name)`; `last_run_at` — для дедупликации планировщика.
- `workflow_runs`: FK `(tenant_id, workspace_id, workflow_id)` CASCADE (P1-3: run не может принадлежать другому workspace, чем workflow); CHECK `finished_at IS NULL ⟺ status='running'`.

#### `email_messages`, `channel_messages`
- Email: **UK** `(workspace_id, account_id, message_id)` — durable дедупликация Message-ID (замена кольцевого буфера); `UK (workspace_id, account_id, folder, uid)`; body ≤ 100 000 байт.
- Channel (telegram/vk/avito/messenger/web_widget): **UK** `(workspace_id, channel, account_id, external_chat_id, external_message_id)` — durable дедупликация провайдерских сообщений; text ≤ 4096; FK conversation/lead составные.

#### `notifications`, `notification_recipients`
- notifications: ownership-triple; **ALTER-added** `UNIQUE (tenant_id, workspace_id, id)` (цель FK получателей; исправление цикла FK без перестановки порядка таблиц).
- notification_recipients: PK `(notification_id, user_id)`; FK `(notification_id, tenant_id, workspace_id) → notifications` CASCADE; FK user.

### 5.D Billing и AI usage

#### `plans`, `plan_versions`, `subscriptions`
- plan_versions: **UK** `(plan_id, version)`; entitlements jsonb; status draft/published/retired.
- subscriptions: FK `plan_version_id` RESTRICT; **partial UK `(tenant_id) WHERE status IN ('active','pending_change')`** — не более одной активной подписки на Tenant; CHECK period_end > period_start.
- Изменение тарифа — операция через Transaction Manager (сценарий S-06), старая подписка → `cancelled`, новая → `active` в одной транзакции.

#### `usage_reservations`, `ai_usage_ledger` — раздел 14.
#### `invoices`, `invoice_status_history`, `payment_operations`
- invoices: ownership-triple + `UNIQUE (tenant_id, workspace_id, id)` (цель FK); UK `(workspace_id, number)`; **UK `pay_token`** (глобально уникальный токен публичной ссылки оплаты); `provider_payment_id` индекс partial; CHECK `status='paid' ⟺ paid_at IS NOT NULL`; amount > 0.
- invoice_status_history: append-only замена `history[]`; FK `(tenant_id, workspace_id, invoice_id)` CASCADE.
- payment_operations: FK `(tenant_id, workspace_id, invoice_id) → invoices` RESTRICT (P1-3); **UK** `(provider, provider_payment_id)` — дедупликация на стороне провайдера; **UK** `(tenant_id, idempotency_key)`; FK `inbox_event_id → transactional_inbox` SET NULL — трассировка вебхука к операции.

### 5.E Integrations и secrets

- `integration_catalog` / `integration_versions` — платформенный каталог; UK `(integration_id, version)`.
- `tenant_integrations`: **UK** `(tenant_id, integration_id)` (одно подключение на интеграцию; мультис connection — будущая задача); **UNIQUE `(id, tenant_id)`** — цель FK secret_references/integration_cursors; CHECK согласованности status/timestamps; config jsonb — только несекретная конфигурация.
- `secret_references`: FK `(tenant_integration_id, tenant_id) → tenant_integrations` CASCADE; `external_ref` — путь/идентификатор в отдельном зашифрованном хранилище (существующий AES-256-GCM secrets vault `server/secrets.ts` на переходный период, целевое — KMS/отдельная secrets subsystem); **plaintext credentials в БД не хранятся никогда**.
- `public_routes`: PK `(route_kind, route_id)` — замена kv-ключей `aiws-route:*`; FK `(workspace_id, tenant_id)` CASCADE.
- `integration_cursors`: PK `(tenant_integration_id, cursor_kind)` — durable курсоры поллинга (telegram update_id, IMAP UID) вместо secrets-блоков.

### 5.F Blobs и снимки

- `blobs`: ownership-triple + **UNIQUE `(tenant_id, workspace_id, id)`** (цель FK вложений); **UK** `(workspace_id, sha256)` — дедупликация контента в пределах workspace; CHECK: `storage='db_bytea' ⟺ content IS NOT NULL AND external_ref IS NULL` (и наоборот); `gc_after` — grace period.
  - GC не использует refcount (класс дефекта dc168b9). Правила — раздел 16.
- `message_attachments`, `document_attachments` — явные таблицы-связи вместо полиморфных ссылок; PK `(owner_id, blob_id)`; FK составные с обеих сторон; **ON DELETE RESTRICT от blob** —.blob нельзя удалить, пока есть ссылки.
- `workspace_snapshots`, `snapshot_blob_refs` — legacy-совместимость на переходный период; удаляются на шаге 9 миграции.

### 5.G Projections

- `search_documents`: ownership FK (CASCADE при удалении workspace); **UK** `(workspace_id, doc_key)`; tsvector GENERATED ('russian') + GIN; `(workspace_id, source_entity, source_id)` — для инвалидации. FK на исходные сущности **отсутствует по дизайну** — производные данные.
- `projection_checkpoints`: **исправление v1.0** — PK суррогатный `id`; **UK** `(projection_name, scope_type, scope_id)` по обычным колонкам, без выражений `coalesce()`; глобальные scope обозначаются sentinel `scope_id='0'`.

---

## 6. DDL-контракт

### 6.1 Конвенции

1. **Ownership-triple FK:** каждый workspace-scoped потомок ссылается на родителя через `(tenant_id, workspace_id, parent_id)`; родитель обязан иметь `UNIQUE (tenant_id, workspace_id, id)`. Каждый tenant-scoped потомок — `(tenant_id, parent_id)`; родитель — `UNIQUE (tenant_id, id)`.
1a. **ON DELETE на составных FK (v1.3):** составная FK с `SET NULL` обязана использовать column-list форму `SET NULL (<nullable колонки>)` — PG16/17 иначе попытается обнулить и NOT NULL `tenant_id/workspace_id` и сломает штатное удаление родителя; для append-only дочерних таблиц (`ai_usage_ledger`) FK-действие — `RESTRICT` (FK-действие не мутирует историю). Одноколоночные FK на nullable-атрибуцию (`author_user_id` и т.п.) сохраняют простой `SET NULL`.
2. **Порядок создания:** A (users→tenants→tenant_memberships→workspaces→workspace_memberships→controls→operator_accounts→support_grants→analytics_grants→recovery_log) → B (operations→operation_receipts→inbox→outbox→audit_events) → C (agents раньше leads; contacts→leads→lead_events→conversations→messages→attachments…) → D → E → F → G. Циклические зависимости разрешены `ALTER TABLE … ADD CONSTRAINT` после создания (пример: `notifications_id_scope_uk`).
3. **Типы:** uuid/timestamptz/xid8/numeric(12,2)/bytea/jsonb. Не использовать `bigint` для XID-значений, передаваемых в `pg_xact_status` (нет приведения bigint→xid8 в PG16/17 — подтверждено).
4. **Expression-индексы** требуют двойных скобок: `((data->>'external_id'))`.
5. Имя ограничения/индекса: `<таблица>_<назначение>[_uk|_idx|_fk]`.

### 6.2 Критичность согласованности DDL

Каждая таблица имеет законченный DDL-контракт, выполняемый на PostgreSQL 16 и 17 «как есть» (проверено: раздел 23 — схема 59 таблиц (v1.4: +3 TAC) создаётся с нуля без ошибок на обеих версиях). Контрольный список проверок, выполненный по каждой таблице:

- [x] PK/UK/FK не противоречат друг другу; каждая составная FK имеет точный UNIQUE-цель
- [x] нет ссылок на несуществующие колонки (все индексы после ошибки v1.0 `scope_id` пересверены)
- [x] nullable/non-nullable соответствуют сценариям
- [x] ON DELETE: CASCADE для «владение» (workspace → данные), RESTRICT для «финансы/факты» (invoice, operation), SET NULL для атрибуции (author, assignee)
- [x] ON UPDATE не используется (PK/UK неизменяемы)
- [x] CHECK-инварианты состояния (`status ⟺ timestamp`)
- [x] циклических FK нет (единственная пара candidates — notifications/recipients — разорвана ALTER'ом)
- [x] индексы соответствуют запросам из разделов 7–12, 14, 18

### 6.3 Сводный DDL

Полный DDL-контракт (59 таблиц, роли, RLS, триггеры) подготовлен и проверен в виде двух файлов-эталонов, передаваемых вместе с этим документом (см. раздел 23):
- `txcore_schema.sql` — таблицы, ограничения, индексы (порядок = порядок миграции 1);
- `txcore_security.sql` — роли, ownership, GRANT/REVOKE, RLS-политики, append-only триггеры (порядок = миграция 2).

Эти файлы являются **эталоном для будущих миграций**, а не самими миграциями репозитория: репозиторий не изменялся. Ниже — ключевые фрагменты контракта.

```sql
-- Ownership-triple: пример цели и потомка (полный текст — txcore_schema.sql)
CREATE TABLE app.workspaces (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    name        text NOT NULL,
    slug        text NOT NULL,
    status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT workspaces_id_tenant_uk UNIQUE (id, tenant_id)   -- цель составных FK
);
CREATE UNIQUE INDEX workspaces_tenant_slug_uk ON app.workspaces (tenant_id, slug);

CREATE TABLE app.messages (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       uuid NOT NULL REFERENCES app.tenants(id) ON DELETE CASCADE,
    workspace_id    uuid NOT NULL,
    conversation_id uuid NOT NULL,
    direction       text NOT NULL CHECK (direction IN ('in','out')),
    author_user_id  uuid REFERENCES app.users(id) ON DELETE SET NULL,
    text            text,
    data            jsonb,
    created_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT messages_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT messages_conversation_fk FOREIGN KEY (tenant_id, workspace_id, conversation_id)
        REFERENCES app.conversations (tenant_id, workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT messages_content CHECK (text IS NOT NULL OR data IS NOT NULL),
    CONSTRAINT messages_id_scope_uk UNIQUE (tenant_id, workspace_id, id)  -- цель FK вложений
);

-- P0-1: регистрация операции переживает rollback бизнес-транзакции.
-- v1.2: + CHECK scope-pair, UNIQUE-цели для составных FK, trigger-страж переходов.
CREATE TABLE app.operations (
    operation_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id          uuid REFERENCES app.tenants(id) ON DELETE RESTRICT,
    workspace_id       uuid,
    command_namespace  text NOT NULL,
    idempotency_key    text NOT NULL,
    request_hash       bytea NOT NULL CHECK (octet_length(request_hash) = 32),
    status             text NOT NULL DEFAULT 'registered'
                       CHECK (status IN ('registered','executing','committed','failed','expired')),
    attempt_count      integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    registered_at      timestamptz NOT NULL DEFAULT now(),
    last_attempt_at    timestamptz,
    committed_at       timestamptz,
    resolved_at        timestamptz,
    CONSTRAINT operations_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE RESTRICT,
    CONSTRAINT operations_scope_pair CHECK ((tenant_id IS NULL) = (workspace_id IS NULL)),
    CONSTRAINT operations_committed_ts CHECK ((status='committed') = (committed_at IS NOT NULL)),
    CONSTRAINT operations_tenant_id_uk UNIQUE (tenant_id, operation_id),
    CONSTRAINT operations_receipt_meta_uk UNIQUE (
        operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash)
);
CREATE UNIQUE INDEX operations_tenant_idem_uk ON app.operations (tenant_id, command_namespace, idempotency_key)
    WHERE tenant_id IS NOT NULL;
CREATE UNIQUE INDEX operations_system_idem_uk ON app.operations (command_namespace, idempotency_key)
    WHERE tenant_id IS NULL;
CREATE INDEX operations_reconciliation_idx ON app.operations (status, registered_at)
    WHERE status IN ('registered','expired','failed');

-- v1.2: nullable tenant согласован с operations (system-level receipts);
-- составная FK по метаданным + триггер приравнивают receipt к operation.
CREATE TABLE app.operation_receipts (
    operation_id       uuid PRIMARY KEY REFERENCES app.operations(operation_id) ON DELETE RESTRICT,
    tenant_id          uuid REFERENCES app.tenants(id) ON DELETE RESTRICT,
    workspace_id       uuid,
    command_namespace  text NOT NULL,
    idempotency_key    text NOT NULL,
    request_hash       bytea NOT NULL,
    result_code        text NOT NULL,
    result_payload     jsonb,
    committed_xid      xid8 NOT NULL,
    committed_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT receipts_ws_fk FOREIGN KEY (workspace_id, tenant_id)
        REFERENCES app.workspaces (id, tenant_id) ON DELETE RESTRICT,
    CONSTRAINT receipts_meta_fk FOREIGN KEY (
        operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash)
        REFERENCES app.operations (
        operation_id, tenant_id, workspace_id, command_namespace, idempotency_key, request_hash)
        ON DELETE RESTRICT,
    CONSTRAINT receipts_scope_pair CHECK ((tenant_id IS NULL) = (workspace_id IS NULL))
);
CREATE UNIQUE INDEX receipts_tenant_idem_uk ON app.operation_receipts
    (tenant_id, command_namespace, idempotency_key) WHERE tenant_id IS NOT NULL;
CREATE UNIQUE INDEX receipts_system_idem_uk ON app.operation_receipts
    (command_namespace, idempotency_key) WHERE tenant_id IS NULL;
CREATE INDEX receipts_workspace_idx ON app.operation_receipts (workspace_id, command_namespace, committed_at);
CREATE INDEX receipts_retention_idx ON app.operation_receipts (committed_at);
```

### 6.5 Типовые дефекты v1.1 и их устранение (реестр v1.2)

| Дефект v1.1 | Исправление v1.2 | Проверка |
|---|---|---|
| OR-объединение permissive-политик: workspace-проверка не сужала tenant-доступ | одна политика `tenant_workspace_app` с AND, обе проверки привязаны к membership-строкам | RLS-02…RLS-06 |
| `aiws_readonly`: `FOR SELECT USING (true)` на клиентских таблицах + SELECT-грант на все таблицы | гранты отозваны; агрегатная аналитика через `fn_analytics_usage_monthly` + `analytics_grants` | RLS-31…RLS-36 |
| Оператор: любой валидный grant на tenant открывал все workspace | `support_grants.workspace_id`; политика сравнивает workspace строки с grant | RLS-21…RLS-23 |
| `support_grants_own FOR ALL`: оператор мог изменять собственные grants | SELECT-only политика; DML отозван; жизненный цикл — SECURITY DEFINER функции с авторизацией по членству `aiws_grant_admin` и аудитом | RLS-19/20/27…30, RLS-39 |
| Определение оператора только по GUC | authorization = членство роли `session_user`; GUC — идентификация для аудита | RLS-17/18/37…39 |
| `aiws_rls_helper` не имел SQL-грантов (функции неработоспособны) | явные минимальные гранты (в т.ч. колоночные на `users`) | SD-01, RLS-14 |
| FORCE RLS блокировал data-миграции migrator (политик нет) | политики `migrator_full USING (true)`; порядок миграций 13.9 | RLS-42 |
| Роли создавались, но не нормализировались (опасные атрибуты существующей роли остаются) | блок нормализации атрибутов + hygiene membersк + идемпотентный re-run | RLS-41, SD-03 |
| `executing` в статусах `operations` без формализации | trigger-страж допустимых переходов; `executing` — только внутри TX-2 | TM-08/14…18 |
| `ON CONFLICT` без inference-предиката для partial UK | два исполнимых варианта INSERT с `WHERE`-предикатом арбитра | TM-01…TM-07 |
| receipt мог нести чужие метаданные (только FK по operation_id) | составная FK (6 колонок) + триггер `fn_receipt_matches_operation` | TM-20…TM-25 |
| `receipts.tenant_id NOT NULL` при `operations.tenant_id NULL` | nullable согласованы; CHECK scope-pair; system dedup — partial UK | FK-01, TM-23…25 |
| `inbox/outbox/ledger/payops/snapshot_refs` ссылались на операции/родителей по голому UUID | составные ownership FK + UNIQUE-цели + scope-guard триггеры | FK-01…FK-10 |
| `RESET`/пустой GUC давал ошибку каста в политике | `NULLIF(current_setting(…, true), '')::uuid` — fail closed как 0 строк | RLS-01 |

**Реестр v1.3 (дефекты, найденные финальным аудитом v1.2):**

| Дефект v1.2 | Исправление v1.3 | Проверка |
|---|---|---|
| `tenants_operator_read`: `sg.tenant_id = id` — `id` резолвился в `sg.id` (всегда истина) | политика без подзапроса: `fn_support_grant_allows(id, NULL, fn_operator_from_session(), 'read')` | OP-01/05, OP-10 |
| `tm_operator_read`/`subs_operator_read`: `sg.tenant_id = tenant_id` — обе стороны во внутренней таблице | то же — типизированный параметр вместо корреляции | OP-02/03/06/07 |
| `fn_support_grant_allows`: workspace-грант открывал tenant-wide строки (`p_workspace IS NULL` → OR-ветка всегда истинна) | CASE-разделение: tenant-wide строка ⇔ tenant-wide грант; workspace-строка ⇔ wide или точный грант | SCOPE-01…11, RLS-NULL-01…04 |
| Идентичность issuer/approver из caller-settable `app.operator_id` | `session_user → operator_accounts.db_principal` (`fn_operator_from_session`); GUC-несовпадение/отсутствие привязки → 42501 | SPOOF-01…05 |
| Approver мог совпадать с бенефициаром гранта | CHECK `support_grants_approver_ne_operator` + отказ в `fn_approve_support_grant` | SPOOF-06 |
| Approve отозванного/истёкшего гранта | явные отказы 23514/22023; повторный approve — no-op | RLS-27/28, SPOOF-05 |
| `aiws_operator` имел UPDATE на `operator_accounts` (политика FOR ALL по GUC) | SELECT-only (`operator_self_read` по доверенной привязке); UPDATE-грант отозван | GRANT-03, SPOOF-01 |
| 13 составных FK `SET NULL` на NOT NULL ownership-колонках | column-list `SET NULL (<колонка>)`; для append-only ledger — `RESTRICT` | DELETE-01…14 |
| `support_grants.workspace_id` — bare-id FK | составной ownership FK → `workspaces (id, tenant_id)` | FK-11 |
| Membership-hygiene чистила только фиксированный список | allowlist-подход: всё, что не в разрешённом наборе пар, отзывается | ROLE-02…05, REPEAT-02 |


### 6.4 Типовые ошибки v1.0 и их устранение (реестр)

| Дефект v1.0 | Исправление v1.1 | Проверка |
|---|---|---|
| Индекс `operation_receipts` по несуществующей `scope_id` | receipts идентифицируются `(tenant_id, command_namespace, idempotency_key)`; scope неявно в ownership FK | сборка DDL на PG16/17 |
| `contacts`: повторное PRIMARY KEY | один PK + отдельный `contacts_id_scope_uk` | сборка |
| `messages`: составной FK без UNIQUE-цели | `conversations_id_scope_uk` + triple FK; `messages_id_scope_uk` для вложений | сборка + T3 |
| `projection_checkpoints`: `coalesce()` в PK | суррогатный PK + обычный UNIQUE по реальным колонкам; sentinel вместо NULL | сборка |
| `workspaces`: нет UNIQUE для составных FK | `workspaces_id_tenant_uk (id, tenant_id)` | сборка |
| expression index без скобок | `((data->>'external_id'))` | сборка |
| XID-значения в `bigint` | тип `xid8` для `committed_xid`, `last_xid` | T16a (bigint→xid8 не приводится) |

---

## 7. Transaction Manager (Unit of Work)

### 7.1 Контракт

Все бизнес-команды проходят через единый серверный Transaction Manager. Двухтранзакционная модель:

- **TX-1 «register»** — короткая транзакция durable регистрации операции.
- **TX-2 «execute»** — единственная бизнес-транзакция: fencing, авторизация, доменные изменения, audit, outbox, receipt.

Уровень изоляции TX-2 — `READ COMMITTED` (PostgreSQL default). Обоснование: все конкурентные инварианты защищены **явными блокировками строк** (`FOR SHARE`/`FOR UPDATE` на контрольных строках и claim-протоколами) и уникальными ограничениями, а не зависят от снапшота. `SERIALIZABLE` не используется: доля ложных `40001` на read-mostly сценариях не окупается. `REPEATABLE READ` для отдельных read-only аналитических запросов допустим.

### 7.2 Алгоритм команды (последовательность шагов)

```text
Шаг 0. Аутентификация: session/user/API key → principal (вне БД).
Шаг 1. Вычислить на сервере tenant/workspace context; не доверять ID из payload.
Шаг 2. Вычислить request_hash = sha256(canonical(request)) и idempotency_key
       (клиентский или сгенерированный по контракту команды).

TX-1 (короткая, только INSERT/SELECT по одной строке):
Шаг 3. Tenant-level команды:
       INSERT INTO operations (tenant_id, workspace_id, command_namespace,
       idempotency_key, request_hash) VALUES (...)
       ON CONFLICT (tenant_id, command_namespace, idempotency_key)
            WHERE tenant_id IS NOT NULL          -- inference = арбитр partial UK
       DO NOTHING RETURNING operation_id, status;
       System-level команды (scheduler/воркеры, отдельная роль):
       INSERT INTO operations (command_namespace, idempotency_key, request_hash)
       VALUES (...) ON CONFLICT (command_namespace, idempotency_key)
            WHERE tenant_id IS NULL DO NOTHING;
   3a. вставка удалась → operation_id создан; статус 'registered'.
   3b. конфликт: прочитать существующую строку.
       - request_hash совпадает И status='committed' → SELECT из operation_receipts,
         вернуть сохранённый результат (HTTP 200 с тем же payload). Конец.
       - request_hash совпадает И status IN ('registered','failed') → безопасный
         повтор: продолжить с шага 4 на том же operation_id (attempt_count++).
       - request_hash отличается → 409 Conflict (идемпотентность нарушена). Конец.
       - строка заблокирована параллельным TX-2 → ждать lock_timeout, затем
         вернуть 409 busy / повторить (см. 9.4 «параллельные повторы»).
COMMIT TX-1.

Шаг 4. Выполнить прикладную подготовку (валидация payload и т.п.) — вне БД.

TX-2 (единственная бизнес-транзакция; statement_timeout и lock_timeout заданы):
Шаг 5.  BEGIN (READ COMMITTED);
Шаг 6.  Установить контекст (v1.4): SELECT app.fn_actor_establish(key_id, nonce,
        until, actor_id, tenant_id, workspace_id, scope, signature) — подпись
        HMAC-SHA256 выпускается доверенным backend на этот запрос; для
        операторского доступа — app.fn_operator_establish(tenant, workspace,
        scope). GUC (app.actor_id/…, SET LOCAL) в v1.4 НЕ используются и не
        влияют на авторизацию; вызов до первого запроса к данным; на возврате
        соединения в пул — app.fn_actor_session_clear().
Шаг 7.  Fencing: SELECT generation, status FROM workspace_control
        WHERE workspace_id = ... FOR SHARE;   [для tenant-операций — tenant_control]
        проверить status='active' (и ожидаемую generation, если протокол команды
        её передаёт). Порядок блокировок: tenant_control → workspace_control →
        доменные строки. Нарушение → ROLLBACK, 409/503.
Шаг 8.  Авторизация: membership + роль + entitlement (читается в этой же TX).
Шаг 9.  Claim: UPDATE operations SET status='executing', last_attempt_at=now(),
        attempt_count=attempt_count+1
        WHERE operation_id=$1 AND status='registered';
        rowCount=0 → ROLLBACK; повторить шаг 3b (результат уже зафиксирован
        или операция разрешена reconciliation). Это fencing-шлюз для конкурирующих
        повторов и reconciliation.
Шаг 10. Доменные изменения (INSERT/UPDATE/DELETE по разделу 8).
Шаг 11. INSERT INTO audit_events (...);
        INSERT INTO transactional_outbox (... event_type, payload ...) для каждого
        внешнего эффекта.
Шаг 12. INSERT INTO operation_receipts (operation_id, ..., committed_xid =
        pg_current_xact_id(), result_code, result_payload);
        UPDATE operations SET status='committed', committed_at=now()
        WHERE operation_id=$1;
Шаг 13. COMMIT.
Шаг 14. SELECT результата из operation_receipts → вернуть клиенту подтверждённый
        успех (200).

Ошибки:
- бизнес-ошибка в шагах 8–12 → ROLLBACK: статус остаётся 'registered'
  ('executing' — не долговечный статус: он записан и откачен вместе с TX-2;
  долговечные статусы — registered/committed/failed/expired); клиенту 4xx/5xx;
  повтор с тем же idempotency_key безопасен.
- SQL-контракт машины состояний: раздел 7.7; идемпотентная регистрация и
  unknown COMMIT подтверждены тестами TM-01…TM-13 (раздел 20/23).
- потеря соединения на шаге 13 → Unknown COMMIT → раздел 9.
- ошибка до COMMIT TX-1 → операция не зарегистрирована; повторить TX-1
  (INSERT идемпотентен по UK).
```

### 7.3 Sequence diagram — успешная команда

```mermaid
sequenceDiagram
    participant C as Клиент
    participant TM as Transaction Manager
    participant DB as PostgreSQL

    C->>TM: POST /leads (Idempotency-Key K, payload P)
    TM->>TM: principal, tenant/ws context, request_hash=sha256(P)
    TM->>DB: TX-1: INSERT operations (K, hash) ON CONFLICT DO NOTHING
    DB-->>TM: operation_id, status=registered
    TM->>DB: COMMIT TX-1
    TM->>DB: TX-2 BEGIN · SET LOCAL context
    TM->>DB: SELECT ... FROM workspace_control FOR SHARE
    DB-->>TM: status=active, generation=g
    TM->>DB: UPDATE operations SET status='executing' WHERE status='registered'
    DB-->>TM: 1 row
    TM->>DB: INSERT leads · INSERT audit_events · INSERT transactional_outbox
    TM->>DB: INSERT operation_receipts (committed_xid=xid8) · UPDATE operations SET status='committed'
    TM->>DB: COMMIT TX-2
    TM->>DB: SELECT result FROM operation_receipts
    TM-->>C: 200 OK (committed result)
    Note over DB: outbox-worker доставляет внешний эффект после commit (at-least-once)

```

### 7.4 Что фиксирует каждая транзакция

| Транзакция | Данные | Переживает падение процесса? | Переживает rollback? |
|---|---|---|---|
| TX-1 | operations: намерение, key, hash, статус `registered` | да | — (коммитится явно) |
| TX-2 | домен + audit + outbox + receipt + статус `committed`/`executing` | да (если COMMIT дошёл до сервера) | `executing`/receipt/домен откатываются, `registered` остаётся |

### 7.5 Таймауты и лимиты (обязательные)

| Параметр | Значение (старт) | Смысл |
|---|---|---|
| `statement_timeout` (TX-2) | 5 s | бизнес-команда короткая |
| `lock_timeout` (TX-2) | 2 s | ожидание claim/fencing не зависает |
| `idle_in_transaction_session_timeout` | 30 s | защита от зависших сессий |
| TX-1 timeout | 1 s | только INSERT |
| max attempt_count | 10 | далее операция помечается failed при reconciliation |
| idempotency retention | 30 дней (конфигурируемо) | раздел 18.4 |

### 7.6 Connection pooling

- Прямые соединения приложения (один инстанс) или PgBouncer **transaction mode**.
- `SET LOCAL`/`set_config(..., true)` — transaction-local и совместимы с transaction pooling; session-level `SET` запрещён (контракт кода).
- При transaction pooling Role-фиксация: соединение выполняется под `aiws_app` (пул выделенный), `SET ROLE` не используется.
- `server_reset_query` / `discard all` — обязательно в session mode; в transaction mode — не требуется, но контроль `app.*` GUC-остатков обязателен тестом (раздел 20, R-14).

### 7.7 Машина состояний `operations` (формализована в v1.2; ужесточена в v1.4)

**Правила v1.4 (исполнимы, проверены SM-01…06 и IMM-00…13):**
- `attempt_count` увеличивается **ровно на 1** и **только** в claim-UPDATE TX-2: `UPDATE app.operations SET status='executing', attempt_count = attempt_count + 1 WHERE operation_id = $1 AND status='registered'`. Любой другой оператор (same-status UPDATE, переходы registered→failed|expired, failed|expired→registered|failed, executing→committed) обязан сохранять `attempt_count` неизменным — нарушение = 23514.
- Полная таблица допустимых переходов: `registered → executing | failed | expired`; `executing → committed`; `failed|expired → registered | failed`; `committed → *` запрещено (терминальное состояние). `executing` — только внутри TX-2 (откат TX-2 восстанавливает durable-значение без UPDATE).
- **Иммутабельность committed-операции**: после durable-commit не меняется ни одно поле (tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, operation_id, status, attempt_count, registered_at, last_attempt_at, committed_at, resolved_at) — триггер `fn_guard_committed_operation` (IMM-01…11). Receipts append-only: UPDATE/DELETE отняты и запрещены триггером для всех ролей (IMM-12/13).
- Поведение при таймауте/падении worker: попытка не фиксирует `executing` durably (rollback); reconciliation (раздел 9) возвращает `registered → failed | expired` без изменения attempt_count, bounded re-arm возвращает в `registered`; повторный claim инкрементирует ровно один раз (SM-05/06).

Историческая формализация v1.2:

Долговечные статусы: `registered`, `committed`, `failed`, `expired`. Статус `executing` существует **только внутри TX-2** (записывается claim-UPDATE и откатывается вместе с транзакцией; после ROLLBACK он не оставляет долговечного следа — TM-08).

| Переход | Кто/когда | Условие | Блокировка |
|---|---|---|---|
| `registered → executing` | TX-2, шаг 9 (claim) | `WHERE operation_id=$1 AND status='registered'` (rowCount=1) | строка `operations` FOR UPDATE (UPDATE сам берёт блокировку; конкуренты ждут lock_timeout) |
| `executing → committed` | TX-2, шаг 12, атомарно с INSERT receipt | та же TX-2; CHECK `committed ⟺ committed_at` | та же строка |
| `executing → registered` | **не переход**: ROLLBACK TX-2 восстанавливает долговечное значение | — | — |
| `registered → failed` | reconciliation | `attempt_count ≥ max_attempts` ИЛИ возраст > retention, после получения `FOR UPDATE` | `FOR UPDATE` (ждёт/пропускает живую TX-2) |
| `registered → expired` | reconciliation | возраст > command_timeout, команда не подлежит немедленному повтору | `FOR UPDATE` |
| `failed → registered`, `expired → registered` | повтор клиента / оператор | bounded re-arm: `attempt_count < max_attempts`; attempt_count монотонен | строка |
| `failed/expired → failed` | reconciliation, метаданные (resolved_at) | — | строка |
| `committed → *` | запрещено (терминальный) | — | trigger |

Все прочие переходы запрещены триггером `app.fn_guard_operation_transition` (ERRCODE 23514): `registered→committed` в обход claim, `failed→executing`, `committed→registered`, регрессия `attempt_count` — исполнимые SQL-примеры и негативные проверки: TM-14…TM-18.

```sql
-- claim (внутри TX-2): единственный вход в выполнение
UPDATE app.operations
   SET status='executing', last_attempt_at=now(), attempt_count=attempt_count+1
 WHERE operation_id=$1 AND status='registered';      -- rowCount=0 → уже зафиксировано/разрешено

-- commit результата (внутри той же TX-2, атомарно с receipt)
INSERT INTO app.operation_receipts (operation_id, ..., committed_xid=pg_current_xact_id(), ...);
UPDATE app.operations SET status='committed', committed_at=now()
 WHERE operation_id=$1;                              -- статус = 'executing' → легальный переход

-- bounded re-arm (отдельная короткая транзакция)
UPDATE app.operations SET status='registered'
 WHERE operation_id=$1 AND status='failed' AND attempt_count < 10;
```

---

## 8. Бизнес-сценарии (границы транзакций)

Общий шаблон каждого сценария — протокол раздела 7.2. Ниже для каждого сценария: actor, scope, проверки, ключевые блокировки, изменения, idempotency, внешний эффект, поведение при сбое. Сокращения: `WSS` = `SELECT ... FOR SHARE` на workspace_control, `TCS` = tenant_control FOR SHARE, `Claim` = шаг 9.

### S-01. Создание Lead
- **Actor:** пользователь (manager/admin) или API key. **Scope:** tenant+workspace (проверка workspace_memberships + entitlement `leads.max`).
- **Транзакции:** TX-1 `crm.leads.create` → TX-2.
- **Блокировки:** WSS (FOR SHARE). **Изменения:** INSERT leads; при наличии contact_id — проверка существования через ownership FK (структурная); INSERT lead_events (created); audit; outbox `lead.created` (для workflows/уведомлений).
- **Idempotency:** key = client-supplied или `(user, request)`; повтор с тем же key возвращает тот же lead.
- **Сбой:** rollback → registered; повтор безопасен. Outbox-эффекты только после commit.

### S-02. Создание Contact
- Аналог S-01, namespace `crm.contacts.create`; **UK** `(workspace_id, lower(email))` — конфликт → 409 с существующим id; при contact provided payload mismatch — явный конфликт idempotency.

### S-03. Входящий payment webhook (первичный)
- **Actor:** платёжный провайдер (ЮKassa). **Scope:** tenant+workspace определяется по `provider_payment_id`/pay_token — до контекста.
- **Транзакции:** TX-1w: INSERT transactional_inbox `(tenant, source='yookassa', external_event_id)` ON CONFLICT DO NOTHING → если конфликт: **HTTP 200 сразу** (событие уже принято; повтор не применяется). HTTP 2xx только после COMMIT TX-1w.
- **TX-2** (workspace: из invoice): Claim inbox (`UPDATE ... status='processing', claim_token, lease_until`), WSS, повторный GET статуса платежа по API провайдера **до** TX-2 (внешний вызов вне транзакции), затем в TX-2: claim-перевалидация `WHERE id AND claim_token=$tok AND status='processing'`; INSERT payment_operations (UK `(provider, provider_payment_id)` — дедуп); UPDATE invoices `status→paid` с CHECK-переходом; INSERT invoice_status_history; UPDATE subscription/entitlement при необходимости; audit; COMMIT.
- **Idempotency:** тройная — inbox UNIQUE, payment_operations UK provider+id, invoice state machine.
- **Сбой:** crash после TX-1w → inbox 'received', worker повторит; unknown COMMIT → retry worker'а по claim-протоколу; провайдер недоступен → inbox 'failed' с retry/backoff.

### S-04. Повторный payment webhook
- Тот же external_event_id → конфликт inbox UK → 200, без применения.
- Тот же provider_payment_id с **другим** event id → inbox принимается; TX-2 видит payment_operations уже `succeeded` → помечает inbox `applied` без повторного изменения invoice (дедуп по UK + state machine).

### S-05. Старт онлайн-оплаты (создание платежа в ЮKassa)
- **TX-1** `billing.payment.initiate` (idempotency_key клиента) → **TX-2**: WSS; INSERT payment_operations `initiated` + invoice `claimed`; outbox `payment.create_requested`; COMMIT. **Только после commit** outbox-worker вызывает ЮKassa (Idempotence-Key = operation id), сохраняет provider_payment_id в payment_operations (отдельная короткая транзакция воркера, conditional по claim_token).
- Потеря ответа ЮKassa → outbox retry; дедуп по Idempotence-Key провайдера.

### S-06. Изменение тарифа
- **Actor:** оператор Billing Admin (или billing workflow после оплаты).
- **TX-2:** TCS FOR UPDATE (tenant-level операция), проверка платежей/долга, UPDATE subscriptions: старая → cancelled, INSERT/UPDATE новая active (partial UK гарантирует единственность), UPDATE tenant_entitlements-кэша entitlements; audit + outbox `plan.changed`; COMMIT.
- Внешние эффекты (уведомления) — после commit.

### S-07. Резервирование AI usage
- **TX-2 short:** `pg_advisory_xact_lock(hashtextextended('quota:'||tenant_id,0))`; TCS; расчёт `available` (раздел 14.2); INSERT usage_reservations (UK ai_operation_id); COMMIT. Отказ если available < tokens.
- Внешний вызов AI — вне DB-транзакции, после commit TX-2.

### S-08. Settlement AI usage
- **TX-2 short:** тот же advisory lock; `UPDATE usage_reservations SET status='settled', tokens_settled=$A, settled_at=now() WHERE id=$1 AND status='reserved'` (rowCount=0 → повторный settlement: вернуть предыдущий результат); INSERT ai_usage_ledger charge (UK `(ai_operation_id,'charge',source_operation_id)`); при A > reserved — расчёт overage; COMMIT.

### S-09. Приглашение пользователя в Tenant
- **TX-2:** TCS; проверка лимита `users.active.max` (entitlement, счёт по tenant_memberships active); INSERT users (если новый) + INSERT tenant_memberships `invited`; outbox приглашение (email); audit; COMMIT.
- Приглашённый user НЕ получает доступ до accept (status invited).

### S-10. Удаление пользователя из Tenant
- **TX-2:** TCS FOR UPDATE; UPDATE tenant_memberships `status→suspended` (не физическое удаление: аудит и восстановление); CASCADE-эффекты ограничены: workspace_memberships удаляются (FK CASCADE); сессии инвалидируются на уровне приложения (outbox `user.removed`); attribution-колонки (assignee, author) остаются через ON DELETE SET NULL-семантику для будущего жёсткого удаления.
- Физическое удаление пользователя из `users` — отдельная privacy-операция (открытый вопрос Q-07, retention).

### S-11. Создание Workspace
- **TX-2:** TCS FOR UPDATE; проверка entitlement `workspaces.max`; INSERT workspaces + workspace_control (generation=1) + workspace_memberships (creator admin); audit + outbox; COMMIT.

### S-12. Отключение интеграции
- **TX-2:** UPDATE tenant_integrations `status→disabled, disabled_at=now()` (CHECK-инвариант); UPDATE secret_references — остаются (для re-enable) либо revoke по решению; outbox `integration.disabled`; audit; COMMIT.
- In-flight поллинг: воркеры проверяют статус подключения в транзакции записи; после commit новые записи отклоняются.

### S-13. Выполнение фоновой задачи
- Воркер: claim задачи (inbox-строки либо workflow scheduler по `last_run_at`) через SKIP LOCKED + claim_token (раздел 12); внешние вызовы — вне транзакции; результат — conditional update по claim_token; tenant/workspace context устанавливается в каждой TX-2 воркера; fencing обязателен так же, как для интерактивных команд.
- Повтор после crash: lease истекает → новый claim → attempts++; dead-letter после max_attempts.

### S-14. Повторная обработка Inbox
- Событие в `failed` с attempts < max → claim воркером по расписанию backoff (`next_attempt_at`). Повторная доставка **того же** события провайдером при уже applied → dedup UK → 200.
- Возврат из dead-letter — ручная операция оператора с записью audit (actor operator).

### S-15. Восстановление после сбоя
- При старте приложения: reconciliation-проход (раздел 9.6): registered-операции старше command timeout → разрешение; inbox/outbox с протекшим lease → возвращает в очередь; workspace_control в `unknown/recovering` → recovery runbook (раздел 10.3) с bump generation и записью recovery_log; PostgreSQL restart: все неподготовленные транзакции откатились автоматически — протокол не требует дополнительных действий (раздел 9.7).

---

## 9. Unknown COMMIT (переработано, P0-1)

### 9.1 Семантика проблемы

Потеря соединения во время COMMIT не доказывает ни фиксацию, ни откат. Информации клиента недостаточно; доказательство возможно только данными сервера. Требование: безопасно классифицировать исход каждой операции и исключить повторный бизнес-эффект.

### 9.2 Разделение понятий

| Понятие | Носитель | Транзакция |
|---|---|---|
| Регистрация намерения | `operations.status='registered'` | TX-1 |
| Выполнение бизнес-команды | `operations.status='executing'` + доменные изменения | TX-2 (внутри) |
| Фиксация результата | `operation_receipts` + `operations.status='committed'` | TX-2 |
| Доставка ответа клиенту | ответ HTTP после шага 14 | вне БД |
| Восстановление неопределённого исхода | reconciliation (9.6) | отдельные транзакции |

Ключевое свойство: `executing`, receipt и доменные изменения атомарны с `committed`. Состояние `operations.status` **после завершения любой TX-2** точно отражает исход: `committed` ⟺ TX-2 зафиксирована; `registered` (при отсутствии живой TX-2) ⟺ TX-2 не зафиксирована.

### 9.3 Доказательства исходов (что считается доказательством)

1. **Доказательство COMMIT:** строка в `operation_receipts` для operation_id. MVCC гарантирует видимость строки только после фиксации вставившей её транзакции. Это не «read-back бизнес-состояния»: читается специально спроектированный durable маркер, вставленный атомарно с результатом.
2. **Доказательство НЕ-COMMIT:** получена блокировка `FOR UPDATE` строки `operations` (после `lock_timeout`-ожидания) И статус `registered` И attempt не изменился. Если бы TX-2 была жива, она держала бы блокировку этой строки с шага 9 до COMMIT/ROLLBACK; получение блокировки означает её завершение; статус после её завершения не может быть `registered`, если она зафиксировалась.
3. **`pg_xact_status` — только диагностика**, не доказательство (см. 9.5).
4. Обычный read-back доменных данных (например, «лид существует») доказательством **не признаётся**.

### 9.4 Полное дерево поведения (15 требований ТЗ)

| # | Ситуация | Поведение |
|---|---|---|
| 1 | Предварительная durable-регистрация | TX-1 INSERT `operations` до TX-2; идемпотентна по UK |
| 2 | Устойчивый operation ID | uuid PK, генерируется на шаге TX-1 (или передаётся клиентом как вариант) |
| 3 | Idempotency key + request hash | UK `(tenant, namespace, key)`; hash — sha256 canonical request; конфликт hash → 409 |
| 4 | Отдельные состояния регистрации и результата | `operations.status` vs `operation_receipts` — разные сущности |
| 5 | Связь receipt с XID | `committed_xid xid8` записан в TX-2; диагностический, не решающий |
| 6 | Rollback TX-2 | `executing`/receipt/домен откатываются; `registered` остаётся; повтор команды с тем же key возобновляет операцию (T4) |
| 7 | COMMIT успешен, ответ потерян | статус `committed`, receipt есть; повтор клиента с тем же key → TX-1 конфликт → чтение receipt → тот же результат без мутации (T5/T6) |
| 8a | Разрыв до COMMIT (во время TX-2) | транзакция откатится при разрыве; `registered` остаётся; повтор → возобновление |
| 8b | Разрыв во время COMMIT | исход неизвестен клиенту; повтор с тем же key: если сервер зафиксировал → receipt; если нет → claim успешен и команда выполнится один раз (T7). Клиенту на первой ошибке — 503 + retry-same-key |
| 8c | Разрыв после COMMIT | эквивалент 7 |
| 9 | Рестарт приложения | незавершённые TX-2 откатились; `registered`-операции разрешаются reconciliation; inbox/outbox lease-протоколы самовосстанавливаются |
| 10 | Рестарт PostgreSQL | неподготовленные транзакции откатываются сервером (1PC); поведение как 9; prepared-транзакции отсутствуют (max_prepared_transactions=0) |
| 11 | Повторная доставка одного запроса | тот же key → receipt или возобновление; новый бизнес-эффект невозможен |
| 12 | Параллельные повторы | claim-UPDATE сериализует: второй повтор ждёт lock_timeout → после завершения первого видит `committed` → возвращает receipt (T7); либо 409 busy |
| 13 | Неизвестный результат XID | `pg_xact_status` NULL/in-progress — не влияет на протокол; решение только по строкам `operations`/receipts (9.5) |
| 14 | Длительное отсутствие reconciliation | клиентские повторы остаются безопасными неограниченно долго (proof: 7/8b не зависят от reconciliation); monitoring-алерт по возрасту `registered`; никакого авто-удаления зарегистрированных операций |
| 15 | Защита от повторного бизнес-эффекта | outbox события создаются только в TX-2 → committed ⇒ доставлены; не committed ⇒ их не существует; внешние вызовы вне TX не дают эффекта до commit |

**Exactly-once для внешних эффектов не заявляется:** доставка outbox — at-least-once; идемпотентность получателей обязательна.

### 9.4.1 Окна аварийного завершения (v1.2, каждый пункт — исполнимый тест)

| Окно | Долговечное состояние после падения | Восстановление | Повтор клиента |
|---|---|---|---|
| падение процесса **до COMMIT TX-1** | регистрации нет (INSERT не зафиксирован) | не требуется | повтор создаёт операцию (TX-1 идемпотентен по UK) |
| падение **после COMMIT TX-1, до TX-2** | `operations.status='registered'` | reconciliation/повтор: claim доступен | команда выполняется ровно один раз |
| падение **во время TX-2** (до COMMIT) | сервер откатывает TX-2 при разрыве соединения: `registered`, домен/audit/outbox/receipt отсутствуют | повтор/resciliation → claim | один бизнес-эффект |
| разрыв соединения **во время COMMIT TX-2** | либо `committed`+receipt, либо `registered` — исход классифицируется по строкам БД (9.3), не по догадкам клиента | повтор с тем же key → receipt, либо claim → выполнение | один бизнес-эффект (TM-11/12) |
| успешный COMMIT, **ответ потерян** | `committed`+receipt | повтор возвращает сохранённый результат без мутации | ноль новых эффектов (TM-11) |
| **одновременные** reconciliation и retry | reconciliation берёт `FOR UPDATE` (ждёт живую TX-2, с lock_timeout — пропускает); retry идёт через claim той же строки | решение принимается на актуальном статусе; двойное выполнение невозможно (TM-12/13) | — |

### 9.5 Ограничения `pg_xact_status(xid8)` (проверено на 16/17)

- Возвращает `in progress | committed | aborted` только пока статус не удалён из системы; для старых XID — **NULL** (официальная документация; окно не документировано как гарантия — полагаться нельзя).
- **Prepared-транзакции выглядят как `in progress`** — требуется сверка с `pg_prepared_xacts` (проверено P2-3).
- XID операции известен только если TX-2 зафиксировалась (`committed_xid` записан в ней же); при откате XID-значение недоступно → функция неприменима для разрешения «registered».
- Типовая ловушка: `bigint → xid8` и `xid → xid8` прямых приведений нет — только через `text` (проверено); колонки XID должны быть `xid8`.
- Вывод: `pg_xact_status` используется в monitoring/diagnostic-панели; протокол раздела 9 от него не зависит.

### 9.6 Алгоритм reconciliation

```text
Периодически (каждые 30 s) или по алерту:
1. SELECT operation_id FROM operations
    WHERE status IN ('registered','failed') AND registered_at < now() - command_timeout
    ORDER BY registered_at LIMIT 50;
2. Для каждой строки (отдельная транзакция):
   BEGIN; SET lock_timeout='5s';
   SELECT status, attempt_count, request_hash FROM operations
     WHERE operation_id=$1 FOR UPDATE;   -- блокировка: ждёт завершения живой TX-2
   повторное чтение после блокировки:
   - status='committed' → окончено; (обновить resolved_at) COMMIT;
   - status='registered':
       * attempt_count < max_attempts → оставить registered (клиент может повторить);
         resolved_at=NULL; COMMIT;
       * attempt_count >= max_attempts OR возраст > retention_threshold
         → UPDATE status='failed', resolved_at=now(); запись audit (system actor);
         COMMIT. Повтор команды с тем же key после 'failed' разрешён (возобновление),
         новый эффект по-прежнему не задвоится.
   - блокировка не получена (lock_timeout) → пропустить до следующего прохода.
3. Сверка receipt↔operations (инвариант целостности):
   receipts без committed-operations или наоборот → CRITICAL-алерт, ручное
   расследование (теоретически невозможен: обе записи в одной TX-2).
```

### 9.7 Sequence diagram — unknown COMMIT и восстановление

```mermaid
sequenceDiagram
    participant C as Клиент
    participant TM as Transaction Manager
    participant DB as PostgreSQL
    participant R as Reconciliation

    C->>TM: POST /leads (K, P)
    TM->>DB: TX-1 INSERT operations(K) → registered · COMMIT
    TM->>DB: TX-2 BEGIN ... claim executing ... домен ... receipt ... COMMIT
    Note over TM,DB: соединение разорвано во время COMMIT — исход неизвестен
    TM-->>C: 503 unknown outcome (retry с тем же K)
    C->>TM: POST /leads (K, P)  [повтор]
    TM->>DB: TX-1 INSERT operations(K) ON CONFLICT → read row
    alt сервер зафиксировал TX-2
        DB-->>TM: status=committed
        TM->>DB: SELECT receipt
        TM-->>C: 200 OK (исходный результат, без новой мутации)
    else сервер откатил TX-2
        DB-->>TM: status=registered
        TM->>DB: TX-2 повторно: claim → домен → receipt → COMMIT
        TM-->>C: 200 OK (ровно один бизнес-эффект)
    end
    Note over R: если клиент не повторяет: reconciliation через FOR UPDATE
    R->>DB: SELECT operations WHERE status='registered' AND age > timeout
    R->>DB: FOR UPDATE → получение блокировки доказывает завершение TX-2
    R->>DB: status='registered' → (max attempts) → failed, resolved_at

```

### 9.8 Prepared transactions (P0-2)

**Решение: основной вариант — без prepared transactions.** `max_prepared_transactions = 0` (default) в production-конфигурации.

1. **Достаточность 1PC:** протокол разделов 7–9 обеспечивает классификацию исходов и защиту от двойных эффектов средствами одной транзакции + durable ledger + reconciliation. Единственное окно неопределённости — время COMMIT — закрывается повтором клиента и/или reconciliation (доказано 9.4). Подготовленные транзакции сократили бы это окно только для случая «падение PostgreSQL между PREPARE и COMMIT» — при этом вводят класс отказов «in-doubt транзакция держит блокировки и переживает рестарты».
2. **Когда реально нужен 2PC:** несколько независимых авторитетных ресурсов в одной атомарной операции (вторая транзакционная БД, внешние XA-координаторы). В целевой архитектуре Transactional Core такой ресурс один — PostgreSQL. Поэтому **2PC не включается в обязательную архитектуру**.
3. **Последствия `max_prepared_transactions`:** 0 (default) — `PREPARE TRANSACTION` отклоняется ошибкой (проверено); >0 — in-doubt транзакции переживают рестарт, держат блокировки и блокируют vacuum-горизонт; требуют ручного разрешения.
4. **Мониторинг `pg_prepared_xacts`:** count > 0 — алерт WARN; самая старая `prepared` старше 15 минут — алерт CRITICAL. При max_prepared_transactions=0 любое появление строки означает внештатное вмешательство в конфигурацию.
5. **Ручное восстановление:** при in-doubt транзакции решает дежурный инженер (Technical Admin) **на основании durable-данных**: `operations.status` по признакам операции в gid/логах, наличие receipt, бизнес-контекст. `COMMIT PREPARED`/`ROLLBACK PREPARED` — только вручную, с записью в recovery_log и audit.
6. **Запрещено** автоматически принимать решение COMMIT/ROLLBACK по возрасту prepared-транзакции: подтверждено экспериментом (P2-6), что `pg_prepared_xacts` содержит только gid/prepared/owner/database и **не несёт сведений о бизнес-исходе**; подготовленная транзакция видна `pg_xact_status` как `in progress` (P2-3), что не различает «выполняется» и «застряла».
7. Если будущая фаза докажет необходимость 2PC — отдельное архитектурное решение с новым протоколом; текущий документ его не предписывает.

---

## 10. Fencing и generation

### 10.1 Механизм

- `tenant_control` / `workspace_control` — контрольные строки: `status` и монотонный `generation`.
- Каждая запись данных выполняется в TX-2 с `SELECT ... FOR SHARE` на контрольной строке и проверкой `status='active'` (и опционально ожидаемой generation). Отдельная проверка в приложении вне транзакции запрещена (TOCTOU).
- Quarantine/recovery: `UPDATE ... SET status='quarantined', generation=generation+1 ... FOR UPDATE` + обязательная строка в `recovery_log`.

### 10.2 Гарантия и её граница (честная формулировка)

- **Гарантия:** ни одна **новая** транзакция записи не может внести изменения после COMMIT операции quarantine (она увидит `status≠active` или новую generation).
- **Граница:** транзакции, начавшиеся до quarantine и удерживавшие `FOR SHARE`, завершаются естественно (drain). Оценка окна — `statement_timeout + lock_timeout` TX-2 (≤ 7 s на старте). Если требуется немедленная остановка in-flight — технически невозможна без prepared-транзакций или `pg_terminate_backend` (допустимая аварийная мера оператора: terminate бэкендов → откат их TX-2 → протокол раздела 9 обрабатывает исходы корректно).
- Проверено тестом T15: post-quarantine write отклонён, generation-bump и recovery_log записаны.

### 10.3 Восстановление (runbook)

1. Диагностика причины (алерт/инцидент); фиксация решения оператором.
2. `BEGIN; UPDATE workspace_control SET status='recovering' FOR UPDATE;` — новые записи приостановлены; запись recovery_log.
3. Сверка: registered-операции → reconciliation; inbox/outbox lease-сброс.
4. `UPDATE ... SET status='active', generation=generation+1; COMMIT;` — новый fencing-барьер; все «старые» ссылки/callbacks/воркеры, передающие прежнюю generation, отклоняются при передаче ожидаемой generation.
5. Append-only `recovery_log` даёт полный след смен.

---

## 11. Idempotency

### 11.1 Ключи и охват

- Каждая бизнес-команда имеет `(command_namespace, idempotency_key)` в scope tenant. Клиент может передавать свой ключ; иначе сервер генерирует устойчивый ключ по правилам команды (например, webhook: `source+external_event_id`).
- Request hash — sha256 канонизированного запроса. Полезная нагрузка ответа сохраняется в `operation_receipts.result_payload`.

### 11.2 Матрица повторов

| Повтор | Условие | Результат |
|---|---|---|
| тот же key, тот же hash, committed | receipt существует | 200 + сохранённый результат (T5/T6) |
| тот же key, тот же hash, registered/failed | предыдущая попытка не зафиксирована | возобновление: TX-2 повторно, attempt_count++ |
| тот же key, другой hash | — | 409 Conflict, мутации нет |
| параллельные, тот же key | claim-UPDATE сериализует | ровно один `executing`; остальные ждут/409 busy (T7) |
| webhook-событие повторно | inbox UK | 200 без применения (T8b) |
| settlement повторно | reservations status CAS | возвращает прежний итог, ledger-дубль невозможен по UK |

### 11.3 Retention

Receipts и operations хранятся дольше максимального периода повторов клиентов (старт: 30 дней; конфигурируемо). Unknown-исходы (registered) не удаляются; удаление только после разрешения исхода и истечения retention (18.4).

---

## 12. Inbox / Outbox и fencing воркеров (P1-2)

### 12.1 Контракты claim

Inbox (уникальность `(tenant_id, source, external_event_id)`):

```sql
-- claim: единственный владелец, lease, атомарно
WITH picked AS (
  SELECT id FROM app.transactional_inbox
   WHERE status IN ('received','failed')
     AND (lease_until IS NULL OR lease_until < now())
     AND (next_attempt_at IS NULL OR next_attempt_at < now())
   ORDER BY received_at
   FOR UPDATE SKIP LOCKED LIMIT 1
)
UPDATE app.transactional_inbox t
   SET status='processing', locked_by=$worker, claim_token=gen_random_uuid(),
       lease_until = now() + interval '30 seconds', attempts = attempts + 1
 WHERE t.id IN (SELECT id FROM picked)
RETURNING t.id, t.payload, t.claim_token;
```

Результат — **условная запись по токену** (fencing воркера):

```sql
-- применяется только если токен всё ещё наш (lease не был перекуплен)
UPDATE app.transactional_inbox
   SET status='applied', processed_at=now(), claim_token=NULL
 WHERE id=$1 AND claim_token=$token AND status='processing';
-- rowCount=0 → токен перекуплен: результат отбрасывается, эффект не применяется
```

Тот же протокол для `transactional_outbox` (claim по `(status, next_attempt_at)`, результат `delivered` по claim_token; `dead` после max_attempts).

Атомарность бизнес-данных и статуса обработки: если обработка inbox требует доменных изменений, они выполняются **в одной TX-2** с условным переводом статуса; если требуется внешний вызов провайдера (пример: GET статуса платежа ЮKassa), он выполняется до TX-2, а внутри TX-2 повторяется claim-валидация токена.

### 12.2 Доказательство: устаревший Worker A не может перезаписать результат B

Сценарий ТЗ:

1. Worker A claim'ит задачу: `claim_token=TA`, lease 30 s. (Атомарно, T8a.)
2. Lease A истекает (A завис на внешнем вызове).
3. Worker B claim'ит ту же задачу: предусловие claim — `lease_until < now()`, поэтому B возможен только после истечения; B записывает `claim_token=TB` **вместо** TA (единственный claim_token на строку).
4. Worker A продолжает работу и завершает внешний эффект.
5. A пытается записать результат: условный UPDATE `WHERE claim_token=TA AND status='processing'` → 0 строк → A обязан отбросить результат (T8c: подтверждено).
6. B записывает результат: `WHERE claim_token=TB` → 1 строка (T8d).

Возражение «B мог откатиться, вернув токен к A»: claim B — часть TX-2 B; откат B возвращает строку к состоянию «токен TA/processing», но тогда B **не внёс доменных изменений**, и успех A корректен (эффект применён ровно один раз — A). Единственность владельца токена в любой момент времени гарантируется тем, что claim — UPDATE той же строки, сериализуемый строковой блокировкой.

**Двойной внешний эффект A+B возможен** (оба сходили во внешний мир до записи результата) — это at-least-once семантика; получатель обязан быть идемпотентным (проверка статуса платежа по API провайдера в сценарии S-03 идемпотентна по построению). Exactly-once не заявляется.

### 12.3 Dead-letter и мониторинг

- `attempts >= max_attempts` → `status='dead'` (переход в отдельной транзакции, last_error сохранён).
- Алерты: длина очередей `received`/`failed`, возраст старейшего `processing` (застрявший lease), рост `dead`, p95 времени обработки.
- Retention: `applied`/`delivered` — 30 дней; `dead` — 90 дней (18.4).

---

## 13. RLS и безопасность (переработано в v1.2, доверенная идентичность и allowlist — в v1.3)

### 13.1 Роли PostgreSQL

| Роль | Атрибуты (нормализуются при каждом запуске) | Владение | Назначение |
|---|---|---|---|
| `aiws_migrator` | NOLOGIN, NOSUPERUSER, **без BYPASSRLS** | owner схемы и всех таблиц | DDL и data-миграции; FORCE RLS применяется и к owner — данные мигрируют через явные политики `migrator_full USING (true)` (13.9) |
| `aiws_app` | NOLOGIN, без BYPASSRLS, без memberships | ничего | runtime DML под одной permissive-политикой на таблицу (13.3) |
| `aiws_readonly` | NOLOGIN | ничего | **никаких SELECT-грантов на клиентские таблицы**; только платформенные каталоги (`plans`, `plan_versions`, `integration_catalog/versions`) и EXECUTE аналитической функции (13.8) |
| `aiws_operator` | NOLOGIN | ничего | support-консоль: `operator_grant_read` (FOR SELECT), `operator_grant_write` (FOR UPDATE, только scope=read_write); INSERT/DELETE — политик нет → запрещено; собственные grants — read-only |
| `aiws_rls_helper` | NOLOGIN, **BYPASSRLS** | owner всех SECURITY DEFINER функций | допустимость BYPASSRLS обоснована: все 11 функций без dynamic SQL, `SET search_path = app, pg_temp`, явные минимальные табличные и колоночные гранты, EXECUTE отозван у PUBLIC |
| `aiws_grant_admin` | NOLOGIN | ничего | членство LOGIN-роли персонала авторизует `fn_issue/_approve/_revoke_support_grant` и `fn_issue/_revoke_analytics_grant` |

Модель входа: администратор создаёт LOGIN-роли; каждая состоит ровно в одной функциональной роли (допускается задокументированное исключение — staff-логин с двумя ролями, как `op3_login` в 13.7); приложение подключается под логином и выполняет `SET ROLE` в функциональную роль. Приведение `session_user` → функциональная роль — доверенное провизионирование, не API.

**Allowlist memberships (v1.3, P0-6.2).** Скрипт содержит явный разрешённый набор пар `(группа, member)` — полный список допустимых членств в функциональных ролях данного развёртывания:

| Группа | Допустимые members |
|---|---|
| `aiws_app` | `app_login` |
| `aiws_readonly` | `ro_login`, `bi_login` |
| `aiws_operator` | `op_login`, `op2_login`, `op3_login` |
| `aiws_grant_admin` | `ga_login`, `ga2_login`, `op3_login` |
| `aiws_migrator`, `aiws_rls_helper` | **никто** (вход только `SET ROLE` из админ-сессии) |

При каждом применении скрипта любое членство в функциональных ролях, отсутствующее в allowlist, отзывается (включая членство «чужого» логина в `aiws_grant_admin` или `aiws_migrator`), и функциональная роль не может состоять в другой роли. Идемпотентность не сохраняет неизвестные привилегированные членства (ROLE-04/05, REPEAT-02). Развёртывание, добавляющее сервисный логин, обязано внести его в allowlist и — для операторских логинов — создать привязку `operator_accounts.db_principal` (13.4).

### 13.2 Установление контекста транзакции (v1.4: Trusted Actor Context)

**v1.4 отменяет GUC-механизм v1.3.** Контекст сессии устанавливается ТОЛЬКО через подписанный Trusted Actor Context:

- Доверенный backend после аутентификации пользователя подписывает каноническую строку `key_id|nonce|<unix-epoch until>|actor_id|tenant_id|workspace_id|scope` HMAC-SHA256 (секрет — в `app.actor_context_keys`, вне досягаемости runtime-ролей) и вызывает `app.fn_actor_establish(...)`; функция проверяет подпись, TTL ≤ `max_ttl_seconds`, одноразовость nonce, активность пользователя, и записывает строку в `app.actor_sessions` с привязкой `(backend_pid, pg_postmaster_start_time())`.
- RLS-политики читают контекст исключительно через `app.fn_session_actor_id()/fn_session_tenant_id()/fn_session_workspace_id()/fn_session_scope()`; отсутствие или истечение контекста = NULL → **0 строк** (fail closed, RLS-01).
- `set_config('app.actor_id'|'app.tenant_id'|'app.workspace_id'|'app.ws_scope'|'app.operator_id', …)` в v1.4 не влияет ни на одну проверку (ACT-06/08, SPOOF-01/02); GUC сохранены только как инертные legacy-имена.
- Операторский контекст — `app.fn_operator_establish(tenant, workspace, scope)` под доверенной привязкой `db_principal ↔ session_user` (13.4).
- Гигиена пула: `app.fn_actor_session_clear()` при возврате соединения; перезапуск сервера инвалидирует все строки (`server_start`).
- Таблицы TAC (`actor_context_keys`, `actor_context_nonces`, `actor_sessions`) — FORCE RLS без runtime-политик (deny-all), гранты отняты; модель угроз — THREAT_MODEL.md.

### 13.3 Политики (v1.2, операторский контур усилен в v1.3)

Для каждой workspace-scoped таблицы — **одна** permissive-политика для `aiws_app`; tenant И workspace проверяются совместно и обе привязаны к durable-членствам (не к «голым» GUC):

```sql
CREATE POLICY tenant_workspace_app ON app.<t> FOR ALL TO aiws_app
  USING (
    app.fn_actor_is_tenant_member(app.fn_session_actor_id(), <t>.tenant_id) -- durable membership
    AND (
      (app.fn_session_scope() = 'tenant'
         AND app.fn_actor_has_tenant_role(app.fn_session_actor_id(), <t>.tenant_id, 'manager'))
      OR (<t>.workspace_id = app.fn_session_workspace_id()
         AND app.fn_actor_is_workspace_member(app.fn_session_actor_id(), <t>.workspace_id, <t>.tenant_id))
    )
  )
  WITH CHECK ( <то же выражение> );
```
(v1.4: вместо `actor_guc`/`ws_guc` — подписанный контекст TAC; см. 13.2.)

- Tenant-глобальное окно (`scope='tenant'` в контексте TAC) требует роли manager+ **в этом tenant** (viewer не может расширить scope — RLS-05).
- Для tenant-глобальных таблиц (`users`, `tenants`, `tenant_memberships`, `subscriptions`) — индивидуальные политики; оператору требуется tenant-wide grant (`sg.workspace_id IS NULL`), workspace-grant их не открывает.

Оператор (для каждой workspace-scoped таблицы):

```sql
CREATE POLICY operator_grant_read ON app.<t> FOR SELECT TO aiws_operator
  USING (app.fn_support_grant_allows(<t>.tenant_id, <t>.workspace_id,
                                     app.fn_operator_from_session(), 'read'));
CREATE POLICY operator_grant_write ON app.<t> FOR UPDATE TO aiws_operator
  USING/WITH CHECK (app.fn_support_grant_allows(..., app.fn_operator_from_session(), 'read_write'));
-- INSERT/DELETE для aiws_operator: политик нет → запрещено политикой по умолчанию
```

`fn_support_grant_allows(p_tenant, p_workspace, p_operator, p_scope_needed)` проверяет durable-строку `support_grants`: тот же tenant, тот же operator (доверенный), `approved_at IS NOT NULL`, `revoked_at IS NULL`, `expires_at > now()`, достаточный scope действия (`read` или `read_write`) **и** покрытие владения строкой — проверка scope разделена на две независимые части (v1.3, S-5.2):

- строка tenant-wide (`p_workspace IS NULL`) ⇔ грант tenant-wide (`sg.workspace_id IS NULL`);
- строка workspace ⇔ грант tenant-wide ИЛИ грант именно этого workspace (`sg.workspace_id = p_workspace`).

Workspace-специфичный грант никогда не открывает tenant-wide строки; `read_write` не расширяет workspace-охват. Все ссылки на строку — типизированные параметры; коррелированные подзапросы с неоднозначными именами колонок в политиках запрещены контрактом (дефект v1.2 — 0.0 №1).

Специальные таблицы:
- `users`: `users_read` (self ИЛИ со-член того же tenant при условии, что и caller — член контекстного tenant), `users_insert` (self или manager для приглашения, S-09), `users_update` (только self; чувствительные колонки защищены отсутствием UPDATE-гранта), `users_operator_read` (tenant-wide grant для контекстного tenant + членство строки).
- `tenants`, `tenant_memberships`, `subscriptions`: операторские read-политики через `fn_support_grant_allows(tenant_id, NULL, …)` — tenant-global поверхности, требуют tenant-wide гранта (v1.3, дефект v1.2 устранён).
- `operator_accounts`: `operator_self_read` (FOR SELECT; строка = `fn_operator_from_session()`); UPDATE-политики нет — аккаунты и привязки управляются только migrator/админом (v1.3).
- `support_grants`: `support_grants_own_read` (FOR SELECT, строки `operator_id = fn_operator_from_session()`; DML отозван).
- `analytics_grants`: политик для app/operator нет — доступ только через функции.
- Каждая таблица: `migrator_full ... USING (true) WITH CHECK (true)` для `aiws_migrator` — FORCE RLS не блокирует миграции.

### 13.4 Доверие session-переменным (v1.3: операторская идентичность — доверенная привязка)

**GUC — НЕ доверенная идентификация.** Любая сессия может выполнить `set_config(...)`. Разделение:

1. **Авторизация** никогда не основана на GUC: (а) доступ к данным требует durable-строки членства (`tenant_memberships` / `workspace_memberships`) — подмена `app.tenant_id`/`app.workspace_id` без membership даёт 0 строк (RLS-03/04); (б) операторский доступ требует durable approved grant (RLS-17/18); (в) жизненный цикл grants требует членства `session_user` в `aiws_grant_admin` — `session_user` клиент изменить не может (RLS-41).
2. **Операторская идентичность (v1.3, S-5.3)** — НЕ caller-settable GUC. Модель привязки «аутентифицированный PostgreSQL-принципал → операторский аккаунт»: (а) каждому доверенному оператору — отдельный LOGIN-принципал; (б) защищённое соответствие — `operator_accounts.db_principal` (+ `status`), управляется только migrator/DB-админом; (в) `app.fn_operator_from_session()` (SECURITY DEFINER, владелец `aiws_rls_helper`) резолвит оператора по `session_user`; (г) runtime-роли не могут менять соответствие (нет DML-грантов); (д) все операторские политики и функции жизненного цикла получают оператора только через эту функцию; (е) v1.4: `app.operator_id` GUC игнорируется полностью — идентичность только из привязки; отсутствие привязки (`db_principal IS NULL` или `status <> 'active'`) — отказ 42501 (SPOOF-01…05, ACT-16). Подмена GUC, вызов от чужого имени, `SET ROLE` в привилегированную роль, отозванная и отсутствующая привязка — ни один сценарий не позволяет выдать, подтвердить или отозвать грант от имени другого оператора.
3. **Идентификация end-user (v1.4)** — только через подписанный TAC (13.2). PostgreSQL сам проверяет HMAC-подпись, одноразовость nonce, срок и привязку к backend-процессу; runtime-сессия не может ни выбрать UUID другого пользователя, ни подделать/переиграть/продлить контекст (ACT-01…07). Граница сместилась: компромисс процесса backend = получение валидных токенов (THREAT_MODEL §4); PostgreSQL больше не доверяет сессионным переменным.
4. Компрометация доверенного серверного слоя (или DB-админа, управляющего привязками) = компромисс модели (как и любой BaaS); это граница угрозы, а не достаточность RLS.

### 13.5 SET ROLE и логины (проверено; v1.5 — полный контракт LOGIN-ролей)

- `SET ROLE` проверяет членство относительно `session_user`; runtime-логины не являются членами привилегированных ролей → `SET ROLE aiws_migrator/aiws_rls_helper` отклоняется (RLS-41, LR-16).
- Суперпользовательские сессии — только bootstrap/миграции, не runtime.
- Нормализация функциональных ролей при каждом применении скрипта: NOLOGIN/NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOREPLICATION/BYPASSRLS переутверждаются; лишние memberships runtime-ролей в привилегированных отзываются; повторное применение идемпотентно (SD-03).
- **v1.5 (P0-LR): контракт LOGIN-ролей — §13.5a ниже.**

### 13.5a Контракт LOGIN-ролей (v1.5, P0-LR)

**Инвентаризация (из самого `txcore_security.sql`, не по памяти).** Разрешённые LOGIN-роли развертывания:

| Роль | LOGIN | SUPERUSER | BYPASSRLS | CREATEROLE | CREATEDB | REPLICATION | Членства (единственно допустимые) | Допустимо |
|---|---|---|---|---|---|---|---|---|
| `app_login` | да | false | false | false | false | false | `aiws_app` | да |
| `op_login` | да | false | false | false | false | false | `aiws_operator` | да |
| `op2_login` | да | false | false | false | false | false | `aiws_operator` | да |
| `op3_login` | да | false | false | false | false | false | `aiws_operator` + `aiws_grant_admin` | да (dual-role staff, явное исключение) |
| `ro_login` | да | false | false | false | false | false | `aiws_readonly` | да |
| `bi_login` | да | false | false | false | false | false | `aiws_readonly` | да |
| `ga_login` | да | false | false | false | false | false | `aiws_grant_admin` | да |
| `ga2_login` | да | false | false | false | false | false | `aiws_grant_admin` | да |
| `aiws_rls_helper` | NO | false | **true** | false | false | false | без членов | да — единственное обоснованное исключение: владелец SECURITY DEFINER-функций с фиксированным search_path, без dynamic SQL и минимальными табличными грантами |
| `aiws_migrator` | NO | false | false | false | false | false | без членов | да |

INHERIT/SET: LOGIN-роли создаются с INHERIT (привилегии GROUP-членств применяются автоматически); `SET ROLE` в свои GROUP-членства разрешён и является частью модели (персоны тестов), в `aiws_migrator`/`aiws_rls_helper` и любые неразрешённые роли — запрещён (LR-16). Вспомогательные роли: `evil_login` — только тестовая PERSONA без членств и привилегий.

**Политика безопасности LOGIN-ролей (`txcore_security.sql` §1c, выполняется при каждом применении):**
1. **Атрибуты нормализуются, не предполагаются**: `ALTER ROLE … LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`; затем верификация из `pg_roles`.
2. **Членства до точного контракта**: неразрешённые членства (любые роли вне таблицы выше, включая `pg_read_all_data`, `pg_signal_backend` и др. `pg_*`-псевдороли и произвольные промежуточные роли) — REVOKE; отсутствующие разрешённые пары — GRANT.
3. **Транзитивные привилегии**: рекурсивный обход `pg_auth_members` от каждой LOGIN-роли; достижимость любой роли вне собственных GROUP-членств = нарушение; функциональные роли не могут быть членами других ролей (§1b).
4. **Прямые привилегии запрещены**: ноль прямых ACL LOGIN-ролей в `app` (таблицы/колонки/последовательности/функции/схема) — доступ только наследуемый через GROUP; прямой `GRANT` (в т.ч. на `actor_sessions`, `actor_context_keys` и другие доверенные объекты TAC, и на SECURITY DEFINER-функции) является drift и отзывается.
5. **Fail-closed**: после remediation верификация проверяет фактическое состояние; неизвестная привилегированная LOGIN-роль (вне контракта, исключение — `postgres`) прерывает применение скрипта целиком (транзакция откатывается, ничего не применяется); молча сохранить опасное состояние невозможно.
6. **Требования к прямым GRANT**: prod-миграции не выдают привилегий LOGIN-ролям напрямую; новые учётные записи персонала вводятся изменением контракта (SECURITY_CONTRACT §1b) и матрицы тестов, не ручными GRANT.

**Доказательства (LR-01…17, REPEAT-01…03):** инвентаризация живого каталога (LR-01…04); устранение дрейфа SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB с фактической проверкой невозможности использовать полномочие (LR-05…08); дрейф REPLICATION с реальным отказом REPLICATION-соединения по wire-протоколу — при активном дрейфе соединение принимается (положительный контроль), после нормализации отказывается (LR-17, v1.5.1); неразрешённые членства и `pg_*` (LR-09/10); транзитивная цепочка через промежуточную роль (LR-11); прямой GRANT на TAC-таблицу (LR-12); прямой EXECUTE на SECURITY DEFINER-функцию (LR-13); комбинированный drift + детерминизм снапшота (LR-14); fail-closed abort при неизвестной привилегированной LOGIN (LR-15); матрица SET ROLE для всех 8 ролей (LR-16). Важно: негативные тесты фиксируют не «SQL выполнился без ошибки», а фактическую невозможность получить запрещённое полномочие.

### 13.6 SECURITY DEFINER функции (полный реестр)

| Функция | EXECUTE | Назначение |
|---|---|---|
| `fn_actor_establish` (v1.4) | aiws_app | установка TAC-контекста: HMAC-проверка, nonce, TTL, запись actor_sessions |
| `fn_actor_session_clear` (v1.4) | aiws_app, aiws_operator, aiws_migrator | сброс контекста текущего backend (гигиена пула) |
| `fn_operator_establish` (v1.4) | aiws_operator | операторский контекст под доверенной привязкой (без grant-проверки: RLS сам якорится на гранты) |
| `fn_session_context` / `fn_session_actor_id` / `fn_session_tenant_id` / `fn_session_workspace_id` / `fn_session_scope` (v1.4, INVOKER) | aiws_app, aiws_operator | чтение собственного контекста для RLS-политик (переменные сессии v1.4) |
| `fn_operator_from_session` (v1.3) | aiws_operator, aiws_grant_admin, aiws_rls_helper | доверенная идентичность: `session_user → operator_accounts.db_principal` |
| `fn_assert_trusted_operator` (v1.3) | aiws_grant_admin | внутренний страж жизненного цикла: отказ при отсутствии привязки (v1.4: GUC-сверка удалена — GUC инертны) |
| `fn_actor_is_tenant_member` | aiws_app, aiws_operator | членство для политик |
| `fn_actor_is_workspace_member` | aiws_app, aiws_operator | ws-членство для политик |
| `fn_actor_has_tenant_role` | aiws_app, aiws_operator | ранг роли (viewer/manager/tenant_admin) |
| `fn_support_grant_allows` | aiws_operator | проверка durable grant (scope/срок/отзыв/подтверждение/workspace) |
| `fn_user_change_password` | aiws_app | смена пароля с доказательством старого хэша; колоночные гранты только `pass_hash/pass_salt/updated_at` |
| `fn_analytics_usage_monthly` | aiws_readonly | агрегаты по ledger, gate по `analytics_grants` (tenant + `session_user`) |
| `fn_issue_support_grant` / `fn_approve_support_grant` / `fn_revoke_support_grant` | aiws_grant_admin | жизненный цикл support-доступа + аудит |
| `fn_issue_analytics_grant` / `fn_revoke_analytics_grant` | aiws_grant_admin | жизненный цикл BI-доступа + аудит |

Общие инварианты: владелец — `aiws_rls_helper` (22 функции в v1.4: 13 из v1.3 + 9 TAC/контекста; `fn_session_context/fn_session_*` — намеренно SECURITY INVOKER, строку ограничивает RLS `actor_sessions_self`); `SET search_path = app, pg_temp` — `pg_temp` замыкает путь и не может затенить доверенные объекты (SD-03: shadow-таблица в `pg_temp` не влияет); ноль dynamic SQL; `REVOKE ALL ... FROM PUBLIC` на каждую функцию; helper не имеет ни одного гранта, кроме перечисленных явно (включая колоночные на `users` и SELECT `(id, db_principal, status)` на `operator_accounts`); привилегированные функции проверяют `pg_has_role(session_user, 'aiws_grant_admin', 'member')` и берут личность из доверенной привязки (13.4), а не из GUC. Статус-стражи (`fn_reject_mutation`, `fn_receipt_matches_operation`, `fn_guard_operation_transition`, scope-guard'ы) — SECURITY INVOKER, владелец `aiws_migrator`.

### 13.7 Жизненный цикл support-доступа (v1.3: доверенная идентичность + усиленное подтверждение)

Машина состояний grant: **issued** (`approved_at IS NULL`, `revoked_at IS NULL`) → **approved** (`approved_by/approved_at` установлены) → **revoked** (`revoked_at` установлен, терминально); **expired** — производное состояние (`expires_at <= now()`), строка не меняется. Допустимые переходы и их стражи:

- `issued → approved`: только `fn_approve_support_grant`; approver — оператор, привязанный к `session_user` (13.4), должен отличаться от **issuer** (CHECK `approved_by <> granted_by` + проверка в функции) и от **бенефициара** (CHECK `support_grants_approver_ne_operator` + проверка в функции — v1.3); грант не отозван и не истёк (отказ 23514/22023); повторный approve — no-op `false`.
- `issued|approved → revoked`: только `fn_revoke_support_grant`; повторный revoke — no-op `false`; отзыв терминален, отозванный грант нельзя approve (23514) и нельзя «оживить» прямым UPDATE (DML отозван у всех runtime-ролей).
- **v1.4 (SGR-01…15)**: полный lifecycle проверен на чистом операторе без побочных грантов: отсутствие гранта/неутверждённость → 0 строк; утверждение другим grant-admin → доступ появляется; **отзыв единственного действующего гранта → доступ исчезает**; **истечение единственного гранта → доступ исчезает** (backdating запрещён CHECK — проверяется коротким TTL); повторный revoke не восстанавливает доступ; re-approve отозванного запрещён; workspace-грант не открывает другой workspace; tenant-wide открывает только свой tenant и только свой scope; READ не пишет; WRITE не открывает административные операции; оператор не выдаёт и не утверждает грант себе; issuer ≠ approver ≠ beneficiary.
- **v1.4 (SGR-15, гонка)**: конкурентные транзакции approve и revoke одного гранта сериализуются `FOR UPDATE` на строке гранта; финальное состояние детерминировано — отозванный грант никогда не становится действующим в результате гонки (допустимые исходы approve: ok/23514/lock-timeout, revoke: ok).
- Выдача: `fn_issue_support_grant` создаёт неактивную строку; self-issue (оператор выдаёт грант сам себе) запрещён 23514 (v1.3); всё аудируется в `audit_events` (`support_grant.issued/approved/revoked`).

Оператор не может создать/расширить/продлить/отозвать/подтвердить ни чужой, ни собственный grant: DML-гранты отозваны, политик записи нет (RLS-29/30), изменение `expires_at`/scope прямым UPDATE невозможно (RLS-30). Авторизация — только членство `session_user` в `aiws_grant_admin` (allowlist 13.1); идентичность — только доверенная привязка (13.4).

### 13.8 Аналитический доступ (BI)

Глобального чтения клиентских данных не существует: `aiws_readonly` имеет SELECT только на платформенные каталоги. Тенант-Scoped агрегаты — `fn_analytics_usage_monthly(p_tenant)`: возвращает period/tokens/requests из `ai_usage_ledger` и только при живой строке `analytics_grants` для пары `(tenant, session_user)`; row-level данные недоступны в принципе (RLS-31…RLS-36). Расширение агрегатов — новые SECURITY DEFINER функции с тем же gate, не прямые SELECT.

### 13.9 Безопасный порядок миграций

1. DDL-миграции от имени owner (`aiws_migrator`).
2. Data-миграции — от имени `aiws_migrator` под политиками `migrator_full` в явных транзакциях с `statement_timeout`/`lock_timeout`; **FORCE RLS не отключается**, BYPASSRLS runtime-ролям не выдаётся, `row_security = off` не используется.
3. Повторное применение `txcore_security.sql` нормализует роли и политики (SD-03: дрейф атрибутов/политик = 0).

## 14. Billing и AI usage (P1-1)

### 14.1 Сущности

`plans` → `plan_versions` (entitlements jsonb) → `subscriptions` (partial UK — одна активная на tenant) → квоты. Учёт: `usage_reservations` (резерв) + `ai_usage_ledger` (append-only факт/коррекция). `ai_operation_id` — устойчивая идентичность всего цикла reserve→call→settle (UK).

### 14.2 Математика квоты (однозначная)

Для tenant T, периода P (например календарный месяц) и лимита `L = entitlement(T, 'ai.period_tokens', P)`:

```text
settled_used(T,P)  = Σ ledger.direction='charge' (tokens_in+tokens_out)·requests, period=P
                     − Σ ledger.direction='correction' (модуль коррекции)
active_reserved(T) = Σ reservations.status='reserved' AND expires_at > now().tokens_reserved
available(T,P)     = L − settled_used(T,P) − active_reserved(T)
```

Инвариант транзакционности: резерв/сеттл изменяют `available` только внутри транзакции, сериализованной `pg_advisory_xact_lock(hashtextextended('quota:'||tenant_id, 0))`. Отсюда:

- **Reserve разрешён ⟺ available ≥ tokens_reserved** (проверяется в той же заблокированной транзакции) — двойное резервирование, приводящее к превышению квоты, невозможно: T9 (3 параллельных резерва по 400 при L=1000 → ровно 2 успеха).
- **Settle(A)**: `UPDATE reservations SET status='settled', tokens_settled=A WHERE id AND status='reserved'` (CAS: повторный settlement — rowCount=0 → вернуть прежний результат). После settle: активный резерв уменьшился на R, charge вырос на A.
- **A > R (превышение резерва):** фактическое потребление больше резерва. Политика по умолчанию: charge = A, флаг overage в ledger-строке, алерт; новая резервация видит уменьшившийся available. Альтернативная жёсткая политика (отказ набора > резерва) — конфигурация, не меняет математику.
- **Поздний результат после expiration:** expired-резерв не входит в active_reserved (квота «освободилась»); поздний settle пишет charge с `source_operation_id` (UK исключает дубль) и, если теперь settled_used > L, — direction='correction' отрицательной компенсации не создаётся: overage фиксируется как факт с алертом (продуктовое решение — открытый вопрос Q-08).
- **Неопределённый результат AI-вызова:** после окна таймаута операция считается потребившей tokens_reserved (консервативно: charge = reserved, направление 'charge', источник `reconciliation`); поздний фактический результат от провайдера → корректирующая запись direction='correction' на разницу. Все записи append-only, итог пересчитывается суммой.

**Расчёт доступной квоты детерминирован в любой момент времени** и не может быть превышен гонками reserve/settle — оба пути проходят advisory-лок и пересчитывают available внутри одной транзакции.

### 14.3 Порядок блокировок (глобальный, против deadlock)

```text
1. pg_advisory_xact_lock('quota:'||tenant_id)      [только billing-операции]
2. tenant_control FOR SHARE/UPDATE                 [fencing]
3. workspace_control FOR SHARE/UPDATE              [fencing]
4. operations row FOR UPDATE                       [claim]
5. доменные строки (invoices, subscriptions, …)    [конкретные, в порядке PK]
```

Нарушение порядка запрещено контрактом. Advisory-лок держат только короткие транзакции (reserve/settle/plan change) — очереди не создаются.

### 14.4 Reconciliation после перезапуска

Резервы с `expires_at < now()` и `status='reserved'` → помечаются `expired` (без ledger-записи: консервативное списание в 14.2 только для операций с доказанным вызовом; политика различается конфигом `on_expired_reserve: release|charge`). Отдельный воркер с advisory-локом и батчами.

---

## 15. Integrations и secrets

- Каталог платформы (`integration_catalog`, `integration_versions`) — control-plane, версии и scopes; Tenant подключает только каталогизированные интеграции.
- `tenant_integrations` — подключение Tenant (статусы enabled/disabled/revoked, CHECK-инварианты timestamps).
- `secret_references` — ссылки на credentials во внешнем зашифрованном хранилище. На переходный период внешнее хранилище — существующий secrets vault (AES-256-GCM файлы, `AIWS_MASTER_KEY`, fail-closed в production); миграция в KMS — отдельная задача (Q-09). Plaintext в таблицах запрещён структурой: колонки для секретов не существуют.
- `integration_cursors` — durable курсоры поллинга вместо secrets-блоков; `public_routes` — реестр публичных маршрутов вместо default-kv.
- Отключение интеграции: транзакция S-12 + воркеры проверяют статус в TX записи.
- Отзыв ключа провайдером: secret_references.rotated_at/key_version поддерживают ротацию без downtime.

---

## 16. Snapshots и blobs

### 16.1 Публикация blob + бизнес-состояние

Создание blob и первой ссылки атомарно в одной TX-2 (INSERT blobs + INSERT message_attachments/document_attachments + доменная строка). Rollback убирает всё вместе. Для outbox-публикования внешнего файла — blob-row committed в TX-2, загрузка в object storage — outbox-эффект (at-least-once, retry); чтение до фактической загрузки — 404 с последующим успехом (допустимо) либо `pending`-флаг.

### 16.2 GC без refcount (урок dc168b9)

Blob удаляем только при **всех** условиях (один запрос, отдельная транзакция с advisory-локом GC):

```sql
DELETE FROM app.blobs b
 WHERE b.gc_after < now()
   AND NOT EXISTS (SELECT 1 FROM app.message_attachments m WHERE m.blob_id=b.id)
   AND NOT EXISTS (SELECT 1 FROM app.document_attachments d WHERE d.blob_id=b.id)
   AND NOT EXISTS (SELECT 1 FROM app.snapshot_blob_refs s WHERE s.blob_id=b.id)
 RETURNING b.id;
```

- `ON DELETE RESTRICT` от таблиц-связей — вторая линия защиты.
- Grace period `gc_after` (default 7 дней) покрывает: неоконченные TX-2 (blob-insert участвует в транзакции — сам не мог бы остаться), лаг write-behind legacy, клиентские черновики.
- Не используется refcount/ссылки из последнего снимка (корневая причина класса dc168b9).
- Удаление workspace — CASCADE, включая blobs (безопасно: владелец исчез целиком).
- Hotfix `dc168b9` дефекта GC blobs **не входит в main** (проверено: коммит отсутствует в истории main @ 13a13dcd) — дефект активен в текущей кодовой базе; в рамках этой задачи не исправляется (см. 19.4).

### 16.3 Legacy workspace_snapshots

Только для переходного периода (раздел 19): JSONB-снимки per-workspace + таблица ссылок на blobs; запись после завершения миграции шага 6 запрещена; таблицы удаляются на шаге 9.

---

## 17. Projections

- `search_documents` — полнотекстовый индекс (tsvector 'russian', GIN), per-workspace.
- Обновление — асинхронный воркер из outbox-событий с checkpoint в `projection_checkpoints` (`last_position`, `last_xid xid8`); применительно идемпотентно (UPSERT по `(workspace_id, doc_key)`).
- Rebuild: полный пересбор из авторитетных таблиц по workspace (существующий паттерн `replaceAll`), checkpoint сбрасывается; rebuild безопасен при живом трафике (UPSERT-семантика).
- Проекции **не** являются источником истины для платежей, membership, квот; сбой projection-воркера не влияет на TX-2 (только отставание поиска).
- Для каждой проекции обязательны: имя, checkpoint-схема, процедура rebuild, мониторинг лага. Аналитические представления — будущая фаза (Q-10).

---

## 18. Performance и эксплуатация

### 18.1 Пулинг и таймауты

- Раздел 7.5/7.6: statement/lock/idle timeouts, transaction pooling, SET LOCAL-совместимость.
- Пул приложения: min 2 / max 10 (старт, один инстанс); для воркеров — отдельный малый пул (2–4).

### 18.2 Индексы

Сводка горячих индексов (полный перечень в DDL):

| Таблица | Индекс | Запрос |
|---|---|---|
| operations | `(status, registered_at) WHERE registered/expired/failed` | reconciliation |
| operation_receipts | UK idem; `(committed_at)` | идемпотентность, retention |
| transactional_inbox | `(status, lease_until, received_at) WHERE received/failed` | claim |
| transactional_outbox | `(status, next_attempt_at) WHERE pending/failed` | claim |
| leads | `(workspace_id, updated_at)`, `(workspace_id, stage)`, external-UK | списки, воронка, импорт |
| messages | `(workspace_id, conversation_id, created_at)` | лента диалога |
| ai_usage_ledger | `(tenant_id, period_key, direction)` | расчёт available |
| usage_reservations | `(tenant_id, expires_at) WHERE reserved` | active_reserved |
| invoices | UK number, UK pay_token, partial provider_payment_id | оплата, вебхук |
| audit_events | `(tenant_id, occurred_at)` | аудит-разрезы |

### 18.3 Партиционирование (P0-4, переработано)

**Решение: на старте — обычные таблицы без партиционирования** (все семь групп). Основания:

1. Проверенные ограничения PostgreSQL: на партиционированной таблице PK/UK обязан включать ключ партиционирования (официальная документация; эксперимент P4-1 — RANGE + UK без ключа отклоняется).
2. RANGE по `occurred_at` для `ai_usage_ledger` **несовместим** с требованием глобальной дедупликации settlement `(ai_operation_id, direction)`: UK пришлось бы расширять `occurred_at`, и дедуп перестаёт быть глобальной гарантией (дубль с другим timestamp стал бы валиден) — неприемлемо.
3. FK на партиционированные таблицы требуют PK с ключом партиционирования; ссылки payments→ledger стали бы невозможны (P4-3).
4. Ожидаемые объёмы на старте (единицы tenants, тысячи операций/день) на порядки ниже порогов, где партиционирование окупается.

**Вариант на будущее (если пороги достигнуты):**

| Таблица | Схема | Условие ввода |
|---|---|---|
| `ai_usage_ledger` | HASH `(ai_operation_id)`, PK `(id, ai_operation_id)`, UK `(ai_operation_id, direction)` — глобальная дедупликация сохраняется (проверено P4-4/P4-5) | таблица > 100 GB или retention-DELETE создаёт bloat, с которым не справляется autovacuum (monitoring: dead tuples > 20% sustained) |
| `audit_events` | RANGE `(occurred_at)` monthly, PK `(id, occurred_at)`; UK не нужен (append-only, дедуп не требуется, FK-целей нет) | > 200 GB или retention-окно > 12 мес |
| `transactional_inbox/outbox` | остаются обычными; pruning — DELETE батчами; RANGE возможен по `received_at` с PK `(id, received_at)`, но dedup-UK `(tenant, source, external_event_id)` тогда требует отдельной не-партиционированной dedup-таблицы | очередь > 50 млн живых строк |

Retention/удаление старых партиций: `DETACH PARTITION CONCURRENTLY` + архив/`DROP`; миграции партиций — без длинных блокировок (CONCURRENTLY-варианты обязательны).

### 18.4 Retention (стартовые значения, конфигурируемые)

| Данные | Срок | Способ |
|---|---|---|
| operation_receipts + committed operations | 30 дней после commit | DELETE батчами по committed_at |
| operations failed/expired | 30 дней после resolved | DELETE |
| inbox applied | 30 дней | DELETE батчами |
| outbox delivered | 30 дней | DELETE |
| inbox/outbox dead | 90 дней | DELETE после экспорта |
| audit_events | 365 дней (юридическое требование уточняется, Q-07) | RANGE-партиции в будущем; сейчас DELETE батчами по occurred_at |
| ai_usage_ledger | ≥ 3 года (биллинг) | HASH-партиции в будущем |
| workspace_snapshots (legacy) | до шага 9 миграции | DROP таблиц |

Все DELETE — батчами (≤ 10 000 строк), вне часов пик, с паузами; запрещены длинные транзакции очистки.

### 18.5 Мониторинг (минимум)

- Бизнес: доля операций в registered > X минут; inbox/outbox глубина и возраст; dead-letter счётчики; projection lag; reconciliation проходы/ошибки.
- PostgreSQL: `pg_prepared_xacts` (должно быть 0 — раздел 9.8); долгие транзакции > 30 s; блокировки > lock_timeout; bloat; vacuum lag; connections; cache hit ratio; репликация (если появится).
- Приложение: p95 latency команд; доля 409 idempotency-conflict; доля 503 unknown-outcome.

### 18.6 Deadlock / retry / backup

- Deadlock: единый порядок блокировок (14.3); на `40P01` — retry TX-2 один раз, затем отказ (registered остаётся, повтор безопасен).
- Retry: только retryable-классы ошибок (connection/40001/40P01/53300/57P03) — сохранён классификатор существующего драйвера.
- Backup: `pg_basebackup` + WAL-архив (PITR) — обязательное требование к эксплуатации; nightly logical dump `pg_dump` как второй контур; restore-drill перед каждым этапом миграции. Существующий файловый backup-механизм (.data) не покрывает PostgreSQL и для целевой схемы не считается.

### 18.7 Миграции без длинных блокировок

- `CREATE TABLE`/`CREATE INDEX` — безопасно (new objects).
- Изменения живых таблиц — только `ALTER TABLE ... CONCURRENTLY`-совместимые операции; `ADD COLUMN ... DEFAULT` (PG11+ fast-path); `NOT NULL` — через `CHECK ... NOT VALID` + `VALIDATE CONSTRAINT`; добавление FK — `NOT VALID` + `VALIDATE`; lock_timeout на миграционных сессиях с retry-циклом.

---

## 19. План миграции с текущей архитектуры

### 19.1 Принципы

Постепенность, без переписывания; безопасный dual-write запрещён (только «read-old/write-new» переходы с явной сверкой); каждый шаг имеет критерии приёмки, тесты и rollback; API-контракты сохраняются (адаптер `collections/*` к новым таблицам).

### 19.2 Карта переноса сущностей

| Текущий носитель | Целевая таблица(ы) | Примечание |
|---|---|---|
| snapshot LEADS (JSON) | leads + lead_events | external_id → UK импорта |
| snapshot CONVERSATIONS.messages | conversations + messages + message_attachments | messages[] распаковываются в строки |
| snapshot TASKS / CALENDAR_EVENTS / DOCUMENTS | tasks / calendar_events / documents (+document_attachments) | |
| snapshot AGENTS / COURSES / CERTIFICATES / KNOWLEDGE_SOURCES / SUPPLY_* | agents / (Q-11) / (Q-11) / knowledge_sources / supply_* | образование — отдельное решение |
| snapshot INVOICES | invoices + invoice_status_history | history[] → таблица |
| snapshot NOTIFICATIONS | notifications + notification_recipients | |
| snapshot COMPANY_PROFILE | workspace_settings | |
| workspace_kv `aiws-db-v2` | workspace_snapshots (legacy) → DROP шаг 9 | read-only после переноса |
| secrets auth-block | users + operator_accounts + sessions*(Q-12) | sessions в БД или JWT — отдельное решение |
| secrets integration-блоки | tenant_integrations + secret_references + integration_cursors | plaintext остаётся в vault |
| secrets webhook-dedup кольца | transactional_inbox (исторические не переносятся) | дедуп окна перезапускаются |
| `.data/ai-usage/*.json`, ai-traces | ai_usage_ledger + usage_reservations | перезалив с периодом старта |
| `.data/integration-runs.json` | workflow_runs/lead_events/audit_events | по принадлежности |
| workspaces/workspace_members (текущие таблицы) | tenants + workspaces + memberships | текущий «workspace» → workspace нового Tenant-«compat» либо полноценные tenants — решение этапа (Q-13) |

### 19.3 Девять шагов

| Шаг | Содержание | Зависимости | Оценка | Ключевые риски | Приёмка | Rollback |
|---|---|---|---|---|---|---|
| 1 | Transaction Manager каркас: роли БД, txcore_schema+security (пустая схема), TX-1/TX-2 контракт, конфиг таймаутов, пул | — | 2–3 нед | роль-модель в проде | schema-миграции идемпотентны; T-набор раздела 20 (кроме доменных) зелёный на staging | DROP схемы app (нет данных) |
| 2 | Identity/Tenant/Workspace: users, tenants, memberships, controls; перенос реестра workspaces→(compat-tenant)+workspaces; auth-bridge сессий | 1 | 2 нед | перенос сессий без разлогина; compat-tenant решение | логин/роли работают; F-06 закрыт по новым путям | переключение флага драйвера реестра обратно |
| 3 | Operations/Receipts + Idempotency: TX-1/TX-2 в проде для пилотной команды (S-01 lead.create) | 2 | 1–2 нед | интеграция с REST-адаптером | идемпотентные повторы/конфликты по матрице 11.2 на staging | команда возвращается на legacy-путь (feature flag) |
| 4 | Inbox/Outbox + воркеры: claim/lease/token протоколы, dead-letter, мониторинг | 3 | 2 нед | дубли доставки → идемпотентные получатели | T8-набор + нагрузочный smoke; webhook-каналы через inbox | inbox bypass-флаг |
| 5 | Ключевые бизнес-вертикали: leads/contacts/conversations/messages (+blobs, поиск как projection) | 3–4 | 3–4 нед | перенос объёма; окна чтения | сверка old/new (счётчики+контрольные суммы); e2e | read-only legacy |
| 6 | Billing/AI: invoices, payment_operations, subscriptions, usage; ЮKassa через inbox; AI gateway через reserve/settle | 5 | 3 нед | деньги: двойная сверка с провайдером | reconciliation платежей 100%; T9-набор | переключение каналов оплаты |
| 7 | Остальные сущности: tasks, calendar, documents, workflows+runs, email/channel messages, knowledge, supply, notifications, secrets/cursors/routes | 5 | 3 нед | breadth | по-вертикальная сверка | по-вертикальные флаги |
| 8 | Projections: search через projection_checkpoints; вывод поисковой записи из write-path | 5–7 | 1 нед | лаг поиска | rebuild-процедура; лаг < 5 s p99 | вернуть sync-путь поиска |
| 9 | Вывод write-behind: запрет записи snapshot, перенос хвоста, DROP workspace_kv/workspace_snapshots + старого драйвера | 5–8 | 1–2 нед | точка невозврата | 30 дней работы без legacy-чтений; бэкап-дрель | (не предусмотрен — данные уже в PG; до этого шага legacy read-only) |

Dual-write запрещён на всех шагах: каждый write-path переключается атомарно флагом на новый путь; старый путь остаётся только для чтения до сверке. Сверка old/new — счётчики + хэши коллекций на replica-стенд, расхождения → блок переключения.

### 19.4 Незакрытый hotfix `dc168b9`

Проверено: ветка `hotfix/prefs-gc-p0` @ `dc168b9b` **не объединена в main** (коммит отсутствует в истории main @ 13a13dcd; открытых PR нет). Следовательно, дефект GC blobs (класс F-03) остаётся активным в текущем main. Он не входит в рамку этой задачи и не исправлялся; отдельная будущая задача: merge/rebase hotfix + regression-тест на GC с «висячими» ссылками. Целевой GC раздела 16 устраняет класс дефекта архитектурно.

---

## 20. Матрица тестирования

Легенда: **[X]** — фактически выполнено (v1.5.1, раздел 23.0: PostgreSQL 16.16 и 17.12, **264 теста × 2 версии × 3 чистых прогона = 1584 PASS / 0 FAIL**, каждый прогон строго одной версии — `TX_ONLY`; история: v1.5 — 263×2×3 (повторено в v1.5.1 после исправления изоляции), v1.4 — 238×2×3, v1.3 — 170×2×3; PASS решается строгим сравнением expected == actual, негативные тесты реально выполняют запрещённую операцию и подтверждают отказ/эффект PostgreSQL; логи — `results_<ver>_run1..3.json`, `test-log-<ver>-<run>.txt`, `test-logs-final.txt`); **[R]** — обязательно при реализации.

### 20.1 BASE — состав схемы и контракт DDL (6, [X])

| ID | Проверка |
|---|---|
| BASE-01 | точный список 59 таблиц схемы `app` (v1.4: +3 TAC-таблицы; ожидание захардкожено из раздела 6) |
| BASE-02 | число FK-констрейнтов = числу `REFERENCES` в исполнимом тексте контракта (126) |
| BASE-03 | число CHECK-констрейнтов = числу `CHECK (` в исполнимом тексте (96) |
| BASE-04 | число триггеров = числу `CREATE TRIGGER` в schema+security (9) |
| BASE-05 | таблицы без `tenant_id` — ровно платформенный набор (users, tenants, operator_accounts, plans, plan_versions, integration_catalog/versions, projection_checkpoints) |
| BASE-06 | FORCE RLS включён на каждой таблице схемы |

### 20.2 RLS aiws_app — изоляция Tenant/Workspace (45, [X])

| ID | Проверка | PG16 | PG17 |
|---|---|---|---|
| RLS-01 | отсутствие контекста → 0 строк (fail closed) | PASS | PASS |
| RLS-02…06 | tenant/workspace изоляция по durable memberships; viewer не расширяет scope | PASS | PASS |
| RLS-07…10 | cross-tenant/workspace UPDATE невидимы; INSERT в чужой tenant → 42501 | PASS | PASS |
| RLS-11…16 | подмена actor; self-update защищённых колонок → 42501; смена пароля с доказательством; comember-read | PASS | PASS |
| RLS-17/18 | оператор без grant → 0 строк; GUC не является идентичностью | PASS | PASS |
| RLS-19…21 | issued-грант не действует; самоподтверждение → 23514; после approve — доступ | PASS | PASS |
| RLS-22…26 | грант одного workspace/tenant не открывает чужие строки; read не даёт UPDATE; read_write даёт; INSERT оператора → 42501 | PASS | PASS |
| RLS-27/28 | отзыв и истечение закрывают доступ | PASS | PASS |
| RLS-29/30 | оператор не создаёт и не изменяет grants → 42501 | PASS | PASS |
| RLS-31…36 | readonly без клиентских данных; BI-агрегаты по `analytics_grants`, tenant-scoped, отзыв закрывает | PASS | PASS |
| RLS-37…39 | закрытые функции не исполняются; выдача grant без GUC работает — идентичность из доверенной привязки | PASS | PASS |
| RLS-40/41 | lifecycle аудируется; `SET ROLE` в привилегированные роли → 42501 | PASS | PASS |
| RLS-42/43 | FORCE RLS на всех таблицах; `row_security=off` не обходится | PASS | PASS |
| RLS-44/45 | viewer не повышает роль (trigger); приглашённый подтверждает только свой invite | PASS | PASS |

### 20.3 OP — операторские гранты: tenant/workspace scope (10, [X])

| ID | Проверка | PG16 | PG17 |
|---|---|---|---|
| OP-01…03 | workspace-грант НЕ открывает tenant-global поверхности `tenants` / `tenant_memberships` / `subscriptions` (дефект v1.2 устранён; content-проверки) | PASS | PASS |
| OP-04 | workspace-грант открывает строки именно своего workspace | PASS | PASS |
| OP-05…08 | tenant-wide грант: оператор видит ровно свой tenant (content), только TA-memberships, TA-подписки, TA-контакты (A1+A2) | PASS | PASS |
| OP-09/10 | второй оператор с workspace-грантом: content-проверки ровно своего scope; чужой tenant скрыт | PASS | PASS |

### 20.4 SCOPE — матрица «грант × строка» (11, [X])

| ID | Проверка | PG16 | PG17 |
|---|---|---|---|
| SCOPE-01…04 | tenant-wide read-грант: tenant-wide строка — да; обе workspace-строки своего tenant — да; чужой tenant — нет | PASS | PASS |
| SCOPE-05…07 | workspace read-грант: tenant-wide строка — **нет**; свой workspace — да; другой workspace — нет | PASS | PASS |
| SCOPE-08…11 | read не даёт write; read_write-грант даёт write в своём workspace; tenant-wide строку и чужой workspace — нет | PASS | PASS |

### 20.5 RLS-NULL — tenant-wide строки (`workspace_id IS NULL`) (4, [X])

| ID | Проверка | PG16 | PG17 |
|---|---|---|---|
| RLS-NULL-01 | workspace-грант не видит tenant-wide audit-строку | PASS | PASS |
| RLS-NULL-02…04 | tenant-wide грант видит tenant-wide + все workspace-строки своего tenant; чужой tenant — нет (content) | PASS | PASS |

### 20.6 SPOOF — доверенная идентичность оператора (7, [X])

| ID | Проверка | PG16 | PG17 |
|---|---|---|---|
| SPOOF-01 | подменённый `app.operator_id` не расширяет RLS-scope (content) | PASS | PASS |
| SPOOF-02 | подменённый GUC в функции жизненного цикла → 42501 | PASS | PASS |
| SPOOF-03 | issuer записывается из доверенной идентичности | PASS | PASS |
| SPOOF-04/05 | отозванная привязка → 42501; восстановление привязки возвращает работоспособность | PASS | PASS |
| SPOOF-06 | бенефициар не подтверждает собственный грант (23514) | PASS | PASS |
| SPOOF-07 | оператор не может `SET ROLE aiws_grant_admin` | PASS | PASS |

### 20.7 SD / ROLE / GRANT / MIGRATION (25, [X])

| ID | Проверка | PG16 | PG17 |
|---|---|---|---|
| SD-01/02 | search_path hijack и cross-tenant корректность helper-функций | PASS | PASS |
| SD-03 | `pg_temp` shadow-таблица не подменяет доверенную привязку | PASS | PASS |
| ROLE-01/02 | точный набор атрибутов 6 ролей; функциональные роли — не члены других ролей | PASS | PASS |
| ROLE-03 | логины не входят в привилегированные роли через `SET ROLE` (матрица) | PASS | PASS |
| ROLE-04/05 | нормализация заранее испорченной роли (LOGIN/SUPERUSER/BYPASSRLS/CREATEROLE → безопасный набор); опасное pre-existing membership отзывается | PASS | PASS |
| GRANT-01 | PUBLIC: 0 табличных и 0 функциональных привилегий в `app` | PASS | PASS |
| GRANT-02…05 | матрица GRANT: aiws_app без control-plane; aiws_operator без DML на grants/operator_accounts; aiws_readonly — только каталоги | PASS | PASS |
| GRANT-06/07 | матрица EXECUTE функций; колоночные гранты users (pass_hash/status закрыты) | PASS | PASS |
| MIGRATION-01…05 | migrator: backfill под FORCE RLS без GUC; видит все строки; runtime не создаёт DDL; migrator DDL работает; RLS runtime не изменён | PASS | PASS |

### 20.8 Transaction Manager (25 + IDEMPOTENCY 2 + OUTBOX 2, [X])

| ID | Проверка | PG16 | PG17 |
|---|---|---|---|
| TM-01…07 | TX-1 регистрация, дедуп key+hash, конфликт hash, system-операции, конкурентная TX-1 (ровно одна строка) | PASS | PASS |
| TM-08…11 | известный rollback → registered без receipt; retry → commit с receipt; эффект ×1; replay после известного COMMIT возвращает сохранённый результат | PASS | PASS |
| TM-12/13 | конкурентные claims (проигравший не может claim после commit); reconciliation конкурирует с executor без двойного эффекта | PASS | PASS |
| TM-14…18 | запрещённые переходы → 23514; attempt_count монотонен; bounded re-arm | PASS | PASS |
| TM-19…25 | DELETE operations → 42501; receipt с чужими метаданными → 23514; system receipts (хранение/дедуп/чужой tenant) | PASS | PASS |
| IDEMPOTENCY-01/02 | прямой дубликат key → 23505; тот же key с другим hash → вторая операция не создаётся, хранимый hash ≠ новый (конфликт детектируется) | PASS | PASS |
| OUTBOX-01/02 | abort TX-2 оставляет 0 бизнес-строк/событий/аудита/receipts; commit — ровно по 1 и статус committed | PASS | PASS |

### 20.9 TM-UNKNOWN / TM-RECOVERY / TM-FENCE (5, [X] с ограничением 8.3)

| ID | Проверка | PG16 | PG17 |
|---|---|---|---|
| TM-UNKNOWN-01 | обрыв соединения **до COMMIT** (имитация падения воркера): durable registered, receipt 0, эффект 0 | PASS | PASS |
| TM-UNKNOWN-02 | reconciliation после обрыва: committed, receipt 1, эффект ровно 1 | PASS | PASS |
| TM-RECOVERY-01 | два конкурентных reconciliation-воркера: ровно один claim, один эффект | PASS | PASS |
| TM-RECOVERY-02 | reconciliation уже завершённой операции: повторного claim нет, эффект не растёт | PASS | PASS |
| TM-FENCE-01 | stale-claim фенсится: поздний воркер блокируется по блокировке и не может claim после commit | PASS | PASS |

**Честное ограничение (8.3):** настоящий TCP fault-injection во время COMMIT не реализован; «Unknown COMMIT» покрыт протоколом reconciliation и эквивалентами (обрыв до COMMIT / известный COMMIT / известный ROLLBACK). Полный R-05 остаётся обязательным на этапе реализации (20.12).

### 20.10 FK — ownership и cross-tenant (16, [X])

| ID | Проверка | PG16 | PG17 |
|---|---|---|---|
| FK-01 | operations: tenant NULL + workspace NOT NULL → CHECK | PASS | PASS |
| FK-02…04 | inbox/outbox не ссылаются на операцию чужого tenant/workspace (guard) | PASS | PASS |
| FK-05/06/15 | ledger ↔ reservation чужого tenant/workspace (guard 23514) | PASS | PASS |
| FK-07/14/16 | payment ↔ inbox/invoice чужого tenant (23503) | PASS | PASS |
| FK-08…10 | workspace без tenant; несогласованная пара; snapshot ref cross-workspace | PASS | PASS |
| FK-11 | support grant на workspace чужого tenant → 23503 (v1.3 composite FK) | PASS | PASS |
| FK-12/13 | lead ↔ contact чужого tenant; conversation ↔ lead чужого workspace | PASS | PASS |

### 20.11 DELETE — ON DELETE column-list семантика (14, [X])

| ID | Проверка | PG16 | PG17 |
|---|---|---|---|
| DELETE-01/02 | удаление parent-operation: inbox/outbox выживают, tenant/workspace неизменны, ссылка NULL | PASS | PASS |
| DELETE-03…12 | удаление contact/agent/lead/conversation: lead/conversation/document/email/channel_message/invoice выживают, ownership-колонки неизменны, nullable-ссылка обнулена | PASS | PASS |
| DELETE-13 | append-only ledger: удаление referenced reservation отклонено 23503 (RESTRICT), обе строки целы | PASS | PASS |
| DELETE-14 | удаление inbox-события: payment_operation выживает, tenant неизменен, ссылка NULL | PASS | PASS |

### 20.12 REPEAT — идемпотентность security-скрипта (3, [X])

| ID | Проверка | PG16 | PG17 |
|---|---|---|---|
| REPEAT-01 | полный security-снапшот (политики с USING/WITH CHECK и ролями, табличные/колоночные/функциональные ACL, атрибуты ролей, memberships, SECDEF + prosrc-hash + search_path, констрейнты с определениями, триггеры с определениями, индексы, owners) идентичен до/после re-run | PASS | PASS |
| REPEAT-02 | seeded drift (лишние GRANT, лишние memberships в grant_admin/migrator, BYPASSRLS, PUBLIC EXECUTE, PUBLIC USAGE) полностью устраняется re-run | PASS | PASS |
| REPEAT-03 | снапшот после drift-репарации == утверждённому контракту | PASS | PASS |

### 20.13 Остаётся обязательным при реализации ([R], не выполнялось — требуется доменный код)

| ID | Проверка |
|---|---|
| R-05-impl | **TCP fault-injection во время COMMIT** (не реализовано и не заявлено как выполненное; эквиваленты — 20.9) |
| R-08-impl | полный цикл доставки outbox-воркером (retry/lease/dead-letter) с реальными воркерами |
| R-14-impl | отсутствие протечки `app.*` GUC между транзакциями пула (PgBouncer) |
| R-21/22-impl | миграция на существующих данных; backup/restore drill (PITR) |
| R-25-impl | нагрузочный smoke (500 rps, p95) |
| SECDEF-impl | регресс-набор разделов 20.1–20.12 в CI на каждую миграцию безопасности |

Итог v1.4: **1428 исполнимых проверок пройдено (238 × 2 версии × 3 чистых прогона), 0 провалов**; история v1.3: 340 PASS (170×2×3). Незакрытым остаётся только то, что по условиям задачи требует кода реализации (раздел 20.13) и категория TCP fault-injection (честно помечена NOT VERIFIED).

---

### 20.14 Группы ревизии v1.4 (ACT / SGR / IMM / SM / OWN / UNK)

| ID | Проверка | Контракт |
|---|---|---|
| ACT-01…05 | отказ при поддельной подписи, replay nonce, истёкший/сверх-TTL контекст, неизвестный ключ | `fn_actor_establish` |
| ACT-06/08 | `set_config('app.actor_id'|'app.tenant_id'|…)` не меняет видимость (в т.ч. для viewer) | политики на `fn_session_*` |
| ACT-07 | runtime не может выпустить контекст другого пользователя (нет секрета) | TAC |
| ACT-09/10/11 | invited/suspended/multi-tenant | durable memberships в RLS |
| ACT-12/13/15 | изоляция сессий, clear, запрет прямой записи в actor_sessions | `actor_sessions_self`, гранты |
| ACT-14 | секрет недоступен runtime | гранты `actor_context_keys` |
| ACT-16…18 | операторский establish без привязки → отказ; без гранта → 0; с грантом → охват | `fn_operator_establish` |
| SGR-01…15 | полный lifecycle + гонка approve/revoke | §13.7 |
| IMM-00…13 | иммутабельность committed по каждому полю; append-only receipts | `fn_guard_committed_operation` |
| SM-01…06 | attempt_count: только claim +1; re-arm; retry | guard v1.4 |
| OWN-01…14 | интеграции/уведомления/задачи/календарь/usage | составные FK + guard-триггеры |
| UNK-01 | реальный Unknown COMMIT (raw-socket, RST после COMMIT) + reconciliation | durable receipt + idempotency |

## 21. Открытые вопросы

| ID | Вопрос | Влияние | Предложение |
|---|---|---|---|
| Q-01 | Совместимость-режим «default workspace»: отдельный compat-tenant vs полноценные tenants из текущего реестра | шаг 2 миграции | compat-tenant `tenant_compat` + миграция реестра в tenants на шаге 7 |
| Q-02 | Сессии: таблица в PG vs stateless (подписанные токены) | раздел 19.2, users | таблица `sessions` в PG на переходный период |
| Q-03 | citext для email (extension) vs functional lower-index | contacts/users | functional index (текущий контракт, без extension) |
| Q-04 | Append-only триггер для recovery_log/lead_events/invoice_status_history (audit_events покрыт) | DDL этапа 1 | добавить тем же паттерном |
| Q-05 | Системные операции: v1.2 согласовал схему (CHECK scope-pair, partial UK, system receipts, регистрация из-под migrator); остаётся выделенная worker-роль БД вместо migrator для runtime scheduler'а | operations RLS | ввести `aiws_worker` роль на шаге 1 реализации |
| Q-06 | Workspace-level vs Tenant-level для email/channel_messages (сейчас принято workspace) | 19.2 | подтвердить продуктово |
| Q-07 | Retention/privacy: точные сроки audit/users/восстановления удалённых пользователей (152-ФЗ) | 18.4 | юридическая консультация |
| Q-08 | Продуктовая политика overage (жёсткий отказ vs биллинг сверх лимита) | 14.2 | конфиг per-plan |
| Q-09 | Целевое secrets-хранилище: KMS/managed vault vs усиление текущего файла | 15 | отдельный проект |
| Q-10 | Аналитические проекции: базовая модель готова (v1.2: `analytics_grants` + `fn_analytics_usage_monthly`); расширение набора агрегатов и BI-движок | 13.8, 17 | добавлять агрегаты как SECURITY DEFINER функции с тем же gate |
| Q-11 | Образовательный модуль (courses/certificates/onboarding): реляционные таблицы или отложить | 19.2 | отложить, перенести как jsonb в workspace_settings на переходный период |
| Q-12 | Механизм MFA-секретов (totp) в users vs отдельная таблица | 5.A | отдельная таблица user_mfa_factors |
| Q-13 | Мультис-connection интеграции (UK сейчас (tenant, integration)) | 5.E | UK → (tenant, integration, connection_name) при необходимости |
| Q-14 | Нужна ли таблица sessions в RLS-контуре tenant (сессия ↔ workspace) | 13 | при Q-02 |
| Q-15 | Остаточные ссылки на `app.support_grant_id` GUC | 13.7 | **закрыт в v1.3**: GUC нигде не используется; операторская идентичность — только `fn_operator_from_session` |
| Q-16 | Вынос time-source для тестов истечения grants (сейчас — реальный clock с sleep) | 13.7 | фиктивные часы в тестовом harness при реализации |

---

## 22. Критерии готовности к реализации (и вердикт)

Документ может считаться READY для написания ТЗ на реализацию, если:

1. Unknown COMMIT однозначен: proof-of-commit/proof-of-not-commit формализованы, receipt переживает rollback — выполнено (раздел 9, T4–T7).
2. Нет автоматического решения по prepared-транзакциям по возрасту — выполнено (9.8, P2-6).
3. DDL выполним на PG16/17 без ошибок; нет несуществующих колонок; PK/UK/FK согласованы — выполнено (23.2).
4. Составные FK защищают ownership на всех клиентских связях; полиморфных ссылок нет — выполнено (4, T3).
5. RLS не обходится runtime-ролью; операторский доступ — только по durable grants — выполнено (13, T1/T11–T14).
6. Устаревший воркер не перезаписывает результат после потери lease — выполнено (12.2, T8c).
7. Параллельный AI usage не превышает квоту — выполнено (14.2, T9).
8. Все 15 сценариев имеют полные границы транзакций — выполнено (8).
9. Миграция не требует unsafe dual-write — выполнено (19.3).
10. Критичные утверждения подтверждены фактической технической проверкой — выполнено (23).

Критерии v1.2 (раздел 5.6 технического задания на данную ревизию): нет известных P0-дефектов RLS (13.3, RLS-набор); оператор не может повысить собственные полномочия (RLS-29/30/37); нет глобального чтения клиентских данных через readonly (RLS-31…36); доверенная идентификация actor/operator описана и проверена (13.4, RLS-11/17/18/39/41); SECURITY DEFINER функции исполняются с минимальными правами (13.6, SD-01/02, RLS-37/38); роли не имеют непредусмотренных привилегий (нормализация, SD-03, RLS-41); машина состояний операций непротиворечива (7.7, TM-14…18); идемпотентная регистрация работает на PG16 и PG17 (TM-01…07); Unknown COMMIT имеет проверенный протокол reconciliation (9, TM-08…13); ownership обеспечен ограничениями БД (FK-01…10); все обязательные негативные тесты проходят — **выполнено, 168/168**.

Критерии v1.3 (разделы 5–11 ТЗ на финальную ревизию): неоднозначные ссылки в RLS устранены и покрыты негативными content-тестами (0.0 №1, OP-01…10); семантика tenant-wide/workspace грантов формализована и проверена на всех шести вариантах (SCOPE-01…11, RLS-NULL-01…04); операторская идентичность привязана к аутентифицированному принципалу, подмена GUC/отсутствие и отзыв привязки отвергаются (SPOOF-01…07); подтверждение гранта двухстороннее с защитой «issuer ≠ approver ≠ бенефициар», отзыв терминален (SPOOF-06, RLS-19…28); оператор не может сам себе расширить полномочия (GRANT-02…06, RLS-29/30, SPOOF-07); роли нормализуются, memberships управляются allowlist'ом (ROLE-01…05, REPEAT-02); SECURITY DEFINER аудит расширен доверенными функциями идентичности (13.6, SD-01…03); FORCE RLS + migrator-модель проверены (MIGRATION-01…05); 13 составных FK переведены на column-list `SET NULL`, append-only леджер защищён `RESTRICT`, ownership-грант проверен (DELETE-01…14, FK-11…16); security-скрипт идемпотентен по полному снапшоту и чинит seeded drift (REPEAT-01…03); точный состав 56 таблиц и число контрактов сверены (BASE-01…06) — **выполнено, 340/340 (170 × PG16.16 + PG17.12), три чистых прогона**.

**Вердикт v1.3 (исторический): READY WITH CHANGES.** Известных P0-дефектов v1.3-ревизии нет; замечания v1.3 имели статус FIXED (0.1).

Критерии v1.4 (разделы 4–14 ТЗ на ревизию v1.3→v1.4): доверенная идентичность пользователя — подписанный TAC вместо `app.actor_id`; runtime-login не может impersonate другого пользователя (ACT-01…18); membership/role escalation защищены (RLS-13/14, SPOOF-06, OWN-03…09); revoke гранта реально закрывает доступ — полный lifecycle + гонка (SGR-01…15); committed operations immutable (IMM-00…13); attempt_count — ровно один инкремент в claim (SM-01…06); ownership-связи согласованы (OWN-01…14); RLS-матрица полная (SECURITY_RLS_MATRIX, 59 таблиц); установка на PG 16/17 и обязательные негативные тесты (238×2×3 = 1428 PASS / 0 FAIL); Unknown COMMIT — реальный эксперимент UNK-01 выполнен, категория TCP fault-injection остаётся NOT VERIFIED — **выполнено, 1428/1428 (238 × PG16.16 + PG17.12 × 3 прогона)**.

**Вердикт v1.4: READY WITH CHANGES.** Нет известных P0; все дефекты ревизии v1.3 имеют статус FIXED или осознанную ACCEPTED LIMITATION (REVIEW_FINDINGS.md). Ограничения, не блокирующие следующий этап (проектирование миграций и реализация Transaction Manager/backend): (а) TCP fault-injection как категория — NOT VERIFIED, выполнен контролируемый эксперимент UNK-01 с разрывом после COMMIT (unix-сокет), детерминированный сетевой тест — этап реализации (R-05-impl); (б) симметричный HMAC — производственная цель асимметричная подпись (MIGRATION_REQUIREMENTS §4); (в) нагрузка/PgBouncer — этап реализации; (г) Q-01/Q-02/Q-05 — продуктовые решения. Требования к backend (выпуск TAC-токенов, KMS, гигиена пула) — обязательные условия реализации (MIGRATION_REQUIREMENTS.md). Готов для написания ТЗ на реализацию шагов 1–3 миграции; [R]-тесты раздела 20.13 обязательны в среде реализации.

**Вердикт v1.3 (историческая редакция): READY WITH CHANGES.** Известных P0-дефектов нет; все P0/P1-замечания финальной ревизии имеют статус FIXED (0.1). Ограничения, не блокирующие следующий этап (проектирование миграций и реализация Transaction Manager): (а) TCP fault-injection во время COMMIT не выполнен — это тест этапа реализации (R-05-impl), протокол reconciliation и эквиваленты покрыты (20.9), поэтому отложение безопасно; (б) нагрузочные и PgBouncer-проверки — этап реализации; (в) Q-01/Q-02/Q-05 — продуктовые решения для шагов 4+. Готов для написания ТЗ на реализацию шагов 1–3 миграции; [R]-тесты раздела 20.13 обязательны в среде реализации.

Критерии v1.5 (разделы 4–27 ТЗ на ревизию v1.4→v1.5): (1) все разрешённые LOGIN-роли инвентаризированы из `txcore_security.sql` и проверены по живому каталогу — LR-01…04; (2) опасные атрибуты исключены и их фактическое использование невозможно — LR-05…08; (3) транзитивные членства и `SET ROLE` проверены — LR-03/09/10/11/16; (4) прямые привилегии проверены — LR-04/12/13; (5) security SQL обнаруживает и исправляет неразрешённый drift — LR-14, REPEAT-01…03; (6) отрицательные тесты подтверждают фактическую невозможность эскалации — LR-05…16; (7) Unknown COMMIT подтверждён экспериментом с потерей ответа ПОСЛЕ фактического COMMIT (протокольное доказательство CommandComplete('COMMIT') в proxy) — UNX-01; (8) повтор операции не создаёт дубликатов и возвращает сохранённый результат — UNX-05/06, полный негативный матрикс 1–10 — UNX-01…10 (включая рестарт PostgreSQL — UNX-10); (9) шесть независимых чистых прогонов (кластер без ролей и БД на старте каждого) — 6×263 PASS; (10) JSON и логи соответствуют друг другу и матрице — consistency-checker: 0 расхождений; (11) документация, SQL и traceability-матрица синхронизированы — да; (12) SHA256 опубликованных файлов совпадают — проверено до и после публикации; (13) незакрытых P0 нет; (14) незакрытых P1, влияющих на безопасность/целостность/изоляцию, нет — **выполнено, 1578/1578 (263 × PG16.16 + PG17.12 × 3 чистых прогона)**.

**Вердикт v1.5: READY.** Незакрытых P0 нет; незакрытых P1, влияющих на безопасность, целостность транзакций или изоляцию арендаторов, нет. Исторические ограничения v1.4 (а) TCP fault-injection — закрыто в v1.5 (UNX-01: proxy получает CommandComplete('COMMIT') от сервера до удаления ответа; негативный матрикс 1–10 — UNX-01…10); недоказанной остаётся только категория сетевых аномалий ниже протокольного уровня (TCP-дубликаты/частичное доставление) — вне контракта Transaction Core, граница зафиксирована в THREAT_MODEL §4.4 и осознана как ACCEPTED LIMITATION (решение владельца не требуется для следующего этапа, но должно быть осознано явно). Остальные ограничения v1.4 сохраняются без изменений: (б) симметричный HMAC — миграционное требование (MIGRATION_REQUIREMENTS §4); (в) нагрузка/PgBouncer — этап реализации; (г) Q-01/Q-02/Q-05 — продуктовые решения. Периодическое применение security SQL (drift-контроль LOGIN-ролей) — обязательное эксплуатационное требование (MIGRATION_REQUIREMENTS §2b). Готов для написания ТЗ на реализацию шагов 1–3 миграции; [R]-тесты раздела 20.13 обязательны в среде реализации.

**Вердикт v1.5.1 (корректирующая ревизия, заменяет вердикт v1.5 как текущий): READY.** Три подтверждённых дефекта публикации v1.5 закрыты: (1) Git-ancestry — ветка v1.5.1 создана строго от v1.4 commit `0f3a74a68953b288882bb8e1cb73fdd6bbaf8025` (родитель и общий предок проверены через `git rev-parse HEAD^`, `git merge-base` и GitHub Compare); ветка v1.5 с некорректной историей не переписывалась (запрет rewrite) и заменена v1.5.1; (2) изоляция прогонов — `TX_ONLY` обязателен, каждый из шести прогонов выполнен строго на одной версии PostgreSQL (фактическое значение `TX_ONLY` записано в каждом JSON и проверяется checker'ом); (3) fail-fast — тавтология `or True` удалена, checker прошёл 8 негативных тестов (каждый — ненулевой код), драйвер останавливает серию при любом инциденте. Прогоны выполнены заново: **6 × 264 = 1584 PASS / 0 FAIL** (264 = 263 v1.5 + LR-17 REPLICATION-дрейф); результаты v1.5 не используются как доказательство. Остаточные ограничения v1.5 сохраняются без изменений (симметричный HMAC; нагрузка/PgBouncer; сетевые аномалии ниже протокольного уровня).

---

## 23. Техническая проверка (фактически выполненная)

### 23.0 Верификация v1.5.1 (текущая корректирующая ревизия, фактически исполненная)

- **Среда:** изолированные однопроцессные кластеры PostgreSQL **16.16** и **17.12** (`x86_64-pc-linux-gnu`, gcc 7.5.0), unix-сокет + TCP 127.0.0.1 (TCP нужен для fault-injection proxy и REPLICATION-пробы LR-17; pg_hba кластеров разрешает replication-соединения с 127.0.0.1 для положительного контроля этого теста).
- **Изоляция (P0-TXONLY закрыт):** каждый прогон выполнялся строго на одной версии — harness `run_tests.py` v1.5.1 требует `TX_ONLY` (без него — exit 2, проверено); фактическое значение `TX_ONLY` записано в `environment` каждого JSON и проверяется consistency-checker'ом; драйвер перед прогоном сверяет живую версию кластера с ожидаемой (16.16/17.12).
- **Драйвер `v15_clean_runs.py` (v1.5.1, fail-fast):** перед каждым прогоном — строгая проверка чистоты кластера (БД, роли, табличные пространства, расширения в postgres против allowlist; неизвестный объект останавливает серию с именем объекта — проверено негативно); удаляются ТОЛЬКО объекты тестового комплекта; после прогона — удаление тестовых БД (`txtest`, `txrole`) и всех контрактных ролей с доказательством отсутствия; результаты проверяются ДО очистки; старые результаты архивируются до запуска, mtime проверяется против времени старта прогона; любой инцидент (exit≠0, JSON отсутствует/не разбирается/устарел, run_id, версия, число тестов, FAIL, FATAL, лог, JSON↔лог, очистка) — ненулевой код и остановка серии (проверено негативно: чужая версия на порту, неизвестная роль, неизвестная БД).
- **Матрица:** **264 теста** (263 из v1.5 + LR-17 REPLICATION-дрейф); строгий expected == actual; негативные тесты реально выполняют запрещённую операцию.
- **Результат:** **6 независимых чистых прогонов: PG16 run1/run2/run3 и PG17 run1/run2/run3, каждый 264/264 PASS — 1584 PASS / 0 FAIL**; артефакты — `results_<ver>_run<N>.json` (версия, run_id, start/end, pg_version, environment.TX_ONLY; на тест — expected/actual/pass/error/duration), `test-log-<ver>-<run>.txt` (с блоком driver evidence), сводный `test-logs-final.txt`.
- **Consistency-checker (`v15_verify_consistency.py`, v1.5.1):** 18 строгих проверок без тавтологий (тавтология `or True` из v1.5 удалена); проверены негативно: внесённый FAIL, удалённый из лога test ID, изменённый run_id, подменённая версия PG, удалённый JSON, дублирующийся ID, изменённый TX_ONLY, добавленный FATAL — каждый даёт ненулевой код; позитивный прогон — код 0, 264 уникальных ID, 0 расхождений.
- **Unknown COMMIT:** группа UNX сохранена без изменений (v1.5); отдельно проверено, что UNX-01 НЕ проходит при `commit_confirmed == false` — негативный прогон с патчем, форсирующим `commit_confirmed = False`, даёт FAIL UNX-01 и ненулевой код harness.
- **Границы (без изменений):** PgBouncer и нагрузка — не проверялись; симметричный HMAC — миграционное требование; сетевые аномалии ниже протокольного уровня — вне зоны; `txcore_schema.sql` и `txcore_security.sql` не изменялись относительно v1.5.

### 23.0a Верификация v1.5 (историческая; прогоны выполнены без изоляции TX_ONLY — дефект исправлен в v1.5.1, прогоны повторены, см. 23.0)

- **Среда:** изолированные однопроцессные кластеры PostgreSQL **16.16** и **17.12** (`x86_64-pc-linux-gnu`, gcc 7.5.0), unix-сокет + TCP 127.0.0.1 (TCP нужен для fault-injection proxy), чистая БД `txtest` на каждый прогон; **перед КАЖДЫМ прогоном кластер возвращался в исходное состояние**: все БД кроме системных удалялись, все контрактные роли (функциональные `aiws_*`, все LOGIN-роли, тестовые) удалялись — драйвер `scripts/v15_clean_runs.py` печатает факт чистоты перед каждым прогоном.
- **Матрица:** **263 теста** (238 из v1.4 минус UNK-01, плюс LR-01…16 и UNX-01…10); строгий expected == actual; негативные тесты реально выполняют запрещённую операцию. **Результаты v1.5 заменены результатами v1.5.1 (см. 23.0): прогоны v1.5 выполнялись драйвером без `TX_ONLY` (один вызов harness запускал обе версии), поэтому изоляция кластеров в каждом прогоне не была доказана.**
- **Результат:** **6 независимых чистых прогонов: PG16 run1/run2/run3 и PG17 run1/run2/run3, каждый 263/263 PASS — 1578 PASS / 0 FAIL**; артефакты — `results_<ver>_run<N>.json` (версия, run_id, start/end, pg_version, среда; на тест — expected/actual/pass/error/duration), `test-log-<ver>-<run>.txt`, сводный `test-logs-final.txt`; программная проверка согласованности JSON↔логи↔матрица — 263 уникальных ID, 0 расхождений.
- **LOGIN-роли (P0-LR):** контракт §1c security SQL + LR-01…16 — см. §13.5a.
- **Unknown COMMIT (настоящий):** TCP-proxy `CommitLossProxy` + wire-клиент `RawPGClient`; в режиме after-commit proxy пересылает COMMIT серверу, **получает CommandComplete('COMMIT')** (протокольное доказательство фиксации), затем удаляет ответ и RST клиенту; контрольное соединение фиксирует receipt/committed/эффект/outbox ДО повтора; повтор возвращает исходный сохранённый результат без дубликатов. Негативный матрикс §12 (сценарии 1–10) — UNX-01…10, включая реальный stop/start PostgreSQL (UNX-10) и параллельные повторы (UNX-07). Категория «TCP fault-injection» — VERIFIED; сетевые аномалии ниже протокольного уровня — вне зоны эксперимента (честно, THREAT_MODEL §4).
- **Границы:** PgBouncer и нагрузка — не проверялись; симметричный HMAC — миграционное требование; применённые решения v1.4 не менялись (txcore_schema.sql не изменялся вовсе).

### 23.0b Верификация v1.4 (историческая)

- **Среда:** изолированные однопроцессные кластеры PostgreSQL 16.16 и 17.12 (per-cluster unix-сокет), чистая БД на каждый прогон; `txcore_schema.sql` и `txcore_security.sql` применяются «как есть» (ON_ERROR_STOP).
- **Матрица:** 238 тестов; строгий expected == actual; негативные тесты реально выполняют запрещённую операцию и проверяют SQLSTATE-отказ; уникальность ID проверена программно.
- **Результат:** **238 × 2 версии = 476 PASS / 0 FAIL на прогон; три чистых последовательных прогона на каждой версии = 1428 PASS / 0 FAIL**; артефакты — `test-logs-final.txt`, `results_16.json`, `results_17.json`.
- **Повторное применение security-контракта:** полный снапшот идентичен до/после; seeded drift устраняется (REPEAT-01…03).
- **Unknown COMMIT (UNK-01):** raw-socket соединение отправляет `BEGIN; …; COMMIT;`, сервер обрабатывает COMMIT, клиент рвёт соединение (RST) без чтения ответа; durable receipt доказывает committed, повторная регистрация по тому же idempotency key не создаёт второго бизнес-эффекта. Ограничение: unix-сокет + пауза 400 мс — контролируемая демонстрация, не TCP fault-injection (NOT VERIFIED как категория).
- **Границы:** PgBouncer и нагрузка — не проверялись; HMAC-ключ в БД под защитой грантов, асимметричная подпись — миграционное требование (MIGRATION_REQUIREMENTS.md); THREAT_MODEL.md — распределение угроз по уровням PG/BE/AUTH.

### 23.0.1 Верификация v1.3 (историческая)

- **Среда:** PostgreSQL **16.16** и **17.12** (официальные бинарные сборки, два изолированных кластера в песочнице, порты 54316/54317, unix-socket; `max_prepared_transactions=5` на кластере; каждая версия получает чистую базу `txtest`, созданную с нуля; версии не разделяют изменяемую базу).
- **Артефакты:** `txcore_schema.sql` (v1.3), `txcore_security.sql` (v1.3), harness `run_tests.py` (v1.3), логи `results_16.json`, `results_17.json`, `test-logs-final.txt`, контрольные суммы `SHA256SUMS.txt`.
- **Результат (v1.3, исторический):** схема 56 таблиц + security-слой создаются с нуля на обеих версиях; 170 исполняемых тестов × 2 версии = 340 PASS / 0 FAIL; три подряд чистых прогона на обеих версиях дали идентичный результат (воспроизводимость). Каждая группа раздела 20 содержит позитивные и негативные проверки; для security-контрактов приоритет — негативные.
- **Полный security-снапшот (REPEAT-01…03)**: политики с USING/WITH CHECK, permissive/roles/cmd, табличные/колоночные/функциональные ACL (детерминированная сортировка `(роль, привилегия)` — источник недетерминизма промежуточной версии устранён), атрибуты и memberships ролей, SECDEF + prosrc-hash + search_path, определения FK/CHECK/триггеров/индексов, владельцы. Повторное применение не меняет снапшот; seeded drift (лишние GRANT/memberships/BYPASSRLS/PUBLIC EXECUTE/PUBLIC USAGE) устраняется re-run.
- **Отладочные находки, исправленные до финального прогона:** allowlist-массив v1.3 в PL/pgSQL литералом `ARRAY[(…),(…)]` вырождался в 1-D массив строк — memberships массово отзывались; заменено на корректный 2-D литерал `'{{…},…}'`; `fn_operator_from_session` потребовал явный EXECUTE-грант для владельца-дефинера цепочки; `ai_usage_ledger` append-only несовместим с FK `SET NULL` → `RESTRICT` (DELETE-13); снапшот требовал сортировки ACL по привилегии.
- **Границы проверки (честно):** TCP fault-injection во время COMMIT не реализован (имитация — обрыв соединения до COMMIT, TM-UNKNOWN-01/02); PgBouncer, нагрузка, миграции на существующих данных, API-уровень — не выполнялись (раздел 23.5).
- Репозиторий исследован read-only @ main `13a13dcd`; commit/push/PR/merge не выполнялись; код приложения, миграции и CI не изменялись; GitHub-ветки не создавались.

#### 23.0.2 Верификация v1.2 (историческая)

- PostgreSQL 16.16 / 17.12; 84 теста × 2 версии = 168 PASS / 0 FAIL; идемпотентность по ограниченному снапшоту (имена политик/атрибуты/констрейнты). В v1.3 заменена полной матрицей 170 тестов и полным снапшотом; v1.2-дефекты — реестр 6.5.

### 23.1 Среда этапа v1.1 (историческая)

- PostgreSQL **16.15** и **17.11** (официальные бинарные сборки), изолированные тестовые кластеры в песочнице, отдельная подготовленная-транзакция кластера для P2-экспериментов.
- Репозиторий исследован read-only @ main `13a13dcd` (merge PR #58). CI main — success. Открытых PR нет.

### 23.2 Результаты DDL-проверки

| Проверка | PG16.15 | PG17.11 |
|---|---|---|
| Полная схема (55 таблиц, UK/FK/CHECK/индексы) создана с нуля | OK | OK |
| Роли + GRANT/REVOKE + RLS (enable+FORCE) + policies + append-only триггеры | OK | OK |
| `ALTER TABLE ... OWNER` to migrator; FORCE RLS на owner | OK | OK |

### 23.3 Поведенческие тесты этапа v1.1 (46 = 23×2 версии, все пройдены; исторические)

T1 RLS fail-closed · T2 tenant isolation · T3 составной FK отклоняет cross-tenant · T4 rollback сохраняет registration · T5 commit-путь создаёт receipt · T6 idempotency-конфликт hash · T7 параллельные claims · T8a–e inbox claim/dedup/stale-token/next · T9 квота-гонка (2 из 3) · T10 append-only триггер · T11 FORCE RLS на owner · T12 SET ROLE отказ (честная сессия) · T13 нет membership в BYPASSRLS-роли · T14a–c операторские grants · T15 fencing quarantine · T16a pg_xact_status(receipt xid)=committed · T16b NULL для старых xid.

### 23.4 Специализированные эксперименты (14, все пройдены)

P2-1…P2-9: PREPARE/visibility/pg_xact_status('in progress')/restart-survival/no-outcome-metadata/manual COMMIT|ROLLBACK PREPARED. P4-1…P4-5: ограничения UK на партициях; HASH-вариант сохраняет глобальную дедупликацию.

### 23.5 Что НЕ выполнялось (честный список)

- Нагрузочное тестирование и оценка производительности индексов на реальных объёмах.
- Fault-injection на уровне TCP (разрыв соединения во время COMMIT) — логика покрыта эквивалентными транзакционными тестами T5/T7; полный R-05 остаётся на реализацию.
- Проверка PgBouncer-пулов (использовались прямые соединения).
- Тестирование миграций на существующих данных (нет данных в песочнице).
- Тесты API-уровня и воркеров приложения (код реализации отсутствует по условиям задачи).

Утверждения, опирающиеся только на официальную документацию PostgreSQL (не на эксперимент): точный размер окна доступности статусов CLOG; поведение `DETACH PARTITION CONCURRENTLY`; особенности производительности GIN.
