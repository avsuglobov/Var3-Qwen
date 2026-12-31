# S2-01B-R8-R10 — Independent verification report

**Date:** 2026-12-31  
**Branch:** `Coordination`  
**Audited HEAD:** `43b4c0af4ed8c136ad6afe251ea019a9676fb3d5`  
**Audited artifact:** [R8-R10 — Nonterminal backlog vs claimable queue semantics](../plans/S2-01B-R8-R10-NONTERMINAL-VS-CLAIMABLE-QUEUE-SEMANTICS-20261231.md)  
**Audited artifact blob SHA:** `abf62339ff976f924ed286c6e17a525022bdc330`  
**Disposition:** INDEPENDENT DOCUMENT REVIEW COMPLETE — CORRECTIONS REQUIRED BEFORE FAIRNESS-QUALIFICATION USE

## 1. Executive conclusion

R8-R10 makes a useful and necessary separation between the full nonterminal backlog used by R8-R4 and the worker/cohort-specific claimable opportunity used for fairness. Its definitions of unique event counting, authoritative acquisition, cohort matching, lease ownership, and tri-state evidence disposition materially improve the prior specification.

However, this review does **not** recommend treating R8-R10 as qualification-ready without a small follow-up correction. Two HIGH findings remain:

1. The canonical state partition and its reconciliation equation contradict the stated relationship between queued events and `Q_claimable`.
2. The per-worker active-time formula can stop the fairness clock when worker-specific claimability disappears for reasons other than lawful lease exhaustion, conflicting with R8-R9 and R8-R10's own rule that policy/scope exclusion is not a lawful pause.

One MEDIUM finding concerns event identity across source-epoch changes. These are specification/measurement defects; they do not establish that an implementation is defective. No runtime, database, queue, telemetry or test evidence was available or exercised.

**Overall:** R8-R10 is directionally sound and preserves the R8-R4 backlog accounting intent, but its queue-state reconciliation and active-time semantics need correction before the document can serve as an unambiguous acceptance oracle.

## 2. Review scope and method

The review read the published R8-R10 document in full and compared its normative dependencies and stated compatibility with:

- R8-R4 — recovery throughput and post-baseline stability acceptance;
- R8-R5 — multi-worker lease acceptance;
- R8-R6 — fair-claiming starvation and distribution;
- R8-R7 — one-event batch bound and cumulative fairness;
- R8-R8 — half-open time-boundary semantics;
- R8-R9 — time authority and active-service-time measurement closure;
- the R8-R8 independent semantic audit report.

The review checked the live `Coordination` branch ref, the R8-R10 blob SHA, and the current blobs of the named predecessor documents. It was a semantic/documentary review only. It did not execute PG16/PG17 tests, inspect a live database, validate deployed worker behavior, run a queue simulation, or verify production telemetry.

## 3. Findings

### F-01 — HIGH: QUEUED-CLAIMABLE partition contradicts Q_claimable reconciliation

**Locations:** R8-R10 §§2.2, 3.2, 7 and scenario 6.

