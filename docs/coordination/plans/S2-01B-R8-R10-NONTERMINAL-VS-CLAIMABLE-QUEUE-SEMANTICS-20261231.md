# S2-01B-R8-R10 — Nonterminal backlog vs claimable queue semantics

**Date:** 2026-12-31  
**Branch:** `Coordination` only  
**Parent HEAD:** `1da0884a92be5075673bcbb7de111c1eea2b9ace`  
**Clarifies:** R8-R9 §§5–7 queue-load and active-time semantics  
**Preserves:** R8-R4, R8-R5, R8-R6, R8-R7, R8-R8, R8-R9 and audit reports  
**Status:** DOCUMENTATION-ONLY PROPOSED SEMANTICS — NO IMPLEMENTATION OR TEST AUTHORIZATION

## 1. Purpose and precedence

R8-R10 resolves the ambiguity between:

- `Q_nonterminal`: all unique logical queue events that have not reached a durable terminal state, including queued, leased and in-flight work; and
- `Q_claimable`: unique logical events that can actually be acquired by the applicable worker cohort at the measurement instant under the current lease, retry, policy, scope and capacity rules.

These quantities answer different questions and MUST NOT be substituted for one another:

- R8-R4 backlog, recovery throughput and terminal-drain accounting use `Q_nonterminal`.
- Fairness opportunity/load and the R8-R7 `Q ≥ n` condition use `Q_claimable`, with the cohort-feasibility condition defined below.
- R8-R9 per-worker active service time uses the worker-specific claimability predicate `Q_claimable_i > 0`, subject to the valid-lease exhaustion rule in §6.
- Lease ownership, concurrency and duplicate-terminalization remain independently measured under R8-R5.

R8-R10 is an additive clarification. It does not edit or replace any predecessor. If a prior document uses an unqualified symbol `Q` in a fairness context, read it as `Q_claimable`; if it uses `Q` in R8-R4 backlog/recovery/terminal-drain accounting, read it as `Q_nonterminal`. The two symbols must be reported separately in every qualification trace.

All definitions, numerical limits and acceptance rules below are **proposed qualification criteria**, not measured properties, deployed implementation facts or approved production SLOs. This document does not establish that the current service exposes the required state or instrumentation.

## 2. Canonical event identity and queue state

### 2.1 Counting unit

The counting unit is one unique logical queue event, identified by an immutable event ID within a source epoch. Retries, claim attempts, lease renewals, delivery attempts, worker observations and duplicate records do not create additional logical events.

Every event record must expose, or be reconciled to:

- immutable event ID and source epoch;
- current durable lifecycle state;
- terminal disposition, if any;
- lease ID, owner worker ID, acquired-at and expiry-at, if leased;
- retry/delay eligibility time, if applicable;
- policy/scope version and the cohort workers permitted to claim it;
- source commit/order evidence and R8-R9 time interval;
- the state-transition sequence and event-time watermark.

Missing or conflicting identity/state evidence makes the affected measurement INCONCLUSIVE. It must not be resolved by counting attempts as events.

### 2.2 State partition

For a fixed queue scope and instant t, each unique event is in exactly one canonical state:

1. **QUEUED-CLAIMABLE** — nonterminal, due, policy-eligible and currently acquirable by at least one applicable cohort worker; no valid active lease prevents acquisition.
2. **LEASED** — nonterminal with one valid active lease; unavailable for another claim until release, expiry/reclaim or terminalization.
3. **IN-FLIGHT** — nonterminal and actively being processed under its valid lease; unavailable for another claim.
4. **DELAYED/RETRY-WAIT** — nonterminal but not yet eligible for claim under its durable retry/not-before rule.
5. **BLOCKED/QUARANTINED** — nonterminal but not currently claimable due to a durable policy, dependency, security or quarantine state.
6. **TERMINAL** — durably completed, failed-terminal, cancelled-terminal or otherwise terminal under the frozen state machine.

LEASED and IN-FLIGHT may be separate operational labels or one implementation state with a processing substate; for counting they are both leased/nonterminal and never claimable by another worker while the lease is valid.

The state partition is mutually exclusive at one authoritative measurement instant. If the underlying implementation has additional states, the qualification mapping must classify each one explicitly into exactly one partition above before measurement. Unknown states are INCONCLUSIVE, not implicitly claimable or terminal.

