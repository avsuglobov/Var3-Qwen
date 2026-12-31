# S2-01B-R8-R8-AUDIT-01 — Independent semantic audit of fairness time-boundary semantics

**Date:** 2026-12-31  
**Branch:** `Coordination` only  
**Audited HEAD:** `c6d3f9d07b09a5492825f5fce798bd965f0e3329`  
**Audited document:** `docs/coordination/plans/S2-01B-R8-R8-FAIRNESS-TIME-BOUNDARY-SEMANTICS-20261231.md`  
**Audited document blob:** `bdee8450d321edda6c18bea1e0cf40082f8a8bcc`  
**Status:** INDEPENDENT DOCUMENTARY/SEMANTIC AUDIT — FINDINGS OPEN; NO IMPLEMENTATION OR TEST AUTHORIZATION

## 1. Executive conclusion

R8-R8 materially improves the written boundary contract: fixed windows are half-open, event ownership at adjacent boundaries is unambiguous, the explicit `gap≤60s` rule is distinguished from fixed-window counting, cumulative ten-window accounting is specified, and missing evidence is not allowed to produce PASS.

However, **R8-R8 is not yet a fully implementable or internally closed measurement specification**. The principal unresolved issue is the requirement to put database commit events, worker eligibility transitions and queue-state transitions on one monotonic timeline. The document does not identify a realizable authoritative event source or demonstrate that all three event classes can be ordered on it. Its ≤1 ms clock uncertainty limit is an unsupported acceptance number and does not clearly define the relevant differential error budget. There are also contradictory final-gap examples and an unresolved interaction between queue-empty pauses, eligibility episodes and the original wall-time rolling starvation rule.

This is a specification audit, not evidence that an implementation is incorrect or that any test has run. The audited R8-R8 file and all prior documents were read-only during this audit. No code, tests, CI, infrastructure, database, `main` or other branch was changed.

## 2. Scope and method

Reviewed the complete R8-R8 document at the exact audited commit, including:
- half-open fixed-window ownership and the ten-window aggregation;
- canonical successful-claim timestamp definition;
- initial, inter-claim and final starvation gaps;
- rolling interval interpretation;
- eligibility and queue-empty transitions;
- clock source, precision and uncertainty requirements;
- missing-data classification and pre-roll/post-roll evidence;
- preservation of R8-R7, R8-R5 and R8-R4 gates.

The review also compared the semantics against the established R8-R7/R8-R5/R8-R4 acceptance contract represented in the prior Coordination documents. No live database topology, running worker, production clock, telemetry stream or deployed queue was available as audit evidence. The R8-R8 document itself records physical W-3/TC topology as UNVERIFIED. Accordingly, feasibility findings below distinguish general database/clock semantics from unverified project deployment facts.

## 3. Findings

### F-01 — One monotonic timeline is not established for all three event classes

**Severity: BLOCKER for measurement qualification.**

R8-R8 §2.2 defines a claim timestamp as the instant the durable lease transaction commits. §§5–6 require eligibility and queue-state transitions to be timestamped on the same authoritative monotonic timeline. The document does not define how those transition records are generated or ordered against a commit when they originate from separate services, processes, databases or hosts.

A database transaction timestamp, a wall-clock commit timestamp and a monotonic elapsed-time counter are not interchangeable:

- A transaction-start timestamp is not the commit instant.
- A wall-clock timestamp can step or slew and is not, by itself, a monotonic clock.
- A timestamp sampled inside a transaction before COMMIT cannot prove the eventual commit instant or commit order.
- A database commit-timestamp facility, where available/configured, is not automatically a monotonic elapsed-time source and does not by itself establish a common ordering with application-side eligibility and queue telemetry.
- Separate W-3 and TC transaction domains cannot be assumed to share a physical clock or atomic ordering merely because timestamps are formatted as UTC.

**Impact:** the normative timestamp definition may be impossible to satisfy literally with the current evidence. If an eligibility transition and a claim commit are close together, clock skew or an undefined cross-system ordering can change whether the worker was eligible at the claim instant or whether a 60-second deadline was met.

**Recommendation:** specify one concrete measurement authority before qualification. Prefer a single durable event ledger/sequencer that assigns a monotonically increasing sequence and a monotonic elapsed-time value to *all* claim, eligibility and queue-state transitions. The claim record must be correlated to durable commit evidence, not timestamped by the worker. If events span independent transaction domains, define a bounded ordering protocol and uncertainty-aware comparison; do not call the result a single monotonic timeline unless that property is demonstrated. If neither construction is available, mark the cross-domain qualification INCONCLUSIVE and keep topology UNVERIFIED.

### F-02 — “Commit timestamp at the instant of commit” lacks a realizable capture protocol

**Severity: HIGH.**

