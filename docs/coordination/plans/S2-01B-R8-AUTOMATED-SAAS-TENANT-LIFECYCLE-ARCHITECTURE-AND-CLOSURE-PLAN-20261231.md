# S2-01B-R8 — Automated SaaS Tenant Lifecycle: corrected architecture and continuation plan

**Date:** 2026-12-31  
**Branch:** `Coordination` only  
**Task:** [S2-01B-R8 task](../tasks/S2-01B-R8-AUTOMATED-SAAS-TENANT-LIFECYCLE-CORE-TASK-20261231.md)  
**Baseline required by task:** `aff3aabdd985db6c687edd4a46a25fd9bf9a6ae7`  
**Reviewed Coordination baseline at execution:** `3ef64571d860d0a557a5213c8a20421082bc9a1b`  
**Inputs reviewed:** S2-01 design proposal; S2-01B Schema Foundation scope; R2 evidence report; R3 complete writer inventory; R4 R1–R4 blocker-closure plan; R4 D1–D10 decision pack; R5 response register; R6 owner request package; R7 internal owner contact/response tracking plan.  
**Status:** ARCHITECTURE / PLAN CORRECTION — DOCUMENTATION ONLY; no implementation authorization.

## 1. Executive correction

**The SaaS platform must not require a human platform-owner approval for every new Tenant, Workspace or end user.** The customer population is open-ended. A finite internal platform governance process and the automated customer lifecycle are separate control planes.

This R8 document is the consolidated, superseding continuation plan for interpreting and closing S2-01B R1–R4. It does not erase historical R4–R7 records. Where an earlier phrase could be read as requiring per-customer manual approval, this plan explicitly replaces that interpretation.

Two planes are defined:

1. **Internal platform governance (finite):** D1–D10 are decisions about global platform authority, security, schema, topology, event delivery and operational controls. Accountable internal owners approve the contract once per platform policy/version/environment boundary, with re-review only when the contract or risk boundary changes.
2. **Automated customer lifecycle (open-ended):** Tenant signup/provisioning, Workspace creation/mapping, user provisioning, invitations, membership and role changes, suspension/revocation and routine recovery execute through authenticated product workflows and machine-enforced policy. No central platform-owner sign-off is required per customer or per ordinary user action.

Tenant administrators are delegated actors inside their own Tenant boundary. They are not platform decision-makers. Platform operators are reserved for platform-wide governance, exceptional security/support cases, controlled production rollout and audited break-glass—not routine customer administration.

**R1–R4 remain OPEN/BLOCKER. D1–D10 remain platform-level decisions; R5 remains unchanged. Implementation remains NOT AUTHORIZED.**

## 2. Scope, evidence labels and limits

### 2.1 Evidence labels

- **Repository-confirmed:** directly supported by the inspected tracked source/schema and cited reports at their recorded revisions. It describes repository state, not necessarily deployed state.
- **Proposed architecture:** target behavior recommended by this plan; not implemented or owner-approved merely by publication.
- **External confirmation required:** live DB topology/catalog, deployed services/workers, DBA/Security/Infrastructure/provider facts or policy decisions that cannot be established from repository inspection.

### 2.2 Repository-confirmed baseline

1. W-3 credentials are in its encrypted auth block; inspected TC `app.users.pass_hash/pass_salt` columns are NOT NULL. Copying password verifiers or session secrets into TC is not an acceptable bridge.
2. W-3 and TC use separately configured pools/DSNs (`DATABASE_URL`, `AIWS_TXCORE_DATABASE_URL`). This does not prove same or different physical PostgreSQL topology.
3. W-3 user IDs are string-valued while TC actor identifiers are UUID. Workspace IDs are text-capable in W-3 and UUID in TC. Direct casts or matching by email/login/name/slug are not identity resolution.
4. R3 identified legacy W-3 writers including `createWorkspace`, `addMember`, and `ensureUserWorkspace` in `web/lib/server/workspaces/index.ts` and bootstrap call paths. Those functions do not, by themselves, guarantee paired Tenant/Workspace/membership lifecycle synchronization.
5. W-3 has Tenant/Workspace/membership lifecycle writers and bootstrap migrations. No tracked W-3 trigger was identified that atomically mirrors those lifecycle changes into TC.
6. TC command runtime reads Tenant and Workspace fences and writes operation, receipt, audit and transactional Outbox records. The inspected snapshot did not identify a production SaaS route invoking the command adapter or a deployed TC Outbox worker.
7. Legacy TC Outbox inserts use the legacy field contract; current statuses include `pending`, `delivering`, `delivered`, `failed`, `dead`. Mixed-version compatibility must be preserved.
8. Repository inspection cannot establish untracked/manual DBA writers, live triggers/grants/RLS, physical topology, deployment replicas, managed schedulers or actual production worker presence.

### 2.3 External evidence still required

- DBA + Infrastructure: per-environment physical database/system identity, primary/replica/failover and runtime role provenance; live schema, trigger/function/grant/RLS/job inventory; out-of-repository writer attestations.
- Security: authentication trust boundary, credential-free principal model, revocation/staleness policy, delegated-admin and break-glass constraints.
- Product/System + W-3/TC domain owners: canonical property-level authority and exception model.
- Provider/integration owners: idempotency key scope, dedupe retention, outcome lookup and timeout semantics.
- SRE/Release: actual deployed worker inventory, on-call, enablement, rollback and replay authority.
- Capacity owners: approved service operating envelope, quota defaults and alert thresholds.

