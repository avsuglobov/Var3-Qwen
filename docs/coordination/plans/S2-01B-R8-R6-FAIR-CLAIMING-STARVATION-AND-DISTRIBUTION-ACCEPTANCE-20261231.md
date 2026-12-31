# S2-01B-R8-R6 — R8-20 fair-claiming operational acceptance

**Date:** 2026-12-31  
**Branch:** Coordination only  
**Parent:** R8-R5, commit aebf7c1f51f6f5f5435e53cf4d75920bcdc152cf  
**Finding:** R8-R5 restores fair claiming but does not yet quantify starvation, skew or observation duration.  
**Status:** DOCUMENTATION-ONLY ACCEPTANCE DETAIL — NO IMPLEMENTATION AUTHORIZATION

## 1. Purpose and scope

Independent review finds R8-R5 consistent with R8, R8-R3, R8-R4 and the R8-R4 verification report. It correctly restores ≥10 concurrent workers, one valid lease per event, bounded claims, fair claiming, no duplicate terminalization and the R8-R4 throughput/stability gates. Its remaining gap is that “no worker monopolizes ... while other eligible workers remain starved” lacks reproducible numeric PASS/FAIL boundaries.

This addendum operationalizes only that fairness phrase. It does not relax original requirements, change R8-20's P1 priority or conditional applicability, select SKIP LOCKED, alter architecture, or replace the R8-R4 gates. All earlier documents remain unmodified.

## 2. Fairness measurement contract

### 2.1 Eligibility and expected share

A worker is eligible only while all are true and timestamped: healthy and running; enabled for this queue; has a free configured execution/claim slot; can obtain a connection within the configured pool budget; and at least one eligible event is available to the shared queue. A worker cannot be relabelled ineligible after the fact. Paused, unhealthy, saturated or policy-excluded intervals must be recorded with reason and duration.

For worker i, Eᵢ is its eligible seconds in the window; E = ΣEᵢ. The fixture must keep at least 10 workers concurrently eligible throughout the fairness observation. If fewer than 10 are eligible, the setup fails; it is not a fairness pass.

Let K be all unique valid event claims acquired by all eligible workers in the window. For equal-weight workers, expected share Sᵢ = K × Eᵢ/E. If and only if a weighted scheduler is explicitly configured before the run, use Sᵢ = K × (wᵢEᵢ)/Σ(wⱼEⱼ), and preserve the immutable configured weights. Post-run weight changes are prohibited. Xᵢ is the observed unique claims acquired by worker i; retries, renewals and duplicate attempts are not additional claims.

This normalizes for legitimate differences in eligibility time without excusing starvation of a continuously eligible worker.

### 2.2 Starvation ceiling

**PASS:** while shared eligible backlog exists and a worker remains eligible, the interval between successive successful claims by that worker must never exceed **60 consecutive seconds**. Its initial successful claim must occur within 60 seconds after it becomes eligible while backlog is available. Any longer interval is starvation and fails R8-20 even if aggregate throughput or later averages look healthy.

The 60-second bound aligns with the one-minute queue/arrival/completion evidence cadence already required by R8-R3/R8-R4; it does not grant permission to skip a window. Evaluate every interval using monotonic timestamps. Missing telemetry is inconclusive and requires a complete repeat. If the queue is genuinely empty, the clock pauses. A worker blocked by a predeclared hard resource limit is ineligible only for the independently recorded interval; if this leaves fewer than 10 concurrently eligible workers, the setup/resource-bound gate fails rather than waiving fairness.

### 2.3 Distribution-skew ceiling

For every complete 60-second window with continuously non-empty shared eligible backlog and at least 10 concurrently eligible workers:

**PASS:** for every worker i, the absolute difference between observed and expected claims is no greater than one predeclared maximum claim batch B:

|Xᵢ − Sᵢ| ≤ B

B is fixed before the run and independently verified from configuration and claim telemetry. Sᵢ is based on eligible worker-time and any predeclared scheduler weights as defined above.

**Rationale:** Sᵢ is the mathematically expected share for the worker's actual eligible opportunity. One bounded, indivisible claim batch is the maximum allowance for batch quantization/window-boundary effects. Allowing more than one batch would permit repeated batch-level capture by another worker and would no longer demonstrate fair distribution. B is not an invented percentage and cannot be enlarged after observing skew. The separate 60-second starvation ceiling is absolute: the ±B allowance cannot excuse a continuously eligible worker receiving no work while backlog exists.

Report K, E, Eᵢ, Sᵢ, Xᵢ, B and signed deviation for every worker/window. Jain's fairness index may be reported as a diagnostic only; it cannot substitute for or override per-worker starvation and deviation gates. If K=0 despite eligible backlog, the window cannot pass fairness and the loaded-work fixture must be corrected and repeated.

