# S2-01B-R8-R9 — Time authority and fairness measurement closure

**Date:** 2026-12-31  
**Branch:** `Coordination` only  
**Parent HEAD:** `e8065cd4c2952824e50a576c02c023740bdd7458`  
**Audit addressed:** [R8-R8 independent semantic audit](../reports/S2-01B-R8-R8-INDEPENDENT-SEMANTIC-AUDIT-REPORT-20261231.md)  
**Normative predecessors:** R8-R8, R8-R7, R8-R5 and R8-R4  
**Status:** DOCUMENTATION-ONLY PROPOSED SPECIFICATION — NO IMPLEMENTATION OR TEST AUTHORIZATION

## 1. Purpose, scope and disposition

R8-R9 is a separate closure addendum for all nine findings F-01–F-09 in the independent R8-R8 semantic audit. It specifies a realizable measurement architecture, a bounded time-error model, consistent starvation-gap and queue-empty rules, distinct worker-readiness and queue-load predicates, evidence completeness and a fixed fairness cohort.

R8-R9 does not edit or supersede the text of R8-R8, R8-R7, R8-R5, R8-R4 or the audit report. It is to be read as a later measurement-protocol clarification. Existing security, lease, throughput, stability, fairness and test-applicability gates remain cumulative. Where R8-R9 is stricter or more operationally explicit, all conditions must be satisfied; no prior gate is waived.

**All thresholds, architecture choices, timing bounds and acceptance rules in this document are proposed qualification criteria.** They are not measurements of the current service, proof that a suitable event source exists, approved production SLOs, or evidence that the implementation already satisfies them. No PASS may be reported until the specified artifacts have been collected and independently checked.

The scope is limited to one new Markdown document on the existing `Coordination` branch. No source code, SQL/DDL, schema, migrations, tests, CI/workflows, infrastructure, deployment, database state, workers, customer data, `main`, other branches or Issue #174 may be changed. No merge, implementation or test execution is authorized.

## 2. Normative invariants retained from prior documents

### 2.1 R8-R8 fixed-window ownership

All fixed measurement windows remain half-open:

- Window i is `[start_i, end_i)`.
- An event exactly at `start_i` belongs to that window.
- An event exactly at `end_i` does not belong to that window; it belongs to the immediately following contiguous window.
- Adjacent windows share a boundary but never double-count an event.
- A boundary with no recorded event does not create a synthetic claim.
- The ten fairness windows remain ten consecutive, contiguous 60-second windows covering `[T0,T10)`.

R8-R9 additionally requires every event to carry an ordering identity and a bounded time interval (Sections 3–4). If the evidence cannot establish which side of a boundary owns an event, the affected window is INCONCLUSIVE, not PASS.

### 2.2 R8-R7 fairness gates

The selected multi-worker fairness qualification retains all R8-R7 requirements:

- At least ten concurrently eligible workers and a continuously loaded shared queue for the complete loaded fairness fixture.
- At least one successful claim per continuously eligible cohort worker in every rolling 60 seconds of **active service time**, including the initial deadline and observation boundaries.
- No active-time inter-claim gap greater than 60 seconds.
- Per-window expected-share deviation no greater than one event.
- Cumulative ten-window expected-share deviation no greater than one event.
- Dedicated fairness claim granularity remains one event: `B_fair = 1`; an atomic bulk claim cannot use its configured batch size as a fairness tolerance.
- For a weighted policy, each cohort worker's expected share must be at least one claim per loaded minute (`K × p_i ≥ 1`); otherwise the selected weighted policy fails this qualification floor.
- A loaded minute with `Q>0`, at least ten eligible cohort workers, and `K=0` or `0<K<10` is FAIL. An empty/underfilled fixture caused by the load generator or harness is INCONCLUSIVE and must be repeated; it is never PASS.
- Per-worker claim counts, wait times, expirations/reclaims and distribution must be retained. Jain's index remains diagnostic only.

### 2.3 R8-R5 lease and worker gates

If the SKIP LOCKED multi-worker path is selected, R8-20 remains conditional P1 and must independently demonstrate:

