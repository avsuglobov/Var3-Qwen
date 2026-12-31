# S2-01B-R5 — D1–D10 owner response register

**Date:** 2026-12-31  
**Branch:** `Coordination` only  
**Task:** [S2-01B-R5 owner response register task](../tasks/S2-01B-R5-D1-D10-OWNER-RESPONSE-REGISTER-TASK-20261231.md)  
**Decision source:** [S2-01B-R4 D1–D10 owner decision pack](S2-01B-R4-D1-D10-OWNER-DECISION-PACK-20261231.md), input commit `498467dcaa31430dd2295badab3b39f79ca88195`  
**Evidence inputs:** [R2 evidence report](../reports/S2-01B-R2-EVIDENCE-REPORT-20261231.md); [R3 complete writer inventory](../reports/S2-01B-R3-COMPLETE-WRITER-INVENTORY-20261231.md); [R4 blocker-closure plan](../plans/S2-01B-R4-R1-R4-BLOCKER-CLOSURE-PLAN-20261231.md).  
**Register status:** INITIALIZED FROM AVAILABLE REPOSITORY EVIDENCE; no attributable owner responses found in the reviewed inputs.  
**Decision outcomes:** 10 PENDING; 0 APPROVED; 0 REJECTED; 0 NEEDS-REVISION.

## 1. Interpretation and acceptance rules

This is an evidence register, not an approval instrument. The reviewed R2/R3/R4 artifacts and D1–D10 pack contain technical findings, recommendations, proposed owner roles and questions; they do not contain attributable owner responses accepting or rejecting the ten decisions. Accordingly, every decision starts as **PENDING**.

A decision may move to APPROVED, REJECTED or NEEDS-REVISION only when an attributable response from its accountable owner is recorded, all mandatory reviewers have explicitly concluded where required, and the supporting evidence is linked with environment/revision provenance. Conditional approval remains blocked until its conditions are evidenced. Silence, general approval of the task or plan, recommendations in the decision pack, and agent interpretation are not sign-off.

No named individual, response date/time, environment approval, external evidence, contact or deadline is inferred. The owner roles below are taken from the decision pack; named accountable persons remain to be supplied by project governance.

## 2. Current-state register