Section 2.2 defines `QUEUED-CLAIMABLE` as a nonterminal event that is currently acquirable by at least one applicable cohort worker. Under that definition, every event in the `QUEUED-CLAIMABLE` state belongs to the cohort union `C_W), and therefore must be counted in `Q_claimable`.

Section 7 then defines the state partition reconciliation using `Q_queued_claimable`, but says that `Q_claimable` may be lower than the queued-state count because not every queued event is claimable by the fairness cohort. That statement is incompatible with the state name and definition in §2.2. If a queued event is not claimable by any cohort worker, it cannot simultaneously be in the defined `QUEUED-CLAIMABLE` state.

This is not merely terminology: a qualification implementation could derive different counts depending on whether it follows the state partition or the cohort eligibility graph. It can produce an impossible reconciliation and an ambiguous fairness denominator.

**Required correction:**

- Separate the durable lifecycle state from cohort-specific claimability.
- Rename the partition state to a neutral state such as `QUEUED-UNLEASED` (or define another exact state predicate that does not assert cohort claimability).
- Define `Q_queued_unleased` as the count of events in that durable state.
- Define `Q_claimable` independently as the distinct union of events acquirable by at least one frozen-cohort worker, including only the explicitly allowed atomic-reclaim cases.
- State the set relationship explicitly. If all claimable events must be queued/unleased or atomically reclaimable, specify the additional reclaimable set and its overlap/deduplication rule rather than asserting that one count may be lower without a formal set equation.
- Update the reconciliation equation and all 24 scenarios to use the corrected state name and set relationships.

**Acceptance check:** no event can be simultaneously classified as queued-but-not-cohort-claimable and as `QUEUED-CLAIMABLE`; the state partition, `Q_nonterminal`, and `Q_claimable` reconcile from one canonical event set without double counting.

### F-02 — HIGH: worker active-time clock can pause on non-lease policy/scope exclusion

**Locations:** R8-R9 §5.1; R8-R10 §§6.1–6.4 and 8–9.

R8-R9 defined the active-time clock using worker readiness and a shared non-empty fairness queue, while recording worker-specific event claimability separately. It explicitly said that when shared queue load exists but no event is claimable by a worker because of policy or scope, this is not a queue-empty pause; persistent non-claimability under the frozen fairness policy is an eligibility/policy failure.

R8-R10 changes the formula to:

`dτ_i(t) = 1[Ready_i(t) AND Q_claimable_i(t) > 0] × dt`

This makes the worker's active clock stop whenever its own claimable set becomes empty. Yet §6.2 permits a lawful pause only when valid, unexpired leases are the sole reason for unavailability; §6.3 expressly says policy/scope exclusion and scheduler decisions are not lawful lease exhaustion. The formula therefore pauses the clock in cases that the accompanying prose says must not be treated as lawful pauses. Outside the strict ten-worker fixture, this can leave a worker's starvation deadline unadvanced indefinitely while shared queue work remains.

The strict fixture's separate `Q_claimable ≥ n` and `M_W=n` conditions catch some system-caused load failures, but they do not repair the per-worker active-time rule for other R8-R9 service intervals or remove the internal contradiction.

**Required correction:**

- Preserve separate predicates for worker readiness, shared fairness-queue load, and worker-specific claimability.
- Define exactly which conditions pause active service time: at minimum, a genuinely empty shared queue; and, only if retained, a separately proven lawful lease-exhaustion interval meeting every §6.2 condition.
- Do not let policy/scope exclusion, scheduler preference, stale state, dead lease owners, or expired-but-reclaimable leases pause the clock.
- For a ready cohort worker while shared fairness load exists, classify lack of worker-specific claimability according to the frozen policy as FAIL or INCONCLUSIVE, not as an unbounded pause.
- Reconcile the formula, §§6.2–6.4 and scenarios 2–5, 10–12 and 20 with R8-R9's selected active-time model.

**Acceptance check:** every interval with a ready worker and shared fairness backlog has an explicit, deterministic disposition; only enumerated, evidenced pause causes stop the clock, and no policy/scope exclusion can silently defer a starvation deadline.

### F-03 — MEDIUM: logical event identity is not fully defined across source-epoch changes

**Locations:** R8-R10 §§2.1, 3.1 and 7; R8-R9 §§3.1–3.3.

R8-R10 describes one logical event as having an immutable event ID “within a source epoch.” R8-R9 also requires source identity and source epoch, and explicitly anticipates source lineage/failover changes. The pair `(source_epoch, event_id)` distinguishes records across epochs, but by itself does not prove that a replayed event after failover is a new logical event rather than the same accepted event observed in a new epoch.

If the same logical event is re-emitted or reconstructed under a new source epoch with a different epoch-scoped identity, the current wording does not define whether it is counted once or twice in `Q_nonterminal`, arrivals `A`, terminal completions `C`, or the claimable union.

**Required correction:**

- Define a stable canonical logical-event identity that survives source-epoch/failover transitions, or define a durable cross-epoch lineage/deduplication mapping.
- Specify how retries, CDC replay, restored snapshots and source failover map to that identity.
- Require unresolved cross-epoch identity collisions or missing lineage to be INCONCLUSIVE, never silently count as a new arrival.

**Acceptance check:** replaying the same logical event in a new source epoch cannot increase `Q_nonterminal), `Q_claimable` or `A` a second time; only a genuinely new accepted logical event can do so.

## 4. Positive verification results

The following parts are internally coherent at the document level and should be retained while closing the findings:

1. **Backlog versus fairness purpose:** R8-R10 correctly assigns R8-R4 conservation, recovery and terminal-drain accounting to `Q_nonterminal`, not lease claims or retry attempts.
2. **Unique event counting:** lease acquisition, renewal, release, retry and reclaim do not create or terminalize a second logical event.
3. **Claimable union:** counting each event once across the worker cohort avoids multiplying one event by the number of workers.
4. **Matching concept:** `M_W) addresses the false-positive case where `Q_claimable ≥ n` but the eligibility graph cannot provide distinct events to all n workers.
5. **Authoritative acquisition:** stale cache/replica expiry is not enough; atomic reclaimability is required before an expired lease contributes to claimable work.
6. **Lease-exhaustion safeguards:** the owner-liveness, progress, expiry, uniqueness and watermark conditions are materially stronger than treating every no-claim interval as benign.
7. **Independent acceptance gates:** R8-R4 throughput/stability, R8-R5 lease uniqueness, and R8-R7 fairness remain distinct; one criterion's PASS does not imply another's PASS.
8. **Evidence completeness:** ordered transitions, source positions, watermarks and consistent logical cuts are required; missing evidence is INCONCLUSIVE rather than PASS.
9. **Boundary scenario coverage:** the 24 scenarios cover the important distinction between leased/delayed/blocked backlog and actual claimable opportunity, subject to the corrections in F-01/F-02.

## 5. Predecessor compatibility and preservation check

At the audited HEAD, the following current blob SHAs were observed:

| Artifact | Blob SHA |
|---|---|
| R8-R4 recovery/stability correction | `6fbda5382634984f5cab98d51e5b70a94fbb3928` |
| R8-R5 multi-worker lease restoration | `69a3d395a6c72520ed132312473086685c4fe21c` |
| R8-R6 fair-claiming acceptance | `6d4be36318028e892193fa4c099c6444f5f97856` |
| R8-R7 batch/cumulative fairness correction | `d7cb119d61e888d2e34c4fc97acec43a5ca45e0a` |
| R8-R8 time-boundary semantics | `bdee8450d321edda6c18bea1e0cf40082f8a8bcc` |
| R8-R9 time-authority/measurement closure | `8b655edc65ef93e57d0086904de370d17939d9b2` |
| R8-R8 independent semantic audit | `ede78458c22462b29edfd724aec53bae87026821` |
| R8-R10 audited artifact | `abf62339ff976f924ed286c6e17a525022bdc330` |

The audit found no reason to rewrite R8-R4 through R8-R9 as part of this report. The findings are isolated to the additive R8-R10 semantics and can be closed in a separate documentation-only correction. No predecessor was edited by this review.

## 6. Status, limits and disposition

- R8-R10: **REVIEWED — CORRECTIONS REQUIRED** (F-01 and F-02 HIGH; F-03 MEDIUM).
- R8-R4 backlog accounting: retained; no test or operational PASS established.
- R8-R7/R8-R9 fairness qualification: proposed criteria only; not measured.
- R1–R4: **OPEN/BLOCKER**.
- D1–D10: **PENDING**.
- Physical W-3/TC topology: **UNVERIFIED**.
- AUDIT-008/009: **OPEN**.
- Customer-data admission: **NO-GO**.
- Implementation: **NOT AUTHORIZED**.
- PG16/PG17 tests: **NOT RUN**.
- R8-20: conditional P1, **NOT RUN / NOT PASSED**.

This report is an independent semantic/documentary review of published Markdown only. It does not claim that production code or a deployed queue violates these rules. It does not establish a live database topology, deployed worker set, lease behavior, clock quality, source watermark, telemetry completeness or production performance. No tests were run and no PASS is asserted.

**Change boundary:** one new Markdown report on the existing `Coordination` branch only. No source code, SQL/DDL, schema, migrations, tests, CI/workflows, infrastructure, deployment, database state, workers, customer data, `main`, CORE branches or Issue #174 are changed. No implementation, merge or test execution is authorized.

**Final disposition:** retain R8-R10's two-queue model and its separation from R8-R4. Close F-01 and F-02 before using its state reconciliation and active-time rules as a qualification oracle; close F-03 before cross-epoch/replay measurements are relied upon. Until then, affected fairness measurements are INCONCLUSIVE and the existing customer-data NO-GO remains unchanged.
