# S2-01B-R8-R2 — Cardinality and scale profile corrections

**Date:** 2026-12-31  
**Branch:** `Coordination` only  
**Parent:** [R8 architecture and closure plan](S2-01B-R8-AUTOMATED-SAAS-TENANT-LIFECYCLE-ARCHITECTURE-AND-CLOSURE-PLAN-20261231.md)  
**Review basis:** [R8-R1 independent review corrections](S2-01B-R8-R1-INDEPENDENT-REVIEW-CORRECTIONS-20261231.md)  
**R8-R1 commit reviewed:** `ec84713ba285976f815cf1c427d07add955e1480`  
**Status:** DOCUMENTATION CORRECTION ONLY — NO IMPLEMENTATION AUTHORIZATION

## 1. Executive finding

R8-R1 proposed 100,000 Tenants and 1,000,000 users, but its synthetic Tenant-size distribution was:

- 80% with 1–10 users;
- 15% with 11–100 users;
- 4% with 101–10,000 users;
- 1% with 10,001–100,000 users.

That distribution is mathematically incompatible with the one-million-user target. At the lower bound of each band, it requires:

| Cohort | Tenant count | Minimum users/Tenant | Minimum users |
|---|---:|---:|---:|
| 80% small | 80,000 | 1 | 80,000 |
| 15% medium | 15,000 | 11 | 165,000 |
| 4% large | 4,000 | 101 | 404,000 |
| 1% very large | 1,000 | 10,001 | 10,001,000 |
| **Total** | **100,000** | — | **10,650,000** |

The previous minimum is **10.65×** the declared one-million-user target. The maximum possible population under the previous bands is vastly higher still. The old distribution is therefore withdrawn and must not be used as the qualification dataset.

R8-R2 replaces it with an exact, reproducible cohort profile and reconciles the related Workspace, membership, throughput, burst, backlog, worker-fairness and test criteria. The new profile is a synthetic qualification target, not a forecast of actual customer demographics or a claim of measured production capacity.

## 2. Corrected exact cardinality profile

### 2.1 Tenant cohorts

| Cohort | Share | Tenant count | Allowed cohort range | Qualification users/Tenant | Users in cohort |
|---|---:|---:|---:|---:|---:|
| Small | 80% | 80,000 | 1–5 | 3 | 240,000 |
| Medium | 15% | 15,000 | 6–20 | 10 | 150,000 |
| Large | 4% | 4,000 | 21–100 | 50 | 200,000 |
| X-Large | 1% | 1,000 | 101–1,000 | 410 | 410,000 |
| **Total** | **100%** | **100,000** | — | **10 average** | **1,000,000** |

Arithmetic:
- Tenant count: 80,000 + 15,000 + 4,000 + 1,000 = **100,000**.
- User count: 240,000 + 150,000 + 200,000 + 410,000 = **1,000,000**.
- Weighted average: 1,000,000 / 100,000 = **10 unique users per Tenant**.
- Every cohort average is within its stated allowed range.

The cohort range defines allowed synthetic values; the qualification profile uses the explicit cohort average shown above. A generator must produce exactly the counts and user totals in the table, not independently sample arbitrary values and assume the totals will match.

### 2.2 Workspace and membership cardinality

The following totals are retained but are now explicitly defined relative to the corrected population:

| Entity | Target count | Derived ratio | Definition |
|---|---:|---:|---|
| Tenants | 100,000 | — | Distinct active Tenant roots |
| Unique users/principals | 1,000,000 | 10 / Tenant | Distinct identity principals, not membership rows |
| Workspaces | 500,000 | 5 / Tenant | Tenant-owned Workspace records |
| Membership grants | 5,000,000 | 5 / unique user | Distinct active scoped grant rows across Tenant and Workspace membership tables; not a count of unique users |
| Tenant membership grants | 1,000,000 | 1 / unique user | One active Tenant membership per user in the baseline dataset |
| Workspace membership grants | 4,000,000 | 4 / unique user | Additional Workspace-scoped grants; a user may hold grants in multiple Workspaces |

