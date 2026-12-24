# W-4.17 — Product blocks 11–14 backend foundation

**Branch:** `saas/w4-product-foundation`  
**Scope:** additive backend contracts, PostgreSQL schema foundations and automated acceptance coverage for approved blocks 11–14.  
**Status:** foundation implemented in code; full end-to-end product workflows remain a subsequent integration/acceptance task. No production enablement is implied.

## Block 11 — AI assistant and knowledge foundation
- Versioned assistant definitions support auto/manual model mode, task routing, cost/quality hints, assistant limits and explicit CRM permission references.
- Knowledge source records support files, documents, URLs and synchronization metadata, source versions and user/assistant allowlists.
- Pure access contract requires matching tenant, active source and matching user/assistant permissions.
- No model prices, model availability, token conversion, knowledge content or implicit CRM grants are seeded.

## Block 12 — Support, SLA and incident foundation
- Tenant-scoped support tickets and append-only event records.
- Versioned SLA policies permit unset response/resolution targets; no numeric SLA is invented.
- Escalation rules are data-driven; incidents, incident updates, service-status components, notification subscriptions and delivery attempts have explicit states.
- Public status page rendering, mail/webhook dispatch workers and operational uptime measurement are not enabled by this schema.

## Block 13 — Onboarding and migration foundation
- Versioned industry/plan onboarding templates, tenant onboarding runs and import jobs.
- Import plans require explicit unique source-to-target mappings, target workspace, source digest and validation report.
- Demo tenants have an explicit tenant kind and expiry, and require a separate tenant/data namespace; no demo tenant is provisioned automatically.
- Data import execution, CRM-specific adapters, rollback orchestration and customer-facing onboarding flows are not claimed complete.

## Block 14 — Commercial and legal foundation
- Immutable-reference legal document versions and tenant acceptance records bind acceptance to a content digest.
- Payment attempts are idempotent by tenant/key; retry/grace/restricted lifecycle is explicit and configurable.
- Tenant-scoped invoices and fiscal receipt records support individual, sole-proprietor and company customer metadata without inventing tax treatment.
- Commercial terms acceptance and document-delivery records bind notices to exact document versions.
- Refund requests preserve customer type, contract reference, reason, amount and approval/processing state.
- Cancellation records preserve access-until and export-window boundaries.
- No legal text, tax configuration, prices, grace periods, retry schedule, refund entitlement or payment provider activation is seeded.

## Database and compatibility
- PostgreSQL schema version advances additively from 3 to 4.
- Existing tables and contracts are not removed. New tables are tenant-scoped where they contain customer data.
- Tenant data region defaults to the owner-approved `ru-central`; lifecycle defaults to `active`.
- No staging/production DDL, credentials, deployment or payment operations are performed.

## Acceptance
- Unit contracts cover model selection, knowledge access, ticket transitions, configurable SLA/escalation, import validation, demo isolation, onboarding/import state machines, legal acceptance, payment transitions, cancellation access and customer-aware refunds.
- PostgreSQL acceptance checks new schema objects, unset SLA targets, invalid SLA/document constraints and ticket persistence on PostgreSQL 16/17.
- Passing CI establishes code/schema test acceptance only; it does not establish production readiness or live commercial activation.

## Runtime implementation in the working branch

The following tenant-scoped runtime operations have been added after the initial contract/schema foundation:

