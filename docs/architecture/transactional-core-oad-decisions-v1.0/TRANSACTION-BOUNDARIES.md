# TRANSACTION-BOUNDARIES — границы транзакций решений W-0.2

**Статус:** рабочий документ комплекта W-0.2. Протокол TX-1/TX-2, таймауты, порядок блокировок — контракт SPEC §5 (не пересматриваются). Этот документ сводит границы, на которые ссылаются OAD-01…OAD-04, и соотносит их с каталогом v1.0.1 (`../transactional-core-implementation-v1.0.1/TRANSACTION_BOUNDARY_CATALOG.md`).
**Правила протокола (кратко):** TX-1 «register» ≤ 1 s (INSERT ONLY, durable-регистрация); TX-2 «execute» (statement_timeout 5 s, lock_timeout 2 s, READ COMMITTED): шаг 6 establish TAC → шаг 7 fencing (control FOR SHARE, status='active') → шаг 8 авторизация/entitlement → шаг 9 claim (единственная точка attempt_count+1) → шаг 10 домен → шаг 11 audit+outbox → шаг 12 receipt+committed → COMMIT. Порядок блокировок: advisory `quota:<tenant>` (только billing) → tenant_control → workspace_control → operations → доменные строки. Идемпотентность durable (UK + request_hash + receipts); внешний вызов — всегда вне транзакции; ACK клиенту — только после подтверждённого COMMIT.

---

## 1. Контур идентичности/tenancy (TB-D10…TB-D14)

| ID | Операция | Протокол | Блокировки | Идемпотентность | Audit/Outbox | Восстановление |
|---|---|---|---|---|---|---|
| TB-D10 | вход / logout / переключение workspace (сессии) | **Фаза A:** файловая запись auth-блока (tmp+rename, атомарная), вне БД-транзакций; чтение memberships из БД на каждый guard. **Фаза B:** TX-2 `identity.session.*` | фаза B: TCS FOR SHARE | фаза B: idempotency-key = `session:<token-hash>` | фаза B: audit + outbox `session.started/switched/revoked` | сбой записи файла → отказ, повтор безопасен; сбой TX-2 → registered → повтор тем же key |
| TB-D11 | выпуск / ротация / отзыв API-ключа | **Фаза A:** файловая запись (compat-режим). **Фаза B:** TX-2 `identity.apikey.*` | фаза B: TCS FOR SHARE | фаза B: idempotency-key = `apikey:<action>:<key_id>` | фаза B: audit + outbox `apikey.issued/rotated/revoked` | как TB-D10 |
| TB-D12 | проверка запроса (guard → БД-membership → TAC) | вне TX: hash токена/ключа → активность → владелец активен → scopes ∩ роли → rate limit; далее TX-2 шаг 6 establish (TAC); membership — БД-источник (кэш только положительный TTL ≤ 5 c с ключом по `updated_at`) | точечные SELECT по PK (без FOR UPDATE) | n/a (read-only guard) | отказы 401/403/429 — аудит по правилам OAD-02 §12 | отсутствие контекста → 0 строк (fail closed) |
| TB-D13 | инвалидация доступа: `user.removed`, suspend tenant/workspace membership | **Фаза A:** outbox `user.removed` → обработчик гасит сессии/ключи в файле; до включения воркеров (W-5) — sweep при каждом `sessionContextOf`. **Фаза B:** DELETE/UPDATE сессий в TX-2 того же события | фаза B: TCS FOR UPDATE | по claim_token outbox; повтор безопасен | audit `identity.member.suspend`; outbox `user.removed` | окно экспозиции ≤ TTL сессии 7 дней при лежащем воркере — закрывается sweep; TTL ключей — по expires_at |
| TB-D14 | tenancy lifecycle: `tenants.create` (платформенный admin-контур), `tenants.identify` (reconciliation OAD-01 §9), `identity.member.invite/suspend` (S-09/S-10), `tenants.workspaces.create` (S-11) | TX-2: TCS FOR UPDATE → entitlement-проверка (шаг 8) → домен → audit → outbox | tenant_control FOR UPDATE | клиентский idempotency-key / серверный namespace | `tenant.created`, `tenant.identified`, `workspace.created`, `identity.member.*` | статус registered → повтор тем же key; committed терминален |

Примечание к `tenants.create`: в W-3 операция выполняется платформенным администратором в контуре, не требующем системных TX-операций (включение системного контекста — гейт OAD-05/W-5); до этого — клиентский принципал platform admin либо миграционный перенос. Деталь фиксируется в runbook W-3.

## 2. Миграционные границы (TB-M01…TB-M07)

Общее: роль `aiws_migrator`/`migrator_full USING(true)` (FORCE RLS сохраняется); батчи ≤ 10 000 строк на транзакцию; идемпотентность UPSERT по PK/UK с пропуском идентичных по контрольной сумме; журнал `migration.schema_migrations`; pre/post-проверки обязательны; стоп при любом расхождении.

