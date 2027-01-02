# SaaS — сводное архитектурное решение владельца (рабочая редакция)

**Дата:** 2026-12-26  
**Статус:** рекомендации координатора; пункты, требующие выбора владельца, явно отмечены. Документ не разрешает изменение продуктового кода, миграции, запуск fixture, слияние веток или production enablement.

## 1. Итог

Полная SaaS-интеграция сейчас **NO-GO**. Проект не нужно начинать заново и UI не нужно переписывать целиком. Следует сохранить полезные существующие модули, продолжать независимую разработку и закрывать фундаментальные блокировки последовательно.

CORE выявил, что PostgreSQL Storage использует локальные зеркала данных и write-behind очередь в каждом процессе. Это несовместимо с надёжной работой нескольких экземпляров без изменения модели хранения. UI-аудит подтверждает, что App Shell и часть пользовательских модулей пригодны к сохранению, но полноценные SaaS-сценарии и authenticated acceptance ещё не подтверждены.

## 2. Предлагаемые архитектурные решения

| Область | Рекомендация | Статус |
|---|---|---|
| SaaS topology | Общая инфраструктура, несколько экземпляров приложения, изоляция Tenant/Workspace | Соответствует целевой концепции; подтвердить как обязательную topology первой поставки |
| Storage | PostgreSQL — авторитетный источник истины; не использовать process-local full snapshot как authoritative state | Рекомендуется принять |
| Durability | Успешный API response только после подтверждённого DB COMMIT для durable mutations | Рекомендуется принять |
| Concurrent updates | Версионирование/optimistic concurrency; конфликт явный, silent lost update запрещён | Рекомендуется принять |
| Blobs | S3-compatible object storage с метаданными и ownership в PostgreSQL | Направление рекомендуется; provider/region/retention/key policy требуют выбора |
| Search | PostgreSQL Full Text Search на первом этапе; durable/idempotent worker через outbox | Рекомендуется |
| Async work | Transactional outbox + идемпотентные workers; process-local timers/queues не могут быть единственной гарантией | Рекомендуется |
| DB migrations | Отдельный release/migration job и отдельные runtime/migration DB roles | Рекомендуется |
| Backup/DR | PostgreSQL WAL/PITR плюс согласованное резервирование object storage и restore drills | Направление рекомендуется; RPO/RTO/retention не определены |
| Data region | Проектный ориентир — РФ/152-ФЗ; отдельно закрепить регион DB, файлов, backup, logs и AI provider data path | Требует подтверждения по классам данных |
| Session authority | Общая долговременная session authority, видимая всем экземплярам; PostgreSQL — предпочтительный первый кандидат | Направление; схема и lifecycle требуют проектирования |
| Tenant fencing | Единая проверка Tenant status, membership, mapping и generation_epoch на каждом protected request/mutation path | Обязательный P0 gate |
| Authorization | Полная route × method × principal × Tenant/Workspace scope × permission matrix + runtime negative tests | Обязательный P0 gate |
| UI | Сохранить App Shell и пригодные legacy-модули; развивать SaaS journeys отдельными срезами | Рекомендуется |
| TM/TAC | Только route-by-route admission после подписанных mappings и owner approvals | Заблокировано |

## 3. Последовательность P0

1. **P0-E Storage — первый архитектурный gate.** Зафиксировать target design и owner choices; затем в отдельном инженерном потоке менять runtime. До прохождения multi-process consistency, durability, blob/search, migration и restore acceptance не принимать multi-instance Storage.
2. **P0-D API contracts — параллельно.** Canonical DTO, error body/status, 409 semantics, idempotency/replay и UI consumer tests. Это не снимает Storage gate.
3. **P0-A Auth/Session.** Shared session authority, expiry, rotation, logout/revoke и cross-instance visibility.
4. **P0-B Tenant/Workspace.** Единый generation_epoch invariant на request, switch, API-key и provisioning paths; race tests.
5. **P0-C Authorization.** Route/action matrix и runtime negative tests, включая cross-Tenant и cross-Workspace.
6. **P0-UI acceptance.** Authenticated browser journeys, Workspace switching, role-aware navigation, responsive/mobile и accessibility acceptance на точных SHA.
7. Затем отдельные SaaS journeys: Tenant registration/activation/first Workspace, membership administration, Support operations, Platform Operator, SaaS Import, SaaS AI, CRM scope и organization settings.

## 4. Что сохраняем и чего не делаем

**Сохраняем:** существующий App Shell, мобильную навигацию и работающие legacy-модули; PostgreSQL schema/constraints после schema ownership review; полезные API/UI consumers после контрактной проверки.

