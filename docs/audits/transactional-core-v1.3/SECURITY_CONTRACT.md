# Var3-Qwen Transactional Core v1.3 — SECURITY CONTRACT (итоговый, компактный)

Статус: верифицирован исполнимой матрицей 170 тестов × PostgreSQL 16.16 / 17.12 (340 PASS / 0 FAIL, три чистых прогона). Доказательства: `results_16.json`, `results_17.json`, `test-logs-final.txt`; полная трассировка — `TEST_TRACEABILITY_MATRIX.md`.

## 1. Роли и принципалы

| Роль | Атрибуты (нормализуются при каждом применении скрипта) | Назначение |
|---|---|---|
| `aiws_migrator` | NOLOGIN, NOSUPERUSER, NOBYPASSRLS, **без членов** | owner схемы/таблиц; DDL и data-миграции под политиками `migrator_full USING(true)` (FORCE RLS сохраняется) |
| `aiws_app` | NOLOGIN, NOBYPASSRLS | runtime DML; одной permissive-политикой на таблицу, привязанной к durable memberships |
| `aiws_readonly` | NOLOGIN, NOBYPASSRLS | **ноль клиентских данных**: только платформенные каталоги + SECURITY DEFINER агрегат, gated строкой `analytics_grants` |
| `aiws_operator` | NOLOGIN, NOBYPASSRLS | support-консоль: SELECT по гранту, UPDATE только при scope read_write; INSERT/DELETE запрещены; grants и operator_accounts — read-only |
| `aiws_rls_helper` | NOLOGIN, **BYPASSRLS**, минимальные явные гранты | владелец 13 SECURITY DEFINER функций; BYPASSRLS допустим т.к. функции без dynamic SQL, `SET search_path = app, pg_temp`, EXECUTE отозван у PUBLIC |
| `aiws_grant_admin` | NOLOGIN, NOBYPASSRLS | членство staff-логинов авторизует функции жизненного цикла грантов |

**Allowlist memberships** (всё вне списка отзывается при каждом применении): `aiws_app←app_login`; `aiws_readonly←ro_login,bi_login`; `aiws_operator←op_login,op2_login,op3_login`; `aiws_grant_admin←ga_login,ga2_login,op3_login`; `aiws_migrator`/`aiws_rls_helper` — без членов. Функциональные роли не могут быть членами других ролей. Доказательство: ROLE-01…05, REPEAT-02.

## 2. Доверенная идентичность оператора (P0-5.3)

1. Каждый оператор — отдельный PostgreSQL LOGIN-принципал; соответствие «принципал → операторский аккаунт» — `operator_accounts.db_principal` (+ `status`), partial UNIQUE, управление только migrator/DB-админом; runtime-роли не имеют DML-грантов на таблицу.
2. `app.fn_operator_from_session()` (SECURITY DEFINER, владелец `aiws_rls_helper`) резолвит оператора из **`session_user`** — клиент не может его изменить.
3. `app.operator_id` — не доказательство личности: если установлен и не совпадает с доверенной идентичностью → отказ 42501; отсутствие/отзыв привязки → отказ 42501 (`fn_assert_trusted_operator`).
4. Все операторские RLS-политики и функции жизненного цикла получают оператора только через эту функцию.
Доказательство: SPOOF-01…07, SD-03, GRANT-06, RLS-39.

## 3. Гранты оператора (P0-5.2, 5.4, 5.5)

- **Семантика scope** (`fn_support_grant_allows`): владение строки и действие разделены. Tenant-wide строка (`workspace_id IS NULL`) ⇔ только tenant-wide грант; workspace-строка ⇔ tenant-wide ИЛИ грант этого workspace. Workspace-грант никогда не открывает tenant-wide строки; `read_write` не расширяет охват.
- Грант действителен только при: тот же tenant, тот же оператор, `approved_at IS NOT NULL`, `revoked_at IS NULL`, `expires_at > now()`, достаточный scope.
- Tenant-global поверхности (`tenants`, `tenant_memberships`, `subscriptions`, `users`) — только tenant-wide грант.
- **Жизненный цикл**: issued → approved → revoked (терминально); expired — производное состояние. Approver ≠ issuer (CHECK + функция), approver ≠ бенефициар (CHECK `support_grants_approver_ne_operator` + функция); approve отозванного → 23514, истёкшего → 22023; повторные approve/revoke — no-op; self-issue → 23514; всё аудируется в `audit_events`.
- **Оператор не может**: создать/расширить/продлить/отозвать/подтвердить грант прямым DML (все DML-гранты отозваны, политик записи нет), изменить свой scope/tenant/workspace, изменить привязку или аккаунт (UPDATE на `operator_accounts` отозван, политика SELECT-only по доверенной привязке), `SET ROLE` в привилегированную роль.
Доказательство: SCOPE-01…11, RLS-NULL-01…04, OP-01…10, RLS-19…30, SPOOF-01…07, GRANT-02…06.

