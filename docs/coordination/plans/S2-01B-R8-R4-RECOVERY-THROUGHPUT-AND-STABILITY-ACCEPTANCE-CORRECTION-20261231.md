# S2-01B-R8-R4 — Recovery throughput and post-baseline stability acceptance correction

**Date:** 2026-12-31  
**Branch:** `Coordination` only  
**Parent:** [R8 architecture and closure plan](S2-01B-R8-AUTOMATED-SAAS-TENANT-LIFECYCLE-ARCHITECTURE-20261231.md)  
**Prior corrections:** [R8-R2 scale profile](S2-01B-R8-R2-CARDINALITY-AND-SCALE-PROFILE-CORRECTIONS-20261231.md); [R8-R3 burst/recovery correction](S2-01B-R8-R3-BURST-RECOVERY-BACKLOG-ACCEPTANCE-CORRECTION-20261231.md)  
**Status:** DOCUMENTATION CORRECTION ONLY — NO IMPLEMENTATION AUTHORIZATION

## 1. Purpose and disposition

R8-R3 set a 10,000 events/min gross terminal-processing target during recovery and separately required three consecutive one-minute backlog samples at or below the pre-burst baseline Q0. It did not clearly separate the evidence windows. Read literally, it could require 10,000 completions/min even after the backlog had returned to Q0, when the incoming stream may be too small to supply that much work. That would reward artificial load generation rather than prove recovery or stability.

This addendum separates two gates:

1. **Recovery-throughput gate:** demonstrate the 10,000 events/min gross processing rate only while the queue is above Q0 and has sufficient eligible pending work to keep the recovery path supplied.
2. **Post-recovery stability gate:** after the queue first returns to Q0 or lower, demonstrate three consecutive one-minute stable samples using the actual continuing ingress rate. Processing must keep up with arrivals and backlog must not exceed Q0; it is not required to remain at 10,000/min.

The correction clarifies measurement and PASS conditions only. It does not change the R8 architecture, synchronous deny-fence protocol, topology assumptions, scale cardinalities, rate targets or test priority classifications.

## 2. Measurement definitions

Use the R8-R3 durable queue accounting model:

**Q(end) = Q(start) + A − C**

where:
- **Q** is the durable pending backlog, including queued, leased and in-flight nonterminal events;
- **A** is the number of unique newly accepted events in the interval;
- **C** is the number of unique events reaching a durable terminal disposition in the interval.

A retry, lease claim, duplicate delivery attempt or transient acknowledgement is not a terminal completion. Count each event once, at its durable terminal transition. Terminal quarantine/DLQ counts as terminal only if the approved workflow defines it as a final disposition and the record is durable and auditable; report success and quarantine separately.

**Q0** is the measured pre-burst baseline from the stable baseline phase, not an assumed empty queue. A queue is “back at baseline” when its measured durable pending count is less than or equal to Q0.

**Recovery interval** begins at the end of the five-minute burst and ends at the first measured instant when Q ≤ Q0. **Stability interval** begins immediately after that first return-to-baseline point and consists of three consecutive, non-overlapping one-minute measurement windows.

Do not reset Q0, pause ingress, discard pending records or redefine terminal completion between phases.

## 3. Gate A — gross recovery throughput while backlog exists

### 3.1 Reference workload

Retain the R8-R3 reference scenario:

- Burst ingress: 5,000/min for 5 minutes.
- Burst-phase terminal processing: 2,500/min.
- Incremental backlog at burst end: (5,000 − 2,500) × 5 = **12,500**.
- Recovery ingress: 2,500/min, continuing without pause.
- Recovery gross terminal-processing target: **10,000 unique events/min**.
- Expected net backlog reduction while those rates apply: 10,000 − 2,500 = **7,500/min**.
- Expected time to remove the 12,500-event burst increment: 12,500 / 7,500 = **1 minute 40 seconds**.

### 3.2 Measurable throughput PASS

The recovery-throughput gate passes only when all conditions below hold:

1. At recovery start, Q is greater than Q0 and there are at least 10,000 eligible, nonterminal pending events available to the recovery workers (or enough replenishment from the explicitly measured continuing ingress to avoid starvation).
2. During every complete 60-second measurement window wholly inside the recovery interval in which Q remains above Q0 and eligible work is available, at least **10,000 unique events** reach durable terminal disposition.
3. If the recovery interval ends in a final partial minute, its terminal completions must be at least **10,000 × elapsed_seconds / 60**, rounded up to a whole event, provided eligible work remained available throughout that partial interval. For the reference case, a 100-second recovery interval therefore requires at least 16,667 terminal completions in total (10,000 in the first 60 seconds and at least 6,667 in the final 40 seconds).
4. The per-window arrival count, terminal completion count, eligible-work availability and Q samples are retained. The gross rate is calculated from unique terminal completions, not attempted deliveries, worker configuration, claimed leases or theoretical capacity.
5. The queue reaches Q ≤ Q0 within **10 minutes** of burst end, with no lost or double-terminalized events and no configured resource-bound violation.

