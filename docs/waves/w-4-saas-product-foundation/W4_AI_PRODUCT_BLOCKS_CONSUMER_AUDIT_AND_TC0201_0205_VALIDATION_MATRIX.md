# W-4 AI product-block route consumer audit and TC-0201..TC-0205 validation matrix

**Assessment ref:** `227bbac7770365c8946f9132b369fa453116ea03`  
**Status:** repository consumer review recorded; real data package NOT RECEIVED.  
**Scope:** read-only source inspection and preparation of the offline intake/review matrix. No runtime, DB, migration, TM or identity changes.

## 1. Consumer audit — `GET /api/saas/product-blocks/ai`

### 1.1 Route behavior confirmed at the assessment ref

Source: `web/app/api/saas/product-blocks/[block]/route.ts`.

The `GET` handler passes through `guardTenantApi(req)`, then the `ai` branch resolves `workspaceContext()` and directly queries PostgreSQL. It returns three top-level arrays:

| Response key | Source table | Selected fields |
|---|---|---|
| `assistants` | `saas_assistants` | `id, code, display_name, status, current_version, created_at, updated_at` |
| `knowledgeSources` | `saas_knowledge_sources` | `id, source_kind, display_name, status, version, last_synced_at, created_at` |
| `assistantVersions` | `saas_assistant_versions` | `assistant_id, version, model_mode, manual_provider, manual_model, system_instruction, task_rules, knowledge_source_ids, crm_permissions, assistant_limits, created_by, created_at` |

All three queries constrain `tenant_id=$1`. The current branch does not constrain these reads by `workspace_id`. The knowledge-source query has additional Tenant Admin/member visibility conditions. The version query includes raw `system_instruction` and internal configuration fields; treat these as sensitive until consumer necessity and authorization are proven.

### 1.2 Consumer search results

Reviewed the route and the relevant UI/API layers at the assessment ref:

- `web/components/agents/agents-view.tsx`
- `web/components/agents/agent-detail-view.tsx`
- `web/components/agents/agent-knowledge-card.tsx`
- `web/components/agents/agent-instruction-card.tsx`
- `web/components/agents/agent-wizard.tsx`
- `web/components/agents/agent-card.tsx`
- `web/components/system/settings-view.tsx`
- `web/lib/api/hooks.ts`
- `web/lib/api/rest-adapter.ts`
- `web/lib/api/local-adapter.ts`
- `web/lib/api/types.ts`
- `web/tests/api-routes.test.ts`
- `web/tests/api.test.ts`
- `web/tests/saas-product-blocks-contract.test.ts`

**Finding:** no caller of `GET /api/saas/product-blocks/ai` or consumer of its three response keys was identified in the reviewed UI/API consumer layer. No use of `assistantVersions` was found in the reviewed consumer files.

There is an existing similarly named but separate legacy flow:
- `useKnowledgeSources()` in `web/lib/api/hooks.ts` calls `getApi().reference.knowledgeSources()`.
- `web/lib/api/rest-adapter.ts` maps that call to `GET /api/reference/knowledge-sources`, not the SaaS product-block route.
- `AgentKnowledgeCard` consumes the legacy `KnowledgeSource[]` shape (`name`, `id`, etc.) and updates legacy agent collection data via `useUpdateAgent`.
- `web/lib/api/types.ts` declares `reference.knowledgeSources(): Promise<KnowledgeSource[]>`.

Therefore, the legacy knowledge-source consumer is **not evidence** that the SaaS route's `knowledgeSources` payload is consumed. The contracts and data sources must not be conflated.

### 1.3 Compatibility conclusion and implementation hold

At this assessment ref, no in-repository consumer dependency on the SaaS GET response has been established. This is a bounded repository inspection, not proof about external clients, unindexed generated code, deployed consumers or out-of-repository integrations.

Before changing the response:
1. Search deployment/configuration and integration inventories for external callers and record owner attestations.
2. Confirm whether any consumer is expected to be introduced by the UI workstream; coordinate with UI role.
3. Preserve the existing route response until consumer evidence and an additive migration strategy are reviewed.
4. Do not remove `system_instruction` or any other existing field in-place on the strength of this audit alone.
5. Prefer a separately named safe projection or additive versioned contract, with explicit DTO types and tests, if a redacted response is required.

**Security finding:** the current `assistantVersions` SELECT returns `system_instruction` and other internal configuration. This is a data-minimization review item; it is not an assertion that the route is currently exploitable. The existing Tenant guard, member visibility and Tenant predicates must be tested separately, including RLS under the intended runtime role.

**Decision:** consumer compatibility is UNPROVEN; no contract change or TM integration is authorized. The design-only decision to keep this read route outside TM remains unchanged.

## 2. TC-0201..TC-0205 intake validation matrix

