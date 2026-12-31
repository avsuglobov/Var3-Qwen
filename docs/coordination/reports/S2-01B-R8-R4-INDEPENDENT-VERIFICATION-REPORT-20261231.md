# S2-01B-R8-R4 — Independent verification report

**Date:** 2026-12-31  
**Branch reviewed:** `Coordination`  
**Reviewed commit:** `cf5f394d78d188c00186f7467bf1eb5e2ea3dd90`  
**Parent:** `45235f60b2dc70b71c872d2715cec75f62170ece` (R8-R3)  
**Disposition:** R8-R4 arithmetic and two-gate acceptance model are consistent with R8-R3 and the consolidated R8 plan, with one test-coverage omission clarified below. This report is documentation-only and does not authorize implementation.

## 1. Evidence and commit verification

The GitHub branch lookup returned `Coordination` at exactly `cf5f394d78d188c00186f7467bf1eb5e2ea3dd90`. The commit metadata identifies the expected subject, parent R8-R3 commit and one-file change.

GitHub compare, R8-R3 parent to R8-R4:
- `ahead_by=1`, `behind_by=0`, `total_commits=1`;
- exactly one file, `docs/coordination/plans/S2-01B-R8-R4-RECOVERY-THROUGHPUT-AND-STABILITY-ACCEPTANCE-CORRECTION-20261231.md`;
- status `added`, 168 additions, 0 deletions.

The R8-R4 file currently resolves to blob `6fbda5382634984f5cab98d51e5b70a94fbb3928`. The existing R8-R3 and consolidated R8 files resolve to their expected blobs `ecd155eae6b4f7c0ad99f6d2ed2cc4f460fd54b7` and `5b1ac01637da9b012631f14af527bed48e639334`, respectively. The parent-to-commit comparison proves neither prior document was changed by the R8-R4 commit. The branch head matches the reviewed commit.

GitHub reports the commit signature as **unsigned** (`verification.verified=false`, reason `unsigned`). The commit and tree contents are verifiable through GitHub metadata and compare results, but the commit is not cryptographically signed.

## 2. PASS criteria cross-check

R8-R3 defines the accounting identity:

`Q(end) = Q(start) + A − C`

with Q0 measured before the burst, accepted arrivals A, and unique durable terminal dispositions C. R8-R4 retains that model and explicitly includes queued, leased and in-flight nonterminal work in Q; retries, claims, duplicate attempts and transient acknowledgements do not inflate C. Durable terminal quarantine is counted only where it is an approved final disposition and is reported separately from success. This is consistent with the R8-R3 definitions.

R8-R4 correctly separates the former combined condition into:
1. **Loaded recovery capacity:** 10,000 unique durable terminal events/min only while Q>Q0 and eligible work is available; complete 60-second windows are measured directly, and a final partial window is prorated and rounded up. Capacity is inconclusive, not passed by extrapolation, if eligible work is exhausted before Q0.
2. **Post-Q0 stability:** three consecutive, non-overlapping one-minute windows after first return to Q≤Q0; each window requires Cᵢ≥Aᵢ and Qᵢ(end)≤Q0. The throughput floor is actual accepted arrivals, not an artificial 10,000/min.

This resolves the R8-R3 ambiguity without weakening the R8-R1 synchronous deny-fence rule. R8-R4 also retains the 10-minute burst return-to-Q0 deadline and the separate 100,000-event backlog ≤15-minute objective. It does not conflate the two workloads or claim that 100,000 events drain in 10 minutes.

## 3. Independent arithmetic checks

| Scenario | Recalculation | Result |
|---|---|---|
| Five-minute burst | (5,000−2,500)×5 | +12,500 events |
| Loaded recovery net drain | 10,000−2,500 | 7,500/min |
| Burst increment drain | 12,500/7,500 | 1⅔ min = 100 sec |
| First 60 sec | 10,000−2,500 | −7,500 backlog |
| Remaining 40 sec | 10,000×40/60, rounded up | ≥6,667 completions; net reduction ≥5,000 |
| Total at 100 sec | 10,000+6,667 | ≥16,667 completions; backlog reduction ≥12,500 |
| 100k backlog | 100,000/7,500 | 13⅓ min = 13 min 20 sec |
| 100k remaining after 10 min | 100,000−7,500×10 | 25,000 |
| Gross rate for 100k to zero in 10 min | 100,000/10+2,500 | 12,500/min |