The 5,000,000 membership total is a deliberately defined synthetic baseline: 1,000,000 Tenant grants plus 4,000,000 Workspace grants. It is not inferred from the number of users alone. If the eventual product permits multiple Tenant memberships per user, the dataset must add that cardinality explicitly and update the total rather than silently overloading the term “user”.

The five Workspaces per Tenant are an aggregate average, not a requirement that every Tenant owns exactly five. The generator must distribute Workspace counts across cohorts while preserving the exact global total and including zero/low/high Workspace Tenant cases. Workspace distribution and membership distribution must be independently skewed to exercise hot keys.

### 2.3 Dataset integrity assertions

A qualification dataset is valid only if all of these assertions hold before workload execution:

1. exactly 100,000 Tenant roots;
2. exactly 1,000,000 unique user/principal identities;
3. exactly 500,000 Workspace rows, each attached to exactly one Tenant;
4. exactly 1,000,000 active Tenant membership grants;
5. exactly 4,000,000 active Workspace membership grants;
6. exactly 5,000,000 total active membership grant rows;
7. no orphan user, Tenant, Workspace or membership references;
8. no cross-Tenant Workspace membership;
9. cohort Tenant counts and user totals exactly match §2.1;
10. all test IDs, random seeds and generated distribution manifests are retained so the dataset is reproducible.

These are dataset preconditions, not repository-state claims. The profile does not assert that the current database contains these counts.

## 3. Reconciled load and capacity criteria

### 3.1 Lifecycle request rates

The R8-R1 request-rate targets are retained with explicit scope:

| Load profile | Target | Duration | Minimum operation count | Acceptance |
|---|---:|---:|---:|---|
| Sustained lifecycle ingress | 2,500 operations/min (41.7/s) | 30 min | 75,000 | Durable acceptance; p95 enqueue ≤300 ms, p99 ≤1 s |
| Burst lifecycle ingress | 5,000 operations/min (83.3/s) | 5 min | 25,000 | No loss; bounded queue; return to pre-burst queue level within 10 min after burst, under the stated drain capacity |
| Recovery drain capacity | 10,000 events/min (166.7/s) | During recovery | 150,000 processing slots over 15 min | With new ingress capped at 2,500/min, net drain ≥7,500/min; 100,000-event backlog drains in ≤13 min 20 s, leaving margin to the 15-min target |

**Queue arithmetic:** recovery throughput is total processing capacity, not net backlog reduction. At 10,000 events/min processing and 2,500 events/min new ingress, net reduction is 7,500/min. A 100,000-event backlog therefore drains in 13.333… minutes. The 15-minute criterion is met with approximately 1 minute 40 seconds of margin. If ingress exceeds 2,500/min during recovery, the drain target must be recalculated; it cannot be claimed from the 10,000/min worker figure alone.

The 100,000-event backlog recovery test must cap concurrent new ingress at 2,500/min. A separate burst-plus-recovery test must demonstrate bounded queue growth and recovery under the burst profile; it is not allowed to reuse the 15-minute backlog claim without recalculation.

### 3.2 Latency and completion

| Metric | Target | Measurement boundary |
|---|---:|---|
| Durable enqueue latency | p95 ≤300 ms; p99 ≤1 s | Request receipt to durable operation/event acceptance |
| Non-exceptional workflow completion | p95 ≤60 s; p99 ≤5 min | Durable acceptance to terminal workflow result |
| Revocation API | p99 ≤2 s under nominal qualification load | Includes synchronous deny-fence and canonical-source durable commit; no success before both |
| Revocation safety | 0 post-fence admissions | Counted by admission linearization order, never by approximate wall-clock comparison |
| Non-revocation projection lag | p95 ≤5 s; p99 ≤30 s | Canonical source commit to applied TC mirror generation |
| Oldest pending event alert | >60 s | Alert threshold only; does not weaken revocation deny-fence behavior |
| Scoped hot-path DB query | p95 ≤50 ms; p99 ≤150 ms | On primary with production-like indexes, RLS and application roles |
| Unexpected server error rate | <0.1% | Expected authorization denials and deliberate throttles excluded and reported separately |

