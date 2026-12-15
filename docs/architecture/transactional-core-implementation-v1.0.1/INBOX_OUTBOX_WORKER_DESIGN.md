# INBOX_OUTBOX_WORKER_DESIGN — Var3-Qwen Transactional Core Implementation v1.0.1

**Статус:** проектный документ. Протокол claim/lease/token — v1.5.1 §12 (проверено T8a–e, UNX-08); документ определяет реализацию воркеров и эксплуатацию.
**Связанные:** `TRANSACTIONAL_CORE_IMPLEMENTATION_SPEC.md` §6, `BILLING_AI_USAGE_IMPLEMENTATION.md` §4, `APPLICATION_MIGRATION_MAP.md` §1.7/1.9/1.10.

Замещаемые механизмы main: кольцевые дедуп-буферы в secrets (VK 200 / Avito 200 / messenger 100), пересбор Set из коллекций (telegram/mail), fire-and-forget SMTP/webhook доставки, in-process runLocks/таймеры (F-07/F-08).

---

## 1. Контракты таблиц (DDL — v1.5.1; напоминание)

- `transactional_inbox`: UK `(tenant_id, source, external_event_id)`; статус `received|processing|applied|failed|dead`; attempts; claim_token; lease_until; next_attempt_at (индекс claim); `applied_by_operation` (составной FK); CHECK `(processing ⟺ claim_token IS NOT NULL)`, `(applied ⟺ processed_at IS NOT NULL)`.
- `transactional_outbox`: UK-дедуп отсутствует (события уникальны operation-ом); статус `pending|delivering|delivered|failed|dead`; attempts/max_attempts (default 20); next_attempt_at; `created_in_operation` (составной FK — событие существует ⟺ операция committed); CHECK delivering/delivered-инварианты.

## 2. Outbox: запись и доставка

### 2.1. Атомарная запись
Вставка в TX-2 (шаг 11 протокола TM) вместе с доменными изменениями, audit и receipt. Гарантия (OUTBOX-01/02): abort TX-2 → 0 бизнес-строк, 0 событий, 0 аудита, 0 receipts; commit → ровно по одному каждого. Событие доставляется ⟺ операция committed.

### 2.2. Claim-протокол (воркер `workers/outbox-worker.ts`)

```sql
WITH picked AS (
  SELECT id FROM app.transactional_outbox
   WHERE status IN ('pending','failed')
     AND (lease_until IS NULL OR lease_until < now())
     AND next_attempt_at < now()
   ORDER BY created_at
   FOR UPDATE SKIP LOCKED LIMIT $batch
)
UPDATE app.transactional_outbox t
   SET status='delivering', locked_by=$worker, claim_token=gen_random_uuid(),
       lease_until = now() + interval '30 seconds', attempts = attempts + 1
 WHERE t.id IN (SELECT id FROM picked)
RETURNING t.id, t.event_type, t.payload, t.claim_token;
```

Доставка (внешний вызов — ВНЕ транзакции) → результат условной записью:

```sql
-- успех:
UPDATE app.transactional_outbox SET status='delivered', delivered_at=now(), claim_token=NULL
 WHERE id=$1 AND claim_token=$token AND status='delivering';
-- отказ (rowCount=0): токен перекуплен → результат отброшен без применения
```

### 2.3. Retry, backoff, dead-letter
- Неудачная доставка: `status='failed'`, `last_error`, `next_attempt_at = now() + backoff(attempts)`; backoff экспоненциальный: `min(30s × 2^(attempts-1), 15 min)` [NEW — стартовые значения, конфигурируемо].
- `attempts >= max_attempts` (default 20) → `status='dead'` (переход в отдельной транзакции; last_error сохраняется).
- Доставка — at-least-once; exactly-once не заявляется: получатель обязан быть идемпотентным. Исходящие webhook-и получают `event_id` (uuid события) в payload [NEW] — получатель дедуплицирует по нему; SMTP-письма — человекочитаемая идемпотентность (дайджест/ключ в теме).

### 2.4. Fencing устаревшего воркера (доказано T8c/d, UNX-08)
Worker A claim (token TA, lease 30 s) → завис на внешнем вызове → lease истёк → Worker B re-claim (token TB — единственный на строку) → A завершает и пишет `WHERE claim_token=TA` → 0 строк → A отбрасывает результат. Гарантия единственности владельца токена: claim — UPDATE той же строки (строчная блокировка). Двойной внешний эффект A+B возможен (at-least-once) — идемпотентность получателя обязательна.

### 2.5. Получатели (event_type → обработчик)
- `lead.created`, `invoice.paid`, `plan.changed`, `ai.handoff.required`, `member.invited`… → SMTP-уведомления (существующие шаблоны/тумблеры `notify/*`), исходящие webhook-и (до 3 URL + HMAC-подпись `webhook-sign.ts` — сохраняются), workflow-триггеры.
- `payment.create_requested` → создание платежа ЮKassa (S-05; Idempotence-Key = operation_id).
- `search.rebuild` → projection-worker (§4).

## 3. Inbox: приём и обработка

### 3.1. Приём (TX-1w)
HTTP-обработчик вебхука/поллера: валидация секрета канала (сохраняется) → `INSERT INTO app.transactional_inbox (tenant_id, source, external_event_id, payload) ON CONFLICT DO NOTHING` → COMMIT → **HTTP 2xx только после COMMIT**; конфликт (повторная доставка) → 200 сразу без применения. Источники: `yookassa`, `telegram`, `telegram-poll`, `vk`, `avito`, `messenger:<provider>`, `mail`, `caldav`, `hook:<id>` (generic), `widget` (не требует inbox — прямой TB-T16), `csat`.

