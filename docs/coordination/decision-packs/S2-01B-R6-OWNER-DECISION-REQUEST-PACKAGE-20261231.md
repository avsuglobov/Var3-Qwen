# S2-01B-R6 — Owner Decision Request Package

**Date:** 2026-12-31  
**Target branch:** `Coordination` only  
**Purpose:** issue-ready, decision-specific requests for D1–D10, with response templates, evidence requirements and an approval sequence.  
**Inputs:** R4 D1–D10 owner decision pack; R5 owner response register; R4 R1–R4 blocker-closure plan; R2 evidence report; R3 complete writer inventory.  
**Current decision baseline:** R5 commit `0c1ddd769d10ca342722a0dff70b6b4b2e041107`; D1–D10 are all **PENDING**.  
**Status:** REQUEST PACKAGE PUBLISHED; owner responses not evidenced by this artifact.

## 1. Purpose, audience and limits

This package converts each pending decision into a separately answerable request addressed to the accountable owner role and named mandatory reviewers. It is designed to be copied into the project's approved owner communication channel or attached to a governance request.

The repository evidence reviewed for this package does not identify named individual decision-makers or their contact channels. Therefore:
- the requests below are **prepared for delivery**, not represented as sent or acknowledged;
- role labels are not substituted for named accountable owners;
- no response, approval, rejection, reviewer sign-off, date, environment or external evidence is invented;
- the R5 register is not changed by this package;
- all ten decisions remain **PENDING** until the response and evidence rules in this document are met.

A decision must be answered independently. Approval of this package, a task, a plan, or a broad workstream is not approval of any D1–D10 item. A recommendation is not an owner decision. Silence, emoji reactions, informal assent without attributable provenance, or an agent's interpretation do not constitute approval.

## 2. How to issue and return a request

For each request:
1. Governance coordinator assigns a named accountable owner and sends the request through an approved channel.
2. Owner confirms the exact decision scope and environment(s), then selects exactly one outcome: `APPROVED`, `REJECTED`, or `NEEDS-REVISION`.
3. Every mandatory reviewer records a separate conclusion (or explicitly states that no review is required and identifies the authority for that exception).
4. Attach or link the required evidence with environment, revision, capture time in UTC, evidence owner, method, reviewer and limitations.
5. Return the completed response using Section 4. Do not combine several D decisions into one ambiguous approval.
6. Register only attributable outcomes in R5, preserving append-only history. If any mandatory evidence/reviewer conclusion is missing, conflicting or conditional but unverified, keep the decision PENDING (or record NEEDS-REVISION only when the accountable owner explicitly selects it).
7. A conditional APPROVED response is not actionable until every condition is evidenced and accepted by the named reviewer(s). Until then, the affected gate remains blocked.

**Required provenance for every response:** named owner and role; identity/authenticated channel or durable signed record; decision ID; exact selected outcome; exact approved/rejected/revised text; UTC timestamp; environment(s); source revision/commit or configuration version; evidence links; mandatory reviewer conclusions; conditions, risks and follow-up owner.

Never attach secrets, passwords, private keys, raw DSNs, access tokens, or unredacted customer data. Use sanitized evidence and approved secure evidence locations.

## 3. Decision-specific owner requests

### D1 — Authentication and session authority

**To:** Product/System owner (accountable).  
**Required reviewers:** Security; W-3 Auth owner; TC Runtime owner.  
**Dependency:** D1 precedes D2 and D3; it informs D5.

**Request to owner**

Please decide and record which system is authoritative for authentication, credential verification and session issuance, and how TC obtains a caller principal without becoming a second credential authority.

**Recommended decision:** W-3 remains the sole authentication/session authority. TC accepts only a server-resolved, credential-free principal linked through an explicitly approved identity mapping. Define the trust boundary, session/token validation, service-to-service identity and revocation behavior.

**Mandatory evidence / reviewer conclusions**
- W-3 Auth: authoritative login/session/token issuance and validation flow, with relevant service revision and supported principal claims.
- Security: written acceptance of credential custody, trust boundary, token/session validation, impersonation protections, revocation and failure behavior.
- TC Runtime: written acceptance of the server-side principal resolution contract; caller-supplied actor IDs are not trusted.
- Explicit behavior for W-3 outage, expired/revoked session, stale claims and unavailable identity mapping.

