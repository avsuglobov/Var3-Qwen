# W-4.16 — Tenant-scoped AI provider usage integration

**Branch:** `saas/w4-product-foundation`  
**Status:** W-4.16 provider metering and operation identity implementation is complete to the approved accounting boundary. Automatic credit debit remains deliberately disabled because token/character/request-to-credit conversion and overage prices are not owner-approved.

## Implemented in this wave

- The LLM gateway records the provider-reported (or provider adapter's existing estimate) prompt, completion and total token counts after a successful completion. One stable operation id is propagated through web search, LLM retries and provider fallback.
- Usage is attached to the current server-side Tenant and user from `workspaceContext()`; no Tenant/user identifiers are accepted from the client request.
- Usage records include operation id, category, provider, model, fallback metadata, usage dimension (`tokens`, `characters`, `requests`) and outcome (`confirmed`, `unknown`).
- STT records confirmed output character counts; a timeout/provider error is retained as an unknown outcome rather than treated as zero consumption.
- Web search records one confirmed request per provider call; ambiguous provider failures are retained with unknown outcome and zero asserted units.
- Exhausted retryable LLM failures are retained as unknown provider outcomes; failed retry attempts that are retried internally do not create duplicate usage rows.
- PostgreSQL table `saas_ai_provider_usage` is Tenant-scoped, append-only and idempotent on a bounded SHA-256 key derived from Tenant, operation, category, provider, model and fallback role.
- Schema extension is additive: existing usage rows are backfilled to `usage_unit='tokens'` and `usage_amount=total_tokens`; schema version is now 3.
- Legacy workspace/day/month usage and traces remain intact.
- Provider retries do not create usage rows for failed attempts; only the successful completion is recorded.
- Unit validation rejects unsafe token counters, inconsistent totals, unsupported usage dimensions and malformed unknown-outcome counters.
- PostgreSQL acceptance verifies table creation, idempotent insert and append-only protection on PG16/PG17.
- The internal credit runtime now persists an operation reservation even when the estimate is unknown (zero credits reserved), counts active reservations against organization and user/category capacity, calculates personal limits across all AI categories, excludes expired credit lots from spendable balance, and serializes reserve/settle operations under the Tenant row lock.
- Settlement replay is guarded by the unique Tenant/operation reservation state: an identical replay returns the prior result without another debit; a changed actual amount is rejected. This also covers zero-credit settlements, which have no ledger debit row.
- Added focused runtime tests for concurrent-capacity accounting, cross-category personal limits, unknown-estimate operation identity, settlement replay/conflict and expired-lot exclusion. They are included in the W-4 PostgreSQL workflow; execution remains pending because GitHub Actions approval is required.

## Explicit accounting boundary

Raw provider tokens are not AI credits. Owner documentation does not yet approve:
- model/provider-specific token-to-credit conversion;
- rounding and minimum-charge rules;
- conversion for providers that return no authoritative usage;
- how STT duration and search operations map to AI credits.

Therefore this wave does **not** invent a conversion ratio, create AI-credit ledger debits from raw provider tokens/characters/requests, or publish a price. The reserve/settle primitives accept already-converted credit units; they are hardened and covered by tests, but automatic provider orchestration cannot safely supply `actualCredits` until the owner approves conversion rules for each provider/model and STT/search units. Raw usage and ambiguous outcomes are retained for later reconciliation. Existing AI execution remains compatible while this commercial conversion is unconfigured.

## Not claimed as implemented

- Owner-approved token/model/character/request-to-credit conversion policy and live reserve/settle activation.
- Durable retry/reconciliation worker for `outcome='unknown'` records; current implementation preserves uncertainty but does not automatically query providers for late usage.
- Streaming generation and mid-flight category-cap interruption.
- Durable retry/reconciliation of a failed usage persistence write.
- Confirmed platform-error credit correction/refund workflow.
- Credit warning notifications at 70/85/95/100 from live usage.
- Automatic credit issuance, payment, purchase or tariff publication.

## Safety

No UI files or public API contracts changed. No tariff values, credit conversion rates or prices were added. No payments, staging/production migrations, credentials, deployment, Tenant enrollment/cutover or critical OFQ-1 operations were performed.
