# S2-01B-R8-R3 — Burst/recovery workload and backlog acceptance correction

**Date:** 2026-12-31  
**Branch:** `Coordination` only  
**Parent:** [R8 architecture and closure plan](S2-01B-R8-AUTOMATED-SAAS-TENANT-LIFECYCLE-ARCHITECTURE-AND-CLOSURE-PLAN-20261231.md)  
**Prior scale correction:** [R8-R2 cardinality and scale profile](S2-01B-R8-R2-CARDINALITY-AND-SCALE-PROFILE-CORRECTIONS-20261231.md)  
**Status:** DOCUMENTATION CORRECTION ONLY — NO IMPLEMENTATION AUTHORIZATION

## 1. Purpose and disposition

R8-R2 correctly separated the 5,000 operations/min burst ingress from the 10,000 events/min recovery processing capacity, but left the burst queue-growth model underspecified. It also stated that the burst queue should return to its pre-burst level within 10 minutes without fully defining:

- the service rate available during the burst;
- the continuing arrival rate during recovery;
- whether the recovery capacity is gross processing throughput or net backlog reduction;
- the queue baseline and the exact condition that constitutes recovery.

This addendum makes those assumptions explicit and supplies reproducible arithmetic and acceptance criteria. It does not change the R8 architecture, topology choices, synchronous deny-fence protocol, cardinalities or P0/P1 classifications. All rates remain proposed qualification targets pending owner approval and measurement; they are not claims about current production capacity.

## 2. Normative workload definitions

Use one logical durable lifecycle queue for the calculations below. Let:

- **Q0** = durable pending backlog immediately before the burst, measured after a stable baseline period;
- **A(t)** = newly accepted events during an interval;
- **C(t)** = events successfully advanced to a terminal processed state during that interval;
- **Q(t)** = durable pending backlog at the end of the interval.

For the accounting identity, pending includes queued, leased and in-flight nonterminal events. Terminal success and terminally quarantined/DLQ events are no longer counted as pending only when their terminal disposition is durably recorded. Failed attempts, retries, lease claims and acknowledgements that do not complete the event do not count as successful processing capacity.

Over an interval with no manual queue edits:

**Q(end) = Q(start) + accepted arrivals − terminally processed events.**

Do not count a delivery attempt as a completed event, and do not subtract duplicate attempts more than once. Record both raw attempts and unique event terminal transitions.

### 2.1 Phase A — stable pre-burst baseline

- Run normal ingress at **2,500 events/min** for at least 5 continuous minutes.
- Demonstrate sustainable terminal processing of at least **2,500 events/min** over the same interval.
- Record Q0 at the burst start. The baseline is not assumed to be zero.
- For the test to be valid, the queue must not be trending upward during the baseline; report each one-minute arrival, terminal-completion and backlog sample.

### 2.2 Phase B — five-minute burst

- Offered and durably accepted ingress: **5,000 events/min** for **5 minutes** (25,000 total arrivals).
- Available terminal processing capacity during this burst phase: **2,500 events/min** (12,500 total completions).
- Expected incremental backlog at burst end: **(5,000 − 2,500) × 5 = 12,500 events**.
- Expected burst-end backlog: **Q0 + 12,500**, subject only to explicitly recorded bounded measurement tolerance. The qualification run should target the exact count; unexplained loss, duplication or unbounded queue growth is a failure.
- Queue depth, memory, buffers, DB pools, batch size and worker concurrency remain within configured hard bounds. Durable acceptance must not be misreported as completed processing.

The 2,500/min burst-phase service rate is an explicit test-phase assumption used to create a reproducible overload interval. It is not a claim that the system must always throttle processing to this rate in production. A run with a higher burst-phase service rate may be reported as an additional result, but it must not replace this reference scenario or silently change its expected backlog.

### 2.3 Phase C — recovery with continuing ingress

Beginning immediately after the burst:

- Continuing new ingress is fixed at **2,500 events/min**, sustained throughout recovery; it is not paused, reduced to zero, or omitted from the calculation.
- Available recovery terminal-processing capacity is **10,000 events/min gross**, measured as unique events reaching a durable terminal disposition.
- Required net backlog reduction is therefore **10,000 − 2,500 = 7,500 events/min**.
- The burst-created incremental backlog is 12,500 events, so the theoretical time to return to Q0 is **12,500 / 7,500 = 1⅔ minutes = 1 minute 40 seconds**.
- The acceptance deadline remains **no later than 10 minutes after the burst ends**, providing margin for scheduling and bounded variance. The test passes only if the measured backlog returns to Q0 or lower by that deadline and remains at or below Q0 for three consecutive one-minute samples while 2,500/min ingress continues.

The 10,000/min value is a required measured gross processing capacity during recovery, not an assumed net drain rate. If actual measured capacity is lower, or incoming traffic is higher than 2,500/min, recompute the net drain and deadline from the observed values. Do not claim a pass based on configured worker counts, theoretical capacity, attempted deliveries or a paused ingress stream.

