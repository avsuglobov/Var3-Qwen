# S2-01B-R4 — D1–D10 owner decision pack

**Date:** 2026-12-31  
**Target branch:** `Coordination`  
**Parent plan:** `docs/coordination/plans/S2-01B-R4-R1-R4-BLOCKER-CLOSURE-PLAN-20261231.md`  
**Parent plan blob:** `1cf15bfd3ec0de8cf6dca9a16afb00b673cc33f4`  
**Evidence references:** R2 report blob `d14208ef07f7247bab44b65de1c3a64e7dd69fb4`; R3 inventory blob `cf77f4c468b5f4e4a91fefec4494236a94bc0ab9`; Schema Foundation report blob `6524760e6e4584c4e3d500f4a4ad81b0dc3ad4cb`.  
**Status:** OWNER DECISIONS REQUESTED; recommendations are not approvals. R1–R4 remain **OPEN / BLOCKER**.

## 1. Purpose and decision protocol

This pack converts D1–D10 from the R4 closure plan into explicit owner decisions. Each item gives a recommended value, repository evidence, rationale, risks, dependencies, accountable approver(s), and the exact question requiring a recorded answer.

**Decision labels**
- **Repository-confirmed:** directly established by inspected tracked source/schema at the cited snapshot. This confirms the current repository state only; it does not prove deployed runtime state.
- **Repository recommendation:** a design choice that can be proposed from source evidence, but requires owner approval.
- **External confirmation required:** repository inspection cannot establish the fact or authorize the operational/security decision; named DBA, Security or Infrastructure evidence/approval is mandatory.

A decision is not accepted by silence, a 👍, or approval of this document as a whole. Record each D1–D10 as `APPROVED`, `REJECTED`, or `NEEDS-REVISION`, with decision owner, date, scope/environment and rationale. Any conditional approval must state its conditions and evidence. Unanswered or conflicting decisions remain BLOCKED.

## 2. Executive decision register

| ID | Recommended value | Repository can confirm? | Required decision authority | Dependency |
|---|---|---|---|---|
| D1 | W-3 authenticates; TC uses credential-free mapped principal | Current credential placement confirmed; authority choice needs approval | Product/System + Security | D2, D3, D5 |
| D2 | Prefer separate credential-free TC principal; fallback only after complete auth-path impact review | Current NOT NULL verifier columns confirmed; safe schema option not proven | TC owner + Security + DBA | D1 |
| D3 | Immutable opaque source IDs; unique, versioned, revocable mapping; quarantine ambiguity; no auto-reassignment | Prohibitions/ID mismatch supported by repo; lifecycle policy needs approval | Identity owner + Security | D1, D2, D5 |
| D4 | Prove topology per environment; if not same physical DB, fail closed pending approved cross-DB protocol | Separate DSNs/pools confirmed; physical topology unverified | Infrastructure + DBA + Security | D5, D6, D10 |
| D5 | W-3 owns auth/Tenant/Workspace/membership lifecycle; TC owns command/receipt/audit/Outbox ledger; TC fences are mirrors | Existing split and TC fence reads confirmed; canonical authority needs owner approval | Product/System + domain owners + Security | D1, D3, D4, D6 |
| D6 | Monotonic Tenant/Workspace/membership versions; fixed lock order; revocation blocks next admission | Current TC read locks confirmed; complete version contract not confirmed | W-3 + TC runtime owners + Security + DBA | D4, D5 |
| D7 | Expand-only additive Outbox metadata/state table; retain legacy status vocabulary until contract gate | Legacy insert fields and current statuses confirmed | TC owner + DBA + SRE | D8, D9 |
| D8 | Stable event ID as provider idempotency key; ambiguous result held for reconciliation, never blind retry | Repository has transactional Outbox writer; provider behavior not established | Integration/provider owner + domain owner + Security | D7 |
| D9 | Worker initially paused/dry-run; named SRE owner; audited replay and explicit enablement | No production TC worker identified in inspected tracked paths; deployment facts need external evidence | SRE/Operations + Release owner + service owner | D7, D8, D10 |
| D10 | Explicit scoped authorization before implementation; Coordination-only planning until then; no main/CORE changes | Current branch and no-implementation boundary are instructionally fixed; future scope needs owner approval | Product/System owner + Release owner + DBA/Infra as applicable | All D1–D9 |