No production topology, customer workflow, deployed worker or external sign-off is claimed as verified by this document.

## 3. Corrected responsibility model

### 3.1 Platform governance plane

Internal platform governance approves global contracts and operational boundaries:

- authentication authority and trusted principal resolution;
- identity mapping schema and lifecycle rules;
- canonical authority by property/entity;
- topology-dependent transaction protocol;
- version/fencing/revocation guarantees;
- Outbox schema compatibility and provider delivery semantics;
- worker operation, rollout, rollback and exceptional replay controls;
- separate implementation and production rollout authorization.

These approvals are not repeated for each Tenant. A platform contract may be versioned and changed only through its normal internal governance process.

### 3.2 Automated Tenant lifecycle plane

The product workflow must execute these routine operations without a platform-owner approval queue:

| Lifecycle operation | Initiator | Authorization | Automated result | Human involvement |
|---|---|---|---|---|
| Tenant signup / provisioning | Public signup, approved sales/billing integration, or platform-approved provisioning API | Authentication/anti-abuse checks and versioned signup policy | Idempotent Tenant creation, ownership binding, initial admin membership, quota/policy defaults, audit and durable workflow state | Only policy-defined exception/risk case; not routine approval |
| First Workspace | Tenant owner/admin or onboarding workflow | Active Tenant + scoped create permission + quota | Workspace creation, canonical Tenant mapping, fence/version initialization, audit | None for routine creation |
| Additional Workspace | Tenant admin | Tenant-scoped permission, plan/limit checks | Idempotent Workspace create/map and policy evaluation | None unless exception path triggered |
| User invitation/provisioning | Tenant admin or approved identity provider workflow | Tenant-scoped invite permission; verified identity; invitation policy | User identity link, pending invitation, acceptance and membership activation; no platform operator mediation | None for routine users |
| Tenant membership/role changes | Tenant admin | Delegated role matrix; cannot grant beyond own authority | Versioned grant/revoke, audit, fence propagation and reconciliation | None unless privileged exception |
| Workspace membership/role changes | Workspace/Tenant admin per policy | Tenant membership plus Workspace scope; role ceiling | Versioned scoped grant/revoke; enforce Tenant parent membership | None for routine action |
| Suspension / revocation | Policy engine, billing/compliance/security signal, Tenant admin where permitted | Authoritative lifecycle policy and actor scope | Immediate fence/version change, deny next protected operation, revoke sessions/tokens as defined, durable audit and event | Operator only for disputed/exceptional remediation |
| Retry / recovery | Workflow engine/reconciler | Durable operation identity and state machine | Idempotent resume, unknown-outcome reconciliation, quarantine on ambiguity | Manual adjudication only for quarantined exceptional records |
| Quota / capacity | Policy engine | Platform-defined plan/risk limits | Automatic allow/deny/throttle with bounded resource use and tenant-specific fairness | Exception only through audited platform exception policy |

### 3.3 Authority boundaries

- **W-3 Auth:** credential verification and session issuance (recommended; D1 owner decision pending).
- **W-3 lifecycle/control plane:** canonical Tenant, Workspace and membership state, subject to signed D5 authority matrix.
- **TC:** transactional command operations, receipts, audit and Outbox ledger. TC lifecycle/fence data is a derived admission mirror unless D5 explicitly approves a different property-level owner.
- **Identity bridge:** explicit mapping between immutable opaque W-3 source IDs and TC principal UUIDs; not a second authentication store.
- **Tenant administrator:** scoped delegated authority only within the authenticated Tenant and permitted Workspace set.
- **Platform operator:** no routine customer provisioning role. Break-glass is separate, just-in-time, narrowly scoped, time-limited, reason-coded and audited.
- **Client input:** Tenant/User/Workspace IDs in request bodies are selectors only; server-side identity and membership resolution determine authority.

## 4. Target automated lifecycle architecture

### 4.1 Provisioning and command contract

Every mutating lifecycle command must carry:
- authenticated server-resolved actor principal;
- canonical Tenant scope and optional Workspace scope;
- operation type and schema/policy version;
- client/request idempotency key with a server-computed canonical request hash;
- correlation ID and trace context;
- expected source generation/version where the caller is modifying a previously observed object.

The server validates the actor, Tenant status, Workspace ownership, membership and delegated role against authoritative state. The client cannot self-assert authority by supplying actor, Tenant, Workspace, role or membership IDs.

A durable lifecycle operation record is created before asynchronous side effects. The workflow uses deterministic uniqueness constraints and a state machine such as:

`requested → validated → provisioning → active`

with explicit terminal/exception states:

`rejected`, `suspended`, `quarantined`, `compensation_required`.

The exact persisted vocabulary is a future schema decision, not a current repository fact. No new status is to be introduced into the legacy Outbox contract without D7 compatibility approval.

### 4.2 Idempotency and ambiguous outcomes

