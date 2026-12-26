# W-4 — Transaction Core and AI credit runtime boundary review

**Review date:** 2026-12-25  
**Reviewed branch:** `saas/w4-product-foundation`  
**Scope:** `web/lib/server/tx/*`, `web/lib/server/tac/*`, SaaS commercial/AI credit runtimes, storage transaction boundary, provider call paths.  
**Disposition:** static code and test review only; no runtime, route, schema or tariff changes.

## 1. Executive result

The branch contains two distinct transactional mechanisms that must not be conflated:

1. **Transaction Core (TC):** a dedicated, explicitly gated PostgreSQL runtime using the `app.*` schema, TAC assertions, RLS and `executeCommand()`.
2. **W-4 SaaS control-plane / AI credit runtime:** transactional operations over separate `saas_*` tables through the legacy `getServerStore()` PostgreSQL driver.

The second mechanism is a real reserve/settle implementation for W-4's credit-lot model, not merely a type contract. However, it is **not** implemented on the TC Transaction Manager, does not consume the TC `app.usage_reservations` / `app.ai_usage_ledger` schema, and is not wired into the inspected customer AI provider paths. It also does not itself enforce the published SaaS subscription entitlement.

Therefore the repository has useful transactional building blocks, but there is no single accepted end-to-end SaaS AI metering boundary yet.

## 2. Transaction Core inventory

### Present in the reviewed branch

- `web/lib/server/tx/tm.ts`: `executeCommand()` implements TX-1 registration and TX-2 execution, short transaction timeouts, TAC establish inside each transaction, Tenant/Workspace generation fencing with `FOR SHARE`, operation claim, audit/outbox writes, immutable receipt, replay/conflict/busy results and an explicit unknown-COMMIT classification.
- `web/lib/server/tx/context.ts`: converts a successful W-3.1 server-resolved Tenant/Workspace authorization into a TC identity; rejects non-UUID legacy IDs instead of guessing mappings; re-resolves durable authorization before command execution.
- `web/lib/server/tx/errors.ts`: classifies security, conflict, retryable, unknown-outcome and unavailable failures.
- `web/lib/server/tx/pool.ts`: separate `AIWS_TXCORE_DATABASE_URL` pool; explicit `AIWS_TXCORE_RUNTIME_ENABLED=true` gate; startup checks for non-superuser/non-BYPASSRLS `app_login`, `aiws_app` membership, no migrator membership, no TAC key read, and required RLS/schema controls. Missing gate/DSN fails closed.
- `web/lib/server/tac/issuer.ts`, `keys.ts`, `pool-hygiene.ts`: server-issued TAC, environment-bound keyring and clear-on-return/destroy-on-cleanup-failure behavior.
- `web/tests/txcore-postgres.integration.test.ts`: disposable PostgreSQL integration coverage for app-role restrictions, RLS visibility/isolation, TX-1/TX-2 commit/replay, payload conflict, rollback/retry, concurrent same-key execution, generation fencing, lost COMMIT acknowledgement recovery, nonce replay denial and pool hygiene.

### Incomplete relative to the W-2 implementation plan

The current `web/lib/server/tx/` directory contains `context.ts`, `errors.ts`, `pool.ts` and `tm.ts`. The separately specified `operation.ts`, `fencing.ts`, `reconciliation.ts` and dual-pool `pools.ts` modules are not present under those names. Some registration/fencing logic is currently embedded in `tm.ts`; this is not equivalent to completion of the planned reconciliation worker and worker-pool lifecycle.

The current app pool is configured with `max: 8`, whereas the W-2.3 plan described an app pool of max 10 and a separate worker pool of 2–4. This is a documented implementation difference, not automatically a defect; it requires explicit reconciliation against the accepted capacity and worker design before W-2 is declared complete.

The reviewed W-4 integration test proves selected TC transaction invariants on disposable PostgreSQL. It does not by itself prove the full W-2 acceptance matrix, a 24-hour reconciliation run, or production/staging runtime readiness.

