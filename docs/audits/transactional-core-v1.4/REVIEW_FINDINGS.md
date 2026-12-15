# REVIEW_FINDINGS.md — независимая техническая ревизия v1.3 и исправления v1.4

**База ревизии:** комплект v1.3, ветка `audit/transactional-core-v1.3`, commit `b1f5494495f59f96f150f8c5defd061aafae6f32` (SHA256 файлов сверены с SHA256SUMS.txt — 9/9 OK).
**Исправления:** комплект v1.4, ветка `audit/transactional-core-v1.4`.
**Верификация исправлений:** 238 тестов × PostgreSQL 16.16 + 17.12 × 3 чистых прогона = 1428 PASS / 0 FAIL (test-logs-final.txt, results_16.json, results_17.json).
Статусы: FIXED (есть конкретный тест), NOT FIXED, NOT VERIFIED, ACCEPTED LIMITATION, NOT APPLICABLE.

---

## P0

### P0-ID-1 · Доверенная идентичность пользователя и защита app.actor_id — FIXED
- **Исходная проблема (v1.3):** все end-user RLS-политики читали `current_setting('app.actor_id'/'app.tenant_id'/'app.workspace_id'/'app.ws_scope', true)`; обычная runtime-сессия могла `set_config()` любой UUID и унаследовать членства/роли указанного пользователя (эскалация внутри tenant, имперсонация любого члена другого tenant). Документ v1.3 честно фиксировал: «PostgreSQL не верифицирует GUC» — identification, не authorization.
- **Место в v1.3:** txcore_security.sql:303, 688–711 (шаблон tenant_workspace_app), 761, 778–794, 815, 836–846, 868–895, 903–906; дизайн-док §13.4 (пункт 3).
- **Риск:** критический (межконтурная эскалация привилегий).
- **Исправление в v1.4:** Trusted Actor Context (TAC): контекст устанавливается ТОЛЬКО через `app.fn_actor_establish` с проверкой HMAC-SHA256 (секрет в `app.actor_context_keys`, недоступен runtime — ACT-14), одноразовый nonce (ACT-02), TTL ≤ max_ttl (ACT-03/04), привязка строки к `(backend_pid, pg_postmaster_start_time())`, RLS `actor_sessions_self`. Все политики переписаны на `fn_session_actor_id()/tenant_id/workspace_id/scope`; GUC исключены из авторизации (ACT-06/08). Операторский контекст — `fn_operator_establish` через доверенную session-binding (ACT-16..18). GUC-проверка удалена из `fn_assert_trusted_operator`.
- **Изменённые файлы:** txcore_schema.sql (GROUP J: 3 таблицы), txcore_security.sql (§3, §4, §7a/7b/7c/7d, grants), run_tests.py (ctx/app_count, группы ACT), физический документ §13.2/13.4, THREAT_MODEL.md, MIGRATION_REQUIREMENTS.md.
- **Подтверждающие тесты:** ACT-01..18 (+SPOOF-01/02 переписаны под новую семантику).
- **Результат:** 238/238 на обеих версиях, 3 прогона.
- **Остаточные ограничения:** компромисс backend-процесса и симметричный HMAC — см. THREAT_MODEL §4; асимметричная подпись — миграционное требование (MIGRATION_REQUIREMENTS §4).

### P0-ID-2 · Тесты не доказывали невозможность impersonation Tenant Admin другого Tenant — FIXED
- **Исходная проблема:** в v1.3 сценарий «UA устанавливает app.actor_id = UB (админ Tenant B)» не был покрыт end-to-end.
- **Исправление:** сценарий разбит на ACT-06/07/08/11 (GUC-спуф без эффекта; самостоятельный выпуск контекста невозможен; multi-tenant привязка видимости), RLS-03/04/11 (изоляция), SPOOF-06 (beneficiary-approver).
- **Тесты:** ACT-06/07/08/11. **Результат:** FIXED.
- **Остаточные:** — (компромисс backend — см. P0-ID-1).

### P0-GR-1 · Тест RLS-27 не доказывал отзыв гранта — FIXED
- **Исходная проблема:** после revoke одного гранта другой активный грант (g2) продолжал открывать тот же Workspace — тест проверял «доступ остался», а не «отзыв работает».
- **Место в v1.3:** run_tests.py:428–430.
- **Исправление:** полная lifecycle-матрица на чистом операторе (OP4, гранты предварительно удалены): SGR-01 (нет гранта → 0), SGR-02 (не утверждён → 0), SGR-05 (утверждён → доступ), SGR-08 (отозван единственный → 0), SGR-12 (истёк единственный → 0; backdating запрещён CHECK — используется короткий TTL + sleep), SGR-09 (повторное утверждение отозванного запрещено 23514), SGR-10 (второй revoke — no-op, доступ не вернулся), SGR-06 (workspace-грант не открывает другой Workspace), SGR-13 (DML self-issue запрещён), SGR-14 (dual control: approver ≠ issuer ≠ beneficiary), SGR-15 (конкурентная гонка approve/revoke в двух транзакциях с FOR UPDATE: финал детерминированно revoked, грант не становится действующим).
- **Тесты:** SGR-01..15 (+ACT-17/18). **Результат:** FIXED.
- **Остаточные:** конкурентный сценарий выполнен с `lock_timeout='3s'`; исход гонки «approve проиграл по lock timeout» допустим как 40001 — покрыто набором допустимых исходов.