The revocation p99 target is a performance objective, not permission to delay or weaken the deny barrier. The zero-post-fence-admission safety property is absolute for the tested scope, including worker outage and delayed projection events.

### 3.3 Fairness and noisy-neighbor profile

The previous “other Tenants retain ≥80% baseline throughput” criterion is retained but its comparison method is clarified:

- Run a baseline with at least 20 concurrently active Tenant workloads, each with a measured per-Tenant throughput.
- Repeat with one hot Tenant at 10× and then 100× the median offered request rate.
- For every non-hot Tenant, delivered throughput must remain at least 80% of that same Tenant's baseline throughput, unless the Tenant itself exceeds its configured quota.
- Shared worker slots: when at least five eligible Tenants are backlogged, no single Tenant may hold more than 20% of active shared slots for a sustained 5-minute interval, unless unused capacity is available and the scheduler's documented work-conserving policy permits borrowing.
- When fewer than five Tenants are eligible, the 20% cap is not mathematically applicable; demonstrate work-conserving fair-share behavior and prevent one Tenant from starving other eligible Tenants.
- Report p50/p95/p99 queue wait per Tenant, completed operations, throttles, retries, DB connection time and worker-slot occupancy. Global averages alone do not pass.

The hot Tenant must be selected from the X-Large cohort and must also be tested as a hot Workspace/principal workload. Do not inflate the unique-user cardinality to create the hot workload; vary request rate and contention independently from dataset size.

### 3.4 Bounded resources and retry controls

These R8-R1 criteria remain applicable and must be measured against the corrected profile:

- DB pool connection count never exceeds the configured hard cap.
- Queue depth, in-memory buffering, batch size, per-request fan-out, worker count and retry concurrency have explicit upper bounds.
- Saturation causes controlled backpressure or deterministic retryable rejection; no unbounded memory or connection growth.
- Retry policy remains a provisional maximum of 10 attempts or 24 hours, whichever occurs first, with persisted exponential backoff and jitter; terminal ambiguity is quarantined/DLQ'd, not blindly replayed.
- Recovery workers receive reserved capacity sufficient for the 10,000/min target while normal ingress is capped at 2,500/min.
- Query plans and index use are captured for Tenant, Workspace, identity and membership lookup shapes at the exact dataset cardinalities, with RLS and application roles enabled.
- Thresholds are qualification targets pending Infrastructure/SRE/Product approval, not current production SLOs.

## 4. Related test and acceptance-criterion reconciliation

All 30 test IDs and their R8-R1 P0/P1 classifications remain in force. R8-R2 changes the dataset, workload setup and pass/fail arithmetic for the related tests; it does not mark any test as run or passed.

