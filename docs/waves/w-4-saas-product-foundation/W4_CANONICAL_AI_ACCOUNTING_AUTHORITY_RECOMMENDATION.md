# W-4 — Canonical AI accounting authority: CORE recommendation

**Date:** 2026-12-25  
**Branch:** `saas/w4-product-foundation`  
**Status:** CORE architecture recommendation — NOT an owner-approved decision  
**Scope:** source-level comparison only; no runtime, schema, tariff, provider route, payment or shared-environment changes.

## 1. Executive conclusion

Do not dual-write the W-4 credit ledger and the Transaction Core (TC) usage ledger. They are separate accounting models, in separate runtime boundaries, with different units and identity rules.

**CORE recommendation:** align the canonical customer AI-consumption record with the accepted OAD-03 / TC model: `app.usage_reservations` plus `app.ai_usage_ledger`, using token usage and the TC command/TAC boundary. Treat `saas_ai_credit_*` as a non-canonical W-4 implementation that remains preserved for historical/test evidence until an owner-approved migration and retention plan exists.

This is a recommendation, not authorization to cut over. In particular, TC-0105 currently has schema-level immutability questions that must be resolved before its ledger can be accepted as the canonical append-only accounting record.

Do not convert tokens to W-4 credits, issue plan-period credits, enable overage, or infer money from either ledger. OAD-03 is approved and establishes the commercial decision framework; it does not itself choose the runtime ledger or authorize token-to-credit conversion. OQ-03-1 (numeric plan/entitlement values), OAD-08 (overage policy) and OAD-10 (payment lifecycle) remain separate gates.

## 2. Verified implementation boundaries

### 2.1 W-4 credit-lot runtime

Source: `web/lib/server/saas/ai-credit-runtime.ts`; schema in `web/lib/server/storage/pg-migrations.ts` (W-4.12).

- Uses `getServerStore().driver.transaction()` and the W-3 PostgreSQL store, not the dedicated TC pool.
- Tables: `saas_ai_credit_lots`, `saas_ai_usage_reservations`, `saas_ai_credit_ledger`, `saas_ai_user_limits`.
- Models integer credits, expiring/non-expiring lots, lot spend order, balance, reservations, user/category limits and an `in_flight_overage` ledger entry.
- Reservation identity is unique by `(tenant_id, operation_id)`; the ledger has unique `(tenant_id, idempotency_key)`.
- The credit ledger and credit lots have explicit database triggers preventing UPDATE/DELETE. Reservation rows have a state-transition guard.
- `estimatedCredits: null` is accepted and reserves no credits. Settlement can record `in_flight_overage` when actual usage exceeds available lots. Neither behavior is an approved customer pricing/overage policy.
- Issue, reserve and settle lock the Tenant row. Release updates the reservation directly and does not take that Tenant row lock; it is not a balance debit, but it is a separate writer path and should be included in any concurrency proof.
- Internal functions accept tenant/user identifiers as arguments. A future route adapter must derive scope from verified server context; these functions are not themselves a public authorization boundary.
- No inspected AI provider route currently calls reserve/settle.

### 2.2 Transaction Core billing/AI schema

Source: `infra/txcore/migrations/TC-0105-schema-D-billing-ai.sql`; runtime in `web/lib/server/tx/{tm,pool,context}.ts`.

- Tables: `app.plans`, `app.plan_versions`, `app.subscriptions`, `app.usage_reservations`, `app.ai_usage_ledger`, invoice/payment tables.
- Models token reservations (`tokens_reserved`) and token usage (`tokens_in`, `tokens_out`), plus model, operation type, period key, workspace and user attribution. It does not model W-4 credit lots or a credit wallet.
- `app.usage_reservations.ai_operation_id` is globally unique, whereas W-4 reservation operation identity is tenant-scoped. A future adapter must use a globally unique operation identity or obtain an approved additive schema change; it must not assume the keys are interchangeable.
- TC runtime uses a dedicated `AIWS_TXCORE_DATABASE_URL` pool and explicit `AIWS_TXCORE_RUNTIME_ENABLED=true` gate. It checks a non-superuser/non-BYPASSRLS login, `aiws_app` membership, no migrator membership, no TAC key read, and required RLS/fencing controls.
- `executeCommand()` separates TX-1 registration from TX-2 execution, establishes fresh TAC assertions, checks Tenant/Workspace generation fences, claims the operation, and commits audit/outbox plus an immutable receipt with the command.
- TC command idempotency is scoped by Tenant + namespace + key; the billing reservation's global `ai_operation_id` uniqueness is a separate constraint and must be designed explicitly.

