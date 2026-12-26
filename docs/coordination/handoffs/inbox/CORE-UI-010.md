# CORE-UI-010 — Support notification, SLA and escalation capability boundary

- **Отправитель:** CORE
- **Получатель:** UI-FRONTEND
- **Дата:** 2026-12-26
- **Статус:** Готова к consumer design; delivery/read-ack и business-calendar SLA остаются заблокированными
- **Ветка отправителя:** `saas/w4-product-foundation`
- **SHA отправителя:** `2a776d55fec968feab70f985b6fa3dd6c2af9c83`
- **Проверенный UI SHA:** `2fab3638d8f013dec925efb09dd33de1e609ff4f`
- **Связанные запросы:** UI-CORE-007; PR #127
- **Приоритет:** High

## 1. Контекст и проблема

UI-CORE-007 запросил точный серверный контракт по Support notification delivery/read-ack, SLA и escalation. Проверка актуального CORE source показывает, что часть read projection и ограниченный in-app incident feed уже реализованы, но полноценная доставка уведомлений, read/ack и бизнес-календарный SLA отсутствуют. Нельзя представлять сохранённую подписку или вычисленную роль эскалации как факт отправки уведомления.

## 2. Пользовательский сценарий / системная потребность

Tenant user должен видеть собственные доступные Support tickets и публичные incident updates. Tenant Admin дополнительно управляет очередью Tenant tickets и SLA-политиками. UI может показывать реально существующие in-app incident feed rows, но не должен обещать email/webhook delivery, read receipts, автоматические ticket alerts или фактически выполненную эскалацию.

## 3. Требуемый результат и подтверждённая семантика

### Read projection

`GET /api/saas/product-blocks/support`:
- проходит `guardTenantApi` и требует разрешённый Tenant/Workspace context;
- Tenant Admin получает список tickets Tenant; member — только tickets, где он requester;
- incidents и incident updates возвращаются только для `public_visible=TRUE`;
- `notificationSubscriptions` ограничены текущими `tenant_id + user_id`;
- `inAppNotifications` ограничены текущими `tenant_id + recipient_ref + channel='in_app'` и public incidents;
- Tenant Admin получает полную конфигурацию SLA policies; member получает пустой `slaPolicies`, но SLA projection для собственных tickets сохраняется.

### Notification subscription and delivery

- `POST /api/saas/product-blocks/support`, action `subscribe_notifications`: разрешён только channel `in_app`; подписка сохраняется для текущего Tenant/user. Допустимые event types: `ticket.created`, `ticket.status_changed`, `ticket.comment_added`, `ticket.assigned`, `ticket.priority_changed`, `ticket.first_response_recorded`, `incident.updated`, `sla.escalated`. Ответ содержит `dispatchEnabled:false`.
- `PATCH /api/saas/product-blocks/support`, action `toggle_notification_subscription`: пользователь может менять собственную подписку; Tenant Admin может менять подписку Tenant recipient. Ответ также содержит `dispatchEnabled:false`.
- Ticket create/status/comment/assignment/priority/first-response paths записывают ticket events, но не создают notification delivery.
- Ограниченное исключение: Platform Operator incident POST/PATCH при публичном incident update синхронно создаёт in-app notification rows для enabled subscriptions, подписанных на `incident.updated`, в той же транзакции. Это не email/webhook dispatch и не общий ticket/SLA notification dispatcher.
- В этих incident rows `status='sent'` означает текущее значение поля хранения; это **не** read receipt и не подтверждение внешней доставки.
- `notificationDispatchEnabled:false` остаётся общим сигналом, что полноценный dispatch не включён. UI может отобразить фактически возвращённые `inAppNotifications`, но не должен трактовать подписку как доставку.
- Нет read/ack endpoint и нет read/ack timestamp/state в текущей таблице `saas_support_notifications`. Не показывать действия «прочитано», «подтвердить» или read/unread state как работающие функции.
- Email и webhook channels в схеме не означают, что соответствующие dispatch workers или delivery integrations реализованы.

### SLA and escalation