1. At least ten workers actually participating concurrently in claims against shared eligible backlog.
2. At most one valid active lease per event at any instant.
3. Bounded claim batches and bounded in-flight work within configured worker, pool and resource limits.
4. Fair claim distribution supported by per-worker evidence, with no worker monopolizing the stream while another eligible worker starves.
5. No duplicate terminal transitions, including expiry, reclaim and retry paths.
6. R8-R4 loaded-recovery throughput and post-Q0 stability gates, separately reported.

If SKIP LOCKED is not selected, R8-20 remains conditional/not applicable; non-selection is not a PASS. The R8-R9 time model does not replace lease-identity or duplicate-terminalization evidence.

### 2.4 R8-R4 recovery and stability gates

These remain independent of fairness timing:

- Recovery throughput: at least 10,000 unique durable terminal events/min only in complete loaded-recovery windows where `Q>Q0` and eligible pending work is continuously available; a final partial loaded interval is prorated and rounded up under R8-R4.
- Post-Q0 stability: three consecutive non-overlapping one-minute windows, each with `C_i ≥ A_i` and `Q_i(end) ≤ Q0`; no 10,000/min floor after Q0.
- The separate 100,000-event backlog objective remains ≤15 minutes at the R8-R4 rates.
- Queue-empty pauses in the fairness service clock do not pause, weaken or redefine either R8-R4 throughput/stability gate. A loaded-recovery or stability window with missing required measurements is not a pass.

## 3. F-01/F-02 — authoritative event ordering and commit-event capture

### 3.1 Proposed measurement architecture

Qualification requires a **single logical measurement authority**: an append-only, durable event ledger/sequencer that assigns every accepted measurement event:

- a globally unique event ID and event type;
- source identity and source epoch (including database/host/process identity);
- source transaction identity and source commit-order token, where applicable;
- a strictly increasing authority sequence number;
- a monotonic elapsed-time reading from the authority's qualified clock;
- a UTC mapping value for audit presentation only;
- the event's conservative time interval and uncertainty metadata;
- the source watermark and ingestion/reconciliation status.

The authority sequence defines the total order of events once they have been accepted by the sequencer. The monotonic elapsed-time value supports duration measurement. UTC is not used to establish ordering and is not substituted for monotonic elapsed time.

Required event types are at least:

- `LEASE_COMMIT_CONFIRMED`: a successful claim/lease transaction durably committed;
- `WORKER_READY` / `WORKER_NOT_READY`: a worker's readiness/capacity state changed;
- `QUEUE_LOAD_CHANGED`: durable queue depth/load state changed, including transitions to/from zero;
- `CLOCK_HEALTH_CHANGED`: source, mapping, failover or synchronization health changed;
- `SOURCE_WATERMARK_ADVANCED`: a source declares an event-time completeness frontier;
- `MEASUREMENT_CORRECTION`: a previously emitted event was reconciled or invalidated.

The event ledger is measurement evidence, not an authorization or customer-data store. It must not contain credentials, payload contents, personal data or customer business records. Use opaque event, worker, queue and Tenant identifiers adequate for the test fixture only.

### 3.2 Commit event is post-commit evidence, never a pre-COMMIT guess

A successful claim is counted only after its lease transaction is durably committed and that commit is independently evidenced. The claim producer must not stamp a pre-COMMIT application time and label it “commit time”.

For a PostgreSQL-backed source, the proposed evidence chain is:

1. The source transaction commits the lease and a stable claim/lease identity.
2. A post-commit WAL/CDC observer obtains the transaction's commit-order evidence (for example, commit record LSN plus database/source epoch) and emits a claim-commit observation.
3. The measurement authority validates the source identity, transaction/lease identity and commit token against the durable source record or equivalent retained commit evidence.
4. The authority appends `LEASE_COMMIT_CONFIRMED`, assigning its sequence and monotonic observation time.
5. The observation's maximum capture/transport delay is measured and bounded. The true commit instant is represented by an interval, not falsely equated with the later observer receipt time.

The database-specific mechanism must be documented and proven for the selected PostgreSQL version, configuration, failover and replication topology. An LSN is an ordering token within its source timeline/epoch; it is not itself a duration or a cross-database global clock. Timeline changes, failover and source-epoch changes require explicit lineage evidence. If a valid commit token cannot be correlated to a durable lease, the event is not a successful claim for measurement purposes.