## 3. W-4 commercial runtime and AI credit runtime

### Durable commercial entitlement lookup exists

- `web/lib/server/saas/commercial-runtime.ts` persists plan drafts/versions, consumes owner-approval evidence for publication and subscription activation, assigns subscriptions as `pending_activation`, and exposes `evaluateTenantEntitlement()`.
- `web/lib/server/saas/quota-runtime.ts` performs non-AI Tenant resource quota checks inside the same transaction as the resource insert and reads the active, published, owner-approved subscription/plan snapshot.
- This corrects an overly broad interpretation that no durable commercial lookup exists at all. The lookup exists in W-4; the remaining issue is that it is not integrated into every customer AI provider execution path.

### A separate credit-lot reserve/settle runtime exists

- `web/lib/server/saas/ai-credit-runtime.ts` implements `issueAiCreditLot()`, `reserveAiUsage()`, `settleAiUsage()` and `releaseAiUsageReservation()`.
- It uses `getServerStore().driver.transaction()` and the W-3 `saas_*` schema, not the dedicated TC pool/TAC/Transaction Manager.
- Its data model is `saas_ai_credit_lots`, `saas_ai_usage_reservations`, `saas_ai_credit_ledger` and `saas_ai_user_limits`, created by the additive W-4.12 block in `web/lib/server/storage/pg-migrations.ts`.
- Credit lots are consumed by expiry/creation order. The ledger has append-only protection; reservations have state-transition guards; tenant-scoped foreign keys protect ledger/reservation ownership.
- `issueAiCreditLot()` is documented as internal accounting only: it does not charge money or activate a purchase. No token-to-credit conversion or paid package is defined by the schema/runtime.
- The credit runtime checks active Tenant and current credit balance/user limits. It does **not** call `evaluateTenantEntitlement()` and does not prove that the Tenant has an active published subscription before creating a reservation.

### The two billing schemas are not interchangeable

TC's reference model is `app.usage_reservations` and append-only `app.ai_usage_ledger` from TC-0105. W-4's current credit-lot runtime uses `saas_ai_usage_reservations` and `saas_ai_credit_ledger`. These differ in identifiers, units, lifecycle and authority boundary. Do not silently treat the W-4 credit tables as the TC billing implementation or dual-write both ledgers without a designed reconciliation contract.

## 4. Provider-path integration status

The inspected provider paths do not call `reserveAiUsage()` / `settleAiUsage()` or `executeServerCommand()`:

| Provider path | Observed integration |
|---|---|
| AI reply / document summary | `runGateway()`; raw `recordAiProviderUsage()` observation only |
| Mail AI | Direct `provider.complete()` |
| Telegram AI | Direct `provider.complete()` |
| STT | Direct `provider.transcribe()`; raw usage recorded after provider execution |
| Provider diagnostic | Separate direct diagnostic call |

Thus the credit reserve/settle runtime is currently disconnected from the customer provider calls inspected here. Raw provider usage is an observation, not a reservation or settlement.

## 5. Findings requiring resolution before any provider integration

### P1 — Entitlement and credit balance are separate authorities

`evaluateTenantEntitlement()` reads owner-approved plan/subscription state and numeric plan entitlements. `reserveAiUsage()` reads manually issued credit lots and per-user limits. There is no approved mapping from `ai.period_tokens` (or provider usage units) to credits, no automatic plan-period credit issuance, and no shared transaction proving that subscription eligibility and credit reservation are checked as one admission decision.

Do not infer that a positive credit balance means an active subscription, or that a published plan's token entitlement equals an amount of credits.

### P1 — Expired reservation replay can return a non-active reservation

