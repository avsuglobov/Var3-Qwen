# SECURITY_REVIEW — детальный разбор TAC и безопасности (W-2.0)

**Дата:** 2026-12-17. **База:** `review/w2-0-close-documents` @ `25dad022…`. Все выводы ниже основаны на фактическом SQL-коде `infra/txcore/migrations/TC-0108-security-layer.sql` (побайтово равен эталонному `txcore_security.sql` v1.5.1, sha256 `de0bb23d80fe72ba195c35ce1a3ccd9cf055c2c35ee566d8a3ce8f1c33ac44c9`) и документах OAD-04/D-02.

---

## 1. Выпуск и проверка actor context — `fn_actor_establish`

Фактический код (строки TC-0108, идентично эталону v1.5.1):

| Свойство | Реализация в SQL | Оценка |
|---|---|---|
| Криптография | `public.hmac(convert_to(canon,'UTF8'), v_secret,'sha256')` — HMAC-SHA256; секрет из `app.actor_context_keys` (`key_id = p_key_id AND enabled AND retired_at IS NULL`) | ✓ соответствует SPEC §4.1, OAD-04 |
| Fail-closed на ключ | неизвестный/отключённый/retired ключ → `42501` (‘unknown or disabled signing key’) | ✓ |
| TTL | `p_until > now()` и `epoch(p_until-now) ≤ v_ttl` (max_ttl_seconds); иначе `42501` | ✓ |
| Валидация payload | scope ∈ {tenant, workspace}; противоречия workspace/scope → `22023` | ✓ |
| Активный актор | проверка `app.users.status = 'active'` при establish (`42501`); memberships НЕ перепроверяются сознательно — RLS-политики независимо привязаны к durable-членствам (fail closed) | ✓ осознанный дизайн (закомментирован в SQL) |
| Каноническая строка | `key_id|nonce|epoch(until)|actor|tenant|workspace|scope`; «MUST match the backend byte-for-byte» | ✓ |
| Nonce | одноразовый: INSERT в `actor_context_nonces`; `unique_violation` → `42501` («context replay rejected (nonce reuse)»); housekeeping-удаление устаревших (>10 мин) | ✓ replay-защита |
| Подпись | `v_mac IS DISTINCT FROM decode(p_signature,'hex')` → `42501` | ✓ |
| Привязка к соединению | INSERT в `actor_sessions (backend_pid, server_start, actor_id, tenant_id, workspace_id, scope, established_at, expires_at, nonce)` с `pg_backend_pid(), pg_postmaster_start_time()`; ON CONFLICT (backend_pid) DO UPDATE — перезапись строки сессии | ✓ connection-bound, не GUC |

**Вывод:** механизм соответствует утверждённой спецификации и заявленному инварианту «контекст привязан к соединению, establish — внутри TX-2, GUC инертны». Transaction-local GUC не вводится (D-05 закрыт нормативно).

## 2. Очистка и чтение контекста

- `fn_actor_session_clear()` — `DELETE FROM app.actor_sessions WHERE backend_pid = pg_backend_pid()` (SECURITY DEFINER): clear-on-return пула — протокол IMPL-TAC pool-hygiene поддержан SQL-механизмом.
- `fn_session_context()` — `SELECT … FROM actor_sessions WHERE backend_pid = pg_backend_pid() AND server_start = pg_postmaster_start_time() AND expires_at > now()` — только собственная, актуальная строка соединения; `SECURITY INVOKER` (STABLE, `SET search_path = app, pg_temp`). Производные `fn_session_actor_id/tenant_id/workspace_id/scope` — те же свойства.
- Рестарт сервера инвалидирует все контексты (якорь `server_start`) — защита от pid-reuse между инстансами.

## 3. Операторский контекст

`fn_operator_establish(p_operator uuid, p_tenant, p_workspace, p_scope)` — SECURITY DEFINER: идентичность оператора — привязка `operator_accounts.db_principal ↔ session_user` (клиент не может подменять session_user); контекст — только там, где у оператора есть действующий support-grant (approved/not-revoked/not-expired, dual control). GUC в операторской идентичности не участвует.

## 4. Состав и владелец функций (D-06) — фактический подсчёт

Программный разбор всех миграций TC-0102…TC-0108 (источник истины — SQL):

| Класс | Состав | Владелец | Контроль |
|---|---|---|---|
| SECURITY DEFINER (16) | fn_actor_establish, fn_actor_session_clear, fn_operator_establish, fn_actor_is_tenant_member, fn_actor_is_workspace_member, fn_actor_has_tenant_role, fn_support_grant_allows, fn_operator_from_session, fn_assert_trusted_operator, fn_user_change_password, fn_analytics_usage_monthly, fn_issue/approve/revoke_support_grant (3), fn_issue/revoke_analytics_grant (2) | `aiws_rls_helper` (явные `ALTER … OWNER TO`) | `SET search_path = app, pg_temp`; ноль dynamic SQL; EXECUTE отозван у PUBLIC; точечные GRANT EXECUTE |
| SECURITY INVOKER (5) | fn_session_context, fn_session_actor_id, fn_session_tenant_id, fn_session_workspace_id, fn_scope (fn_session_scope) | `aiws_rls_helper` | намеренно INVOKER (права = вызывающего; строки ограничивает RLS) — подтверждено эталонным SECURITY_CONTRACT.md:86 |
| Guard-функции (11) | 9 с явным OWNER TO migrator (fn_receipt_matches_operation, fn_guard_operation_transition, fn_guard_committed_operation, fn_guard_notification_recipient, fn_guard_assignee_workspace, fn_guard_usage_user, fn_ledger_reservation_scope, fn_guard_membership_update, fn_reject_mutation) + 2 неявно (fn_inbox_operation_scope, fn_outbox_operation_scope — созданы migrator-раннером, переприсвоения нет → владелец migrator) | `aiws_migrator` | триггерные CHECK-guard'ы схемного уровня |
| **Итого 32** | 21 у `aiws_rls_helper` + 11 у `aiws_migrator` | — | **новое текстуальное заявление спецификации верно** (старое «22 SD» — неточно) |