The calculations are internally consistent. The 100-second example is a theoretical constant-rate illustration; exact integer arrivals/completions and measured queue counts govern a real run, as R8-R4's rounding note states. The three stability windows correctly avoid imposing a 10,000/min floor when actual ingress is lower.

## 4. Boundary-case review

- **Insufficient eligible work:** R8-R4 correctly makes the loaded-capacity result inconclusive and requires a repeat with a valid backlog fixture; it does not convert idle time into capacity evidence.
- **Ingress below 10,000/min after Q0:** the stability gate requires only Cᵢ≥Aᵢ and Qᵢ(end)≤Q0, with actual ingress recorded.
- **Ingress continues:** both R8-R3 and R8-R4 prohibit pausing or suppressing arrivals to make recovery appear successful.
- **Q0 nonzero:** Q0 remains measured, not assumed zero; burst recovery targets Q0, while the independent outage-drain case targets zero.
- **Retries, duplicate delivery, lease reclaim and quarantine:** attempts are not counted as throughput; durable terminal dispositions are counted once and success/quarantine are reported separately.
- **Interrupted stability observation:** a missing/interrupted window restarts the three-consecutive-window observation.
- **Deny-fence race:** R8-R4 explicitly preserves the zero-post-fence-admission invariant; the throughput/stability changes do not weaken admission fencing.
- **100k backlog:** the ≤15-minute objective remains distinct; at the reference rates, 10 minutes leaves 25,000 events.

## 5. Finding and documentary clarification

**Finding V-01 — R8-20 worker-lease acceptance detail is not repeated in the R8-R4 reconciliation row.**

The consolidated R8 test definition specifies R8-20 as at least 10 workers claiming a shared backlog with `SKIP LOCKED`, with one valid lease per event and bounded fair claiming. R8-R3's conditional R8-20 row additionally calls out ≥10 workers, bounded claims, no duplicate terminal transitions and fair distribution. R8-R4 retains the conditional P1 classification and loaded-recovery throughput clarification, but its shortened row does not explicitly restate the ≥10-worker, bounded-claim and fair-claiming conditions.

This is an acceptance-traceability omission, not evidence that the underlying R8-20 test was waived or that the architecture changed. The clarification for R8-20 in this report is: **if the multi-worker SKIP LOCKED implementation is selected, retain the R8/R8-R3 requirement for ≥10 workers, one valid lease per event, bounded claims and fair claiming/distribution, while applying the R8-R4 10,000/min criterion only during eligible loaded recovery; no 10,000/min floor applies after Q0.** The original R8-20 scope and conditional applicability remain authoritative.

No arithmetic or two-gate PASS defect was found that requires changing R8-R4's core acceptance model. This report records the R8-20 traceability clarification separately; it does not edit or rewrite R8, R8-R3 or R8-R4.

## 6. Status and limits

- R1–R4: **OPEN/BLOCKER**; this document review does not close any blocker.
- D1–D10: **PENDING**.
- Physical W-3/TC topology: **UNVERIFIED**.
- AUDIT-008/009: **OPEN**.
- Customer-data admission: **NO-GO**.
- Implementation: **NOT AUTHORIZED**.
- PG16/PG17 tests: **NOT RUN**; no tests or CI were executed as part of this review.
- Rates and thresholds: proposed qualification targets, not measured production capacity or approved SLOs.

Only the present verification report is added to the existing `Coordination` branch. No source code, SQL/DDL, schema, migrations, tests, CI/workflows, infrastructure, deployment, database state, workers, customer data, `main`, CORE branches or Issue #174 are modified. No merge or implementation is performed.

**Final disposition:** R8-R4's core throughput/stability split and calculations pass independent documentary review. Preserve the R8-20 multi-worker lease conditions explicitly when executing that conditional test. All R1–R4 blockers remain open.
