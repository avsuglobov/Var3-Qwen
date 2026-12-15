# Var3-Qwen Transactional Core v1.3 — TEST TRACEABILITY MATRIX

**Связка:** требование Physical Design v1.3 → реализация SQL (`txcore_schema.sql` / `txcore_security.sql`) → исполняемый тест (`run_tests.py`) → доказательство (`results_16.json` / `results_17.json`, PG 16.16 и 17.12).

**Правило PASS:** строгий сравнение expected == actual; негативный тест выполняет реально запрещённую операцию и подтверждает отказ PostgreSQL по SQLSTATE или фактическую выборку (содержимое, не только количество строк).

## 1. Сводка по группам

| Группа | Требование (раздел ТЗ v1.3) | Контракт | Тестов | PASS PG16.16 | PASS PG17.12 |
|---|---|---|---:|---:|---:|
| BASE | 9.2 | точный состав схемы: 56 таблиц, счётчики FK/CHECK/триггеров из контракта, платформенные таблицы, FORCE RLS | 6 | 6 | 6 |
| RLS | 5.1/6 | изоляция Tenant/Workspace для aiws_app по durable memberships; fail closed; self-service ограничения | 45 | 45 | 45 |
| OP | 5.1/5.2 | операторские политики: tenant-global поверхности скрыты от workspace-гранта; content-проверки чужих tenant | 10 | 10 | 10 |
| SCOPE | 5.2 | все шесть вариантов «грант × строка» из таблицы семантики; read vs read_write разделены | 11 | 11 | 11 |
| RLS-NULL | 5.2 | tenant-wide строки (workspace_id IS NULL) закрыты от workspace-грантов | 4 | 4 | 4 |
| SPOOF | 5.3/5.4/5.5 | доверенная идентичность: подмена GUC, отсутствие/отзыв привязки, beneficiary-approval, SET ROLE | 7 | 7 | 7 |
| SD | 6.3 | SECURITY DEFINER: search_path hijack, pg_temp shadow, корректность проверок | 3 | 3 | 3 |
| ROLE | 6.1/6.2 | атрибуты ролей, memberships без привилегированных связей, SET ROLE, нормализация испорченных ролей, allowlist | 5 | 5 | 5 |
| GRANT | 5.5/6.3 | минимальные гранты: PUBLIC-гигиена, control-plane закрыт, матрица EXECUTE, колоночные гранты | 7 | 7 | 7 |
| MIGRATION | 6.4 | migrator под FORCE RLS: backfill без GUC, runtime не может DDL/SET ROLE, RLS не ослаблен | 5 | 5 | 5 |
| IDEMPOTENCY | 8.2/11 | дубликат idempotency key → 23505; несовпадающий request hash детектируется | 2 | 2 | 2 |
| TM | 8.1/8.2 | машина состояний operations, TX-1/TX-2 атомарность, receipt-контракты, конкурентные claims | 25 | 25 | 25 |
| TM-UNKNOWN | 8.3 | потеря соединения: обрыв до COMMIT → registered/без receipt; reconciliation достраивает | 2 | 2 | 2 |
| TM-RECOVERY | 8.3 | reconciliation: конкурентные воркеры, повтор над завершённой операцией | 2 | 2 | 2 |
| TM-FENCE | 8.3/12 | fencing: stale claim не может перехватить или возобновить завершённое | 1 | 1 | 1 |
| OUTBOX | 8.2/12 | атомарность бизнес-изменения, outbox, audit и receipt в одной транзакции | 2 | 2 | 2 |
| FK | 7.1 | составные ownership FK: кросс-tenant/workspace привязки отклоняются | 16 | 16 | 16 |
| DELETE | 7.2 | ON DELETE column-list SET NULL: родитель удаляется, ownership сохраняется; append-only ledger — RESTRICT | 14 | 14 | 14 |
| REPEAT | 6.5/9.1 | идемпотентность security-скрипта: полный снапшот + восстановление после seeded drift | 3 | 3 | 3 |
| **Итого** | | | **170** | **170** | **170** |

