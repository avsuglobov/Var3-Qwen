# S2-01B-R8-R5 — R8-20 multi-worker lease acceptance restoration

**Date:** 2026-12-31  
**Branch:** `Coordination` only  
**Parent:** R8-R4 independent verification report, commit `6f453f3a3d73934358e84f2816956bbc568c87fb`  
**Finding addressed:** V-01  
**Status:** DOCUMENTATION-ONLY ACCEPTANCE CLARIFICATION — NO IMPLEMENTATION AUTHORIZATION

## 1. Purpose and scope

R8-R4's reconciliation row for R8-20 shortened the worker-lease acceptance criteria and omitted explicit repetition of the original R8/R8-R3 conditions. This addendum restores traceability for the conditional multi-worker `SKIP LOCKED` path.

This correction applies **only if** the implementation under qualification selects multi-worker `SKIP LOCKED` leases. It does not require adopting that implementation. It restores the existing acceptance conditions; it does not change architecture, lease protocol, throughput targets, test priority, applicability or any other test.

## 2. Authoritative R8-20 PASS criteria

When multi-worker `SKIP LOCKED` is selected, R8-20 passes only when all of the following are demonstrated with a shared eligible backlog:

1. **Worker concurrency:** at least **10 workers** concurrently participate in claiming the shared backlog through `SKIP LOCKED`. Record configured and observed worker counts and the interval of concurrent participation. Merely configuring 10 workers without demonstrating concurrent claims is insufficient.
2. **Lease uniqueness:** each event has at most one valid active lease at a time; concurrent claimers do not obtain duplicate valid leases for the same event. Record claim/lease identifiers and event-level outcomes sufficient to demonstrate this.
3. **Bounded claims:** each claim operation is bounded by the configured claim-batch limit; total outstanding claims/in-flight leased work remains within the explicitly configured worker, batch and database-pool/resource limits. Record those limits and observed maxima. No unbounded fetch, claim batch, lease accumulation or connection growth is permitted.
4. **Fair claiming/distribution:** claiming is fair across eligible workers under a shared backlog; no worker monopolizes the claim stream while other eligible workers remain starved. Report per-worker claim counts, successful terminal completions, lease expirations/reclaims, wait time and observed distribution over the same measurement interval. Any skew or starvation must be explained against the configured scheduling policy and available work; an aggregate throughput number alone does not prove fairness.
5. **No duplicate terminalization:** every event reaches at most one durable terminal transition, including under concurrent claims, lease expiry/reclaim and retry. Claims, retries and duplicate attempts are not counted as terminal throughput.
6. **R8-R4 loaded-recovery throughput:** the **10,000 unique durable terminal events/min** target applies only during eligible loaded recovery while Q>Q0 and enough eligible work is available. Apply R8-R4's complete-window and final-partial-window measurement rules.
7. **R8-R4 post-Q0 stability:** after first return to Q≤Q0, apply the three consecutive one-minute stability windows (Cᵢ≥Aᵢ and Qᵢ(end)≤Q0). There is **no 10,000/min floor** after Q0; actual accepted ingress must be matched.

If fewer than 10 workers are actually participating, claims are unbounded, fairness cannot be evidenced, or duplicate valid leases/terminal transitions occur, R8-20 fails for the selected multi-worker path. If the feature is not selected, R8-20 remains conditional/not applicable as defined by the original R8 plan; it must not be reported as passed merely because it was not selected.

## 3. Exact documentary diff

The R8-R4 row being clarified is:

`| R8-20 multi-worker SKIP LOCKED leases | P1 | If selected, demonstrate 10,000/min only during eligible loaded recovery; no 10,000/min requirement after Q0. Capture per-minute unique terminal completions and eligible backlog. |`

The restored R8-R5 acceptance row is:

`| R8-20 multi-worker SKIP LOCKED leases | P1 | If selected: demonstrate ≥10 concurrent workers claiming a shared backlog with SKIP LOCKED; one valid lease per event; bounded claim batches and bounded in-flight claims within configured worker/pool limits; fair claiming/distribution with per-worker evidence; no duplicate terminal transitions. Apply 10,000 unique durable terminal events/min only during eligible loaded recovery (Q>Q0); after Q0 apply the three-window actual-arrival stability gate, with no 10,000/min floor. |`

**Diff summary:** retain the R8-R4 loaded-recovery and post-Q0 gates; restore the R8/R8-R3 ≥10-worker, one-valid-lease-per-event, bounded-claims and fair-claiming conditions; make their evidence observable. No other R8-20 property is altered.

## 4. Cross-document consistency and references

- **Consolidated R8**, section 6 test matrix, R8-20: `>=10 workers claim shared backlog with SKIP LOCKED`; PASS: one valid lease per event and bounded fair claiming. R8-R5 retains all of these conditions.
- **R8-R3**, section 6 test reconciliation, R8-20: if selected, measured 10,000/min gross recovery completion with `≥10 workers`, bounded claims, no duplicate terminal transitions and fair distribution. R8-R5 preserves each condition and limits the rate requirement to the loaded interval as later clarified by R8-R4.
- **R8-R4**, section 6, R8-20: loaded recovery throughput only while eligible backlog exists; no 10,000/min requirement after Q0. R8-R5 retains both rules without weakening either.
- **R8-R4 independent verification report**, finding V-01: identifies the omitted worker-count, bounded-claim and fair-claiming details. R8-R5 closes that documentary traceability finding without editing the report.
- **R8-R4 R8-20 classification:** P1 remains unchanged. Conditional applicability remains unchanged.

The R8-R4 document, R8-R3 document, consolidated R8 document and independent verification report are intentionally left untouched. This addendum is the separate, later acceptance clarification to be read alongside them for R8-20.

## 5. Evidence required in a future test record

A future R8-20 run record must include:
- exact source commit, PostgreSQL version (PG16 and PG17 where applicable), test topology and whether the multi-worker path was selected;
- configured worker count, observed concurrent worker count and timestamps;
- claim-batch limit, worker concurrency limit, DB pool limit and observed maximum claims/in-flight leases/connections;
- per-event claim and lease identity sufficient to verify one valid lease per event;
- per-worker claims, completions, wait times, expirations/reclaims and distribution;
- duplicate claim/lease and duplicate terminal-transition counts (expected zero);
- eligible backlog, accepted arrivals, unique durable terminal completions and Q/Q0 samples by measurement window;
- R8-R4 loaded-recovery and post-Q0 stability gate results reported separately.

No test is executed or marked passed by this document.

## 6. Status and change boundary

- R1–R4: **OPEN/BLOCKER**.
- D1–D10: **PENDING**.
- Physical W-3/TC topology: **UNVERIFIED**.
- AUDIT-008/009: **OPEN**.
- Customer-data admission: **NO-GO**.
- Implementation: **NOT AUTHORIZED**.
- PG16/PG17 tests: **NOT RUN**.
- R8-20 priority **P1** and conditional applicability are unchanged.

Documentation only, on the existing `Coordination` branch. Only this new Markdown addendum is to be added. No edits to R8, R8-R3, R8-R4 or the R8-R4 independent verification report; no source code, SQL/DDL, schema, migrations, tests, CI/workflows, infrastructure, deployment, database state, workers, customer data, `main`, CORE branches or Issue #174 changes. No merge, implementation or test execution.

**Disposition:** V-01 is closed as a documentation traceability omission by restoring the complete conditional R8-20 acceptance criteria in this separate addendum. The technical test remains NOT RUN and is not passed; R1–R4 remain OPEN/BLOCKER.