### 2.4 Observation duration

The dedicated R8-20 fairness contention run must include **10 consecutive complete, non-overlapping 60-second windows** (10 minutes) with shared eligible backlog and at least 10 concurrently eligible workers in every window. All 10 windows must pass individually; averaging across windows is prohibited.

Ten repeated windows use the existing one-minute evidence cadence and expose persistent or rotating monopolization that a single snapshot would miss. The R8-R4 reference recovery can finish in 100 seconds, so it cannot alone prove sustained fair distribution. Run this 10-minute fairness observation separately under continuing offered work; this does not change the R8-R4 recovery-rate scenario. A missing/interrupted window, loss of shared backlog, fewer than 10 eligible workers or missing per-worker telemetry invalidates the observation and requires a complete repeat.

For each window preserve raw timestamps, eligibility, K, Xᵢ, Sᵢ, deviation, maximum claim-wait interval, B, queue depth, lease state, per-worker completions and reclaims.

### 2.5 Other R8-20 gates remain independent

Fairness does not replace:
- ≥10 workers actually concurrently claiming the shared backlog with SKIP LOCKED; configured-but-idle workers do not count.
- At most one valid active lease per event.
- Bounded claim batches and bounded total in-flight leases within configured worker, batch and DB-pool/resource limits.
- Per-worker durable terminal completions, wait/latency, expirations and reclaims; claim share cannot conceal work that never terminalizes.
- At most one durable terminal transition per event; attempts, retries, renewals and duplicate deliveries do not count as throughput.
- R8-R4's 10,000 unique durable terminal events/min only during eligible loaded recovery while Q>Q0, using its complete-window and final-partial-window rules.
- R8-R4's three consecutive one-minute post-Q0 stability windows, each Cᵢ≥Aᵢ and Qᵢ(end)≤Q0, with no 10,000/min floor.

The 10-minute fairness run is a separate contention qualification; it does not alter or replace either R8-R4 gate.

## 3. PASS/FAIL decision

The selected multi-worker SKIP LOCKED path passes R8-20 only if all R8-R5 requirements and all of the following pass:

1. At least 10 concurrently eligible workers claim the shared backlog throughout the 10-window observation.
2. No continuously eligible worker waits more than 60 seconds between successful claims, including its initial claim.
3. In every complete 60-second window, each worker's observed claim count is within one predeclared maximum claim batch B of its eligible-time/weight-adjusted expected share.
4. All 10 windows pass independently; no missing data, hidden ineligibility or cross-window averaging.
5. Lease uniqueness, bounded batches/in-flight work, no duplicate terminalization, per-worker evidence and both R8-R4 throughput/stability gates pass.

Any starvation interval >60 seconds, any per-window deviation >B, duplicate valid lease, duplicate terminal transition, unbounded claim/in-flight work, or fewer than 10 concurrently eligible workers is FAIL for the selected path. Incomplete evidence is INCONCLUSIVE and requires a repeat, not PASS. If SKIP LOCKED is not selected, R8-20 remains conditional/not applicable under R8/R8-R5 and must not be reported as passed.

## 4. Threshold rationale and non-weakening analysis

- **60-second starvation ceiling:** aligns with the pre-existing one-minute raw evidence cadence in R8-R3/R8-R4 and makes “no starvation” falsifiable at that cadence; it adds no multi-minute grace period.
- **One-batch distribution deviation:** derived from the configured indivisible claim unit and expected share adjusted for eligible worker-time. It allows only one batch of quantization/boundary deviation; no arbitrary percentage is introduced and B cannot be tuned after the run. The independent starvation ceiling prevents a large B from legitimizing zero service.
- **10 consecutive windows:** repeated measurement at the existing 60-second cadence, rather than a favorable snapshot. A separate sustained run is necessary because the 100-second recovery example is too short to establish sustained fairness.
- **Eligibility adjustment:** avoids penalizing legitimate availability differences while immutable timestamps, reasons and the ≥10-worker fixture prevent post-hoc exclusion.
- **No replacement of existing gates:** these thresholds supplement R8 bounded fair claiming, R8-R3's ≥10 workers/bounded claims, R8-R4's two recovery/stability gates and V-01's independent-review clarification.

These are proposed qualification criteria, not measured production SLOs or approved guarantees. They require normal platform-owner review; publication closes no R1–R4 blocker and authorizes no implementation.

## 5. Exact documentary diff

R8-R5 section 2 currently says:

