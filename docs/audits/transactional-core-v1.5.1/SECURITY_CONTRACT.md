# Var3-Qwen Transactional Core v1.5 — SECURITY CONTRACT (итоговый, компактный)

Статус: верифицирован исполнимой матрицей **264 теста × PostgreSQL 16.16 / 17.12 × 3 независимых чистых прогона на каждой версии (6 прогонов, 1584 PASS / 0 FAIL; каждый прогон строго одной версии — `TX_ONLY`, v1.5.1)**. Доказательства: `results_16_run1..3.json`, `results_17_run1..3.json`, `test-log-<ver>-<run>.txt`, `test-logs-final.txt`; согласованность JSON↔логи↔матрица проверена программно; полная трассировка — `TEST_TRACEABILITY_MATRIX.md`; модель угроз — `THREAT_MODEL.md`; полная RLS-матрица — `SECURITY_RLS_MATRIX.md`; дефекты v1.3 и их статус — `REVIEW_FINDINGS.md`.

## 1. Роли и принципалы

| Роль | Атрибуты (нормализуются при каждом применении скрипта) | Назначение |
|---|---|---|
| `aiws_migrator` | NOLOGIN, NOSUPERUSER, NOBYPASSRLS, **без членов** | owner схемы/таблиц; DDL и data-миграции под политиками `migrator_full USING(true)` (FORCE RLS сохраняется) |
| `aiws_app` | NOLOGIN, NOBYPASSRLS | runtime DML; одной permissive-политикой на таблицу; контекст — только через подписанный TAC |
| `aiws_readonly` | NOLOGIN, NOBYPASSRLS | **ноль клиентских данных**: только платформенные каталоги + SECURITY DEFINER агрегат, gated строкой `analytics_grants` |
| `aiws_operator` | NOLOGIN, NOBYPASSRLS | support-консоль: SELECT по гранту, UPDATE только при scope read_write; INSERT/DELETE запрещены; grants и operator_accounts — read-only |
| `aiws_rls_helper` | NOLOGIN, **BYPASSRLS**, минимальные явные гранты | владелец 22 SECURITY DEFINER/хелпер-функций (13 из v1.3 + 9 TAC/контекста); без dynamic SQL, `SET search_path = app, pg_temp`, EXECUTE отозван у PUBLIC |
| `aiws_grant_admin` | NOLOGIN, NOBYPASSRLS | членство staff-логинов авторизует функции жизненного цикла грантов |

**Allowlist memberships** (всё вне списка отзывается при каждом применении): `aiws_app←app_login`; `aiws_readonly←ro_login,bi_login`; `aiws_operator←op_login,op2_login,op3_login`; `aiws_grant_admin←ga_login,ga2_login,op3_login`; `aiws_migrator`/`aiws_rls_helper` — без членов. Функциональные роли не могут быть членами других ролей. Доказательство: ROLE-01…05, REPEAT-02.

## 1b. Контракт LOGIN-ролей (v1.5, P0-LR)

Разрешённые LOGIN-роли — полноправные участники контракта безопасности: их атрибуты **нормализуются при каждом применении** `txcore_security.sql` (§1c), а не предполагаются.

| LOGIN-роль | GROUP-членства (единственно допустимые) | Атрибуты (нормализуются) | Назначение |
|---|---|---|---|
| `app_login` | `aiws_app` | LOGIN, INHERIT, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS | runtime-сессии SaaS-приложения |
| `op_login` | `aiws_operator` | те же | support-консоль (operator_accounts.db_principal) |
| `op2_login` | `aiws_operator` | те же | support-консоль 2 |
| `op3_login` | `aiws_operator` + `aiws_grant_admin` | те же | dual-role staff: консоль + выдача/согласование грантов |
| `ro_login` | `aiws_readonly` | те же | платформенные каталоги (read-only) |
| `bi_login` | `aiws_readonly` | те же | аналитика через SD-агрегат + analytics_grants |
| `ga_login` | `aiws_grant_admin` | те же | grant-admin staff |
| `ga2_login` | `aiws_grant_admin` | те же | grant-admin staff 2 |

Правила контракта (применяются и проверяются при каждом запуске security SQL):
1. **Атрибуты** — только набор выше; любое отклонение (SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/REPLICATION) исправляется, затем верифицируется.
2. **Членства** — множество равно контракту точно: неразрешённые (включая `pg_*` псевдороли — `pg_read_all_data`, `pg_signal_backend`, … и произвольные промежуточные роли) отзываются, разрешённые отсутствующие выдаются.
3. **Транзитивность** — рекурсивная проверка достижимости: LOGIN-роль не может достичь никакой роли вне своих GROUP-членств ни по какой цепочке; вход в `aiws_migrator`/`aiws_rls_helper` невозможен ни напрямую, ни транзитивно.
4. **Прямые привилегии** — ноль прямых ACL (таблицы/колонки/последовательности/функции/схема) в `app` для любой LOGIN-роли: доступ только наследуемый через GROUP-членства. Прямой GRANT — это drift и отзывается.
5. **Fail-closed** — неизвестная привилегированная LOGIN-роль (за пределами контракта, кроме документированного исключения `postgres`) **прерывает применение security SQL** целиком (транзакция откатывается, ничего не применяется); молча сохранить опасное состояние невозможно.
6. Отсутствующая LOGIN-роль создаётся без пароля (тестовая среда); production-подготовка обязана задать учётные данные и включить роль в контракт явным изменением настоящего документа.

