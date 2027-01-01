# SECURITY — durable event delivery: worker trust-boundary blocker

**Date:** 2027-01-01  
**Status:** BLOCKED (TECHNICAL / OWNER DECISION REQUIRED FOR ADDITIONAL TRUST BOUNDARY)  
**Work branch:** `security/ASYNC-TENANT-ISOLATION-20270101`  
**Initial work HEAD:** `8b1844454a644ab8010fcfac2d08df5282dbcefe`  
**Current work HEAD:** `8b1844454a644ab8010fcfac2d08df5282dbcefe`  
**Code changes in this stage:** none; no safe implementation could be completed within the approved OAD-05 scope.

## Owner decision recorded

The owner approved OAD-05 option 1 on 2027-01-01: restricted `app.system_op='1'` context, with a separate RLS policy and mandatory negative tests proving that system context cannot access Tenant-owned client rows. This approval is limited to the null-Tenant system-operation surface described by OAD-05 / TC-0302. It is not approval for global reads or writes to Tenant-owned `transactional_outbox`, `transactional_inbox`, or business tables.

## Architecture verified

- `app.transactional_outbox` and `app.transactional_inbox` are Tenant-owned: both have `tenant_id NOT NULL`; outbox also pins `workspace_id` and `created_in_operation` to the same Tenant.
- Existing TC runtime uses a dedicated least-privilege `aiws_app` pool and signed, backend-pid-bound Trusted Actor Context (TAC). `web/lib/server/tx/context.ts` currently models only a verified user principal; `executeCommand()` requires a Workspace-scoped user context.
- Existing worker design specifies `FOR UPDATE SKIP LOCKED`, lease-based claims, unique `claim_token`, conditional ACK, exponential retry/backoff, dead-letter after max attempts, and at-least-once delivery with idempotent receivers.
- OAD-05 option 1 grants a narrow policy for `app.operations` rows where `tenant_id IS NULL`. It does not create a worker identity, tenant enumeration capability, or authorization to claim Tenant-owned outbox rows.
- The legacy `web/lib/server/events/bus.ts` remains fire-and-forget for SMTP/webhooks/workflow rules. It is not transactionally connected to the TC outbox. Retrofitting enqueue-after-commit would still lose events and would not satisfy the transactional-outbox guarantee.

## Findings

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| EVT-WORKER-IDENTITY-01 | HIGH | No approved non-user worker principal or tenant-scoped service identity exists in the current TC runtime contract. | BLOCKS production worker activation. |
| EVT-CROSS-TENANT-CLAIM-02 | HIGH | OAD-05 `app.system_op` is scoped to null-Tenant system operations and cannot authorize claims against Tenant-owned outbox/inbox rows. | Do not widen RLS or add broad grants. |
| EVT-LEGACY-WIRING-03 | HIGH | Legacy producers are not writing event intents in the same TX-2 as domain changes; existing fire-and-forget dispatch cannot be represented as durable delivery. | Migrate bounded domain writers only after a TC-native transactional boundary is selected. |

## Safety properties required before implementation can be called complete

1. Establish a trusted worker identity model. Acceptable candidates for a separate design decision: a per-Tenant service actor with a durable, revocable Tenant membership and TAC; or a narrowly scoped SECURITY DEFINER claim/ACK API with explicit tenant-bound authorization, audited invocation, and independent negative RLS tests. Neither is silently inferred from OAD-05.
2. Keep every claim and ACK bound to one Tenant and, where applicable, Workspace; no worker query may return another Tenant's payload.
3. Claim atomically with `FOR UPDATE SKIP LOCKED`; generate a fresh random claim token; lease expiry permits re-claim; stale token ACK must affect zero rows.
4. Perform external effects outside the database transaction; ACK only with the current token. Crash after external effect and before ACK is at-least-once and requires receiver idempotency keyed by stable event UUID.
5. Retry with bounded exponential backoff; transition to dead-letter at `max_attempts`; preserve bounded error codes without leaking payloads/secrets.
6. Write outbox rows in the same TX-2 as the business mutation, audit and receipt. Do not enqueue after a legacy write has already committed.
7. Add PG16/PG17 integration tests for parallel claim, duplicate delivery, crash-before-ACK/restart, lease expiry/reclaim, stale-token fencing, max-attempt dead-letter, tenant isolation, and system-context denial of all Tenant-owned rows.

## Tests and CI evidence

No new worker code or migrations were applied in this stage, therefore no worker tests are claimed.

The previous SECURITY work branch HEAD `8b1844454a644ab8010fcfac2d08df5282dbcefe` has the following exact-SHA PR workflows completed successfully:
- [CI #53098326848](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326848)
- [CORE hosted E2E #53098326832](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326832)
- [W-4 TC/TX PostgreSQL acceptance PG16/PG17 #53098326912](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326912)
- [W-0.1 migrations PG16/PG17 #53098326839](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326839)
- [UI audit #53098326834](https://github.com/avsuglobov/Var3-Qwen/actions/runs/53098326834)

These are parent-stage regressions, not evidence that durable delivery has been implemented or accepted.

## Changed files / commits

- No files changed on the SECURITY work branch.
- This report and the OAD-05 decision/status addenda are recorded on the Coordination branch only.
- No changes to `main`, production databases, secrets, customer data, or payment systems.
- PR #180 remains open and unmerged.

## Next action

Owner-approved OAD-05 option 1 can proceed as its own TC-0302 migration with explicit null-Tenant-only RLS policy and negative tests. Durable delivery remains blocked until a separate worker-principal/tenant-authorization design is approved and implemented; then implement the worker and wire only bounded TC-native producers atomically. Do not claim exactly-once external effects.