## 2. Матрица «требование → SQL → тест → результат»

| Требование | Реализация SQL | Тесты | Результат PG16 | PG17 |
|---|---|---|---|---|
| 5.1 Неоднозначные ссылки на tenant_id в RLS | Политики `tenants_operator_read`, `tm_operator_read`, `subs_operator_read`, `users_operator_read` без коррелированных подзапросов: `fn_support_grant_allows(row.tenant, NULL, fn_operator_from_session(), 'read')` | OP-01…03, OP-05…08, OP-10, RLS-39 | PASS | PASS |
| 5.2 Workspace-specific и tenant-wide grants | `fn_support_grant_allows`: CASE-разделение владения строки и действия; tenant-wide строка ⇔ tenant-wide грант | SCOPE-01…11, RLS-NULL-01…04, OP-04 | PASS | PASS |
| 5.3 Доверенная идентификация оператора | `operator_accounts.db_principal` + partial UNIQUE; `fn_operator_from_session()`; `fn_assert_trusted_operator()`: GUC-несовпадение/нет привязки → 42501 | SPOOF-01…05, SD-03, RLS-17/18/39 | PASS | PASS |
| 5.4 Двухстороннее подтверждение гранта | CHECK `approved_by<>granted_by`, `approved_by<>operator_id`; отказ approve revoked (23514)/expired (22023); revoke терминален; повторные approve/revoke — no-op | RLS-19/20/27/28, SPOOF-06, RLS-40 | PASS | PASS |
| 5.5 Оператор не расширяет полномочия | aiws_operator: без UPDATE на operator_accounts/support_grants/analytics_grants; INSERT/DELETE политик нет; self-issue → 23514; SET ROLE отказ | GRANT-02…06, RLS-24…26/29/30, SPOOF-02/06/07, RLS-41 | PASS | PASS |
| 6.1 Атрибуты ролей нормализуются | Блок нормализации (NOLOGIN/NOSUPERUSER/…/BYPASSRLS только rls_helper) | ROLE-01, ROLE-04 | PASS | PASS |
| 6.2 Allowlist memberships | Список пар (группа, логин); всё вне списка отзывается; функциональные роли не члены других | ROLE-02/03/05, REPEAT-02 | PASS | PASS |
| 6.3 SECURITY DEFINER аудит | 13 функций, владелец aiws_rls_helper, `SET search_path = app, pg_temp`, без dynamic SQL, EXECUTE отозван у PUBLIC, минимальные гранты helper | SD-01…03, GRANT-01/06, BASE-04 | PASS | PASS |
| 6.4 FORCE RLS и migrator | ENABLE+FORCE на всех таблицах; `migrator_full USING(true)`; runtime без CREATE на схеме и без SET ROLE migrator | BASE-06, MIGRATION-01…05, RLS-42/43 | PASS | PASS |
| 6.5 Идемпотентность security script | Полный снапшот до/после re-run; seeded drift устраняется | REPEAT-01…03 | PASS | PASS |
| 7.1 Составные ownership FK | Тройные/парные FK с UNIQUE-целями; `support_grants (workspace_id, tenant_id)`; scope-guard триггеры | FK-01…16, BASE-02 | PASS | PASS |
| 7.2 ON DELETE column-list SET NULL | 13 FK `SET NULL (<колонка>)`; append-only ledger `RESTRICT` | DELETE-01…14 | PASS | PASS |
| 7.3 Nullable tenant/workspace | CHECK scope-pair у operations/receipts; платформенные таблицы задокументированы; FK MATCH SIMPLE для tenant-level строк | BASE-05, FK-01, OP/RLS-NULL | PASS | PASS |
| 8.1/8.2 Машина состояний и TX-1/TX-2 | trigger `fn_guard_operation_transition`; partial UK idempotency; receipt-метаданные триггером+FK | TM-01…25, IDEMPOTENCY-01/02, OUTBOX-01/02 | PASS | PASS |
| 8.3 Unknown COMMIT | Протокол reconciliation; обрыв до COMMIT; конкурентные recon; fencing. TCP fault-injection — ограничение (R-05-impl) | TM-UNKNOWN-01/02, TM-RECOVERY-01/02, TM-FENCE-01 | PASS (с ограничением) | PASS (с ограничением) |
| 9.1 Полный security snapshot | Снапшот: политики (qual/with_check/roles), ACL всех уровней, роли+memberships, функции+prosrc-hash+search_path, констрейнты/триггеры/индексы/owners | REPEAT-01…03, SD-03 | PASS | PASS |
| 9.2 Точный состав схемы | BASE-01 exact 56; BASE-02…04 счётчики из контракта | BASE-01…06 | PASS | PASS |
| 9.3 RLS revocation | Единственный активный грант; revoke → доступ исчез; повторный запрос без старого состояния; новый грант восстанавливает только свой scope | RLS-27/28, OP-01…10, SPOOF-05 | PASS | PASS |
| 9.4 Строгое expected/actual | PASS только при equality; SQLSTATE фиксируется; harness не может записать PASS при несовпадении (проверено фактическими FAIL в цикле отладки) | вся матрица + T.add контракт | PASS | PASS |
| 10 Матрица PG16/PG17 | Чистая база на каждой версии; полный набор; логи и JSON | results_16.json / results_17.json | 170/170 | 170/170 |

