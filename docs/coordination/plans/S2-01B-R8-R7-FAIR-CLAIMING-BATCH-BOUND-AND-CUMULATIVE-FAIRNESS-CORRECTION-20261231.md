# S2-01B-R8-R7 — R8-20 batch bound and cumulative fairness correction

**Date:** 2026-12-31  
**Branch:** Coordination only  
**Parent:** R8-R6, commit b73844a315ebf5b5f171a483e3d261ef418f14bb  
**Status:** DOCUMENTATION-ONLY CORRECTION — NO IMPLEMENTATION AUTHORIZATION

## 1. Independent finding

Independent mathematical review finds defects in R8-R6's fairness PASS rule:

1. **B is unbounded relative to workload.** If B≥K, then 0≤Xᵢ≤K and 0≤Sᵢ≤K imply |Xᵢ−Sᵢ|≤K≤B for every worker. One worker can claim all K events and every worker passes the deviation test. The 60-second starvation rule does not repair this when other workers receive a token claim shortly before each 60-second deadline.
2. **No aggregate ten-window bound exists.** Passing each of ten windows with same-sign deviations permits systematic skew to accumulate over ten minutes.
3. **Fixed-window counts do not fully detect boundary rotation.** The claim-gap rule is not explicitly evaluated over every rolling 60-second interval and across observation boundaries.
4. **Small K is under-specified.** K=0 with continuously eligible backlog is described as not passing but is left for fixture correction/repeat rather than explicitly failed. For 0<K<n, where n is the concurrently eligible worker count, the distribution test may be non-discriminating.
5. **Weighted shares can conflict with the starvation promise.** A positive but tiny scheduler weight can yield expected share below one event/minute, incompatible with a claim at least once per 60 seconds.
6. **Eligibility-time normalization is insufficient alone.** It can produce a mathematically correct expected share while permissive weights or exclusions conceal an unacceptable service policy.

These are acceptance-logic defects, not evidence that an implementation is unfair. No implementation or test execution is performed.

## 2. Corrected fairness contract

This addendum supersedes only R8-R6's one-batch deviation allowance and clarifies starvation, low-load, weighted-share and aggregation semantics. R8-R6 and all earlier documents remain unchanged. The R8-R5/R8-R6 requirements for at least 10 concurrent workers, bounded claims, unique leases, no duplicate terminal transitions and R8-R4's independent recovery/stability gates remain.

### 2.1 Definitions

For a fairness interval:
- n: concurrently eligible workers; n≥10 throughout the dedicated fairness run.
- Q(t): eligible, nonterminal events available to the shared claim queue at time t.
- K: unique valid event claims acquired by all workers; retries, renewals and duplicate attempts do not add to K.
- Xᵢ: unique event claims acquired by worker i.
- Eᵢ: eligible worker-seconds for worker i; E=ΣEᵢ.
- wᵢ: immutable, predeclared scheduler weight; equal-weight scheduling uses wᵢ=1.
- pᵢ=(wᵢEᵢ)/Σ(wⱼEⱼ); expected claims Sᵢ=Kpᵢ.
- B_cfg: configured maximum events returned/leased by one claim operation.
- B_fair: maximum claim-batch size permitted in the dedicated fairness qualification.

Weights, eligibility policy, claim-batch configuration and queue fixture are frozen before measurement. No post-hoc weight or eligibility adjustment is allowed.

### 2.2 Hard batch upper bound

For the dedicated R8-20 fairness qualification, **B_fair=1 event per claim operation** and B_cfg≤B_fair=1.

If normal operation needs larger batches, the fairness qualification must expose and schedule claims at single-event granularity (for example, interleaving individual event leases) and record per-event ownership timestamps. An atomic bulk claim cannot use its full batch size as a fairness tolerance.

**Derivation:** K and Xᵢ count individual events. Integer rounding of an expected share has at most one-event granularity. Allowing a configured batch as additional tolerance compounds that unavoidable granularity by a potentially unbounded amount. Therefore the only non-arbitrary event-count tolerance is at most one event, and the fairness test's indivisible claim operation is capped at one event. No percentage or batch-sized slack is inferred from configuration.

Queue size, worker count and window define whether the run is sufficiently loaded; they do not increase B_fair:
- Require Q(t)≥n continuously in each evaluated 60-second interval.
- Require K≥n in every complete loaded 60-second interval. If K<n while Q(t)>0 and n workers remain eligible, the one-claim-per-worker service guarantee cannot be met: FAIL, not PASS.
- For weighted scheduling, additionally require Kpᵢ≥1 for every continuously eligible worker in each loaded minute. If declared weights cannot meet this minimum, the weighted policy is incompatible with R8-20's starvation gate and fails qualification.
- Retain event-level queue depth, arrivals, completions and claim timestamps. An underfilled fixture is INCONCLUSIVE and must be repeated; it is never PASS.

Thus B_fair does not grow with Q, K, n or window length. These variables instead constrain load sufficiency and expected-share arithmetic. This eliminates the R8-R6 case where B≥K makes the deviation test tautological.

### 2.3 Per-window distribution tolerance

