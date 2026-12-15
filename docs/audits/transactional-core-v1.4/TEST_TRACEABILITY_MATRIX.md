# TEST_TRACEABILITY_MATRIX — Transactional Core v1.4

Трассировка «требование ревизии → SQL-контракт → тесты → результат». Матрица: **238 тестов × PostgreSQL 16.16 + 17.12 = 476 PASS на прогон; 3 чистых прогона = 1428 PASS / 0 FAIL** (test-logs-final.txt, results_16.json, results_17.json). Каждая проверка сравнивает ожидаемое и фактическое значение (strict expected == actual); негативные тесты выполняют запрещённую операцию и проверяют отказ по SQLSTATE.

## 1. Сводка по группам

| Группа | Требование (раздел ТЗ ревизии v1.4) | Контракт | Тестов | PASS PG16.16 | PASS PG17.12 |
|---|---|---|---|---|---|
| BASE-01…06 | §12/§8 — состав схемы и инварианты DDL | 59 таблиц, счётчики FK/CHECK/триггеров, FORCE RLS | 6 | 6 | 6 |
| RLS-01…45 | §4/§8 — изоляция tenant/workspace по durable memberships, fail closed | tenant_workspace_app + session-функции TAC | 45 | 45 | 45 |
| OP-01…10 | §5 — операторские поверхности, content-проверки | fn_support_grant_allows | 10 | 10 | 10 |
| SCOPE-01…11 + RLS-NULL-01…04 | §5 — все 6 вариантов «грант × строка», NULL-workspace строки | fn_support_grant_allows | 15 | 15 | 15 |
| SPOOF-01…07 | §4/§5 — подмена GUC/идентичности бесполезна | TAC + session-binding оператора | 7 | 7 | 7 |
| ACT-01…18 | **§4 (P0) — доверенная идентичность** | fn_actor_establish / fn_session_* / actor_sessions | 18 | 18 | 18 |
| SGR-01…15 | **§5 (P0) — полный lifecycle support grant + гонка** | fn_issue/approve/revoke + FOR UPDATE | 15 | 15 | 15 |
| IMM-00…13 | **§6.3 — иммутабельность committed + append-only receipts** | fn_guard_committed_operation + operation_receipts_append_only | 14 | 14 | 14 |
| SM-01…06 | **§6.1/6.2 — attempt_count и переходы** | fn_guard_operation_transition v1.4 | 6 | 6 | 6 |
| OWN-01…14 | **§7 — ownership/membership связи** | составные FK + guard-триггеры | 14 | 14 | 14 |
| UNK-01 | **§9 — реальный Unknown COMMIT** | raw-socket разрыв после COMMIT + reconciliation | 1 | 1 | 1 |
| SD-01…03 | §8 — SECURITY DEFINER гигиена | search_path, pg_temp shadow | 3 | 3 | 3 |
| ROLE-01…05 | §8 — атрибуты ролей, allowlist, транзитивные memberships | ROLE_ALLOWLIST | 5 | 5 | 5 |
| GRANT-01…07 | §8 — PUBLIC-гигиена, EXECUTE-матрица, колонки | гранты v1.4 (вкл. TAC) | 7 | 7 | 7 |
| MIGRATION-01…05 | §8 — миграционная модель под FORCE RLS | aiws_migrator | 5 | 5 | 5 |
| TM-01…25 | §6 — машина состояний, TX-1/TX-2, receipts | operations/operation_receipts | 25 | 25 | 25 |
| TM-UNKNOWN-01/02, TM-RECOVERY-01/02, TM-FENCE-01 | §6.2 — rollback/reconciliation/fencing | durable registration + receipts | 5 | 5 | 5 |
| OUTBOX-01/02 | §6 — атомарность business+outbox+audit+receipt | TX-2 | 2 | 2 | 2 |
| FK-01…16 | §7 — составные ownership FK (v1.3) | 13 FK | 16 | 16 | 16 |
| DELETE-01…14 | §7 — column-list SET NULL, ledger RESTRICT | FK actions | 14 | 14 | 14 |
| REPEAT-01…03 | §11 — идемпотентность security-контракта, drift | security snapshot | 3 | 3 | 3 |
| **ИТОГО** | | | **238** | **238** | **238** |