## 3. Arithmetic checks and separate 100k-backlog scenario

### 3.1 Burst recovery reference case

| Phase | Duration | Ingress | Terminal processing | Net backlog change |
|---|---:|---:|---:|---:|
| Stable baseline | 5 min minimum | 2,500/min | ≥2,500/min | Must not trend upward |
| Burst | 5 min | 5,000/min | 2,500/min | +12,500 |
| Recovery | ≤10 min | 2,500/min | 10,000/min | −7,500/min |
| Required result | By 10 min after burst | Continues at 2,500/min | Measured at 10,000/min | Q ≤ Q0, then stable for 3 samples |

At the reference rates, 10 minutes of recovery provides 100,000 processing completions and admits 25,000 new events, for a net reduction capacity of 75,000 backlog events. This is six times the 12,500-event burst increment. The theoretical 1m40s drain calculation is therefore internally consistent with the ≤10-minute acceptance deadline.

### 3.2 Independent 100,000-event outage backlog

The 100,000-event reconciliation backlog is a different qualification scenario and must not be conflated with the burst increment:

- Starting backlog: **100,000** pending events.
- Continuing recovery ingress: **2,500/min**.
- Gross terminal-processing capacity: **10,000/min**.
- Net backlog reduction: **7,500/min**.
- Theoretical drain time: **100,000 / 7,500 = 13⅓ minutes = 13 minutes 20 seconds**.
- At the 10-minute mark, at most **25,000** events remain from that initial backlog under exact reference rates (100,000 − 75,000).
- Therefore the 100,000-event scenario **does not** satisfy a ≤10-minute empty-queue criterion at these rates. It retains the R8-R2 **≤15-minute** drain objective, with 1 minute 40 seconds of theoretical margin.

If a future requirement demands draining 100,000 events to zero within 10 minutes while 2,500/min ingress continues, gross terminal-processing capacity must be at least **12,500/min** (100,000 / 10 + 2,500). That is a different capacity target and requires explicit owner approval and a separately measured qualification run. Do not silently infer it from the existing 10,000/min target.

### 3.3 General calculation rule

For any measured recovery interval:

**Net drain rate = measured unique terminal completions/min − measured accepted arrivals/min.**

If net drain rate is positive:

**Estimated drain time = starting backlog above target / net drain rate.**

If net drain rate is zero or negative, backlog cannot be proven to return to baseline. A claimed deadline is invalid unless the measured arrival and completion rates, starting backlog and target backlog are all supplied. Use per-minute samples as well as the interval aggregate so short periods of overload cannot be hidden by a global average.

## 4. Reproducible pass/fail protocol

Every burst/recovery run must record:

1. Candidate SHA, migration manifest/checksums, PostgreSQL major/minor, selected topology and enabled worker/integration features.
2. Dataset seed and exact R8-R2 cardinalities: 100,000 Tenants, 1,000,000 unique principals, 500,000 Workspaces, 1,000,000 Tenant grants and 4,000,000 Workspace grants.
3. Stable baseline start/end, Q0, one-minute arrivals, unique terminal completions and pending backlog.
4. Burst start/end timestamps, offered and durably accepted arrivals, terminal completions, queue delta and all bounded-resource measurements.
5. Recovery start, continuing accepted ingress (must remain 2,500/min), measured gross terminal completions (must sustain 10,000/min), calculated net drain and one-minute queue samples.
6. Timestamp at which Q ≤ Q0 is first reached and the three consecutive one-minute samples confirming it remains there.
7. Duplicate deliveries, retries, terminal failures, quarantine/DLQ, oldest-event age, queue wait p50/p95/p99, DB pool use, worker slots, memory and backpressure/rejection counts.
8. Raw per-minute series and the calculation output, not only a final average or screenshot.

**Burst recovery pass:** no lost or multiply-terminalized events; configured resource bounds respected; recovery ingress remains at 2,500/min; measured gross terminal processing sustains 10,000/min for the recovery interval; Q returns to Q0 or lower within 10 minutes after burst end and remains there for three consecutive one-minute samples.

**100k backlog pass:** no lost events; continuing ingress remains at 2,500/min; measured gross terminal processing sustains 10,000/min; all 100,000 starting events reach a durable terminal disposition within 15 minutes. A ≤10-minute empty-queue claim is a failure under this rate profile unless the measured capacity is at least 12,500/min.

A test harness must fail the run if ingress is paused, arrivals are excluded from accounting, terminal completion is inferred from attempts, the baseline is reset after the burst, or samples needed to reproduce the calculation are missing.

## 5. R8 test matrix reconciliation