| Test / criteria | Priority from R8-R1 | R8-R2 correction / required evidence |
|---|---|---|
| R8-01 concurrent Tenant provisioning | P0 | Seed from 100k/1m profile; retain 100 concurrent identical signup requests; assert exactly one Tenant/owner/operation per idempotency key and no duplicate under contention |
| R8-04 concurrent first Workspace | P1 | 50 concurrent first-Workspace requests; assert one canonical Workspace and mapping; dataset includes 500k Workspaces and 5 average per Tenant |
| R8-05 concurrent invite/accept | P0 | Assert one principal per opaque source identity; keep unique users separate from membership grant cardinality |
| R8-08/R8-09/R8-10 isolation and delegated roles | P0 | Run against all cohort sizes, including X-Large; assert no cross-Tenant disclosure or role escalation |
| R8-11 parent membership revoke | P0 | Exercise users with multiple Workspace grants; Tenant revoke dominates all child grants |
| R8-12 revocation race + REV-01–REV-08 | P0 | Preserve ≥1,000 concurrent admissions racing 100 revocations; zero post-fence admits; dataset skew must not change safety |
| R8-13 generation fencing | P0 | Inject reordered events at high membership cardinality; lower generations cannot restore access |
| R8-14 / R8-15 topology paths | Conditional P0 | Keep Path A/Path B applicability from R8-R1; run against corrected data cardinalities and selected topology only |
| R8-16 ambiguous COMMIT | P0 | Repeat at sustained load and during recovery; unknown outcome never duplicates lifecycle state or clears deny fence |
| R8-17 crash recovery | P0 | Crash with active queue/backlog; recovery respects 10k/min total processing capacity and idempotent state |
| R8-18 reconciliation | P0 | Include 100k-event backlog, 5m grants, duplicate/orphan/stale records; repair deterministic drift, quarantine ambiguity |
| R8-19 legacy Outbox compatibility | P0 | Preserve mixed-version contract; cardinality change does not authorize schema/status changes |
| R8-20 worker SKIP LOCKED leases | P1 | If DB-backed workers selected: ≥10 workers, 100k backlog, bounded fair claims; demonstrate recovery capacity |
| R8-21 lease fencing | P0 if leases used | Expired worker cannot acknowledge/renew/retry after reclaim under backlog and worker churn |
| R8-22 provider ambiguity | P0 per enabled provider | At sustained and burst ingress, provider acceptance with lost response must reconcile without blind duplicate side effect |
| R8-23 retry/DLQ | P0 per enabled delivery integration | Validate bounded retry at 5k/min burst and 100k backlog; 10 attempts/24h cap; terminal DLQ/replay audit |
| R8-24 noisy-neighbor fairness | P1 | Use 10× and 100× hot Tenant; each non-hot Tenant retains ≥80% of its baseline throughput under defined quota conditions |
| R8-25 large cardinality/query plans | P1 | Replace old impossible profile with exact 100k Tenants / 1m users / 500k Workspaces / 5m grants and §2.1 skew |
| R8-26 pool exhaustion/backpressure | P1 | Run sustained/burst/recovery rates; prove hard pool caps, bounded queues and controlled rejection |
| R8-27 stale replica/failover read | P0 if topology applies | Revoke while replica lag/failover is injected; no stale authorization admission |
| R8-28 credential/secret non-persistence | P0 | Run all lifecycle cohort sizes; no secret leakage in event/audit/receipt/log payloads |
| R8-29 RLS/application parity | P0 | Execute cross-Tenant negative cases at 5m grant cardinality with production-like roles and RLS |
| R8-30 rollback with backlog | P0 | Pause/rollback with 100k pending events and in-flight workflows; no committed event/operation lost; old/new compatibility retained |

### 4.1 Complete 30-test disposition

- **P0/P1 classification:** unchanged from R8-R1 (25 P0 entries including conditional P0 cases, 5 P1 entries).
- **Topology/integration conditionality:** unchanged. R8-14 vs R8-15 remain mutually selected by D4; R8-21, R8-22, R8-23 and R8-27 retain feature-specific applicability.
- **Dataset update:** R8-01, R8-04, R8-05, R8-08–R8-18, R8-20–R8-30 use the corrected cardinality/workload profiles where applicable; R8-02/R8-03 retain idempotency semantics and should be load-injected at the stated sustained/burst rates; R8-06/R8-07 retain exact identity/collision semantics.
- **PG coverage:** every applicable test remains required independently on PostgreSQL 16 and PostgreSQL 17 with the same candidate SHA, migration manifest, role/grant/RLS model and topology selection.
- **Execution status:** all tests remain **NOT RUN**. A profile correction is not test evidence.

### 4.2 Performance run result record

