# CORE audit: AI product-block consumers, TC-0201..0205 intake, and route gate

**Date:** 2026-12-26  
**Branch:** `saas/w4-product-foundation`  
**Reviewed head:** `022c7eba6a78dac52385d0e42e6eb2514f2849a0`  
**Role:** CORE — architecture, security, database and system changes  
**Status:** read-only code/documentation audit and route-specific design; no runtime wiring or UI changes.

## 1. `GET /api/saas/product-blocks/ai` — server contract

Implementation: `web/app/api/saas/product-blocks/[block]/route.ts`.

The handler applies `guardTenantApi(req)` before reading the block. The AI GET branch resolves Tenant/user/Workspace context server-side and returns exactly:

```ts
{
  assistants: AssistantRow[];          // up to 200
  knowledgeSources: KnowledgeSourceRow[]; // up to 200
  assistantVersions: AssistantVersionRow[]; // up to 1,000
}
```

Fields selected by the SQL projections:

- `assistants`: `id, code, display_name, status, current_version, created_at, updated_at`.
- `knowledgeSources`: `id, source_kind, display_name, status, version, last_synced_at, created_at`.
- `assistantVersions`: `assistant_id, version, model_mode, manual_provider, manual_model, system_instruction, task_rules, knowledge_source_ids, crm_permissions, assistant_limits, created_by, created_at`.

Authorization projection:
- Assistant list is Tenant-wide for Tenant Admin; a member sees active assistants plus assistants they own.
- Knowledge source visibility for non-admins is restricted to active sources, optional allowed-user membership, and sources whose allowed assistants include an active assistant in the same Tenant.
- Version history is owner-only for a non-admin; Tenant Admin sees Tenant versions.
- No client-supplied Tenant/user identity participates in these SQL filters; context comes from the guarded Workspace request.

Errors are produced through the shared `errorResponse` path. Missing Tenant context or PostgreSQL/session-lock-capable store fails closed. The route also exposes POST and PATCH operations on the same dynamic endpoint; their request/response contracts are separate from this GET projection.

## 2. Consumer audit result

The page entry points for AI agents resolve to `AgentsView` and `AgentDetailView`; these use the existing typed API hooks (`useAgents`, `useChannels`, `useFunnels`, `useUpdateAgent`) and the existing REST/local adapters. The inspected API hook and adapter files expose the legacy `reference.knowledgeSources()` surface, not this product-block endpoint.

A repository-wide code-search for the literal route and response keys did not return indexed matches. The product-block route is a dynamic route (`[block]`), so the route literal may not appear in callers. From the inspected UI entry points and API hook/adapter surface, **no confirmed direct UI caller of `GET /api/saas/product-blocks/ai` was found**. This is recorded as “consumer not evidenced”, not proof that no indirect or dynamically assembled caller exists.

Required follow-up before relying on this response as a UI contract:
1. Search the complete checked-out branch for `/api/saas/product-blocks/`, `product-blocks`, and dynamic URL builders (including test and non-UI packages).
2. If a consumer is found, record its exact field reads and null/optional assumptions.
3. Keep the three top-level arrays additive and preserve selected columns until consumers are explicitly migrated.
4. Treat the response as row arrays, not as a normalized DTO with guaranteed non-null values; database nullability and JSON serialization remain observable.

No response field was renamed or removed. No endpoint or UI code was changed. No UI handoff is currently required.

## 3. TC-0201..TC-0205 package validation matrix

Canonical package: `aiws.tc-data-package@1.0.0`, under `infra/txcore/contracts/tc0201_0205_v1/`. The contract separates structural validation from human approval and migration authorization.

| Package part | Structural checks | Owner/evidence checks | Hard-stop conditions |
|---|---|---|---|
| Manifest | contract ID/version, mode, source snapshot, generation epoch, declared file set and digest/revision consistency | Data Owner/source authority and exact snapshot confirmation | wrong contract/version, undeclared/extra files, incomplete package, digest mismatch |
| TC-0201 Tenants | exact headers/types/status/UUID/epoch; unique source and target identity | approved Tenant source→target mapping, named approver and evidence reference | inferred Tenant identity, duplicate/conflicting target, missing approval, stale/invalid epoch |
| TC-0202 Workspaces | exact headers/types; parent Tenant reference; unique Workspace identity; epoch | explicit Workspace→Tenant parent evidence and approval | cross-Tenant/ambiguous parent, unapproved Tenant parent, default/system Workspace |
| TC-0203 Users | exact headers/types; unique user identity; privacy/sanitization constraints | identity-provider/source reference and explicit target user approval | email/login-based merge, duplicate/conflicting identity, credentials or prohibited PII/secrets |
| TC-0204 Memberships | scope enum, role enum, referenced user/scope existence, uniqueness, status and generation epoch | independent Platform/Tenant/Workspace grant approval; role mapping evidence per scope | inherited/elevated role, missing parent scope, unknown role, stale epoch, unapproved grant |
| TC-0205 Relationship reviews | schema, stable review ID, relationship references, reason codes and status | human decision/evidence for each ambiguous/conflicting relationship | unresolved ambiguity/conflict affecting effective mapping; validator must not choose a winner |
| Optional OAD-03 pair | both plan catalog and subscription seed present together; exact headers and manifest declaration | separate commercial/Product Owner approval | one file without the other; assumed free plan, inferred subscription, missing OAD-03 approval |