Worker-readiness and queue-state transitions must also be durably recorded with source transaction/order evidence and ingested by the same authority. Prefer recording these transitions in the same transactional domain as the state they describe. Where they originate in a separate source, use the same post-commit evidence protocol and bounded uncertainty model. No claim is made that W-3 and TC currently share a physical database, WAL timeline, clock or transaction domain.

### 3.3 Ordering across independent transaction domains

When sources share a proven transaction domain and commit-order stream, the source commit order plus authority sequence can establish the required order.

When sources are independent, the authority must not invent a total commit order from UTC timestamps. It must retain each event's conservative commit-time interval and use the sequencer order only as the order of *observation*. A pair of source events whose commit intervals overlap cannot be ordered as commit events solely from their ingestion order.

For every comparison that affects eligibility at claim time, queue-empty state, a fixed-window boundary or a 60-second deadline:

- If source commit-order evidence establishes the order, use that order.
- Otherwise, if the conservative time intervals are disjoint, use their unambiguous temporal order.
- If intervals overlap or the source lineage is incomplete, classify the affected comparison INCONCLUSIVE.
- A bounded delivery delay does not itself prove commit order; it only bounds the time interval.

A single monotonic timeline may be claimed only after the above architecture and all participating sources are qualified end-to-end. If the deployed topology cannot supply the evidence, the fairness qualification is INCONCLUSIVE and the existing topology status remains UNVERIFIED.

## 4. F-03 — measurable time-error and uncertainty budget

### 4.1 Error terms and proposed allocation

The following is a proposed maximum pairwise elapsed-gap uncertainty budget for any two events used in one fairness decision. Values are qualification targets, not measured properties:

| Error component | Maximum allocation |
|---|---:|
| Timestamp quantization/resolution contribution | 0.10 ms |
| Commit/transition capture interval residual | 0.20 ms |
| Monotonic-clock mapping/offset residual | 0.20 ms |
| Drift/rate error over the full pre-roll, run and post-roll | 0.20 ms |
| Sequencer correlation and source-order residual | 0.20 ms |
| Explicit reserve for bounded measurement effects | 0.10 ms |
| **Maximum pairwise elapsed-gap uncertainty** | **1.00 ms** |

The 1.00 ms total is a proposed end-to-end pairwise ceiling, not a per-source allowance. The per-event timestamp precision target is ≤0.10 ms; precision does not establish accuracy. A system with ±1 ms per endpoint does not satisfy this budget.

The allocation is additive and conservative. Correlated errors may be characterized more tightly only with documented evidence and a reviewed derivation; no component may be silently omitted or counted twice. If a component cannot be bounded, the pairwise budget is unproven and the result is INCONCLUSIVE.

### 4.2 Per-event interval and gap classification

Every event time is represented as a conservative interval:

`I_e = [t_e^-, t_e^+]`

where the interval encloses the event's actual effective time, including source commit capture, quantization, mapping, drift and correlation error.

For a prior claim A and next claim B:

- Minimum possible elapsed gap: `G_min = t_B^- − t_A^+`.
- Maximum possible elapsed gap: `G_max = t_B^+ − t_A^-`.

For a final gap from last claim A to observation endpoint E, use the same construction with the independently evidenced endpoint interval `I_E`.

Decision rule for the inclusive 60,000 ms active-time limit:

- **PASS for this gap:** `G_max ≤ 60,000 ms`.
- **FAIL for this gap:** `G_min > 60,000 ms`.
- **INCONCLUSIVE:** the interval straddles the threshold, evidence is incomplete, or event ordering is ambiguous.

This preserves the inclusive R8-R7 rule. A nominal 60,000 ms gap with nonzero uncertainty is not automatically PASS: it is PASS only if the conservative upper bound remains ≤60,000 ms. It may be INCONCLUSIVE. An exactly 60,000 ms gap with zero uncertainty is PASS.

The clock-health and uncertainty budget must be demonstrated continuously over the complete pre-roll, all ten windows and required post-roll. Any failover, clock step, source-epoch change or measurement gap invalidates the affected period unless the transition is bounded and reconciled under the same budget.

## 5. F-04/F-05 — one final-gap rule and queue-empty active-time semantics

### 5.1 Active service-time coordinate

R8-R9 chooses an active service-time clock for the R8-R7 starvation-gap contract. For each fixed cohort worker i, define:

- `R_i(t)=1` while that worker is in the qualified ready/capacity state;
- `Q(t)` as the authoritative shared-queue count of claimable, nonterminal work;
- `L_i(t)=1` when the queue has work eligible for worker i under the frozen claim policy.

The active-time increment is:

`dτ_i(t) = 1[R_i(t)=1 AND Q(t)>0] × dt`

The active-time coordinate `τ_i` is the cumulative integral of that predicate. It advances only while the worker is ready and the shared queue is non-empty. It does **not** advance while the worker is not ready, or while the shared queue is empty. Event-specific claimability `L_i` is recorded separately and must not silently redefine worker readiness or queue emptiness.

The starvation service clock is measured in this active-time coordinate. Therefore:

- A queue-empty interval pauses the remaining active-time service budget; it does not count as a claim, a successful service interval or a fairness PASS.
- When the queue becomes non-empty again and the worker is ready, the same remaining budget resumes; it is not reset.
- A worker becoming unready ends that worker's current readiness episode; after it becomes ready again, a new initial service deadline starts, while the preceding episode and its results remain in the record. A real worker failure during a required continuously eligible loaded fixture fails that fixture; it is not erased by starting a new episode.
- A queue becoming empty does not make a ready worker ineligible. Worker readiness and queue load remain distinct facts.
- If `Q>0` but no event is claimable by worker i due to policy or scope, record the event-specific claimability state and reason. This is not a queue-empty pause. If the frozen fairness policy says worker i is eligible for the shared backlog, persistent non-claimability is a policy/eligibility failure, not a pause.

### 5.2 Rolling 60-second service test

The initial claim deadline, inter-claim gaps and rolling-window service rule are evaluated in `τ_i`, not raw wall time:

- After worker i becomes ready while `Q>0`, its first successful claim must occur within 60,000 ms of active service time.
- Between successive successful claims, active-time gap must be ≤60,000 ms.
- Every rolling 60,000 ms interval in the worker's active-time coordinate must contain at least one successful claim.
- The same rule is applied across fixed-window boundaries; fixed windows do not reset the service clock.
- The observation's pre-roll and post-roll must resolve the initial and final service deadlines as specified below.

This explicitly resolves the earlier wall-time ambiguity: a literal 60-second wall-clock interval that contains only a queue-empty pause is not a loaded service interval and is not by itself a starvation failure. Conversely, an empty period cannot be used to erase an active-time service deficit or to create a PASS. R8-R7's loaded ten-minute fixture remains continuously non-empty and therefore has no queue-empty pauses; in that fixture active time equals elapsed monotonic time.

### 5.3 Final gap — right-censored endpoint rule

The final-gap rule is exactly the same inclusive maximum-gap rule as every other gap. There is no separate requirement to manufacture a claim exactly at the observation endpoint.

Let E be the right-censored observation endpoint. If the worker remained ready and the queue remained non-empty over the relevant tail, calculate the active-time gap from the last successful claim to E:

- PASS if the conservative upper bound is ≤60,000 ms.
- FAIL if the conservative lower bound is >60,000 ms.
- INCONCLUSIVE if the observation ends before the deadline, the readiness/queue state is unknown, or uncertainty straddles the deadline.

A claim exactly at a fixed window's `end` belongs to the next half-open window, but it remains an actual event on the continuous service timeline. No synthetic claim is added at E. If the observation stops before the next deadline, the unresolved tail is INCONCLUSIVE, not PASS. If it reaches exactly the inclusive deadline with proven state and zero/adequately bounded uncertainty, the ≤60-second rule applies without requiring a new claim at E.

### 5.4 Fixed fairness windows and empty-queue interruptions

The strict R8-20 fairness fixture requires `Q(t) ≥ n` continuously throughout all ten consecutive 60-second windows, with `n ≥ 10` fixed cohort workers. Any genuine queue-empty interval or drop below n interrupts the loaded fixture. It cannot be paused and stitched into ten “loaded” minutes. Classify as FAIL if caused by the system under the required offered load; classify as INCONCLUSIVE if the harness failed to maintain the specified offered load. In either case, do not report a fairness PASS.

The active-time pause rule applies to general starvation-gap accounting outside that continuously loaded fixture. It does not weaken R8-R7's ten-window load condition or R8-R4's recovery/stability windows.

## 6. F-06 — separate worker readiness, queue load and event claimability

