# BILLING_AI_USAGE_IMPLEMENTATION — Var3-Qwen Transactional Core Implementation v1.0.1

**Статус:** проектный документ. Контракт v1.5.1 (§14 Billing/AI usage, §8 S-03…S-08) применяется без изменений; документ определяет реализацию в приложении.
**База аудита:** main @ `13a13dcdd36749b759a915612a3653843f0005db` — платежи и учёт потребления вне транзакционного контура (детали — `TRANSACTION_BOUNDARY_CATALOG.md` §2, §5.2).

Текущие дефекты (факты кода), закрываемые этой спецификацией: F-05 (AI usage в файлах), F-08/F-09 (вебхук-надёжность), F-11 (нет ledger платежей), гонка параллельных доставок вебхука, перезапись `payPaymentId` повторным `/start`, отсутствие обработки `payment.canceled`/`refund.succeeded`, отсутствие таймаута на fetch ЮKassa, недостижимость тарифа `pro` (план создаётся `free` и нигде не меняется — `web/lib/server/workspaces/index.ts:156`), обход шлюза учёта (tgAi/mail-AI/transcribe).

---

## 1. Сущности (DDL — v1.5.1 §5.D; миграции: TC-0105 DDL, TC-0204 каталог, TC-0205 подписки-init, TC-0501/TC-0502 data)

- `plans` → `plan_versions` (UK (plan_id, version); entitlements jsonb; status draft/published/retired) — платформенный каталог; содержимое тарифов утверждает владелец (OAD-03).
- `subscriptions` (FK plan_version RESTRICT; **partial UK (tenant_id) WHERE status IN ('active','pending_change')** — не более одной активной подписки; CHECK period_end > period_start).
- `usage_reservations` (UK ai_operation_id; status **reserved|settled|released|expired** — CHECK контракта; `released` — явное освобождение резерва до истечения/политикой; tokens_reserved/settled; expires_at) — резерв квоты.
- `ai_usage_ledger` — append-only (триггер): direction charge|correction; период; tokens_in/out; UK `(ai_operation_id, direction, source_operation_id)`; user_id — атрибуция (NULL = системное потребление; триггер гарантирует membership при NOT NULL — OWN-11…14).
- `invoices` (UK pay_token; UK (workspace_id, number); CHECK `status='paid' ⟺ paid_at IS NOT NULL`; amount > 0) + `invoice_status_history` (append-only) — замена `history[]` снимка.
- `payment_operations` (UK `(provider, provider_payment_id)`; UK `(tenant_id, idempotency_key)`; FK `(tenant_id, workspace_id, invoice_id) → invoices` RESTRICT; FK `inbox_event_id → transactional_inbox` SET NULL — трассировка вебхука).

## 2. Математика квоты (однозначная; v1.5.1 §14.2)

```text
settled_used(T,P)  = Σ ledger charge (tokens_in+tokens_out) − Σ ledger correction, период P
active_reserved(T) = Σ reservations WHERE status='reserved' AND expires_at > now()
available(T,P)     = L − settled_used(T,P) − active_reserved(T)     — L = entitlement(T,'ai.period_tokens',P)
```

- Оба изменения available (reserve/settle) — внутри транзакции под `pg_advisory_xact_lock(hashtextextended('quota:'||tenant_id, 0))`.
- **Reserve разрешён ⟺ available ≥ tokens_reserved** (гонки невозможны: T9 — 3 параллельных резерва по 400 при L=1000 → ровно 2 успеха).
- **Settle(A):** `UPDATE usage_reservations SET status='settled', tokens_settled=A, settled_at=now() WHERE id=$1 AND status='reserved'` (CAS: повторный settlement → rowCount=0 → вернуть прежний итог); INSERT ledger charge (UK исключает дубль).
- **A > R (overage):** charge = A, флаг overage, алерт; политика жёсткого отказа — конфиг per-plan (OAD-08).
- **Поздний результат после expiration:** expired-резерв не входит в active_reserved; поздний settle пишет charge с source_operation_id (UK-дедуп); settled_used > L фиксируется как факт + алерт.
- **Неопределённый исход AI-вызова:** после окна таймаута — консервативный charge = tokens_reserved (источник `reconciliation`); поздний фактический результат — correction на разницу.
- **Истёкшие резервы:** reconciliation-воркер помечает `expired` (строки с `expires_at < now()` и status='reserved'; без ledger-записи, если политика release); политика `on_expired_reserve: release|charge` — конфиг (по умолчанию release; v1.5.1 §14.4); явное освобождение живого резерва — статус `released` (без ledger-записи).

## 3. Порядок блокировок (глобальный)

`pg_advisory_xact_lock('quota:'||tenant_id)` → `tenant_control` FOR SHARE → `workspace_control` FOR SHARE → `operations` claim → доменные строки (PK). Advisory-лок держат только короткие reserve/settle/plan-change транзакции.