R8-R8 says the canonical timestamp is the instant the durable lease transaction commits, but it does not explain how the value is captured. A value written in the same transaction before COMMIT is necessarily sampled before the commit outcome is known. A timestamp sampled by a consumer after commit is later than the commit and may be delayed or reordered relative to other consumers.

**Impact:** different implementations could record different events while all claiming to implement the same canonical timestamp. This undermines exact boundary assignment and inter-claim gap calculations.

**Recommendation:** define the canonical event as a durable commit-order fact with a documented capture method. For example, use a post-commit observer/CDC stream tied to a database commit-order token/LSN and stamp it in the measurement authority, while explicitly accounting for observer delay. Alternatively, if the system can provide a verified commit timestamp, state its configuration prerequisites, semantics, precision, ordering guarantees and failure behavior. Do not equate transaction start time or application receipt time with commit time. A logical commit-order token may be needed in addition to physical time.

### F-03 — The ≤1 ms uncertainty threshold is not justified and its error budget is ambiguous

**Severity: HIGH.**

R8-R8 §6 requires timestamp precision no worse than 1 ms and maximum absolute clock-mapping/ordering uncertainty ≤1 ms. It then requires a conservative upper-bound gap “including both endpoint uncertainties.” These statements do not define whether 1 ms is:
- the absolute error of each source;
- the maximum pairwise/differential error between sources;
- the error of the UTC mapping;
- the monotonic counter's rate/elapsed-time error; or
- the total end-to-end uncertainty after capture, transport and persistence.

If each endpoint can independently have ±1 ms error, the conservative gap uncertainty can be up to 2 ms (or more if additional source/measurement errors exist). If 1 ms is intended as the total pairwise bound, that must be said and evidenced. In addition, timestamp *precision/resolution* of 1 ms is not timestamp *accuracy* of 1 ms.

The number is not derived from measured clock performance, oscillator drift over the 10-minute run, synchronization behavior, VM/host migration, database failover or cross-domain event capture. A fixed numeric bound cannot be treated as satisfied merely because a timestamp column stores milliseconds or microseconds.

**Impact:** a nominal 60,000 ms gap may be misclassified at the threshold. The current text can produce inconsistent outcomes depending on how an operator interprets the 1 ms limit.

**Recommendation:** define a formal uncertainty model. Specify per-source offset, drift/rate error, timestamp quantization, capture latency and correlation error; derive a maximum *pairwise elapsed-gap uncertainty* for every pair of event sources. Use the conservative upper bound for PASS. Require evidence that the derived bound holds for the entire pre-roll/run/post-roll, including failover. Treat a bound that straddles 60 seconds as INCONCLUSIVE. Keep 1 ms as a proposed target only until measured and justified; do not label it an established property.

### F-04 — Final-gap PASS semantics contradict the worked example

**Severity: HIGH; normative ambiguity.**

R8-R8 §2.3(4) says the final gap is the elapsed time from the last successful claim to observation end and that it must be `≤60s`. §3 says a last claim exactly 60 seconds before a continuously eligible, non-empty observation end passes. But §8.3 says a final deadline is met “only if a claim commits by” the observation end; otherwise the observation must continue through the deadline.

Those are different rules. Under the stated inclusive maximum-gap rule, a last claim at 12:09:00 and observation end at 12:10:00 has a 60-second gap and passes that final-gap check even if no new claim occurs exactly at 12:10:00. Requiring a new claim at 12:10:00 is a stricter service-event-at-end condition, not the same as `gap≤60s`.

There is a second boundary issue: if observation stops at exactly the deadline, the record must establish that the worker remained eligible and the queue remained non-empty through the deadline instant. If observation ends earlier than the deadline, the final gap is not yet resolved and cannot pass.

**Recommendation:** choose and state one rule consistently:
1. preserve R8-R7's inclusive elapsed-gap contract: PASS if the active-time gap at the right-censored observation endpoint is ≤60s, FAIL only once it is proven >60s, and INCONCLUSIVE if the observation ends before the deadline or state is unknown; or
2. if a successful claim must occur by the observation endpoint, explicitly define a claim-required endpoint and obtain approval that this is a stricter criterion.

Do not mix the two formulations. Correct the worked example in a separate future addendum; this audit does not edit R8-R8.

### F-05 — Queue-empty pause semantics are not fully reconciled with R8-R7's rolling wall-time rule

**Severity: HIGH.**

R8-R7 §2.5 requires the first claim within 60 seconds after eligibility, inter-claim gaps ≤60 seconds, and at least one claim in every rolling 60-second interval while the queue is continuously non-empty. R8-R7 §2.6 says an actually empty queue pauses starvation timing only for the measured empty duration. R8-R8 §2.3 describes gaps as elapsed timestamp differences, while §5.2 introduces pause/resume of a remaining service budget across an empty interval.