## 2. Трассировка требований ревизии v1.4 → SQL → тесты

| Требование | Контракт в SQL | Тесты | Результат |
|---|---|---|---|
| 4.2 Подписанный контекст пользователя: алгоритм/формат/подделка/срок/replay/привязка/ключи | `app.fn_actor_establish` (HMAC-SHA256 pgcrypto, каноническая строка, nonce PK, TTL ≤ max_ttl, `(backend_pid, server_start)`), `app.actor_context_keys/nonces/sessions` | ACT-01…07, ACT-12…15 | PASS / PASS |
| 4.3 Сценарий UA→UB (Tenant B) и аналоги (admin/manager/viewer/invited/revoked/multi-tenant) | RLS через `fn_session_*` + durable memberships | ACT-06…11, RLS-03/04/11, SPOOF-06/07 | PASS / PASS |
| 4.4 Все USING/WITH CHECK/fn_actor_*/SD-функции/invites/password/аудит без GUC | переписанные политики §7b–7f; `fn_user_change_password` по `fn_session_actor_id`; `fn_guard_membership_update` | ACT-06/08, RLS-13/14, RLS-37/38, SD-01…03 | PASS / PASS |
| 5. Support grant lifecycle: 13 обязательных проверок + конкурентный approve/revoke | `fn_issue/approve/revoke_support_grant` (+FOR UPDATE), CHECK-и DDL | SGR-01…15 | PASS / PASS |
| 6.1–6.2 Таблица переходов; attempt_count ровно +1 в claim | `fn_guard_operation_transition` v1.4; claim-UPDATE в TX-2 | SM-01…06, TM-08…18 | PASS / PASS |
| 6.3 Иммутабельность committed (каждое поле) | `fn_guard_committed_operation`; append-only receipts | IMM-00…13 | PASS / PASS |
| 7.1 tenant_integrations × integration_versions | `integ_versions_id_integ_uk` + `tenant_integrations_version_fk` | OWN-01/02 | PASS / PASS |
| 7.2 notification_recipients membership | `notif_rcpt_tenant_member_fk`, `notif_rcpt_ws_member_fk`, `ws_members_scope_uk`, guard-триггер | OWN-03…06 | PASS / PASS |
| 7.3 tasks/calendar assignee | `fn_guard_assignee_workspace` (триггеры обеих таблиц) | OWN-07…10 | PASS / PASS |
| 7.4 usage_reservations / ai_usage_ledger user binding | `fn_guard_usage_user` + контракт NULL=userless system row | OWN-11…14 | PASS / PASS |
| 7.5 Полная инвентаризация user/operator ссылок | документ §6.1 (v1.4); атрибутивные поля — осознанно голые FK | OWN + BASE-02/03 | PASS / PASS |
| 8. Полная RLS-матрица, обходы, allowlist-атрибуты | SECURITY_RLS_MATRIX.md (сгенерирована из каталогов) | ROLE-01…05, GRANT-01…07, MIGRATION-01…05, BASE-05/06 | PASS / PASS |
| 9. Реальный Unknown COMMIT | raw-socket клиент; loss после COMMIT; reconciliation; UNK-01 | UNK-01 (+TM-08/TM-UNKNOWN-01 как известный rollback) | PASS / PASS (см. оговорку о категории) |
| 10. Harness: уникальные ID, strict compare, SQLSTATE, негативные тесты | run_tests.py v1.4 | вся матрица + программная проверка уникальности ID | PASS / PASS |
| 11. PG16+PG17, чистые БД, 3 прогона, повторное применение security | run_tests.py main/final series | test-logs-final.txt, REPEAT-01…03 | PASS / PASS ×3 |
| 12. Согласованность трёх артефактов; статусы без устаревших критериев | документ §22/§23 v1.4 | ревизия документа | DONE |