- Define a unique command identity scoped by Tenant (or a pre-Tenant signup scope) + command type + idempotency key.
- Store a versioned canonical request hash and immutable result reference.
- Same key + same hash returns the existing result/state; same key + different hash returns a deterministic conflict.
- A timeout or lost COMMIT acknowledgement is **unknown**, not rollback. Read the authoritative primary and reconcile by operation key before retrying.
- Retries use bounded exponential backoff with jitter and persisted attempt state.
- Cross-system operations use a durable saga/outbox protocol. Do not claim one atomic transaction across separate physical databases.
- If topology is proven to be one physical DB and the chosen authority design permits one transaction, use one DB transaction for authoritative mutation plus the local durable event. That is a topology-specific optimization, not a default assumption.

### 4.3 Same-DB and separate-DB topology paths

**Path A — same physical transaction domain proven:** a single transaction may atomically persist the authoritative lifecycle mutation, generation change, operation receipt/audit and TC fence/outbox only if the schema ownership and actual runtime connection identity prove the same transaction domain and the selected authority model permits those writes. DBA must validate lock order and role grants.

**Path B — separate databases or topology unproven:** treat them as separate transaction domains. The authoritative W-3 lifecycle mutation and a durable W-3 lifecycle event/outbox commit together in W-3. A TC-side consumer applies an idempotent, version-checked mirror update and records receipt/reconciliation state in TC. Until the TC mirror reaches the required source generation, affected TC commands fail closed. Reconciliation repairs lag; no cross-DB atomicity claim is made. Do not require a human to approve each customer; this is an automatic state machine with bounded retries and quarantine for ambiguity.

D4 determines which path is permitted per environment. If the required protocol cannot be proven safe, the affected TC feature stays non-admitting; routine W-3 Tenant signup may still operate within its existing approved product boundary and must not be coupled to an unapproved TC dependency.

### 4.4 Identity and membership

- Use immutable opaque source IDs with explicit typed mappings; never cast or infer by email/login/name/slug.
- Provision user principals and mappings idempotently; uniqueness prevents duplicates.
- Tenant and Workspace IDs require explicit typed mappings when physical identifiers differ.
- Membership is a separate grant from identity. Resolve Tenant membership and Workspace membership independently and enforce the approved role ceiling.
- Membership changes carry monotonic versions/generations; stale updates cannot overwrite newer grants or revocations.
- Revocation/suspension fences must prevent the next protected command admission. If zero stale authorization cannot be demonstrated, fail closed for the affected scope.
- Ambiguous, duplicate, orphaned or conflicting mappings are quarantined and non-admitting; they are not manually approved as a normal onboarding step.

### 4.5 Reconciliation, observability and recovery

A scheduled/continuous reconciler compares authoritative source generation and lifecycle state against TC mirrors, identity links, memberships, operations and event receipts. It must:
- be idempotent and safe under multiple concurrent workers;
- use bounded batches, stable pagination and backpressure;
- detect missing, duplicate, stale, orphaned and contradictory records;
- repair only deterministic, policy-authorized drift;
- quarantine ambiguity and emit an actionable alert;
- preserve before/after provenance and actor/correlation;
- expose lag, oldest pending age, retries, quarantines, throughput and per-Tenant fairness metrics;
- avoid logging secrets or sensitive customer payloads.

Operational alarms are aggregate/platform-level with tenant-scoped diagnostic context protected by authorization. Routine reconciliation is automated; human adjudication is exceptional.

### 4.6 Open-ended scale and fairness

The design must support an open-ended Tenant population within an explicitly tested operating envelope, not promise infinite capacity.

Required controls:
- composite indexes matching Tenant/Workspace-scoped query predicates and stable pagination;
- bounded per-request work and no unbounded fan-out on the request thread;
- partitioning/sharding considered only when measured thresholds justify it; no speculative assumption of unlimited single-cluster capacity;
- per-Tenant concurrency/rate/quota budgets and global pool/worker budgets;
- fair scheduling so one hot Tenant cannot monopolize workers or DB connections;
- bounded queues, backpressure, circuit breakers and admission limits;
- bulk onboarding limits and resumable batch processing;
- load tests with skewed Tenant sizes and hot-key contention;
- documented capacity envelope and alert/scale thresholds approved by Infrastructure/SRE.

Quota exhaustion, abuse signals and plan limits are machine-evaluated. They do not create a manual platform approval requirement for each ordinary customer.

## 5. R1–R4 revised blocker-closure plan

All four blockers remain **OPEN/BLOCKER**. This section replaces the interpretation that routine customer lifecycle should wait for individual platform-owner approvals. The technical gates remain.

### R1 — credential-free identity bridge and automated principal provisioning

**Repository evidence:** W-3 credentials reside in encrypted auth; TC `app.users.pass_hash/pass_salt` are NOT NULL; W-3 string user ID differs from TC UUID; no safe direct identity equivalence is established.  
**Target correction:** platform approves one identity contract; after that, user/principal bridge creation, activation and revocation are automatic for every eligible user.

**Technical work**
1. Decide and document the credential-free TC principal schema (D1/D2); no password/hash/salt/session/TOTP/recovery secret copying.
2. Define immutable opaque source ID and typed unique mapping with version/state/provenance (D3).
3. Implement idempotent principal + mapping provisioning triggered by authenticated W-3 identity lifecycle.
4. Bind the TC actor only from server-side W-3 session validation and bridge resolution; ignore caller-supplied actor IDs.
5. Automate revocation, stale-session invalidation, quarantine and reconciliation.
6. Cover all app.users FKs, login/password routines, SECURITY DEFINER functions, RLS, TAC and admin/test paths before schema choice.