## 4. RLS-контур

- ENABLE + **FORCE** RLS на всех 56 таблицах; `SET row_security=off` не обходится (42501); отсутствие контекста = 0 строк (fail closed).
- `aiws_app`: одна permissive-политика на таблицу; tenant И workspace проверяются совместно и привязаны к durable membership-строкам, не к «голым» GUC; подмена GUC без membership даёт 0 строк.
- `aiws_operator`: `operator_grant_read` (SELECT) / `operator_grant_write` (UPDATE, read_write) — только через `fn_support_grant_allows`; INSERT/DELETE — политик нет → запрещено.
- Политики без коррелированных подзапросов с неоднозначными именами колонок (дефект v1.2 устранён: все ссылки на строку — типизированные параметры).
- Чувствительные колонки `users` (`pass_hash`, `pass_salt`, `status`, `totp_enabled`) не имеют UPDATE-гранта у `aiws_app`; смена пароля — SECURITY DEFINER функцией с доказательством старого хэша.
Доказательство: RLS-01…45, BASE-06, GRANT-07.

## 5. PUBLIC-гигиена и EXECUTE-матрица

- PUBLIC: 0 табличных и 0 функциональных привилегий в схеме `app`; USAGE схемы отозван.
- EXECUTE выдан точечно (матрица в тесте GRANT-06): помощники политик — aiws_app/aiws_operator; lifecycle — только aiws_grant_admin; аналитика — aiws_readonly; смена пароля — aiws_app.
- Любой лишний PUBLIC EXECUTE/GRANT устраняется повторным применением скрипта (REPEAT-02).
Доказательство: GRANT-01…07, REPEAT-02.

## 6. SECURITY DEFINER (13 функций)

Владелец `aiws_rls_helper`; `SET search_path = app, pg_temp` (pg_temp замыкает путь — shadow-таблица не затеняет доверенные объекты, SD-03); ноль dynamic SQL; EXECUTE отозван у PUBLIC; helper имеет только явные минимальные табличные/колоночные гранты. Привилегированные функции: `pg_has_role(session_user,'aiws_grant_admin','member')` + доверенная идентичность; BYPASSRLS helper не заменяет SQL-привилегии. Доказательство: SD-01…03, RLS-37/38, GRANT-06.

## 7. Миграционная модель (P0-6.4)

`aiws_migrator` — единственный владелец и единственный путь DDL; под FORCE RLS работает через `migrator_full USING(true)`; backfill не зависит от session GUC; runtime не может выполнить миграционный DDL (нет CREATE на схеме) и не может стать migrator (нет membership, SET ROLE → 42501); после миграций runtime-права не меняются. Доказательство: MIGRATION-01…05, ROLE-03, BASE-06.

## 8. Идемпотентность security-контракта

Полный снапшот (политики с USING/WITH CHECK и ролями; табличные/колоночные/функциональные ACL; атрибуты и memberships ролей; функции с prosrc-hash и search_path; FK/CHECK-определения; триггеры; индексы; владельцы) идентичен до/после повторного применения; seeded drift (лишние GRANT, rogue memberships, BYPASSRLS, PUBLIC EXECUTE/USAGE) устраняется re-run. Идемпотентность не сохраняет неизвестные небезопасные права. Доказательство: REPEAT-01…03, SD-03, ROLE-04/05.

## 9. Границы контракта (честные)

- TCP fault-injection во время COMMIT не выполнен (Unknown COMMIT покрыт протоколом reconciliation и эквивалентами; полный тест — R-05-impl, этап реализации).
- Защита от подмены end-user `app.actor_id` внутри своего tenant лежит на аутентификации приложения и аудите (PostgreSQL не верифицирует GUC криптографически); операторская идентичность от этого не зависит (13.4).
- Компрометация DB-админа, управляющего привязками и allowlist'ом, = компромисс модели (граница угрозы BaaS).
- Нагрузка, PgBouncer, миграции на существующих данных — этап реализации.