## 3. Decision records

### D1 — Authentication authority and external identity authority

**Recommendation**
- W-3 remains the sole authentication credential verifier and session issuer for this integration.
- TC receives a server-derived, credential-free principal ID only after W-3 authentication and explicit bridge resolution.
- Authentication, identity mapping, authorization/membership and command-ledger ownership remain separate concepts.

**Repository-confirmed**
- R2 found W-3 account credentials in the encrypted auth block, not in the W-3 PostgreSQL Tenant tables.
- TC `app.users` has `pass_hash` and `pass_salt` as NOT NULL in the inspected migration.
- TC context is a distinct runtime boundary; request-supplied actor identity must not be treated as proof of authentication.

**Not repository-confirmable**
- Whether product/security policy intends W-3 to remain the permanent authentication authority.
- Whether any deployed environment currently uses a separate TC password login path or external identity provider beyond inspected code.

**Rationale**
Avoid a second password verifier and prevent divergent credential lifecycle, reset, lockout, MFA and session semantics. It also avoids treating a UUID-shaped W-3 ID as proof of identity.

**Risks / trade-offs**
- W-3 auth availability becomes a dependency for new TC actor context unless a separately approved short-lived, revocable session contract exists.
- Existing TC local-password users, if any, need an explicit coexistence/migration policy.
- Revocation propagation and cache invalidation must be proven, not assumed.

**Dependencies**
D2 principal schema; D3 bridge lifecycle; D5 authority matrix; D6 revocation/version semantics.

**Decision owner / reviewers**
Product/System owner (decision); Security owner (mandatory approval); W-3 Auth and TC runtime owners (technical acceptance).

**Exact owner question**
“Do you approve W-3 as the sole authentication/session authority for this integration, with TC accepting only a server-resolved credential-free principal? If not, identify the alternate credential authority and specify password/MFA/session/revocation ownership and coexistence rules.”

**Recommended response:** APPROVE, subject to D2 and D3.

### D2 — TC credential schema and principal representation

**Recommendation**
Preferred: introduce a dedicated credential-free TC principal/actor table and reference it from command/audit/receipt ownership where feasible. Do not overload `app.users` until every dependency is inventoried.

Fallback only if the dedicated principal is infeasible: revise `app.users` to an explicit external-only credential mode with nullable verifier columns, strict CHECK constraints, and all login/password routines rejecting external-only principals. Preserve existing local-password behavior only where explicitly approved.

**Repository-confirmed**
- Inspected TC identity migration defines `app.users.pass_hash/pass_salt NOT NULL`.
- R3 inventory identifies `app.fn_user_change_password` and multiple user FKs/security paths that require impact analysis.
- W-3 credential storage is separate; copying its password verifier is prohibited.

**Requires DBA / Security confirmation**
- Complete live inventory of FKs, views, triggers, RLS, SECURITY DEFINER functions, grants, login/password routines, backups and admin tooling referencing `app.users`.
- Whether a separate principal can be introduced without breaking deployed consumers.
- Whether nullable verifier columns meet the organization's credential-storage/security standard.

**Rationale**
A distinct principal cleanly separates authentication credentials from actor identity and reduces accidental password-path exposure. The fallback is more invasive and easier to misconfigure.

**Risks / trade-offs**
- New principal means schema and authorization refactoring across all actor FKs.
- Nullable verifier mode can create password-bypass bugs if even one routine omits the credential-mode check.
- Existing fixtures/admin scripts may assume all users have password verifiers.

**Dependencies**
D1 must be approved first. D3 bridge schema depends on chosen principal key. D5 entity authority must identify actor ownership.

**Decision owner / reviewers**
TC schema owner (technical proposal); DBA (schema/dependency sign-off); Security owner (credential design approval); W-3 Auth owner (integration sign-off).

**Exact owner question**
“Approve the dedicated credential-free TC principal as the preferred target? If rejected, approve the external-only mode in `app.users` only after a complete dependency inventory and a tested rule that external-only principals can never authenticate/change password through TC?”

**Recommended response:** APPROVE dedicated principal; do not approve fallback by default.

### D3 — Identity bridge lifecycle, keys, retention and reassignment

