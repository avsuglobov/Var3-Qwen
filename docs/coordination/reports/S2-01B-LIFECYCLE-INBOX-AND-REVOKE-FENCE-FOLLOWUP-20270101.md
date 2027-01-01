# CORE lifecycle inbox and revoke-fence follow-up — 2027-01-01

## Status

**IN PROGRESS — implementation committed; exact-SHA CI and CORE E2E are queued.**

Working branch: `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`  
Current HEAD: `ce7458caad4ed3d0bd682903d3cc171f1517dcfd`

## Previous baseline verification

The bootstrap-boundary change at `86f421c25f8f3267b518f59376e2745fab6189af` was subsequently verified:
- CI #53095601222 — 16/16 jobs SUCCESS.
- CORE hosted E2E #53095601245 — 11/11 jobs SUCCESS.

These runs validate the bootstrap change, not the new inbox/fence implementation below.

## Changes in this follow-up

- `e5463ca6d3071011d34d4f41c71b2453c621b560` — add `consumeTenantLifecycleEvent` in `web/lib/server/tenant-control-plane.ts`.
  - Receipt identity is scoped by consumer and stable event ID.
  - Canonical JSON payload SHA-256 makes object-key order irrelevant.
  - A duplicate with identical event type, Tenant and payload returns replayed without running the handler.
  - Reusing an identity with different content fails closed.
  - Inbox claim, handler DB effects and completion receipt share one PostgreSQL transaction; handler failure rolls back the claim.
  - External side effects must be represented by an Outbox row inside the handler transaction.
- `8806f248c81279d888e5ed4d3240026968f066ed` and `a08cdd5e9f3cbf25f8ba3cf4460f80b42e70a846` — add durable `saas_tenant_lifecycle_inbox` schema and advance schema version to 10.
- `701226838318ed0bc529ca5821c0044525bed294` and `1ba79d82f9993dc7d5ddfba97e914f928cc03eca` — add PostgreSQL integration coverage for same-event replay, payload conflict, rollback and concurrent duplicate delivery.
- `f03897345cf797ed23b0068eb2912b674de07162` — add `withTenantSideEffectFence`, which holds PostgreSQL `FOR SHARE` locks on the Tenant and Workspace mapping until the protected callback completes.
- `441aa14b775d45a4195041fa56796f0cd348fb1c` — route durable Outbox dispatch through the shared transaction-scoped fence.
- `ce7458caad4ed3d0bd682903d3cc171f1517dcfd` — add a PostgreSQL negative race test: while the protected callback is in flight, a competing `FOR UPDATE NOWAIT` on the mapping must fail with lock-not-available; after callback completion, revocation can proceed.

## Exact-SHA validation

For HEAD `ce7458caad4ed3d0bd682903d3cc171f1517dcfd`:
- CI #53098587726 — QUEUED (16 jobs at last inspection).
- CORE hosted E2E #53098587626 — PENDING (job list not yet available at last inspection).

Do not treat queued or pending jobs as a pass. Recheck all jobs against this exact SHA before marking TESTED.

## Important limits / remaining work

1. The inbox is a reusable transactional consumer primitive, **not yet a claim that every lifecycle producer and consumer has been migrated**. Each producer must derive and preserve a stable event ID across redelivery; each consumer must use this primitive and write DB effects/Outbox rows in the same transaction. Inventory and migrate concrete lifecycle paths next.
2. The transaction fence currently protects the durable Outbox dispatch path and has a dedicated lock-contention test. It does **not** yet protect every request/service operation already in flight when membership or Tenant access is revoked. Migrate each sensitive DB side effect to the fence and add per-operation race tests.
3. Holding a row-share fence across a bounded Outbox HTTP call deliberately serializes revoke against that delivery; outbound request timeout is 10 seconds. This is not a universal zero-window guarantee for other code paths.
4. The shared physical transaction domain, TC deny-fence topology and external/manual writers remain unverified.

## Risk and admission

R1–R4 and AUDIT-008/009 remain open pending complete evidence. Customer-data admission remains **NO-GO**. No production DDL/deployment, customer data, payment operation, secrets change, merge, PR or main-branch change was performed.