**Exact owner question:** “Do you approve W-3 as the sole authentication/session authority and TC as a credential-free consumer of a server-resolved principal? If not, specify the alternative authority, coexistence rules, trust boundary and revocation contract.”

**If not approved:** R1 remains OPEN/BLOCKER; no identity bridge or TC principal provisioning is authorized.

### D2 — TC principal schema and credential mode

**To:** TC schema owner (accountable).  
**Required reviewers:** DBA; Security; W-3 Auth owner.  
**Dependency:** D1 must be resolved first.

**Request to owner**

Choose the TC representation for an externally authenticated identity. Explicitly decide whether a dedicated credential-free principal representation is used or whether any existing `app.users` model is retained under a fully reviewed external-only contract.

**Recommended decision:** prefer a dedicated credential-free TC principal, separate from local password authentication. Do not treat the fallback external-only `app.users` mode as approved by default.

**Mandatory evidence / reviewer conclusions**
- Complete current and deployed dependency inventory for `app.users`: columns/constraints, FKs, views, triggers, RLS policies, SECURITY DEFINER functions, grants/roles, password/login/change-password routines, admin tooling, backups/restore and all application call sites.
- DBA: feasibility, migration/locking/index impact, rollback and data-preservation assessment for the selected schema.
- Security: confirmation that TC cannot accept, store, verify or reset credentials outside the approved authority model.
- W-3 Auth: confirmation of the external principal contract and compatibility with D1.
- Explicit behavior for legacy/local accounts and any existing password-bearing records.

**Exact owner question:** “Which TC principal schema do you approve for externally authenticated identities? Attach the full dependency review and state how local credential paths are prevented from being used or misinterpreted.”

**If not approved:** no schema change, credential-mode change or identity provisioning is authorized.

### D3 — Identity bridge, source keys and lifecycle

**To:** W-3 Identity owner (accountable).  
**Required reviewers:** Security; DBA; Privacy/Legal where applicable.  
**Dependencies:** D1 and D2; informs D5.

**Request to owner**

Approve or revise the cross-system identity mapping contract, including source-key guarantees, uniqueness, revocation, retention, deletion and exceptional reassignment.

**Recommended decision:** use immutable opaque W-3 source identifiers; maintain an explicit unique, versioned and revocable mapping to the TC principal; quarantine missing, duplicate, orphaned or ambiguous mappings; prohibit automatic matching by email, login, name, slug or UUID-shaped text; prohibit automatic reassignment.

**Mandatory evidence / reviewer conclusions**
- W-3 Identity owner attestation of source identifier immutability, uniqueness, reuse/no-reuse, deletion and tenant/account lifecycle semantics.
- Defined mapping cardinality, uniqueness constraints, versioning, activation/revocation state transitions, audit and reconciliation behavior.
- Security and DBA review of spoofing, collision, race, revocation and recovery behavior.
- Privacy/Legal decision on retention, erasure, minimization, lawful basis and exceptional reassignment, as applicable.
- Defined quarantine and manual adjudication authority; no guessed joins.

**Exact owner question:** “Do you approve the opaque immutable source-ID mapping contract, including uniqueness, versioning, revocation, quarantine and no automatic reassignment? Specify retention and any permitted exception.”

**If not approved:** no mapping may be activated by inference; R1/R4 remain blocked as applicable.

### D4 — Physical W-3 / TC database topology

**To:** Infrastructure owner and DBA jointly (accountable evidence owners).  
**Required reviewers:** Security.  
**Dependencies:** evidence is required before D5/D6 can rely on a topology-specific atomicity claim; D10 depends on resolution.

**Request to owners**

Provide independently reviewable, per-environment evidence establishing whether W-3 and TC DSNs resolve to the same physical database/cluster or to separate systems. Do not infer topology from connection strings, pool names or application configuration.

**Recommended decision:** prove physical topology separately for every relevant environment. If same physical database is not proven, do not claim cross-system atomicity; keep affected admission fail-closed until an explicit cross-database protocol is approved and tested.