**Automated behavior:** ordinary user creation/invitation/acceptance provisions or links the principal automatically under the approved identity contract. No per-user Security or platform-owner approval. Unknown or ambiguous identity fails closed and is quarantined automatically.

**Acceptance criteria**
- DB-enforced one-to-one mapping (or explicitly approved cardinality) and no active orphan/duplicate.
- Repeated concurrent provisioning converges on one principal/mapping.
- No credential material copied to TC, events, logs, receipts, fixtures or backups.
- External-only principal cannot use local password authentication/change-password paths.
- Revocation denies the next protected TC command and stale context cannot self-refresh.
- Unknown COMMIT reconciles without duplicate principal/mapping.
- Full dependency inventory and owner/Security/DBA approval of the platform schema contract.

**External gates:** D1–D3; Security/DBA; identity source immutability and retention evidence.

### R2 — compatible lifecycle/event Outbox and durable automation

**Repository evidence:** legacy TC Outbox writer and status vocabulary are established in tracked source/schema; worker deployment and live consumers are not established. W-3 outbound delivery Outbox is separate.  
**Target correction:** one platform-level event contract supports automated lifecycle workflows for all Tenants; no per-Tenant delivery approval.

**Technical work**
1. Inventory all deployed readers/writers/workers, admin tools, scripts and provider adapters.
2. Define versioned lifecycle event envelope with event ID, aggregate key, Tenant/Workspace scope, source generation, event type/version, operation correlation and payload schema.
3. Add compatibility-first metadata/state storage; preserve legacy inserts/statuses until old binaries are retired and D7 gate is satisfied.
4. Implement durable leases, DB-clock expiry, owner/token/generation fencing, bounded retry, dead-letter and replay audit.
5. Use stable event IDs as provider idempotency keys where supported; unknown outcomes go to reconciliation hold, never blind retry.
6. Add lifecycle consumers for identity, Tenant, Workspace and membership mirror propagation with per-aggregate ordering/version checks.
7. Operate paused/dry-run until separate worker rollout authorization.

**Automated behavior:** committed lifecycle events are consumed/retried/reconciled automatically. A customer is not asked for human approval because an event is delayed. Only ambiguous provider/security exceptions are quarantined for authorized review.

**Acceptance criteria**
- Legacy writer and old readers remain compatible during expand/mixed-version rollout.
- At most one valid lease; stale worker cannot ack/renew/retry.
- SIGKILL/restart cannot lose committed event; backlog recovers after lease expiry.
- Event ordering/version prevents older lifecycle events overwriting newer revocations.
- Provider idempotency/reconciliation avoids duplicate external effects where provider supports it.
- Bounded retry/DLQ, durable audit and safe rollback proven.
- Worker is not enabled until D9 deployment/on-call/rollback evidence and separate rollout gate.

**External gates:** D7–D9; DBA/SRE; provider capability evidence D8.

### R3 — lifecycle writer unification, topology protocol and fencing

**Repository evidence:** tracked legacy `createWorkspace`, `addMember`, `ensureUserWorkspace` and other W-3 lifecycle writers; separate W-3/TC DSNs; no tracked atomic lifecycle mirror trigger identified. Live external writers remain unknown.  
**Target correction:** all ordinary lifecycle writers call one supported lifecycle service/API contract. The service is automated and policy-driven; it is not a manual approval queue.

**Technical work**
1. Complete writer inventory across application, SQL routines/triggers, admin/import/bootstrap scripts, scheduled jobs, external integrations and manual DBA paths.
2. Define a single W-3 lifecycle command boundary for Tenant, Workspace and membership mutations; route every tracked writer through it.
3. Make direct table writes unavailable to application roles except the lifecycle service; use least-privilege grants and DB constraints/triggers as defense-in-depth.
4. Add durable operation/idempotency records, source generations and transactional lifecycle events.
5. Apply D4 topology path: same-DB atomic transaction only if independently proven; otherwise durable cross-DB saga/outbox with TC fail-closed until mirror generation catches up.
6. Lock and version consistently; define and test lock order, avoid lock inversion, use bounded transactions.
7. Enforce Tenant → Workspace → membership/identity generation order; stale or lower versions cannot overwrite newer state.
8. Build automated reconciler for W-3 source ↔ TC mirror parity and alerts.
9. Explicitly classify any irreducible legacy path as read-only/denied for Tenant-scoped operations; no silent parallel writer.

**Automated behavior:** Tenant and Workspace creation/membership changes are performed by the authorized user/workflow through the common service. No central platform operator approves each record. If mirror synchronization lags, only dependent TC commands are automatically fenced until catch-up.

**Acceptance criteria**
- Zero unclassified writers across repository + DBA/Infrastructure attestations.
- All tracked lifecycle call paths use the common service or are denied for Tenant-scoped writes.
- DB role grants prevent bypass by ordinary runtime roles.
- Generation monotonicity and lock order hold under concurrent create/revoke/suspend.
- D4 per-environment protocol proven; no false cross-DB atomicity claim.
- Reconciler detects drift, repairs only deterministic cases and quarantines ambiguity.
- Revocation takes effect before next protected command admission.
- No cross-Tenant Workspace/membership associations possible.

**External gates:** D4–D6; live catalog/topology; DBA/Infrastructure/Security sign-off.

### R4 — canonical property authority, delegated administration and isolation