R8-R8 does not define the exact mathematical transformation from wall-clock timestamps to “active” eligible/non-empty time, nor how the rolling interval `(t,t+60s]` is evaluated when it intersects one or more empty intervals. Consequently:
- a wall-clock gap greater than 60 seconds may pass after subtracting empty-queue time;
- a literal rolling 60-second wall-clock interval may contain no claim even though the paused active-time budget passes;
- it is unclear whether an empty interval closes a rolling interval, pauses it, or creates separate loaded sub-intervals;
- “eligible shared-queue event” in the worker eligibility definition can make eligibility itself depend on queue contents, potentially duplicating the queue-empty pause rule.

**Impact:** two evaluators can classify the same claim/queue trace differently while following the text.

**Recommendation:** explicitly choose between (a) wall-clock gap ≤60 seconds for every continuously eligible worker regardless of temporary queue emptiness, or (b) an active-time service clock. If (b), define cumulative active time as the integral of the predicate `eligible(t) AND Q(t)>0`, define exact episode/pause/resume behavior, and restate the rolling test in that active-time coordinate. Specify how a rolling interval spanning an empty interval is treated. Preserve R8-R7's ten fully loaded windows and do not let an empty interval count toward those windows. The chosen rule must not silently weaken the original starvation promise.

### F-06 — Eligibility episode definition conflates worker eligibility with queue availability

**Severity: HIGH.**

R8-R8 §5.1 describes an eligible worker as satisfying worker health, enabled state, available execution slot, pool budget **and an eligible shared-queue event**. Yet §5.2 separately defines queue-empty periods as pauses in the starvation clock. R8-R7's eligible-worker definition also includes an eligible queue event, while its queue-depth condition independently requires `Q(t)≥n` in the loaded fairness fixture.

**Impact:** if no queue event exists, the worker may become “ineligible” rather than remain eligible with a paused queue clock. That can reset the initial 60-second deadline on the next event and make service gaps disappear from the eligibility record. Conversely, counting queue availability both in eligibility and in the queue pause predicate can double-apply the same condition.

**Recommendation:** separate (1) worker readiness/capacity eligibility, (2) queue non-empty/load state, and (3) event-specific claimability. Define eligibility transitions solely from worker state/capacity; define queue load independently. A worker becoming ready must not be reclassified as ineligible merely because the queue is momentarily empty. Freeze the exact policy and event vocabulary before qualification.

### F-07 — Pre-roll/post-roll requirements do not fully establish state continuity

**Severity: MEDIUM/HIGH.**

R8-R8 §4.3 asks for a pre-roll claim timestamp “sufficient to establish” whether a deadline was exceeded, and state transitions through T10. A prior claim timestamp alone is insufficient if the queue may have been empty, the worker may have been ineligible, or the clock authority may have changed between that claim and T0. The final state similarly needs a complete, ordered queue/eligibility/clock trace through the deadline, not just a post-roll claim.

**Impact:** a gap could be incorrectly treated as continuously active or paused without evidence for the predicates governing that interval.

**Recommendation:** require pre-roll/post-roll state history as well as claim timestamps: eligibility state, queue non-empty/loaded state, queue depth, clock identity/health and all transitions. Include a completeness watermark proving that all events up to the evaluated time have arrived. Post-roll must continue until the relevant deadline is resolved or the episode is definitively closed by an authoritative eligibility/queue transition.

### F-08 — Rolling-window completeness and event-time watermark are unspecified

**Severity: MEDIUM/HIGH.**

R8-R8 requires continuous rolling evaluation and says missing data is INCONCLUSIVE, but it does not define how the evaluator knows that all claim and state-transition records for an interval have arrived. In asynchronous event delivery, absence of an event in a query is not proof that no event occurred. A delayed claim event can arrive after a window has already been evaluated.

**Impact:** premature evaluation may falsely report a starvation gap or may omit a late event from the relevant fixed window. Without an event-time watermark, “complete interval” is not operationally testable.

**Recommendation:** define an authoritative completeness watermark/closure protocol for each source and interval. A window is evaluable only after all sources have advanced beyond its end plus their proven maximum delivery delay, and after reconciliation against durable source records. Late/out-of-order events must invalidate and recompute affected windows; if they arrive after finalization, the result must be withdrawn/reclassified. No finite watermark may be assumed where delivery delay is unbounded.

### F-09 — Cumulative expected-share calculation needs a stricter worker cohort rule

**Severity: MEDIUM.**

