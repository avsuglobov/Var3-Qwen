# S2-01B-R8-R8 — Formal time-boundary semantics for R8-R7 fairness qualification

**Date:** 2026-12-31  
**Branch:** `Coordination` only  
**Required parent HEAD:** `ac322b871a9ab4584ffc7f0d48e670d32f79ae0c` (R8-R7)  
**Status:** DOCUMENTATION-ONLY NORMATIVE CLARIFICATION — NO IMPLEMENTATION AUTHORIZATION

## 1. Purpose, precedence and non-relaxation

This addendum makes the time semantics of R8-R7 executable as an unambiguous acceptance specification. It addresses fixed-window ownership, exact 60-second boundaries, continuous rolling evaluation, initial/final starvation gaps, ten-window aggregation, eligibility transitions, timestamp precision and clock integrity.

R8-R8 does not replace or relax R8-R7. All R8-R7 requirements remain cumulative and mandatory: at least 10 concurrently eligible workers; continuously sufficient loaded queue; one-event fairness claim granularity and `B_cfg ≤ 1`; per-window and ten-window cumulative deviation of at most one event; per-worker service deadline of at most 60 seconds; immutable predeclared weights and eligibility policy; weighted minimum expected share; unique leases, bounded in-flight claims and no duplicate terminal transitions. R8-R5's lease uniqueness, worker concurrency, boundedness and terminalization criteria remain in force. R8-R4's loaded-recovery throughput and post-`Q0` stability gates remain independent.

Where this addendum specifies a boundary convention more precisely, it controls interpretation of R8-R7's existing rule; it does not introduce a more permissive threshold. In particular, a measured inter-claim gap of exactly 60 seconds is permitted because R8-R7 sets the maximum gap to **≤60 seconds**. Any gap greater than 60 seconds fails.

## 2. Normative time model

### 2.1 Time units and interval notation

- The qualification time unit is one SI second; the starvation limit is exactly 60 seconds (60,000 milliseconds).
- All interval endpoints and claim timestamps are represented on one common, monotonic measurement timeline, with an associated UTC mapping for audit and cross-system correlation.
- A fixed measurement window is **half-open**: `[start, end)`. It includes an event whose canonical timestamp equals `start`, excludes an event whose timestamp equals `end`, and has duration `end − start`.
- Consecutive windows are contiguous: `W_j=[T_j,T_{j+1})` and `W_(j+1)=[T_(j+1),T_(j+2))`. There is no gap or overlap. An event exactly at a shared boundary belongs only to the later window.
- Ten consecutive one-minute windows are exactly `[T0,T1), …, [T9,T10)`, where each `T_(j+1)−T_j=60s`; the full run is `[T0,T10)` and lasts exactly 600 seconds. Do not round window boundaries independently.

The half-open convention applies to event counting and fixed-window aggregation. It must not be used to silently turn the R8-R7 elapsed-time deadline `gap ≤ 60s` into a strict `gap < 60s` rule. The rolling/deadline convention is specified separately below.

### 2.2 Canonical claim event

A claim is counted at one canonical successful-acquisition timestamp: the instant the durable lease transaction commits and the event is validly assigned to that worker. A request start, SQL statement start, lock attempt, returned-but-uncommitted row, retry, renewal, heartbeat, duplicate attempt or client receipt time is not a successful claim.

Each successful event claim has one immutable event ID, worker ID, lease ID, canonical timestamp and durable commit evidence. Exactly one such event is counted for that event/lease acquisition. A later reclaim is a new claim attempt and is recorded separately; it does not erase the earlier timestamp or permit duplicate simultaneous valid leases. Terminal throughput continues to count unique durable terminal transitions only, under R8-R4/R8-R5.

For deterministic boundary ownership, the canonical timestamp is the database/transaction authority's commit timestamp captured at the successful durable lease transition—not a worker-supplied timestamp. If the storage system cannot provide a reliable commit-order timestamp, the run is INCONCLUSIVE until an equivalent authoritative ordering source is specified and evidenced.

### 2.3 Rolling 60-second service deadline

For each worker and each uninterrupted eligibility episode during which the shared queue is non-empty, enforce all of the following:

1. **Initial service deadline:** the first successful claim must occur no later than 60 seconds after the episode's effective eligibility start.
2. **Inter-claim deadline:** for every pair of consecutive successful claims in that episode, `t_(i+1) − t_i ≤ 60s`.
3. **Continuous rolling evaluation:** evaluate the elapsed-time service condition at every point in the measured eligible/non-empty timeline, not merely at the ten fixed minute boundaries. A practical equivalent is to verify the initial, every inter-claim and every final gap, using the exact timestamps; do not sample only at integer seconds or minute boundaries.
4. **Final service deadline:** if the episode remains eligible with non-empty queue through the observation end, the time from the last successful claim to the observation end must be no greater than 60 seconds. If the worker becomes ineligible or the queue becomes empty earlier, close/censor the episode at that exact transition under §5; do not invent a claim or extend the interval.