## 3. Formal queue quantities

Let E(t) be the set of unique logical event IDs in the selected queue scope at time t. Let N(e,t) mean event e is nonterminal at t.

### 3.1 Full nonterminal backlog — Q_nonterminal

`Q_nonterminal(t) = |{ e ∈ E(t) : N(e,t) }|`

This includes every QUEUED-CLAIMABLE, LEASED, IN-FLIGHT, DELAYED/RETRY-WAIT and BLOCKED/QUARANTINED event exactly once. It excludes only durably terminal events.

Consequences:

- Acquiring a lease does not reduce `Q_nonterminal`.
- Moving from LEASED to IN-FLIGHT does not change `Q_nonterminal`.
- Lease renewal does not change `Q_nonterminal`.
- Lease expiry/reclaimability does not change `Q_nonterminal`.
- Release back to queued does not change `Q_nonterminal`.
- A durable terminal transition decrements `Q_nonterminal` exactly once.
- A retry or reclaim after a nonterminal attempt does not add a second logical event.

This is the R8-R4 queue/backlog accounting quantity. R8-R4's `Q(t)=Q(start)+A−C` must be interpreted using this definition: A is unique accepted logical arrivals, C is unique durable terminal transitions, and Q is `Q_nonterminal`. Leased/in-flight events remain in Q until terminal. Attempts, claims, lease expirations and retries are not C.

### 3.2 Claimable set and Q_claimable

Let W be the frozen fairness cohort. Let `Eligible(e,i,t)` mean event e is eligible for worker i under the frozen policy/scope, retry timing, priority and worker-specific rules at t.

Let `Acquirable(e,i,t)` mean that a claim transaction by worker i could successfully acquire e at t, including any atomic reclaim path for an expired lease, without violating uniqueness, scope, lease or concurrency constraints.

Define the worker-specific claimable set:

`C_i(t) = { e ∈ E(t) : N(e,t) AND Eligible(e,i,t) AND Acquirable(e,i,t) }`

and:

`Q_claimable_i(t) = |C_i(t)|`

Define the cohort claimable union:

`C_W(t) = ⋃(i ∈ W) C_i(t)`

`Q_claimable(t) = |C_W(t)|`

Each logical event is counted once in `Q_claimable`, even if multiple workers could claim it. It is not multiplied by the number of eligible workers.

An event is Acquirable only if a claim/reclaim transaction could acquire it at the instant under the authoritative lease and policy state. A timestamp that appears expired in a stale cache is insufficient. If expiry has passed but the implementation still prevents an atomic reclaim due to a valid lock, unresolved lease state or policy condition, it is not counted as claimable until acquisition is actually possible.

`Q_claimable` excludes:

- events with a valid unexpired lease held by any worker;
- in-flight events under a valid lease;
- events whose retry/not-before time has not arrived;
- events blocked or quarantined from the cohort;
- events outside every cohort worker's scope;
- events whose lease state or acquisition eligibility cannot be proven.

An expired event that is atomically reclaimable under the authoritative claim path is included, even if a background cleanup job has not yet rewritten its display state. Claimability is about successful acquisition semantics, not a cosmetic state label.

### 3.3 Cohort feasibility — M_W

A scalar `Q_claimable ≥ n` alone does not prove that n workers can each claim a distinct event: all n events might be eligible only for one worker, or the eligibility graph might have a bottleneck.

Define a bipartite graph at t with cohort workers on one side and distinct claimable event IDs on the other; edge (i,e) exists exactly when e ∈ C_i(t). Let:

`M_W(t) = maximum matching cardinality of this graph`

This is the maximum number of distinct claimable events that can be assigned simultaneously to distinct cohort workers without assigning one event twice.

For the R8-R7 fairness-load fixture with n fixed cohort workers, the proposed continuously loaded condition is therefore BOTH:

- `Q_claimable(t) ≥ n`; and
- `M_W(t) = n`.

All n cohort workers must also be ready and have the configured claim capacity. This matching condition prevents a nominal global count from hiding worker-specific unavailability or event-eligibility bottlenecks.