- **Block 11 — AI:** assistant version snapshots now include an owner instruction; version creation, publish/disable operations, source registration, access-list management and verified indexing of workspace blobs are exposed through the product-block API. Published SaaS assistants resolve their current version at the AI reply boundary, apply configured instruction and model/task routing, enforce supported input limits, re-check source/user/assistant access and retrieve indexed documents only from approved Tenant Workspaces after digest verification. URL/sync ingestion remains disabled. CRM tool-level permission enforcement and cost-based limits remain incomplete.
- **Block 12 — Support:** ticket creation, status transitions, comments, assignment, priority changes and first-response recording are tenant-scoped and transactional. SLA policies are versioned/configurable; elapsed-time deadlines and escalation roles are returned when no business calendar is configured. Ticket events, public incident history/components and in-app notification subscriptions are exposed. Platform incident create/update APIs now require the independent strict Platform Operator grant; incident creation plus initial update is atomic, and update events use caller-supplied UUID idempotency keys. Public incident updates are delivered into opted-in tenant in-app notification records transactionally and scoped to the recipient on read. Email/webhook dispatch workers, calendar-aware SLA clocks, escalation workers and uptime measurement remain disabled.
- **Block 13 — Onboarding:** onboarding state transitions and Tenant Admin Workspace provisioning are implemented; Workspace creation, approved mapping, initial Workspace Admin membership, onboarding completion and control-plane audit commit atomically. Import jobs can execute mapped JSON records, CSV or XLSX uploads into CRM leads after SHA-256 verification (JSON digest covers the canonical records payload; CSV/XLSX digests cover the exact uploaded bytes), with deterministic row IDs and retry-safe replay. Server-side CSV/XLSX parsing is limited to 5 MB, 2,000 data rows and 30 columns. Additive PostgreSQL schema `saas_import_job_rows` (schema version 7), row outcome/recovery contract and execution-path persistence are now implemented. Each row stores its source digest, reserved deterministic lead ID, status and attempt metadata; retries reconcile only with matching durable provenance. Row validation rejections are persisted and terminal outcomes are immutable. Because CRM snapshot writes and PostgreSQL state do not share a transaction, no automatic cross-store rollback is claimed or performed. Job completion now requires a complete terminal row-outcome set, and Tenant Admins can inspect paginated row outcomes through the tenant-scoped onboarding GET endpoint. Safe takeover/recovery of stale-running jobs after abrupt process termination remains open. Provider-specific adapters, rollback orchestration, demo tenant expiry workers and training/hints delivery remain incomplete.
- **Block 14 — Commercial:** legal and commercial-terms acceptances bind to published version digests; payment attempts and retry/grace/restricted state are recorded idempotently; invoice drafts, customer-aware refund requests/decisions and subscription cancellation requests are persisted. Provider execution, invoice issuance, fiscalization, refund execution and automatic retry workers remain disabled.
- PostgreSQL schema version advances additively to 6: immutable assistant system instructions and the Workspace locator for indexed knowledge blobs. No existing product tables or public contracts are removed.

## Remaining integration work
- Finish SaaS knowledge file ingestion, safe URL/sync adapters, durable tenant-scoped content retrieval and runtime citations. URL/sync registration is metadata-only; no outbound fetch is enabled. Complete fine-grained CRM authorization at every tool/data boundary: current assistant CRM permission references are not yet bound to durable user grants or per-operation CRM tool checks; the existing pure RBAC/ABAC evaluator is not a persisted grant source.
- Implement notification outbox/dispatch, business-calendar-aware SLA/escalation workers and independent uptime measurements.
- Complete safe takeover/recovery of stale-running jobs after abrupt process termination and define compensating rollback only with verified ownership/provenance; then add CRM-specific adapters, field normalization and demo-tenant lifecycle automation.
- Complete commercial invoice issuance/document delivery, provider webhook verification, retry scheduling and reconciliation, refund execution and cancellation/export automation only after approved provider/legal/commercial settings.
- Complete block-specific security review, authorization matrix, operational runbooks and full acceptance scenarios.
- Preserve the approved owner gate for prices, legal wording, SLA values, payment terms, AI cost conversion and any live provider activation.

Passing CI establishes code/schema test acceptance only; it does not establish production readiness or live commercial activation.

## UI handoff

[ДЛЯ РОЛИ UI]: изменён контракт `ApiErrorCode` в ветке `saas/w4-product-foundation`, после её слияния в main потребуется адаптация.

[ДЛЯ РОЛИ UI]: добавлено необязательное поле `task` в контракт `aiReplyRequestSchema` в ветке `saas/w4-product-foundation`, после её слияния в main потребуется адаптация.
[ДЛЯ РОЛИ UI]: изменён контракт ответа SaaS Support block — добавлено поле `inAppNotifications` для уведомлений о публичных инцидентах в ветке `saas/w4-product-foundation`, после её слияния в main потребуется адаптация.

[ДЛЯ РОЛИ UI]: добавлено действие `execute_import_csv` для SaaS Onboarding — передаются `fileName`, `csvBase64` и существующий `importJobId`; digest зарегистрированного задания должен быть SHA-256 исходных CSV-байтов. Изменение в ветке `saas/w4-product-foundation`, после её слияния в main потребуется адаптация.


[ДЛЯ РОЛИ UI]: добавлено действие execute_import_xlsx для SaaS Onboarding — передаются fileName, xlsxBase64 и существующий importJobId; digest зарегистрированного задания должен быть SHA-256 исходных XLSX-байтов. Изменение в ветке saas/w4-product-foundation, после её слияния в main потребуется адаптация.

[ДЛЯ РОЛИ UI]: изменён контракт ответа `execute_import` — добавлено поле `rowOutcomesPersisted` для подтверждения сохранения результатов по строкам в ветке `saas/w4-product-foundation`, после её слияния в main потребуется адаптация.

[ДЛЯ РОЛИ UI]: добавлен tenant-scoped GET-контракт просмотра результатов импорта с пагинацией и row outcome summary в ветке `saas/w4-product-foundation`, после её слияния в main потребуется адаптация.