**Repository evidence:** R3 identifies split lifecycle writers; TC reads Tenant/Workspace fences; W-3/TC ID types differ; repository does not establish a signed canonical property-level authority matrix.  
**Target correction:** one platform-approved authority matrix defines which system owns each property; routine tenant-scoped operations are delegated and automatically enforced.

**Technical work**
1. Approve property-level authority for User identity, Tenant identity/status/generation, Workspace identity/status/generation, Tenant membership, Workspace membership, TC principal/fence, TAC, command, receipt, audit and Outbox.
2. Define Tenant administrator role hierarchy, permitted actions and role ceilings; prevent self-escalation and cross-Tenant access.
3. Enforce composite Tenant/Workspace/membership relationships using FKs/unique constraints and server-side authorization.
4. Enforce RLS/application/TAC parity and deny on missing or stale context.
5. Define monotonic membership and lifecycle versions; revocation/downgrade dominates stale grants.
6. Define operator/support break-glass separately with scope, reason, expiry, ticket/correlation and post-action review.
7. Add migration/backfill/reconciliation rules: exact IDs only, quarantine ambiguity, no inferred joins.
8. Add automated tenant-admin flows for invites, roles, workspace access, ownership transfer where policy permits and offboarding.

**Automated behavior:** a properly authorized Tenant admin can manage users and Workspaces inside their own Tenant within platform policy. No platform owner is asked to approve each invite, Workspace or membership change. Platform-level owner decisions define the role and policy contract once.

**Acceptance criteria**
- Signed authority matrix names one authoritative writer per property and explicit mirrors.
- Cross-Tenant membership/Workspace associations rejected by DB and application checks.
- Tenant admin cannot access or mutate another Tenant or exceed role ceiling.
- Revoked Tenant membership invalidates Workspace-derived access before next protected command.
- RLS, TAC and application decisions agree under positive and adversarial tests.
- Break-glass cannot become persistent/global membership and is fully audited.
- Ambiguous backfill rows are non-admitting and quarantined.

**External gates:** D5/D6 and D3; Security/Product/DBA review.

## 6. D1–D10 classification: platform decision vs. automated enforcement

The classification below defines decision scope, not approval status. Every D-item remains **PENDING** in R5 until the existing attributable-owner evidence gate is met.

| ID | Classification | Platform-level decision required | Automated enforcement after approval | Customer/platform operator interaction |
|---|---|---|---|---|
| D1 | **Platform owner decision + system policy** | Authentication/session authority, trusted service boundary, token validation and revocation semantics | Every request resolves a server-authenticated principal; no caller-supplied actor trust; stale/revoked sessions fail closed | No customer-specific platform approval; normal login is self-service/delegated |
| D2 | **Platform owner decision + schema contract** | Credential-free TC principal representation and prohibited credential paths | Provision TC principal automatically on eligible identity lifecycle; deny local password path for external-only principals | No per-user schema or credential approval |
| D3 | **Platform owner decision + system policy** | Source ID guarantees, mapping cardinality, retention, no-reuse and exception policy | Automatically create/version/revoke exact opaque-ID mapping; quarantine ambiguity | No manual approval for each user; operator only for exceptional ambiguous records |
| D4 | **Platform infrastructure evidence/decision** | Per-environment physical topology and permitted same-DB vs cross-DB protocol | Select topology-specific transaction/saga behavior; fail closed only for dependent TC operations while mirror is stale | No customer approval; Infrastructure/DBA evidence is platform-wide per environment |
| D5 | **Platform owner decision + system policy** | Canonical property/entity authority, role ceiling, break-glass boundary | Enforce authority matrix and delegated Tenant admin policy for all Tenants | Tenant admin performs routine scoped management; platform operators handle exceptions only |
| D6 | **Platform contract + system policy** | Version/generation semantics, lock order, revocation SLA and stale-state boundary | Monotonic fencing, ordered propagation, stale rejection, automated reconciliation | No manual per-Tenant revocation approval |
| D7 | **Platform schema/compatibility decision** | Outbox envelope, additive migration, old/new compatibility and state model | Automatic durable lifecycle event processing, bounded retry and safe recovery | No per-customer event approval |
| D8 | **Platform integration policy decision** | Provider idempotency, dedupe retention, unknown-outcome and replay contract | Automatic retries only when safe; hold/reconcile ambiguous outcomes; stable event ID | Human/provider-owner review only for platform integration setup or exceptional indeterminate result |
| D9 | **Exceptional operator / rollout control** | Worker ownership, permissions, enablement, on-call, rollback and replay authority | Routine worker processing and recovery automated after separately authorized deployment | Not per-customer; human control only over platform worker rollout and exceptional replay |
| D10 | **Platform owner implementation authorization** | Exact implementation branch/ref, stages, environments, DDL/test/CI/deploy and customer-data scope | Once authorized, automated workflows operate within approved scope; authorization does not become a per-Tenant gate | Internal platform release gate only |

### 6.1 D1–D10 dependency sequence

- **D1 → D2 → D3:** authentication trust → TC principal model → identity mapping lifecycle.
- **D4 → D5 → D6:** topology evidence → canonical authority → version/fencing contract.
- **D7 → D8 → D9:** event compatibility → provider semantics → worker operation.
- **D10 last:** separate implementation authorization after applicable platform decisions and external evidence.