**Не делаем сейчас:** массовый merge веток; перенос целых веток; переписывание UI с нуля; blanket enablement TM/TAC; включение монетизированного AI без reconciliation/settlement; запуск destructive UI audit fixture; production deployment или миграции общей БД.

Текущая UI fixture с TRUNCATE CASCADE, прямым SQL seed и очисткой .data не считается безопасной. Узкое разрешение на локальную disposable CORE fixture не распространяется на UI fixture.

## 5. Acceptance

Различать состояния: **implemented → static-tested → runtime-tested → authenticated/browser-accepted → integrated → production-admitted**.

- Storage: два независимых процесса/pools, concurrent writes без потерь, read-after-write, crash/restart, idempotency, blob/search consistency, tenant isolation, restore drill.
- Auth: revoke/expiry/logout видны на всех экземплярах; concurrency и rotation проверены.
- Tenant: единый epoch guard на всех путях; race и stale epoch дают fail-closed.
- Authorization: полная матрица и runtime negative tests.
- API: DTO/error/status/retry/idempotency contract и consumer tests на согласованных SHA.
- UI: легитимная тестовая Tenant identity, authenticated E2E, визуальная/responsive и accessibility/device проверка.
- Operations: backup/restore, RPO/RTO, мониторинг и runbooks.

## 6. Решения, которые нельзя выдумывать

Владелец должен отдельно определить RPO/RTO, backup retention/PITR window, object storage provider/region/encryption/key custody, capacity assumptions, search freshness SLA и необходимость/срок временного single-writer pilot. Не подставлять произвольные числа. До решений допускается подготовка вариантов и оценок, но не production admission.

## 7. Доказательная база и refs

- CORE comprehensive review: https://github.com/avsuglobov/Var3-Qwen/blob/saas/w4-product-foundation/docs/coordination/handoffs/inbox/CORE-COMPREHENSIVE-REVIEW.md — code baseline d9167b182e7834b15c46ec067194581534ce6164; report publication f841bed67d8d268f294b85cfe34212922339ff32.
- UI comprehensive review: https://github.com/avsuglobov/Var3-Qwen/blob/UI-frontend/docs/coordination/handoffs/inbox/UI-COMPREHENSIVE-REVIEW.md — code baseline a424e2173cd90da873e426a7138dd3c6534d2456; report publication b3af8182774b78b69a516df03fcaea29de15320e.
- CORE Storage decision: https://github.com/avsuglobov/Var3-Qwen/blob/saas/w4-product-foundation/docs/coordination/handoffs/inbox/CORE-STORAGE-ARCHITECTURE-DECISION.md — architecture proposal, not implementation.
- Refs at this documentation snapshot: main 2f3c312d6f779d6f13e76c212ec8cbb24e721d2f; Coordination 4514f2fab3a31438bdb2bf011146ed30f31ea39b; CORE f841bed67d8d268f294b85cfe34212922339ff32; UI b3af8182774b78b69a516df03fcaea29de15320e.

Reports are tied to the code baselines above. Branch HEADs do not prove new runtime or CI acceptance. Recheck refs and checks before engineering changes.


## Текущая проверка архитектурных ворот — 2027-01-02 11:40 UTC+07

Предложения по PostgreSQL source of truth, durable outbox, shared session authority, backup/PITR и route-by-route Tenant fencing остаются рекомендациями/обязательными gates; они не стали production фактами из-за прохождения отдельных тестов.

- Main `3ed1bcd36d3619601c1dc8b5a90883aa2021eff7`: CI #53248865414 SUCCESS.
- CORE `dcea9577ec2d49d3982f1b6910582364ce10efc0`: W-4 #53249023366 FAILURE на PG16 и PG17; resolver/vault/projection work не считать принятой в main.
- DESIGN `c17c9f59a91aff2d704e9498b5766a220b5f4adc`: UI audit #53248452116 IN_PROGRESS.
- SECURITY `d4e6dd8e1180fe3405cbe97efbc843bde514a8eb`: CI/W-4/W-3.1/static/drift PASS, UI audit #53248406581 IN_PROGRESS; PR #180 open/unmerged.
- OPS/AI PLATFORM/COMMERCIAL: no workstream-specific commits or task CI.

До измеренных multi-process consistency, shared session revoke, isolated restore drill, approved RPO/RTO/retention/residency и route-level negative tests остаётся NO-GO для multi-instance production/SaaS launch. Все рекомендации выше требуют owner decisions там, где это явно указано; этот документ не является разрешением на production DDL, migrations, payments, provider activation или customer-data admission.