**Mandatory evidence / reviewer conclusions**
- Sanitized cluster/system identifier and database identity for each W-3 and TC connection target.
- Primary/replica topology, failover domains, routing/read consistency and connection-role provenance.
- Evidence capture timestamp (UTC), environment, deployed service revision and method/operator.
- DBA conclusion on transaction boundary and whether a single transaction can actually cover the relevant writes.
- Infrastructure conclusion on routing, failover and environment parity.
- Security conclusion on the proposed same-DB or cross-DB trust/fail-closed design.
- Explicit limitations; no secrets or raw DSNs.

**Exact owner question:** “For each deployed environment, are W-3 and TC on the same physical database transaction domain? Attach evidence and state the permitted atomicity claim. If not, identify the approved fail-closed/cross-database design or confirm admission remains disabled.”

**If not approved or evidence absent:** topology remains UNVERIFIED; no same-database atomicity claim or affected admission.

### D5 — Canonical property/entity authority matrix

**To:** Product/System owner (accountable).  
**Required reviewers:** W-3 domain owners; TC domain owners; Security; DBA.  
**Dependencies:** D1 and D3; D4 topology evidence informs the transaction model; precedes D6.

**Request to owner**

Sign a property-level authority matrix that names exactly one authoritative writer for every identity and lifecycle property, and distinguishes authoritative records from TC admission mirrors and command ledgers.

**Recommended decision:** W-3 owns authentication, user identity, Tenant/Workspace lifecycle and Tenant/Workspace membership authority; TC owns command operations, receipts, audit and transactional Outbox ledger; TC control/fence records are mirrors of the approved lifecycle authority, not competing authorities. TAC is issued only by the trusted backend. Break-glass is a separate, scoped, time-limited and audited capability.

**Mandatory evidence / reviewer conclusions**
- Signed matrix covering user identity, Tenant identity/status/generation, Workspace identity/status/generation, Tenant membership, Workspace membership, TC principal/fence, TAC, operation, receipt, audit, Outbox and relevant Tenant-scoped entities.
- For each property: authoritative source, permitted writers, consumers, mirror semantics, version/generation, conflict resolution and reconciliation owner.
- Explicit support/operator/service-account and break-glass exceptions.
- Domain-owner confirmation that legacy writers and administrative/import paths are accounted for (R3 inventory is a source inventory, not live deployment proof).
- Security review of privilege boundaries; DBA review of enforceability and constraints.

**Exact owner question:** “Do you approve the proposed W-3 lifecycle authority / TC command-ledger split? Return the signed property-level matrix, list exceptions and name the owner for each reconciliation path.”

**If not approved:** canonical authority remains unresolved; R3/R4 remain OPEN/BLOCKER.

### D6 — Versioning, fencing, lock order and revocation

**To:** W-3 Control Plane owner and TC Runtime owner jointly (accountable).  
**Required reviewers:** DBA; Security.  
**Dependencies:** D4 and D5.

**Request to owners**

Approve the cross-service lifecycle version and transaction/fencing contract that prevents commands from being admitted against stale Tenant, Workspace or membership state.

**Recommended decision:** monotonic Tenant, Workspace, membership and identity versions; fixed lock order Tenant → Workspace → identity/membership → audit/Outbox; fail closed on stale, unknown, missing or inconsistent versions. State explicitly whether the selected topology permits atomic fencing or requires a cross-database protocol.

**Mandatory evidence / reviewer conclusions**
- Version/generation semantics for create, activate, suspend, archive, membership grant/revoke, role downgrade and identity revoke.
- Complete writer/trigger lock-order review, including legacy, administrative and import paths.
- DBA review of isolation level, lock scope/order, deadlock handling, replica routing and commit visibility for supported PostgreSQL versions.
- Security-approved revocation SLA, maximum stale-authorization window and cache/TAC/ALS invalidation behavior.
- Concurrency and failure design for races, reordered/duplicate events, lost acknowledgements and unavailable synchronizers.
- Explicit fail-closed behavior when version parity cannot be proven.

**Exact owner question:** “Do you approve the monotonic version/fence contract and lock order? State the revocation SLA, stale window, topology assumptions and failure behavior, with DBA and Security conclusions.”

**If not approved:** no Workspace/Tenant admission contract is accepted; R3/R4 remain blocked.

