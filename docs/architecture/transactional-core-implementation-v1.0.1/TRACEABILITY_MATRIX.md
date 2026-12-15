# TRACEABILITY_MATRIX — Var3-Qwen Transactional Core Implementation v1.0.1

**Назначение:** сквозная трассировка «Physical Design v1.5.1 → Implementation Specification v1.0 → миграции → тесты → волны». Обеспечивает, что каждое требование утверждённой архитектуры покрыто реализационным решением, миграцией и проверкой, и наоборот — каждое решение спецификации имеет основание.

Обозначения: PD — TRANSACTIONAL_CORE_PHYSICAL_DESIGN.md v1.5.1 (раздел); SPEC — TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC.md (раздел); MIG — POSTGRES_MIGRATION_PLAN.md; APP — APPLICATION_MIGRATION_MAP.md; TEST — TESTING_AND_ACCEPTANCE_PLAN.md. Тестовые группы v1.5.1 (264) — преемственно переиспользуются как L1-регресс; IMPL-* — новые прикладные наборы.

---

## 1. Архитектурные требования → реализация → проверки

| # | Требование (PD) | SPEC | MIG / APP | Тесты (v1.5.1 + IMPL) | Волна |
|---|---|---|---|---|---|
| R-01 | Модель данных: 62 таблицы, 8 групп, ownership-triple, составные FK, типы (PD §3, §4, §5, §6) | §3.2 | TC-0102…TC-0107 | BASE-01…06; FK-01…16; DELETE-01…14; DB-T-03/04 | W-1 |
| R-02 | Роли/LOGIN-контракт/allowlist/нормализация (PD §13.1, §13.5a) | §3.1 | TC-0108; SECURITY_PLAN §1 | ROLE-01…05; LR-01…17; REPEAT-01…03 | W-1 |
| R-03 | RLS ENABLE+FORCE, политики tenant_workspace_app/operator/migrator (PD §13.3) | §3.2 | TC-0108 | RLS-01…45; RLS-NULL-01…04; MIGRATION-01…05 | W-1 |
| R-04 | Trusted Actor Context: HMAC, nonce, TTL, привязка к backend, гигиена пула; единая модель секрета (PD §13.2; MR §2–§4; v1.0.1 P0-2) | §4 (§4.2 — единая модель) | TC-0103 (таблицы), TC-0301 (ключ; provisioning-процесс); tac/* | ACT-01…18; SPOOF-01/02; TAC-01…10; IMPL-TAC/SEC-01…04 | W-2 |
| R-05 | Операторский контур: db_principal-привязка, support grants lifecycle, dual control (PD §13.4, §13.7) | §4.4, §7.1 | TC-0108; SECURITY_PLAN §2.4 | SGR-01…15; OP-01…10; SCOPE-01…11; SPOOF-03…07; IMPL-SEC-08 | W-1, W-3 |
| R-06 | BI-доступ: только SD-агрегаты + analytics_grants (PD §13.8) | — (контракт без изменений) | TC-0108 | RLS-31…36 | W-1 |
| R-07 | Transaction Manager TX-1/TX-2, шаги 0–14 (PD §7) | §5.1–5.2 | tx/tm.ts (APP §1) | TM-01…25; IMPL-TX-01…08, 14/15 | W-2, W-4 |
| R-08 | Машина состояний operations; attempt_count; иммутабельность committed; append-only receipts; bounded re-arm (PD §7.7; v1.0.1 P0-3) | §5.2/§5.2.1 | TC-0103 (триггеры-стражи) | SM-01…06; IMM-00…13; TM-01…12; IMPL-TX-14/15 | W-1, W-2, W-4 |
| R-09 | Unknown COMMIT: доказательства исходов, reconciliation (PD §9; v1.0.1 — включая expired) | §5.3–5.4 | tx/reconciliation.ts | UNX-01…10; TM-UNKNOWN/RECOVERY/FENCE; IMPL-TX-08…10; RB-04…07 | W-2, W-4 |
| R-10 | Prepared transactions запрещены (PD §9.8) | §3.2 | TC-0101 (проверка) | IMPL-OPS-05; мониторинг pg_prepared_xacts | W-0/W-1 |
| R-11 | Fencing: контрольные строки, generation, quarantine/recovery (PD §10) | §5.7 | TC-0102 (control-строки), TC-0201 (данные); ROLLBACK §4.2 | TM-FENCE-01; TM-10; IMPL-TX-11 | W-2, W-3 |
| R-12 | Идемпотентность: UK, request_hash, матрица повторов, retention (PD §11) | §5.5 | TC-0103 | IDEMPOTENCY-01/02; TM-01…07; IMPL-TX-03…05 | W-4 |
| R-13 | Inbox/Outbox: claim/lease/token, dead-letter, мониторинг (PD §12) | §6; INBOX_OUTBOX doc | TC-0103; TC-0302; workers/* | OUTBOX-01/02; UNX-08; IMPL-INBOX/OUTBOX/WRK | W-5 |
| R-14 | Tenant/Workspace lifecycle: S-09/S-10/S-11, cross-tenant prevention; карта соответствия (PD §4, §8; v1.0.1 P1-5) | §7 | TC-0201/TC-0202/TC-0203; APP §1.3 | OWN-01…14; RLS-03/04/13/14; M-01…08; IMPL-ID-01…03 | W-3 |
| R-15 | Billing: планы/подписки/entitlement, S-03…S-06 (PD §14, §8; v1.0.1 — каталог TC-0204, подписки TC-0205/W-3) | §8; BILLING doc §9 | TC-0105, TC-0204, TC-0205 (W-3), TC-0501 | FK-07/14/16; PROD-01/02/08; IMPL-BILL-01…10 | W-3, W-8 |
| R-16 | AI usage: квота, reserve/settle, двойное списание (PD §14.2) | §8; BILLING doc §2–5 | TC-0105, TC-0502 | T9 (v1.5.1 §23.3); IMPL-AI-01…08 | W-8 |
| R-17 | Порядок блокировок против deadlock (PD §14.3) | §5.8 | код TM/воркеров | IMPL-AI-01/02; ревью | W-4, W-8 |
| R-18 | Интеграции/secrets: каталог, secret_references, cursors, public_routes (PD §15) | §9 | TC-0106, TC-0601 | OWN-01/02; GRANT-02…05; IMPL-INT-01…02 | W-9 |
| R-19 | Blobs/GC без refcount, grace period (PD §16) | §10 | TC-0107, TC-0409, TC-0410 | IMPL-BLOB-01…03 | W-7 |
| R-20 | Проекции поиска: checkpoint, rebuild, не источник истины (PD §17) | §10 | TC-0701 | IMPL-PROJ-01…03 | W-7 |
| R-21 | Performance: таймауты, индексы, пул, партиционирование-отсрочка (PD §18) | §3.3 | TC-0101 (ALTER ROLE … SET) | DB-T-05; IMPL-OPS-07/08; R-25-impl | по волнам |
| R-22 | Retention-политики (PD §18.4) | SPEC §10 + ROLLBACK | retention-задания (W-6+) | IMPL-OPS-10 | W-6+ |
| R-23 | Постепенная миграция без dual-write, expand/contract, 9 шагов (PD §19) | — | MIG (все фазы); APP | IMPL-MIG-01…13; DB-T-06/07 | W-3…W-10 |
| R-24 | Матрица тестирования 264 + [R]-обязательства (PD §20) | TEST | — | вся L1 + IMPL | все |
| R-25 | Открытые вопросы Q-01…Q-16 (PD §21) | OAD-01…OAD-17 (маппинг §4 ниже) | — | — | по гейтам |
| R-26 | Backend-обязательства: TAC-выпуск, KMS, гигиена пула (MR §3) | §4 | tac/* | IMPL-TAC; SEC-APP | W-2 |
| R-27 | Операционные требования: PITR, restore-drill, мониторинг (PD §18.6, MR §7) | ROLLBACK §4; TEST §6 | deploy-инфраструктура | IMPL-OPS-01…04, 09 | W-0+ |

## 2. Транзакционные границы → покрытия

| Граница (TRANSACTION_BOUNDARY_CATALOG §4) | Миграция/код | Тесты | Волна |
|---|---|---|---|
| TB-T01 crm.leads.create | TC-0401; tx/commands/leads | IMPL-TX-01…08; e2e leads | W-4 |
| TB-T02 crm.contacts.create | TC-0402 | IMPL-CH; e2e crm | W-6 |
| TB-T03…T06 billing (S-03…S-06) | TC-0501, TC-0205; BILLING §4 | IMPL-BILL-01…10 | W-3, W-8 |
| TB-T07/T08 ai.usage.reserve/settle (S-07/S-08) | TC-0502; BILLING §5 | IMPL-AI-01…08 | W-8 |
| TB-T09/T10/T11 identity/workspaces (S-09…S-11) | TC-0201/TC-0202/TC-0203 | M-01…08; IMPL-ID-01…03 | W-3 |
| TB-T12 integrations.disable (S-12) | TC-0601 | IMPL-INT-01 | W-9 |
| TB-T13…T15 workers/retry/recovery (S-13…S-15) | TC-0302; workers/* | IMPL-WRK; IMPL-INBOX; IMPL-TX-09…13 | W-5 |
| TB-T16…T18 widget/booking/csat | W-6 cutover | IMPL-CH-01…03; IMPL-SEC-06/07 | W-6 |
| TB-T19 integrations.sync.run | TC-0601 | IMPL-INT-02 | W-9 |
| TB-T20/T21 mail/channel ingest | TC-0411 | IMPL-CH-04/05; IMPL-INBOX | W-5/W-6 |
| TB-T22 system.prefs.set | APP §1.10 | IMPL-CH-06 | W-9 |
| TB-T23 crm.conversations.update | TC-0403 | IMPL-TX-08; e2e dialogs | W-6 |
| TB-T24 search.projection.apply | TC-0701 | IMPL-PROJ-01…03 | W-7 |
| TB-T25 blobs.gc.pass | TC-0409 | IMPL-BLOB-01…03 | W-7 |
| TB-T26 data.import.apply | W-6 | IMPL-MIG; e2e import | W-6 |

## 3. Дефекты текущего main (F-01…F-13 v1.5.1 §2.3 + находки аудита v1.0) → закрытие

| Дефект | Закрытие (волна/документ) |
|---|---|
| F-01 write-behind потеря записей / ACK до записи | W-4+ (TX-2 commit-before-ACK); W-10 — удаление очереди |
| F-02 lost-update снимка | построчные таблицы + claim (W-4…W-6) |
| F-03 blob GC data loss (dc168b9 не в main) | W-7: GC v1.5.1 §16.2 (IMPL-BLOB-01) |
| F-04 секреты/auth вне БД | W-3 (users/memberships в БД; vault — OAD-06/13 переходно) |
| F-05 AI usage в файлах | W-8 (reservations/ledger) |
| F-06 отсутствие Tenant | W-3 (OAD-01) |
| F-07 одноинстансность | W-5/W-9 (claim/lease, cursors в БД; rate-limit — OAD-20) |
| F-08 кольцевые дедупы | W-5 (inbox UK) |
| F-09 неподписанный вебхук ЮKassa | W-8 (GET-верификация сохраняется; inbox-протокол; таймаут добавлен) |
| F-10 нет durable идемпотентности | W-2/W-4 (operations/receipts) |
| F-11 нет ledger платежей | W-8 (payment_operations) |
| F-12 окно flush | устраняется синхронной моделью (W-4+) |
| F-13 миграции без версионирования | TC-0101 (ledger) |
| A-01 (аудит v1.0) тариф pro недостижим | OAD-03/OAD-10 → W-8 |
| A-02 обход AI-шлюза (tgAi/mail/transcribe) | W-8 (BILLING §5) |
| A-03 перезапись payPaymentId повторным /start | W-8 (S-05 через outbox + Idempotence-Key) |
| A-04 нет обработки canceled/refund | W-8 (OAD-10) |
| A-05 booking без секрета | OAD-09 → W-6 |
| A-06 fetch ЮKassa без таймаута | W-8 (10 c AbortController) |
| A-07 гонка параллельных доставок вебхука | W-8 (inbox claim сериализует) |
| A-08 default-workspace переключение без membership | W-3 (OAD-01 решает судьбу default; RLS закрывает данные) |

## 4. Маппинг открытых вопросов v1.5.1 (Q-xx) → OAD

Q-01→OAD-01 · Q-02/Q-14→OAD-02 · Q-03→OAD-12 · Q-04→OAD-18 · Q-05→OAD-05 · Q-06→OAD-07 · Q-07→OAD-11 · Q-08→OAD-08 · Q-09→OAD-13 · Q-10→OAD-14 · Q-11→OAD-15 · Q-12→OAD-06 · Q-13→OAD-16 · Q-15→закрыт в v1.3 (GUC не используется) · Q-16→OAD-17. OAD-09/10/19/20 — новые (аудит v1.0 + эксплуатационные); OAD-21 — новый (ревизия v1.0.1, продуктовый фундамент; физическая модель — отдельный design review).

## 5. Гейты волн → суммы тестов (детализация — TESTING_AND_ACCEPTANCE_PLAN.md §7)

Каждая волна: L1-подмножества + IMPL-наборы + e2e + security review + rollback-репетиция. Полная L1 (264) — W-1, повторно при каждом изменении RLS/грантов, и финально W-10.

## 6. Трассировка корректирующей ревизии v1.0.1

| Исправление | Изменённые документы | Тесты (гейт) | Статус |
|---|---|---|---|
| P0-1 порядок миграций идентичности (цикл users↔memberships) | PMP (фаза 02, §1.2, §4, §5), ROADMAP (W-3, сводка), APP §2, TBC §1/§2.3/§6, OAD-01/02/03/06 (гейты), TRACEABILITY | M-01…M-08 (W-3) | FIXED |
| P0-2 единая модель получения секрета TAC | SPEC §2/§4.2/§4.5, SECURITY_PLAN §2.1/§2.3/§5, PMP TC-0301, APP §1.11, OAD-04 | TAC-01…TAC-10 (W-2) | FIXED |
| P0-3 машина состояний, retry/re-arm | SPEC §5.2/§5.2.1/§5.3/§5.5/§6, INBOX_OUTBOX §3.2, ROLLBACK §4.1, TESTING §7 | TM-01…TM-12 (W-2/W-4) | FIXED |
| P1-4 гейты волн и OAD | ROADMAP (правило готовности, W-0…W-3, сводная таблица), README, REVIEW_FINDINGS, WAVE_TEMPLATE | — (процедурный гейт) | FIXED |
| P1-5 однозначная модель Tenant/Workspace | SPEC §7.2, OAD-01, PMP TC-0201, ROADMAP W-3 | M-01…M-08 (orphan/конфликты) | FIXED |
| P1-6 rollback после новых записей | ROLLBACK §1/§2/§3/§3.1, ROADMAP W-4/W-6, TESTING §7 | RB-01…RB-08 (W-4/W-6) | FIXED |
| P1-7 OAD-18 и append-only таблицы | OAD-18, PMP (условная TC-0109, §6), README (правило 1), REVIEW_FINDINGS N-03 | условные (в составе TC-0109) | FIXED (вариант A) |
| Продуктовый фундамент | SPEC §11 (новый), BILLING §9, TESTING §8.5, OAD-21 | PROD-01…PROD-08 (план; W-8/OAD-21) | FIXED (требования) |
| C-1…C-4 согласованность | TBC §4 (ссылки), TESTING §7 (строки волн), BILLING §1/§2 (enum), SECURITY_PLAN §2.1 + PMP TC-0301 (TTL) | — | FIXED |