This deadline formulation is the normative meaning of R8-R7's rolling 60-second minimum-service rule. For a rolling interval written as `(t,t+60s]`, a claim at its right endpoint counts; a claim at its left endpoint does not. Thus a claim exactly 60 seconds after the preceding claim satisfies the deadline. The equivalent gap test is authoritative and avoids the mathematical ambiguity that would arise if every arbitrarily shifted half-open interval `[t,t+60s)` were required to contain an event: that stronger formulation would reject a gap of exactly 60 seconds, contradicting R8-R7's explicit `≤60s` maximum. Fixed count windows remain `[start,end)` regardless.

## 3. Boundary cases and required outcomes

| Case | Normative treatment | Result |
|---|---|---|
| Consecutive claims separated by exactly 60s | Deadline is inclusive: `gap=60s` meets `≤60s`. A claim at the deadline is timely. | PASS for this gap |
| Consecutive claims separated by more than 60s | Any positive excess, however small at the declared precision, violates the deadline. | FAIL |
| First claim exactly at `eligibility_start+60s` | Initial deadline is inclusive. | PASS for initial gap |
| No claim by `eligibility_start+60s`, with eligible worker and non-empty queue | Initial deadline expires. | FAIL |
| Last claim exactly 60s before a continuously eligible, non-empty observation end | Final deadline is met. | PASS for final gap |
| Last claim more than 60s before that end | Final starvation gap exceeds the limit. | FAIL |
| Claim timestamp exactly equals fixed-window `start` | Included in that window. | Count once in current window |
| Claim timestamp exactly equals fixed-window `end` | Excluded from ending window; included at the next contiguous window's `start`. | Count once in next window |
| No event at a shared boundary | No synthetic event is created; adjacent windows remain contiguous. | No gap/overlap; assess actual claims and deadlines |
| Event timestamp lies strictly inside one window | Belongs to that unique half-open window. | Count once |
| Missing event timestamp or unresolved ordering at a boundary | Cannot assign the event reliably to a window or evaluate its gap. | INCONCLUSIVE; never PASS |
| Eligibility starts or ends exactly at a window boundary | Transition is applied at that instant; the half-open interval assigns the instant to the later eligibility state. | Apply §5; no double counting |
| Eligibility changes inside a window | Split eligible worker-time at the exact transition; retain event ownership by claim timestamp. | Recompute; missing transition evidence is INCONCLUSIVE |
| Measurement gap or missing clock/queue/eligibility sample | Cannot prove uninterrupted eligibility, queue load or deadlines across the gap. | INCONCLUSIVE; full affected qualification run must be repeated |
| Queue is measured empty | Pause the R8-R7 starvation clock only for the precisely evidenced empty interval; it does not count as loaded fairness time. | Run is INCONCLUSIVE unless ten consecutive complete loaded windows still exist |
| Queue depth is unknown | Do not assume non-empty or empty. | INCONCLUSIVE |

A gap of 60 seconds is not a grace period after a known failure: the exact deadline instant is the final permitted instant. If no claim has committed by that instant, the deadline is missed. A timestamp rounded down or up so that a true gap greater than 60 seconds appears to equal 60 seconds is invalid measurement evidence.

## 4. Ten consecutive windows, overlap and aggregation

### 4.1 Fixed-window ownership

For each worker and each fixed window `W_j=[T_j,T_(j+1))`, count claims whose canonical timestamps satisfy `T_j ≤ t < T_(j+1)`. The same event claim may appear in exactly one fixed window. The full-run set is the disjoint union of the ten window sets; do not separately add boundary events to both adjacent windows.

For every complete loaded minute, retain R8-R7's conditions:
- at least 10 continuously eligible workers and `Q(t)≥n` throughout the interval;
- at least `n` unique valid claims in the minute;
- per continuously eligible worker, `|X_ij − K_j p_ij| ≤ 1 event`;
- `B_cfg≤1` event per claim operation during the dedicated fairness qualification;
- all worker service deadlines in §2.3 satisfied.

A claim at `T_(j+1)` contributes to `K_(j+1)` and the next window's worker count, never to `K_j`. A missing claim at the boundary is simply no claim; do not carry a count, create a placeholder or shift a boundary to make a window pass.

### 4.2 Cumulative ten-window calculation

