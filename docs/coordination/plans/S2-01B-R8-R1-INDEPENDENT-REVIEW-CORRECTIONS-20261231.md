# S2-01B-R8-R1 — Independent review corrections: revocation consistency, scale envelope and test classification

**Date:** 2026-12-31  
**Branch:** `Coordination` only  
**Parent plan:** [S2-01B-R8 automated lifecycle architecture](S2-01B-R8-AUTOMATED-SAAS-TENANT-LIFECYCLE-ARCHITECTURE-AND-CLOSURE-PLAN-20261231.md)  
**Parent commit reviewed:** `403ed6ebc39923848f25551e7e8d1a7e1aff4ef7`  
**Status:** DOCUMENTATION CORRECTION ONLY — NO IMPLEMENTATION AUTHORIZATION

## 1. Purpose and review disposition

This addendum corrects three gaps in R8:

1. asynchronous cross-database propagation was described alongside a zero-stale-admission revocation guarantee without defining a synchronous revocation linearization point;
2. scale/fairness requirements were qualitative and lacked a reproducible operating envelope;
3. all 30 R8 test cases were marked simply “Required”, without priority, conditional applicability or release-gate semantics.

The correction is normative for future implementation planning and supersedes conflicting R8 wording. It does not claim that any guarantee is currently implemented or demonstrated.

**Review evidence boundary:** the R8 plan and its referenced repository evidence were re-read. No separately addressable R8-R1 independent-review task/report was found at the expected Coordination path or by repository search. Accordingly, this artifact records the technical corrections and independent re-evaluation; it does not attribute findings to an unavailable reviewer or invent an external review record.

## 2. Critical correction: revocation must not wait for asynchronous mirror delivery

### 2.1 The contradiction

R8 proposed that W-3 is authoritative, lifecycle events are delivered asynchronously to TC, and TC commands fail closed while the mirror is stale. That is safe for commands after TC has detected staleness, but it does **not** by itself guarantee zero stale authorization after a W-3 revocation: before the event reaches TC, TC may still admit a command against an apparently active mirror.

An asynchronous event, polling interval, cache TTL, worker SLA or eventual reconciliation cannot establish a zero-window revocation guarantee. “Fast propagation” is not equivalent to “no admission after revocation”.

### 2.2 Required semantic definition

For this design, **zero revocation window** means:

> After a revocation operation has returned success to its caller, no newly admitted protected TC command may rely on the revoked principal, Tenant membership, Workspace membership or authorization generation.

This is an admission guarantee, not a promise to retroactively cancel work that was validly admitted before the revocation linearization point. If cancellation of already admitted/in-flight work is required for a particular operation class, it must be separately specified and tested.

The linearization point must be durable and must serialize with every protected command admission. A cached authorization result, asynchronous notification, read replica, or uncoordinated local process state is not a valid linearization point.

### 2.3 Required protocol by topology

**Path A — one proven physical transaction domain**

Where the exact runtime connection and transaction domain are proven to be shared, a revocation transaction must:
1. lock the relevant principal/Tenant/Workspace authorization fence in the same lock order used by command admission;
2. persist the revocation and increment the authoritative generation;
3. persist the corresponding TC admission fence/audit/outbox evidence in the same transaction, where the approved authority model permits it;
4. commit before returning success.

Every protected command must validate and lock/read the current fence on the authoritative primary in its own admission transaction. It must not rely on a stale cache or replica. The lock order must ensure that an admission either linearizes before the revocation commit or observes the revoked/newer generation and is denied.

**Path B — separate databases, or topology not proven**

Use a synchronous deny barrier followed by asynchronous convergence; do not pretend the two databases commit atomically.