Cross-links: D1/D3 inform D5; D4 constrains D5/D6; D5/D6 constrain R3/R4; D7/D8/D9 constrain R2. No D-item is a per-customer approval.

## 7. Revised technical task breakdown and sequencing

All tasks below are proposed future implementation work packages. They are not opened, assigned to named people or authorized by this document.

| Stage | Technical work package | Dependencies / entry gate | Deliverables | Exit criteria |
|---|---|---|---|---|
| 0 | Platform governance and evidence closure | R5 owner outcomes; D1–D9 evidence; D10 not yet implementation permission | Signed platform contracts; D4 topology; complete writer/worker/provider inventory; authority matrix | All relevant platform decisions and external evidence recorded; unresolved policy stops dependent implementation |
| 1 | Schema/identity foundation | Stage 0; D1–D3 | Credential-free principal; typed user/Tenant/Workspace mappings; lifecycle operation/idempotency schema; versioned audit contract | Constraints, FKs, grants, password-path denial and rollback reviewed |
| 2 | Automated Tenant/Workspace/User lifecycle vertical slice | Stage 1; D5/D6 | Common lifecycle API/service; self-service provisioning; Tenant admin invites/roles; Workspace create/map; idempotent workflow | No central per-customer approval path; scoped authorization and retries pass PG16/17 |
| 3 | Writer unification and fencing | Stages 1–2; D4–D6 | Legacy writer migration/denial; source generations; topology-appropriate mirror propagation; reconciler | Zero unclassified writers; fail-closed lag; revocation and parity proven |
| 4 | Outbox compatibility and lifecycle consumers | Stage 1–3; D7/D8 | Additive schema; compatible readers; lease/retry/DLQ; lifecycle event consumers | Old/new compatibility and P0 fault matrix pass; worker remains paused |
| 5 | Scale, fairness and operational readiness | Stages 2–4; D9 | Load envelope; per-Tenant budgets; bounded pools/queues; fair scheduling; dashboards/alerts/runbooks | Tested capacity envelope, backpressure and recovery; SRE/Release approval |
| 6 | Controlled deployment and enablement | D10 plus separate environment-specific release authorization | Exact release artifact, migrations, CI/hosted evidence, canary and rollback | Independent release gate; no implicit production/customer-data admission |
| 7 | Progressive expansion | Stage 6; monitored SLO and parity gates | Policy-based expansion of capacity/feature flags, not per-customer approval | No unexplained drift; automatic onboarding remains enabled within policy |

### 7.1 Work package detail

**WP-A — identity/principal**
- Schema alternatives and full `app.users` dependency review.
- Typed bridge for opaque W-3 IDs; no credential duplication.
- Idempotent principal and mapping provisioning; revocation and quarantine.
- Server-derived context and audit.

**WP-B — lifecycle command service**
- One service boundary for Tenant, Workspace, membership, invitation and role changes.
- Tenant-scoped authorization middleware and delegated role matrix.
- Durable idempotency, canonical request hash, operation receipt and state transitions.
- No direct table mutation from ordinary application routes.

**WP-C — topology and propagation**
- D4 live evidence; same-DB atomic path only if proven.
- Otherwise source-side transactional outbox + TC consumer/saga.
- Monotonic source generations; TC mirror cannot advance backwards.
- Fail closed on lag for protected TC operations, not a human approval task.

**WP-D — reconciliation and recovery**
- Multi-worker safe reconciler with bounded batch and fair scheduling.
- Unknown COMMIT and provider outcome reconciliation.
- Quarantine ambiguous records; deterministic automatic repair only.
- Durable audit and metrics.

**WP-E — Outbox worker**
- Additive schema and mixed-version compatibility.
- Lease token/generation fencing; DB-clock lease; bounded retry/DLQ.
- Provider-specific idempotency and hold/reconcile behavior.
- Paused/dry-run until D9 and rollout authorization.

**WP-F — tenant scale and noisy-neighbor protection**
- Index/query review for Tenant/Workspace predicates.
- Load tests for large Tenant count, hot Tenant, large membership lists and skewed workload.
- Per-Tenant fairness, quotas, pool/worker budgets, bounded queues and backpressure.
- Define and publish an empirically measured operating envelope; no infinite-capacity claim.

## 8. PostgreSQL 16 / 17 test matrix

**Execution status:** NOT RUN. This is a proposed test plan, not evidence of passing tests. Every applicable test must run independently against real PostgreSQL 16 and 17 with the same migration manifest, role/grant model and implementation SHA. Multi-process tests require independent DB connections/processes; mocks cannot replace PostgreSQL locking, constraints, RLS or transaction semantics.