The existing-reservation branch of `reserveAiUsage()` selects status but not `expires_at`. If the row remains `status='reserved'` after its TTL, a repeated call with the same operation ID returns that reservation as reusable even though the balance calculation excludes expired reservations (`expires_at > now()`). A caller could therefore receive a reservation receipt that no longer contributes to reserved balance.

Before provider integration, this must fail closed or follow an explicitly designed recovery/re-arm protocol. It must not silently report an expired reservation as a fresh active reserve.

### P1 — Unknown estimate is currently admitted with zero reserved credits

`estimatedCredits: null` is accepted, a reservation row is created with NULL estimate, and the tests explicitly assert this behavior. Such a row reserves no organization balance and contributes zero to personal/category reserved totals. This may be a valid observation mode, but it is not a hard pre-call budget reservation. The policy must be owner-approved: deny unknown estimates, use a conservative maximum, or explicitly authorize a bounded unreserved operation class.

### P1 — No demonstrated expiry reconciliation for the credit-lot runtime

The runtime exposes reserve, settle and release, but the reviewed module has no worker that reconciles expired reservations, distinguishes never-started operations from unknown provider outcomes, or emits a durable reconciliation decision. Expiry handling must not assume that a provider call did not happen.

### P1 — Identity and authority are caller-supplied to internal credit functions

The credit functions accept `tenantId` and `userId` as arguments. The runtime validates values and active Tenant state, but it does not resolve the authenticated request context itself. Any future route adapter must derive the actor and Tenant from the server-side authorization boundary, prove active membership, and never forward client-supplied scope IDs as authority. Credit issuance must remain behind an independently authorized owner/operator workflow.

### P2 — AI credit runtime tests are mocked unit tests, not PostgreSQL acceptance

`web/tests/saas-ai-credit-runtime.test.ts` mocks the storage driver and covers reservation accounting, personal limits, unknown estimates, settlement replay and expired lots. The reviewed test inventory does not include a dedicated real-PostgreSQL integration suite that exercises the credit runtime's concurrent reservations, DB constraints/triggers, settlement, expiry and unknown-commit recovery under the least-privilege application role.

The separate commercial-runtime PostgreSQL suite proves plan/subscription owner-approval behavior; the TC integration suite proves selected TC operations. Neither proves an end-to-end AI credit reserve → external provider → settle lifecycle.

## 6. Required architecture decision

Before implementation, select one canonical AI accounting authority:

**Option A — TC-native:** implement AI reserve/settle as dedicated Transaction Manager commands against `app.usage_reservations` and `app.ai_usage_ledger`, with TAC, TC fencing, RLS, idempotency, receipts and reconciliation. Retire or explicitly bridge the W-4 credit-lot ledger through a one-way migration/reconciliation design.

**Option B — W-4 credit ledger:** formally designate the `saas_ai_credit_*` schema as the canonical ledger, then specify its relationship to the TC identity/runtime boundary, subscription entitlement, operation receipts, RLS/least-privilege role, reconciliation and recovery. Do not leave it as a parallel ledger with different authority and lifecycle semantics.

CORE recommendation: do not build a third ledger. Prefer one canonical authority and a narrowly defined adapter. The choice must be reconciled with OAD-03 and the accepted TC v1.5.1 contract before provider routes are changed.

## 7. Acceptance gates before AI provider wiring

- OAD-03 is accepted as the architecture decision for subscription + metered AI, Tenant-level entitlement and token-period accounting. Remaining owner gates include OQ-03-1 (numeric tariff seed, blocks TC-0204), OAD-08 (final overage policy), OAD-10 (payment/invoice/refund lifecycle), and an explicit policy for unknown estimates and diagnostics.
- One canonical ledger and transaction authority is selected; no ambiguous dual-write.
- Entitlement and reservation are one fail-closed admission decision.
- Expired reservations and unknown provider/COMMIT outcomes have explicit recoverable states and a reconciliation worker.
- Tenant/user identity is server-derived and membership-checked at the boundary.
- Real PostgreSQL 16/17 tests cover concurrent reserve, idempotent retry, conflicting payload, expired reservation, unknown COMMIT, settlement/correction, negative balance/overage and cross-Tenant denial under the non-privileged runtime role.
- Every customer provider path is wired before any monetized AI feature is enabled; no direct provider bypass remains.
- No staging/production DDL, secrets, payment activation, deployment or customer cutover without separate authorization.