If eligible work becomes unavailable before the queue reaches Q0, record the exact shortage interval and its cause. Do not mark the 10,000/min throughput gate passed by extrapolation across an idle period. The run is inconclusive for capacity unless the workload fixture is corrected and repeated with enough backlog; the stability gate remains independently evaluable.

The 10,000/min rate is a qualification target for the loaded recovery interval, not a requirement to create synthetic events solely to keep workers busy after the backlog has cleared.

## 4. Gate B — three-minute stability after return to Q0

Immediately after the first observed Q ≤ Q0, stop applying the 10,000/min throughput requirement. Continue the specified ingress stream without pause and collect three consecutive one-minute windows.

For each stability window i, record:
- starting and ending Q;
- unique accepted arrivals Aᵢ;
- unique durable terminal completions Cᵢ;
- retry/duplicate counts and terminal success/quarantine split;
- whether any manual queue edit, ingress pause, backlog reset or measurement gap occurred.

**Stability PASS** requires all of the following for each of the three consecutive windows:

1. Ending backlog **Qᵢ(end) ≤ Q0**.
2. Terminal completions **Cᵢ ≥ Aᵢ** for that one-minute window, so the queue does not grow above the baseline due to net arrivals.
3. No unexplained negative accounting, lost event, duplicate terminal transition or manual queue manipulation.
4. The real offered/accepted ingress rate is recorded. If it is 2,500/min, processing must complete at least 2,500 unique events in that minute; if actual ingress is lower, only that actual arrival count must be matched. There is no artificial 10,000/min completion floor.
5. All resource bounds and error/retry/DLQ reporting requirements remain satisfied.

A window with Cᵢ < Aᵢ fails even if the ending sample happens to remain below Q0 due to an earlier undershoot; the three-window criterion requires non-growing backlog relative to actual arrivals as well as Q ≤ Q0. A missing or interrupted window restarts the three-consecutive-window observation after the cause is resolved; it does not count as a pass.

This stability gate proves that the recovered queue remains at or below its original baseline under continuing traffic. It does not prove spare capacity above the observed demand, and must not be reported as a second 10,000/min capacity test.

## 5. Arithmetic and worked examples

### 5.1 Reference burst

| Phase | Duration | Ingress | Terminal completions | Backlog movement |
|---|---:|---:|---:|---:|
| Baseline | ≥5 min | 2,500/min | ≥2,500/min | No upward trend; record Q0 |
| Burst | 5 min | 25,000 total | 12,500 total | +12,500 |
| Recovery, first 60 s | 1 min | 2,500 | 10,000 | −7,500 |
| Recovery, next 40 s | 40 s | about 1,667 | at least 6,667 | −5,000 |
| At first return | 100 s total | about 4,167 | at least 16,667 | −12,500; Q = Q0 |
| Stability | 3 × 1 min | actual ingress | ≥ actual arrivals each minute | Q remains ≤Q0 |

Rounding note: with a fixed 2,500/min arrival rate, 100 seconds contains 4,166⅔ expected arrivals; actual event counts are integers and the run must use recorded counts. The required terminal completions are rounded up to 16,667. The theoretical 1m40s is a rate calculation; measured return time and exact integer event totals determine the observed result.

### 5.2 Low-ingress stability after Q0

If ingress falls to 1,200/min after Q reaches Q0, a stable minute requires at least 1,200 unique terminal completions, not 10,000. If ingress remains 2,500/min, it requires at least 2,500. In both cases Q must remain ≤Q0 at each of the three consecutive minute ends. No artificial ingress or excess processing is required.

### 5.3 Independent 100,000-event backlog

The R8-R3 outage backlog scenario remains unchanged while backlog is above its target:

- Initial backlog: 100,000.
- Continuing ingress: 2,500/min.
- Gross processing target while sufficient backlog exists: 10,000/min.
- Net reduction: 7,500/min.
- Theoretical drain: 100,000 / 7,500 = **13 minutes 20 seconds**.
- ≤15-minute empty-backlog objective remains.
- Once Q reaches its target (zero for this independent empty-backlog scenario), do not require 10,000/min in the absence of enough new arrivals. If a post-drain stability observation is required, apply the same three-window rule using actual arrivals and require Q to remain at or below the specified target. For the zero-backlog scenario, the target is Q=0; a nonzero continuing arrival stream must be terminally processed in the corresponding window to keep it at zero.