1. The revocation request is authenticated and resolved to immutable principal and scope identifiers.
2. Before acknowledging revocation, the service durably installs a **deny fence** in the TC admission authority. The fence is monotonic, scoped, idempotent and versioned. Every protected TC command checks that fence in the same transaction as admission, against the authoritative TC primary, with a lock/version protocol that serializes concurrent admissions.
3. Once the TC deny fence is committed, no new protected TC command for that scope can be admitted, even if the W-3-to-TC event stream is delayed or unavailable.
4. The service commits the canonical W-3 revocation and its durable lifecycle event/outbox. The operation returns success only after both the deny fence and canonical revocation have durable success evidence.
5. The asynchronous consumer/reconciler then converges TC's full identity/membership projection to the W-3 generation. The deny fence remains in force throughout propagation and is not removed by an older event.
6. If the W-3 commit outcome is unknown, the deny fence remains in force while the operation is reconciled by idempotency key against the authoritative primary. Never restore access merely because a response was lost.
7. If TC deny-fence installation fails or its commit outcome cannot be established, the API must not report successful revocation. The affected scope must be treated as non-admitting wherever the platform can enforce that locally; the caller receives a retryable/unknown result, not a false success.
8. If W-3 revocation fails definitively after the TC deny fence is committed, retain the deny fence and enter a durable recovery/quarantine state. A compensating re-enable is prohibited unless a separately authorized, version-checked recovery operation proves that access should be restored.

The TC fence is a security admission barrier, not a replacement for W-3 canonical lifecycle state. It is installed synchronously; detailed mirror synchronization remains asynchronous. This avoids per-customer human approval while preserving fail-closed behavior.

**Important:** if the architecture cannot provide a synchronous TC deny barrier and a serialized check on every protected admission, it cannot claim zero revocation window across separate databases. The permitted alternative is to weaken the stated guarantee explicitly (with an owner-approved maximum stale window) or to keep the affected TC command path disabled. It is not acceptable to keep the zero-window wording while relying on asynchronous delivery.

### 2.4 Session, token and cache requirements

- W-3 must revoke/advance its own session or identity generation as part of the canonical revocation transaction.
- Long-lived tokens must be checked against a current revocation/session generation or have a separately approved bounded validity model. Stateless token expiry alone does not provide immediate revocation.
- Authorization caches may be used only if invalidation is synchronously coupled to the deny barrier and failure is fail-closed. Otherwise protected command admission bypasses the cache and reads the authoritative fence.
- Read replicas are not admissible for revocation-sensitive authorization decisions unless a separately proven consistency contract guarantees the required generation.
- Tenant and Workspace parent revocation dominates child memberships. A stale child grant cannot override a newer parent deny generation.
- Every fence/event carries source identity, scope, monotonic generation, operation ID, schema version and correlation ID; secrets and credential verifiers are excluded.

### 2.5 Required revocation acceptance criteria

| ID | Measurable criterion | Gate |
|---|---|---|
| REV-01 | After API success, 0 protected commands whose admission linearization point is later than the deny-fence commit are admitted for the revoked scope | P0 |
| REV-02 | Under at least 1,000 concurrent admission attempts racing 100 revocations, no post-fence admission succeeds; all outcomes are attributable to an ordered fence generation | P0 |
| REV-03 | Kill the process at every boundary (before fence commit, after fence commit, before W-3 commit, after W-3 commit, before response); recovery never clears a committed deny fence or duplicates the revocation | P0 |
| REV-04 | Delay/drop/reorder lifecycle events for 15 minutes; the deny barrier continues to reject all post-fence protected admissions | P0 |
| REV-05 | Stale replica, stale cache, old token and lower-generation event variants cannot restore access | P0 |
| REV-06 | The API never returns success unless durable evidence exists for both the deny barrier and canonical revocation; unknown outcomes remain explicitly unknown and denied | P0 |
| REV-07 | Fence install and admission use a documented lock order; deadlock/retry tests prove no fail-open fallback | P0 |
| REV-08 | Parent Tenant/principal revocation denies all subordinate Workspace scopes even when child projection events are delayed | P0 |

The “0” in these criteria is an outcome count, not a claim that the tests have been executed. The test harness must capture the admission linearization order and fence generation, not merely compare wall-clock timestamps.

## 3. Measurable scale envelope

### 3.1 Status of numbers

The following values are **proposed initial qualification targets**, not observed capacity, production SLOs or approved commercial limits. Infrastructure/SRE and Product owners must ratify or replace them before implementation acceptance. Tests must report achieved throughput, latency, errors, resource use and queue age; a design document cannot establish capacity.

### 3.2 Initial qualification profile