If the implementation cannot provide sufficient event-to-worker eligibility evidence to calculate `M_W`, the strict fairness-load condition is unproven and the result is INCONCLUSIVE. Do not approximate the matching cardinality with `Q_nonterminal`, raw row count, or total number of worker-event eligibility pairs.

## 4. State transitions and their effect on both quantities

The following table defines the expected accounting effect for one logical event. “+1/−1” is a change in the corresponding count; actual aggregate effects depend on the event's eligibility edges.

| Transition | Q_nonterminal | Q_claimable / matching | Required interpretation |
|---|---:|---:|---|
| New accepted event → QUEUED-CLAIMABLE | +1 | +1 if at least one cohort worker can acquire it; matching may increase | One unique arrival. |
| QUEUED-CLAIMABLE → LEASED by worker i | 0 | −1 if no other acquisition path remains; remove event's worker edges | Claim does not drain backlog. |
| LEASED → IN-FLIGHT | 0 | 0 | Same valid lease; still nonterminal and unavailable. |
| Lease renewal | 0 | 0 | Must preserve one valid lease; no new event. |
| LEASED/IN-FLIGHT → released/requeued | 0 | +1 if now acquirable; update worker edges | No terminal completion. |
| Valid lease expires and event becomes atomically reclaimable | 0 | +1 for workers allowed to reclaim; matching may increase | No cleanup-job dependency if atomic reclaim is available. |
| Expired lease is reclaimed by worker j | 0 | −1 if no other claim path remains | Same event ID; new lease ID/epoch as required. |
| Retryable failure → DELAYED/RETRY-WAIT | 0 | −1 until not-before time | Event remains in full backlog. |
| DELAYED/RETRY-WAIT → claimable after due time | 0 | +1 if acquisition is possible | Not a new arrival. |
| QUEUED/LEASED → BLOCKED/QUARANTINED | 0 | Remove affected worker edges; may reduce union/matching | Remains nonterminal. |
| BLOCKED/QUARANTINED → claimable | 0 | Add eligible worker edges; union/matching may increase | Requires authoritative unblock evidence. |
| Any nonterminal state → durable terminal | −1 | −1 if it was claimable; otherwise 0 | Decrement backlog once; terminal identity is immutable. |
| Duplicate terminal attempt or retry after terminal | 0 | 0 | Must not decrement or count twice; duplicate terminalization is a failure under R8-R5. |

Transitions must be measured from durable state/commit evidence using the R8-R9 authority, source ordering, clock uncertainty and watermarks. An observed application log without durable state correlation is not sufficient.

## 5. Which quantity controls each R8 criterion

| Criterion | Governing quantity | Rule |
|---|---|---|
| R8-R4 total backlog and queue conservation | `Q_nonterminal` | Includes queued + leased + in-flight + delayed + blocked nonterminal events. |
| R8-R4 loaded recovery and 10,000/min terminal throughput | `Q_nonterminal` | Throughput gate applies while `Q_nonterminal > Q0` and enough eligible nonterminal work exists to keep workers fed, as defined by R8-R4. Count unique durable terminal transitions. |
| R8-R4 post-Q0 stability | `Q_nonterminal` | Preserve three consecutive one-minute windows with `C_i ≥ A_i` and ending `Q_nonterminal_i ≤ Q0`. |
| R8-R7 fairness-load `Q ≥ n` | `Q_claimable` **and** `M_W=n` | Require `Q_claimable ≥ n` and a matching of n distinct events to n cohort workers continuously. |
| R8-R9 per-worker active service time | `Q_claimable_i` | Worker i's active clock advances only while worker i is ready and `Q_claimable_i>0`; valid-lease exhaustion pauses it under §6. |
| R8-R7 loaded ten-minute fixture | `Q_claimable`, `M_W`, readiness | Require the full cohort ready, `Q_claimable≥n`, `M_W=n` continuously over all ten fixed windows. No stitching across a real load gap. |
| R8-R5 active lease uniqueness and bounded in-flight work | Lease records and `Q_nonterminal` | Prove at most one valid lease per event, bounded batches/in-flight count, and no duplicate terminal transitions. |
| R8-R6/R8-R7 distribution | Successful unique claims by fixed cohort | Claim counts and expected shares are not calculated from backlog counts or lease occupancy. |

