# W-4.17 — runtime/API increment for product blocks 11–14

The additive tenant endpoint `/api/saas/product-blocks/[block]` is protected by the Tenant API guard. It obtains tenant, user, workspace and Tenant role only from the resolved AsyncLocalStorage request context; request JSON cannot choose a tenant.

## Runtime operations

- **AI** — tenant-scoped assistant and knowledge-source reads; assistant creation with immutable version snapshots, validation, publish/disable, source registration, user/assistant source-access checks and indexing of verified blobs from the current Workspace. Published SaaS assistants resolve their current version at the AI reply boundary, apply configured instruction and model/task routing, enforce supported input limits, re-check source/user/assistant access and retrieve indexed documents only from approved Tenant Workspaces after digest verification.
- **Support (Tenant scope)** — tenant-scoped ticket reads; regular members see only tickets they requested, Tenant Admin sees the tenant queue. Ticket creation and its append-only `ticket.created` event share one PostgreSQL transaction. Status transitions, assignment, priority, first-response recording and comments are transactional with append-only ticket events. SLA policy reads and elapsed-time calculations are exposed only when no business calendar is configured.
- **Support (Platform control plane)** — `POST /api/platform/support/incidents` creates global incidents only after `guardStrictPlatformOperatorApi` validates an independent active Platform Operator grant. Incident creation and the initial append-only update are atomic. `PATCH /api/platform/support/incidents/:incidentId` appends an incident update and changes status/public visibility in one transaction; caller-provided event UUIDs make retries idempotent and reject changed-payload reuse. Public incident creation/updates are also fanned out transactionally to opted-in tenant `in_app` subscriptions and exposed only to the matching recipient in the tenant support response. Email/webhook dispatch remains disabled.
- **Onboarding** — tenant-scoped onboarding/import reads; draft onboarding-run and pending import-job creation. Tenant Admin Workspace provisioning commits Workspace creation, approved mapping, initial Workspace Admin membership, onboarding activation and control-plane audit atomically. Import execution supports mapped JSON records and CSV uploads into CRM leads after SHA-256 verification (JSON uses the canonical records payload; CSV uses the exact uploaded bytes), deterministic row IDs and retry-safe replay. CSV upload is passed as canonical base64 with a filename and is bounded to 5 MB, 2,000 data rows and 30 columns.
- **Commercial** — published/effective legal document and commercial-terms reads; acceptance is bound to the exact published SHA-256 digest and effective date. Payment attempts, invoice drafts, refund decisions and cancellation requests are persisted without activating external providers.

## Explicitly deferred / fail-closed

- **AI CRM permissions:** assistant `crmPermissions` are stored as explicit references, but there is no durable tenant user-grant registry wired to them and no per-operation CRM tool adapter. The pure RBAC/ABAC evaluator is not a source of persisted grants. Do not infer permissions from role names; operation-level enforcement remains incomplete.
- **AI URL/sync ingestion:** URL and sync sources can be registered as metadata only. URL registration checks HTTPS syntax and credentials, but no remote fetch, redirect handling, DNS/IP validation or sync worker is enabled. Only file/document blobs from the current Workspace can be indexed.
- **Support:** notification dispatch/outbox workers, business-calendar-aware SLA clocks, escalation workers and independent uptime measurement remain disabled.
- **Onboarding:** server-side XLSX parsing in the SaaS import execution path, provider-specific CRM adapters, row-level reconciliation, rollback/recovery, demo tenant expiry automation and training/hints delivery remain incomplete.
- **Commercial:** provider webhooks/signature verification, retry/reconciliation workers, invoice issuance/delivery, fiscalization, refund execution and subscription cancellation/export automation remain disabled pending approved provider/legal/commercial settings.

No prices, legal wording, SLA targets, retry cadence, tax treatment or AI-credit conversion rules are introduced. No production DDL/deployment, live payments or OFQ-1 operation is part of this increment. Passing CI establishes code/schema test acceptance only, not production readiness.


### XLSX server execution

Добавлено действие `execute_import_xlsx` для Tenant Admin. Запрос передаёт `fileName`, `xlsxBase64` и существующий `importJobId`. Сервер проверяет расширение и canonical base64, ограничивает исходный файл 5 MB, использует общий XLSX parser с жёсткими лимитами 2,000 строк и 30 колонок, отклоняет пустые/дублирующиеся заголовки и передаёт scalar records в существующий CRM lead import pipeline. SHA-256 рассчитывается по точным исходным XLSX bytes; он должен совпадать с `sourceDigest` зарегистрированного import job.