The canonical contract is `aiws.tc-data-package@1.0.0`, Option C, under `infra/txcore/contracts/tc0201_0205_v1/`. The matrix below is ready for the Data Owner package. It does not report a real package as received or validated.

### 2.1 Package-level intake gates

| Check ID | Input / evidence | Exact validation | Pass condition | Failure disposition |
|---|---|---|---|---|
| PKG-01 | Transfer record | Approved secure channel, sender, UTC receipt time, archive name/size | Restricted intake record complete | QUARANTINED |
| PKG-02 | Original archive + sender digest | Independently calculate SHA-256; compare if sender digest supplied | Digest match; immutable original retained | QUARANTINED |
| PKG-03 | Archive listing | Reject absolute paths, traversal, symlinks, executable content, nested archives, duplicates and undeclared files | Only declared contract files present | QUARANTINED |
| PKG-04 | Sanitization evidence | Review for passwords/hashes, TOTP/recovery, cookies, API/TAC/private keys, payment credentials and unapproved direct identifiers | Credential-free, purpose-limited sanitized export | QUARANTINED |
| PKG-05 | `package.v1.json` | Contract ID/version, exact hierarchy and TC-0201..0205 file map; metadata fields and timezone-aware timestamp; non-negative platform epoch; `sanitized=true`, `contains_credentials=false` | Exact v1 manifest | STRUCTURAL_VALIDATION_FAIL |
| PKG-06 | File inventory | All five core files present with exact names; optional commercial files supplied and declared as a pair only | No missing, renamed or undeclared files | STRUCTURAL_VALIDATION_FAIL |
| PKG-07 | Encoding / format | UTF-8; CSV comma delimiter, quote escaping, LF; exact header order; JSON valid UTF-8 | Canonical format | STRUCTURAL_VALIDATION_FAIL |
| PKG-08 | Validator execution | Run `python infra/txcore/contracts/tc0201_0205_v1/validate.py <restricted-working-copy>` from reviewed branch; record commit, Python version, command, timestamps, exit code and sanitized output | Exit 0 = structural pass only | STRUCTURAL_VALIDATION_FAIL |
| PKG-09 | Evidence integrity | Bind all owner decisions to final package SHA-256; any byte change triggers new validation and approvals | Same immutable digest throughout review | OWNER_REVIEW_PENDING |

### 2.2 File-specific checks

| File / record | Structural checks | Human / cross-file checks | Approval rule |
|---|---|---|---|
| **TC-0201** `tc0201_tenants.v1.csv` | Exact 10-column header; unique non-empty `source_tenant_ref` and `tenant_id`; canonical UUID; non-negative canonical `generation_epoch`; allowed status; non-empty slug/name; review enum | Confirm authoritative source Tenant, target UUID, active status, Tenant owner, generation epoch and source evidence; no UUID/name/slug inference | Only active `APPROVED` row with `evidence_ref`, `approved_by`, `approval_ref`; blocked by unresolved/rejected TC-0205 source ref |
| **TC-0202** `tc0202_workspaces.v1.csv` | Exact 11-column header; unique source ref and Workspace UUID; Tenant UUID; epoch; allowed status; non-empty slug/name | Prove exact parent Tenant relationship; parent must be an approved Tenant; validate Workspace generation; identify default/system placeholders and duplicates | Only active `APPROVED` row under approved Tenant; default Workspace cannot be approved; TC-0205 blockers apply |
| **TC-0203** `tc0203_users.v1.csv` | Exact 10-column header; unique source ref and user UUID; allowed status; login required; case-insensitive login collision check among approved users | Data Owner proves identity-provider/source-user to target-user link; email/login equality is not identity proof; no merging based on names or email | Only active `APPROVED` row with explicit evidence/approver/reference; TC-0205 blockers apply |
| **TC-0204** `tc0204_memberships.v1.csv` | Exact 12-column header; unique source ref and membership UUID; valid user UUID; scope type and role namespace; status and epoch; no duplicate user/scope grant | Independently verify user, exact scope ID, role, membership status and generation epoch; Platform/Tenant/Workspace roles never inherit or translate automatically | Only active `APPROVED` grant for an approved user and approved scope; exact scope epoch match; TC-0205 blockers apply |
| **TC-0205** `tc0205_relationship_reviews.v1.json` | Top-level array; unique review IDs; allowed relationship types and reason codes; non-empty source refs/reasons; valid status; exact allowed fields | Human review each ambiguous/conflicting/rejected relation; validate evidence refs; determine whether the review blocks an otherwise approved source row | APPROVED requires evidence refs, reviewer, approval ref and timezone-aware reviewed_at; PENDING/REJECTED remain non-effective; default-workspace review cannot be APPROVED |

