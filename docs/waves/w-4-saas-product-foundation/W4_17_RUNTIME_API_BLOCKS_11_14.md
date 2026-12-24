# W-4.17 — runtime/API increment for product blocks 11–14

The additive server endpoint `/api/saas/product-blocks/[block]` is protected by the existing Tenant API guard. It obtains tenant, user, workspace and Tenant role only from the resolved AsyncLocalStorage request context; request JSON cannot choose a tenant.

## Runtime operations

- **AI** — tenant-scoped assistant and knowledge-source reads; assistant creation with immutable version 1, contract validation, tenant-scoped knowledge-source lookup and user/assistant source-access checks. This does not invoke an LLM or grant CRM permissions.
- **Support** — ticket reads are tenant-scoped; regular members see only tickets they requested, Tenant Admin sees the tenant queue. Ticket creation and its append-only `ticket.created` event share one PostgreSQL transaction.
- **Onboarding** — tenant-scoped onboarding/import reads; draft onboarding-run and pending import-job creation. Workspace/run ownership is additionally enforced by database foreign keys. Import execution is not started.
- **Commercial** — published/effective legal document and commercial-terms reads; acceptance is bound to the exact published SHA-256 digest and effective date.

## Disabled by design

No provider execution, knowledge ingestion/sync, CRM permission execution, SLA calculation/escalation worker, notification dispatch, public status-page publishing, demo tenant provisioning, import execution, payment provider, retries, refunds, fiscalization, subscription cancellation or commercial publication is enabled. No prices, SLA targets, legal wording, retry cadence, tax treatment or AI-credit conversion rules are introduced.

This is a backend-only additive increment. No UI, production DDL/deployment, or OFQ-1 operation is part of it.
