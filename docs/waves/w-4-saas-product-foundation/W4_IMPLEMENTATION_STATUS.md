# W-4 — SaaS Product Foundation implementation status

**Branch:** `saas/w4-product-foundation`  
**PR:** [#127](https://github.com/avsuglobov/Var3-Qwen/pull/127)  
**Status:** implementation in progress; not production-ready; not approved for merge.

## Scope delivered in this branch so far

### W-4.2 — Tenant-scoped Workspace provisioning slice
- `POST /api/workspaces` accepts only a Workspace name; Tenant identity is taken from the authenticated Tenant request context.
- The service rechecks active Tenant Admin membership under row lock.
- Workspace, initial Workspace Admin membership, approved mapping, and control-plane audit are written in one PostgreSQL transaction.
- The shared compatibility Workspace is not used.
- This is a narrow provisioning slice. It is not a substitute for entitlement checks or the Transaction Manager.

### W-4.3 — Versioned entitlement contract
- Added a pure evaluator for published plan-version snapshots and active subscription periods.
- Missing subscription, non-published version, invalid period, missing entitlement, malformed entitlement, and exhausted quota all fail closed.
- The evaluator does not infer a plan from legacy `workspaces.plan` and does not invent a default `free` subscription.
- Plan version and subscription transition contracts are explicit; published plan versions are immutable.

### W-4.4 — Billing and AI usage contract
- Added typed reservation/ledger/payment-operation contracts.
- Added deterministic quota arithmetic and reservation state-transition validation.
- No direct ledger writes, payment activation, provider webhook application, or AI provider call has been wired by this contract-only slice.

## Mandatory integration gates before operational use

1. **Tenant Authorization / TAC + Transaction Manager:** the W-3.1 PostgreSQL Tenant guard remains the current application authorization boundary. A production-grade TAC permit/fencing/Transaction Manager adapter is not yet wired to these SaaS operations. Do not claim TAC/TM acceptance from the existing guard.
2. **Transactional Core schema:** TC-0201…TC-0205 and the operational billing/usage tables are not part of the legacy `web/lib/server/storage/pg-migrations.ts` schema. The TC-0101…TC-0108 artifacts under `infra/txcore` are a separate `app` schema contract and are not proof that those tables exist in the application's active database. No migration or DDL was run by this work.
3. **Plan catalog values:** OAD-03 marks the numeric v1 seed values as a working proposal; OQ-03-1 remains owner decision. The code intentionally does not seed or publish speculative limits/prices.
4. **Commercial activation:** OAD-08/OAD-10 and legal/payment owner approvals remain gates. No live payment provider is activated.
5. **AI usage:** reserve/settle, advisory quota lock, append-only ledger, webhook inbox/outbox, reconciliation and fencing must be implemented through the accepted Transaction Manager path before the AI gateway is switched from its legacy local usage mechanism.
6. **Acceptance:** no tests were run after the latest implementation commits by instruction. PG16/PG17 runtime integration, recovery, cross-Tenant negative cases and end-to-end subscription/payment/AI usage acceptance remain pending.

## Safety and non-claims
- No UI/design changes.
- No staging/production credentials, DDL, migrations, deployment, enrollment or cutover.
- No real payment activation.
- Critical OFQ-1 execution remains disabled.
- This document does not certify production rollout readiness.

## Next implementation dependency
Complete and accept the application-facing TC/TAC/Transaction Manager adapter and schema provisioning plan, then wire the entitlement evaluator and billing/AI usage contracts to that single transactional boundary. Owner approval is required for OAD-03 catalog values and OAD-08/OAD-10 commercial rules before publishing paid plans or activating payments.