## 3. Material compatibility and safety findings

### P1 — Units are not interchangeable

W-4 credits are integer wallet units; TC schema stores tokens in/out. No approved token-to-credit conversion or versioned conversion table is established by these implementations. Copying amounts between them would create fabricated balances and break historical comparability.

**Required:** keep token metering and any future credit wallet as distinct concepts unless an owner-approved, versioned conversion and rounding policy explicitly links them.

### P1 — TC-0105 referential actions require an explicit integration proof

TC-0105 defines `ledger_ws_fk` with `ON DELETE CASCADE`, a Tenant FK with `ON DELETE CASCADE`, and a `user_id` FK with `ON DELETE SET NULL`. Considered alone, these referential actions could delete or mutate ledger rows.

The complete branch migration set also includes TC-0108: it revokes UPDATE/DELETE from `aiws_app` and installs a database trigger that rejects UPDATE/DELETE on `app.ai_usage_ledger`. That trigger should also abort parent-row cascades or SET NULL actions that would mutate/delete ledger rows. Therefore the source-level review does **not** establish an actual immutability bypass; the trigger and grants are positive controls.

**Required before TC is accepted as canonical:** add/verify disposable-PG acceptance proving (a) app role cannot UPDATE/DELETE ledger rows, and (b) attempted deletion of referenced Tenant, Workspace, User or Reservation cannot mutate/delete existing ledger history through FK actions. Verify the trigger exists after the full TC-0101..0108 migration sequence and under the runtime role. Do not edit the verbatim TC-0105 reference slice in place; any change must follow TC migration/reference governance.

### P1 — W-4 has no approved commercial unit mapping

The W-4 credit runtime can issue and consume credits, but it does not define the price, token conversion, subscription entitlement or paid-package activation. It can also accept a null estimate and record an in-flight overage. These are implementation mechanics, not permission to bill or to expose a customer wallet.

**Required:** keep OQ-03-1, OAD-08 and OAD-10 as distinct owner gates. Do not infer approval from passing PostgreSQL tests.

### P1 — Identity and transaction boundary differ

W-4 writes through the W-3 store and receives `tenantId`/`userId` parameters. TC uses a dedicated least-privilege app pool, TAC-established identity, RLS, Workspace scope and generation fences. A direct call from a W-4 function into TC or a second write into the other schema would not make the two operations atomic.

**Required:** one TC command must own the complete durable reservation/settlement state transition and its receipt/audit/outbox. Caller scope must be derived from the verified W-3 request context and re-resolved by the TC bridge. No cross-database dual-write.

### P2 — Different lifecycle and attribution shape

W-4 reservation is Tenant/User/Category scoped and can represent null estimates. TC reservation is Tenant/Workspace/User scoped, requires positive token reservation and has a globally unique operation ID. A route adapter must explicitly define system/diagnostic operations, missing usage, fallback attempts, period identity, workspace deletion/retention, and unknown provider outcomes.

## 4. Recommended target boundary

For each billable provider operation:

1. Resolve verified Tenant, Workspace and User context; reject client-supplied scope.
2. Load the active subscription and immutable published plan-version snapshot under the approved commercial policy.
3. Compute a positive token reservation from a versioned server-side policy. No null/zero reservation for billable operations.
4. Execute one TC command with a stable globally unique AI operation ID and an idempotency key. Persist reservation and operation evidence before calling the provider.
5. Call the provider only after successful reservation.
6. Settle confirmed token usage exactly once in the same canonical TC accounting domain.
7. For timeout, lost response, process interruption or unknown provider result, preserve an unresolved reservation/operation state for reconciliation. Never release it merely because the caller timed out.
8. Persist audit and outbox evidence in the TC transaction. Use reconciliation to resolve provider uncertainty, not a second ledger.
9. Keep raw provider telemetry as evidence, not as a second accounting authority.