R8-R8 §4.2 computes cumulative `p_iΣ` using eligible seconds over the full ten-minute run, while §§4.1 and 5.1 require at least ten workers to remain continuously eligible throughout every loaded minute. It also permits partial eligibility to be recorded diagnostically. The document does not explicitly define whether the cumulative fairness denominator includes only the fixed cohort of workers satisfying the ten-minute continuous-eligibility fixture, or every worker with any partial eligibility during the run.

**Impact:** adding/removing partial workers from the denominator can change expected shares and make cumulative deviation results dependent on evaluator cohort selection.

**Recommendation:** freeze a named worker cohort before T0. For the strict R8-20 fairness qualification, require each cohort member to be continuously eligible for the full ten-window loaded run; if any member is not, the fixture is INCONCLUSIVE/FAIL according to whether the loss is fixture interruption or a real worker failure. Report other workers separately as diagnostics. If partial-eligibility weighting is intentionally allowed, define a separate cohort and denominator rule without relaxing the ten-worker continuous-concurrency requirement.

## 4. Boundary-case audit matrix

| Scenario | Audit conclusion | Required disposition |
|---|---|---|
| Claim exactly at fixed `start` | Correctly belongs to `[start,end)`. | Retain |
| Claim exactly at fixed `end` | Correctly belongs only to next contiguous window. | Retain |
| No claim at shared boundary | No synthetic event; actual gap spans boundary. | Retain |
| Inter-claim gap exactly 60s | Consistent with R8-R7 `≤60s`. | Retain, subject to qualified clock uncertainty |
| Inter-claim gap >60s | Hard failure if authoritative timestamps prove it. | Retain |
| Initial claim exactly at eligibility start +60s | Inclusive deadline is coherent if eligibility and queue-active start are unambiguous. | Retain after F-05/F-06 resolution |
| Final gap exactly 60s at observation end | Contradicted by §8.3 wording. | Clarify F-04 |
| Claim crosses minute boundary | Correctly evaluated on continuous timeline, not reset at boundary. | Retain |
| Eligibility transition at a boundary | Half-open event ownership is clear, but transition ordering must be authoritative. | Resolve F-01/F-06 |
| Queue-empty interval within a claim gap | Pause semantics conflict/ambiguity remains. | Resolve F-05 |
| Missing state or event telemetry | Correctly cannot produce PASS. | Retain and add watermark F-08 |
| Timestamp quantized to 1ms | Resolution alone does not establish accuracy. | Resolve F-03 |
| Two sources each with ±1ms error | Pairwise gap uncertainty can exceed 1ms. | Resolve F-03 |

## 5. Recommended closure sequence

Before using R8-R8 as an executable acceptance specification, publish a separate correction (do not rewrite the audited document) that:

1. Defines the authoritative event-ordering/time architecture for commit, eligibility and queue-state events, including single-DB and split-DB cases.
2. Defines how a durable commit timestamp/order token is obtained and reconciled with post-commit observation.
3. Replaces the ambiguous 1ms statement with a derived pairwise uncertainty budget and measurable clock-health evidence.
4. Resolves the final-gap endpoint contradiction while preserving the intended inclusive `gap≤60s` rule unless a stricter requirement is explicitly approved.
5. Defines queue-empty pause/resume in one mathematical time coordinate and separates worker eligibility from queue load.
6. Requires complete pre-roll/post-roll state history and event-time watermarks.
7. Freezes the ten-worker cohort and cumulative denominator before the run.
8. Provides deterministic trace examples for exact 60s, 60s+one precision unit, empty-queue pause, eligibility transition, late event, clock failover and T10 right-censoring.

Until these points are closed, R8-R8 should be treated as a normative draft with open semantic findings, not as evidence that the clock or telemetry architecture can meet the target.

## 6. Preserved status and scope

- R1–R4: **OPEN/BLOCKER**.
- D1–D10: **PENDING**.
- Physical W-3/TC topology: **UNVERIFIED**.
- AUDIT-008/009: **OPEN**.
- Customer-data admission: **NO-GO**.
- Implementation: **NOT AUTHORIZED**.
- PG16/PG17 tests: **NOT RUN**.
- R8-20: **P1, conditional; NOT RUN / NOT PASSED**.
- R8-R8 clock, rolling fairness and boundary criteria: **NOT MEASURED; semantic findings OPEN**.

This report is documentation-only. It does not modify R8-R8 or any prior R8/R8-R* document. No code, tests, CI/workflows, infrastructure, deployment, database state, workers, customer data, `main`, CORE or other branches, or Issue #174 are changed. No merge, implementation or test execution is performed. All existing blockers, customer-data NO-GO and authorization boundaries remain in force.

**Disposition:** R8-R8's half-open event accounting is sound, but its shared monotonic timebase, ≤1 ms uncertainty budget, final-gap wording, queue-empty pause model and event-completeness proof require clarification before the fairness qualification can be considered executable. No criterion is declared passed.