For the exact full run `[T0,T10)`, calculate:
- `KΣ = Σ(j=0..9) K_j`;
- `X_iΣ = Σ(j=0..9) X_ij`;
- `E_iΣ` as the worker's eligible seconds within the full run, split at every evidenced eligibility transition;
- `p_iΣ = (w_i E_iΣ) / Σ_k(w_k E_kΣ)`, using immutable predeclared weights;
- cumulative deviation `|X_iΣ − KΣ p_iΣ| ≤ 1 event` for every worker covered by the qualification.

The ten-window cumulative calculation is performed once over the entire `[T0,T10)`; it is not reset at minute boundaries and must not be computed as the sum of ten independently rounded expected shares. Retain full-precision values for `p` and `S` until the final comparison. Only observed event counts are integers.

The per-window one-event bound and cumulative one-event bound are both mandatory. Passing one does not compensate for failing the other. The R8-R7 weighted service floor `K_j p_ij≥1` for every continuously eligible worker in each loaded minute remains mandatory; a low weight cannot be excused by averaging across ten minutes.

### 4.3 Window crossing and observation boundaries

Claim gaps are evaluated on the ordered claim timeline, not reset at `T1…T9`. If a worker's preceding claim is in one window and its next claim is in the next window, compute the actual elapsed gap across the boundary. The same applies across all nine internal boundaries.

To evaluate the first and last gaps without truncation:
- capture a **pre-roll** canonical claim timestamp for each worker whose eligibility and non-empty queue began before `T0`, sufficient to establish whether the claim-to-`T0` service deadline was already exceeded;
- capture all claims and state transitions through `T10`;
- if the worker remains eligible and the queue remains non-empty at `T10`, continue a **post-roll** observation until its final deadline is either met by a claim or expires;
- include pre-roll/post-roll records only for gap evaluation, not in the ten-window `KΣ`, `X_iΣ` or per-window counts.

If an episode begins exactly at `T0`, its initial gap begins at `T0`. If it ends exactly at `T10` due to a real eligibility or empty-queue transition, close it at that exact timestamp. If the observation merely stops at `T10` while the worker remains eligible and the queue remains non-empty, `T10` is not an eligibility end: the final gap must be observed in post-roll. Missing pre-roll or post-roll evidence makes the affected result INCONCLUSIVE, not PASS.

## 5. Eligibility and queue-state transitions

### 5.1 Eligibility episodes

An eligibility episode is a maximal contiguous interval during which the worker satisfies every R8-R7 eligibility condition: healthy/running/enabled, available configured claim/execution slot, database connection within pool budget and an eligible shared-queue event. The eligibility policy, worker state, capacity limits and transition reasons must be frozen/documented before the run.

Record each effective eligibility start/end with authoritative timestamp and reason. A worker becoming eligible starts its initial 60-second service deadline immediately; it does not wait for the next fixed minute boundary. A worker becoming ineligible closes the current episode at the effective transition timestamp. If a worker becomes eligible again, that is a new episode with a new initial deadline; do not bridge the ineligible interval or use a claim from the prior episode as its first claim.

A worker that is not continuously eligible for a full fixed window does not qualify as one of the ten continuously eligible workers for that loaded-window fixture. R8-R7's required ten workers must remain concurrently eligible throughout each of the ten loaded windows. Partial eligibility may be recorded for diagnostic/worker-time calculations, but cannot be used to manufacture the required ten-worker concurrency or excuse a missing service deadline within an actual eligibility episode.

If an eligibility transition is missing, delayed, ambiguous or cannot be ordered against a claim, the affected interval is INCONCLUSIVE. Do not retrospectively reclassify a worker as ineligible to erase a starvation gap.

### 5.2 Queue empty/non-empty transitions

The starvation clock is active only while the worker is eligible and the shared queue is non-empty, consistent with R8-R7. Record durable queue-state transitions with timestamps and enough evidence to establish `Q(t)`; do not infer empty periods from lack of claims.

A measured empty interval pauses the service deadline only for its exact duration. When the queue becomes non-empty again, resume the remaining service budget for the same eligibility episode; do not reset an already-consumed portion of the 60-second budget. For example, 40 seconds of eligible/non-empty time before an evidenced empty interval leaves at most 20 seconds of service budget after the queue becomes non-empty again. This pause/resume accounting is the elapsed-time form of the R8-R7 rule and prevents queue-empty intervals from either causing false starvation or resetting the deadline.

An unknown queue state is not an empty queue. Any interval without reliable queue-state evidence cannot be excluded from starvation evaluation and makes the affected run INCONCLUSIVE. An underfilled or empty fixture still cannot count as one of the ten loaded windows; R8-R7's repeat requirement remains.