| ID | Миграция | Специфика | Восстановление |
|---|---|---|---|
| TB-M01 | TC-0201 tenancy-backfill | строго по утверждённой карте OAD-01 (карта — единственный вход; эвристики запрещены); INSERT tenants+tenant_control(gen=1)+workspaces+workspace_control+строки карт; memberships НЕ создаются | DELETE по картам каскадно / слепок фазы 02; репетиция отката обязательна (T-01-14) |
| TB-M02 | TC-0202 users-backfill | дедуп по `users_login_lower_uk`; merge при совпадении pass_hash; расхождение pass_hash → СТОП (авто-победитель запрещён, C-04) | DELETE users + карта / слепок |
| TB-M03 | TC-0203 memberships-backfill | строго после TC-0202; сначала tenant_memberships, затем workspace_memberships (FK-порядок); pre-валидация orphan (read-only TX до переноса) → СТОП до решения владельца | DELETE memberships по картам / слепок |
| TB-M04 | TC-0204 catalog-seed | seed каталога по утверждённой сетке OAD-03 (OQ-03-1 закрыт); десятки строк; идемпотентно по UK | DELETE вставленных строк по ключам / слепок |
| TB-M05 | TC-0205 subscriptions-init | active free каждому tenant из TC-0201 (включая compat); пропускаются tenant'ы с активной подпиской | DELETE созданных подписок / слепок |
| TB-M06 | TC-0301 tac-key-provisioning | **вне TM** (нет TX-1/TX-2); deploy-канал (OAD-04 §6); одна строка INSERT `(key_id='tac-<yyyymm>-1', secret, max_ttl_seconds=120, enabled=true)`; секрет НЕ в журнале | `UPDATE retired_at` (nonce-история сохраняется); компрометация — аварийная ротация OAD-04 §7 |
| TB-M07 | TC-0410 legacy-snapshots-import | read-only копия снимков в `workspace_snapshots` (в т.ч. архив default по D-02 OAD-01); запись запрещена после импорта | DELETE по ключам (производная копия) |

## 3. Биллинг/AI (TB-T03…TB-T08)

Нумерация согласована с BILLING_AI_USAGE_IMPLEMENTATION v1.0.1 (§4: «границы TB-T03…T06», §5: «TB-T07/T08») — решение OAD-03 не вводит новых номеров.

| ID | Сценарий | Протокол | Идемпотентность | Восстановление |
|---|---|---|---|---|
| TB-T03 | S-03/S-04 вебхук ЮKassa (оплата счета) | TX-1w приём inbox (`ON CONFLICT DO NOTHING`, 200 после COMMIT) → GET-верификация у провайдера ВНЕ TX (таймаут 10 c) → TX-2: claim → INSERT payment_operations → invoice → paid + history → audit → outbox `invoice.paid` → inbox applied | тройная: inbox UK × payment_operations UK × invoice state machine; повторная доставка — 200 без применения | UNKNOWN outcome вебхука → inbox row + сверка с провайдером; ровно один эффект (IMPL-BILL-05) |
| TB-T04 | S-05 старт оплаты (`billing.payment.initiate`) | TX-1 регистрация (key = клиентский или `invoice:<id>`) → TX-2: WSS, payment_operations `initiated`, invoice → `claimed`, outbox `payment.create_requested` → после COMMIT outbox-воркер вызывает ЮKassa с Idempotence-Key = operation_id → provider_payment_id сохраняется отдельной короткой TX по claim_token | повторный `/start` не создаёт новый платёж у провайдера | сбой создания → initiated остаётся, retry outbox (IMPL-BILL-07) |
| TB-T05 | S-06 смена тарифа (`billing.plan.change`) | TX-2: TCS FOR UPDATE → проверки платежей/задолженности → старая подписка cancelled + новая active (partial UK) → audit → outbox `plan.changed` | idempotency-key `plan-change:<tenant>:<цель>` | registered → повтор; эффект — следующий reserve читает новый L |
| TB-T06 | invoice lifecycle (ручное подтверждение/отмена владельцем) | TX-2: state machine invoices (переходы только из sent/claimed; финальные статусы неизменны) + history + audit | по invoice_id + статусу | CHECK-гранты переходов (IMPL-BILL-09) |
| TB-T07 | S-07 AI reserve (`ai.usage.reserve`) | TX-2 short: advisory `pg_advisory_xact_lock('quota:'\|\|tenant_id)` → TCS FOR SHARE → расчёт available → отказ 409 при available < tokens → INSERT reservation (expires 120 c). Внешний AI-вызов — после COMMIT, вне TX | UK ai_operation_id; повтор reserve — тот же ai_operation_id (dubль исключён) | expired → политика release/charge (v1.5.1 §14.4) |
| TB-T08 | S-08 AI settle (`ai.usage.settle`) | TX-2 short: advisory → CAS `UPDATE … WHERE status='reserved'` (rowCount=0 → прежний итог) → INSERT ledger charge (UK-дедуп) → overage-обработка → COMMIT | CAS settle + UK (ai_operation_id, direction, source_operation_id) | неопределённый исход → charge = reserved (reconciliation); поздний результат → correction |

Проверка entitlement (шаг 8 TX-2) — часть границы соответствующей команды (TB-D14/TB-T05/TB-T07), отдельной транзакцией не является.

## 4. Соотношение с каталогом v1.0.1

Каталог `TRANSACTION_BOUNDARY_CATALOG.md` v1.0.1 описывает 39 legacy write-path'ов и целевые границы всех вертикалей (TB-T01…TB-T30-класс). Этот документ не дублирует его: он фиксирует только границы, специфичные для решений W-0.2 (identity/tenancy/migration/billing-ядро). Ссылки в OAD-документах на TB-D*/TB-M*/TB-T03…T08 резолвятся таблицами выше; ссылки на остальные TB-T** — каталогом v1.0.1.

## 5. Сводная таблица

| Класс | ID | Документ-источник |
|---|---|---|
| Идентичность | TB-D10…TB-D14 | OAD-01 §9/§10; OAD-02 §5/§6/§10 |
| Миграции | TB-M01…TB-M07 | OAD-01 §10–§13; OAD-03 §8/§9; OAD-04 §6/§9 |
| Биллинг/AI | TB-T03…TB-T08 | OAD-03 §5–§9; BILLING §4–§5 |
| Прочие вертикали | TB-T01…TB-T30 (кроме перечисленных) | каталог v1.0.1 (без изменений) |