The measurement vocabulary is now three independent dimensions:

| Dimension | Definition | State-changing evidence |
|---|---|---|
| Worker readiness/capacity | Worker is healthy, running, enabled, has a free configured execution/claim slot and remains within the approved DB-pool/resource budget. | Authoritative `WORKER_READY` / `WORKER_NOT_READY` transition with reason and source order. |
| Queue load | Shared queue's durable nonterminal claimable backlog count, including queued, leased and in-flight nonterminal work under the R8-R4 accounting model. | Authoritative `QUEUE_LOAD_CHANGED` transition and reconciled durable queue count. |
| Event-specific claimability | A particular event is eligible for this worker under the frozen Tenant/scope, lease, priority and policy rules. | Claim evaluation/decision record tied to event ID, worker ID and policy version. |

Worker readiness MUST NOT depend on whether an event happens to exist at that instant. Queue emptiness MUST NOT be encoded as worker-not-ready. Event-specific claimability MUST NOT be used to reset the worker's initial readiness deadline.

For the strict fairness fixture, the cohort is fixed before T0, every cohort worker must remain ready for the complete loaded run, the shared queue must remain at least n deep, and the frozen policy must make the shared backlog claimable by each cohort member. A policy or scope mismatch that prevents one cohort member from claiming is a real fixture/system failure, not an empty-queue pause.

All transitions require source IDs, sequence/order evidence, monotonic interval, reason code and completeness watermark. A missing transition is not interpreted as “state unchanged”.

## 7. F-07/F-08 — complete pre-roll/post-roll and event-time watermarks

### 7.1 Required evidence coverage

For each worker cohort member and each source, evidence must cover:

- pre-roll from the earlier of (a) the start of the worker's initial 60-second service deadline or (b) the last successful claim needed to evaluate that deadline;
- the complete ten-window interval `[T0,T10)`;
- post-roll until the final active-time deadline is resolved, the worker readiness episode is authoritatively closed, or the queue/worker state otherwise makes the applicable predicate definitively inactive;
- all worker readiness, queue depth/load, event-specific claimability, lease/claim, clock-health, source-epoch and watermark transitions during that coverage.

A pre-roll claim timestamp without the intervening readiness/queue history is insufficient. A post-roll claim without complete state history is insufficient. Evidence must include initial state snapshots anchored to an authoritative source position and every subsequent transition; snapshots alone do not prove continuity.

### 7.2 Watermark protocol

Each event source publishes a monotonic event-time watermark W_s together with:

- source identity and epoch;
- last committed source position (e.g. WAL timeline/LSN where applicable);
- maximum event-time lateness/delivery bound used to advance the watermark;
- count/range of records emitted and reconciled;
- explicit gap, restart, failover and correction indicators.

A measurement interval ending at E is evaluable only after every required source watermark has advanced strictly beyond E plus its proven maximum lateness/capture bound, and the authority has reconciled the interval against durable source positions. A watermark is a completeness assertion backed by source position and bounded-lateness evidence; it is not merely the largest timestamp currently seen.

If any source has unbounded or unknown delivery delay, it cannot issue a qualifying finite watermark. The interval remains INCONCLUSIVE.

### 7.3 Late and out-of-order events

A late event whose event-time interval intersects a finalized window invalidates that window and every dependent rolling-gap/cumulative result. Recompute from the durable source evidence. If a previously reported result is affected, withdraw it and mark it INCONCLUSIVE or FAIL according to the corrected evidence; never silently retain the earlier PASS.

Watermarks may advance only when all records through the declared source position have been emitted or reconciled. A source restart or failover creates a new epoch that must be linked to the prior epoch with durable continuity evidence. Missing sequence ranges, unlinked epochs, unexplained gaps or absent post-roll watermarks block PASS.

### 7.4 Evidence completeness decision

- Complete source positions + all required watermarks beyond the evaluation horizon + reconciled durable records: eligible for evaluation.
- Delayed but bounded records before watermark closure: wait; do not evaluate early.
- Late record after closure: invalidate and recompute.
- Missing source, unbounded lateness, watermark gap, unreconciled source position or unknown clock state: INCONCLUSIVE.
- Absence of an event in an incomplete query/result set is never evidence that no event occurred.

## 8. F-09 — fixed worker cohort and cumulative denominator