### 2.3 Exact cross-file and authorization invariants

- Hierarchy is `PLATFORM → TENANT → WORKSPACE`; containment is not role inheritance.
- Every approved Workspace must reference an approved Tenant. No heuristic reassignment.
- Every approved membership must reference an approved User and approved scope.
- PLATFORM membership uses scope ID `platform` and exactly the manifest `platform_generation_epoch`.
- TENANT membership epoch must exactly equal the referenced Tenant `generation_epoch`.
- WORKSPACE membership epoch must exactly equal the referenced Workspace `generation_epoch`.
- Role namespaces are independent:
  - PLATFORM: `platform_admin`, `platform_auditor`, `platform_support`.
  - TENANT: `tenant_owner`, `tenant_admin`, `tenant_member`, `tenant_billing`.
  - WORKSPACE: `workspace_admin`, `workspace_manager`, `workspace_member`, `workspace_viewer`.
- Unknown legacy roles remain quarantined for explicit owner crosswalk; do not map `org_owner`, `org_admin`, `manager`, `viewer` by name similarity.
- Approved records must be active. PENDING_REVIEW and REJECTED are excluded from effective sets.
- Any TC-0205 PENDING_REVIEW or REJECTED item blocks approval of the source references it names.
- Default/system Workspace aliases cannot be approved.
- Validator structural success does not prove identity, authority, legal basis, owner approval, runtime readiness or import authorization.

### 2.4 TC-0205 reason-code triage

| Reason code | Required human decision |
|---|---|
| `MULTIPLE_CANDIDATES` | Identify one authoritative target or reject all; evidence must distinguish candidates |
| `MISSING_SOURCE_EVIDENCE` | Request source evidence; no approval while absent |
| `IDENTITY_COLLISION` | Stop identity merge; resolve via authoritative identity owner |
| `DEFAULT_WORKSPACE` | Keep excluded; never convert to customer Workspace |
| `CROSS_TENANT_CONFLICT` | Resolve ownership with Data Owner and affected Tenant owner |
| `ROLE_AMBIGUITY` | Obtain explicit scope-specific role decision and signed crosswalk |
| `GENERATION_MISMATCH` | Confirm current fence epoch with control-plane owner; never rewrite epoch to pass |
| `MISSING_TARGET` | Confirm target provisioning authority and source-to-target mapping; no synthetic target |
| `OTHER` | Record specific reason, owner, evidence and explicit disposition |

### 2.5 Optional commercial extension — separate approval lane

If supplied, `saas_plan_catalog.v1.csv` and `saas_subscription_seed.v1.csv` must both be present and declared in the manifest. Validate exact headers, unique plan/version, published plan plus owner decision reference, non-empty entitlement JSON with non-negative integer values, approved Tenant, published `free` plan version, unique Tenant seed and timezone-aware subscription period. This lane requires OAD-03 approval and is not part of identity mapping approval. Do not infer a free plan or subscription.

## 3. Processing sequence after package receipt

1. Receive through secure channel; record sender, timestamp, archive size and sender digest.
2. Quarantine immutable original; independently calculate SHA-256; inspect archive entries before extraction.
3. Perform secret/PII minimization review; reject package if unsafe or incomplete.
4. Extract a restricted working copy outside the repository.
5. Run canonical offline validator on the exact branch commit; preserve sanitized output and validator commit SHA.
6. If structural pass, open owner review queue grouped by Tenant, Workspace, User, membership and TC-0205 relationship.
7. Obtain scope-specific signed decisions; leave unresolved rows non-effective.
8. Data Owner publishes a new immutable package revision reflecting approved decisions; never mutate original archive.
9. Recompute digest and rerun validator.
10. Platform Owner and Data Owner sign off on the exact final digest and unresolved-exception report.
11. Only then begin the separate Tenant/Workspace identity and role-crosswalk verification. No DB import or runtime activation follows automatically.

## 4. Intake state and current disposition

Allowed states: `NOT_RECEIVED → QUARANTINED → STRUCTURAL_VALIDATION_FAIL | STRUCTURAL_VALIDATION_PASS → OWNER_REVIEW_PENDING → OWNER_APPROVAL_COMPLETE → READY_FOR_ROUTE_DESIGN_REVIEW`.

Current state: **NOT_RECEIVED**. No actual TC-0201..TC-0205 rows have been received, inspected, validated or approved in this work block. Existing synthetic fixtures and green CI are not a substitute for the real package.

## 5. Boundaries

This audit and matrix do not authorize real data to be pasted into Git/chat/CI, identity import, role activation, TC-W4-001 execution, staging/production access, runtime provisioning, TM route integration, route response changes, deployment, payments, billing mutation, AI settlement, OFQ-1 operations, PR merge or marking PR #127 ready.
