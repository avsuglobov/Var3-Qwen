# S2-01B — Consolidated Tenant Lifecycle blocker closure and execution plan

**Date:** 2026-12-31  
**Repository:** `avsuglobov/Var3-Qwen`  
**Coordination baseline:** `83569a4d2ba5afae4ae72e2f9e93e0c5d144c466`  
**Product baseline (`main`):** `b93751331bd12a7b7e32db38946447afdaf5383e`  
**Existing CORE target:** `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` @ `b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d`  
**Issue:** [#174 — Tenant isolation regression suite for F-01/F-02/F-03](https://github.com/avsuglobov/Var3-Qwen/issues/174)  
**Plan status:** IMPLEMENTATION IN PROGRESS — three fast-forward CORE commits published through `7dfed6df1ea21e8eb22a7e2f19b0f134935cf1f7`; latest SHA has fresh CI/hosted E2E runs queued/pending; R1–R4 AND D1–D10 NOT CLOSED  
**Execution boundary:** existing CORE target only; existing Coordination for plans/reports; no new branches, no PR, no merge, no changes to `main`.

---

## 1. Purpose and precedence

**Execution checkpoint:** [S2-01B implementation and CI results report](../reports/S2-01B-TENANT-LIFECYCLE-IMPLEMENTATION-AND-CI-RESULTS-20261231.md). The hosted GitHub Actions runners are now the execution environment: they performed checkout of the exact CORE SHA and ran fresh PG16/PG17 and quality suites. First code commit `cbafc632455ac0aa640734e3ef8421ffc4e1a83b` adds the executable R8-R4…R8-R10 queue-acceptance model and F-01–F-03 tests. Remaining jobs/gates are tracked in the report. The previous environment-blocked handoff remains historical and is superseded for CI execution by this hosted-runner checkpoint.

This document consolidates the S2-01B R1–R4 tasks/blockers, the R8 architecture and R8-R1…R8-R10 corrections, and independent verification findings F-01…F-03 into one sequenced execution plan for Tenant Lifecycle.

The user instruction dated 2026-12-31 explicitly requests implementation of Tenant Lifecycle in the existing CORE target, including source, SQL/DDL, migrations, tests and PG16/PG17 CI, without further permission requests. For this execution, that instruction expands the earlier test-focused scope recorded in Issue #174: implementation changes are now in scope on the already-existing target branch. It does **not** authorize changing `main`, creating branches or PRs, merging, deploying, activating runtime workers, applying migrations to shared/production/staging databases, admitting customer data, or bypassing still-unresolved owner/security/DBA facts.

This is an engineering execution authorization, not a substitute for missing D1–D9 policy/evidence decisions. No agent may fabricate those decisions or mark them approved. Where a decision affects the safe schema, credential model, deployed topology, provider behavior or operational activation, the implementation must preserve fail-closed behavior and remain non-admitting until the required evidence exists.

The latest mandatory gate lists a root `README.md`, but the live repository root listing on this baseline contains no `README.md`. This is recorded as a process-document discrepancy. The remaining mandatory Coordination documents were located and read; the missing root README must be resolved in the repository process documentation before claiming the entire mandatory gate is satisfied. No production action is permitted by this plan.

## 2. Live baseline and verified branch state

### 2.1 Refs

| Ref | Verified SHA | State |
|---|---|---|
| `Coordination` | `83569a4d2ba5afae4ae72e2f9e93e0c5d144c466` | Live coordination baseline |
| `main` | `b93751331bd12a7b7e32db38946447afdaf5383e` | Read-only product baseline |
| `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` | `b7d4803f90edabfe15c3ee6036ab26a3bd1dd24d` | Only existing CORE target found |

The CORE target is a fast-forward descendant of main: 264 commits ahead, 0 behind, merge base equal to `main@b937513...`. The compare contains a broad, already-present set of Tenant, storage, Outbox, route and test changes. Do not treat the branch as an empty task branch or overwrite/recreate its work. The branch inventory returned only this one CORE branch; no second existing CORE target was present at baseline.

### 2.2 Existing CI evidence on exact current CORE SHA

- CI run [52905413102](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52905413102): completed SUCCESS at `b7d4803...`; all 16 listed jobs succeeded, including quality/typecheck/lint/build, Tenant lifecycle PostgreSQL, PostgreSQL tenancy/reliability/migration concurrency, SaaS schema/foundation/commercial/AI-credit, TXCORE PG16/PG17, and entitlement projection PG16/PG17.
- CORE hosted E2E run [52905413004](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52905413004): completed SUCCESS at `b7d4803...`; all 11 listed jobs succeeded, including real-HTTP Tenant acceptance PG16 and PG17, Tenant acceptance isolated PG16/PG17, durable outbound Outbox PG16/PG17, TXCORE cluster-mutating integration PG16/PG17, AST/call graph and required CORE gate.
- Main CI run [52760297311](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52760297311): completed SUCCESS at `main@b937513...`.

These are valid CI results for those exact historical SHAs. They are not tests of changes made after those SHAs. For the first implementation SHA `cbafc632455ac0aa640734e3ef8421ffc4e1a83b`, fresh runs are [CORE hosted E2E #461](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52968161306) and [CI #2711](https://github.com/avsuglobov/Var3-Qwen/actions/runs/52968161357); executed jobs have succeeded to date, with the required CORE gate and two CI jobs still queued at the time of this checkpoint. See the implementation report for exact job results and artifacts. No claim is made that every R1–R4 blocker is closed or that production topology/deployed worker state is proven. AUDIT-008/009 and customer-data NO-GO remain unchanged. Every new commit must receive fresh PG16 and PG17 runs.

### 2.3 Source documents and evidence baseline

- [R1 correction task](../tasks/S2-01B-R1-REPORT-CORRECTIONS-TASK-20261231.md) — blob `1b379653bc4cf75660099b504a768e31b218e77f`.
- [R2 evidence report](../reports/S2-01B-R2-EVIDENCE-REPORT-20261231.md) — blob `d14208ef07f7247bab44b65de1c3a64e7dd69fb4`.
- [R3 complete writer inventory](../reports/S2-01B-R3-COMPLETE-WRITER-INVENTORY-20261231.md) — current blob `cf77f4c468b5f4e4a91fefec4494236a94bc0ab9`.
- [R4 blocker closure plan](S2-01B-R4-R1-R4-BLOCKER-CLOSURE-PLAN-20261231.md) — current blob `348bbdd728ba294f692b07ee03218bf430472bc5`.
- [R5 D1–D10 response register](../decision-packs/S2-01B-R5-D1-D10-OWNER-RESPONSE-REGISTER-20261231.md) — blob `5c8dac1ad41b07b33a32a726454a127c18095336`.
- [R8 Tenant Lifecycle architecture and closure plan](S2-01B-R8-AUTOMATED-SAAS-TENANT-LIFECYCLE-ARCHITECTURE-AND-CLOSURE-PLAN-20261231.md).
- [R8-R1 revocation, scale and test corrections](S2-01B-R8-R1-INDEPENDENT-REVIEW-CORRECTIONS-20261231.md).
- [R8-R2 cardinality/scale profile](S2-01B-R8-R2-CARDINALITY-AND-SCALE-PROFILE-CORRECTIONS-20261231.md).
- [R8-R3 burst/recovery backlog correction](S2-01B-R8-R3-BURST-RECOVERY-BACKLOG-ACCEPTANCE-CORRECTION-20261231.md).
- [R8-R4 throughput/stability correction](S2-01B-R8-R4-RECOVERY-THROUGHPUT-AND-STABILITY-ACCEPTANCE-CORRECTION-20261231.md).
- [R8-R4 independent verification](../reports/S2-01B-R8-R4-INDEPENDENT-VERIFICATION-REPORT-20261231.md).
- [R8-R5 multi-worker lease acceptance restoration](S2-01B-R8-R5-R8-20-MULTIWORKER-LEASE-ACCEPTANCE-RESTORATION-20261231.md).
- [R8-R6 fair-claiming/starvation acceptance](S2-01B-R8-R6-FAIR-CLAIMING-STARVATION-AND-DISTRIBUTION-ACCEPTANCE-20261231.md).
- [R8-R7 batch bound/cumulative fairness correction](S2-01B-R8-R7-FAIR-CLAIMING-BATCH-BOUND-AND-CUMULATIVE-FAIRNESS-CORRECTION-20261231.md).
- [R8-R8 fairness time-boundary semantics](S2-01B-R8-R8-FAIRNESS-TIME-BOUNDARY-SEMANTICS-20261231.md).
- [R8-R8 independent semantic audit](../reports/S2-01B-R8-R8-INDEPENDENT-SEMANTIC-AUDIT-REPORT-20261231.md).
- [R8-R9 time authority and fairness measurement closure](S2-01B-R8-R9-TIME-AUTHORITY-AND-FAIRNESS-MEASUREMENT-CLOSURE-20261231.md).
- [R8-R10 nonterminal vs claimable queue semantics](S2-01B-R8-R10-NONTERMINAL-VS-CLAIMABLE-QUEUE-SEMANTICS-20261231.md).
- [R8-R10 independent verification report](../reports/S2-01B-R8-R10-INDEPENDENT-VERIFICATION-REPORT-20261231.md).

All linked documents are inputs to this plan, not proof of implementation or approval. Their exact current blobs must be rechecked before a code change relies on them.

---

## 2.4 First implementation checkpoint — hosted runner execution

- CORE target advanced by one normal commit to `cbafc632455ac0aa640734e3ef8421ffc4e1a83b`; the compare against prior CORE HEAD contains exactly two added files: `web/lib/server/tenant-lifecycle-queue-acceptance.ts` and `web/tests/tenant-lifecycle-queue-acceptance.test.ts`.
- The executable acceptance model implements distinct `Q_nonterminal`, `Q_queued_unleased`, cohort `Q_claimable`, maximum matching, worker active-time pause classification, and canonical logical-event identity/deduplication across source epochs.
- CI #2711 Vitest: 137 test files passed, 11 skipped; 1,544 tests passed, 78 skipped. The new F-01–F-03 test file passed all 8 tests. Typecheck, lint, color checks, eval dry-run and production build passed.
- CI PG16 Tenant Lifecycle integration: 11/11 tests passed. TXCORE integration and W-4 entitlement projection jobs passed on PG16 and PG17.
- Hosted E2E: Tenant acceptance isolated PG16/PG17 passed; durable Outbox acceptance PG16/PG17 passed; real-HTTP two-Tenant acceptance PG16 and PG17 each passed 120/120 checks with 0 failures; AST audit passed. Artifacts are linked in the implementation report.
- At checkpoint time, CORE required-gate job and CI postgres-tenancy/postgres-reliability jobs were still queued. No overall workflow PASS is claimed until these finish.
- This first slice closes only the executable measurement-model corrections for F-01/F-02/F-03 at the test-model level; it does not implement the production Outbox worker or lifecycle projection and does not close R1–R4.
- No SQL/DDL/migration or runtime behavior was changed in this first slice. D1–D10 remain pending where external owner evidence is required; customer-data NO-GO remains.

## 2.5 Second implementation checkpoint — duplicate-worker guard and Tenant generation fence

The latest CORE ref is `7dfed6df1ea21e8eb22a7e2f19b0f134935cf1f7`; `main` remains `b93751331bd12a7b7e32db38946447afdaf5383e`. See [implementation checkpoint 2](../reports/S2-01B-TENANT-LIFECYCLE-IMPLEMENTATION-CHECKPOINT-2-20261231.md).

- Commit `8c6ac1b918f0b488349f7ca0296992fbd529c1ed` deduplicates ready worker identities before maximum matching, rejects contradictory readiness observations and invalid timestamps, and adds two regression tests. This prevents a repeated worker record from artificially increasing `M_W`.
- Commit `7dfed6df1ea21e8eb22a7e2f19b0f134935cf1f7` adds additive W-3 Workspace mapping generation metadata. Tenant suspension/closure and reactivation advance the parent generation; old approved mappings become pending review; mapping approval and explicit membership updates stamp the current generation. Request, public-route and worker resolvers require the Workspace mapping generation to match the Tenant generation.
- This is a partial local W-3 generation fence. It is not proof of a synchronous TC deny fence, cross-database zero-revocation window, complete external writer inventory or R1 closure. The schema is additive and no live/shared/production database was modified.
- Fresh CI #2713 and CORE hosted E2E #463 were created for the exact latest SHA and were queued/pending at checkpoint. Earlier SHA runs are not substituted. CI #2711 on the first implementation SHA completed SUCCESS; CORE hosted E2E #461 substantive jobs passed but its final required gate remained queued. The superseded CORE E2E #462 was cancelled and is not PASS evidence.
- F-01–F-03 remain production-open: executable measurement-model corrections are tested, but no production CDC lineage consumer or deployed fairness scheduler has been integrated. R1–R4 remain OPEN/BLOCKER. D1–D10, W-3/TC topology, AUDIT-008/009 and customer-data NO-GO remain unchanged.

## 3. Consolidated R1–R4 work and blockers

### R1 — explicit W-3 User identity bridge and credential-free TC principal

**Status: OPEN / BLOCKER.**

Confirmed constraints:
- W-3 user IDs are TEXT-capable; TC actor/user identity is UUID. A UUID-shaped string or coincidental equal UUID is not an identity proof.
- W-3 authentication credentials are in the encrypted auth block; TC `app.users.pass_hash/pass_salt` are NOT NULL in the inspected TC schema.
- Password hashes, salts, MFA secrets, recovery codes and session tokens must not be copied to TC. Dummy hashes, hash-of-hash, shared salts and login/email/name matching are prohibited.

Required engineering:
1. Trace current authentication, user creation/update/disable/delete, session issuance and all actor-resolution paths on the exact CORE HEAD.
2. Implement an explicit immutable opaque W-3 user ID → TC principal UUID bridge with unique constraints, FK/consistency rules, lifecycle status, version, audit trail and revocation semantics.
3. Reject unmapped, duplicate, orphan, ambiguous, disabled, revoked and stale identities; never cast or infer IDs.
4. Choose a credential-free TC principal model only after D1/D2 authority and schema decisions are available. Preferred proposal is a dedicated principal table; alternative external-only mode in `app.users` requires complete auth-path impact analysis and strict credential-mode constraints.
5. Ensure actor resolution is server-derived after W-3 authentication; client actor/Tenant/Workspace values cannot establish identity.

Acceptance: positive mapped actor; non-UUID W-3 IDs; duplicate/orphan/missing mapping; disable/revoke race; stale generation; attempted credential copy; old TC password login path; rollback/replay; PG16 and PG17.

### R2 — backward-compatible Outbox state machine and migration

**Status: OPEN / BLOCKER.**

Confirmed constraints:
- Existing TC status vocabulary: `pending`, `delivering`, `delivered`, `failed`, `dead`; existing runtime writes only legacy fields.
- Proposed lifecycle adds lease/retry/dead-letter/reconciliation/hold semantics. Old and new states must not be equated without proof.
- Existing legacy readers/writers and deployed workers have not been completely inventoried.

Required engineering:
1. Inventory all source readers/writers, migration sources, worker consumers, provider adapters and deployed versions.
2. Define explicit old→new semantic mapping and legal transition table; distinguish `failed` from `dead_letter` and `delivering` from `leased`.
3. Use expand-first compatibility: additive metadata or side table first; preserve legacy status vocabulary and inserts while mixed versions may exist.
4. Define safe treatment of existing pending/delivering/delivered/failed/dead rows, including active/expired lease, unknown provider result and exhausted attempts.
5. Add rollback/pause semantics that retain backlog; do not drop/overwrite events.
6. Contract/remove legacy compatibility only after complete reader/writer inventory, evidence and explicit schema/DBA decision.

Acceptance: legacy rows and old writer; old/new binary matrix; crash before/after commit; unknown provider result; idempotent replay; duplicate delivery; pause/resume; rollback; PG16/17 migration and concurrency tests.

### R3 — complete Tenant/Workspace lifecycle synchronization and revocation

**Status: OPEN / BLOCKER.**

Identified W-3 writers include dedicated Tenant registration/activation/control-plane/membership services, first Workspace provisioning, Workspace route provisioning and legacy Workspace writers (`createWorkspace`, `addMember`, `ensureUserWorkspace`). R3 also inventories W-3 migrations/triggers, TC-0101…TC-0108, supplemental SQL, privileged/admin tools, scheduler and TC command/outbox path.

Confirmed gaps/limits:
- Legacy Workspace writers do not guarantee paired Tenant mapping/membership synchronization in the same path.
- No tracked trigger was identified that atomically mirrors W-3 Tenant, Workspace, identity or membership lifecycle to TC.
- W-3 and TC use separate DSNs/pools; repository configuration does not prove same or different physical PostgreSQL topology.
- External/manual DBA writes, deployed schedulers, external jobs, retained DB objects and live grants/triggers/RLS are not proven absent.
- Current TC command path reads Tenant/Workspace fences, but repository review did not identify a production SaaS route invoking the adapter or prove a deployed TC Outbox worker.

Required engineering:
1. Re-inventory every lifecycle writer on exact target HEAD, including route, legacy, admin, scheduler, bootstrap, import, trigger/function and test-only writers; classify source evidence vs unknown external paths.
2. Route all in-repository lifecycle mutations through a single audited service boundary or proven equivalent; eliminate bypass paths or make them fail closed.
3. Same physical transaction domain may use atomic source+fence/outbox updates only after independently proving physical database/transaction identity per environment.
4. If separate or unproven domains, use W-3 source-side durable outbox and TC consumer/saga; revocation uses a synchronous TC deny fence before successful acknowledgement, then canonical W-3 revocation + durable outbox and asynchronous projection/reconciliation.
5. Unknown COMMIT: retain deny fence and reconcile by idempotency key; no blind retry or re-enable.
6. Establish monotonic versions/generations, fixed lock order, idempotency, duplicate/reorder handling, bounded retries, backfill, reconciler, quarantine and metrics.
7. For successful revoke acknowledgement, no subsequently admitted protected TC command may rely on the revoked identity/scope/generation. If durable deny fence cannot be proven, do not acknowledge success.
8. Keep dependent TC command admission fail-closed while mirror/fence is missing, stale, ambiguous or unreconciled; do not insert per-customer human approval as a substitute for automation.

Acceptance: every writer path; duplicate/reordered/out-of-order events; revoke-vs-command races; crash at each commit boundary; unknown commit; consumer down/delayed; stale cache/replica/token; parent revoke; backfill/reconcile; cross-Tenant and cross-Workspace denial; PG16/PG17.

### R4 — canonical User/Tenant/Workspace identity and membership authority

**Status: OPEN / BLOCKER.**

Required engineering:
1. Produce an entity/property authority matrix for User authentication, User principal, Tenant, Workspace, Tenant membership, Workspace membership, status and generation.
2. Specify ID type, source-of-truth, immutable mapping, uniqueness/FK, allowed conversion and conflict resolution for each entity.
3. Separate authentication, identity mapping, authorization/membership, lifecycle state and TC command ledger.
4. W-3 owns authentication/session and (subject to owner decision) canonical Tenant/Workspace/membership lifecycle; TC owns command/receipt/audit/Outbox ledger; TC control rows are versioned authorization fences/projections, not independent identity authority, unless an attributable owner decision states otherwise.
5. Prove that every protected route, worker and command derives context from the authoritative server-side mapping and current membership/generation.

Acceptance: matrix-backed source assertions, no login/email/name joins, no UUID casts, stale and revoked membership, conflicting projections, orphan references, and PG16/PG17.

---

## 4. Consolidated R8 architecture decisions and technical invariants

The following R8 series defines the proposed engineering contract. The exact numerical thresholds are qualification targets, not observed production SLOs.

### R8 — automated Tenant Lifecycle architecture

- Resolve actor and scope server-side; never trust client-supplied actor/Tenant/Workspace authority.
- Every mutation carries operation type/schema/policy version, idempotency key, canonical request hash, correlation ID and expected generations.
- Use durable lifecycle state machine and auditable monotonic versions.
- If one physical transaction domain is proven, use atomic source/fence/outbox transaction.
- If DB topology is separate or unproven, use source-side durable Outbox + TC consumer/saga; do not assume same database from DSN labels.
- Revoke synchronously at TC deny fence before success acknowledgement; asynchronously complete full projection. Unknown outcomes remain fenced pending reconciliation.
- Tenant Admin handles delegated Tenant-local lifecycle; Platform Operator handles global governance, exceptional security/support, rollout and audited break-glass. Do not create per-Tenant platform-owner approval for routine customer actions.
- Automated reconciliation, bounded retry, quarantine, fair scheduling and operational metrics are required.
- Existing 30 R8 test IDs remain applicable as classified; 25 P0 entries including conditional P0 cases, 5 P1 entries. PG16/PG17 required for every applicable test; all remain NOT RUN until fresh evidence.

### R8-R1 — revocation consistency and scale

- Asynchronous delivery alone cannot provide zero revocation window.
- Same-DB path: serialize revocation and command admission on one durable fence lock/order.
- Cross-DB path: commit TC deny fence before reporting revoke success; then commit canonical W-3 revoke + outbox; reconcile idempotently; never blindly re-enable after unknown outcome.
- Revocation acceptance includes 1,000 concurrent admissions racing 100 revocations; crash at every boundary; 15-minute event delay; stale cache/replica/token; parent revoke.
- Proposed scale envelope is qualification-only: 100k Tenants, 1m principals, 500k Workspaces, 5m membership grants, 2,500 operations/min sustained and 5,000/min burst. It is not a measured capacity claim.

### R8-R2 — coherent cardinality profile

Synthetic cohort distribution: 80k small Tenants × 3 average users = 240k; 15k medium × 10 = 150k; 4k large × 50 = 200k; 1k X-Large × 410 = 410k. Total 100k Tenants / 1m users. Dataset targets 500k Workspaces and 5m active membership grants. These are reproducible test profile values, not production counts.

### R8-R3 — backlog arithmetic

For queue depth, `Q(end)=Q(start)+A−C`. Burst: 5,000 arrivals/min for 5 minutes, 2,500 completions/min gives +12,500 backlog. Recovery: continuing ingress 2,500/min, gross terminal processing 10,000/min, net drain 7,500/min. The 12,500 burst drains in 1m40s theoretically; 100k backlog drains in 13m20s at the same net rate.

### R8-R4 — two independent recovery gates

- Throughput: ≥10,000 unique durable terminal transitions/min only during eligible loaded recovery while `Q_nonterminal>Q0` and enough eligible work exists.
- Stability: after first return to `Q_nonterminal≤Q0`, three consecutive non-overlapping 60-second windows; each has `C_i≥A_i` and ending `Q_i≤Q0`; no 10k/min floor after Q0.
- Attempts, retries, lease claims and duplicate terminalizations do not count as unique terminal completions.

### R8-R5 — multi-worker lease safety

If SKIP LOCKED is selected: ≥10 workers actually claim concurrently; at most one valid lease/event; bounded claims and in-flight work; per-worker evidence and fair distribution; no duplicate terminal transitions. Non-selection is conditional/not applicable, never PASS.

### R8-R6/R8-R7 — fairness distribution

- Frozen eligible cohort; expected shares based on declared equal/weighted policy.
- Dedicated fairness qualification uses one-event claim granularity `B_fair=1`; bulk batch size is not a fairness tolerance.
- At least 10 eligible workers; `Q_claimable≥n` and a full matching of workers to distinct events (`M_W=n`) continuously through strict loaded fixture.
- At least one successful claim per continuously eligible worker in each rolling 60 seconds of active service time.
- Per-window and cumulative ten-window deviation each ≤1 event; no starvation gap >60 seconds; K=0 or 0<K<n under a continuously loaded fixture fails. Empty/underfilled harness is inconclusive, not pass.

### R8-R8/R8-R9 — time authority

- Fixed windows are half-open `[start,end)`; event at start included, event at end belongs to next window.
- Claim time is post-commit evidence; never a pre-COMMIT application timestamp mislabeled as commit time.
- A single logical measurement authority records source identity/epoch, commit-order evidence, monotonic time, UTC audit mapping, conservative time interval and source watermark.
- Pairwise uncertainty ceiling ≤1.00 ms is a proposed end-to-end budget; precision does not prove accuracy. Gap passes only if conservative upper bound ≤60,000 ms; fails only if conservative lower bound >60,000 ms; threshold-straddling evidence is inconclusive.
- Worker readiness and shared queue load are separate predicates. Queue-empty time pauses active service budget without PASS; it does not reset remaining budget. Policy/scope exclusion is not queue-empty.
- Initial/inter-claim/final gap checks and complete pre/post-roll/watermarks are mandatory.

### R8-R10 — separate backlog and claimable opportunity

- `Q_nonterminal`: all unique nonterminal logical events, including queued, leased, in-flight, delayed and blocked/quarantined; decremented only by durable terminal transition. Used for R8-R4 backlog/conservation/throughput/stability.
- `Q_claimable_i`: distinct events currently acquirable by worker i; `Q_claimable` is the distinct union across the frozen cohort, never multiplied by worker count. Used for fairness opportunity.
- `M_W`: bipartite maximum matching between cohort workers and distinct claimable events; strict loaded fairness requires `Q_claimable≥n` and `M_W=n`.
- A valid, unexpired lease may lawfully exhaust claimable opportunities only if all §6.2 R8-R10 conditions are proven. Stale/dead/expired-reclaimable leases, policy/scope exclusions and scheduler decisions are not lawful pauses.
- Queue-empty and lease-exhaustion semantics must not weaken R8-R4 backlog gates or R8-R7 loaded fixture.

---

## 5. R8-R10 independent findings F-01…F-03 and required corrections

### F-01 — HIGH: lifecycle state vs cohort claimability partition contradiction

Problem: R8-R10 calls a durable state `QUEUED-CLAIMABLE` while also saying the cohort's `Q_claimable` can be lower than that state's count. Those predicates contradict.

Correction required before implementation of queue measurement:
- Rename durable partition state to a neutral name such as `QUEUED-UNLEASED`.
- Define `Q_queued_unleased` independently from cohort claimability.
- Define `Q_claimable` as a separate distinct set union of worker-acquirable events plus explicitly allowed atomic-reclaimable events.
- Specify set inclusion/overlap/deduplication and update reconciliation equations and all 24 scenarios.
- Test that an unleased event unavailable to every cohort worker is not classified as claimable.

### F-02 — HIGH: per-worker active-time clock can pause on non-lease exclusion

Problem: formula `Ready_i AND Q_claimable_i>0` pauses the worker clock whenever worker-specific claimability disappears, while the prose says policy/scope exclusion is not a lawful pause.

Correction required:
- Separate worker readiness, shared fairness queue load, per-worker claimability and lease exhaustion.
- Only enumerated, evidenced causes may pause service time: genuinely empty shared queue and, if retained, a fully proven lawful lease-exhaustion interval.
- Policy/scope exclusion, scheduler preference, stale/dead lease owner and expired reclaimable lease must not silently stop the clock.
- For ready worker with shared fairness backlog but no worker-specific opportunity, classify FAIL or INCONCLUSIVE by frozen policy, never an unbounded pause.
- Align formula, prose and boundary scenarios with R8-R9.

### F-03 — MEDIUM: logical identity across source-epoch changes

Problem: `(source_epoch,event_id)` alone does not distinguish replay of the same logical event after failover from a genuinely new event.

Correction required:
- Define stable canonical logical-event identity across source epochs or a durable cross-epoch lineage/deduplication map.
- Specify CDC replay, retry, snapshot restore and failover identity mapping.
- Missing lineage/collision is INCONCLUSIVE; replay must not increment `Q_nonterminal`, `Q_claimable`, arrivals `A` or completions `C` twice.

All three findings are specification/measurement findings; they do not prove a production code defect. The corrections must be implemented in code/tests only after the canonical model is made internally consistent and tested against deterministic traces.

---

## 6. D1–D10 owner decision register — explicit residual blockers

The latest R5 register reports **10 PENDING / 0 APPROVED / 0 REJECTED / 0 NEEDS-REVISION**. General authorization to work on this task does not provide missing values or external evidence. Preserve the following as blocking inputs; do not self-approve:

| Decision | Required evidence/decision | Current effect |
|---|---|---|
| D1 | Authentication authority: W-3 vs alternative; Security/W-3 Auth review | No identity authority may be silently changed |
| D2 | Credential-free TC principal schema choice; full auth-path impact and DBA/Security review | No TC user schema contract migration |
| D3 | Immutable source key, mapping lifecycle, retention and reassignment/privacy policy | No production identity-map activation |
| D4 | Per-environment physical DB/cluster identity, primary/replica/failover topology, DBA/Infra evidence | No same-DB atomicity assumption |
| D5 | Signed entity/property canonical authority matrix | No ambiguous dual authority |
| D6 | Version/fence/lock/revocation semantics and DBA/Security review | No claim of zero stale window without proof |
| D7 | Live deployed old/new Outbox readers/writers and compatibility approval | No contract/constraint removal or new status emission to mixed versions |
| D8 | Provider idempotency, lookup/reconciliation, unknown-result and retry contract | No blind provider retry/replay |
| D9 | Deployed worker inventory, SRE/on-call, enablement/rollback authority | No worker activation/deployment |
| D10 | Exact scoped authorization for implementation, schema, CI and environments | Current user instruction authorizes repository engineering on named existing CORE branch; production/staging execution, route admission, runtime activation and customer-data access remain outside scope |

Where an owner decision is not necessary to write a safe, additive, non-admitting implementation slice, work may proceed with explicit proposal labels and fail-closed defaults. Where the decision changes canonical authority, credential model, live topology or irreversible migration semantics, stop that sub-slice without asking repeatedly; keep it blocked and continue independent work.

---

## 7. Execution sequence and deliverables

### Stage 0 — baseline, ownership and source inventory

1. Re-fetch live `Coordination`, `main`, CORE target and issue #174 before each write.
2. Read target branch's current source and migration chain; identify all existing Tenant lifecycle code already present at `b7d4803...`.
3. Record exact file/symbol/DDL/test evidence for all writers and consumers; do not duplicate already implemented functionality.
4. Verify current CI/workflow configuration and disposable DB fixture safety. No destructive fixture may target shared, staging or production DB.
5. Preserve the 264-commit target history; append normal fast-forward commits only.

Deliverable: file/symbol/writer/consumer matrix, gap list and pinned source baseline.

### Stage 1 — close F-01…F-03 specification defects in the executable model

1. Canonical event identity and cross-epoch lineage.
2. Neutral durable queue-state partition and exact set equations for `Q_nonterminal`, `Q_claimable_i`, `Q_claimable`, and `M_W`.
3. Active-time predicate and explicit pause reasons; policy/scope exclusion cannot pause.
4. Deterministic state-transition and time-boundary vectors.

Deliverable: executable pure-model tests plus corrected trace examples; report each finding CLOSED WITH TEST EVIDENCE or OPEN/BLOCKER.

### Stage 2 — R1 identity bridge and credential-free principal

1. Implement only a credential-free bridge compatible with the approved/verified auth authority.
2. Enforce unique opaque mapping, lifecycle status/version, audit and fail-closed resolution.
3. Keep secrets/credentials out of TC.
4. Add backfill preview/reconciliation and orphan/duplicate quarantine; no live backfill.

Deliverable: schema/code/tests and a reversible migration plan. If D1/D2/D3 prevents choosing a safe principal schema, this stage remains BLOCKED; do not invent schema policy.

### Stage 3 — R2 Outbox compatibility

1. Additive expand-first schema/metadata; no old status semantic collapse.
2. Compatibility matrix for old runtime, new runtime and paused/no worker.
3. Preserve unknown provider outcome and existing backlog; idempotent reconciliation.
4. Rollback/pause and mixed-version tests.

Deliverable: migrations and integration tests. No shared DB application or worker enablement.

### Stage 4 — R3/R4 lifecycle synchronization, fencing and authority

1. Make all in-repository Tenant/Workspace/User/membership writers enter a single controlled lifecycle boundary.
2. Legacy writer bypasses are removed, routed through the service, or fail closed.
3. Implement same-DB atomicity only if physical topology is proven; otherwise durable W-3 outbox + TC consumer/saga.
4. Add synchronous revoke deny fence before success acknowledgement; unknown commit stays fenced and is reconciled idempotently.
5. Implement monotonic versions, fixed lock order, race/replay/reorder handling, bootstrap/backfill, reconciler and quarantine.
6. Keep TC commands non-admitting while identity/fence/membership is stale, absent or ambiguous.

Deliverable: writer coverage matrix with code references; fault-injection tests; no claim of external writer completeness without external evidence.

### Stage 5 — PG16/PG17 test matrix

Run the following on each applicable PostgreSQL major version independently:

| Test group | Required cases | Gate |
|---|---|---|
| Identity | mapped/unmapped/duplicate/orphan/non-UUID/revoked/disabled/stale principal; no credential copy | P0 |
| Authority | W-3/TC mapping mismatch, membership change, Tenant/Workspace generation change | P0 |
| Lifecycle writers | register, activate, suspend, revoke, workspace create/map/approve, member add/remove, legacy bootstrap | P0 |
| Revocation races | ≥1,000 concurrent admissions vs 100 revokes; no admission after successful fence acknowledgement | P0 |
| Crash/unknown commit | crash before/after each source and TC commit; ambiguous outcome; retry/reconcile; no blind re-enable | P0 |
| Outbox compatibility | all legacy states/rows, mixed binaries, pause/resume, unknown provider result, replay and duplicate delivery | P0 |
| Ordering | duplicate/reordered/out-of-order sync, stale generation, late events, source epoch failover and replay | P0 |
| Queue model | F-01 partition equations, F-02 pause classification, F-03 cross-epoch dedupe; 24 R8-R10 boundary scenarios | P0 |
| Worker/lease | ≥10 actual workers if SKIP LOCKED selected; unique lease; bounded claims; no duplicate terminalization | Conditional P1 |
| Fairness | `Q_claimable≥n`, `M_W=n`, one-event bound, cumulative bound, rolling active-time service | P1 |
| Recovery | R8-R4 loaded 10k unique terminal/min while eligible and above Q0; separate 3-window stability gate | P1 |
| Scale | R8-R2 deterministic cardinalities; R8-R3/R4 backlog recovery arithmetic and fairness | P1 |

No test may mock the actual authorization/identity boundary. Unit tests can isolate pure calculations; integration/HTTP tests must exercise production service and PostgreSQL boundaries. Every job must identify PG major version and exact commit SHA.

### Stage 6 — CI, failure correction and evidence

1. Run targeted tests first, then full CI and hosted real-HTTP acceptance.
2. Require fresh PG16 and PG17 jobs for the exact new CORE SHA; do not reuse prior success.
3. On failure, inspect logs/artifacts, fix the root cause, rerun affected jobs and full required gate.
4. No PASS claim from skipped, cached, stale-SHA or partial jobs.
5. Publish final implementation handoff and detailed report in `Coordination`, including exact changed files, commits, run IDs, PG16/17 job results, findings status and residual blockers.

### Stage 7 — independent closure and release boundary

- R1–R4 close only with implementation evidence, complete writer/consumer evidence, PG16 and PG17 tests, DBA/Security/Infrastructure evidence where required, and independent review.
- AUDIT-008/009 remain OPEN until independently reviewed; this implementation task cannot self-close them.
- Customer-data admission remains NO-GO.
- No production/staging migration, deployment, runtime enablement, route admission, worker activation or merge occurs under this plan.

---

## 8. Change control and safety

- Coordination: plan/report/handoff artifacts only; never product code.
- CORE: existing branch `core/CORE-TENANT-ISOLATION-REGRESSION-20261230` only.
- `main`: read-only and must remain at its verified baseline unless the owner later issues a distinct instruction.
- No new branches; no PR creation; no merge/rebase/cherry-pick/force-push.
- No live production/staging/shared DB DDL, migrations, backfill, data writes or destructive fixture.
- No production/customer data, credentials, password verifiers, secrets or session tokens in test artifacts.
- No route admission, payment/provider activation, deployment or worker start.
- Any unexpected branch/Coordination movement, destructive-test risk, ambiguous schema authority, unknown DB topology or unapproved operational action is recorded BLOCKED; continue only independent, reversible, non-admitting work.

## 9. Current consolidated status

| Item | Status at plan publication |
|---|---|
| R1 identity bridge | OPEN / BLOCKER |
| R2 Outbox compatibility | OPEN / BLOCKER |
| R3 complete lifecycle synchronization | OPEN / BLOCKER |
| R4 canonical identity/membership authority | OPEN / BLOCKER |
| D1–D10 | 10 PENDING; 0 approved |
| R8 architecture | Proposed design baseline; implementation evidence required |
| R8-R4 recovery/stability | Criteria defined; not newly measured |
| R8-R5/R8-R7 worker/fairness | Conditional/criteria only; not newly measured |
| R8-R8/R8-R9 time authority | Criteria defined; not newly measured |
| R8-R10 | Model defined; F-01/F-02/F-03 corrections required |
| PG16/PG17 on current CORE SHA | Existing CI SUCCESS; not evidence for future commits |
| AUDIT-008/009 | OPEN |
| Customer-data admission | NO-GO |
| Production/staging DB actions | NOT AUTHORIZED |
| Merge / PR / new branch | NOT AUTHORIZED |

**Final disposition:** the work is now consolidated into one ordered execution programme. The user has explicitly requested repository implementation on the named existing CORE branch, but unresolved owner/evidence gates remain visible and cannot be fabricated. Proceed with safe, additive, non-admitting engineering slices; keep any slice dependent on an unresolved D1–D9 decision blocked. The existing CI PASS is a baseline only. No claim of R1–R4 closure or production readiness is made.