| Dimension | Initial test target | Measurement / pass condition |
|---|---:|---|
| Registered Tenants | 100,000 | Seeded dataset; tenant-scoped lookups remain within latency and query-plan limits |
| Users/principals | 1,000,000 | Seeded dataset; unique identity mapping and membership checks remain bounded |
| Workspaces | 500,000 | Skewed cardinality; no unbounded cross-tenant scans |
| Membership grants | 5,000,000 | Composite-index plans; no sequential scan for scoped hot-path lookup at target cardinality |
| Sustained lifecycle throughput | 2,500 operations/min for 30 min | Successful durable acceptance; p95 enqueue latency ≤300 ms, p99 ≤1 s |
| Burst lifecycle throughput | 5,000 operations/min for 5 min | No lost operations; queue remains bounded and drains within 10 min after burst |
| Workflow completion | p95 ≤60 s; p99 ≤5 min | Measured from durable acceptance to terminal success for non-exceptional operations |
| Revocation API | p99 ≤2 s under nominal load | Includes synchronous deny-fence and canonical source commit; API does not acknowledge before both |
| Revocation admission safety | 0 post-fence admits | Mandatory under nominal, burst, worker outage and delayed-event scenarios |
| Mirror propagation (non-revocation fields) | p95 ≤5 s; p99 ≤30 s | Source commit to TC mirror generation; alert when oldest event >60 s |
| Reconciliation backlog | 100,000 events | No loss; stable bounded batches; drain ≤15 min after injected outage under reserved recovery capacity |
| Worker fairness | 10× hot-tenant load | Other tenants retain ≥80% of their baseline throughput; no tenant monopolizes >20% of shared worker slots absent spare capacity |
| DB pool protection | configured hard cap | No connection count above pool cap; queue/backpressure rather than unbounded connection growth |
| Memory/queue bound | queue depth and worker memory have configured hard limits | No unbounded in-memory buffering; saturation returns controlled retryable outcomes |
| Retry policy | max 10 attempts or 24 h, whichever occurs first (initial proposal) | Persisted exponential backoff+jitter; terminal quarantine/DLQ and audited replay |
| Query performance | scoped hot-path p95 ≤50 ms, p99 ≤150 ms at qualification load | Measured on primary with production-like indexes, role grants and RLS enabled |
| Error budget during load | <0.1% unexpected server errors | Expected policy denials/throttles are classified separately from infrastructure errors |

### 3.3 Dataset skew and workload mix

The qualification dataset must not be uniformly distributed only. Include:
- 80% small Tenants with 1–10 users;
- 15% medium Tenants with 11–100 users;
- 4% large Tenants with 101–10,000 users;
- 1% very large Tenants with 10,001–100,000 users;
- one hot Tenant generating 10× and then 100× the median request rate;
- hot principal and hot Workspace contention;
- simultaneous onboarding, membership churn, revocation, retries and reconciliation;
- tenant deletion/suspension and parent-to-child propagation;
- mixed old/new application and Outbox reader/writer versions during compatibility windows.

The exact distribution is a reproducible synthetic stress profile, not a claim about actual customer demographics.

### 3.4 Scale acceptance gates

- All P0 tests pass on PG16 and PG17; P1 scale/operability tests pass before general availability of the corresponding feature.
- No cross-Tenant leakage or post-fence authorization is tolerated at any scale.
- Every queue, batch, worker pool, retry loop, DB pool and per-request fan-out has a configured upper bound.
- The system demonstrates bounded degradation: overload produces backpressure or deterministic rejection, never unbounded memory/connection growth.
- Fairness is measured per Tenant; global averages cannot hide a starved Tenant.
- Query plans and index use are captured at the stated cardinalities with RLS and production-like role grants enabled.
- Thresholds are versioned and owner-approved; changes to the envelope require a new performance qualification.

## 4. Classification of all 30 R8 tests

Priority definitions:

- **P0 — security/correctness release blocker:** must pass on both PG16 and PG17 for every implementation candidate that enables the affected path.
- **P1 — scale/operational release gate:** must pass before general availability or before enabling the relevant topology/worker/scale feature; not a substitute for P0.
- **Conditional applicability:** test only the topology or integration actually selected. A not-applicable result requires a documented architecture decision and evidence; it must not be silently marked passed.
- Every applicable test runs against the same candidate SHA, migration manifest, roles/grants, feature configuration and fault-injection contract on PG16 and PG17.