The existing 30 test IDs and classifications are unchanged: **25 P0 entries including conditional P0 cases, 5 P1 entries**. This correction changes only workload setup and evidence requirements for the tests below. Every applicable test remains required on PostgreSQL 16 and PostgreSQL 17 under the R8-R1 execution protocol; all remain NOT RUN.

| Test | Priority | R8-R3 addition |
|---|---|---|
| R8-12 revocation race | P0 | Run the ≥1,000 concurrent admissions racing 100 revocations under burst and recovery load; zero post-deny-fence admissions remains absolute. Queue pressure must not bypass or delay the synchronous deny fence. |
| R8-16 ambiguous COMMIT | P0 | Inject ambiguous outcomes during burst and recovery; reconcile by idempotency key and count each event once in terminal completion. |
| R8-17 crash between workflow stages | P0 | Crash workers during burst and recovery; preserve Q accounting, resume bounded processing, and do not clear a deny fence or lose committed events. |
| R8-18 reconciliation | P0 | Retain the independent 100,000-event backlog scenario with 2,500/min continuing ingress and ≤15-minute drain; record the distinct burst recovery scenario and ≤10-minute return-to-Q0 criterion. |
| R8-20 multi-worker SKIP LOCKED leases | P1 | If selected, demonstrate measured 10,000/min gross recovery completion with ≥10 workers, bounded claims, no duplicate terminal transitions and fair distribution. |
| R8-21 lease fencing | P0 if leases used | Stale workers cannot acknowledge or count an event as terminal after lease reclaim during burst/recovery. |
| R8-23 retry/DLQ | P0 per enabled integration | Retries and provider ambiguity do not inflate successful throughput; enforce attempt/time caps and durable terminal quarantine. |
| R8-24 noisy-neighbor fairness | P1 | Repeat hot-Tenant 10×/100× scenarios while recovery ingress and service rates are measured; report per-Tenant arrivals, completions, queue wait and worker share. |
| R8-25 large cardinality/query plans | P1 | Use the exact R8-R2 dataset; capture query plans and scoped lookup latency while the reference workload runs. |
| R8-26 pool exhaustion/backpressure | P1 | Exercise 5,000/min burst and 2,500/min recovery ingress; prove hard pool caps, bounded queues and controlled backpressure while gross recovery capacity is measured. |
| R8-30 rollback with backlog | P0 | Preserve the separate 100,000-event backlog and in-flight operation safety case; rollback must not lose or double-terminalize events. Report the 13m20s theoretical drain at reference rates; do not relabel it as a 10-minute drain. |

R8-01/R8-02/R8-03/R8-04/R8-05 and R8-06/R8-07 retain their original correctness/idempotency semantics; they may be load-injected but do not inherit a new recovery pass criterion from this addendum. R8-08–R8-11 and R8-13–R8-15/R8-19/R8-22/R8-27–R8-29 retain their existing scope, conditional applicability and security assertions. The R8-R1 classification table remains authoritative for all 30 test IDs.

## 6. Supersession and invariants

This addendum supersedes only ambiguous R8-R2 wording about burst/recovery queue behavior:

- “Return to pre-burst queue level within 10 minutes” now means return to the measured Q0 while 2,500/min new ingress continues, with a 10,000/min gross terminal-processing target and three consecutive one-minute confirmation samples.
- The burst reference phase uses 5,000/min ingress and 2,500/min processing for five minutes, producing a 12,500-event incremental backlog.
- The separate 100,000-event backlog retains a ≤15-minute drain target at 2,500/min continuing ingress and 10,000/min gross processing; its theoretical drain is 13m20s.
- A 100,000-event ≤10-minute drain would require at least 12,500/min gross terminal-processing capacity at the same continuing ingress and is not part of the current target.

The R8-R1 synchronous deny-fence architecture, its success/commit ordering, admission serialization and zero-post-fence-admission invariant are unchanged. Queue backpressure, retries, worker saturation or delayed projection must never weaken or bypass the deny fence.

## 7. Status and change boundary

- R1–R4: **OPEN/BLOCKER**.
- D1–D10: internal platform decisions remain pending.
- Physical W-3/TC topology: **UNVERIFIED**.
- AUDIT-008/009: **OPEN**.
- Customer-data admission: **NO-GO**.
- Implementation: **NOT AUTHORIZED**.
- PG16/PG17 tests: **NOT RUN**.
- Rates and thresholds: **PROPOSED QUALIFICATION TARGETS**, not measured production capacity or approved SLOs.

Documentation only on the existing `Coordination` branch. No source code, SQL/DDL, schema, migrations, tests, CI/workflows, infrastructure, deployment, database state, workers, customer data, `main`, CORE branches or Issue #174 are modified. No branch or PR is created. No implementation or test execution is started.

**Disposition:** the burst-return-to-baseline criterion and the 100,000-event outage-backlog criterion are now distinct, arithmetically consistent and reproducible under an explicitly fixed recovery ingress rate and measured gross processing capacity.
