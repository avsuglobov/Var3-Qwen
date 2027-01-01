# CORE — in-flight operation and membership revocation fence

**Date:** 2027-01-01  
**Assigned branch:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230`  
**Exact CORE HEAD:** `d6dfaa68b6ba39eccb0b43ddc398e51059a227e8`  
**Status:** IN PROGRESS — exact-SHA CI and hosted E2E are running.

## Finding

The Tenant side-effect fence already serialized an in-flight worker operation with Tenant suspension and Workspace mapping revocation. It did not revalidate a human request's Tenant membership or Workspace membership under lock. A request could therefore pass an earlier route guard, race a membership revoke, and continue a protected operation if a caller used the fence.

## Change

- `69d359a74f721276a365d5ec05a2164e7eea48de`: `withTenantSideEffectFence` now verifies the active ALS Workspace/Tenant identity and, for human contexts, locks and revalidates the active Tenant membership and (for ordinary members) Workspace membership with `FOR SHARE` for the protected transaction.
- Lock order is Tenant → Tenant membership → Workspace membership → Tenant/Workspace mapping. This matches the control-plane Tenant-before-membership revocation order.
- `04d04efc0e3ed7be792255a725156cd1b6ab0b14`: added PostgreSQL integration coverage proving a membership revocation waits for the in-flight operation and subsequent work is denied.
- The first exact-SHA run exposed a test-only assertion mistake: the `.then()` callback intentionally returns `undefined`; corrected in `d6dfaa68b6ba39eccb0b43ddc398e51059a227e8` to assert the actual completion contract. The original lock/revocation assertions had already passed.
- Worker/service contexts with no human `userId` retain their separate service authorization path. No RLS, production schema, deployment, or customer data was changed.

## Test evidence

- Previous exact SHA `d35145f1d42106c3d41c20b32a11465d913e1850`: CI #53102606759 **SUCCESS**, CORE hosted E2E #53102606777 **SUCCESS, 11/11 jobs**.
- Current exact SHA `d6dfaa68b6ba39eccb0b43ddc398e51059a227e8`:
  - CI #53103974590 — queued/running; no failures reported at last poll.
  - CORE hosted E2E #53103974645 — pending job materialization at last poll.
- The superseded run on `04d04ef` had one test-only assertion failure in the new regression; this was corrected in the new SHA. No PASS is claimed until both current-SHA workflows complete.

## Remaining scope

- Verify all human protected-operation call sites actually use the transactional fence; a route-level point-in-time check alone is not a substitute.
- Review worker pollers that currently call `assertTenantSideEffectAllowed` before asynchronous work; identify which effects need durable outbox conversion or a bounded transaction fence.
- W-3/TC topology, R1–R4, AUDIT-008/009 and customer-data admission remain open / NO-GO.


## Follow-up audit — background handlers and external effects

The subsequent source audit and first fix are recorded in [CORE background handlers and external-effects audit](S2-01B-CORE-BACKGROUND-EFFECTS-AUDIT-20270101.md). CORE HEAD is now `fe9941efce223d3061ca45c57a30464509e0227d`: calendar/Telegram per-Workspace scheduler throttling is fixed with regression tests. Broader inbound mutation, SMTP and workflow transaction boundaries remain open; exact-SHA CI #53104392671 was queued, so no new test PASS is claimed.