### D7 — Outbox schema and mixed-version compatibility

**To:** TC schema owner (accountable).  
**Required reviewers:** DBA; SRE; runtime maintainers; Infrastructure for deployed inventory.  
**Dependencies:** D5/D6 for ownership and ordering; precedes D8/D9.

**Request to owner**

Approve a compatibility-first Outbox evolution contract that can coexist with every deployed legacy writer, reader and worker, including revisions not visible in the repository snapshot.

**Recommended decision:** additive expand-first metadata, preferably in a separate delivery-state table; preserve current legacy insert shape and status vocabulary until a separately reviewed compatibility gate; do not introduce new states while mixed versions may exist.

**Mandatory evidence / reviewer conclusions**
- Live deployed schema/catalog evidence: columns, constraints, indexes, triggers, functions, grants, RLS and migration ledger/checksums.
- Complete deployed reader/writer/worker inventory by environment and revision, including out-of-repository jobs and managed schedulers.
- Compatibility matrix for old/new writers × old/new readers/workers; status transition and backfill semantics.
- DBA review of locks, table/index growth, backfill batching, migration duration, rollback and replication impact.
- SRE review of backlog, retry/DLQ visibility, alerting and operational recovery.
- Explicit proof that legacy inserts remain valid during the compatibility window.

**Exact owner question:** “Do you approve the additive compatibility model and the no-new-status mixed-version rule? Attach live schema and deployed consumer/writer inventory plus DBA/SRE conclusions.”

**If not approved:** no DDL/migration, status expansion or worker activation is authorized.

### D8 — Provider idempotency and ambiguous outcomes

**To:** Integration/provider owner and relevant domain owner jointly (accountable).  
**Required reviewers:** Security; Operations.  
**Dependencies:** D7.

**Request to owners**

For every provider/API in scope, establish the exact idempotency and reconciliation contract before any automatic retry or replay behavior is approved.

**Recommended decision:** use a stable event ID as provider idempotency key only where the provider contract explicitly supports it; persist request fingerprint/correlation; put ambiguous outcomes into hold/reconciliation; never blindly retry an unknown result. Replay requires scoped authorization and audit.

**Mandatory evidence / reviewer conclusions**
- Provider documentation or written provider confirmation for key support, scope, uniqueness semantics and deduplication retention.
- Lookup/status query capability and behavior after timeout, connection loss or provider acceptance with lost response.
- Request fingerprint and payload mutation rules; provider/account/environment scope.
- Security review of sensitive payload handling, replay authority and credential boundaries.
- Operations/domain approval of hold, reconciliation, retry, dead-letter and manual replay runbooks.
- Provider-specific acceptance criteria; do not generalize one provider's behavior to another.

**Exact owner question:** “For each named provider, what idempotency guarantee and retention window are contractually supported? Do you approve hold-and-reconcile for ambiguous outcomes and what exact conditions permit retry or replay?”

**If not approved:** automatic retry/replay for ambiguous outcomes remains prohibited.

### D9 — Worker deployment and operational authority

**To:** SRE/Operations owner (accountable).  
**Required reviewers:** Infrastructure; Release owner; Security; service owner.  
**Dependencies:** D7 and D8; D10 must separately authorize any implementation/deployment scope.

**Request to owners**

Establish the actual deployment footprint and approve who may enable, pause, roll back and replay the TC Outbox worker. This request does not ask to activate a worker.

**Recommended decision:** no activation in this decision package; any future first deployment is paused/dry-run, with named SRE/on-call, explicit enablement and rollback authorities, and audited replay controls.

**Mandatory evidence / reviewer conclusions**
- Actual inventory across Kubernetes/systemd/managed schedulers/containers/replicas and all environments, including deployment revision and runtime flags.
- Secrets custody and service identity/permissions; outbound network/egress policy; database pool budget and concurrency limits.
- SRE runbook for pause, restart, lease expiry, backlog, poison events, DLQ, reconciliation and rollback.
- Alerting, dashboards, on-call rotation, escalation and incident ownership.
- Infrastructure verification of deployment targets and network/database access.
- Security review of least privilege, secret handling, replay capability and audit.
- Explicit named persons/roles authorized to enable, pause, roll back and replay.