### 8.1 Cohort freeze

Before T0, create a signed/immutable test manifest identifying exactly the fairness cohort:

- at least ten unique worker IDs;
- worker configuration, pool/resource limits and claim policy version;
- equal or predeclared scheduler weights;
- the exact source identities and timebase epoch;
- the ten fixed contiguous windows;
- the baseline queue-load target and minimum `Q(t) ≥ n`.

No worker may be added to or removed from the cohort after T0 to improve the result. Workers outside the cohort are diagnostic only and never enter the fairness numerator or denominator.

For the strict ten-window qualification, every cohort member must be continuously ready for the entire loaded interval `[T0,T10)`. If a real worker failure or loss of readiness occurs, the run FAILS the continuous-concurrency fixture. If the test harness or measurement source is interrupted independently of the system under test, the run is INCONCLUSIVE and must be repeated. Partial eligibility does not qualify as a PASS and does not change the cohort denominator.

### 8.2 Expected share and cumulative denominator

For an equal-weight cohort of n workers, set `p_i = 1/n` before T0. For a weighted cohort, set immutable nonnegative weights `w_i` before T0 and normalize `p_i = w_i / Σw`; each weight and policy version must be retained.

Let `K_j` be the total number of successful one-event claims by the fixed cohort in fixed window j, and `X_{i,j}` be the claims by worker i in that window.

Per-window expected share:

`S_{i,j} = K_j × p_i`

Per-window PASS:

`|X_{i,j} − S_{i,j}| ≤ 1 event`

Cumulative ten-window values:

`K_Σ = Σ(j=1..10) K_j`

`X_{i,Σ} = Σ(j=1..10) X_{i,j}`

`S_{i,Σ} = K_Σ × p_i`

Cumulative PASS:

`|X_{i,Σ} − S_{i,Σ}| ≤ 1 event`

The denominator is the same frozen cohort and same fixed weights for all ten windows. No partial worker, late joiner, diagnostic worker or post-hoc weight adjustment enters `K_Σ`, `p_i` or the expected share. Since all cohort members must be continuously ready, no eligible-seconds normalization is used in this strict fixture.

For weighted fairness, additionally require `K_j × p_i ≥ 1` for every cohort member in every loaded minute. If not, the weighted policy does not satisfy the R8-R7 minimum service floor and the selected weighted qualification FAILS; do not reduce the cohort or alter weights after observing the result.

### 8.3 One-event granularity and cumulative skew

Fairness qualification uses `B_fair=1` and records per-event ownership. If production uses larger claim batches, the test path must expose/interleave one-event ownership for qualification. An indivisible bulk assignment cannot claim PASS by applying a batch-sized tolerance. Per-window and cumulative one-event deviation are both required; passing one does not excuse failing the other.

## 9. Deterministic boundary examples

Unless otherwise stated, examples assume exact event times (zero uncertainty), a continuously ready worker, non-empty queue, complete watermarks and a qualified authority. Where uncertainty is nonzero, Section 4 controls.

