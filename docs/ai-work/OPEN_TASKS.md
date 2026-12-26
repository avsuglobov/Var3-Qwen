# Открытые задания и вопросы, требующие перепроверки

**Источник:** исторический снимок Coordination `e2c5a24f6c5e54f2e7b4a6f22ce55343bfca5bf8` от 2026-12-26.  
**Важно:** это не утверждение, что все статусы остаются текущими после объединения CORE и UI в main. Перед возобновлением каждого задания сверить код, документацию и проверки с актуальным main.

## Межпоточные передачи

- UI-CORE-001…004 — исторически принятые/реализованные серверные контракты, но требовали consumer/acceptance проверки. Перепроверить после объединения.
- UI-CORE-005 — организационный sequencing-вопрос был закрыт решением владельца CD-008; его исторический статус не переписывать.
- UI-CORE-006 — SaaS AI provider scope, action capabilities и CRM task enforcement; часть вопросов оставалась открытой.
- UI-CORE-007 — Support notification delivery/read-ack/SLA/escalation; требовался ответ CORE.
- CORE-UI-003…010 — серверные передачи UI, включая Workspace lifecycle, Platform Operator pending Tenant, API error/retry semantics, SaaS assistant capabilities и связанные контракты. Проверить каждую по полному исходному handoff.

Полные тексты передач находятся в `archive/coordination-source/handoffs/inbox/`.

## Архитектурные и приёмочные блокировки из Coordination snapshot

1. **P0-E Storage:** multi-instance consistency, durability, commit-before-success, concurrency/idempotency, blob/search durability и recovery acceptance.
2. **P0-D Shared API contracts:** единые DTO, error/status, 409, retry и idempotency semantics плюс consumer acceptance.
3. **P0-A Auth/Session:** общая авторитетная сессия, видимость между экземплярами, expiry, rotation и revoke.
4. **P0-B Tenant/Workspace:** единый generation_epoch invariant на всех защищённых путях и race/replay/stale-epoch проверки.
5. **P0-C Authorization:** матрица route × method × principal × scope × permission и runtime negative tests.
6. **P0-UI:** authenticated UI journeys, browser E2E, responsive/mobile и accessibility/device acceptance.
7. **TM/TAC:** внешние signed mappings, owner approvals, migration/provisioning и route-specific admission.
8. **Commercial AI:** canonical accounting, provider-attempt reconciliation и unknown-outcome policy.
9. **Support operations:** фактическая доставка уведомлений, read/ack, business-calendar SLA и escalation.
10. **UI fixture safety:** destructive fixture не запускать без отдельного redesign и safety approval.

## Правило возобновления

Для каждого пункта создать/обновить рабочее задание с:
- текущим main SHA;
- исходным handoff ID и ссылкой на архив;
- точным ожидаемым результатом;
- ответственным потоком (CORE/UI/owner);
- запретами и внешними зависимостями;
- критериями проверки и доказательствами;
- статусом, подтверждённым на текущем main.

Не восстанавливать работу по одному только старому статусу в архиве.


## Операционное состояние после восстановления — 2026-12-26

`Coordination` снова существует на SHA `e2c5a24f6c5e54f2e7b4a6f22ce55343bfca5bf8`. Это восстановление исходного снимка, а не синхронизация с `main`. Перед возобновлением любого задания сверить его с `main` HEAD `4e1afe6b6c4865db24d14efd1e0b73bec19a619c` и зафиксировать актуальный кодовый SHA. Не считать старые статусы активными без проверки. Не выполнять merge/rebase.