> **Fair claiming/distribution:** claiming is fair across eligible workers under a shared backlog; no worker monopolizes the claim stream while other eligible workers remain starved. Report per-worker claim counts, successful terminal completions, lease expirations/reclaims, wait time and observed distribution over the same measurement interval. Any skew or starvation must be explained against the configured scheduling policy and available work; an aggregate throughput number alone does not prove fairness.

R8-R6 replaces only that fairness paragraph, for interpretation of the fairness criterion, with:

> **Fair claiming/distribution:** while shared eligible backlog exists, at least 10 workers remain concurrently eligible during a 10-minute observation consisting of ten complete 60-second windows. No continuously eligible worker may wait more than 60 seconds between successful claims (including its initial claim). In each window, for each worker, observed unique claims Xᵢ must be within one predeclared maximum claim batch B of expected share Sᵢ, where Sᵢ is total unique claims K multiplied by that worker's eligible worker-time share (or predeclared scheduler-weighted eligible-time share): |Xᵢ−Sᵢ|≤B in every window. Report per-worker claims, expected share, eligible seconds, deviation, durable completions, wait, expirations/reclaims and all window data. A failed window cannot be averaged away; missing evidence is inconclusive and requires a full repeat. Jain's index is diagnostic only and cannot override these gates.

No other R8-R5 criterion is removed or weakened. Its ≥10-worker, one-valid-lease-per-event, bounded-claims, no-duplicate-terminalization, R8-R4 loaded-recovery and post-Q0 gates remain intact.

## 6. Cross-document consistency

- **R8 section 8, R8-20:** ≥10 workers claim shared backlog with SKIP LOCKED; PASS requires one valid lease per event and bounded fair claiming. R8-R6 quantifies fairness without changing worker count, lease uniqueness or boundedness.
- **R8 section 4.6 and WP-D/WP-F:** requires fair scheduling, per-Tenant fairness, bounded queues/pools and a measured scale envelope. Worker-level R8-20 fairness complements, but does not replace, R8-24 Tenant-level noisy-neighbor fairness.
- **R8-R3 section 6:** retains conditional ≥10-worker R8-20, bounded claims, no duplicate terminal transitions and fair distribution. R8-R6 adds measurable starvation/distribution criteria; R8-R3's 10,000/min loaded-recovery condition remains as later refined by R8-R4.
- **R8-R4 gates A/B and section 6:** 10,000/min applies only while Q>Q0 and eligible work exists; post-Q0 stability is three actual-arrival windows without a 10,000/min floor. Both remain unchanged.
- **R8-R4 independent verification report, V-01:** identified omitted ≥10-worker, bounded-claim and fair-claiming detail. R8-R5 restored traceability; R8-R6 operationalizes the remaining qualitative fairness phrase. The report is not edited.
- **R8-R5:** all original conditions remain; R8-R6 adds numeric fairness subcriteria only. Priority P1 and conditional applicability remain unchanged.

## 7. Future test evidence

In addition to the R8-R5 record, capture:
- worker ID, health/enabled state, configured slots and pool availability with monotonic eligibility start/end timestamps and exclusion reasons;
- immutable scheduler weights (if any), B, worker/pool/resource limits and configuration source;
- for each of the 10 one-minute windows: K, E, Eᵢ, Sᵢ, Xᵢ, signed deviation, maximum continuous claim wait, queue/backlog availability and concurrent eligible worker count;
- per-worker lease/event IDs, active-lease uniqueness, claims, durable completions, completion/wait latency, expiry/reclaim counts and terminal outcomes;
- raw time series and calculation output sufficient to recompute every result;
- independent R8-R4 loaded-recovery and post-Q0 stability evidence, reported separately.

No test is executed or marked passed by this document.

## 8. Status and change boundary

- R1–R4: **OPEN/BLOCKER**.
- D1–D10: **PENDING**.
- Physical W-3/TC topology: **UNVERIFIED**.
- AUDIT-008/009: **OPEN**.
- Customer-data admission: **NO-GO**.
- Implementation: **NOT AUTHORIZED**.
- PG16/PG17 tests: **NOT RUN**.
- R8-20: **P1, conditional; NOT RUN**.
- Thresholds: **PROPOSED QUALIFICATION CRITERIA**, not measured production SLOs.

Documentation only: one new Markdown file on existing Coordination. R8, R8-R3, R8-R4, the independent verification report and R8-R5 are not modified. No source code, architecture, SQL/DDL, schema, migrations, tests, CI/workflows, infrastructure, deployment, database state, workers, customer data, main, CORE branches or Issue #174 are changed. No merge, implementation or test execution is started.

**Disposition:** R8-R5's qualitative fair-claiming requirement is operationalized by a 60-second starvation ceiling, a per-window one-claim-batch deviation bound and ten consecutive one-minute fairness windows. All prior gates and blockers remain in force.