Validator outcome `PASS` means structural admissibility only. It does not attest that a source identity is the correct person, that a mapping is authorized, or that migration is approved.

### Intake state at this review

- Canonical schema, headers, templates, validator, greenfield validator, and intake runbook are present in the branch.
- The runbook says no real sanitized export has been received or validated.
- No owner-approved real Tenant→TC Tenant mapping, Workspace crosswalk, user/membership crosswalk, or signed package digest was available in the reviewed materials.
- Therefore the package is **NOT READY for real mapping activation**. The next valid state is receipt through the approved restricted channel, quarantine, structural validation, owner review, immutable approved revision, and digest-bound Data Owner + Platform Owner sign-off.
- Real customer exports must not be committed to Git, attached to PRs, or placed in CI artifacts.

## 4. Narrow SaaS route admission design (not implementation)

### Current boundary

The route integration gate and W-3 identity bridge state that:
- W-3.1 session authentication and Tenant/Workspace membership checks remain authoritative first.
- TC uses a separate pool and independently requires TC user, Tenant, and scope memberships under RLS.
- Request-body identity and role are never trusted.
- No current SaaS API route calls `executeServerCommand`.
- The Transaction Manager adapter is gated; no route cutover is approved.

### Candidate selection

Do not nominate `GET /api/saas/product-blocks/ai` as a first mutating pilot merely because it is a bounded GET. Its response is a compound read over assistants, knowledge sources, and version history with role-dependent projections and several underlying table families. A route-specific TC read model and complete RLS/identity mapping would have to be established first.

The safer next action is to complete the consumer inventory and identify a truly narrow read-only route with a fully represented TC read set. No candidate can be approved until the real Tenant/Workspace/User/membership mappings and target rows are owner-approved.

### Admission sequence for any future candidate

1. Existing W-3.1 authentication and guard run first.
2. Resolve Tenant, Workspace, actor and exact scoped role from trusted server state; reject `default`, pending, suspended, ambiguous, stale or unmapped context.
3. Verify strict UUID compatibility and owner-approved W-3→TC crosswalk.
4. Re-resolve the same identity context server-side for the TC call; never accept request-supplied identity.
5. Call TC through the separate least-privilege pool only when runtime/schema/role/RLS/fencing gates are healthy.
6. TC independently verifies user + Tenant membership + Workspace membership and generation epochs under RLS.
7. Missing mapping, row, key, schema, runtime or membership denies; no legacy fallback after TC admission begins.
8. Preserve route response compatibility; change types/contracts first if a response or authorization semantic must change.
9. Add route-specific negative tests for cross-Tenant access, stale epochs, missing membership, unavailable TC, ambiguous commit where applicable, and idempotent retry for mutations.
10. Require a separately approved rollout and rollback plan for the named environment.

### Explicit blockers (still open)

- Approved commercial Tenant UUID → canonical TC Tenant UUID map.
- Approved Workspace, User and independent scoped membership crosswalks.
- OAD-05 service identity for tenant-level worker/system operations; no spoofed Workspace/user context.
- Dedicated runtime identity/configuration and key lifecycle.
- TC-W4-001 shared-environment migration plan, grants/RLS review and separately approved execution.
- Complete route-specific TC read/write contract and acceptance.
- For entitlement projection specifically: source heartbeat authority, emergency-deny signer/transport, immutable plan-change semantics and production-grade integration remain separate blockers.

No route was wired to Transaction Manager. No migration, DDL, runtime credentials, deployment, staging/production action, provider call, billing or payment action was performed.

## 5. UI and merge assessment

**UI work required by this CORE block: none identified.** The audit did not change UI/API contracts, component behavior, styling, or accessibility behavior. No UI handoff comment is needed at this point.

This is not a merge recommendation. PR #127 remains Draft and unmerged by instruction. The absence of a UI handoff does not close the independent data-owner, Tenant mapping, OAD-05, migration, runtime, and route-admission gates. Those are the reasons not to treat this CORE work as authorization for production enablement or an automatic merge.

## 6. Next evidence needed

- Full-branch consumer search result from a complete checkout (including dynamic URL builders and tests).
- Restricted sanitized TC-0201..0205 package and exact digest.
- Data Owner + Platform Owner approval evidence for each effective identity and membership mapping.
- Explicit OAD-05 decision and approved worker identity model.
- Route candidate inventory with exact read/write set and compatibility contract.
- Separately reviewed TC-W4-001 migration/rollback/privilege package before any shared-environment operation.