| Test | Priority | Applicability | Required disposition |
|---|---|---|---|
| R8-01 Tenant concurrent provisioning | P0 | All signup/provisioning paths | Required on PG16 + PG17 |
| R8-02 Same-key idempotency / response loss | P0 | All mutating lifecycle commands | Required on PG16 + PG17 |
| R8-03 Idempotency-key payload conflict | P0 | All commands with idempotency keys | Required on PG16 + PG17 |
| R8-04 Concurrent first Workspace | P1 | Products supporting automatic first-Workspace creation | Required before GA of that flow |
| R8-05 Concurrent user invite/accept | P0 | All user provisioning/invitation flows | Required on PG16 + PG17 |
| R8-06 Typed opaque identity mapping | P0 | Every W-3/TC identity bridge | Required on PG16 + PG17 |
| R8-07 Cross-Tenant identity collision | P0 | Every identity-linking path | Required on PG16 + PG17 |
| R8-08 Caller-supplied actor/scope substitution | P0 | Every protected API/command entry point | Required on PG16 + PG17 |
| R8-09 Cross-Tenant delegated-admin attempt | P0 | Every Tenant-admin operation | Required on PG16 + PG17 |
| R8-10 Role ceiling / self-escalation | P0 | Every role and membership grant path | Required on PG16 + PG17 |
| R8-11 Parent membership revoke vs child Workspace grant | P0 | Tenant + Workspace membership model | Required on PG16 + PG17 |
| R8-12 Concurrent revocation race | P0 | All protected command admissions; expand to REV-01/02 | Required on PG16 + PG17 |
| R8-13 Out-of-order generation/fencing | P0 | Every event/projection/fence consumer | Required on PG16 + PG17 |
| R8-14 Separate-DB delayed delivery | P0 if Path B selected; otherwise N/A | Separate physical DBs or topology unproven | Required for Path B; N/A only with verified Path A evidence |
| R8-15 Same-DB atomic path | P0 if Path A selected; otherwise N/A | Only if same physical transaction domain is proven and chosen | Required for Path A; N/A only with documented Path B selection |
| R8-16 Ambiguous COMMIT | P0 | Every durable lifecycle/fence transaction | Required on PG16 + PG17 |
| R8-17 Crash between workflow stages | P0 | All durable workflows and revocation saga | Required on PG16 + PG17 |
| R8-18 Reconciliation of duplicate/orphan/stale records | P0 | Every identity/membership/fence reconciler | Required on PG16 + PG17 |
| R8-19 Legacy Outbox compatibility | P0 | Any deployment retaining legacy writers/readers | Required for every mixed-version rollout; N/A only after verified retirement |
| R8-20 Multi-worker SKIP LOCKED leases | P1 | Only if a DB-backed multi-worker queue is selected | Required before enabling that worker design |
| R8-21 Lease fencing / stale worker ack | P0 | Any leased/claimed worker delivery path | Required if leases are used; otherwise N/A with design evidence |
| R8-22 Provider accepts but response is lost | P0 | Each external provider integration with side effects | Required per provider before enabling it; N/A for no-provider scope |
| R8-23 Retry, 429/5xx, terminal DLQ and replay | P0 | Every retrying provider/Outbox consumer | Required per enabled delivery integration |
| R8-24 Noisy-neighbor fairness | P1 | Shared worker/DB capacity serving multiple Tenants | Required before GA at scale |
| R8-25 Large cardinality/query plans | P1 | All supported production scale envelopes | Required before GA; use Section 3 dataset |
| R8-26 Pool exhaustion/backpressure | P1 | Every pooled DB/worker/queue execution path | Required before GA |
| R8-27 Stale replica/failover authorization read | P0 | Any failover/replica topology; otherwise N/A | Required if replicas/failover can serve protected reads; otherwise document primary-only design |
| R8-28 Credential/secret non-persistence | P0 | Every lifecycle payload, audit, event, receipt and logging path | Required on PG16 + PG17 |
| R8-29 RLS/application authorization parity | P0 | Every tenant-scoped data path | Required on PG16 + PG17 |
| R8-30 Rollback with backlog/in-flight operations | P0 | Every staged rollout with durable events or operations | Required before production rollout |

**Priority totals:** 23 P0 entries and 7 P1 entries in the table when conditional P0 tests are counted at their applicable topology. P0 tests R8-14/R8-15 are mutually conditional by selected topology; R8-21/R8-22/R8-23/R8-27 have feature-specific applicability. No test may be waived solely because it is inconvenient.

### 4.1 Additional revocation test overlay