At 10 minutes, the theoretical remaining backlog is 100,000 − (10,000 − 2,500) × 10 = **25,000**. A 100,000-event zero-backlog result within 10 minutes would still require at least 12,500 gross completions/min with 2,500/min ingress; R8-R4 does not change that requirement.

## 6. R8 test reconciliation

The 30 test IDs and R8-R1 classifications remain unchanged: **25 P0 entries including conditional P0 cases and 5 P1 entries**. All applicable tests remain required on PostgreSQL 16 and PostgreSQL 17. All remain **NOT RUN**; this document is a specification correction, not test evidence.

| Test | Priority | R8-R4 acceptance clarification |
|---|---|---|
| R8-12 revocation race | P0 | Continue ≥1,000 concurrent admissions racing 100 revocations during loaded recovery; zero post-deny-fence admissions remains absolute and independent of throughput/stability phase. |
| R8-16 ambiguous COMMIT | P0 | Count only unique durable terminal transitions; reconcile ambiguous outcomes without inflating the 10,000/min rate or duplicating events. |
| R8-17 crash recovery | P0 | Re-run crash injection during loaded recovery and during the three stability windows; preserve Q accounting and resume without losing/double-terminalizing events. |
| R8-18 reconciliation | P0 | Validate both loaded recovery (10,000/min while Q>Q0 with eligible backlog) and three one-minute post-Q0 stability windows (Cᵢ≥Aᵢ, Qᵢ≤Q0). Keep the independent 100k backlog ≤15-minute scenario. |
| R8-20 multi-worker SKIP LOCKED leases | P1 | If selected, demonstrate 10,000/min only during eligible loaded recovery; no 10,000/min requirement after Q0. Capture per-minute unique terminal completions and eligible backlog. |
| R8-21 lease fencing | P0 if leases used | Stale workers cannot acknowledge or count an event as terminal during either phase or after lease reclaim. |
| R8-23 retry/DLQ | P0 per enabled integration | Retries and duplicate attempts do not count as terminal throughput; report durable success and quarantine separately. |
| R8-24 noisy-neighbor fairness | P1 | Report per-Tenant throughput and queue wait during loaded recovery and the actual-arrival stability phase; no global average may hide starvation. |
| R8-25 large cardinality/query plans | P1 | Retain exact R8-R2 dataset and capture query plans/latency during the loaded recovery phase. |
| R8-26 pool exhaustion/backpressure | P1 | Prove pool/queue bounds during the 10,000/min loaded recovery phase; do not manufacture load or require 10,000/min after Q0. |
| R8-30 rollback with backlog | P0 | Preserve the 100k backlog safety case, 13m20s theoretical drain and ≤15-minute target; verify Q accounting through rollback and subsequent stability if measured. |

Other R8 tests retain their existing semantics, priority and conditional applicability from R8-R1. No test is waived or marked passed by this correction.

## 7. Supersession map and invariants

R8-R4 supersedes only the ambiguous throughput/stability wording in R8-R3:

- The 10,000/min gross throughput target applies only to the loaded recovery interval while Q>Q0 and eligible pending work is available.
- Every complete one-minute loaded-recovery window must achieve at least 10,000 unique durable terminal completions; a final partial window is prorated by elapsed seconds and rounded up.
- The post-Q0 stability gate is three consecutive one-minute windows with Q(end)≤Q0 and Cᵢ≥Aᵢ in each window.
- No 10,000/min floor applies during those stability windows; actual ingress is the required minimum terminal completion count.
- The 100k backlog target remains ≤15 minutes at the R8-R3 reference rates; no 10-minute claim is introduced.

The R8-R1 synchronous deny-fence architecture, commit ordering, admission serialization and zero-post-fence-admission invariant are unchanged. Queue pressure, throughput qualification, retries, worker saturation and projection lag must never weaken or bypass the deny fence.

## 8. Status and change boundary

- R1–R4: **OPEN/BLOCKER**.
- D1–D10: internal platform decisions remain pending.
- Physical W-3/TC topology: **UNVERIFIED**.
- AUDIT-008/009: **OPEN**.
- Customer-data admission: **NO-GO**.
- Implementation: **NOT AUTHORIZED**.
- PG16/PG17 tests: **NOT RUN**.
- Rates and thresholds: **PROPOSED QUALIFICATION TARGETS**, not measured production capacity or approved SLOs.

Documentation only on the existing `Coordination` branch. No source code, SQL/DDL, schema, migrations, tests, CI/workflows, infrastructure, deployment, database state, workers, customer data, `main`, CORE branches or Issue #174 are modified. No branch or PR is created. No implementation or test execution is started.

**Disposition:** loaded recovery capacity and post-recovery stability are now independent, measurable gates. The 10,000/min target is demonstrated only while backlog and eligible work exist; after Q0, PASS depends on keeping up with actual ingress for three consecutive minutes while backlog remains at or below Q0.