| ID | Outcome | Exact approved value / requested change | Accountable owner (role; person not recorded) | Mandatory reviewers | Response date/time (UTC) | Scope / environment | Evidence and reviewer conclusion | Conditions / accepted risks | Follow-up owner |
|---|---|---|---|---|---|---|---|---|---|
| D1 | **PENDING** | No owner-approved value recorded. Decision requested: W-3 as sole authentication/session authority; TC accepts only a server-resolved credential-free principal, or owner specifies an alternative authority and coexistence rules. | Product/System owner | Security; W-3 Auth; TC Runtime | No response recorded | Not specified | R2 confirms credential placement mismatch in inspected source; this is not policy approval. Security and runtime acceptance absent. | No conditions accepted; credential/session/revocation policy unresolved. | Product/System to provide attributable decision; Security and runtime owners to review. |
| D2 | **PENDING** | No owner-approved schema choice recorded. Preferred proposal is a dedicated credential-free TC principal. Fallback `app.users` external-only mode is not approved. | TC schema owner | DBA; Security; W-3 Auth | No response recorded | Not specified | Repository shows `app.users.pass_hash/pass_salt NOT NULL` and password-related dependencies; complete live dependency inventory and DBA/Security sign-off absent. | No schema or credential-mode change authorized. | TC schema owner to submit design; DBA/Security to provide inventory and approval. |
| D3 | **PENDING** | No owner-approved identity contract or retention period recorded. Proposal: immutable opaque W-3 source ID; unique bidirectional, versioned, revocable mapping; quarantine ambiguity; no auto-match/reassignment. | W-3 Identity owner | Security; DBA; Privacy/Legal as applicable | No response recorded | Not specified | R2/R3 support ID-type mismatch and lack of safe direct equivalence; immutable/no-reuse guarantee, retention and privacy policy are external and unverified. | Retention and exceptional reassignment policy unresolved; no identity mapping may be activated by inference. | W-3 Identity to attest source-key guarantees; Security/Privacy to decide retention and exceptions. |
| D4 | **PENDING** | No topology conclusion approved. Required evidence: per-environment physical cluster/database identity and primary/replica/failover facts; if not same physical DB, approved cross-DB protocol or fail-closed admission. | Infrastructure owner + DBA (joint evidence) | Security | No response recorded | Every deployed environment; none evidenced | R2 confirms separate DSN/pool configuration only. Physical topology remains **UNVERIFIED**; no live infrastructure/DBA evidence attached. | No same-database assumption; affected TC admission remains non-admitting until evidence and Security acceptance. | Infrastructure + DBA to attach sanitized, timestamped topology evidence; Security to conclude. |
| D5 | **PENDING** | No signed authority matrix recorded. Proposal: W-3 owns auth/identity/Tenant/Workspace/membership lifecycle; TC owns command/receipt/audit/Outbox ledger; TC control rows are non-authoritative fences, with explicit exceptions only. | Product/System owner | W-3 and TC domain owners; Security; DBA | No response recorded | Not specified | R3 identifies split writers and no tracked atomic lifecycle mirror; repository facts do not decide canonical business authority. Signed property/entity matrix absent. | Exceptions, support/service actors and conflict-resolution rules unresolved. | Product/System + domain owners to produce signed entity/property matrix; Security/DBA to review. |
| D6 | **PENDING** | No runtime contract approved. Proposal: monotonic Tenant/Workspace/membership/identity versions; Tenant → Workspace → identity/membership → audit/Outbox lock order; fail-closed on stale/unknown versions. | W-3 Control Plane + TC Runtime owners | DBA; Security | No response recorded | Runtime contract across each environment; not specified | R3 confirms current TC fence reads and identifies unsynchronized W-3 legacy writers; global version/lock/revocation contract and deployed isolation behavior unproven. | Revocation SLA and acceptable stale window not approved; no claim of zero stale window. | W-3/TC owners to specify contract; DBA to review locking/isolation; Security to set revocation boundary. |
| D7 | **PENDING** | No Outbox compatibility decision approved. Proposal: additive expand-first delivery metadata (prefer separate state table); preserve legacy inserts/statuses until explicit contract gate; no new states during mixed versions. | TC schema owner | DBA; SRE; runtime maintainers | No response recorded | Deployed schema and all service revisions; not evidenced | R3 documents legacy writer fields/statuses in inspected source/schema. Live schema, old/new reader/writer/worker inventory and operational migration review absent. | No DDL/migration or worker activation authorized; deployed compatibility remains unknown. | TC owner/DBA/SRE to attach live schema and complete deployed reader/writer inventory, then review. |
| D8 | **PENDING** | No provider-specific contract or retry policy approved. Proposal: stable event ID as idempotency key where supported; unknown outcome enters hold/reconciliation; no blind retry; replay requires scoped authorization and audit. | Integration/provider owner + domain owner | Security; Operations | No response recorded | Each provider/API and relevant account/configuration; none evidenced | Repository confirms transactional Outbox write only. Provider idempotency support, dedupe retention, lookup/reconciliation and timeout semantics are not established. | Provider-specific retry remains unapproved; no blind retry or manual replay authorization. | Each integration owner to attach provider contract/capability evidence; domain/Security/Operations to conclude. |
| D9 | **PENDING** | No worker deployment/operating model approved. Proposal: paused/dry-run first; no activation in this decision; explicitly name SRE/on-call, enablement, rollback and replay authorities. | SRE/Operations owner | Infrastructure; Release owner; Security; service owner | No response recorded | All relevant deployment targets/environments; not evidenced | R3 found no production TC worker in inspected tracked paths, which does not establish deployed absence. Actual worker/deployment inventory, secrets/permissions, on-call and rollback evidence absent. | No worker may be deployed, started, enabled or replayed under this register. | Infrastructure + SRE to provide deployment inventory and named operational authorities; Security/Release to review. |
| D10 | **PENDING** | No implementation authorization recorded. A separate written authorization must specify exact branch/ref, stages/files, DDL/migration, test/CI, environments, deployment/runtime permissions, customer-data boundary and rollback owner. | Product/System owner | Release owner; DBA; Infrastructure; Security as applicable | No response recorded | No implementation scope/environment authorized | R4 and D1–D10 pack explicitly require separate authorization; no such authorization is present in reviewed evidence. | Documentation-only boundary remains; no implementation, production access or customer-data admission. | Product/System + Release to issue a separate, explicit scoped authorization only after prerequisites. |

## 3. Outcome summary and dependency view

| Outcome | Count |
|---|---:|
| PENDING | 10 |
| APPROVED | 0 |
| REJECTED | 0 |
| NEEDS-REVISION | 0 |
| **Total** | **10** |

Dependency order from the decision pack:

1. **D1 → D2 → D3** — authentication authority, TC principal representation, identity bridge lifecycle.
2. **D4 → D5 → D6** — physical topology, canonical authority matrix, transaction/version/revocation contract.
3. **D7 → D8 → D9** — Outbox compatibility, provider idempotency/unknown-outcome contract, worker operating model.
4. **D10 last** — separate implementation authorization after applicable decisions and evidence are complete.

No dependency is marked satisfied by this register. Cross-cutting dependencies (notably D5/D6) remain open.

## 4. Missing external evidence and owner actions