## 8. Current disposition

**TC foundation: partially implemented and integration-tested in disposable PostgreSQL.**  
**W-4 commercial entitlement lookup: implemented and separately PostgreSQL-tested.**  
**W-4 credit-lot reserve/settle: implemented against a separate W-3 store/schema, with mocked unit tests; not proven as TC-native or provider-wired.**  
**Monetized SaaS AI provider execution: BLOCKED.**

No route, schema, tariff, conversion, runtime gate, staging/production setting or customer provider behavior was changed in this review.


## 9. Remediation follow-up — expired reservation replay

A source-level fail-closed correction was committed after this review:

- `9aa0ac8dba25eba07863bcee4f42660dcbdcff74` — reject replay of a reservation whose `expires_at` is at or before the current time; require reconciliation rather than returning an expired reservation as reusable.
- `9c2a25aefec1d1c5adc28b8e3262f5f2ba4103e4` — include `expires_at` in the locked prior-reservation SELECT.
- `f52a4455276bac66eac0824dc8552c5166bf923a` and `081b509be215b915a4a0102550207e775c79763b` — add mocked unit coverage for active idempotent replay followed by expired replay denial.

The fix deliberately does not re-arm an expired operation or infer whether a provider call happened. Late confirmed provider results can still be settled through the existing reservation; a new provider execution under the same expired operation identity is denied pending reconciliation.

**Verification:** no GitHub Actions workflow run or commit status was returned for final code commit `081b509be215b915a4a0102550207e775c79763b` at the time of this update. The new source/test changes are therefore **CI PENDING / NOT VERIFIED**. The previously green onboarding and general CI results apply to their earlier code commit, not this reservation fix.


## 10. CI status refresh

GitHub Actions has now created runs for the reservation-fix code commit `081b509be215b915a4a0102550207e775c79763b`:

- W-4 TC/TX PostgreSQL acceptance: run `51734762887` — PG16 and PG17 jobs queued.
- General CI: run `51734762779` — both jobs queued.
- Related migration, drift and W-2 security workflows were also created and were queued at the last poll.

No PASS/FAIL conclusion is available yet. These runs target code commit `081b509`; the current PR head may advance with subsequent documentation-only commits. Do not treat the new reservation fix as accepted until the relevant test jobs and general CI finish successfully on that code commit.


## 11. Final reservation-fix verification — 2026-12-25

The expired-reservation replay correction and its test mock alignment are now verified by GitHub Actions.

- Runtime correction: existing idempotent reservation lookup locks and reads `expires_at`; an expired reservation is denied for new execution pending reconciliation. The implementation does not re-arm an expired reservation or infer provider outcome.
- Regression coverage: active same-operation replay returns the original reservation; replay after expiry is rejected.
- Test mock correction: `web/tests/saas-ai-credit-runtime.test.ts` now matches the locked prior-reservation query including the expiry-aware selector. The previous failure was a stale SQL matcher in the mocked driver, which returned no prior row and caused the test to observe a newly generated reservation ID.
- Final code/test commit: `2142f4854c11029880a5e4e4fa1e00cc07f41698`.
- W-4 TC/TX PostgreSQL acceptance, PG16/PG17: workflow run `51735831954` — success.
- General CI: workflow run `51735831999` — success.
- W-4 PG push-triggered run `51735827031` — success.
- Related W-0.1 migrations, Transaction Core security drift-check, W-2 provisioning/TAC acceptance and OFQ-1 contract workflows for the same PR head also completed successfully. UI audit was skipped by design and is not UI acceptance evidence.