A large `Q_nonterminal` does not prove fairness load: the backlog may consist entirely of leased, delayed or blocked work. Conversely, a small `Q_claimable` does not mean the R8-R4 backlog has drained if many events remain leased/in-flight.

## 6. Active-time semantics and lawful lease exhaustion

### 6.1 Per-worker active clock

For worker i, retain R8-R9's active-time coordinate but make its queue predicate explicit:

`dτ_i(t) = 1[Ready_i(t) AND Q_claimable_i(t) > 0] × dt`

Here `Ready_i` retains R8-R9's worker-health, running/enabled, free configured claim/execution slot and resource-budget requirements. Queue load and worker readiness remain separate dimensions.

The active clock advances only while the worker is ready and at least one event is actually claimable by that worker. It pauses when there is no such event, but the reason must be classified; the pause is not itself a fairness PASS.

For the strict R8-R7 ten-window fixture, this per-worker predicate is not enough on its own: `Q_claimable ≥ n`, `M_W=n`, and continuous readiness for every cohort member must all hold. Therefore the strict fixture has no lease-exhaustion pause. If its load/matching condition drops, the fixture is not a fairness PASS.

### 6.2 Lawful active-lease exhaustion

A no-claimable-event interval may be classified **LAWFUL_LEASE_EXHAUSTION** only when all of the following are proven:

1. The event(s) that would otherwise be eligible for worker i are unavailable solely because each has a valid, unexpired lease.
2. Each blocking lease has a unique lease ID and one valid owner; no duplicate valid lease exists.
3. The lease owner is demonstrably live and within the frozen worker/resource limits.
4. Lease age, expiry, heartbeat/progress and renewal behavior comply with the predeclared lease policy and configured maximum lease duration/renewal budget.
5. No event is already expired and atomically reclaimable; if reclaim is possible, that event is claimable and must be included in `Q_claimable_i`.
6. No policy, scope, priority, worker-specific eligibility or scheduler decision other than the valid lease prevents worker i from acquiring the event.
7. The evidence covers the entire interval with R8-R9 watermarks and no unresolved event/lease transition.

During a proven lawful exhaustion interval, `τ_i` pauses and resumes with its previous remaining budget when an event becomes claimable. It does not reset. No claim is counted and no PASS is awarded for the paused interval.

### 6.3 Not lawful exhaustion: scheduler starvation or lease defect

The following conditions MUST NOT be treated as a lawful pause:

- A worker has a claimable event but the scheduler repeatedly allocates all claim opportunities to another worker.
- The scheduler's ordering/priority/partition policy makes an otherwise eligible event inaccessible to a cohort member without a valid lease reason.
- A lease has expired and the event is atomically reclaimable, but cleanup/reclaim scheduling delays access.
- A lease owner is dead, stalled beyond the permitted heartbeat/progress interval, or renewing without the required progress.
- A worker or scheduler reserves/leases more events than the frozen per-worker or global in-flight limit.
- A worker monopolizes claim operations or lease ownership in a manner that violates R8-R5/R8-R7 fairness distribution.
- A lease is valid only according to a stale cache/replica, not authoritative acquisition state.
- The measurement source cannot prove whether an event is leased, expired, claimable or eligible.

If `Q_claimable_i>0` and worker i remains ready but does not receive a claim within the R8-R7 active-time limit, this is a fairness gap, not lease exhaustion. If lease/policy evidence is incomplete, classify INCONCLUSIVE rather than assuming lawful exhaustion.

### 6.4 Aggregate lease exhaustion and fairness fixture

When all remaining nonterminal events are under valid active leases and no event is currently claimable, `Q_nonterminal` may remain positive while `Q_claimable=0`. This is a legitimate distinction, not an accounting contradiction.

Outside the strict loaded fixture, a worker's active clock may pause only under §6.2. Inside the strict R8-R7 fixture, a sustained loss of `Q_claimable≥n` or `M_W=n` interrupts the required continuously loaded condition:

- If caused by the system's lease batching, monopolization, invalid/stale lease handling or failure to make the specified offered load claimable: FAIL the selected fairness fixture.
- If caused solely by the harness failing to maintain the required claimable supply, with no system fault demonstrated: INCONCLUSIVE and repeat.
- It is never PASS by pausing the ten-minute fixture and stitching separate loaded fragments together.

