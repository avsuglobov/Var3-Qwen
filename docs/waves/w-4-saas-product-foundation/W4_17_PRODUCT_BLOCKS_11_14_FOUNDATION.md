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

## Remaining integration work
- Connect assistant definitions and knowledge sources to the existing agent runtime and enforce CRM permission checks at every execution boundary.
- Add tenant-facing and operator APIs for support tickets, incident notifications, onboarding/import, legal acceptance, payments/refunds/cancellation with audit and idempotency.
- Implement SLA clocks, escalation and notification workers, import adapters and transactional rollback/reconciliation.
- Complete block-specific security review, authorization matrix, operational runbooks and full acceptance scenarios.
- Preserve the approved owner gate for prices, legal wording, SLA values, payment terms and any live provider activation.

## UI handoff

[ДЛЯ РОЛИ UI]: изменён контракт `ApiErrorCode` в ветке `saas/w4-product-foundation`, после её слияния в main потребуется адаптация.