The earlier sections 9–10 record the state at their respective update times; this section is the authoritative final verification for the reservation fix. The test mock adjustment changes tests only and does not change runtime accounting semantics.

**Remaining disposition is unchanged:** monetized SaaS AI provider execution remains BLOCKED pending OAD-03, selection of one canonical accounting authority, approved TC/runtime prerequisites, reconciliation design and provider-path integration. Passing CI does not authorize tariff policy, customer billing, route activation or shared-environment changes.


## 12. W-4 AI credit runtime PostgreSQL acceptance — 2026-12-25

The dedicated disposable-PostgreSQL acceptance suite for the W-4 credit-lot runtime is now implemented and passed on the current code head.

- Test: `web/tests/saas-ai-credit-runtime-postgres.integration.test.ts`; invoked by `.github/workflows/w4-txcore-postgres.yml` against disposable PostgreSQL only.
- Coverage includes idempotent credit-lot issue, concurrent reservations without tenant-balance overdraw, active reservation replay, settlement and settlement replay, conflicting settlement rejection, release/replay, expired reservation replay denial, immutable ledger constraints and exactly-once consume evidence.
- The first run exposed PostgreSQL SQLSTATE `0A000`: PostgreSQL does not permit `FOR UPDATE` on the grouped/aggregated credit-lot query in `settleAiUsage()`.
- Fix: commit `df26971c0e776ce77bb9104ecd3801a9a10992fb` removed the invalid `FOR UPDATE OF l` clause. The transaction already locks the Tenant row, which serializes the credit writer paths that take that same Tenant lock; this is the intended concurrency boundary and must remain true for every writer.
- Verification: workflow `51739692142` — PG16 and PG17 jobs both SUCCESS; the dedicated step “Execute W-4.12 AI credit runtime acceptance against disposable PostgreSQL” completed successfully in both jobs.
- On the same commit, general CI `51739692189`, W-0.1 migrations `51739692299`, Transaction Core security drift-check `51739692230`, W-2 provisioning/TAC workflows and related OFQ-1 contract workflows completed successfully. UI audit `51739692129` was skipped by design and is not UI acceptance evidence.

**Updated disposition:** the W-4 credit-lot runtime now has dedicated real-PostgreSQL 16/17 acceptance for the covered invariants. This narrows the prior mocked-unit-only test gap; it does not prove end-to-end provider reserve → external call → settle, TC-native execution, unknown provider outcome reconciliation, subscription-entitlement coupling, or production readiness. Monetized AI provider execution remains BLOCKED pending the unresolved owner gates OQ-03-1/OAD-08/OAD-10, explicit unknown-estimate/diagnostic policy, and selection of one canonical accounting authority plus the remaining runtime/reconciliation/provider-path gates. No tariff, conversion, provider route, staging/production configuration or customer behavior was changed.


## 13. OAD-03 status clarification — 2026-12-25

OAD-03 itself is already accepted by the owner (merge PR #63, 2026-12-16). It establishes the architecture: Tenant-level subscription, versioned plan catalog, entitlement checks, period-token accounting, append-only usage ledger/reservations, and subscription + metered AI. Do not describe OAD-03 as wholly pending.

The remaining blockers are narrower and explicitly listed in OAD-03 §16–17: OQ-03-1 numeric tariff/entitlement seed is the blocking prerequisite for TC-0204; OAD-08 owns final overage policy; OAD-10 owns payment activation, invoice schedule and canceled/refund rules. Legal/payment jurisdiction details and several product questions remain open for their stated later gates. The separate decision of which existing runtime ledger is canonical for provider execution is also not made merely by accepting OAD-03; it requires an explicit architecture decision reconciled with the TC contract.

Accordingly, the PG16/PG17 result validates the covered W-4 credit-lot mechanics, but it does not authorize choosing financial values, enabling overage/payment, or switching provider routes.