## 7. Measurement protocol and evidence

At each measurement instant, the authority must capture one consistent logical snapshot or a transactionally reconciled cut containing:

- unique event IDs and canonical states;
- `Q_nonterminal` and state-partition counts;
- `Q_claimable_i` for every cohort worker;
- `Q_claimable` as the distinct union count;
- the worker-event eligibility edges or sufficient source evidence to calculate `M_W`;
- lease IDs, owners, acquisition/expiry times, renewal/progress evidence and reclaimability;
- worker readiness/capacity state;
- policy, scope, priority and retry/not-before versions;
- source commit positions, authority sequence, monotonic time intervals and uncertainty;
- source watermarks and late-event reconciliation status.

Counts must reconcile:

`Q_nonterminal = Q_queued_claimable + Q_leased + Q_in_flight + Q_delayed + Q_blocked`

where each logical event appears in exactly one partition and `Q_queued_claimable` is the canonical unleased claimable state count. This partition identity is a state-count reconciliation; it does not assert that every queued event is claimable by the fairness cohort. The separate `Q_claimable` is derived from the eligibility/acquisition graph and may be lower than the queued-state count.

For every event transition, record the before/after state and expected delta in both quantities. For every claim attempt, record whether it committed, which unique event/lease it acquired, the worker, the authoritative commit event and the resulting change in claimable edges. A failed claim attempt is not a successful claim and does not change the unique event count.

Sampling alone is insufficient to prove a continuous `Q_claimable≥n` or `M_W=n` condition if a short-lived dip could occur between samples. Qualification requires complete ordered transition evidence (or an equivalent authoritative continuous-state proof) over the interval. Any unobserved gap, watermark gap, ambiguous lease expiry or unmatched source position makes the affected interval INCONCLUSIVE.

The R8-R9 event-time watermark, commit capture, pairwise uncertainty and pre-roll/post-roll requirements remain mandatory. A stale snapshot cannot be used to keep a claimable event in the count after it has been leased.

## 8. Deterministic boundary scenarios and dispositions

Assume a frozen cohort of n=10 unless a row states otherwise. PASS/FAIL refers to the specified criterion only; R8-R4/R8-R5/R8-R7 gates remain independent.