## 3. Полный список тестов (238)

Полные строки expected/actual — в `results_16.json` / `results_17.json` (машиночитаемо) и `test-logs-final.txt` (человеко-читаемо). Краткий индекс:

| ID | Описание (кратко) | PG16 | PG17 |
|---|---|---|---|
| BASE-01…06 | 59 таблиц; счётчики FK/CHECK/триггеров; platform set; FORCE RLS | PASS ×6 | PASS ×6 |
| RLS-01…45 | изоляция, fail closed, self-service, cross-workspace/tenant DML | PASS ×45 | PASS ×45 |
| OP-01…10 | операторские поверхности + content-проверки | PASS ×10 | PASS ×10 |
| SCOPE-01…11 | 6 «грант × строка» вариантов, read vs read_write | PASS ×11 | PASS ×11 |
| RLS-NULL-01…04 | tenant-wide строки закрыты от workspace-грантов | PASS ×4 | PASS ×4 |
| SPOOF-01…07 | GUC-спуф не меняет охват/издателя; beneficiary; SET ROLE | PASS ×7 | PASS ×7 |
| ACT-01…18 | TAC: forge/replay/expiry/TTL/key/spoof/impersonation/escalation/invited/suspended/multi-tenant/isolation/clear/secrets/direct-insert/operator | PASS ×18 | PASS ×18 |
| SGR-01…15 | lifecycle 13 проверок + гонка approve/revoke | PASS ×15 | PASS ×15 |
| IMM-00…13 | committed immutability по полям + append-only receipts | PASS ×14 | PASS ×14 |
| SM-01…06 | attempt_count discipline; re-arm; retry | PASS ×6 | PASS ×6 |
| OWN-01…14 | integrations/notifications/tasks/calendar/usage | PASS ×14 | PASS ×14 |
| UNK-01 | Unknown COMMIT + reconciliation | PASS | PASS |
| SD-01…03 | search_path hijack, pg_temp shadow | PASS ×3 | PASS ×3 |
| ROLE-01…05 | атрибуты, allowlist, транзитивные memberships | PASS ×5 | PASS ×5 |
| GRANT-01…07 | PUBLIC-гигиена, control-plane, EXECUTE, колонки | PASS ×7 | PASS ×7 |
| MIGRATION-01…05 | migrator под FORCE RLS | PASS ×5 | PASS ×5 |
| TM-01…25 | state machine, idempotency, receipts | PASS ×25 | PASS ×25 |
| TM-UNKNOWN/RECOVERY/FENCE | rollback/recon/fencing | PASS ×5 | PASS ×5 |
| OUTBOX-01/02 | атомарность TX-2 | PASS ×2 | PASS ×2 |
| FK-01…16 | составные ownership FK | PASS ×16 | PASS ×16 |
| DELETE-01…14 | column-list SET NULL; ledger RESTRICT | PASS ×14 | PASS ×14 |
| REPEAT-01…03 | security snapshot + drift re-run | PASS ×3 | PASS ×3 |

## 4. Статусы особых пунктов

| Пункт | Статус | Комментарий |
|---|---|---|
| TCP fault-injection во время COMMIT | ACCEPTED LIMITATION / NOT VERIFIED | UNK-01 — контролируемый эксперимент (unix-сокет, RST после COMMIT); детерминированный TCP-тест — этап реализации (MIGRATION_REQUIREMENTS) |
| Нагрузочные характеристики per-row RLS-функций | ACCEPTED LIMITATION | не измерялись (как и в v1.3) |
| PgBouncer-совместимость | ACCEPTED LIMITATION | дисциплина пула описана в MIGRATION_REQUIREMENTS §3.3 |
| Симметричный HMAC → асимметричная подпись | ACCEPTED LIMITATION (миграционное требование) | pgcrypto не имеет verify-примитива |