R8-12, R8-13, R8-14, R8-15, R8-16, R8-17, R8-18 and R8-27 must be extended to assert REV-01–REV-08. In particular:
- pause or kill all async workers while revoking;
- delay, reorder and duplicate events;
- issue protected commands continuously during the race;
- record fence commit and each command's admission linearization result;
- verify the API response is not successful before both durable steps complete;
- restore workers and verify convergence without clearing the deny fence prematurely.

### 4.2 PG16/PG17 execution protocol

For every applicable test, record server major/minor, exact candidate SHA, migration manifest/checksums, role/grant and RLS configuration, selected topology path, feature flags, test ID, seed, concurrency, injected fault, SQLSTATE/error class, operation ID, source/fence generation and sanitized result. A test failure on either major blocks its applicable gate. These are planned tests; **none were run by this documentation task**.

## 5. R8 text that is superseded

The following R8 statements require the narrower interpretation below:

| R8 area | Superseding interpretation |
|---|---|
| §4.3 separate-DB path: TC fails closed “until mirror catches up” | Insufficient alone for zero-window revocation. A synchronous TC deny fence must be durably installed before successful revocation acknowledgement; asynchronous projection follows. |
| §4.4 “revocation fences prevent the next protected command” | Valid only when every admission serializes against the current authoritative fence and no stale cache/replica can bypass it. |
| §4.5 reconciliation and event lag metrics | Reconciliation repairs projection drift; it is not the security mechanism for immediate revocation. |
| §4.6 scale/fairness | Replace qualitative requirements with the measurable, explicitly provisional Section 3 qualification envelope. |
| §7 all tests marked “Required” | Use Section 4 P0/P1 priority and conditional applicability; retain PG16 and PG17 coverage for every applicable test. |
| §8 acceptance gate 5 | Interpret as REV-01–REV-08, including synchronous deny barrier and explicit admission linearization. |
| §11 D4 topology decision | D4 must choose Path A or Path B per environment, and the test suite must match that choice. Unproven topology is Path B, not an assumed shared transaction. |

## 6. Work breakdown updates (planning only)

1. **R1 identity/revocation contract:** specify principal and scope fence keys, monotonic generation, lock order, token/session invalidation and deny-barrier API.
2. **R2 durable event protocol:** distinguish synchronous deny-barrier write from asynchronous full projection delivery; define idempotency, unknown outcomes and recovery.
3. **R3 writer unification:** ensure every lifecycle/revocation writer uses the canonical service and cannot bypass fence generation or admission checks.
4. **R4 authority/delegation:** define parent/child revoke dominance, Tenant-admin scope and break-glass; no per-customer platform approval.
5. **Performance qualification:** add the Section 3 cardinality/skew profile, metrics, queue/pool bounds and per-Tenant fairness assertions.
6. **Release evidence:** execute all applicable P0 on PG16/PG17; execute P1 before GA of the corresponding feature; attach raw sanitized results and exact SHA.

No implementation work is authorized by this list.

## 7. Remaining decisions and status

- D1–D10 remain internal platform decisions; this addendum is not an owner response.
- D4 must explicitly select Path A or Path B for each environment using DBA/Infrastructure evidence. Until proven, use Path B semantics.
- Security and DBA must approve fence authority, lock order, role grants, failover durability and session/token revocation contract.
- SRE/Infrastructure/Product must approve or revise the proposed scale envelope and operational thresholds.
- R1–R4 remain **OPEN/BLOCKER**.
- AUDIT-008/009 remain **OPEN**.
- Physical W-3/TC topology remains **UNVERIFIED**.
- Customer-data admission remains **NO-GO**.
- Implementation remains **NOT AUTHORIZED**.
- PG16/PG17 tests remain **NOT RUN**.

## 8. Change boundary

This addendum is documentation only on the existing `Coordination` branch. It does not modify source code, SQL/DDL, schema, migrations, tests, CI/workflows, runtime flags, deployment configuration, database state, workers, customer data, `main`, CORE branches or Issue #174. No branch or PR is created. No test or deployment is run. No owner approval, production capacity or zero-window behavior is claimed as already demonstrated.

**Disposition:** R8 is corrected so that zero-window revocation depends on a synchronous, durable and admission-serialized deny barrier; asynchronous synchronization is limited to projection convergence. Scale requirements are measurable but provisional, and all 30 tests have explicit priority and applicability.
