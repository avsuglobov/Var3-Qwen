# W-4 external blocker clearance and controlled SaaS route admission

**Status:** PREPARATION ONLY — no external approval has been received or inferred.  
**Branch:** `saas/w4-product-foundation`  
**PR:** #127 (must remain Draft/open until separately instructed)  
**Applies to:** TC-0201..TC-0205 identity/membership package, TC-W4-001 shared-environment change, and future SaaS route admission.

This is the single coordination record for clearing the remaining W-4 external blockers. It supplements, and does not replace, the detailed procedures:
- `TC0201_0205_SANITIZED_EXPORT_INTAKE_RUNBOOK.md`
- `TC-W4-001_SHARED_ENVIRONMENT_RUNBOOK.md`
- `TM_SAAS_ROUTE_INTEGRATION_GATE.md`
- `W3_TC_IDENTITY_BRIDGE_CONTRACT.md`
- `W3_TC_ROLE_IDENTITY_CROSSWALK.md`

## Route consumer audit and identity package matrix

The repository consumer review for `GET /api/saas/product-blocks/ai` and the file-by-file TC-0201..TC-0205 intake validation matrix are recorded in [W4_AI_PRODUCT_BLOCKS_CONSUMER_AUDIT_AND_TC0201_0205_VALIDATION_MATRIX.md](./W4_AI_PRODUCT_BLOCKS_CONSUMER_AUDIT_AND_TC0201_0205_VALIDATION_MATRIX.md). No caller was identified in the reviewed UI/API layer; the similarly named legacy knowledge-source flow uses `/api/reference/knowledge-sources` and is a separate contract. Real package status remains NOT_RECEIVED.

## Owner distribution pack

The owner-facing request checklist and decision-record format are maintained in [W4_EXTERNAL_APPROVAL_REQUEST_PACK.md](./W4_EXTERNAL_APPROVAL_REQUEST_PACK.md). It is a request template only; A-01..A-12 remain blocked until signed, digest-bound evidence is received.

## 1. Current verified position

| Work item | Repository evidence | External status |
|---|---|---|
| Canonical data contract | `aiws.tc-data-package@1.0.0`, Option C | Contract selected; no real export received |
| Identity bridge | Server re-resolution + strict UUID boundary + synthetic tests | Real identity mappings not approved |
| Role crosswalk | Proposed W-3 → TC matrix | NOT OWNER-APPROVED |
| TC-0201..TC-0205 | Offline validators and synthetic acceptance | Real package / human decisions pending |
| TC-W4-001 | Additive SQL and PG16/PG17 disposable acceptance | Shared-environment change NOT AUTHORIZED |
| TC runtime | Separate pool and fail-closed gate implemented | Shared-environment role/DSN/TAC provisioning pending |
| SaaS routes | Route gate requires every independent gate; no route calls TM today | No pilot route selected or authorized |
| Production | No production operations performed | Explicitly out of scope until separate approvals |

**Important:** a passing validator does not prove identity; UUID syntax does not prove identity; CI does not authorize shared-environment DDL; a route gate in code is not an approval record.

## 2. External approval register — fill only from signed decisions

Do not mark any row complete from an email summary, chat statement, or inferred ownership. Store signed decisions and sensitive evidence in the organization's approved restricted system; record only the immutable reference and digest here.

| ID | Required decision / evidence | Responsible authority | Required artifact | Current status |
|---|---|---|---|---|
| A-01 | Confirm source system, export population, snapshot/as-of time and sanitization method | Data Owner | Restricted export manifest + evidence reference | BLOCKED — not received |
| A-02 | Approve exact TC-0201 Tenant mappings and Tenant generation epochs | Data Owner + Tenant owner | Signed decision bound to package SHA-256 | BLOCKED |
| A-03 | Approve exact TC-0202 Workspace → Tenant relationships and Workspace epochs | Data Owner + Tenant owner | Signed decision bound to package SHA-256 | BLOCKED |
| A-04 | Approve TC-0203 user identity links; no email/name-only matching | Data Owner | Signed decision bound to package SHA-256 | BLOCKED |
| A-05 | Approve every independent TC-0204 Platform/Tenant/Workspace membership and role | Data Owner + relevant scope owner | Signed decision bound to package SHA-256 | BLOCKED |
| A-06 | Resolve every blocking TC-0205 ambiguity/conflict | Data Owner | Reviewed relationship register | BLOCKED |
| A-07 | Approve exact identity/role crosswalk and exceptions | Platform Owner + Data Owner | Versioned signed crosswalk | BLOCKED |
| A-08 | Approve TC-W4-001 SQL artifact and environment-specific change plan | Platform Owner + DBA/change authority + Security reviewer | Signed change ticket bound to SQL SHA-256 | BLOCKED |
| A-09 | Confirm backup, restore test, monitoring, maintenance window and rollback authority | DBA/change authority | Protected operational evidence references | BLOCKED |
| A-10 | Approve dedicated runtime role, connection path and TAC key provisioning | Platform/Security Owner + DBA | Controlled secret-manager and DB provisioning records | BLOCKED |
| A-11 | Select and approve one narrow pilot route and exact target set | Product Owner + Platform Owner + Security | Signed route admission record | BLOCKED |
| A-12 | Authorize rollout stage in a named environment | Change authority | Separate rollout approval | BLOCKED |