Доказательство: LR-01…17 (инвентаризация из живого каталога; дрейф SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/REPLICATION/членств/`pg_*`/транзитивных цепочек/прямых GRANT и EXECUTE устраняется и проверяется фактическим отказом; SET ROLE-матрица; fail-closed abort), REPEAT-01…03 (снапшот включает атрибуты LOGIN-ролей).

## 2. Доверенная идентичность: Trusted Actor Context (v1.4, P0-ID-1)

**End-user (клиент SaaS):**
1. Ни один `app.*` GUC (`app.actor_id`, `app.tenant_id`, `app.workspace_id`, `app.ws_scope`) не участвует в решениях об авторизации v1.4 — подмена через `set_config` не даёт никакого эффекта (ACT-06/08).
2. Контекст сессии устанавливается ТОЛЬКО функцией `app.fn_actor_establish(key_id, nonce, until, actor, tenant, workspace, scope, signature)`: HMAC-SHA256 по канонической строке `key_id|nonce|<epoch>|actor|tenant|workspace|scope`; секрет — в `app.actor_context_keys`, недоступен runtime-ролям (ACT-14).
3. Защита контекста: одноразовый nonce → replay невозможен (ACT-02); `until` в прошлом или за пределами `max_ttl_seconds` → отказ (ACT-03/04); неизвестный/отключённый ключ → отказ (ACT-05); подпись считается TRUSTED BACKEND'ом после его собственной аутентификации пользователя — runtime-сессия не может выпустить контекст для другого пользователя (ACT-07).
4. Строка контекста хранится в `app.actor_sessions` с привязкой `(backend_pid, pg_postmaster_start_time())`; RLS `actor_sessions_self` показывает сессии только их собственную строку (ACT-12); прямая запись запрещена (ACT-15); `fn_actor_session_clear()` — обязательная гигиена пула (ACT-13); перезапуск сервера инвалидирует все контексты.
5. RLS-политики читают контекст только через `fn_session_actor_id()/tenant_id()/workspace_id()/scope()`; отсутствие/истечение контекста = NULL = 0 строк (fail closed, RLS-01).
6. Establish-функция проверяет активность пользователя; durable membership-проверки остаются в RLS-политиках — контекст без членств легален и безвреден (ничего не видит).

**Оператор SaaS:**
7. Идентичность — привязка `operator_accounts.db_principal ↔ session_user` (v1.3 P0-5.3, сохранена); `fn_operator_establish(tenant, workspace, scope)` создаёт операторский контекст только под доверенной привязкой (ACT-16).
8. `app.operator_id` GUC игнорируется: подмена не меняет ни RLS-охват, ни записанного издателя гранта (SPOOF-01/02).

Доказательство: ACT-01…18, SPOOF-01/02, RLS-01…12, SD-03, GRANT-06.

## 3. Гранты оператора (P0-5.2, 5.4, 5.5 + v1.4 lifecycle)

- **Семантика scope** (`fn_support_grant_allows`): tenant-wide строка ⇔ только tenant-wide грант; workspace-строка ⇔ tenant-wide ИЛИ грант этого workspace; workspace-грант никогда не открывает tenant-wide строки; `read` ≠ `read_write`.
- Грант действителен только при: тот же tenant, тот же оператор, `approved_at IS NOT NULL`, `revoked_at IS NULL`, `expires_at > now()`, достаточный scope.
- **Полный жизненный цикл проверен тестами v1.4 (SGR-01…15)**: нет гранта → 0 строк; issued-but-not-approved → 0; approved → доступ; **отзыв единственного действующего гранта → доступ исчезает**; **истечение единственного гранта → доступ исчезает**; повторный revoke — no-op без восстановления доступа; повторный approve отозванного → 23514; workspace-грант не открывает другой Workspace; tenant-wide открывает только свой tenant; READ не пишет; WRITE (read_write) не создаёт/не удаляет; оператор не выдаёт/не утверждает грант себе; dual control: approver ≠ issuer ≠ beneficiary.
- **Гонка approve/revoke** (SGR-15): обе функции берут `FOR UPDATE` на строку гранта — исход детерминирован, отозванный грант не становится действующим из-за гонки.
- Оператор не может: выполнить lifecycle-операции прямым DML (гранты отняты), изменить свою привязку/аккаунт, `SET ROLE` в привилегированную роль.
Доказательство: SGR-01…15, SCOPE-01…11, RLS-NULL-01…04, OP-01…10, SPOOF-01…07.

## 4. RLS-контур