For every complete 60-second loaded window and every continuously eligible worker:

**|Xᵢ−Sᵢ|≤1 event**, with Sᵢ=Kpᵢ and pᵢ based on eligible worker-time and immutable predeclared weights.

Also require at least one successful claim for each continuously eligible worker in every rolling 60-second interval with Q(t)>0. Fixed-window counts cannot override a rolling-service violation.

For n=10, equal eligibility and equal weights:
- K=10 gives Sᵢ=1 and requires exactly one claim per worker.
- K=100 gives Sᵢ=10 and permits 9–11 claims per worker.
- A distribution of 19 claims to one worker and 1 to another fails because the deviation from 10 is 9 events.

### 2.4 Cumulative ten-window fairness

Per-window PASS is insufficient. Over the complete ten-minute run, calculate KΣ=ΣKₜ, XᵢΣ=ΣXᵢₜ and pᵢΣ from full-run eligible worker-seconds and immutable weights.

Require, for every worker:

**|XᵢΣ−KΣpᵢΣ|≤1 event.**

The per-window ±1 rule and rolling 60-second minimum-service rule also remain mandatory. Do not reset cumulative deviation at window boundaries.

**Example:** n=10, equal eligibility, Kₜ=100 per minute. Expected claims are 10 per worker per window. If one worker receives 11 and another 9 in each of ten windows, every individual window passes ±1, but cumulative deviations become +10 and −10. The cumulative test rejects this systematic skew.

### 2.5 Starvation and window boundaries

Evaluate successful-claim timestamps continuously:
- First successful claim within 60 seconds after a worker becomes eligible while Q(t)>0.
- Gap between any two successive successful claims for a continuously eligible worker ≤60 seconds.
- Every rolling 60-second interval fully contained in the loaded observation contains at least one successful claim for each continuously eligible worker.
- Include preceding/following timestamps needed to evaluate claim intervals overlapping observation boundaries. Missing boundary evidence is INCONCLUSIVE and requires a repeat with loaded pre-roll/post-roll.
- Assign a claim at a fixed-window boundary to exactly one window using half-open intervals [start,end); never double-count it.

This prevents fixed-window resets or rotating boundary-timed claims from hiding starvation.

### 2.6 K=0, small K and insufficient load

- **K=0 with Q(t)>0 and ≥10 workers continuously eligible for a full 60-second interval:** FAIL. Every worker violates minimum service.
- **0<K<n in a complete loaded minute:** FAIL; there cannot be one claim for each eligible worker.
- **K<n because the queue became empty:** that interval is not a loaded fairness interval; pause the starvation clock only for the measured empty duration. The run is INCONCLUSIVE unless it still contains ten consecutive complete loaded windows.
- **Q(t)<n in a claimed loaded interval:** fixture insufficient; INCONCLUSIVE and repeat with sufficient backlog, never PASS.
- **K≥n but small:** apply the same event-level and cumulative equations; no batch-sized tolerance is introduced.
- **Weighted pᵢ with Kpᵢ<1 for any continuously eligible worker:** FAIL the declared weighted policy for this qualification; do not lower that worker's service floor.

The run must contain ten consecutive complete loaded 60-second windows. An empty or underfilled window cannot be skipped or replaced by an average.

## 3. Corrected PASS/FAIL matrix

The selected multi-worker SKIP LOCKED path passes the fairness component only when all conditions hold:

1. At least 10 workers remain concurrently eligible, with Q(t)≥n throughout ten consecutive loaded 60-second windows.
2. At least n unique claims occur in each window; every continuously eligible worker receives at least one claim in every rolling 60-second interval.
3. B_cfg≤1 event per claim operation in the fairness run; larger normal batches require event-level interleaving and per-event ownership telemetry during qualification.
4. Every worker in every window satisfies |Xᵢ−Kpᵢ|≤1.
5. Every worker over all ten windows satisfies |XᵢΣ−KΣpᵢΣ|≤1.
6. Weights and eligibility are immutable/predeclared; each continuously eligible worker's weighted expected share is at least one claim per loaded minute.
7. No duplicate valid active lease, no duplicate durable terminal transition, no unbounded claim/in-flight work; R8-R5 lease, boundedness and completion requirements pass.
8. R8-R4 loaded-recovery throughput and post-Q0 stability gates pass independently.

Any violation is FAIL. Missing evidence, insufficient queue depth or an interrupted observation is INCONCLUSIVE and requires a full repeat. R8-20 remains P1 and conditional if SKIP LOCKED is not selected; non-selection is not PASS.

## 4. Worked arithmetic and edge cases

### 4.1 R8-R6 false PASS

Let n=10, K=100, equal eligibility, so Sᵢ=10. One worker claims all 100 events and each other worker claims zero. Deviations are 90 for the first worker and 10 for each other worker. If B=100, which R8-R6 permits because B is only the configured maximum batch, every worker passes |Xᵢ−Sᵢ|≤B. This is a formal PASS for a maximally unfair allocation.

### 4.2 Small K

For n=10, K=5, Q>0 and all ten workers eligible throughout the minute, no allocation can give every worker a claim. This is FAIL. If the queue was not sufficiently populated, the run is INCONCLUSIVE, never PASS.