Важно: `aiws_rls_helper` — NOLOGIN, BYPASSRLS — единственное обоснованное исключение контракта (минимальные гранты, без dynamic SQL).

## 5. RLS-привязка к durable-членствам

Политика `tenant_workspace_app FOR ALL TO aiws_app` (генерируется per-table для таблиц с tenant_id+workspace_id):
`fn_actor_is_tenant_member(fn_session_actor_id(), …tenant_id) AND (scope='tenant' AND fn_actor_has_tenant_role(...,'manager') OR workspace_id = fn_session_workspace_id() AND fn_actor_is_workspace_member(...))` — и в USING, и в WITH CHECK. Отсутствие/истечение контекста — 0 строк (fail closed); подписанный, но без-membership контекст не даёт данных (защита от DoS-вектора через «подписанный, но безпривилегийный» контекст).

## 6. Модель секрета (OAD-04 / D-02)

- Инвариант P0-2 сохранён: секрет рождается во внешнем источнике; deploy-принципал (не runtime) выполняет контрактный INSERT в `actor_context_keys` и доставляет секрет в память backend (keyring); **runtime никогда не читает секрет из БД; административных DB-сессий нет**. В `web/` нет ни одной ссылки на `actor_context_keys` — инвариант фактически соблюдён на текущем коде.
- Ротация ≥ 90 дней / немедленно при компрометации; дренаж ≤ max_ttl (120 c); `retired_at` без удаления (история nonce сохраняется).
- D-02 (принято 2026-12-17): раздельные значения и keyring на dev/test/staging/production; production-секрет недоступен разработчикам, CI и staging; раздельные полномочия provisioning/доставка/ротация/отзыв с аудитом. Реализация — W-2.1 (провайдер KMS + runbook) — корректно вынесена и не подменена.
- Гигиена (OAD-04 §8): запрет секрета в логах/CI-логах, core-дамлах/crash, диагностических endpoint'ах, pg_dump, репозитории (вкл. тестовые фикстуры), кэширование TAC-токенов.

## 7. Фактическая гигиена секретов (проверено сканированием)

- Полный скан паттернов секретов по репозиторию: совпадения — только в `web/tests/*` с заведомо тестовыми значениями («test-key-1234567890», «top-secret-avito», «sk-test-…») — фикстуры, не значения.
- `.env.production.example`: `AIWS_MASTER_KEY=`, `POSTGRES_PASSWORD=`, `BACKUP_ENCRYPTION_KEY=` — пустые; compose требует `${POSTGRES_PASSWORD:?}`; `assertProductionConfig` блокирует общеизвестные пароли — без вывода значений.
- `web/.env.example`: переменных TAC-секрета нет.
- CI-workflow'ы: **ноль обращений к `secrets.`** — CI не содержит никаких секретов (согласуется с D-11: ACT/SPOOF с реальным ключом в CI невозможны, стендовые прогоны — вне CI).
- TC-0301 (провижининг) не существует — provisioning на любых средах не выполнялся.

## 8. Модель угроз — сверка

- Эталон THREAT_MODEL v1.5.1: 14 векторов (строки 26–41+, таблица подтверждена) + остаточные риски §4 (стр. 49–55). W2_SECURITY_THREAT_MODEL наследует эталон и добавляет W-2-специфику — структура (вектор/источник/механизм/тест/остаточный риск) соответствует.
- Семантика ACT сверена с эталонным run_tests.py: ACT-06 — «set_config GUC spoof has NO effect on visibility»; ACT-08 — «viewer cannot escalate via GUC spoof»; ACT-07 — «runtime cannot mint a context for another user (no secret)». Новое разделение в SECURITY_PLAN §2.2 и readiness §12 (ACT-06/08 — инертность; ACT-07 — отдельная проверка) — **точно**.
- Остаточный риск R-11 (компрометация backend-процесса → валидные TAC-токены) — принят (TTL ≤ 120 c, nonce, deny-all, аудит); полное закрытие — асимметрия Ed25519 (OQ-04-2, вне базового плана) — осознанное решение, зафиксировано корректно.

## 9. Вывод по безопасности

SQL-контракт TAC/security полностью соответствует утверждённой спецификации v1.0.1/v1.5.1: криптография, nonce/TTL, привязка к соединению, GUC-инертность, fail-closed, SD/SI-дисциплина, минимизация привилегий, гигиена секрета. Документация после W-2.0-CLOSE приведена к фактическому SQL (D-06). Деградации безопасности в изменениях проверяемой ветки нет (изменения — только Markdown). Открытых вопросов безопасности, требующих изменения SQL-контракта, нет.