- ENABLE + **FORCE** RLS на всех **59** таблицах; `SET row_security=off` не обходится; отсутствие/истечение контекста = 0 строк (fail closed).
- `aiws_app`: одна permissive-политика на workspace-таблицу (`tenant_workspace_app`), контекст из TAC; tenant И workspace проверяются совместно и привязаны к durable membership-строкам.
- `aiws_operator`: `operator_grant_read` (SELECT) / `operator_grant_write` (UPDATE, read_write); INSERT/DELETE — политик нет → запрещено.
- `actor_sessions` исключена из общего цикла (её tenant/workspace — данные контекста): только собственная строка через `actor_sessions_self`.
- TAC-хранилище (`actor_context_keys`, `actor_context_nonces`) — deny-all для runtime; доступ только из SECURITY DEFINER.
- Чувствительные колонки `users` без UPDATE-гранта у `aiws_app`; смена пароля — через `fn_user_change_password` (только собственная сессия: `p_user` обязан совпадать с `fn_session_actor_id()`).
Полная матрица: `SECURITY_RLS_MATRIX.md`. Доказательство: RLS-01…45, BASE-05/06, ACT-14/15, GRANT-07.

## 5. PUBLIC-гигиена и EXECUTE-матрица

- PUBLIC: 0 табличных и 0 функциональных привилегий в схеме `app`.
- EXECUTE выдан точечно: establish/clear — `aiws_app` (+clear migrator); `fn_session_*` — `aiws_app`, `aiws_operator`; `fn_operator_establish` — `aiws_operator`; lifecycle — только `aiws_grant_admin`; аналитика — `aiws_readonly`.
Доказательство: GRANT-01…07, ACT-14/15/16, REPEAT-02.

## 6. SECURITY DEFINER (22 функции)

Владелец `aiws_rls_helper` (13 из v1.3 + `fn_actor_establish`, `fn_actor_session_clear`, `fn_operator_establish`, guard-функции схемного уровня → `aiws_migrator`); `SET search_path = app, pg_temp`; pgcrypto-вызов квалифицирован (`public.hmac`); ноль dynamic SQL в пути доверия; EXECUTE отозван у PUBLIC. `fn_session_context()/fn_session_*` — намеренно SECURITY INVOKER (права исполнения = вызывающего; строку ограничивает RLS). Доказательство: SD-01…03, ACT-01..07, GRANT-06.

## 7. Миграционная модель (P0-6.4)

`aiws_migrator` — единственный владелец и единственный путь DDL; backfill работает без контекста (`migrator_full`); runtime не может выполнить DDL и не может стать migrator. Схемные guard-функции (автомат операций, immutability, membership-триггеры) принадлежат migrator и действуют для всех ролей. Доказательство: MIGRATION-01…05, ROLE-03, BASE-04/06.

## 8. Transactional Core: автомат операций и иммутабельность (v1.4)

- Полная таблица переходов: `registered→executing` (claim в TX-2), `executing→committed` (атомарно с receipt), `registered→failed|expired` (reconciliation), `failed|expired→registered` (bounded re-arm), `failed|expired→failed`; `committed` терминален; всё прочее запрещено.
- **attempt_count увеличивается ровно один раз — в claim-UPDATE** (единственный оператор: `UPDATE … SET status='executing', attempt_count=attempt_count+1 WHERE status='registered'`); same-status UPDATE и все прочие переходы значение не меняют.
- **Committed-операция иммутабельна целиком** (триггер `fn_guard_committed_operation`): tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, status, attempt_count, registered_at, last_attempt_at, committed_at, resolved_at. Receipts — append-only (REVOKE + триггер).
Доказательство: IMM-00…13, SM-01…06, TM-01…25, TM-UNKNOWN/RECOVERY/FENCE, OUTBOX-01/02, UNK-01.

## 9. Идемпотентность security-контракта

Полный снапшот (политики с USING/WITH CHECK; ACL таблиц/колонок/функций; атрибуты функциональных **и LOGIN-ролей** (v1.5); memberships; функции с prosrc-hash; FK/CHECK; триггеры; индексы; владельцы) стабилен при повторном применении; seeded drift устраняется re-run, включая login-специфический drift (LR-14). Доказательство: REPEAT-01…03, LR-14.

## 10. Границы контракта (честные)

- **Unknown COMMIT (закрыто в v1.5)**: эксперимент UNX-01 выполняется через TCP-proxy, который доставляет COMMIT серверу, дожидается `CommandComplete('COMMIT')` и только затем удаляет ответ и разрывает соединение клиента; контрольное соединение фиксирует durable-состояние (receipt, committed, бизнес-эффект, outbox) пока клиент в состоянии UNKNOWN; повтор возвращает исходный сохранённый результат без дубликатов. Негативный матрикс 1–10 закрыт (UNX-01…10, включая реальный рестарт PostgreSQL — UNX-10). Доказательство: UNX-01…10 × 2 версии × 3 прогона.
- **Симметричный HMAC**: секрет TAC присутствует в БД под защитой грантов; производственная цель — асимметричная подпись (MIGRATION_REQUIREMENTS §4).
- **Компромисс backend-процесса** = получение валидных токенов (THREAT_MODEL §4); смягчение — KMS, короткий TTL, nonce, аудит.
- Компрометация DB-админа, управляющего привязками и allowlist'ом, = компромисс модели.
- Нагрузочные характеристики per-row RLS-функций, PgBouncer — этап реализации (NOT VERIFIED).
