# W-4 — TC entitlement outbox and projection disposable-PG acceptance plan

**Date:** 2026-12-25  
**Branch:** `saas/w4-product-foundation`  
**Status:** Test design only; no implementation, migration or production enablement.

Related contract: `W4_TC_AI_ENTITLEMENT_PROJECTION_CONTRACT.md`.

## 1. Acceptance objective

Prove that a commercial subscription state transition can be delivered at-least-once to TC as a durable, ordered, authenticated event; that TC applies it exactly once to a Tenant-scoped entitlement projection; and that reservation admission fails closed when the projection is stale, revoked, conflicted or unavailable.

All tests use synthetic Tenant, subscription, plan and actor identifiers in disposable PostgreSQL 16 and 17 instances. No external provider, real customer, payment, money, credit conversion or production/staging database is involved.

This suite is not a substitute for provider-attempt or unknown-outcome acceptance. It does not enable any provider route.

## 2. Test topology

The eventual acceptance harness must exercise two logical trust domains:
- **Commercial source:** authoritative subscription and plan-version state, owner-approval evidence, audit record, event sequence and transactional outbox.
- **TC consumer:** authenticated event intake, event inbox/deduplication, entitlement projection, consumer checkpoint, audit/outbox and reserve-time authorization.

The domains may share a disposable PostgreSQL server for test convenience, but tests must use separate database roles/connection pools and enforce the same trust boundary as the deployed topology. A shared physical server must not be interpreted as permission for cross-domain direct table writes.

The tests must not use production migrations against shared infrastructure. Any test-only DDL is created only inside the disposable test cluster and removed with that cluster.

## 3. Fixed operational acceptance thresholds

| Requirement | Acceptance |
|---|---|
| Revocation propagation | TC committed revocation no later than 60 seconds after source commit |
| Positive projection freshness | Authenticated source confirmation age never exceeds 60 seconds |
| Delivery semantics | At-least-once; durable retry until TC commit acknowledgment |
| Unknown, gap, conflict, stale or expired state | Fail-closed for new reservations |
| Emergency revocation | Separate authenticated deny-only path; cannot grant or extend access |

Tests use a controllable clock. Boundary assertions must include 59,999 ms, exactly 60,000 ms and 60,001 ms. At 60,000 ms the implementation must follow one unambiguous inclusive/exclusive rule; the admission lease is valid only while `now < freshness_deadline`, therefore exactly at the deadline it is expired.

The 60-second revocation objective is measured from the source transaction commit timestamp to the TC transaction commit that records revocation. A test that only measures message publication or handler invocation does not pass.

## 4. Commercial source atomicity tests

**SRC-001 — transition and outbox atomic commit**
- Activate or cancel a synthetic subscription through the authoritative source transaction.
- Assert lifecycle state, incremented aggregate sequence, audit evidence and one outbox event commit together.

**SRC-002 — rollback atomicity**
- Inject failure after state update but before outbox insert, and after outbox insert but before commit.
- Assert rollback leaves no partial lifecycle transition, sequence increment, audit row or event.

**SRC-003 — owner evidence binding**
- Attempt to emit authorization-positive activation with missing, expired, consumed-for-other-target or mismatched approval evidence.
- Assert source transition and outbox event both fail.

**SRC-004 — stable event identity**
- Retry relay publication repeatedly.
- Assert event ID, aggregate sequence, canonical payload and SHA-256 digest remain byte-for-byte stable.

**SRC-005 — immutable source snapshot**
- Mutate a draft plan after event creation; assert the published plan version and event snapshot remain unchanged.
- Attempt to mutate a published plan version; assert source immutability guard rejects it.

## 5. Relay and ordering tests

**REL-001 — at-least-once delivery**
- Simulate delivery success followed by lost acknowledgment.
- Redeliver the same event.
- Assert TC returns the original apply receipt and creates no duplicate projection transition, audit evidence or checkpoint advancement.

**REL-002 — retry durability**
- Stop the consumer, restart the relay and consumer.
- Assert unacknowledged events remain available and are delivered until TC commit acknowledgment.

**REL-003 — sequence gap**
- Deliver sequence N+2 while N+1 is absent.
- Assert event is quarantined, checkpoint remains N, projection does not advance, and new AI reservations are denied.

**REL-004 — stale event**
- Apply N+1, then deliver N.
- Assert projection remains at N+1 and no entitlement is restored or rolled back.

**REL-005 — same sequence conflict**
- Deliver two different event IDs or payload digests for the same aggregate sequence.
- Assert conflict is quarantined, alert evidence is persisted and authorization fails closed.

**REL-006 — duplicate event ID mutation**
- Reuse an event ID with a changed payload/digest.
- Assert security conflict; never treat it as a valid retry.

**REL-007 — cross-subscription ordering**
- Create two sequential subscription generations for one Tenant.
- Deliver an older generation's activation after the newer generation is current.
- Assert older generation cannot supersede the newer one.

## 6. Projection and reserve authorization tests