| # | Trace | Required result |
|---|---|---|
| 1 | Fixed window `[12:00:00,12:01:00)`; claim at exactly 12:00:00. | Count in this window. |
| 2 | Same window; claim at exactly 12:01:00. | Exclude from this window; count in next contiguous window only. |
| 3 | No claim at 12:01:00; previous claim 12:00:30, next claim 12:01:30. | One continuous 60-second gap; do not synthesize a boundary claim. |
| 4 | Claims at 12:00:00 and 12:01:00; exact active-time gap 60,000 ms. | PASS inclusive gap rule. |
| 5 | Claims at 12:00:00 and 12:01:00.001; exact active-time gap 60,001 ms. | FAIL. |
| 6 | Last claim 12:09:00; observation endpoint 12:10:00; worker ready and queue non-empty throughout. | Final gap exactly 60 seconds: PASS; no claim at 12:10:00 is required. |
| 7 | Last claim 12:09:00.001; endpoint 12:10:00; state continuous. | Final gap 59.999 seconds: PASS. |
| 8 | Last claim 12:08:59.999; endpoint 12:10:00; state continuous. | Final gap 60.001 seconds: FAIL. |
| 9 | Last claim 12:09:00; observation stops at 12:09:59.900 with no later claim. | Observed final gap is 59.9 seconds; endpoint does not resolve a future deadline. Right-censored PASS for the observed endpoint only, not a claim that the next 60-second deadline has been reached. If the protocol requires full final-deadline closure, continue observation; do not report the unresolved deadline as PASS. |
| 10 | Claims at 12:00:00 and 12:01:10; queue empty from 12:00:20 to 12:00:40; worker ready throughout. | Wall gap 70s, empty pause 20s, active gap 50s: PASS for active-time rule. This trace is not eligible for the strict continuously loaded ten-window fixture. |
| 11 | Worker ready; queue empty 12:00:20–12:05:00; no claim; queue becomes non-empty at 12:05:00. | Active service clock pauses; readiness is not reset; remaining active budget resumes. No claim is counted during empty time. |
| 12 | Worker becomes not-ready while queue remains non-empty. | Readiness episode closes with reason/evidence. If this is a real cohort worker loss during the strict loaded fixture: FAIL; do not hide it as queue-empty. |
| 13 | Queue remains non-empty but worker-specific policy makes every event unclaimable. | Not a queue-empty pause. Record policy/claimability failure; strict fairness fixture does not PASS. |
| 14 | Ten cohort workers, Q≥10 throughout, K=0 in one loaded minute. | FAIL. |
| 15 | Ten cohort workers, Q≥10 throughout, K=9 in one loaded minute. | FAIL (K<n). |
| 16 | Queue falls below ten because the load generator failed to offer the required backlog. | INCONCLUSIVE; repeat fixture. Never PASS. |
| 17 | Event A time interval ends before event B interval begins. | Their temporal order is established; evaluate in that order. |
| 18 | Event A and B commit-time intervals overlap and no shared source order token exists. | INCONCLUSIVE for any boundary/eligibility/gap decision depending on their order. |
| 19 | Nominal gap 60,000 ms; conservative gap interval [59,999.5, 60,000.5] ms. | INCONCLUSIVE; uncertainty straddles threshold. |
| 20 | Nominal gap 60,000 ms; conservative gap interval [59,999, 60,000] ms. | PASS; conservative upper bound is exactly the inclusive threshold. |
| 21 | A claim arrives after a watermark had closed its interval. | Invalidate and recompute affected windows; withdraw prior PASS until reconciliation completes. |
| 22 | A worker outside the frozen cohort joins during window 4 and claims heavily. | Diagnostic only; does not alter cohort denominator or expected shares. |
| 23 | A cohort worker is absent for one minute due to real worker failure. | FAIL continuous-concurrency fixture; no partial eligibility denominator. |
| 24 | A source watermark is missing or has unbounded delivery delay. | INCONCLUSIVE; absence of observed events cannot establish completeness. |

**Clarification for example 9:** the final-gap endpoint check and the full 60-second deadline check are distinct. A right-censored observation endpoint can establish that the elapsed active gap so far is ≤60 seconds, but cannot prove future service after the endpoint. For a complete ten-window qualification, the evidence protocol must include post-roll through the next applicable deadline or an authoritative episode/queue transition that closes that deadline. The report must label a right-censored endpoint result as such and may not turn it into a complete service-deadline PASS.

## 10. F-01–F-09 traceability and closure status