A-02 through A-06 must reference the same immutable package digest. Any byte-level package change requires a new digest, revalidation and renewed approvals.

## 3. Sanitized data package intake checklist

The canonical package is `aiws.tc-data-package@1.0.0`. Required files:
- `package.v1.json`
- `tc0201_tenants.v1.csv`
- `tc0202_workspaces.v1.csv`
- `tc0203_users.v1.csv`
- `tc0204_memberships.v1.csv`
- `tc0205_relationship_reviews.v1.json`

Optional commercial files `saas_plan_catalog.v1.csv` and `saas_subscription_seed.v1.csv` must be supplied together and require separate OAD-03 approval. They are not required for identity mapping and must not delay or contaminate the identity package.

Intake record (restricted; never commit customer data):
- Intake ID: `[assigned in restricted system]`
- Data Owner / sender: `[identity]`
- Source system and snapshot reference: `[reference]`
- Sanitization method/version: `[method]`
- Received timestamp (UTC): `[timestamp]`
- Secure transfer channel: `[approved channel]`
- Archive name and byte size: `[metadata]`
- Sender SHA-256: `[digest]`
- Receiver SHA-256: `[digest]`
- Package revision: `[revision]`
- Validator commit SHA / Python version: `[values]`
- Exact validator command and exit code: `[record]`
- Structural result: `QUARANTINED | FAIL | PASS`
- Data Owner decision reference: `[immutable reference]`
- Platform Owner decision reference: `[immutable reference]`
- Final package SHA-256: `[digest]`

Rules:
1. Transfer only through an approved secure channel; no real customer export in Git, chat, PR, issue or CI artifact.
2. Keep the original archive immutable and in restricted quarantine.
3. Reject secrets, credentials, direct identifiers not approved for the purpose, archive traversal, unexpected files or integrity mismatch.
4. Run only the offline canonical validator against a separate working copy.
5. Keep PENDING_REVIEW and REJECTED rows non-effective.
6. No email/login/name matching, UUID-shape matching, role inheritance, inferred parent Tenant or guessed generation epoch.
7. Do not approve default/system Workspaces as customer Workspaces.
8. Structural PASS means ready for human review, not import approval.

## 4. TC-W4-001 environment-specific change plan template

**Execution remains disabled.** Complete one record per environment; approval in one environment never authorizes another.

### Change identity
- Change ticket: `[immutable ticket]`
- Environment: `[exact environment name]`
- Database identity / expected current_database(): `[exact value]`
- PostgreSQL version: `[version]`
- Schema baseline / migration reference: `[version + checksum]`
- TC-W4-001 SQL SHA-256: `[calculate from exact reviewed file]`
- Source branch and commit: `[branch + SHA]`
- Planned window (UTC): `[start/end]`

### Separation of duties
- Requestor: `[person]`
- Data/Platform approver: `[person]`
- Security reviewer: `[person]`
- DBA executor: `[person]`
- Independent backup/restore verifier: `[person]`
- Rollback authority: `[person]`
- Monitoring/incident owner: `[person]`

No single person may both approve and execute the same change. The executor must use the approved migration identity; runtime `app_login` must remain non-superuser, non-BYPASSRLS, and must not own migrations or be a member of the migrator role.