## P0/P1 — Transactional Core state machine

### P0-SM-1 · Неоднозначности переходов и attempt_count — FIXED
- **Исходная проблема (v1.3):** описание retry для `failed` не содержало явного обратного перехода в `registered` в явном месте алгоритма; `expired` недостаточно определён; `attempt_count` мог увеличиваться более чем в одном месте попытки (same-status UPDATE допускал рост); trigger не запрещал изменение identity metadata committed-операции.
- **Место в v1.3:** txcore_schema.sql:310–341 (guard), дизайн-док §7.7.
- **Исправление в v1.4:**
  - guard v1.4: same-status UPDATE — attempt_count НЕизменен; переход в `executing` — attempt_count ровно +1; все прочие переходы — attempt_count без изменений; полная таблица переходов (registered→executing|failed|expired; executing→committed; failed|expired→registered|failed; committed терминален) задокументирована в схеме и в документе §7.7;
  - единственная точка инкремента — claim-UPDATE в TX-2 (`UPDATE … SET status='executing', attempt_count=attempt_count+1 WHERE status='registered'`) — зафиксирована в документе;
  - новый триггер `fn_guard_committed_operation`: committed-операция полностью иммутабельна (12 полей, включая tenant_id, workspace_id, command_namespace, idempotency_key, request_hash, committed_at, attempt_count и др.);
  - receipts append-only: REVOKE UPDATE/DELETE + триггер `operation_receipts_append_only` (для владельца тоже).
- **Тесты:** IMM-00..13 (по одному на каждое критическое поле), SM-01..06 (дисциплина attempt_count, re-arm после failed, retry), TM-08/09/14..18 (ранее существовавшие).
- **Результат:** FIXED.
- **Остаточные:** —

## P1

### P1-OWN-1 · tenant_integrations: версия может принадлежать другой интеграции — FIXED
- **Исправление:** `integ_versions_id_integ_uk UNIQUE (id, integration_id)` + составной FK `tenant_integrations_version_fk (integration_version_id, integration_id) → integration_versions (id, integration_id)`.
- **Тест:** OWN-01 (чужая версия → 23503), OWN-02 (корректная пара принимается). **Результат:** FIXED.

### P1-OWN-2 · notification_recipients не доказывает membership — FIXED
- **Исправление:** составные FK `notif_rcpt_tenant_member_fk (tenant_id, user_id) → tenant_memberships` и `notif_rcpt_ws_member_fk (workspace_id, tenant_id, user_id) → workspace_memberships` (цель — новый `ws_members_scope_uk`), плюс триггер `fn_guard_notification_recipient`: требуются АКТИВНЫЕ членства tenant и workspace.
- **Тесты:** OWN-03 (чужой tenant), OWN-04 (тот же tenant, нет ws-membership), OWN-05 (suspended), OWN-06 (активный — принимается). **Результат:** FIXED.
- **Остаточные:** гарантируется состояние на момент записи; последующий перевод membership в suspended не удаляет уже созданных recipient-строк (историческая запись); при необходимости очистка — задача ретеншн-политики (вне v1.4).

### P1-OWN-3 · tasks/calendar assignee без membership-гарантии — FIXED
- **Исправление:** триггер `fn_guard_assignee_workspace` (обе таблицы): assignee должен иметь активное workspace-членство.
- **Тесты:** OWN-07 (чужой tenant), OWN-08 (не тот Workspace), OWN-09 (валидный assignee), OWN-10 (calendar чужой tenant). **Результат:** FIXED.

### P1-OWN-4 · usage_reservations / ai_usage_ledger: случайный NULL user_id — FIXED
- **Исправление:** NULL user_id формализован как «tenant-level/системное потребление без конкретного пользователя» (комментарий-контракт в DDL); NOT NULL user_id требует активного membership (триггер `fn_guard_usage_user` на обеих таблицах).
- **Тесты:** OWN-11 (чужой пользователь → отказ), OWN-12 (системная строка без user — ок), OWN-13 (ledger чужой пользователь → отказ), OWN-14 (валидный — ок). **Результат:** FIXED.

### P1-OWN-5 · Полная инвентаризация user/operator-ссылок — FIXED (документирована)
- **Исправление:** полная карта связей добавлена в физический документ (§6.1, v1.4): каждая колонка user_id/created_by/assignee/actor/operator/granted_by/approved_by/invited_by/locked_by с указанием: глобальная/tenant/обязательность/гарантия/тест. `messages.author_user_id`, `usage.*.user_id` (attribution), `audit_events.actor_id`, `recovery_log.actor_id` осознанно оставлены голыми FK/без FK как информационная атрибуция: авторизация для соответствующих таблиц обеспечивается RLS, а не атрибуцией; избыточные ограничения не добавлялись (в соответствии с ТЗ §7.5).
- **Тесты:** OWN-01..14 + BASE-02/03 (число FK/CHECK соответствует исходнику). **Результат:** FIXED (документация) / ACCEPTED LIMITATION (атрибутивные поля — осознанное решение).