| Audit finding | R8-R9 sections | Documentary resolution proposed | Evidence still required |
|---|---|---|---|
| F-01 — no proven common monotonic timeline | 3, 4, 7 | Single logical measurement authority, sequence, monotonic elapsed time, source epochs, commit-order tokens and explicit overlap handling. | Demonstrate deployed source integration, common authority, source lineage and bounded ordering. Until then INCONCLUSIVE. |
| F-02 — commit timestamp capture undefined | 3.2–3.3 | Post-commit WAL/CDC observation correlated to durable lease and commit-order evidence; no pre-COMMIT timestamp substitution. | Prove PostgreSQL/version/configuration semantics, failover behavior, capture delay and durable correlation. |
| F-03 — 1ms error budget ambiguous | 4 | Explicit additive 1.00ms pairwise target, per-event intervals and conservative PASS/FAIL/INCONCLUSIVE equations. | Measure every component over pre-roll/run/post-roll; target remains unverified. |
| F-04 — final-gap contradiction | 5.3, 9 | One inclusive right-censored endpoint rule; no synthetic endpoint claim; unresolved deadline remains INCONCLUSIVE. | Complete post-roll and state evidence for actual run. |
| F-05 — queue-empty vs rolling wall-time | 5.1–5.4 | Active-time integral, pause/resume semantics and explicit rule for rolling service in active-time coordinate; loaded fixture cannot pause. | Prove complete queue-state trace and apply selected timebase in evaluator. |
| F-06 — readiness conflated with queue | 5.1, 6 | Independent worker readiness, queue load and event-specific claimability dimensions. | Prove event instrumentation and policy consistency. |
| F-07 — pre/post-roll state continuity | 7.1 | Require full state history, anchored snapshots, transitions, clock health and final deadline coverage. | Produce complete source-positioned evidence for each worker/source. |
| F-08 — no event-time watermark | 7.2–7.4 | Per-source watermarks, bounded lateness, source positions, late-event invalidation/recomputation. | Demonstrate bounded delivery and reconciliation; unknown/unbounded delay stays INCONCLUSIVE. |
| F-09 — cumulative denominator ambiguous | 8 | Freeze ≥10 continuously ready workers and weights before T0; fixed cohort denominator for all ten windows. | Immutable manifest and per-worker continuous-readiness evidence. |

The nine audit findings are addressed at the **specification level** by this proposed addendum. They are not represented as operationally closed or measured. A future independent review must validate the implementability of the selected source/CDC/sequencer design against the actual, still-unverified W-3/TC topology and the resulting evidence.

## 11. Required qualification record

A future qualification record must contain, at minimum:

1. Exact source commit, repository/branch and immutable test manifest.
2. PostgreSQL version(s), source database identity, timeline/epoch, WAL/CDC configuration and commit-token semantics.
3. Measurement-authority identity, sequencer version/configuration, monotonic clock source and UTC mapping.
4. Per-event source position, sequence, monotonic reading, conservative interval, capture latency and event ID.
5. Full uncertainty-budget measurements and clock-health evidence for pre-roll, all ten windows and post-roll.
6. Frozen cohort IDs, weights, worker configuration, readiness transitions, queue depth/load transitions and event-specific claimability.
7. All claims, lease IDs, one-event ownership, active lease overlap checks, expirations/reclaims and terminal dispositions.
8. Per-window K_j, X_i,j, expected share, one-event deviations, cumulative KΣ/X_iΣ and cumulative deviations.
9. Per-source watermarks, source positions, late-event corrections, reconciliation results and interval-closure decisions.
10. R8-R5 lease/batch/pool/fairness evidence and R8-R4 throughput/stability records as separate gates.
11. Every INCONCLUSIVE/FAIL interval and reason; no omission of failed workers, clock intervals, delayed events or partial windows.
12. Independent reviewer disposition. A generated report or dashboard without durable source evidence is not sufficient.

## 12. Explicit non-claims, blockers and change boundary

- This document does not establish that the proposed sequencer, WAL/CDC observer, source instrumentation or watermarks exist in the current deployment.
- Physical W-3/TC topology and cross-database transaction/clock relationships remain **UNVERIFIED**.
- The 1.00ms pairwise uncertainty ceiling and all other numerical timing criteria are **PROPOSED QUALIFICATION TARGETS**, not measured properties or approved SLOs.
- R8-R7 fairness, R8-R5 lease and R8-R4 recovery/stability gates remain cumulative and unchanged.
- R8-20 remains P1 and conditional; **NOT RUN / NOT PASSED**.
- All PG16/PG17 tests remain **NOT RUN**.
- R1–R4 remain **OPEN/BLOCKER**.
- D1–D10 remain **PENDING**.
- AUDIT-008/009 remain **OPEN**.
- Customer-data admission remains **NO-GO**.
- Implementation remains **NOT AUTHORIZED**.

Documentation only, on the existing `Coordination` branch. This addendum must not be used as authorization to change code, schema, tests, CI, infrastructure, deployments, databases, workers or customer data. No changes to `main`, other branches, CORE or Issue #174. No merge, implementation or test execution.

**Disposition:** R8-R9 supplies a concrete proposed measurement contract for F-01–F-09 while preserving R8-R8 half-open intervals and all R8-R7/R8-R5/R8-R4 gates. Specification-level clarification is complete in this document; operational proof and all existing blockers remain outstanding.