### Preconditions — every item must have evidence
- [ ] Signed approval of the exact TC-W4-001 SQL digest.
- [ ] Baseline TC-0101..TC-0108 checksums verified; immutable TC-0108 unchanged.
- [ ] Read-only preflight completed against the named environment.
- [ ] Existing policy inventory and FORCE RLS state captured.
- [ ] Runtime/migrator role membership and attributes verified.
- [ ] Encrypted backup completed and independently restore-tested.
- [ ] Pre-change policy definitions and generation values captured.
- [ ] Maintenance window, monitoring and incident contact confirmed.
- [ ] Rollback plan reviewed against actual write history and restore point.
- [ ] Explicit authorization to execute in this exact environment.

### Apply and verification evidence
- Apply method / migration runner: `[approved procedure]`
- Executor and timestamp: `[identity/time]`
- Result / transaction reference: `[reference]`
- Post-change policy definitions digest: `[digest]`
- Authorized Tenant fence read + SELECT FOR SHARE: `[evidence]`
- Authorized Workspace fence read + SELECT FOR SHARE: `[evidence]`
- Actual UPDATE denied on both fence tables (42501): `[evidence]`
- Cross-Tenant and cross-Workspace denial: `[evidence]`
- FORCE RLS and privilege review: `[evidence]`
- Unrelated schema/policy drift check: `[evidence]`
- DBA + Security acceptance: `[references]`

### Abort and rollback
Stop before apply if any precondition is absent, any checksum differs, any unexpected policy exists, or database identity is ambiguous. If verification fails after commit, stop dependent traffic and invoke the approved recovery authority. Never disable RLS, blindly drop policies, or use manual SQL as a workaround. Record recovery evidence and repeat positive/negative verification.

## 5. Runtime provisioning gate (no secrets in this repository)

After an approved schema change, the DBA/Security owner must separately arrange:
- Dedicated non-superuser LOGIN role, member of `aiws_app` only as required; no superuser, no BYPASSRLS, no migrator membership, no schema ownership.
- Dedicated connection string for `AIWS_TXCORE_DATABASE_URL` delivered through the approved secret manager.
- TAC key generated and stored through approved key management; matching key metadata row provisioned through a separately approved controlled process.
- Rotation, revocation, expiry, access logging and incident response documented.
- Read-only evidence that the application pool connects as the expected runtime role and that the pool gate passes.

Do not enter DSNs, passwords, TAC key bytes, secret identifiers that reveal credentials, or key files in this document, Git, chat, or CI output. A CI-generated ephemeral test key is not a production key.

## 6. SaaS route admission worksheet

No pilot route is selected in this revision. Route selection requires a repository-backed inventory and signed business scope; do not infer a pilot based on convenience.

For each candidate, complete:
- Route ID / HTTP method / path: `[value]`
- Current route file and exact commit: `[path + SHA]`
- Current W-3 guard and required role: `[evidence]`
- Read/write set and side effects: `[tables/services]`
- TC tables and approved target IDs: `[mapping references]`
- Required independent memberships: `[scope + role]`
- UUID compatibility / mapping evidence: `[references]`
- Request idempotency key and payload hash semantics: `[contract]`
- Audit/outbox event: `[contract]`
- Retry / unknown-COMMIT recovery: `[test references]`
- Cross-Tenant and stale-generation negative tests: `[test references]`
- API contract change and consumer impact: `[contract review]`
- Data classification and impact assessment: `[classification]`
- Business owner and security approver: `[identities]`
- Decision: `REJECT | DEFER | ELIGIBLE_FOR_DESIGN_REVIEW`

### Pilot exclusions
Do not select payment activation, billing mutation, AI consumption settlement, credential/security administration, Tenant activation, Workspace provisioning, or critical OFQ-1 as the first TM pilot. Do not use the legacy shared/default Workspace as a test tenant. Do not route production customer traffic through TM as part of this preparation.

### Route-level hard gates
All nine fields in `RouteIntegrationGates` must be true based on current, reviewable evidence:
1. `approvedTenantWorkspaceMapping`
2. `approvedIdentityRoleCrosswalk`
3. `tcTargetRowsProvisioned`
4. `deploymentTacProvisioned`
5. `migrationChangeApproved`
6. `dedicatedRuntimePoolVerified`
7. `runtimeExplicitlyEnabled`
8. `routeContractReviewed`
9. `routeNegativeTestsPassed`