**Exact owner question:** “Do you approve the paused/dry-run operating model and identify the named operational authorities? Attach the complete deployed worker inventory and rollback/replay runbooks. Confirm explicitly that this response does not enable a worker.”

**If not approved:** workers remain disabled/non-activated; no delivery or replay is authorized.

### D10 — Separate implementation authorization

**To:** Product/System owner (accountable).  
**Required reviewers:** Release owner; DBA; Infrastructure; Security as applicable.  
**Dependencies:** D1–D9 and all applicable R1–R4 blocker gates.

**Request to owner**

Issue a separate, explicit, bounded written authorization only after the prerequisite decisions and evidence have been reviewed. Do not treat approval of D10's request package or any earlier planning document as implementation permission.

**Recommended decision:** keep implementation unauthorized until D1–D9 are resolved, mandatory external evidence is accepted, R1–R4 closure criteria are independently satisfied, and a distinct authorization names exact scope and controls.

**Mandatory evidence / reviewer conclusions**
- Exact target branch/ref and commit baseline; explicit statement that `main` and CORE are excluded unless separately authorized (this package grants no such authorization).
- Exact stages, files, components, commands/entities and permitted code changes.
- DDL/migration scope, database environments, migration executor/owner, backup/restore and rollback authority.
- Test/CI scope, PostgreSQL 16/17 matrix and exact-head acceptance evidence required.
- Deployment/runtime flag/worker permissions, environment and release window if applicable.
- Customer-data boundary and explicit admission decision; no implicit admission.
- Named accountable owner, reviewers, implementer, SRE/on-call and rollback/pause authority.
- Explicit exclusions and expiry/revocation conditions for the authorization.

**Exact owner question:** “Do you authorize implementation now? If yes, provide the complete signed scope above and confirm every prerequisite decision/evidence gate. If any prerequisite is unresolved, select NEEDS-REVISION or REJECTED and keep implementation unauthorized.”

**If not approved or incomplete:** implementation remains NOT AUTHORIZED; customer-data admission remains NO-GO.

## 4. Standard response templates

Each decision owner must return one completed template per decision ID. Remove the two unused outcome alternatives and fill every required field. If a field is genuinely not applicable, state why and who approved that exception.

### 4.1 APPROVED

```text
DECISION: D__
OUTCOME: APPROVED
ACCOUNTABLE OWNER: [full name, role]
AUTHENTICATED RESPONSE SOURCE: [approved channel / durable record URL or ID]
DECISION TIMESTAMP (UTC): [YYYY-MM-DDThh:mm:ssZ]
SCOPE: [systems, properties, commands/entities]
ENVIRONMENTS: [dev/staging/prod or exact environment identifiers]
SOURCE REVISION / CONFIG VERSION: [commit SHA / deployment revision]
EXACT APPROVED VALUE: [complete, unambiguous decision text]
APPROVED CONDITIONS: [NONE or numbered conditions]
ACCEPTED RISKS: [explicit list; NONE only if justified]
MANDATORY REVIEWERS:
- [role/name]: [APPROVED / REJECTED / NEEDS-REVISION], timestamp, evidence
EVIDENCE:
- [link/ref, evidence owner, capture time UTC, environment/revision, method]
LIMITATIONS / REVALIDATION TRIGGER: [details]
FOLLOW-UP OWNER: [name, role]
EXPLICIT STATEMENT: This approval applies only to this decision and the scope above.
```

### 4.2 REJECTED

```text
DECISION: D__
OUTCOME: REJECTED
ACCOUNTABLE OWNER: [full name, role]
AUTHENTICATED RESPONSE SOURCE: [approved channel / durable record URL or ID]
DECISION TIMESTAMP (UTC): [YYYY-MM-DDThh:mm:ssZ]
SCOPE: [systems, properties, commands/entities]
ENVIRONMENTS: [exact environments]
SOURCE REVISION / CONFIG VERSION: [commit SHA / deployment revision]
EXACT PROPOSAL REJECTED: [quote or precise reference]
REASON FOR REJECTION: [technical, security, operational, legal or product rationale]
REQUIRED ALTERNATIVE / NEXT STEP: [alternative, or NONE]
MANDATORY REVIEWERS:
- [role/name]: [conclusion], timestamp, evidence
ACCEPTED RISKS / CONSEQUENCES: [details]
FOLLOW-UP OWNER: [name, role]
EXPLICIT STATEMENT: This rejection applies only to this decision and does not approve an alternative.
```