### P1-RLS-1 · Полная RLS-матрица — FIXED
- **Исправление:** SECURITY_RLS_MATRIX.md сгенерирован из живых каталогов (59 таблиц, ENABLE+FORCE, политики по ролям, инварианты). Проверки: absence of bypass — ROLE-01..05, GRANT-01..07, MIGRATION-01..05, REPEAT-01..03; allowlist проверяет и опасные атрибуты, и транзитивные членства (ROLE-02/03/05). **Результат:** FIXED.

### P1-UNK-1 · «Unknown COMMIT» в v1.3 был известным rollback — PARTIALLY FIXED / NOT VERIFIED (категория TCP fault-injection)
- **Исходная проблема:** TM-UNKNOWN-01 закрывал соединение ДО COMMIT — это детерминированный rollback, не Unknown COMMIT; в v1.3 честно помечен как имитация.
- **Исправление в v1.4:** добавлен UNK-01 — реальный эксперимент: отдельное raw-socket соединение отправляет единый Query `BEGIN; …business…; COMMIT;`, пауза 400 мс (сервер гарантированно обработал), затем RST-разрыв без чтения ответа; клиент не знает исход; после переподключения — reconciliation по idempotency key: receipt доказывает committed, повторная регистрация не создаёт второго эффекта.
- **Результат:** FIXED для демонстрации механизма; **категория «TCP fault-injection» остаётся NOT VERIFIED / ACCEPTED LIMITATION** — эксперимент выполнен на unix-сокете с управляемым разрывом, детерминизм обеспечен паузой, а не сетевой инъекцией. Обязательный тест этапа реализации сохранён (MIGRATION_REQUIREMENTS).
- **Разделение категорий результата в документации:** известный rollback (TM-08, TM-UNKNOWN-01), неизвестный результат COMMIT + доказанный committed через receipt (UNK-01), доказанный not-committed (TM-UNKNOWN-01 durable registered), reconciliation (TM-RECOVERY-01/02, TM-FENCE-01).

### P1-HAR-1 · Укрепление тестового harness — FIXED
- **Исправление:** все 238 тестов имеют уникальные ID (проверено программно); строгие expected==actual; сравнение SQLSTATE; негативные тесты выполняют запрещённую операцию и проверяют отказ; контексты через TAC (никаких доверенных GUC); тесты не зависят от порядка внутри группы (локальные фикстуры, admin-счётчики как ожидания); роли тестов — только allowlist-набор.
- **Результат:** FIXED. **Остаточные:** счётчики некоторых ACT/SGR-тестов зависят от накопленных ранее строк фикстур — ожидания вычисляются динамически из admin-состояния (осознанное решение).

### P1-DOC-1 · Устаревшие критерии v1.2 (168/168) в актуальном разделе готовности — FIXED
- **Исправление:** в §22 критерии v1.2 помечены историческими; актуальный вердикт v1.4 опирается на 238×2×3 = 1428 PASS; все статусы READY/NOT VERIFIED приведены к фактическим результатам (см. §22/§23 физического документа).
- **Результат:** FIXED.

## Сводная таблица

| ID | Дефект | Статус | Тест |
|---|---|---|---|
| P0-ID-1 | GUC app.actor_id как источник идентичности | FIXED | ACT-01..18 |
| P0-ID-2 | Нет end-to-end теста impersonation tenant-admin | FIXED | ACT-06/07/08/11 |
| P0-GR-1 | RLS-27 не доказывал revoke | FIXED | SGR-01..15 |
| P0-SM-1 | State machine: attempt_count, expired, immutability | FIXED | IMM-00..13, SM-01..06 |
| P1-OWN-1 | tenant_integrations × integration_versions | FIXED | OWN-01/02 |
| P1-OWN-2 | notification_recipients membership | FIXED | OWN-03..06 |
| P1-OWN-3 | tasks/calendar assignee | FIXED | OWN-07..10 |
| P1-OWN-4 | usage user binding | FIXED | OWN-11..14 |
| P1-OWN-5 | Инвентаризация атрибутивных полей | FIXED / ACCEPTED LIMITATION | OWN + документ §6.1 |
| P1-RLS-1 | Полнота RLS-матрицы | FIXED | SECURITY_RLS_MATRIX + ROLE/GRANT/REPEAT |
| P1-UNK-1 | Настоящий Unknown COMMIT | PARTIALLY FIXED; TCP fault-injection: NOT VERIFIED | UNK-01 |
| P1-HAR-1 | Harness: уникальные ID, строгие сравнения | FIXED | вся матрица |
| P1-DOC-1 | Устаревшие критерии v1.2 | FIXED | документ §22 |
| — | Нагрузочные характеристики (per-row fn_session_*) | NOT VERIFIED / ACCEPTED LIMITATION | — |
| — | PgBouncer-совместимость пула | NOT VERIFIED / ACCEPTED LIMITATION | — |