For n=10, K=10 and equal weights, Sᵢ=1; each worker must receive exactly one claim. For K=15, Sᵢ=1.5; every worker must remain within one event of 1.5 and receive at least one.

### 4.3 Unequal eligible time

Expected shares use pᵢ=Eᵢ/E, not 1/n. However the fixture requires ten workers concurrently eligible throughout every fairness interval. A worker eligible for only half a minute does not meet that fixture; normalization must not disguise its absence. Any partial eligibility is timestamped with reason, and rolling service applies while the worker is eligible and Q>0.

### 4.4 Scheduler weights

With ten equally eligible workers, one worker at weight 0.01 and nine at weight 1 has expected share below one claim/minute at ordinary offered load. That policy conflicts with the mandatory per-worker 60-second service floor. It fails unless measured K is sufficient in every loaded minute for Kpᵢ≥1 for every worker. A tiny weight cannot be used to formally pass starvation.

### 4.5 Rotating and cumulative skew

A worker receiving claims at second 1 and second 60 has a 59-second gap; fixed minute boundaries alone can hide a long interval for other workers. R8-R7 therefore requires rolling 60-second checks and boundary evidence. Per-window deviations of +1 and −1 repeated ten times accumulate to +10/−10; the cumulative ±1 rule rejects that systematic skew.

## 5. Exact documentary diff

R8-R6 section 2.3 currently permits:

> for every worker i, the absolute difference between observed and expected claims is no greater than one predeclared maximum claim batch B: |Xᵢ−Sᵢ|≤B

R8-R7 replaces that tolerance with:

> for every worker i in every complete 60-second window, |Xᵢ−Sᵢ|≤1 event; B_cfg≤1 event per claim operation in the dedicated fairness run. Also require |XᵢΣ−KΣpᵢΣ|≤1 event over the full ten-window run and at least one claim per worker in every rolling 60-second interval with continuously non-empty backlog.

R8-R6's ten-window requirement remains, with cumulative fairness added. K=0 under continuously loaded backlog is FAIL; an actually empty or underfilled queue is INCONCLUSIVE, not PASS. Weighted scheduling is permitted only when each continuously eligible worker's expected share is ≥1 claim per loaded minute. R8-R6, R8-R5 lease uniqueness/boundedness/no-duplicate criteria, R8-R3 worker count and R8-R4 throughput/stability gates remain intact.

## 6. Cross-document consistency

- **R8:** R8-20 requires ≥10 workers, shared backlog, SKIP LOCKED, one valid lease per event and bounded fair claiming. R8-R7 does not reduce these requirements; it makes fairness non-vacuous.
- **R8 section 4.6 / WP-D / WP-F:** tenant-level fairness and bounded queues/pools remain separate scale/noisy-neighbor concerns. R8-R7 is worker-level lease-claim fairness, not a replacement for R8-24.
- **R8-R3:** ≥10 workers, bounded claims, no duplicate terminal transitions and conditional P1 remain. Its loaded-recovery rate requirement is unchanged.
- **R8-R4:** 10,000/min only during eligible loaded recovery while Q>Q0; post-Q0 three consecutive one-minute stability windows with Cᵢ≥Aᵢ and Qᵢ≤Q0. R8-R7 is an independent fairness qualification, not a throughput substitution.
- **R8-R4 independent verification report V-01:** restored worker count, bounded claims and fairness traceability remains addressed by R8-R5/R8-R6; R8-R7 closes mathematical loopholes in R8-R6's B tolerance and ten-window aggregation.
- **R8-R5/R8-R6:** both remain unchanged. R8-R7 is a separate corrective addendum and takes precedence only where its explicit event-level batch/deviation/cumulative rules are stricter.

## 7. Status and change boundary

- R1–R4: **OPEN/BLOCKER**.
- D1–D10: **PENDING**.
- Physical W-3/TC topology: **UNVERIFIED**.
- AUDIT-008/009: **OPEN**.
- Customer-data admission: **NO-GO**.
- Implementation: **NOT AUTHORIZED**.
- PG16/PG17 tests: **NOT RUN**.
- R8-20: **P1, conditional; NOT RUN**.
- R8-R7 criteria: **PROPOSED QUALIFICATION CORRECTION**, not measured production SLOs.

Documentation only: one new Markdown file on existing Coordination. R8, R8-R3, R8-R4, the independent verification report, R8-R5 and R8-R6 are not modified. No source code, architecture, SQL/DDL, schema, migrations, tests, CI/workflows, infrastructure, deployment, database state, workers, customer data, main, CORE branches or Issue #174 are changed. No merge, implementation or test execution is started.

**Disposition:** R8-R6 has a formal false-PASS path when B is large, lacks a cumulative ten-window skew bound and leaves low-K/weighted edge cases incomplete. R8-R7 corrects these by limiting fairness claim granularity to one event, requiring loaded-work minimum service, one-event per-window and cumulative deviations, and rolling 60-second starvation evaluation. All existing blockers and customer-data NO-GO remain.