**Recommendation**
- Use immutable opaque W-3 source user ID (TEXT) mapped to one TC principal UUID.
- Enforce uniqueness in both directions; record state, source version, provenance, timestamps and audit correlation.
- States: pending / active / revoked / quarantined (exact enum or equivalent owner-approved contract).
- Never join by email, login, name, slug or UUID casting.
- Ambiguous, duplicate, orphaned or stale records are quarantined and non-admitting.
- No automatic mapping reassignment. Reassignment requires explicit Security + Identity owner approval and append-only audit.

**Repository-confirmed**
- W-3 user identifiers are string-valued in the inspected path; TC actor identity is UUID-based.
- R2/R3 evidence does not establish a safe direct identity equivalence.
- Current credential stores are distinct.

**Requires external confirmation**
- Authoritative immutable W-3 user ID guarantees, reuse/deletion behavior and retention obligations.
- Data retention/privacy requirements for revoked mappings and audit records.
- Security approval for reassignment and account recovery edge cases.

**Rationale**
An explicit bridge prevents accidental identity collision and supports safe revocation without copying credentials.

**Risks / trade-offs**
- Mapping lifecycle introduces provisioning/reconciliation work.
- Deleted/recreated W-3 accounts must not inherit old TC authority.
- Retention that is too short may permit ID reuse ambiguity; retention that is too long may conflict with privacy policy.

**Dependencies**
D1 and D2; D5 defines which system owns identity lifecycle; D6 defines version/revocation timing.

**Decision owner / reviewers**
W-3 Identity owner (source ID contract); Security owner (mapping/reassignment policy); DBA (uniqueness/retention implementation review).

**Exact owner question**
“Confirm the immutable W-3 user key and its no-reuse/retention guarantees. Approve a unique bidirectional, versioned, revocable bridge with quarantine for ambiguity and no automatic reassignment? Specify retention period and who may authorize exceptional reassignment.”

**Recommended response:** APPROVE no-auto-match/no-auto-reassignment; retention period requires privacy/security owner input.

### D4 — Physical W-3 / TC database topology

**Recommendation**
- Treat topology as UNVERIFIED until proven separately for every deployed environment.
- Infrastructure/DBA collect sanitized, contemporaneous identity evidence through both runtime roles, including PostgreSQL system identifier (or equivalent provider-level immutable cluster identity), database identity, deployment target/environment, role context and observation timestamp.
- If same physical database and transaction/session semantics are proven, a same-DB atomic lifecycle/fence transaction may be designed.
- If databases differ, no distributed atomicity claim: use an explicitly approved cross-database synchronization protocol with durable versions/checkpoints and fail-closed command admission while sync is pending, stale or uncertain. If zero stale authorization cannot be guaranteed, keep TC admission disabled for that scope.

**Repository-confirmed**
- W-3 uses `DATABASE_URL`; TC uses separately configured `AIWS_TXCORE_DATABASE_URL` and its own pool/runtime gate.
- The inspected production Compose config did not establish a configured TC DSN; R2 explicitly deferred deployment conformance.
- Separate DSNs do not prove separate or same physical databases.

**Cannot be confirmed from repository**
- Actual production/staging/dev DSN resolution, cluster/system identifier, proxies, failover topology, replication, transaction boundaries or live grants.
- Whether both services connect to the same primary in each environment.

**Rationale**
The choice between one transaction and a synchronization protocol depends on physical topology. Assuming same-DB atomicity without evidence creates a false security guarantee.

**Risks / trade-offs**
- Same DB may still have separate pools/roles and require a shared transaction boundary.
- Cross-DB sync adds lag, event ordering, reconciliation and fail-closed availability costs.
- Stale replicas or failover may invalidate evidence if not collected from authoritative primaries.

**Dependencies**
D5 authority and D6 fencing protocol; D10 environment scope.

**Decision owner / reviewers**
Infrastructure owner (topology evidence); DBA (catalog/primary/replication evidence); Security owner (acceptance of fail-closed model); Product/System owner (availability trade-off).

**Exact owner question**
“For each named environment, do W-3 and TC resolve to the same physical PostgreSQL cluster and authoritative primary? Attach sanitized system/cluster identity and role evidence. If not, do you approve the proposed fail-closed cross-DB synchronization protocol, or should TC admission remain disabled?”

**Recommended response:** no same-DB assumption; approve only after environment-specific evidence.

### D5 — Canonical authority matrix by property/entity