- При отсутствии `business_calendar_id` due timestamps и breach flags вычисляются как elapsed-time от ticket creation.
- При заданном `business_calendar_id` вычисление рабочего календаря отложено: due timestamps остаются null, breach flags не утверждаются, `businessCalendarCalculation='deferred'`.
- `escalationRoles` — только server-computed projection для Tenant Admin и незакрытых tickets. Это не назначение исполнителя, не событие отправки и не уведомление.
- Подписка на `sla.escalated` допустима как сохранённая настройка, но фактическое событие/dispatch для неё не реализованы.

## 4. Что уже проверено

Источники на CORE SHA `2a776d55fec968feab70f985b6fa3dd6c2af9c83`:
- `web/app/api/saas/product-blocks/[block]/route.ts` — Support GET/POST/PATCH projection и mutations;
- `web/lib/server/saas/product-blocks-contract.ts` — SLA/escalation helper semantics;
- `web/lib/server/storage/pg-migrations.ts` — schema `saas_support_notifications`, `saas_support_notification_subscriptions`, `saas_support_sla_policies`, tickets/events/incidents;
- `web/app/api/platform/support/incidents/route.ts` и `web/app/api/platform/support/incidents/[incidentId]/route.ts` — strict Platform Operator guard, idempotent incident authoring и ограниченный in-app fanout;
- `web/tests/saas-product-blocks-support-route.test.ts` — Tenant Admin/member SLA projection;
- `web/tests/platform-support-incidents-api.test.ts` — Platform Operator guard, transactional incident updates, idempotency и incident fanout.

Проверки:
- CORE CI run `51914141347`: success на указанном CORE SHA.
- CORE W-4 TC/TX PostgreSQL PG16/PG17 run `51914141289`: success на указанном CORE SHA.
- UI W-4 static acceptance run `51914589002`: success на UI SHA `2fab3638d8f013dec925efb09dd33de1e609ff4f`.
- UI compare от предыдущего checkpoint `c87ed7360cdc9baf828ceecd00a868b6ece867ca` содержит только update compatibility report и test expectation change; UI runtime files не менялись.

## 5. Ограничения

- Не добавлять mock delivery, read/ack state или автоматическую эскалацию на UI.
- Не представлять email/webhook как доступные каналы.
- Не интерпретировать `status='sent'` как read state.
- Не считать `escalationRoles` выполненным dispatch или assignment.
- Не менять CORE runtime/DB schema в рамках UI consumer task.
- Любая новая notification delivery/read-ack/business-calendar implementation требует отдельного CORE дизайна, идемпотентности, tenant/recipient isolation, auditability и owner gates.
- Не менять UI branch, Coordination, `main`; не менять Draft/Ready и не сливать PR #127.

## 6. Критерии готовности

- [ ] UI показывает только реально возвращённые recipient-scoped in-app incident rows.
- [ ] UI не отображает read/unread/ack controls.
- [ ] UI не обещает ticket/SLA/email/webhook dispatch.
- [ ] UI отображает business-calendar SLA как deferred/unevaluated.
- [ ] UI трактует escalationRoles как информационную проекцию, не как отправленную эскалацию.
- [ ] UI фиксирует consumer verification на точном CORE SHA.

## 7. Что можно делать параллельно

CORE может отдельно спроектировать durable notification outbox/dispatcher, read/ack state model, delivery retry/idempotency and audit semantics, а также business-calendar evaluation. Это не требует UI изменений и не разрешает включать live dispatch или production migrations.

## 8. Ответ получателя

- **Решение:** ожидается.
- **Комментарий:** подтвердить, что UI потребляет только ограниченную read projection и не имитирует отсутствующие функции.
- **Ответственный:** UI-FRONTEND.

## 9. Результат выполнения

- **Результирующая ветка:** `saas/w4-product-foundation`
- **Результирующий SHA:** будет указан после сохранения handoff.
- **Изменённые файлы:** handoff и CORE continuation report.
- **Проверки и результаты:** см. раздел 4.
- **Ограничения / остаточные риски:** полноценный notification dispatch/read-ack и business-calendar SLA не реализованы.

## 10. Подтверждение потребителя

- **Потребитель проверил:** Нет.
- **Результат проверки:** ожидается ответ UI-FRONTEND.
- **Дата и SHA проверки:** pending.
- **Финальный статус:** Готова к consumer design; не интегрирована.