The exact command DTO, receipt payload, error contract, provider attempt model and reconciliation transitions require contract-first design before implementation.

### 4.1 Entitlement and accounting are currently separate authorities

The W-4 commercial runtime reads `saas_tenant_subscriptions`, `saas_plan_versions` and consumed owner-approval evidence through `evaluateTenantEntitlement()`. TC-0105 separately defines `app.plans`, `app.plan_versions` and `app.subscriptions`. These are distinct schema surfaces. The inspected AI provider paths do not call the W-4 entitlement evaluator and do not reserve/settle through either ledger.

The W-4 commercial store and TC runtime are accessed through different runtime boundaries (`getServerStore()` versus the dedicated TC pool). No source evidence establishes that a single ACID transaction can atomically read the W-4 subscription snapshot and write a TC reservation. Do not describe the current design as an atomic entitlement-plus-reservation transaction.

### 4.2 Recommended entitlement bridge

Keep W-4 commercial approval evidence as the commercial source until an owner-approved commercial migration says otherwise. Before a provider call, TC must consume a **durable, versioned entitlement projection** that identifies Tenant, subscription, immutable plan-version ID, period start/end, entitlement values, approval-evidence reference/digest, source sequence/version and projection timestamp.

- Publish subscription activation/change/cancellation and plan-version publication/retirement as durable events from the commercial transaction. The event must be committed with the commercial state transition (transactional outbox; an audit-only row is not a delivery guarantee).
- A relay applies events idempotently into a TC-owned entitlement projection, preserving source sequence and immutable plan-version identity. Replays are harmless; out-of-order or conflicting versions are rejected/quarantined.
- The TC reservation command checks the projection and its validity window in the same TC transaction that creates the reservation. Missing, revoked, expired, stale or sequence-gapped projection fails closed before provider execution.
- Projection freshness and revocation latency must have explicit, owner-approved bounds. If the bound cannot be guaranteed, the command must synchronously revalidate the commercial authority before reserving; it must not silently use stale entitlement.
- Do not maintain independently editable subscription truth in both schemas. The TC projection is an authorization read model, not a second commercial authority.

This bridge is a target design, not implemented behavior. It needs a contract-first event schema, source sequence, revocation semantics, replay/dead-letter handling, and PG acceptance tests before route integration.

### 4.3 One controlled provider-operation lifecycle

The intended sequence is:

1. Resolve Tenant, Workspace and User only from verified session/membership context; reject client-supplied scope IDs.
2. Generate a globally unique `ai_operation_id` and stable idempotency key before any provider attempt. Persist a TC operation registration/receipt identity.
3. In one TC command transaction, validate active Tenant/Workspace fences, the current entitlement projection and period, model/operation allowlist, and a positive server-calculated token reservation. Insert `app.usage_reservations`; record the entitlement snapshot/version and reserve decision in the immutable operation receipt/audit evidence.
4. Only after the reserve command commits, invoke the provider. Provider credentials and route selection remain outside the transaction.
5. On a confirmed response, settle exactly once by appending `app.ai_usage_ledger` charge evidence linked to the reservation and operation ID. The command must validate actual token fields, prevent over-settlement/duplicate charge, and preserve the original receipt.
6. On a definite pre-provider failure, release through an idempotent TC command. A timeout, process crash, network reset or ambiguous provider response is **not** proof that the provider did not execute; keep the operation unresolved and reconcile before release/retry.
7. Reconciliation queries provider evidence where supported, then appends a correction/release event with its own source operation identity. Never edit/delete the ledger and never retry a possibly executed billable request under a new operation ID.
8. Raw telemetry and provider logs are supporting evidence only; they cannot independently debit or credit the canonical ledger.

Because provider execution is outside the database transaction, exactly-once provider execution cannot be guaranteed by PostgreSQL alone. The achievable contract is one durable reservation per operation, idempotent settlement, explicit unknown-outcome state, and bounded reconciliation. Provider idempotency keys should be used where supported.

## 5. Migration posture

No immediate data migration is recommended. The safe transition is a gated sequence, not a live dual-write migration.