Each future run must retain:
- exact candidate SHA and migration manifest/checksums;
- PostgreSQL major/minor and topology path;
- generated dataset seed and cohort/cardinality manifest;
- counts for Tenant, unique principal, Workspace, Tenant grant and Workspace grant;
- workload arrival rate, concurrency, duration and per-Tenant offered/delivered throughput;
- p50/p95/p99 enqueue, workflow, DB query and queue-wait latency;
- queue depth, oldest event age, total and net drain rate;
- pool utilization, worker slots, memory and retry/DLQ/quarantine counts;
- query plans for scoped hot-path lookups;
- test IDs, fault injection, sanitized errors and pass/fail evidence.

A run that records only total row count or global average latency is insufficient to qualify the profile.

## 5. Supersession map

| R8-R1 section / statement | R8-R2 disposition |
|---|---|
| §3.2 100k Tenants / 1m users | Retained, with exact cohort construction and dataset assertions |
| §3.3 80/15/4/1 bands of 1–10 / 11–100 / 101–10k / 10,001–100k | **Withdrawn as mathematically incompatible**; replaced by 1–5 / 6–20 / 21–100 / 101–1,000 and exact cohort means |
| §3.2 500k Workspaces / 5m grants | Retained, with explicit derivation: 5 Workspaces/Tenant average; 1m Tenant grants + 4m Workspace grants |
| §3.2 100k-event backlog drained ≤15m | Clarified as 10k/min total recovery processing with ingress capped at 2.5k/min, giving ≥7.5k/min net drain and 13m20s theoretical drain |
| §3.2 2.5k/min sustained and 5k/min burst | Retained; burst and recovery tests are separated to avoid mixing incompatible ingress assumptions |
| §3.3 noisy-neighbor 80% baseline / 20% worker slots | Retained with explicit eligible-Tenant count, measurement window and quota exception |
| §4 R8 test classification | All 30 classifications retained; related tests now use corrected cardinalities and consistent queue arithmetic |

If any earlier copy of the old cohort distribution remains in another historical artifact, it is superseded for scale qualification by this document; this task intentionally does not rewrite historical files.

## 6. Remaining assumptions and approval gates

- The exact profile is a synthetic stress/qualification target; actual production customer-size distribution is unknown.
- Infrastructure/SRE must approve the 10k/min recovery capacity, DB pool sizing, worker count, query latency targets and resource envelope.
- Product/Platform owners must approve the cardinality assumptions and whether a unique user may belong to multiple Tenants; any such expansion changes membership counts, not the unique-user total by implication.
- The 100k-event backlog and 2.5k/min recovery ingress cap are test conditions. If the production recovery ingress cannot be capped, the drain target must be recalculated from measured total service capacity minus arrival rate.
- PG16/PG17 execution, exact query plans, resource use and actual achieved throughput remain unverified.

## 7. Status and change boundary

- R1–R4: **OPEN/BLOCKER**.
- D1–D10: internal platform decisions remain pending; R8-R2 is not an owner response.
- Physical W-3/TC topology: **UNVERIFIED**.
- AUDIT-008/009: **OPEN**.
- Customer-data admission: **NO-GO**.
- Implementation: **NOT AUTHORIZED**.
- PG16/PG17 tests: **NOT RUN**.
- Scale figures: **PROPOSED QUALIFICATION TARGETS**, not measured capacity or approved production SLOs.

This document is documentation only on the existing `Coordination` branch. It does not modify source code, SQL/DDL, schema, migrations, tests, CI/workflows, infrastructure, deployment configuration, database state, workers, customer data, `main`, CORE branches or Issue #174. No branch or PR is created. No implementation or test execution is started.

**Disposition:** the former cohort profile is withdrawn because its lower bound already requires 10.65 million users. The replacement profile reconciles exactly to 100,000 Tenants and 1,000,000 unique users, explicitly derives 500,000 Workspaces and 5,000,000 membership grants, and makes throughput/backlog/fairness criteria arithmetically testable.