**Recommendation**
Approve property-level authority:
- W-3 Auth: credential verification and session issuance.
- W-3 Identity: immutable source user identity.
- W-3 control plane: Tenant and Workspace identity, status and lifecycle.
- W-3 membership services: Tenant and Workspace grants/roles/status/revocation.
- TC: operations, receipts, command audit and transactional Outbox ledger.
- TC Tenant/Workspace controls: derived admission fences/mirrors, not a second independent lifecycle authority.
- Trusted backend: TAC issuance; caller payload is never identity authority.
- Operator/support break-glass: separate, scoped, expiring, audited capability.

For every TC domain entity, require an explicit classification: Tenant-owned, Workspace-owned, user-owned or global, with FK and authorization rule.

**Repository-confirmed**
- R3 shows W-3 Tenant and Workspace lifecycle tables/services and legacy Workspace writers.
- TC command path reads `app.tenant_control` and `app.workspace_control` fences and writes command ledger artifacts.
- No tracked W-3 trigger was identified that automatically mirrors W-3 lifecycle to TC.

**Needs owner decision**
- Whether W-3 remains the canonical membership authority and how exceptions (operator, support, service actors) are modeled.
- Per-entity ownership and any intentional TC-owned lifecycle exception.

**Rationale**
A mirror must not become a competing source of truth. Property-level authority resolves conflicting writes and defines reconciliation direction.

**Risks / trade-offs**
- W-3 outage affects lifecycle changes and possibly admission refresh.
- Legacy paths must be routed through the same contract or denied for Tenant-mapped workspaces.
- Support exceptions can become hidden privilege escalation if not separate and time-limited.

**Dependencies**
D1–D4; D6 version semantics; D10 scope.

**Decision owner / reviewers**
Product/System owner (authority decision); W-3 and TC domain owners (entity classification); Security owner (authorization model); DBA (constraint feasibility).

**Exact owner question**
“Approve W-3 as canonical authority for user identity, Tenant, Workspace and memberships, with TC controls as non-authoritative fences and TC retaining only the command/receipt/audit/Outbox ledger? Identify every exception and classify each TC entity by owner and required membership.”

**Recommended response:** APPROVE, subject to a signed entity ownership matrix.

### D6 — Generation/version, lock order and revocation semantics

**Recommendation**
- Maintain monotonic Tenant generation, Workspace generation and membership/identity authorization version.
- Every security-relevant status, ownership, membership, role, identity or mapping mutation increments the relevant version in the authoritative mutation boundary.
- Fixed lock order: Tenant → Workspace → identity/membership → audit/Outbox.
- Command admission validates current active status and versions; stale cache/context is insufficient.
- Revocation/downgrade must deny the next command admission. If topology cannot provide zero stale window, scope remains non-admitting.
- No version decrease; duplicate/out-of-order updates are idempotent and lower versions rejected.

**Repository-confirmed**
- TC command runtime currently reads Tenant fence then Workspace fence with shared locks.
- R3 identifies W-3 writers that do not all synchronize Tenant/Workspace mapping/membership.
- The complete generation propagation and global lock-order contract are not established by repository evidence.

**Requires DBA / Security confirmation**
- Isolation/locking semantics and primary/replica routing under deployed PostgreSQL topology.
- Whether the proposed lock order is compatible with every writer and trigger.
- Security acceptance of the revocation guarantee and cache/session invalidation window.

**Rationale**
Monotonic versions provide a comparable freshness boundary; common lock order reduces deadlocks; fail-closed behavior prevents stale authorization.

**Risks / trade-offs**
- High contention on Tenant/Workspace control rows.
- Additional writes and version propagation.
- Deadlock retries must be idempotent; unknown COMMIT still requires reconciliation.
- Cross-DB asynchronous replication cannot claim zero stale window without an admission barrier.

**Dependencies**
D4 topology; D5 authority; D3 mapping lifecycle; R3 writer inventory.

**Decision owner / reviewers**
W-3 Control Plane + TC Runtime owners (contract); DBA (transaction/locking review); Security owner (revocation guarantee).

**Exact owner question**
“Approve monotonic Tenant, Workspace and membership/identity versions, the stated global lock order, and fail-closed admission on stale/unknown versions? What is the required revocation SLA, and is any non-zero stale-authorization window acceptable?”

**Recommended response:** zero stale authorization window; if not provable, disable affected TC admission.