**Phase 0 — Containment (now):**
- Do not connect new provider routes to either ledger.
- Do not create a dual-write adapter, token-to-credit conversion, or customer-facing wallet balance from unapproved policy.
- Keep existing runtime paths unchanged and preserve all current rows.

**Phase 1 — Evidence inventory (read-only):**
- Establish whether either ledger contains production/customer rows, test-only rows, unresolved reservations, expired reservations, overage entries, corrections or duplicate operation identities.
- Export immutable snapshots with row counts, tenant/period totals, canonical ordering and SHA-256 manifests; preserve source schema/version and extraction time.
- Reconcile W-4 credits and TC tokens independently. Never compare or net their numeric totals as if they were the same unit.
- Classify each operation as settled, definitely not started, provider outcome unknown, released, expired or requiring manual review.

**Phase 2 — Build and accept the target before cutover:**
- Implement TC reserve/settle/release/correction commands and the entitlement projection/outbox bridge behind tests and a disabled runtime gate.
- Prove idempotency, append-only behavior, RLS, fencing, reservation expiry, unknown-outcome recovery and provider idempotency on disposable PG16/PG17.
- Exercise every provider adapter in a non-billable/synthetic mode; diagnostics and background jobs receive explicit operation classes and budgets.
- Complete a dry-run reconciliation report against Phase 1 snapshots. No customer writes.

**Phase 3 — Controlled cutover (separate owner authorization):**
- Choose an explicit cutover timestamp and operation-ID namespace. Stop new billable operations briefly or drain in-flight work to a known boundary.
- Verify there are no unresolved operations at the boundary, or transfer them with an owner-approved case-by-case reconciliation record.
- Switch each provider adapter to TC as its sole write authority. Verify a canary cohort, then expand only after balance/usage and error-rate acceptance.
- A feature flag may disable new billable calls, but must never fall back to writing W-4 after TC has accepted an operation. That would create two authorities.

**Phase 4 — Historical preservation:**
- Keep W-4 rows immutable and read-only for audit/retention; retain exports, hashes, mapping manifests and cutover evidence.
- Do not backfill W-4 credits into TC tokens. If historical reporting requires a crosswalk, store it as a separate, explicitly non-accounting reconciliation artifact with source IDs and units.

**Rollback rule:** rollback means stop new billable execution and reconcile unresolved operations. It does not mean automatically switch writes back to W-4. Any reverse cutover requires a new owner-approved plan and a complete operation-level reconciliation.

No staging/production DDL, credentials, runtime enablement, payments, provider route changes or customer behavior changes are part of this recommendation.

## 6. Required acceptance gates before implementation

1. Owner accepts the canonical authority and the explicit distinction between token usage and credit wallet units; OAD-03 approval is not treated as an implicit ledger-selection or conversion approval.
2. TC ledger immutability is demonstrated at the installed database privilege, trigger, FK and RLS layers; referential-action conflicts are resolved through governed migrations.
3. TC reservation operation identity is globally unique by construction or schema contract is explicitly amended through approved migration governance.
4. A durable, versioned commercial entitlement projection exists in TC; stale/missing/revoked projections fail closed, and activation/change/cancellation events are delivered idempotently from a transactional outbox.
5. TC reserve validates entitlement projection, fences and positive token budget in the same transaction; settlement/release/correction use idempotent TC commands with audit, receipt and append-only ledger evidence.
6. Unknown provider outcomes and reservation expiry have an owned reconciliation process; provider idempotency, unknown-outcome recovery and expiry boundaries are tested on PG16/PG17.
7. All provider paths (gateway, Mail, Telegram, STT) are covered before monetized execution is enabled; diagnostic calls have a separate bounded policy.
8. OQ-03-1, OAD-08, OAD-10 and required environment/runtime approvals are satisfied before any commercial activation or rollout.

## 7. Disposition

**CORE recommendation: TC-native token usage is the preferred canonical provider-consumption authority, conditional on resolving the TC-0105 immutability and identity-contract findings. W-4 credit lots remain non-canonical and preserved, not dual-written.**

This document records a technical recommendation only. It does not replace owner approval, OAD-03 governance, the TC v1.5.1 reference process, or separate rollout authorization.