## 3. Полный список тестов с вердиктами

| ID | Описание | PG16 | PG17 |
|---|---|---|---|
| BASE-01 | exact 56-table composition on PG16 | PASS | PASS |
| BASE-02 | FK count matches the design source | PASS | PASS |
| BASE-03 | CHECK count matches the design source | PASS | PASS |
| BASE-04 | trigger count matches the design source | PASS | PASS |
| BASE-05 | tables without tenant_id are exactly the platform-global set | PASS | PASS |
| BASE-06 | FORCE RLS enabled on every app table | PASS | PASS |
| RLS-01 | no context -> 0 rows (fail closed) | PASS | PASS |
| RLS-02 | tenant A sees only its workspace A1 rows | PASS | PASS |
| RLS-03 | cross-tenant read (spoofed tenant B) -> 0 rows | PASS | PASS |
| RLS-04 | workspace membership required: admin of A1 sees 0 rows in A2 | PASS | PASS |
| RLS-05 | viewer cannot widen to tenant scope | PASS | PASS |
| RLS-06 | tenant_admin tenant-scope sees A1+A2 (positive control) | PASS | PASS |
| RLS-07 | cross-tenant UPDATE invisible under ctx A1 (rowcount 0) | PASS | PASS |
| RLS-08 | cross-workspace UPDATE invisible under ctx A1 (rowcount 0) | PASS | PASS |
| RLS-09 | own-workspace UPDATE works (rowcount 1) | PASS | PASS |
| RLS-10 | INSERT into another tenant violates RLS WITH CHECK | PASS | PASS |
| RLS-11 | spoofed actor cannot see foreign user row | PASS | PASS |
| RLS-12 | self-update of privileged column (status) denied | PASS | PASS |
| RLS-13 | self-update of pass_hash denied | PASS | PASS |
| RLS-14 | password change with correct old hash allowed via definer fn | PASS | PASS |
| RLS-15 | comember read: admin sees co-member of same tenant | PASS | PASS |
| RLS-16 | comember read: user of tenant B cannot see tenant A user | PASS | PASS |
| RLS-17 | operator with NO grant row sees 0 rows | PASS | PASS |
| RLS-18 | identity is NOT taken from app.operator_id GUC (no grant -> 0 rows) | PASS | PASS |
| RLS-19 | issued but unapproved grant gives no access | PASS | PASS |
| RLS-20 | self-approval (approver == issuer) forbidden | PASS | PASS |
| RLS-21 | approved read grant -> operator reads granted workspace | PASS | PASS |
| RLS-22 | workspace grant does not open other workspace row | PASS | PASS |
| RLS-23 | grant on tenant A does not open tenant B row | PASS | PASS |
| RLS-24 | read-only grant cannot UPDATE business rows | PASS | PASS |
| RLS-25 | read_write grant allows UPDATE of business rows | PASS | PASS |
| RLS-26 | operator INSERT into business table denied (no policy) | PASS | PASS |
| RLS-27 | revoked grant closes access (rw grant g2 still covers A1) | PASS | PASS |
| RLS-28 | expired grant closes access | PASS | PASS |
| RLS-29 | operator INSERT of own grant denied | PASS | PASS |
| RLS-30 | operator UPDATE of grants denied (extends nothing) | PASS | PASS |
| RLS-31 | readonly role cannot SELECT client tables | PASS | PASS |
| RLS-32 | readonly may read platform catalog (plans) | PASS | PASS |
| RLS-33 | BI without analytics grant -> no aggregates | PASS | PASS |
| RLS-34 | BI with analytics grant -> aggregate visible | PASS | PASS |
| RLS-35 | analytics grant is tenant-scoped (B -> 0) | PASS | PASS |
| RLS-36 | revoked analytics grant closes aggregates | PASS | PASS |
| RLS-37 | operator role cannot execute grant-issue fn (no EXECUTE) | PASS | PASS |
| RLS-38 | unprivileged login cannot execute closed fn | PASS | PASS |
| RLS-39 | issue works without GUC: identity comes from trusted binding | PASS | PASS |
| RLS-40 | grant lifecycle audited (issued/approved/revoked) | PASS | PASS |
| RLS-41 | runtime cannot SET ROLE into privileged roles | PASS | PASS |
| RLS-42 | FORCE RLS on all app tables | PASS | PASS |
| RLS-43 | SET row_security=off does not bypass RLS | PASS | PASS |
| RLS-44 | viewer cannot raise own membership role (trigger) | PASS | PASS |
| RLS-45 | invited user accepts own invite (self-transition) | PASS | PASS |
| OP-01 | ws-only grant: tenants table hidden from operator (v1.2 leak fixed) | PASS | PASS |
| OP-02 | ws-only grant: tenant_memberships hidden from operator | PASS | PASS |
| OP-03 | ws-only grant: subscriptions hidden from operator | PASS | PASS |
| OP-04 | ws-only grant: operator still reads granted workspace contacts | PASS | PASS |
| OP-05 | tenant-wide grant: operator sees exactly its tenant row (content) | PASS | PASS |
| OP-06 | tenant-wide grant: tenant_memberships content = TA users only | PASS | PASS |
| OP-07 | tenant-wide grant: subscriptions of TA visible, TB absent | PASS | PASS |
| OP-08 | tenant-wide grant: contacts of TA (A1+A2) visible, TB not | PASS | PASS |
| RLS-NULL-01 | ws-A1-only grant does not open tenant-wide audit row | PASS | PASS |
| RLS-NULL-02 | tenant-wide grant opens tenant-wide audit row | PASS | PASS |
| RLS-NULL-03 | tenant-wide grant opens all TA workspace audit rows | PASS | PASS |
| RLS-NULL-04 | tenant-wide TA grant does not open TB audit rows | PASS | PASS |
| SCOPE-01 | tenant-wide read grant / tenant-wide row -> allowed | PASS | PASS |
| SCOPE-02 | tenant-wide read grant / workspace A1 row -> allowed | PASS | PASS |
| SCOPE-03 | tenant-wide read grant / workspace A2 row -> allowed | PASS | PASS |
| SCOPE-04 | tenant-wide read grant / other tenant row -> forbidden | PASS | PASS |
| SCOPE-05 | ws-A1 read grant / tenant-wide row -> forbidden | PASS | PASS |
| SCOPE-06 | ws-A1 read grant / workspace A1 row -> allowed | PASS | PASS |
| SCOPE-07 | ws-A1 read grant / workspace A2 row -> forbidden | PASS | PASS |
| SCOPE-08 | ws-A1 read grant / write request -> forbidden | PASS | PASS |
| SCOPE-09 | ws-A1 read_write grant / write own ws -> allowed | PASS | PASS |
| SCOPE-10 | ws-A1 read_write grant / write tenant-wide row -> forbidden | PASS | PASS |
| SCOPE-11 | ws-A1 read_write grant / write other ws -> forbidden | PASS | PASS |
| SPOOF-01 | spoofed app.operator_id does not widen RLS scope (still op1's grants) | PASS | PASS |
| SPOOF-02 | spoofed GUC: lifecycle fn refused (42501) | PASS | PASS |
| SPOOF-03 | issuer recorded from trusted identity (GUC matches) | PASS | PASS |
| SPOOF-04 | revoked binding: lifecycle fn refused (no trusted identity) | PASS | PASS |
| SPOOF-05 | binding restored: lifecycle fn works again | PASS | PASS |
| SPOOF-06 | beneficiary (op3) cannot approve own grant | PASS | PASS |
| SPOOF-07 | operator cannot SET ROLE into aiws_grant_admin | PASS | PASS |
| OP-09 | ws-A1 grant: op4 sees exactly 2 TA A1 contacts (content) | PASS | PASS |
| OP-10 | ws-A1 grant: op4 sees no TA tenant row | PASS | PASS |
| SD-01 | search_path hijack does not affect helper functions | PASS | PASS |
| SD-02 | helper checks membership correctly (cross-tenant false) | PASS | PASS |
| SD-03 | pg_temp shadow table cannot fake operator binding (search_path order) | PASS | PASS |
| ROLE-01 | functional roles have the exact safe attribute set | PASS | PASS |
| ROLE-02 | no functional role is a member of another role | PASS | PASS |
| ROLE-03 | logins cannot SET ROLE into privileged roles | PASS | PASS |
| ROLE-04 | pre-existing dangerous role attributes are normalized by the script | PASS | PASS |
| ROLE-05 | pre-existing dangerous membership (readonly<-rls_helper) revoked | PASS | PASS |
| GRANT-01 | PUBLIC has zero table and function privileges in app | PASS | PASS |
| GRANT-02 | aiws_app has no access to control-plane tables | PASS | PASS |
| GRANT-03 | aiws_operator cannot DML grants or operator accounts | PASS | PASS |
| GRANT-04 | operator SELECT/UPDATE surface is grant-scoped by design | PASS | PASS |
| GRANT-05 | aiws_readonly: catalogs only, no client data | PASS | PASS |
| GRANT-06 | EXECUTE matrix for SECURITY DEFINER functions | PASS | PASS |
| GRANT-07 | column privileges: sensitive user columns not updatable by app | PASS | PASS |
| MIGRATION-01 | migrator INSERT (backfill) works under FORCE RLS without GUCs | PASS | PASS |
| MIGRATION-02 | migrator sees ALL rows (RLS USING(true) policy) | PASS | PASS |
| MIGRATION-03 | runtime aiws_app cannot create tables in app schema | PASS | PASS |
| MIGRATION-04 | migrator performs migration DDL (create/drop) | PASS | PASS |
| MIGRATION-05 | after backfill runtime scope is unchanged (RLS still enforced) | PASS | PASS |
| TM-01 | TX-1 registers operation (registered) | PASS | PASS |
| TM-02 | same key+hash -> same operation (no dup) | PASS | PASS |
| TM-03 | no duplicate row for same key | PASS | PASS |
| TM-04 | same key + different hash -> conflict detected | PASS | PASS |
| TM-05 | system-level operation registered independently | PASS | PASS |
| TM-06 | system-level dedup: second insert -> no new row | PASS | PASS |
| TM-07 | concurrent same-key TX-1: exactly one row | PASS | PASS |
| TM-08 | known ROLLBACK: durable status back to registered, no receipt | PASS | PASS |
| TM-09 | retry after known rollback commits with receipt | PASS | PASS |
| TM-10 | business effect applied exactly once | PASS | PASS |
| TM-11 | known COMMIT replay: stored result, no double effect | PASS | PASS |
| TM-12 | concurrent claims: single execution, loser cannot claim after commit | PASS | PASS |
| TM-13 | reconciliation waits/skips while executor runs; no double effect | PASS | PASS |
| TM-14 | illegal transition committed->registered rejected | PASS | PASS |
| TM-15 | illegal transition registered->committed rejected | PASS | PASS |
| TM-16 | illegal transition failed->executing rejected | PASS | PASS |
| TM-17 | attempt_count regression rejected | PASS | PASS |
| TM-18 | bounded re-arm failed->registered allowed | PASS | PASS |
| TM-19 | runtime DELETE of operations denied | PASS | PASS |
| TM-20 | receipt with foreign namespace rejected | PASS | PASS |
| TM-21 | receipt of another tenant rejected | PASS | PASS |
| TM-22 | receipt with foreign request_hash rejected | PASS | PASS |
| TM-23 | system-level receipt allowed and stored | PASS | PASS |
| TM-24 | duplicate system receipt rejected by partial UK | PASS | PASS |
| TM-25 | system receipt with foreign tenant rejected | PASS | PASS |
| IDEMPOTENCY-01 | duplicate idempotency key rejected by partial UK | PASS | PASS |
| IDEMPOTENCY-02 | same key different hash: no second op, stored hash differs (conflict) | PASS | PASS |
| TM-UNKNOWN-01 | connection drop before COMMIT: durable registered, no receipt, no effect | PASS | PASS |
| TM-UNKNOWN-02 | reconciliation after drop: committed, receipt, exactly one effect | PASS | PASS |
| TM-RECOVERY-01 | two concurrent reconciliation workers: exactly one claims and one effect | PASS | PASS |
| TM-RECOVERY-02 | reconciliation after completed TX-2: no new claim, no new effect | PASS | PASS |
| TM-FENCE-01 | stale claim is fenced: late worker blocked while running and after commit | PASS | PASS |
| OUTBOX-01 | aborted TX-2 leaves NO business row, event, audit or receipt | PASS | PASS |
| OUTBOX-02 | committed TX-2 stores business row + event + receipt atomically | PASS | PASS |
| FK-01 | operation tenant NULL + workspace set rejected by CHECK | PASS | PASS |
| FK-02 | inbox cannot attach cross-tenant operation | PASS | PASS |
| FK-03 | inbox cannot attach operation of another workspace (same tenant) | PASS | PASS |
| FK-04 | outbox cannot attach cross-tenant operation | PASS | PASS |
| FK-05 | ledger cannot reference cross-tenant reservation | PASS | PASS |
| FK-06 | ledger cannot reference reservation of another workspace | PASS | PASS |
| FK-07 | payment op cannot attach cross-tenant inbox event | PASS | PASS |
| FK-08 | workspace without existing tenant rejected | PASS | PASS |
| FK-09 | workspace/tenant pair mismatch rejected (composite FK) | PASS | PASS |
| FK-10 | snapshot ref cannot cross workspace | PASS | PASS |
| FK-11 | support grant cannot reference workspace of another tenant (v1.3 composite FK) | PASS | PASS |
| FK-12 | lead cannot reference contact of another tenant | PASS | PASS |
| FK-13 | conversation cannot reference lead of another workspace | PASS | PASS |
| FK-14 | payment op cannot reference invoice of another tenant | PASS | PASS |
| FK-15 | ledger of B cannot reference reservation of A (guard) | PASS | PASS |
| FK-16 | payment op of A cannot reference invoice of B (composite FK) | PASS | PASS |
| DELETE-01 | parent op delete: inbox survives, scope kept, ref NULL | PASS | PASS |
| DELETE-02 | parent op delete: outbox survives, scope kept, ref NULL | PASS | PASS |
| DELETE-03 | contact delete: lead survives, tenant/ws kept, contact_id NULL | PASS | PASS |
| DELETE-04 | agent delete: lead survives, tenant/ws kept, agent_id NULL | PASS | PASS |
| DELETE-05 | contact delete: conversation survives, contact_id NULL, scope kept | PASS | PASS |
| DELETE-06 | lead delete: conversation survives, lead_id NULL, scope kept | PASS | PASS |
| DELETE-07 | agent delete: conversation survives, agent_id NULL, scope kept | PASS | PASS |
| DELETE-08 | lead delete: document survives, lead_id NULL, scope kept | PASS | PASS |
| DELETE-09 | lead delete: email_message survives, lead_id NULL, scope kept | PASS | PASS |
| DELETE-10 | lead delete: channel_message survives, lead_id NULL, scope kept | PASS | PASS |
| DELETE-11 | conversation delete: channel_message survives, conversation_id NULL | PASS | PASS |
| DELETE-12 | lead delete: invoice survives, lead_id NULL, scope kept | PASS | PASS |
| DELETE-13 | append-only ledger: reservation delete rejected (23503) while referenced; both rows intact | PASS | PASS |
| DELETE-14 | inbox event delete: payment op survives, tenant kept, inbox_event_id NULL | PASS | PASS |
| REPEAT-01 | security re-run leaves the FULL security snapshot unchanged | PASS | PASS |
| REPEAT-02 | drift repaired: extra grants/memberships/attrs/PUBLIC removed | PASS | PASS |
| REPEAT-03 | after drift repair the snapshot matches the approved contract | PASS | PASS |

## 4. Статусы замечаний финальной ревизии

| Замечание | Статус | Доказательство |
|---|---|---|
| 5.1 Неоднозначные ссылки tenant_id/id в RLS-политиках (кросс-tenant утечка) | **FIXED** | OP-01…10 |
| 5.2 Workspace-грант открывал tenant-wide строки | **FIXED** | SCOPE-01…11, RLS-NULL-01…04 |
| 5.3 Операторская идентичность из caller-settable GUC | **FIXED** | SPOOF-01…05, SD-03 |
| 5.4 Approver мог совпадать с бенефициаром; approve revoked/expired | **FIXED** | SPOOF-06, RLS-27/28 |
| 5.5 UPDATE на operator_accounts у aiws_operator; self-issue | **FIXED** | GRANT-03, SPOOF-02/06/07 |
| 6.2 Hygiene не чистила «чужие» memberships | **FIXED** | ROLE-02…05, REPEAT-02 |
| 7.1 bare-id FK у support_grants.workspace_id | **FIXED** | FK-11 |
| 7.2 13 составных FK SET NULL на NOT NULL-колонках | **FIXED** | DELETE-01…12/14 |
| 7.2 (частный случай) append-only ledger и FK SET NULL несовместимы | **FIXED (RESTRICT)** | DELETE-13 |
| 8.3 Unknown COMMIT: TCP fault-injection во время COMMIT | **ACCEPTED LIMITATION** | 20.9, 20.13 [R-05-impl], 23.5 |
| 9.1 Ограниченный снапшот идемпотентности v1.2 | **FIXED (полный снапшот)** | REPEAT-01…03 |
| 9.2 BASE-01 «count > 0» вместо точного состава | **FIXED** | BASE-01…06 |
| 10 Нагрузка / PgBouncer / миграции на данных | **ACCEPTED LIMITATION (этап реализации)** | 20.13, 23.5 |
