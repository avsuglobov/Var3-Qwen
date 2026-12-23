# W-4.16 — Tenant-scoped AI provider usage integration

**Branch:** `saas/w4-product-foundation`  
**Status:** implementation in progress; raw LLM usage persistence added, credit settlement remains gated by owner-approved conversion rules.

## Implemented in this wave

- The LLM gateway records the provider-reported (or provider adapter's existing estimate) prompt, completion and total token counts after a successful completion.
- Usage is attached to the current server-side Tenant and user from `workspaceContext()`; no Tenant/user identifiers are accepted from the client request.
- Usage records include operation id, category, provider, model and fallback metadata.
- PostgreSQL table `saas_ai_provider_usage` is Tenant-scoped, append-only and idempotent on `(tenant_id, idempotency_key)`.
- Legacy workspace/day/month usage and traces remain intact.
- Provider retries do not create usage rows for failed attempts; only the successful completion is recorded.
- Unit validation rejects unsafe token counters and inconsistent totals.
- PostgreSQL acceptance verifies table creation, idempotent insert and append-only protection on PG16/PG17.

## Explicit accounting boundary

Raw provider tokens are not AI credits. Owner documentation does not yet approve:
- model/provider-specific token-to-credit conversion;
- rounding and minimum-charge rules;
- conversion for providers that return no authoritative usage;
- how STT duration and search operations map to AI credits.

Therefore this wave does **not** invent a conversion ratio, create AI-credit ledger debits, activate reservations from token estimates, or publish a price. The raw usage table is an auditable source for a later owner-approved conversion/settlement adapter. Existing AI execution remains compatible while this commercial conversion is unconfigured.

## Not claimed as implemented

- STT and web-search provider metering.
- Streaming generation and mid-flight category-cap interruption.
- Durable retry/reconciliation of a failed usage persistence write.
- Confirmed platform-error credit correction/refund workflow.
- Credit warning notifications at 70/85/95/100 from live usage.
- Automatic credit issuance, payment, purchase or tariff publication.

## Safety

No UI files or public API contracts changed. No tariff values, credit conversion rates or prices were added. No payments, staging/production migrations, credentials, deployment, Tenant enrollment/cutover or critical OFQ-1 operations were performed.