### 3.2. Обработка (воркер `workers/inbox-worker.ts`)
Claim (аналог §2.2, статус received|failed) → обработчик по source:
- внешние проверки (GET-верификация платежа) — ВНЕ транзакции до TX-2;
- доменные изменения — **в одной TX-2** с условным переводом статуса `applied` по claim_token (атомарность домен+статус);
- идемпотентность обработчика: обработка внутри `executeCommand` с idempotency_key = `source:external_event_id`; повторный claim после сбоя идёт по машине состояний SPEC §5.2.1: committed → replay receipt; registered → claim; failed/expired → bounded re-arm (атомарно, попытки < 10) → claim; плюс структурные UK (payment_operations, email_messages, channel_messages).

### 3.3. Retry/backoff/dead — как outbox; dead после 10 попыток [NEW, согласовано с max attempt_count операций]; retention: applied 30 дней, dead 90 (v1.5.1 §18.4).
Возврат из dead — ручная операция оператора с audit (S-14).

## 4. Projection-worker (search)

- Подписка на outbox-события доменных изменений; идемпотентный UPSERT `search_documents` по (workspace_id, doc_key); инвалидация по (workspace_id, source_entity, source_id).
- Checkpoint: `projection_checkpoints` (projection_name='search_v1', scope_type='workspace', scope_id, last_position, last_xid xid8) — коммитится в одной транзакции с применением батча.
- Rebuild: полный пересбор из авторитетных таблиц per-workspace (паттерн replaceAll сохранён как процедура); сброс checkpoint; безопасен при живом трафике.
- Лаг: мониторинг `now() - last_position`; alert > 5 мин. Проекция не источник истины (сбой воркера = отставание поиска).

## 5. Планировщик задач (периодические)

Замещение 11 таймеров (F-07) на claim-модель [NEW]:
- Поллинг каналов (telegram/mail/calDAV): `integration-worker` — курсоры `integration_cursors` (TC-0601), интервалы из tenant_integrations-конфигурации; тик = системная операция `channels.<source>.poll` (idempotency_key = `<source>:<cursor>`), захват — advisory-lock на `(tenant_integration_id)` или inbox-строка тика; N инстансов безопасно.
- Периодические проверки (due/reminders/reports/outbound/digest): сохраняют in-process таймеры на W-9 [NEW — компромисс: перевод на системные операции после OAD-05; мультиинстансность для них не критична, т.к. идемпотентность обеспечивается `taskDueNotified`-подобными durable-метками, переносимыми в БД (`notifications`/tenant_integrations-конфиг)].
- Workflow scheduler: правила → системная операция `workflow.rule.run` (после OAD-05); дедуп: `last_run_at` + UK операции; runLocks удаляются.
- Reconciliation: `tx/reconciliation.ts` — единый на кластер (advisory-lock `reconciliation` на проход) — два инстанса не конфликтуют (TM-RECOVERY-01).

## 6. Восстановление после падений

| Сбой | Состояние | Восстановление |
|---|---|---|
| Падение воркера между claim и результатом | `delivering/processing` + истекающий lease | lease < now() → следующий claim другим инстансом (attempts++) |
| Падение после внешнего эффекта, до условной записи | эффект применён, токен истёк | повторная доставка (at-least-once) — получатель идемпотентен |
| Падение в середине TX-2 обработки | откат; inbox остаётся processing до lease | re-claim → повтор (идемпотентность §3.2) |
| Рестарт PostgreSQL | неподтверждённые TX откатываются; lease-строки целы | воркеры продолжают; TAC-контексты инвалидируются — pool-hygiene перевыпускает |
| Зависший processing (lease продлевается ошибкой) | мониторинг возраста processing | alert; ручной перевод в failed оператором (audit) |

## 7. Порядок событий

Глобальный порядок не гарантируется и не требуется. Per-entity порядок обеспечивается: (а) UK-дедупами (одно событие — одна строка эффекта); (б) получатели, чувствительные к порядку (уведомления о статусе счета), читают состояние invoice из БД, а не последовательность событий. Документируемое ограничение: два события одной операции доставляются независимо (без ordering-гарантии между ними).

## 8. Мониторинг (минимум; алерты)

| Метрика | WARN | CRITICAL |
|---|---|---|
| Глубина pending/received inbox+outbox | > 1000 | > 10000 или растёт монотонно 15 мин |
| Возраст старейшего delivering/processing | > 60 s (застрявший lease) | > 5 мин |
| Счётчик dead/сутки | > 0 | > 10 |
| p95 времени обработки inbox-события | > 2 s | > 10 s |
| Projection lag | > 1 мин | > 5 мин |
| Доля 409 idempotency-conflict | > 1% | > 5% |
| Доля 503 unknown-outcome | > 0.1% | > 1% |

## 9. Тесты (IMPL-набор; полные таблицы — TESTING_AND_ACCEPTANCE_PLAN.md §5)

- IMPL-OUTBOX-01…09: атомарность (abort/commit), retry/backoff, dead, stale-worker (T8c/d на приложении), повторная доставка — получатель без дубля, рестарт воркера, истечение lease, мониторинг-алерты.
- IMPL-INBOX-01…08: приём+2xx после COMMIT, повторная доставка (UK), параллельные доставки ×10, обработка с внешним вызовом вне TX, сбой обработчика → failed → retry → dead → ручной возврат, идемпотентность обработчика.
- IMPL-WRK-01…06: два инстанса — один claim; рестарт инстанса; reconciliation-конкуренция (advisory); scheduler-дедуп.
- IMPL-PROJ-01…03: применение проекции идемпотентно; rebuild parity; лаг-мониторинг.