## 4. Сценарии платежей (границы TB-T03…T06)

### S-03/S-04. Входящий вебхук ЮKassa (`billing.payment.webhook`)
1. **TX-1w (приём):** `INSERT INTO app.transactional_inbox (tenant_id, source='yookassa', external_event_id=payment.object_id, payload)` ON CONFLICT DO NOTHING; COMMIT; **HTTP 200 сразу при конфликте** (событие уже принято; повтор не применяется). 2xx — только после COMMIT TX-1w.
2. Inbox-worker claim (lease 30 s, claim_token) → **GET-верификация платежа** `GET /v3/payments/<id>` у провайдера ключами workspace — ВНЕ транзакции, таймаут 10 c (AbortController — закрывает найденный аудитом defect отсутствия таймаута).
3. **TX-2 (применение):** повторная валидация claim_token → fencing (WSS) → INSERT `payment_operations` (UK (provider, provider_payment_id) — дедуп) → UPDATE `invoices` status→paid (CHECK-переход; `paid ⟺ paid_at`) → INSERT `invoice_status_history` → audit → outbox `invoice.paid` → условный перевод inbox в `applied` по claim_token (в той же TX-2).
4. Тройная идемпотентность: inbox UK × payment_operations UK × invoice state machine. Повторная доставка (S-04): другой event_id того же платежа → inbox принимается → TX-2 видит payment_operations `succeeded` → помечает applied без повторного изменения invoice.
5. `payment.canceled` / `refund.succeeded` [NEW — закрытие находки аудита]: те же inbox-события; применение: invoice → `cancelled` (из sent/claimed) / ledger correction + invoice_status_history; правила утверждает владелец (в рамках OAD-10).

### S-05. Старт оплаты (`billing.payment.initiate`)
1. TX-1 регистрация операции (idempotency_key = клиентский или `invoice:<id>`).
2. TX-2: WSS; INSERT `payment_operations` (status `initiated`); UPDATE invoices → `claimed`; outbox `payment.create_requested`. COMMIT.
3. **Только после commit** outbox-worker вызывает ЮKassa `POST /v3/payments` с **Idempotence-Key = operation_id** (стабильный ключ — повтор безопасен); сохраняет `provider_payment_id` отдельной короткой транзакцией условно по claim_token.
4. Повторный `/start`: TX-1 конфликт → replay/возобновление; НОВЫЙ платёж у провайдера не создаётся (дедуп по operation_id + статус invoice) — закрывает дефект двойной оплаты.

### S-06. Смена тарифа (`billing.plan.change`)
TX-2: TCS FOR UPDATE → проверка платежей/задолженности → старая `subscriptions` → cancelled, новая → active (partial UK гарантирует единственность) → audit + outbox `plan.changed`. Entitlement-эффект — следующий reserve читает новую подписку.

## 5. Сценарии AI usage (границы TB-T07/T08)

### S-07. Reserve (`ai.usage.reserve`)
TX-2 short: advisory lock → TCS FOR SHARE → расчёт available (§2) → отказ при available < tokens (409 `quota_exceeded` + outbox `ai.handoff.required` при политике handoff) → INSERT `usage_reservations` (expires_at = now() + окно вызова, стартово 120 c). COMMIT. **Внешний вызов AI-провайдера — после commit, вне транзакции** (существующие механики шлюза: таймауты, до 3 ретраев, fallback-профиль, scrubPii — сохраняются).

### S-08. Settle (`ai.usage.settle`)
TX-2 short: advisory lock → CAS settle → INSERT ledger charge (usage из ответа провайдера; при отсутствии — оценка ~3 знака/токен как сейчас) → overage-обработка → COMMIT. Неопределённый исход (таймаут всех ретраев): консервативный charge = reserved; поздний результат — correction.

### Приведение обходов учёта [NEW, код-изменение волны W-8]
- `telegram/ai.ts` (summary/classify/draft), `mail/ai.ts`, `/api/ai/transcribe` — переводятся на `runGateway`-обёртку с reserve/settle; прямой `createAiProvider(...).complete` вне шлюза запрещается lint-правилом.
- Трейсы: `.data/ai-traces/*.json` → запись в `audit_events` (event_type `ai.trace`) или отдельная проекция — решение при W-8 (не блокирует контракт).

## 6. Миграция данных (TC-0501, TC-0502; подписки — TC-0205/W-3; детали — POSTGRES_MIGRATION_PLAN.md §3)