## 6. Timestamp precision, clock source and integrity

The following are mandatory measurement requirements, not implementation prescriptions:

1. **One authoritative clock domain:** claim commit timestamps, eligibility transitions, queue-state transitions and observation boundaries must be comparable on one authoritative monotonic timeline. Use a single database/transaction clock domain where feasible. If multiple hosts or databases contribute records, provide a proven common timebase and clock-offset/error bounds; unsynchronized worker wall clocks are not acceptable.
2. **Monotonic ordering:** elapsed-time calculations must use monotonic timestamps that cannot move backwards due to NTP step, manual clock change, VM migration or wall-clock correction. Preserve a UTC timestamp mapping for audit, but do not calculate gaps by subtracting independently adjusted wall clocks.
3. **Precision:** store and export timestamps at no worse than **1 millisecond precision**, preferably microsecond precision, without truncation before comparison. Preserve the original precision end-to-end. One millisecond is a recording-resolution ceiling, not permission to round a measured gap down.
4. **Clock uncertainty:** establish and record a maximum absolute clock-mapping/ordering uncertainty of **≤1 millisecond** over the run. For events sourced from different clocks, use the conservative upper bound on elapsed gap, including both endpoint uncertainties. If uncertainty could change whether the 60-second threshold is met, classify the result INCONCLUSIVE and repeat with a qualified clock source; never round an ambiguous result into PASS.
5. **Exact comparisons:** compare integer timestamp units (for example, microseconds or nanoseconds) against exactly 60 seconds. Do not use floating-point rounded seconds, display-formatted timestamps or integer-second sampling for acceptance.
6. **Clock health evidence:** retain source identity, synchronization/offset status, monotonic clock continuity, precision, uncertainty bound and any clock alarms for the entire pre-roll, run and post-roll. A clock step, source change, loss of synchronization or uncertainty excursion invalidates affected measurements.
7. **No worker-clock substitution:** worker-reported timestamps may be retained diagnostically but cannot override canonical durable claim timestamps or authoritative eligibility/queue-state records.

For a qualified common clock with exact canonical ordering, a measured gap of exactly 60,000 ms is PASS. With nonzero cross-clock uncertainty, PASS requires the conservative upper-bound gap to be ≤60,000 ms; if the bound straddles the threshold, the result is INCONCLUSIVE. A conservative lower-bound gap greater than 60,000 ms is FAIL. No uncertainty treatment may turn a proven gap greater than 60 seconds into PASS.

## 7. Missing data, interruptions and result classification

The result vocabulary is strict:

- **PASS:** every applicable R8-R7/R8-R5/R8-R4 condition is demonstrated by complete, internally consistent evidence, including all ten complete loaded windows, every applicable initial/inter-claim/final service deadline, per-window and cumulative deviations, queue depth, eligibility, batch limits, unique leases and terminal transitions.
- **FAIL:** reliable evidence proves any hard criterion was violated, including a gap greater than 60 seconds, missed initial/final deadline, `K=0` or `0<K<n` under the required continuously loaded fixture, `Q(t)<n` in a claimed loaded interval, deviation greater than one event, `B_cfg>1`, insufficient weighted share, fewer than ten concurrently eligible workers, duplicate valid lease or duplicate terminal transition.
- **INCONCLUSIVE:** evidence is missing, incomplete, ambiguous or insufficient to establish PASS or FAIL, including missing timestamps, queue/eligibility gaps, clock uncertainty, interrupted windows, unavailable boundary records, underfilled fixture, missing pre-roll/post-roll or incomplete ten-minute run.

INCONCLUSIVE is never PASS. Do not average across missing windows, interpolate claim events, impute queue depth, assume eligibility, drop inconvenient workers, reset cumulative deviation, shorten the observation, shift boundaries after seeing results or substitute aggregate throughput for per-worker evidence.

A missing or interrupted measurement inside the ten-window loaded run invalidates the ten-window qualification; after the cause is resolved, repeat all ten consecutive loaded windows and the required boundary observations. A proven criterion violation remains FAIL even if a later repeat passes; report both runs rather than overwriting the failure.

## 8. Worked boundary examples

### 8.1 Exact 60-second gap

A worker is continuously eligible and the queue remains non-empty. Its canonical successful claims commit at `12:00:00.000` and `12:01:00.000` on the qualified common clock. The elapsed gap is exactly 60,000 ms. The inter-claim deadline passes. If the second claim is at `12:01:00.001`, the gap is 60,001 ms and fails.

### 8.2 Claim exactly on a fixed-window boundary

