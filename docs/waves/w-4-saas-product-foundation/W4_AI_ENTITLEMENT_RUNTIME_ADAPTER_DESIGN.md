# W-4 — SaaS AI entitlement runtime adapter design

**Date:** 2026-12-25  
**Branch:** `saas/w4-product-foundation`  
**Status:** DESIGN ONLY — no runtime wiring, policy activation, or route behavior change  
**Related:** `W4_LEGACY_AI_ENTITLEMENT_BOUNDARY_REVIEW.md`, `W4_EXTERNAL_APPROVAL_REQUEST_PACK.md`

## 1. Verified acceptance update

The authenticated HTTP onboarding integration test added in commit `4b796703121c2c6b6ceba14cda2b22f05fb20d8c` has now passed in the dedicated PostgreSQL acceptance workflow:

- Workflow run: `51732357211`.
- PostgreSQL 16 job `159924104726`: success.
- PostgreSQL 17 job `159924104333`: success.
- Both jobs completed the Greenfield Tenant lifecycle integration step and the remaining W-4 acceptance steps.
- General `CI` run `51732364090` on the same code commit: success.
- UI audit was skipped by design; this is not a UI acceptance claim.

PR #127 remains open, Draft, unmerged. This workflow ran on code commit `4b796703121c2c6b6ceba14cda2b22f05fb20d8c`; the documentation HEAD at the time of this design is `a56b2d6571a4e9d948c9db3430a7e5fee050adc8`. The docs-only changes do not change the tested application code.

## 2. Problem statement

The current Tenant API guard establishes authenticated Tenant/Workspace access; it does not establish a published SaaS plan, active subscription, or available AI credits. The pure evaluator in `web/lib/server/saas/entitlements.ts` has no durable subscription/usage loader wired into provider execution.

Provider execution paths are heterogeneous:

| Path | Current provider boundary | Monetization gap |
|---|---|---|
| AI reply | `aiReply → runGateway → tariffEnforced` | Legacy Workspace plan/local JSON quota, not SaaS subscription entitlement |
| Document summary | `aiReply → runGateway` | Same legacy-only quota boundary |
| Mail AI | `mailAi → provider.complete` | Direct provider path; bypasses gateway quota and raw SaaS usage recorder |
| Telegram AI | `tgAi → provider.complete` | Direct provider path; bypasses gateway quota and raw SaaS usage recorder |
| STT | `provider.transcribe` | Direct call; raw usage recorded after execution only |
| Provider connectivity check | `provider.complete("ping")` | Diagnostic operation; may incur cost but is not customer consumption |

The raw usage recorder persists tenant-attributed observations with `creditConversion: "not_configured"`. It does not reserve or debit credits. The legacy `workspaces.plan` field and local JSON counters must not be interpreted as SaaS subscription state.

## 3. Target architecture

All customer-billable provider calls must enter one server-owned metering boundary. Routes may retain their existing request/response contracts, but must not invoke a provider until the boundary returns a valid reservation.

Logical sequence:

1. **Resolve identity and scope.** Derive tenant, user, workspace and effective role from the verified server-side request context. Never accept these identifiers or entitlement decisions from the client.
2. **Load authoritative commercial state.** Read the Tenant's active subscription and exact published plan-version snapshot, including effective period and version identity. Missing, stale, unpublished, inactive, malformed or ambiguous state denies execution.
3. **Evaluate policy.** Call the pure entitlement evaluator using an owner-approved entitlement key, unit, limit and policy version. Do not synthesize a free plan, allowance, conversion rate or default.
4. **Reserve atomically.** Through the approved Transaction Manager adapter, reserve the maximum policy-defined charge for this operation under a stable idempotency key. The reserve must serialize concurrent requests sufficiently to prevent overspending.
5. **Invoke provider.** Only after reservation success. Provider selection, fallback attempts and retries must remain linked to the same logical operation and have explicit per-attempt evidence.
6. **Settle or preserve uncertainty.** Settle confirmed usage against the reservation. On timeout, lost response, process interruption or unknown provider outcome, retain a conservative unresolved reservation/state for reconciliation; do not silently release it or mark usage zero.
7. **Audit.** Persist a durable operation record and audit/outbox evidence for authorization, reservation, provider outcome and settlement/reconciliation. Raw provider telemetry remains useful evidence but is not the accounting ledger.

The adapter must fail closed if the durable store, TC identity bridge, TAC permit, Transaction Manager, subscription snapshot, plan publication, reservation or required audit write is unavailable.

## 4. Proposed internal boundary (not an approved API contract)

A future server-only interface may be shaped as:

- `executeMeteredAi(input, providerOperation)`
- `input`: server-derived request context, operation category, requested resource/unit, stable operation/idempotency key, and policy-selected entitlement key.
- `providerOperation`: callback that performs the provider call and returns provider identity, model, normalized usage and outcome evidence.
- result: provider result plus operation receipt; no client-supplied tenant, user, workspace, plan, limit, credit balance or price.