- INVOICES снимка → invoices + invoice_status_history (history[] → строки; UK number/pay_token).
- `.data/ai-usage/*.json` → ai_usage_ledger (агрегаты дня как charge; синтетические ai_operation_id `legacy-<ws>-<date>`; UK защищает от дублей при повторе миграции).
- Подписки: инициализация TC-0205 (фаза 02/W-3): для каждого tenant — active на plan_version=free из TC-0204.
- Приёмка TC-0501: сверка 100% succeeded-платежей с выгрузкой провайдера за доступный период.

## 7. Тесты (гейт W-8; полные таблицы — TESTING_AND_ACCEPTANCE_PLAN.md §4)

| ID | Сценарий | PASS-критерий |
|---|---|---|
| IMPL-BILL-01 | Первичный вебхук → TX-1w → GET → TX-2 | invoice paid ровно 1; inbox applied; payment_operations 1; audit 1; outbox 1 |
| IMPL-BILL-02 | Повторная доставка того же event | HTTP 200 без применения (inbox UK) |
| IMPL-BILL-03 | Другой event того же payment | applied без повторного изменения invoice |
| IMPL-BILL-04 | Параллельные доставки ×10 | ровно один применение (claim сериализует) |
| IMPL-BILL-05 | UNX: обрыв COMMIT TX-2 вебхука | повтор возвращает сохранённый результат; эффект ×1 |
| IMPL-BILL-06 | Повторный `/start` | новый платёж у провайдера не создаётся (Idempotence-Key) |
| IMPL-BILL-07 | Сбой создания платежа у провайдера | payment_operations остаётся initiated; retry outbox; invoice не paid |
| IMPL-BILL-08 | `payment.canceled` | invoice → cancelled; история; audit |
| IMPL-BILL-09 | Ручное подтверждение владельцем | переходы только из sent/claimed; финальные статусы неизменны |
| IMPL-BILL-10 | Смена тарифа | старая cancelled + новая active атомарно; partial UK |
| IMPL-AI-01 | Reserve при достаточной квоте | reservation создана; available уменьшился |
| IMPL-AI-02 | 3 параллельных резерва 400/1000 | ровно 2 успеха (T9-аналог на приложении) |
| IMPL-AI-03 | Reserve → таймаут провайдера → settle | charge = reserved; поздний результат → correction |
| IMPL-AI-04 | Повторный settle | rowCount=0; прежний итог; ledger без дубля (UK) |
| IMPL-AI-05 | Expired-reserve (политика release) | available восстановлен; ledger без записи |
| IMPL-AI-06 | Expired-reserve (политика charge) | charge = reserved (источник reconciliation) |
| IMPL-AI-07 | Обходной путь (tgAi/transcribe) после W-8 | lint блокирует; ручной тест — usage растёт |
| IMPL-AI-08 | AI-вызов не держит транзакцию | pg_stat_activity: нет активной TX во время внешнего вызова (проверка инструментом) |

## 8. Мониторинг (минимум)

- Квоты: available per tenant (скользящий расчёт), доля отказов reserve, expired-резервы/сутки, overage-события.
- Платежи: глубина inbox source='yookassa', возраст processing, dead-счётчик, расхождения reconciliation с провайдером (ежедневная сверка succeeded за сутки).
- Ledger: сумма charge/сутки против лимитов; коррекции.

## 9. Продуктовые требования к тарифной модели (фундамент; введено v1.0.1)

Соответствует SPEC §11.1. Разделение понятий (не смешиваются ни в коде, ни в конфигурации):

| Понятие | Носитель | Комментарий |
|---|---|---|
| План/тариф | `plans` + `plan_versions` (versioned) | изменение тарифа = новая `plan_version`; подписки остаются на своей версии до перехода (S-06) |
| Entitlement | `plan_versions.entitlements` (jsonb) | ключи: `ai.period_tokens`, `workspaces.max`, `users.active.max`, `leads.max`, `integrations.max` + будущие (модули, доступность API, уровни кастомизации, лимиты расширений/скриптов) |
| Usage limit | entitlement активной подписки tenant'а | вычисляется в TX-2; per-tenant overrides — будущего дизайна (OAD-21) |
| Usage ledger | `ai_usage_ledger` (append-only) | фактическое потребление; единственный источник статистики |
| Фактическое потребление | ledger + `usage_reservations` | инклюзивный расчёт available (§2) |
| Право доступа | проверка активной подписки/entitlement в TX-2 | не зависит от объёма потребления |

Требования: смена тарифа без потери данных (S-06 — атомарная смена подписок; ledger и receipts не переносятся и не теряются); audit изменений тарифа, версий плана и подписок (audit_events в TX-2 перехода); разрешённые модули / доступность API / уровни кастомизации / лимиты расширений — entitlement-ключи будущих plan_versions; feature flags платформы НЕ заменяют entitlement-проверки. Физическая модель новых ключей/сущностей — отдельный design review (OAD-21); в v1.0.1 новые таблицы/миграции НЕ вводятся.