**PROJ-001 — exact projection application**
- Apply a valid activation event.
- Assert Tenant ID, subscription ID, generation, immutable plan version, explicit operation/model policy, limits, source sequence, event digest and approval evidence digest are stored exactly.

**PROJ-002 — atomic consumer commit**
- Inject failures between inbox insert, projection update, checkpoint update and TC audit/outbox insert.
- Assert all TC-side effects roll back together.

**PROJ-003 — replay determinism**
- Rebuild projection from the same ordered source event log.
- Assert the final projection fields, sequence and canonical digest match the original.

**PROJ-004 — Tenant isolation**
- Deliver a valid event for Tenant A under Tenant B's authenticated context.
- Assert rejection and no projection, checkpoint or audit side effect for Tenant B.
- Assert Tenant B cannot read Tenant A projection through the application role.

**RES-001 — valid admission**
- Reserve only when projection is active, current, fresh, unrevoked, policy-complete and within period/limits.
- Assert reserve receipt copies the projection ID, generation, plan version, sequence and digest.

**RES-002 — fail-closed cases**
- Missing projection; duplicate current projection; inactive/cancelled status; expired period; stale freshness lease; missing operation/model permission; malformed limits; sequence gap; quarantine; digest mismatch.
- Assert no reservation, provider invocation or fallback to Workspace/local quota.

**RES-003 — lock/serialization**
- Race a reserve transaction with a projection revocation transaction.
- Assert a deterministic serial order. Once the revocation transaction commits and is visible, no later reserve may use the revoked projection.

**RES-004 — no cross-Tenant reservation**
- Attempt to pair Tenant A identity with Tenant B projection.
- Assert fail-closed and no reservation row.

## 7. Freshness and emergency revocation tests

**FRESH-001 — heartbeat lease refresh**
- Apply a valid authenticated source watermark.
- Assert the lease deadline is bounded by source confirmation time + 60 seconds.
- Replayed, unauthenticated, non-monotonic or future-dated watermarks do not refresh the lease.

**FRESH-002 — exact freshness boundary**
- At 59,999 ms, a valid projection may pass freshness evaluation.
- At exactly 60,000 ms and 60,001 ms, it is expired and new reservation is denied.

**FRESH-003 — source outage**
- Stop source heartbeat delivery.
- Assert no positive authorization after the existing lease expires; no local clock or stale cached state extends it.

**FRESH-004 — relay outage**
- Stop ordered relay delivery while freshness confirmation is also unavailable.
- Assert fail-closed at lease expiry and durable event retry after recovery.

**REV-001 — revocation SLO**
- Commit cancellation at the source and deliver normally.
- Assert TC commits revocation within 60 seconds; record source commit and TC apply timestamps.

**REV-002 — emergency deny-only**
- Deliver authenticated emergency revocation before the ordered event.
- Assert projection is denied immediately after TC commit; the channel cannot activate, change plan, add model permissions or extend freshness.

**REV-003 — delayed activation after emergency revoke**
- Apply emergency generation G+1, then deliver older activation event generation G.
- Assert it cannot restore access.

**REV-004 — idempotent emergency retry**
- Replay same emergency revocation.
- Assert original receipt, no duplicate state transition and no access restoration.

**REV-005 — no emergency grant**
- Submit emergency message with grant/activation/lease-extension intent.
- Assert schema/authentication rejection and no projection change.

## 8. Failure injection and observability

The suite must inject process interruption or transaction failure at every persistence boundary and assert:
- no partial source transaction;
- no partial TC projection/checkpoint transaction;
- no deletion of unacknowledged source events;
- deterministic retry and deduplication;
- audit evidence for rejected/conflicting events;
- no secrets, prompts, provider payloads or personal data in event envelopes or logs.

The test report records PG version, migration/test schema revision, test name, event ID, Tenant/subscription synthetic IDs, source commit timestamp, TC apply timestamp, measured propagation latency and final state. Do not log credentials or connection strings.

## 9. Required evidence and release gate

Acceptance is complete only when:
1. the full suite passes on PostgreSQL 16 and 17;
2. fault-injection cases pass, not only happy paths;
3. the 60-second freshness and revocation boundary tests pass with a controllable clock;
4. source and TC transaction atomicity is proven;
5. tenant isolation and race/locking behavior are proven;
6. CI artifacts preserve the test report and PG matrix results;
7. a separate owner review approves physical schema, deployment topology, heartbeat authentication and operational alerting.

A green unit test alone, a single PG version, a successful relay publish, or a passing synthetic callback does not satisfy this gate.

## 10. Explicit non-goals

This plan does not authorize or test:
- real LLM/STT/Mail/Telegram provider calls;
- live customer usage or AI charge;
- token-to-credit conversion, pricing, invoices or payments;
- production/staging DDL, migration, cutover or deployment;
- enabling billable routes;
- changing API/UI contracts.

No UI handoff is required: this is an internal server-side/DB/CI design and changes no client-visible contract.