Let `W0=[12:00:00,12:01:00)` and `W1=[12:01:00,12:02:00)`. A claim at exactly `12:01:00.000` is excluded from W0 and included once in W1. If there is no claim at that boundary, neither window receives a synthetic count. Starvation gap calculation still spans the boundary using the previous and next actual claims.

### 8.3 Initial and final gaps

If eligibility begins at `12:00:00`, a first claim at `12:01:00` meets the initial deadline; at `12:01:00.001` it fails. If the last claim is at `12:09:00` and the worker remains eligible with non-empty queue through `12:10:00`, the final 60-second deadline is met only if a claim commits by `12:10:00`; otherwise the observation must continue through the deadline. A run that simply stops at `12:10:00` without resolving the final deadline is INCONCLUSIVE.

### 8.4 Eligibility change

If a worker is eligible from `12:00:00` to `12:00:40`, becomes ineligible at `12:00:40`, then becomes eligible again at `12:02:00`, the first episode closes at 40 seconds and the second episode starts a new initial deadline at 12:02:00. The first episode does not require a claim after it has ended, and the second cannot borrow a claim from before its start. The worker does not count as continuously eligible for any fixed minute spanning the transition.

### 8.5 Measurement gap

If queue telemetry is absent from `12:04:10` to `12:04:15`, the evaluator cannot assert that the queue was empty or non-empty during those five seconds. The affected starvation evaluation and loaded-window evidence are INCONCLUSIVE. It is prohibited to pause the clock for those seconds or interpolate the queue state.

## 9. Relationship to existing acceptance gates

- **R8-R7 fairness:** unchanged and mandatory. This addendum supplies exact time arithmetic and boundary evidence requirements only.
- **R8-R5 leases:** at least ten workers actually participate when the conditional multi-worker `SKIP LOCKED` path is selected; at most one valid active lease per event; bounded claim/in-flight work; no duplicate durable terminalization. R8-R8 does not mark any of these demonstrated.
- **R8-R4 recovery throughput:** at least 10,000 unique durable terminal events/min only during eligible loaded recovery while `Q>Q0`, using its complete/final-partial window rules. This is separate from claim fairness.
- **R8-R4 post-`Q0` stability:** three consecutive non-overlapping one-minute windows with `C_i≥A_i` and `Q_i(end)≤Q0`; no 10,000/min floor after `Q0`. This remains independent of the fairness ten-minute qualification.
- **R8-R1/R8-R2/R8-R3:** revocation consistency, cardinality, burst/recovery workload and other test criteria are unchanged. No threshold or test classification is waived.

## 10. Normative requirements versus measured results

Every numeric value and rule in this document is a **normative proposed qualification criterion** inherited from or clarifying R8-R7/R8-R5/R8-R4. The clock precision and uncertainty limits in §6 are also qualification requirements. They are not measurements, production observations, approved SLOs, owner approvals or evidence of deployed-system behavior.

No R8-20 execution evidence is produced by this document. **R8-20 remains P1 and conditional on selecting multi-worker SKIP LOCKED; it is NOT RUN and NOT PASSED.** No PG16/PG17 tests are run or represented as run.

## 11. Status and change boundary

- R1–R4: **OPEN/BLOCKER**.
- D1–D10: **PENDING**; no attributable owner approvals established.
- Physical W-3/TC topology: **UNVERIFIED**.
- AUDIT-008/009: **OPEN**.
- Customer-data admission: **NO-GO**.
- Implementation: **NOT AUTHORIZED**.
- PG16/PG17 tests: **NOT RUN**.
- R8-20: **P1, conditional; NOT RUN / NOT PASSED**.
- R8-R7/R8-R8 criteria: **NORMATIVE PROPOSED QUALIFICATION REQUIREMENTS**, not measured results or approved production SLOs.

Documentation only: add this one new Markdown file on the existing `Coordination` branch. Do not modify R8, R8-R5, R8-R6, R8-R7, R8-R4, R8-R3, R8-R2, R8-R1 or the R8-R4 independent verification report. No source code, SQL/DDL, schema, migrations, tests, CI/workflows, infrastructure, deployment, database state, workers, customer data, `main`, CORE branches or Issue #174 are changed. No merge, implementation or test execution is started.

**Disposition:** R8-R8 formalizes half-open fixed-window accounting while preserving the inclusive `gap≤60s` starvation deadline, evaluates initial/inter-claim/final gaps continuously across all ten windows, and makes boundary, eligibility, queue-state, clock and missing-data evidence explicit. Incomplete evidence can never produce PASS. All existing blockers and customer-data NO-GO remain unchanged.