### 4.3 NEEDS-REVISION

```text
DECISION: D__
OUTCOME: NEEDS-REVISION
ACCOUNTABLE OWNER: [full name, role]
AUTHENTICATED RESPONSE SOURCE: [approved channel / durable record URL or ID]
DECISION TIMESTAMP (UTC): [YYYY-MM-DDThh:mm:ssZ]
SCOPE: [systems, properties, commands/entities]
ENVIRONMENTS: [exact environments]
SOURCE REVISION / CONFIG VERSION: [commit SHA / deployment revision]
CURRENT PROPOSAL REFERENCE: [document section / revision]
REQUIRED CHANGES: [numbered, testable changes]
MISSING / INSUFFICIENT EVIDENCE: [specific items]
MANDATORY REVIEWERS:
- [role/name]: [required review or unresolved objection]
RISKS / OPEN QUESTIONS: [details]
FOLLOW-UP OWNER: [name, role]
REVIEW EXIT CRITERIA: [objective criteria for resubmission]
EXPLICIT STATEMENT: No approval is granted by this response.
```

### 4.4 Reviewer-only conclusion

```text
DECISION: D__
REVIEWER: [full name, role]
REVIEW DOMAIN: [Security / DBA / Infrastructure / SRE / Integration / other]
CONCLUSION: APPROVED / REJECTED / NEEDS-REVISION
TIMESTAMP (UTC): [YYYY-MM-DDThh:mm:ssZ]
SCOPE / ENVIRONMENT / REVISION: [exact values]
EVIDENCE REVIEWED: [links/refs and provenance]
FINDINGS: [specific conclusion]
CONDITIONS / GAPS: [details]
REVIEWER AUTHORITY: [basis for required review]
```

A reviewer-only conclusion does not replace the accountable owner's decision. A reviewer objection or missing mandatory review prevents the decision from being treated as fully approved.

## 5. Cross-cutting evidence acceptance checklist

Evidence is admissible for decision review only when it includes, as applicable:
- identifiable source and durable link/reference;
- environment and deployed/source revision;
- capture/response timestamp in UTC;
- evidence owner/operator and collection method;
- sanitized content with secrets and customer data removed;
- independent reviewer and explicit conclusion;
- limitations, uncertainty and revalidation trigger;
- consistency with the exact decision scope.

Repository code and schema evidence establishes only what is present in the inspected repository revision. It does not prove live database topology, live catalog state, deployed worker presence/absence, external/manual writers, current secrets/roles, provider guarantees or production configuration.

## 6. Dependency graph and mandatory approval order

The following is a governance sequence, not authorization to implement. Cross-cutting reviewer work may be prepared in parallel, but dependent decisions must not be accepted as complete before their prerequisites.

| Order | Decision | Required predecessor(s) | Gate before moving forward |
|---|---|---|---|
| 1 | D1 — Auth/session authority | None | Product/System decision plus Security, W-3 Auth and TC Runtime conclusions |
| 2 | D2 — TC principal schema | D1 | Selected schema and complete DBA/Security/auth dependency review |
| 3 | D3 — Identity bridge | D1, D2 | Source-ID guarantees, mapping lifecycle and Security/DBA/Privacy conclusions |
| 4 | D4 — Physical topology | Evidence work may start immediately; required before topology-dependent D5/D6 acceptance | Per-environment Infrastructure + DBA evidence and Security conclusion |
| 5 | D5 — Canonical authority matrix | D1, D3, D4 | Signed property-level matrix and domain-owner/Security/DBA review |
| 6 | D6 — Version/fencing contract | D4, D5 | W-3/TC contract, DBA lock/isolation review, Security revocation SLA |
| 7 | D7 — Outbox compatibility | D5, D6 | Live schema and deployed writer/reader/worker inventory; DBA/SRE acceptance |
| 8 | D8 — Provider idempotency | D7 | Provider-specific written guarantees and domain/Security/Operations approval |
| 9 | D9 — Worker operating model | D7, D8 | Deployment inventory, named SRE/on-call and rollback/replay authority |
| 10 | D10 — Implementation authorization | D1–D9 plus applicable R1–R4 closure gates | Separate explicit written authorization with complete bounded scope |