| # | Scenario | Q_nonterminal | Q_claimable / M_W | Required disposition |
|---|---|---:|---:|---|
| 1 | Ten queued events, each claimable by all ten ready cohort workers; distinct assignment exists. | 10 | 10 / 10 | Fairness load condition PASS at this instant. |
| 2 | Ten events total; nine are under valid active leases, one is unleased and claimable by all workers. | 10 | 1 / 1 | No R8-R7 loaded fairness PASS; if leases are lawful, per-worker active clocks pause only where Q_claimable_i=0. |
| 3 | Ten events; all ten validly leased/in-flight, owners live and within lease limits. | 10 | 0 / 0 | Lawful lease exhaustion may pause active service clocks outside the strict fixture; strict ten-window fixture FAIL if system-generated, INCONCLUSIVE if harness supply failure. |
| 4 | Ten events; all leased but one lease has expired and can be atomically reclaimed. | 10 | At least 1 / as graph permits | Expired event is claimable; do not pause worker clock on its account. |
| 5 | One hundred nonterminal events; 100 are delayed until later. | 100 | 0 / 0 | R8-R4 backlog remains 100; no fairness load. |
| 6 | One hundred nonterminal events; 90 leased, 10 queued and claimable with a full matching of ten workers. | 100 | 10 / 10 | Fairness load condition PASS at this instant; R8-R4 backlog remains 100. |
| 7 | Ten claimable events, but all ten are eligible only for worker 1. | 10 | 10 / 1 | FAIL strict cohort feasibility; raw Q_claimable count alone is insufficient. |
| 8 | Ten claimable events and matching size 10, but worker 7 is not ready. | 10 | 10 / 10 | FAIL strict continuous-ready cohort fixture; do not shrink cohort. |
| 9 | Q_nonterminal=500, but every event is blocked/quarantined. | 500 | 0 / 0 | R8-R4 backlog remains 500; no fairness opportunity. |
| 10 | Worker i has one claimable event continuously but scheduler gives all claims to worker j for >60s active time. | positive | Q_i>0 | FAIL worker i starvation; not lease exhaustion. |
| 11 | Worker i has no claimable event because all otherwise eligible events are validly leased by live workers within lease bounds. | positive | Q_i=0 | LAWFUL_LEASE_EXHAUSTION; pause τ_i, retain remaining budget, no PASS for pause. |
| 12 | Worker i has no claimable event because the only matching event is held by a dead worker under a stale unexpired lease beyond permitted liveness/lease policy. | positive | 0 until reclaim | FAIL lease/reclaim policy if proven; INCONCLUSIVE if owner/lease state cannot be proven. Not lawful pause. |
| 13 | Event moves QUEUED→LEASED. | unchanged | Decreases if no other claim path | Q_nonterminal unchanged; claimable opportunity decreases. |
| 14 | Event moves LEASED→IN-FLIGHT. | unchanged | unchanged | No backlog drain and no new claim opportunity. |
| 15 | Event lease released to queue and becomes acquirable. | unchanged | Increases | No new arrival; claimable opportunity restored. |
| 16 | Event transitions to durable terminal exactly once. | Decreases by one | Decreases by one only if it was claimable | Count one unique terminal completion; no attempt-based counting. |
| 17 | Retryable attempt fails; event enters delayed retry. | unchanged | Decreases until due | Still part of R8-R4 backlog; not fairness-load. |
| 18 | Delayed retry becomes due and atomically claimable. | unchanged | Increases | Existing event becomes claimable; not a new arrival. |
| 19 | A valid lease is renewed within predeclared max duration with owner progress. | unchanged | unchanged | Still unavailable to other workers; renewal must not reset unrelated worker fairness clocks absent evidence of lawful exhaustion. |
| 20 | A valid lease is renewed indefinitely without progress or beyond the frozen renewal budget. | unchanged | May remain zero | FAIL lease policy/fairness if proven; never classify as lawful exhaustion. |
| 21 | Ten claimable events exist, but eligibility graph has maximum matching 9. | 10+ | 10+ / 9 | FAIL strict loaded cohort feasibility if caused by system policy; INCONCLUSIVE if eligibility evidence is missing. |
| 22 | A claimable event is seen only on a lagging replica after authoritative lease commit. | depends | Must exclude it | Exclude stale event; if authoritative state cannot be established, INCONCLUSIVE. |
| 23 | Q_nonterminal drops below Q0 because ten events are leased, not terminal. | may remain >Q0 | may be 0 | R8-R4 Q has not drained; do not treat leases as terminal throughput. |
| 24 | Queue event disappears from query but no durable terminal transition exists. | unresolved | unresolved | INCONCLUSIVE; never decrement Q_nonterminal from absence in a query. |

## 9. PASS / FAIL / INCONCLUSIVE rules

### 9.1 PASS — criterion-specific only

A fairness-load interval may PASS only when all of the following are proven continuously over the complete interval:

- `Q_claimable(t) ≥ n`;
- `M_W(t)=n`;
- every frozen cohort worker is ready and has claim capacity;
- source event/lease/policy state is complete, ordered and reconciled;
- no unobserved transition interval or watermark gap exists;
- R8-R9 time uncertainty and boundary rules are satisfied.

A per-worker active-service interval may PASS only when the R8-R7 claim deadline/gap rules are satisfied in active time and every pause is backed by a proven lawful state predicate. A lawful pause is neutral elapsed service time, not evidence of fairness success.

R8-R4 backlog/throughput PASS is evaluated separately using `Q_nonterminal`, unique arrivals and unique terminal completions. A fairness PASS does not imply a recovery/stability PASS, and vice versa.

### 9.2 FAIL

FAIL the relevant criterion when complete authoritative evidence proves any of the following:

- A loaded fairness interval has `Q_claimable<n` or `M_W<n` due to system-controlled lease batching, scheduler policy, monopolization, stale lease handling or inability to expose the required shared claimable supply.
- A ready worker has `Q_claimable_i>0` but misses the R8-R7 active-time service deadline/gap.
- The scheduler repeatedly allocates claim opportunities unfairly while events are claimable by the starved worker.
- A purported lease-exhaustion pause violates §6.2 (expired/reclaimable lease, dead/stalled owner, overlong renewal, duplicate lease, out-of-policy reservation).
- A fixed cohort member becomes not-ready during the required strict ten-window fixture due to a system failure.
- Duplicate valid leases, duplicate terminalization or unbounded in-flight claims violate R8-R5.
- R8-R4 terminal throughput/stability criteria fail when measured against `Q_nonterminal`.

### 9.3 INCONCLUSIVE

INCONCLUSIVE, never PASS, when:

- event IDs, state partition, lease ownership/expiry, worker readiness or eligibility edges are missing or contradictory;
- `M_W` cannot be calculated from complete eligibility evidence;
- a source watermark is absent, delivery delay is unbounded, or late events remain unreconciled;
- clock uncertainty straddles a boundary/deadline under R8-R9;
- a snapshot is stale or no consistent logical cut can be established;
- the harness fails to maintain the required offered claimable load, without proof of a system failure;
- the only apparent starvation/exhaustion distinction depends on unproven lease owner liveness or policy state.

INCONCLUSIVE must not be converted to PASS by excluding the affected worker, changing the cohort, substituting `Q_nonterminal`, resetting an active-time budget, or treating missing state as an empty queue.

## 10. Compatibility with R8-R4 through R8-R9

- **R8-R4:** `Q_nonterminal` remains the sole backlog/conservation variable for recovery and stability. Leased/in-flight events remain counted until durable terminalization. No change to 10,000/min loaded recovery, final partial-window arithmetic, post-Q0 stability, or 100k backlog objective.
- **R8-R5:** one valid lease per event, actual ≥10 concurrent workers for selected SKIP LOCKED path, bounded batches/in-flight work, fair claiming, no duplicate terminalization. `Q_claimable` is computed after authoritative lease exclusion/reclaimability.
- **R8-R6:** eligible-worker definition and fair distribution evidence remain; no worker is removed from the fixed cohort because its claimable set temporarily becomes empty.
- **R8-R7:** dedicated one-event fairness granularity, per-window and cumulative one-event deviations, fixed ten-window loaded fixture and `Q≥n` preserved. R8-R10 makes the fairness Q explicit as `Q_claimable` and adds `M_W=n`.
- **R8-R8:** half-open `[start,end)` windows, exact boundary ownership and inclusive ≤60-second gap retained.
- **R8-R9:** common measurement authority, event-time watermarks, pairwise uncertainty, pre/post-roll and active-time framework retained. The queue predicate is clarified to `Q_claimable_i>0`; full backlog remains `Q_nonterminal`.
- Audit reports and predecessor documents are not edited by this addendum.

## 11. Required future evidence and current status

A future qualification must produce a time-aligned event trace containing both queue counts, state partition, eligibility graph/matching, worker readiness, lease owner/expiry/progress, claim commits, terminal commits, source positions and watermarks. It must show that `Q_nonterminal` conservation reconciles independently of claimability and that every claimed lawful pause satisfies §6.2.

No such measurements are asserted here. Current status remains:

- R1–R4: **OPEN/BLOCKER**.
- D1–D10: **PENDING**.
- W-3/TC physical topology: **UNVERIFIED**.
- AUDIT-008/009: **OPEN**.
- Customer-data admission: **NO-GO**.
- Implementation: **NOT AUTHORIZED**.
- PG16/PG17 tests: **NOT RUN**.
- R8-20: conditional P1, **NOT RUN / NOT PASSED**.
- R8-R4/R8-R7/R8-R9 criteria: no new measured PASS established by this document.

## 12. Change boundary and disposition

This is one documentation-only addendum on the existing `Coordination` branch. It does not authorize or perform changes to code, SQL/DDL, schemas, migrations, tests, CI, infrastructure, deployment, databases, workers, customer data, `main`, other branches or CORE. No merge, implementation or test execution is authorized.

**Disposition:** R8-R10 formally separates full nonterminal backlog from actual claimable opportunity, assigns each to its proper R8 acceptance criteria, defines legal lease-exhaustion pauses versus scheduler starvation, and adds deterministic boundary and tri-state acceptance rules. All operational proof, blockers, NO-GO status and restrictions remain outstanding.