### D7 — Outbox schema compatibility and rollout contract

**Recommendation**
- Use expand-first, additive schema changes.
- Prefer a separate delivery-state/lease metadata table keyed by stable Outbox event ID, or additive nullable columns that do not alter old insert requirements.
- Preserve current legacy statuses (`pending`, `delivering`, `delivered`, `failed`, `dead`) and their constraints while any old writer/reader exists.
- Do not emit new states until all consumers are upgraded and a separate contract gate is approved.
- Keep legacy `tm.ts` insert working unchanged during mixed-version rollout.
- Pause claimers before rollback; never delete/rewrite event/receipt history to downgrade.

**Repository-confirmed**
- R3 records the legacy TC insert fields: `tenant_id`, `workspace_id`, `event_type`, `payload`, `created_in_operation`.
- Existing status vocabulary and claim-token/delivered-at constraints are present in inspected TC schema.
- R3 did not identify a production TC Outbox delivery worker in inspected tracked paths; live deployment remains unverified.

**Requires DBA / SRE confirmation**
- Live deployed schema versions, old binary inventory, reader compatibility and actual worker deployment.
- Index/lock impact and migration duration on production-sized backlog.
- Rollback/backup/PITR operational readiness.

**Rationale**
A parallel metadata table minimizes risk to legacy state constraints and avoids old readers encountering unknown status values.

**Risks / trade-offs**
- Dual-table joins and reconciliation complexity.
- Additional index/storage cost.
- Mixed-version rollout can strand leases if ownership/expiry semantics are underspecified.
- Contract migration is irreversible in practice until every old binary is retired.

**Dependencies**
D8 provider semantics; D9 worker operation; D10 rollout authority; D4 topology if Outbox/fence atomicity depends on same DB.

**Decision owner / reviewers**
TC schema owner (contract); DBA (DDL/index/migration); SRE (rollout/rollback); runtime maintainers (reader compatibility).

**Exact owner question**
“Approve additive expand-first Outbox delivery metadata (preferably separate state table), preservation of all legacy statuses and inserts until a contract gate, and no new status writes during mixed-version operation? Who attests the complete deployed reader/writer inventory?”

**Recommended response:** APPROVE additive compatibility-first model; no worker activation in this decision.

### D8 — Provider idempotency and ambiguous delivery outcomes

**Recommendation**
- Assign immutable Outbox event ID and use it as provider idempotency key wherever supported.
- Persist request fingerprint/canonical hash and provider correlation/reference without storing secrets.
- Classify outcome as accepted, definitively not accepted, or unknown.
- Timeout/reset after possible provider acceptance enters reconciliation hold; do not blindly retry.
- Retry only after provider evidence proves non-acceptance or an owner-approved provider contract makes retry safe.
- Manual replay requires scoped permission, reason, correlation and append-only audit.

**Repository-confirmed**
- TC transactional Outbox write occurs within the command transaction.
- Repository evidence does not establish provider-specific idempotency support, dedupe retention, lookup APIs or semantics for timeout-after-acceptance.

**Requires provider / domain confirmation**
- Idempotency-key support and retention window for each provider/API.
- Whether provider lookup can prove accepted/not accepted and how long evidence remains available.
- Payload canonicalization, privacy and retention requirements.

**Rationale**
A durable local event does not make an external side effect exactly-once. Stable keys and reconciliation reduce duplicate delivery risk while making uncertainty explicit.

**Risks / trade-offs**
- Providers without idempotency/lookup support may require manual hold and lower automation.
- Provider key retention may expire before replay.
- Incorrect request hashing can make semantically distinct payloads collide or equivalent payloads diverge.
- Manual replay can duplicate a side effect if evidence is weak.

**Dependencies**
D7 event schema/state model; D9 runbook and replay authority.

**Decision owner / reviewers**
Integration/provider owner (technical capability); domain owner (business side-effect semantics); Security owner (payload/privacy); Operations (replay process).

**Exact owner question**
“For each external provider, what idempotency key, dedupe-retention window and lookup/reconciliation API are contractually supported? Approve unknown outcomes entering hold with no blind retry, and identify who may authorize a manual replay?”

**Recommended response:** APPROVE hold-on-unknown; provider-specific retry policy remains unapproved until evidence is attached.

### D9 — Worker ownership, enablement and rollback authority