D4 evidence collection may run in parallel with D1–D3, but D5/D6 must not rely on an unverified topology. D10 is always last. A rejected or needs-revision decision returns to its owner for a revised proposal; it does not silently inherit the recommendation.

## 7. R5 register update protocol

**R5 is the authoritative response register. This R6 package does not alter it.**

Update R5 only when all of the following are true:
1. The response is attributable to the accountable owner and tied to a specific D1–D10 ID.
2. The owner selected exactly one of APPROVED, REJECTED or NEEDS-REVISION and supplied the exact decision text.
3. Response timestamp, scope, environment and revision are recorded; unknown values are explicitly marked unknown, not inferred.
4. All mandatory reviewer conclusions and required evidence are linked, or the register explicitly records the outstanding gate and retains PENDING.
5. Conditions and accepted risks are preserved verbatim or faithfully summarized with source references.
6. A new append-only history entry records prior state, new state, source response, evidence, reviewer conclusions, editor and UTC recording time. Never overwrite H-0001 or erase earlier states.

**Status rules**
- No attributable owner response: remain PENDING.
- Owner has responded but mandatory evidence/reviewer conclusions are incomplete or conflicting: remain PENDING and record the outstanding intake gap in the history/notes; do not claim approval.
- Owner explicitly selects NEEDS-REVISION: record NEEDS-REVISION with exact requested changes and exit criteria.
- Owner explicitly selects REJECTED: record REJECTED with rationale; this does not approve an alternative.
- APPROVED may be recorded only after the owner decision and all mandatory reviewer/evidence gates are satisfied. Conditional approval remains blocked until its conditions are evidenced.
- General approval of R6, R5, R4, a meeting, or a workstream is not a D1–D10 decision.
- Never fabricate a person, timestamp, approval, evidence artifact, reviewer conclusion or deadline.

At the time this package is prepared, no new attributable owner response is evidenced in the reviewed repository inputs. Therefore **R5 remains unchanged: D1–D10 = 10 PENDING, 0 APPROVED, 0 REJECTED, 0 NEEDS-REVISION**.

## 8. Outstanding coordination actions

These are requests for governance coordination, not claims that contact has occurred:
- Product/System governance: assign named accountable owners for D1, D5 and D10 and identify the approved response channel.
- W-3 Identity/Auth and Control Plane: assign named owners for D1, D3 and D6.
- TC schema/runtime: assign named owners for D2, D6 and D7.
- Infrastructure and DBA: assign evidence owners for D4 and the live catalog/topology evidence needed by D2/D6/D7/D9.
- Security: name reviewers for D1–D7 and D9–D10, with explicit scope of review.
- Integration/provider and domain teams: enumerate providers in scope and assign one response per provider for D8.
- SRE/Operations and Release: name operational and rollback authorities for D9/D10.
- Governance coordinator: track delivery, acknowledgement, response provenance and append-only R5 updates.

No deadline is assigned because no owner-approved schedule or named coordinator was present in the reviewed evidence. Governance may add one only through an attributable coordination decision.

## 9. Current disposition and change boundary

- D1–D10: **10 PENDING**; no attributable owner decisions are recorded by this package.
- R1–R4: **OPEN / BLOCKER**; no blocker is closed or downgraded.
- Physical W-3/TC database topology: **UNVERIFIED**.
- AUDIT-008 / AUDIT-009: **OPEN**.
- Customer-data admission: **NO-GO**.
- S2-01B implementation: **NOT AUTHORIZED**; D10 is a request for a future separate authorization, not authorization itself.
- Owner requests: **prepared, not represented as sent**; named owners and communication channels remain to be assigned.

**Change boundary:** documentation only, on existing `Coordination` branch. This package does not authorize or perform source code, schema, DDL, migration, test, CI/workflow, runtime, deployment, database, live infrastructure, worker, replay, production or customer-data changes. No branch or pull request is created. `main`, all CORE branches and Issue #174 remain untouched and out of scope.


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