| Test ID | Area | Scenario / injected fault | Required acceptance result | PG16 | PG17 |
|---|---|---|---|---|---|
| R8-01 | Tenant provisioning | 100 concurrent identical signup requests | One Tenant and one initial owner; all callers converge on same operation/result | Required | Required |
| R8-02 | Idempotency | Same key, same canonical payload repeated after response loss | Existing result returned; no duplicate Tenant/Workspace/user | Required | Required |
| R8-03 | Idempotency | Same key with different payload hash | Deterministic conflict; original operation unchanged | Required | Required |
| R8-04 | Workspace | 50 concurrent first-Workspace requests for one Tenant | One canonical first Workspace/mapping; no orphan or duplicate | Required | Required |
| R8-05 | User provisioning | Concurrent invite/accept for same opaque source identity | One principal and one mapping; safe convergence | Required | Required |
| R8-06 | Identity | Non-UUID W-3 user ID and text Workspace ID | Exact typed mapping; no casts or lossy normalization | Required | Required |
| R8-07 | Identity security | Email/login/name/slug collision across Tenants | No cross-link; no inferred identity | Required | Required |
| R8-08 | Tenant isolation | Caller substitutes actor/Tenant/Workspace IDs in request body | Server-derived principal/scope wins or request denied | Required | Required |
| R8-09 | Delegated admin | Tenant admin attempts cross-Tenant user/Workspace mutation | Denied; no data or metadata leak | Required | Required |
| R8-10 | Role ceiling | Tenant admin attempts self-escalation or grants role above ceiling | Denied and audited | Required | Required |
| R8-11 | Membership | Tenant membership revoked while Workspace grant remains | Tenant revocation dominates; next protected command denied | Required | Required |
| R8-12 | Revocation race | Suspend/revoke races with >=50 concurrent commands | No command admitted after authoritative revocation fence; lock/version order holds | Required | Required |
| R8-13 | Fencing | Delayed older membership/Tenant event arrives after newer revoke | Lower generation ignored; state never rolls back | Required | Required |
| R8-14 | Topology | Separate DBs with delayed TC event delivery | W-3 mutation durable; TC scope non-admitting until mirror generation catches up; auto-reconcile | Required | Required |
| R8-15 | Topology | Same-DB path where runtime identity is proven | Atomic mutation + event/fence commit only under approved same transaction boundary | Required | Required |
| R8-16 | Ambiguous COMMIT | Drop connection after server commit before acknowledgement | Outcome remains unknown until read/reconcile; retry creates no duplicate | Required | Required |
| R8-17 | Crash recovery | SIGKILL between workflow stages | Durable state resumes or compensates idempotently; no orphan active scope | Required | Required |
| R8-18 | Reconciliation | Duplicate/orphan/stale/contradictory bridge or membership rows | Quarantine ambiguous rows; deterministic drift repaired; audit retained | Required | Required |
| R8-19 | Outbox compatibility | Legacy insert against expanded schema and mixed old/new readers | Legacy insert remains valid; no unsupported status emitted | Required | Required |
| R8-20 | Worker leases | >=10 workers claim shared backlog with SKIP LOCKED | One valid lease per event; bounded fair claiming | Required | Required |
| R8-21 | Lease fencing | Expired worker attempts late ack/renew/retry after another worker reclaims | Stale worker updates zero rows | Required | Required |
| R8-22 | Provider ambiguity | Provider accepts event then response is dropped | Reconciliation hold; no blind retry; stable idempotency key used where supported | Required | Required |
| R8-23 | Retry/DLQ | 5xx, 429 Retry-After, permanent 4xx, max attempts, replay crash | Bounded durable retry; terminal DLQ; audited idempotent replay | Required | Required |
| R8-24 | Noisy neighbor | One Tenant produces 10x/100x workload of peers | Per-Tenant fairness/backpressure; other Tenants meet defined service floor | Required | Required |
| R8-25 | Scale envelope | Large Tenant count and skewed membership/Workspace cardinality | Query plans/indexes within approved latency/resource envelope; no unbounded fan-out | Required | Required |
| R8-26 | Pool/backpressure | Pool exhaustion and queue saturation | Bounded resource usage; controlled rejection/backpressure; no memory/connection runaway | Required | Required |
| R8-27 | Failover/replica | Stale replica serves lifecycle/fence read during failover | Stale state rejected; authoritative primary/version contract enforced | Required | Required |
| R8-28 | Audit/privacy | Credential or secret sentinel injected into lifecycle payload/log path | Secret not persisted/logged; event schema rejects prohibited fields | Required | Required |
| R8-29 | RLS/application parity | RLS and application checks independently omitted in test variants | Defense-in-depth denies cross-Tenant access; no inconsistent allow | Required | Required |
| R8-30 | Rollback | Pause workers and roll back app revision with backlog and in-flight operations | No committed operation/event lost; old binaries remain compatible; resume is safe | Required | Required |

### 8.1 Test evidence protocol

Each PG16 and PG17 run must record server major/minor, exact implementation SHA, migration manifest/checksums, role/grant configuration, test ID, seed, process/connection count, fault injection point, SQLSTATE/error class, operation/receipt/event correlation and sanitized result. Every P0 test must pass on both majors. A failure on either major blocks the gate. No previous CI or hosted run is evidence for a future implementation SHA.

### 8.2 Global acceptance gates

1. No platform-owner approval is required for routine Tenant, Workspace or user lifecycle operations.
2. Every routine operation is authenticated, tenant-scoped, policy-evaluated, idempotent, audited and recoverable.
3. No cross-Tenant read, write, membership, receipt, audit, Outbox or result disclosure.
4. Canonical identity mapping is exact, unique, credential-free and revocable.
5. Revocation and suspension prevent the next protected command admission; stale generations cannot restore access.
6. Topology-specific transaction/saga semantics are proven; no false cross-DB atomicity.
7. Legacy and new Outbox readers/writers remain compatible through expand and rollback.
8. Unknown COMMIT/provider outcomes reconcile before retry; no duplicate business operation or blind external side effect.
9. Reconciliation and workers are multi-process safe, bounded, observable and fair.
10. A measured scale envelope, per-Tenant fairness and backpressure are demonstrated.
11. All P0 tests pass on PG16 and PG17 on the exact candidate SHA.
12. R1–R4 are closed only by implementation evidence, test evidence, complete writer/deployment inventory and required owner/DBA/Security/Infrastructure sign-off—not by this design document.