**Recommendation**
- No worker activation in this decision pack.
- Before deployment, name service owner, SRE on-call, deployment target, replicas, pool budget, shutdown/lease-drain behavior, provider credential custodian, alert thresholds, dead-letter SLA and replay approver.
- First deployment must be paused/dry-run with claim disabled; enable only after backlog parity, lease/fencing tests and explicit release approval.
- Rollback pauses claimers and preserves events, receipts, leases and audit; recovery follows runbook.
- No automatic replay of ambiguous provider outcomes.

**Repository-confirmed**
- R3 inspected tracked paths and did not identify a production TC Outbox delivery worker implementation/service.
- R3 identified a separate W-3 outbound delivery outbox/worker surface; it must not be conflated with TC transactional Outbox.
- Absence in tracked repository paths does not prove no deployed external worker exists.

**Requires Infrastructure / SRE confirmation**
- Actual deployed workers, systemd/Kubernetes/managed scheduler configuration, replica count, runtime flags, secrets, network egress, alerting and on-call ownership.
- Production DB connection/pool budget and failover behavior.
- Operational rollback authority and incident escalation.

**Rationale**
A correct lease algorithm is unsafe without an owned, observable and reversible operating model.

**Risks / trade-offs**
- Paused/dry-run deployment can accumulate backlog; capacity/retention must be sized.
- Multiple worker fleets or stale deployments can violate lease assumptions.
- Unclear replay ownership creates duplicate side effects or permanently stuck events.

**Dependencies**
D7 and D8; D10 environment/release scope; D4 topology and DB permissions.

**Decision owner / reviewers**
SRE/Operations owner (run model); Infrastructure owner (deployment facts); Release owner (enable/rollback authority); Security (provider secrets and permissions).

**Exact owner question**
“Is any TC Outbox worker deployed today outside the inspected tracked paths? Provide its deployment identity and owner. If none, approve a future paused/dry-run-first deployment model and name the SRE on-call, enablement approver, rollback commander and replay approver.”

**Recommended response:** APPROVE paused-first policy; do not enable or deploy until separate authorization.

### D10 — Implementation scope, branch, environment and permission boundary

**Recommendation**
- This decision pack and R4 plan authorize documentation only.
- After D1–D9 are resolved, issue a separate implementation authorization naming exact branch/ref (not `main` by implication), stages, file/schema scope, environments, allowed tests/CI, deployment permission, migration owner, rollback owner and evidence required.
- Default target must be an explicitly named feature branch; do not modify `main` or CORE branch unless separately and explicitly authorized.
- No customer-data admission or production access follows from approval of D1–D10.

**Repository-confirmed**
- R4 parent plan explicitly says implementation is not authorized and requires separate written authorization.
- Existing project guardrails keep `main` and CORE untouched and preserve Issue #174 scope.
- Current task explicitly prohibits code, DB, migration, test, CI, main and CORE changes.

**Requires owner confirmation**
- Future target branch and permitted implementation stages.
- Whether test/CI changes and hosted test environments are permitted.
- Who can authorize migrations, deployment, runtime enablement, production access and customer-data admission.

**Rationale**
Architecture agreement is not a change-management authorization. Explicit scope prevents an approval comment from being interpreted as permission to alter production-facing assets.

**Risks / trade-offs**
- Work cannot start until decisions and permissions are complete.
- Overly broad authorization can accidentally include deployment/customer data; permissions should be stage-specific.
- A branch target alone does not grant DB or CI permissions.

**Dependencies**
All D1–D9; implementation authorization is the final gate.

**Decision owner / reviewers**
Product/System owner (scope); Release owner (branch/release); DBA/Infrastructure (DB/environment access); Security (security-sensitive scope).

**Exact owner question**
“After reviewing D1–D9, do you authorize a separate implementation task? If yes, specify exact branch/ref, allowed stages and files, DDL/migration environments, test/CI permissions, hosted access, deployment/runtime permissions, customer-data boundary and named rollback authority. If not, confirm documentation-only status.”

**Recommended response:** do not authorize implementation yet; first approve individual decisions and attach required external evidence.

## 4. What can and cannot be confirmed from the repository

### 4.1 Repository-confirmed facts

The following are supported by the R2/R3/Schema Foundation evidence snapshots; they are statements about inspected repository artifacts, not live deployment:

1. W-3 credentials are stored in the encrypted auth block; the inspected TC `app.users` schema requires `pass_hash/pass_salt` NOT NULL. (R2)
2. W-3 and TC use separate DSN configuration and connection pools; physical database identity is not proven. (R2/R3)
3. Legacy `createWorkspace`, `addMember` and `ensureUserWorkspace` paths exist; identified legacy writers do not themselves guarantee Tenant registry/membership synchronization. (R3)
4. W-3 PostgreSQL bootstrap and TC migration chain define their respective schema/trigger/security surfaces; no tracked W-3 trigger was identified that atomically mirrors lifecycle state into TC. (R3)
5. TC command runtime reads Tenant/Workspace control fences and writes operation, receipt, audit and transactional Outbox artifacts. (R3)
6. The legacy TC Outbox writer uses the five fields listed in D7, and the inspected schema has the five legacy statuses listed there. (R3)
7. No production TC Outbox worker was identified in the inspected tracked repository paths; live external deployment is not thereby ruled out. (R3)
8. TC's adapter is separately gated and R3 found no current SaaS API route invoking the command adapter in the inspected source snapshot. (R3)
9. The source inventory includes privileged scripts, test fixtures and administrative SQL paths; it is not proof of every external/manual/DBA writer. (R3)

### 4.2 External evidence / approvals mandatory

| Evidence or decision | Required source/role | Why repository cannot establish it |
|---|---|---|
| Physical cluster/system identity, primary/replica and failover topology per environment | Infrastructure + DBA | DSN strings and source configuration do not reveal deployed endpoint resolution |
| Live triggers, functions, grants, RLS, roles, publications/subscriptions, scheduled jobs and extensions | DBA | Migrations may differ from live catalog; manual drift possible |
| Manual SQL, external admin tools, deployment jobs, out-of-repo writers | DBA + Infrastructure + service owners | Not necessarily tracked in repository |
| Deployed TC worker inventory, replicas, flags, secrets, on-call and rollback owner | Infrastructure + SRE | A source search cannot prove deployment state |
| Provider idempotency, dedupe retention, lookup and timeout semantics | Provider/Integration owner | External API contract and account configuration |
| Authentication authority, credential policy, revocation SLA, break-glass policy | Security + Product/System | Governance decisions, not source facts |
| Canonical business ownership and membership semantics | Product/System + domain owners | Requires domain authority |
| Retention/privacy requirements for identity mapping and audit | Security/Privacy/Legal as applicable | Policy obligations outside repository evidence |
| Permission to implement, migrate, deploy, enable runtime or admit customer data | Product/System + Release + Security/DBA/Infrastructure as applicable | Explicit operational authorization required |

### 4.3 Evidence acceptance format

For each external evidence item, attach:
- environment and service revision/commit;
- capture time (UTC) and responsible operator;
- sanitized evidence with secrets, credentials and raw DSNs removed;
- method and command/query used (where safe to disclose);
- independent reviewer and conclusion;
- limitations and expiry/revalidation trigger.

Evidence must be fresh for the environment and deployment revision under review. A screenshot or verbal assurance without environment/revision provenance is insufficient for D4, D7 or D9.

## 5. Cross-decision dependency order

1. **D1 → D2 → D3:** establish who authenticates, what TC principal represents, and how the bridge is provisioned/revoked.
2. **D4 → D5 → D6:** prove topology, approve canonical authority, then select transaction/fencing/version semantics.
3. **D7 → D8 → D9:** approve compatible event persistence, provider ambiguity handling, then worker operation.
4. **D10 last:** authorize implementation only after required decisions/evidence are complete.

D5 and D6 are cross-cutting prerequisites for R3/R4. D7–D9 do not close R2 until implementation and PG16/PG17 tests pass. No dependency may be treated as satisfied by an assumption.

## 6. Required owner response template

Record one response per decision:

| Field | Required value |
|---|---|
| Decision ID | D1 … D10 |
| Outcome | APPROVED / REJECTED / NEEDS-REVISION |
| Approved value / requested change | Exact wording, not “agree in principle” |
| Decision owner | Named role/person in project governance |
| Reviewers | Security / DBA / Infrastructure / domain owner as applicable |
| Environment/scope | Dev / staging / production / all, and relevant service revision |
| Evidence references | Links/IDs for required external evidence |
| Conditions / risks accepted | Explicit list or “none” |
| Date | UTC date |
| Follow-up owner | Named role and due milestone |