Missing, stale, unverifiable or environment-mismatched evidence means false. No fallback to legacy writes is allowed. A runtime flag is not an approval and must not be enabled as a test.

### Repository-backed route inventory (2026-12-25)

Static review of the API handlers is recorded in [W4_SAAS_ROUTE_CANDIDATE_INVENTORY.md](./W4_SAAS_ROUTE_CANDIDATE_INVENTORY.md). No candidate is admitted. The narrow design candidate is `GET /api/saas/product-blocks/ai`; its route-specific, read-only technical project is recorded in [W4_AI_PRODUCT_BLOCKS_READ_ROUTE_TECHNICAL_DESIGN.md](./W4_AI_PRODUCT_BLOCKS_READ_ROUTE_TECHNICAL_DESIGN.md). The design explicitly keeps this read path outside TM and requires a field allowlist, consumer inventory and authorization review before any implementation. Control-plane provisioning/activation routes and broad mixed-mutation routes remain excluded. This inventory and design do not satisfy or waive any external gate.

## 7. Admission sequence — ordered, no skipping

1. Receive sanitized package in restricted quarantine.
2. Validate structure offline and record exact commit + digest.
3. Obtain human approval for each Tenant, Workspace, User and independent membership mapping; resolve TC-0205.
4. Obtain Platform Owner sign-off on the exact final package digest and role crosswalk.
5. Complete environment-specific TC-W4-001 change plan; secure separate execution approval.
6. DBA applies the approved additive extension only in the specifically named environment; verify RLS and negative behavior.
7. Provision dedicated runtime role, DSN and TAC key out-of-band; verify without exposing secret values.
8. Complete route inventory and select one low-impact route by signed decision.
9. Implement contract-first route integration on the working branch only; keep disabled by default.
10. Run unit, integration, PG16/PG17, route-negative, idempotency, recovery and security acceptance on the exact candidate SHA.
11. Obtain separate rollout authorization for the named environment and rollout stage.
12. Execute only the authorized stage, with monitoring, rollback authority and stop conditions.

No stage authorizes the next stage automatically.

## 8. Immediate work queue and status

| Sequence | Action | Can be completed in repository now? | Status |
|---|---|---:|---|
| 1 | Publish this consolidated approval and admission register | Yes | PREPARED |
| 2 | Receive real sanitized package | No — Data Owner action | BLOCKED |
| 3 | Run validator on actual package and prepare review report | After receipt | BLOCKED |
| 4 | Obtain signed mapping/role approvals | No — owner decisions | BLOCKED |
| 5 | Complete exact TC-W4-001 change ticket | Template prepared; environment facts/approvals external | BLOCKED |
| 6 | Apply TC-W4-001 to shared environment | No — explicit separate execution authorization required | NOT AUTHORIZED |
| 7 | Provision DSN/TAC key/runtime role | No — controlled environment operation | BLOCKED |
| 8 | Complete route inventory and signed pilot selection | Repository analysis + owner decision | PENDING |
| 9 | Wire one route to TM | Only after all gates and separate implementation authorization | NOT STARTED |
| 10 | Production rollout | Explicitly excluded from this task | NOT AUTHORIZED |

## 9. Stop conditions

Immediately stop and preserve evidence if:
- package digest mismatch, unexpected file, secret or unapproved personal data is found;
- owner decisions conflict or are missing;
- a Tenant/Workspace/user identity cannot be proven from authoritative evidence;
- any legacy role requires heuristic translation;
- SQL digest or database identity differs from the approved change;
- runtime role has elevated privileges or shares the migrator connection;
- TAC key cannot be securely provisioned/verified;
- any cross-Tenant, cross-Workspace, stale-generation or UPDATE-denial test fails;
- route behavior can fall back to legacy mutation after a TC denial;
- rollback, monitoring or incident ownership is unclear.

## 10. Explicit non-authorization

This file is a preparation and coordination artifact only. It does not authorize:
- access to or processing of production/staging data;
- production/staging DDL, migrations, deployment or configuration changes;
- Tenant enrollment, identity import, Workspace provisioning or account credential migration;
- shared-environment TAC key or runtime credential provisioning;
- runtime flag enablement, shadow traffic, canary or route cutover;
- live billing, payment, AI settlement or critical OFQ-1 operations;
- PR merge or marking PR #127 ready.

**Current decision: HOLD — external evidence and owner approvals pending.**