This is a conceptual boundary, not a finalized TypeScript signature. Exact DTOs, error codes, persistence schema, transaction calls and route contracts must be specified contract-first after OAD-03 and runtime prerequisites are approved.

## 5. Accounting and failure invariants

- One logical user action has one stable operation identity; duplicate retries cannot create duplicate reservations or settlements.
- Provider fallback attempts are not silently counted as independent customer requests. Their actual provider usage/cost evidence must still be captured.
- Token, character and request units are distinct. STT character counts cannot be converted into AI credits without an explicit approved conversion policy.
- Provider-reported usage is validated; malformed or missing usage does not become a fabricated zero-cost success.
- Confirmed usage is settled exactly once. Unknown outcomes remain explicitly unresolved and are eligible for reconciliation.
- A failed settlement must not erase the reservation or make the operation appear free.
- Tenant and Workspace scope is revalidated server-side; cross-tenant access and cache contamination are denied.
- Legacy Workspace quota may remain as a temporary compatibility guard, but it is not the SaaS commercial ledger and must not be double-counted as such.
- Diagnostic provider checks are excluded from customer consumption only under a separately approved bounded operational policy; otherwise they need an explicit budget and audit rule.

## 6. Route migration plan

Implementation should be staged only after commercial and runtime gates are satisfied:

1. Build and test the durable entitlement repository and immutable plan/subscription snapshot loader.
2. Build the reserve/settle adapter against the approved Transaction Manager/TAC path; include idempotency, fencing, rollback and unknown-COMMIT recovery.
3. Implement a shared metered provider boundary and unit tests for confirmed, rejected, duplicate, concurrent and unknown outcomes.
4. Migrate AI reply and document summary, preserving their public request/response contracts.
5. Migrate Mail and Telegram direct provider paths.
6. Migrate STT with its own explicitly approved metering unit/conversion.
7. Define a separate diagnostic policy for `/api/ai/check`.
8. Add route-level integration tests proving that no provider invocation occurs on missing subscription, unpublished plan, exhausted quota, failed reservation, stale identity mapping or unavailable TM.
9. Only then consider a separately authorized rollout.

Do not partially protect only the gateway routes while leaving Mail, Telegram or STT as direct unmetered provider paths.

## 7. Required external gates

The following are prerequisites, not implementation details that CORE may invent:

- **OAD-03:** architecture decision already accepted by the owner (PR #63). Remaining commercial gates are OQ-03-1 (numeric tariff/entitlement seed before TC-0204), OAD-08 (final overage policy), OAD-10 (payment activation/invoicing/refund lifecycle), plus explicit unknown-estimate and diagnostics policy.
- **A-08/A-09:** environment-specific approval for TC-W4-001 and required schema/RLS/role controls before shared-environment execution.
- **A-10:** controlled runtime provisioning evidence for least-privilege role, isolated connection secret, TAC key lifecycle and successful non-secret runtime gate.
- **A-11/A-12:** route selection and rollout-stage authorization where applicable.
- Approved TC-0202/0203 identity and membership data; UUID shape alone is not proof of durable identity mapping.
- Approved backup, restore, rollback and operational ownership evidence before any shared-environment change.

The current external approval request pack records A-01..A-12 as BLOCKED / NOT RECEIVED. No such approval is inferred from passing CI.

## 8. Acceptance criteria for the future implementation

- Every customer-billable provider path uses the same durable preflight/reserve/settle boundary.
- Missing or invalid commercial state denies before provider invocation.
- Concurrent requests cannot exceed the approved limit through a check-then-call race.
- Retries and duplicate submissions are idempotent.
- Unknown provider/commit outcomes remain recoverable and auditable.
- Usage units and conversion are explicit and versioned.
- Tenant isolation is verified at the durable repository and transaction layers.
- PG16/PG17 tests cover both positive and negative paths under the non-privileged runtime role.
- No production/staging DDL, credentials, migrations, payments, customer enrollment, deployment or cutover occur without separate explicit authorization.

## 9. Current disposition

**Design complete; implementation blocked.** No tariff values, free allowance, AI credit conversion, or diagnostic budget have been invented. No AI route behavior was changed. Do not enable monetized SaaS AI until the remaining OQ-03-1/OAD-08/OAD-10 gates and the owner-approved durable runtime adapter are in place.

PR #127 must remain Draft and unmerged. No changes to `main`.


## 10. Implementation inventory clarification — 2026-12-25

A follow-up review found additional W-4 runtime components that must be distinguished from the target TC-native adapter:

- `commercial-runtime.ts` provides durable owner-approved plan publication, subscription activation and `evaluateTenantEntitlement()`. It is not wired into every AI provider path.
- `ai-credit-runtime.ts` provides transactional reserve/settle over W-4's separate `saas_ai_credit_*` credit-lot tables through the legacy W-3 PostgreSQL store. It is not the TC `app.usage_reservations` / `app.ai_usage_ledger` implementation and does not use `executeCommand()` / TAC.
- The inspected AI reply, Mail, Telegram and STT provider paths do not call the credit reserve/settle functions. They remain outside the durable reserve-before-provider boundary.
- The credit runtime does not itself enforce the published subscription entitlement; credit balance and subscription eligibility remain separate authorities. The expired-reservation replay defect has since been corrected and verified (see the Transaction Core / AI credit boundary review, section 11). The `estimatedCredits: null` behavior remains intentionally unchanged pending the signed OAD-03 policy decision.

The detailed source-level findings, test evidence, risks and canonical-ledger decision are recorded in `W4_TRANSACTION_CORE_AND_AI_CREDIT_RUNTIME_BOUNDARY_REVIEW.md`.

**Correction to interpretation:** a W-4 AI credit reserve/settle implementation exists; the blocker is not absence of all reservation code. The blocker is the lack of one canonical, owner-approved, TC-integrated and provider-wired metering authority. No provider route behavior or commercial policy was changed.


## 11. Verification update — 2026-12-25

- The expired-reservation replay fix and active-replay regression coverage passed W-4 PostgreSQL acceptance on PG16/PG17 (run `51735831954`) and general CI (run `51735831999`) for code/test commit `2142f4854c11029880a5e4e4fa1e00cc07f41698`.
- The mock selector in `web/tests/saas-ai-credit-runtime.test.ts` was corrected to match the expiry-aware locked reservation lookup. This was a test-fixture mismatch, not a reason to weaken the runtime guard.
- This verification does **not** close the separate real-PostgreSQL coverage gap for the W-4 credit-lot runtime. The current `saas-ai-credit-runtime.test.ts` remains a mocked-driver unit suite; TC PostgreSQL acceptance tests a different ledger/runtime.
- `estimatedCredits: null` remains admitted by current code and reserves zero credits. Do not change this behavior until OAD-03 defines the approved policy (deny, conservative maximum, or a bounded unreserved operation class).

**Current gate:** monetized AI provider integration remains blocked. No provider route, conversion policy, tariff, credit issuance workflow or shared-environment runtime was changed by this verification.


## 12. W-4 credit runtime PostgreSQL acceptance — 2026-12-25

The W-4 credit-lot runtime now has a dedicated real-PostgreSQL acceptance suite, executed in the disposable PG16/PG17 workflow.

- Integration test: `web/tests/saas-ai-credit-runtime-postgres.integration.test.ts`, wired into `.github/workflows/w4-txcore-postgres.yml`.
- It exercises idempotent lot issuance, concurrent reservations, active replay, settlement/replay, conflicting settlement, release/replay, expiry denial, immutable ledger constraints and exactly-once consume evidence.
- The first execution found an invalid PostgreSQL row-lock clause on an aggregate query in `settleAiUsage()`. Commit `df26971c0e776ce77bb9104ecd3801a9a10992fb` removed `FOR UPDATE OF l`; Tenant-row locking in the transaction remains the per-Tenant serialization boundary for the credit writer paths.
- Workflow `51739692142`: both PostgreSQL 16 and PostgreSQL 17 jobs passed, including the dedicated W-4.12 AI credit runtime acceptance step.
- General CI `51739692189` and related migration, Transaction Core drift, W-2 provisioning/TAC and OFQ-1 contract workflows passed on the same head. UI audit was skipped by design.

This closes the narrow real-PostgreSQL test gap for the covered W-4 credit-runtime invariants. It does not establish TC-native accounting, provider-path integration, subscription entitlement enforcement at each provider boundary, unknown-outcome reconciliation, or production readiness. The `estimatedCredits: null` behavior remains unchanged pending the unresolved OQ-03-1/OAD-08/OAD-10 gates and explicit unknown-estimate policy. Monetized AI provider integration remains blocked until the owner-approved canonical accounting authority and remaining gates are satisfied. No tariff, conversion policy, provider route or shared-environment configuration was changed.


## 13. OAD-03 status and remaining owner gates — 2026-12-25

OAD-03 is an accepted architecture decision (merge PR #63, 2026-12-16), not a pending decision. It selects subscription + metered AI and establishes Tenant-level entitlement, versioned plan catalog, period-token accounting, append-only usage ledger/reservations and the prepay payment architecture.

Its §17 keeps OQ-03-1 (numeric plan/entitlement seed) open and explicitly blocking TC-0204. OAD-08 finalizes overage policy; OAD-10 finalizes payment activation, invoicing and canceled/refund lifecycle. These are distinct from the separate unresolved runtime architecture decision about the canonical provider accounting ledger. Do not invent prices, credit/token conversion, unknown-estimate treatment or diagnostics budgets from the accepted architecture alone.

The PG16/PG17 acceptance recorded above proves only the W-4 credit-lot runtime invariants in its disposable test environment. It does not certify provider-path integration, TC-native accounting, commercial activation or production readiness.