| Decision | Missing evidence / explicit owner response | Required role(s) |
|---|---|---|
| D1 | Explicit authentication/session authority decision; Security approval of credential, MFA/session and revocation boundary; W-3 Auth and TC Runtime technical acceptance. | Product/System; Security; W-3 Auth; TC Runtime |
| D2 | Chosen principal schema; complete live dependency inventory for `app.users` (FKs, views, triggers, RLS, SECURITY DEFINER functions, grants, login/password routines, backups/admin tools); schema feasibility and credential-mode review. | TC schema owner; DBA; Security; W-3 Auth |
| D3 | Written W-3 source-ID immutability/no-reuse/deletion guarantees; mapping uniqueness/lifecycle contract; retention/privacy decision and exceptional reassignment authority. | W-3 Identity; Security; DBA; Privacy/Legal |
| D4 | Sanitized per-environment cluster/system identity, database identity, primary/replica/failover and runtime-role provenance with capture time and service revision; Security decision on same-DB or cross-DB fail-closed design. | Infrastructure; DBA; Security |
| D5 | Signed property/entity authority matrix covering identity, Tenant, Workspace, memberships, TC fences, command ledger, operator/support/service exceptions; conflict and reconciliation ownership. | Product/System; W-3 and TC domain owners; Security; DBA |
| D6 | W-3/TC runtime version/fencing contract; full writer/trigger lock-order review; deployed PostgreSQL isolation/replica routing facts; explicit revocation SLA and stale-authorization acceptance. | W-3 Control Plane; TC Runtime; DBA; Security |
| D7 | Live deployed schema/version evidence; complete old/new reader/writer/worker inventory including out-of-repository deployments; migration/index/lock/backlog/rollback assessment. | TC owner; DBA; SRE; runtime maintainers; Infrastructure |
| D8 | Per-provider written idempotency support, key scope and dedupe-retention window, lookup/reconciliation capability, timeout-after-acceptance semantics, payload/privacy constraints; domain approval of hold/retry/replay rules. | Integration/provider owner; domain owner; Security; Operations |
| D9 | Actual worker inventory (including managed schedulers/systemd/Kubernetes), deployment identity/revision, replicas, flags, secrets custody, egress, pool budget, alerting/on-call, enablement/rollback/replay authority. | Infrastructure; SRE/Operations; Release; Security; service owner |
| D10 | Separate written implementation authorization specifying branch/ref, exact staged scope, DDL/migration and test/CI permissions, environments, deployment/runtime permissions, customer-data boundary and named rollback authority. | Product/System; Release; DBA; Infrastructure; Security |

**Evidence acceptance:** external evidence must identify environment and service revision, capture time (UTC), responsible operator, sanitized method/evidence, independent reviewer and conclusion, limitations, and revalidation trigger. Secrets, credentials and raw DSNs must not be copied into this register.

## 5. Append-only decision history

### H-0001 — Initial register creation

- **Recorded date:** 2026-12-31.
- **UTC time:** Not recorded; no response timestamp is available in the source evidence.
- **Action:** Initialized D1–D10 from the R4 decision pack and reviewed R2/R3/R4 artifacts.
- **Prior state:** No response register existed in the reviewed task inputs.
- **New state:** D1–D10 = PENDING.
- **Reason:** No attributable owner response or mandatory external reviewer conclusion was found in the reviewed repository artifacts. Recommendations were not converted into approvals.
- **Evidence basis:** R2 report blob `d14208ef07f7247bab44b65de1c3a64e7dd69fb4`; R3 report blob `cf77f4c468b5f4e4a91fefec4494236a94bc0ab9`; R4 plan blob `1cf15bfd3ec0de8cf6dca9a16afb00b673cc33f4`; D1–D10 pack input commit `498467dcaa31430dd2295badab3b39f79ca88195`.
- **Supersedes:** None.
- **Next action:** Append a new history entry for every owner response, correction or superseding decision; never overwrite this entry or erase the previous outcome.

## 6. Status and change boundary

- D1–D10: **10 PENDING; no owner approvals/rejections/revisions evidenced**.
- R1–R4: **OPEN / BLOCKER**; this register does not close or downgrade any blocker.
- Physical W-3/TC database topology: **UNVERIFIED**.
- AUDIT-008 / AUDIT-009: **OPEN**.
- Customer-data admission: **NO-GO**.
- Implementation: **NOT AUTHORIZED**; a separate explicit written authorization is required.
- No owner has been represented as contacted; no external evidence has been represented as collected.

**Change boundary:** this artifact is documentation only and is intended for `Coordination`. It does not authorize or perform source/schema/DDL/migration/test/CI/workflow/runtime/deployment/DB changes, live database or infrastructure access, worker activation, event replay, production access, or customer-data admission. `main`, CORE branches and Issue #174 are outside scope.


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