An unanswered question, missing mandatory reviewer, or absent external evidence leaves the decision unresolved.

## 7. Final status and change boundary

- D1–D10 — **RECOMMENDATIONS SUBMITTED; OWNER DECISIONS PENDING**.
- R1 — **OPEN / BLOCKER**.
- R2 — **OPEN / BLOCKER**.
- R3 — **OPEN / BLOCKER**.
- R4 — **OPEN / BLOCKER**.
- Physical W-3/TC topology — **UNVERIFIED**.
- AUDIT-008 / AUDIT-009 — **OPEN**.
- Customer-data admission — **NO-GO**.
- Implementation — **NOT AUTHORIZED**; a separate written authorization is required after review.

**Change boundary:** this commit adds only this Markdown decision pack on `Coordination`. No source code, database, DDL/migrations, tests, CI/workflows, deployment, `main`, CORE branch or Issue #174 changes are included. No live DBA, Security or Infrastructure evidence was collected as part of this documentation task.


## SaaS scale clarification — platform governance vs. tenant operations (2026-12-31)

This clarification is normative for interpreting this document and the S2-01B workstream.

**Core principle: the platform must scale customer management automatically; it must not require manual human approval for every new Tenant, Workspace, or end user.** The SaaS customer population is open-ended. A finite list of named customer contacts, deputies, communication channels, or per-customer approval deadlines is neither a prerequisite for platform architecture nor a scalable operating model.

### Two separate governance planes

1. **Platform-level governance (finite, internal):** D1–D10 are decisions about the platform's global identity, tenancy, security, database, Outbox, provider-delivery, rollout and operational contracts. They are reviewed by the accountable internal platform roles named in this document. Such decisions are made at platform/design/policy boundaries, not repeated for each customer. Named owners, reviewers, evidence and approvals in R5–R7 refer only to these internal platform responsibilities.
2. **Tenant-level operations (open-ended, automated):** ordinary Tenant/Workspace/user lifecycle is executed by product workflows and machine-enforced policy. The platform must support idempotent provisioning, tenant isolation, delegated Tenant administration, membership/role changes, revocation, audit, reconciliation and safe retries without a central human approval per customer or user. Tenant administrators manage their own authorized users and workspaces within platform-defined limits and permissions.

### Required architectural behavior

- Tenant signup/provisioning and Workspace/user onboarding follow a versioned, deterministic policy and idempotent workflow; retries and ambiguous outcomes reconcile against durable state rather than create duplicates.
- Authorization is enforced from canonical identity, Tenant/Workspace ownership, membership and lifecycle state. Customer-supplied identifiers or client-side assertions never grant authority.
- Delegated Tenant administrators may perform only explicitly authorized tenant-scoped actions. Platform operators retain separate, narrowly scoped, audited break-glass capabilities; routine customer administration must not depend on them.
- Suspension, revocation, role downgrade and deletion propagate through the established fencing/reconciliation contract. If authoritative state is stale, ambiguous or unavailable, affected operations fail closed; this is an automated safety gate, not a request for manual approval for every customer.
- Human approval is reserved for platform-wide policy/architecture decisions, exceptional risk or support interventions, and explicitly controlled production rollout/enablement gates. It is not a per-Tenant onboarding prerequisite.
- Capacity, quotas, abuse controls, billing state and compliance gates, where applicable, are evaluated by explicit platform policy and automated controls; any exception path must be narrow, auditable and separately authorized.

### Interpretation of D1–D10 and R5–R7

D1–D10 remain platform-level owner decisions. R5 records their internal decision status; R6 packages those internal decisions for governance review; R7 tracks internal platform decision delivery/response only. R5–R7 must not be used to create or maintain a roster of every customer's users, tenant administrators, deputies or communication channels, and must not imply manual approval of each customer lifecycle event. Any references to named owners, deputies, channels or deadlines apply only to internal platform governance roles and only where governance actually requires them.

This clarification does not fabricate owner approvals, close R1–R4, prove production topology, authorize implementation, change customer-data admission, or waive required security/DBA/Infrastructure evidence. Existing technical blockers and approval gates remain unchanged except that per-customer human approval is explicitly not a platform requirement.