## 9. D1–D10 and R5–R7 governance correction

- D1–D10 are **internal platform decisions**, not customer approvals.
- R5 is the internal platform decision register. This R8 publication is not an owner response; it does not change any R5 status.
- R6 is an internal platform owner request package. It must not be repurposed as a customer onboarding checklist.
- R7 tracks only internal platform owner/reviewer assignment, dispatch, acknowledgement and escalation. It must not create a roster of customer Tenant admins, users, customer deputies, customer channels or per-customer approval deadlines.
- Tenant admins and users are handled by automated product workflows and delegated tenant-scoped authorization.
- Platform contacts, deputies and channels are relevant only for internal D1–D10 governance, rollout and exceptional operator response. They are not prerequisites for ordinary customer lifecycle.

**R5 remains unchanged:** D1–D10 = 10 PENDING; 0 APPROVED; 0 REJECTED; 0 NEEDS-REVISION. No owner response or external evidence is asserted.

## 10. Change log and supersession notes

| Earlier artifact / interpretation | Correction in R8 | Reason |
|---|---|---|
| R4 closure plan's stage-0 owner decision gate could be read as blocking all customer onboarding | Clarified that platform contracts gate implementation/TC feature enablement, not ordinary Tenant signup within existing approved W-3 product boundary | Separate internal governance from open-ended SaaS operations |
| R4/R5 D1–D10 owner approvals | Classified as platform-wide contract/policy decisions, not per-Tenant decisions | Finite owner approvals must scale across customer population |
| R6 owner requests | Retained as internal D1–D10 request artifacts only | They are not a customer onboarding workflow |
| R7 owner/deputy/contact matrix | Explicitly limited to internal platform roles; no customer contact/deputy roster | Avoid manual customer-by-customer governance dependency |
| R1 identity bridge provisioning | Changed from an approval-like per-user bridge gate to automatic provisioning under one approved platform identity contract | Routine user lifecycle must be automated |
| R3 lifecycle writer closure | Common lifecycle service and DB-enforced grants/constraints; legacy bypasses routed or denied | Remove unsynchronized parallel writers without adding manual approval |
| R4 delegated membership and authority | Tenant admins manage scoped users/Workspaces under platform-approved role ceilings | Customer operations delegated, bounded and auditable |
| R2/R7 ambiguous outcomes | Automated retry/reconciliation; human adjudication only for quarantined exceptional ambiguity | Avoid operator dependency for normal transient failures |

R8 is a superseding architecture/plan clarification; it does not silently edit or erase historical R4–R7 records. A future documentation task may update indexes or individual artifacts if separately requested. The original task and earlier evidence remain part of the audit trail.

## 11. Remaining decisions, blockers and next gates

### Platform decisions still pending
- D1–D10 all remain PENDING in R5.
- D4 physical topology remains UNVERIFIED.
- Live DBA/Infrastructure evidence for deployed schema, roles, triggers, external writers and worker inventory is outstanding.
- Security and Product/System must approve the platform trust/authority/delegation contracts.
- Provider idempotency/reconciliation capabilities remain provider-specific and unverified.
- SRE/Release must establish deployed worker, on-call and rollout controls before activation.

### Blocker disposition
- R1 — **OPEN / BLOCKER**.
- R2 — **OPEN / BLOCKER**.
- R3 — **OPEN / BLOCKER**.
- R4 — **OPEN / BLOCKER**.
- AUDIT-008 / AUDIT-009 — **OPEN**.
- Physical W-3 / TC topology — **UNVERIFIED**.
- Customer-data admission — **NO-GO**.
- Implementation — **NOT AUTHORIZED**.
- PG16/PG17 tests in this plan — **NOT RUN**.

### Required next sequence
1. Keep R5 as the source of truth for internal D1–D10 responses; update only on attributable evidence under its rules.
2. Resolve platform-wide D1–D9 contracts and collect DBA/Security/Infrastructure/provider evidence.
3. Prepare a separate implementation authorization request (D10) with exact branch/ref, stages, schema, tests, CI, environments, deployment permissions and rollback owner.
4. Only after explicit authorization, open implementation work packages in the approved scope.
5. Close each R1–R4 blocker independently after source changes, live writer coverage, PG16+PG17 evidence and required reviewers are complete.

## 12. Change boundary

This R8 deliverable is planning and architecture documentation only, published on the existing `Coordination` branch. No source code, SQL/DDL, schema, migrations, tests, CI/workflows, runtime flags, deployment configuration, database, production infrastructure, worker, customer data, `main`, CORE implementation branch or Issue #174 was changed. No branch or PR was created. No test was run and no owner approval is inferred.

**Final disposition:** the platform architecture is corrected to separate internal platform governance from automated SaaS Tenant/Workspace/User operations. Routine customer lifecycle is designed to be self-service/delegated and machine-enforced; R1–R4 remain OPEN/BLOCKER and implementation remains NOT AUTHORIZED.
