# W-4 route-specific technical project: AI product-block read boundary

**Status:** DESIGN ONLY — not implemented, not connected to Transaction Manager (TM), not approved for runtime admission.  
**Assessment branch:** `saas/w4-product-foundation`  
**Candidate:** existing `GET /api/saas/product-blocks/ai` branch in `web/app/api/saas/product-blocks/[block]/route.ts`  
**Design principle:** isolate and harden a read-only contract; do not route this operation through TM unless a separate architecture decision proves a transactional requirement.

## 1. Decision

The AI product-block GET is the narrowest candidate for a route-specific design exercise because its `ai` branch performs three SELECT queries and returns assistant, knowledge-source and assistant-version data. It is **not currently eligible for TM integration**.

The current handler is a dynamic multi-block route whose file also contains POST/PATCH mutation paths for AI, onboarding, support and commercial operations. The proposed work is therefore limited to the GET `block=ai` read contract. No shared handler refactor, write action, route flag, TM adapter or runtime behavior change is authorized by this document.

**Architecture decision for this design:** keep this read path outside TM. A read-only query has no demonstrated transaction/idempotency/outbox requirement; TM integration would add operational coupling without a proven consistency benefit. Reconsider only if a concrete business invariant requires a durable transactional boundary.

## 2. Repository evidence and current behavior

Source: `web/app/api/saas/product-blocks/[block]/route.ts`.

- `GET` calls `guardTenantApi(req)`, then `getBlock(block, searchParams)`.
- `getBlock("ai")` requires `workspaceContext()` with Tenant, user, Workspace and Tenant role; it requires a PostgreSQL-backed store.
- It executes three parallel SELECTs:
  1. `saas_assistants`: tenant-wide list, ordered by creation time, limit 200.
  2. `saas_knowledge_sources`: Tenant-scoped; Tenant Admin sees all; member visibility is filtered by allowed user and active assistant rules; limit 200.
  3. `saas_assistant_versions`: tenant-wide list, ordered by assistant/version, limit 1000.
- The response shape is `{ assistants, knowledgeSources, assistantVersions }`.
- Assistant-version selection currently includes `system_instruction`, `task_rules`, `knowledge_source_ids`, `crm_permissions`, `assistant_limits` and creator metadata.
- All three SELECTs include a `tenant_id=$1` predicate. The handler does not use the current Workspace ID in these queries.
- The current implementation is direct PostgreSQL access through `getServerStore().driver`; it does not call TM.
- The same dynamic route exposes POST/PATCH handlers and substantial mutation logic. Those operations are explicitly outside this design.

These facts establish the current code path only. They do not prove that database constraints, RLS, production identity mappings or environment runtime roles are correct.

## 3. Proposed bounded contract (design target only)

### Request

- Method/path: `GET /api/saas/product-blocks/ai`
- Authentication: existing verified session and `guardTenantApi` boundary.
- Scope: derive Tenant, user, Workspace and role exclusively from the server-resolved context. Ignore/reject client-supplied Tenant/Workspace identifiers; do not introduce a query override for either scope.
- Query parameters: none for the initial bounded contract. Pagination/version filtering is a later additive change requiring contract review.

### Response

Keep the existing top-level keys for backward compatibility:
- `assistants`
- `knowledgeSources`
- `assistantVersions`

Before implementation, define explicit response DTOs and field allowlists. In particular:
- Assistant list: stable identifier, code, display name, status, current version and timestamps only.
- Knowledge source list: stable identifier, source kind, display name, status, version and sync timestamp only.
- Assistant version list: identifier, assistant identifier, version, model mode, provider/model display metadata, non-secret task-rule summary, allowed source references, limits summary and timestamps only.
- Do **not** expose raw `system_instruction`, provider credentials, access tokens, secret references, raw connector configuration, private source content, or unreviewed internal metadata from this listing contract.
- If an existing consumer relies on any field proposed for exclusion, do not silently remove it. First inventory consumers, introduce a versioned/additive response contract or a separately named safe projection, and coordinate UI/API migration.

This design target intentionally tightens disclosure. It is not a claim that the current response already satisfies the allowlist.

## 4. Authorization and data-isolation requirements

1. Re-resolve the authenticated actor and active Tenant membership server-side on every request.
2. Enforce Tenant status and membership generation/epoch validity through the existing authorization boundary; stale or missing context fails closed.
3. Preserve the current distinction between Tenant Admin and member visibility for knowledge sources.
4. Verify whether assistant records and assistant versions are Tenant-wide by product policy. If Workspace isolation is required, add an approved Workspace ownership/membership relation and filter through it; do not infer scope from a client parameter.
5. For every returned knowledge source, verify both Tenant ownership and user/assistant visibility. A hidden or inactive assistant must not widen source visibility.
6. Apply Tenant predicates to every query and verify RLS independently; application predicates are not a substitute for RLS.
7. Do not rely on email, display name, slug, UUID shape or legacy ID coincidence to establish identity.
8. Return uniform not-found/forbidden behavior where revealing cross-Tenant object existence would leak information.

## 5. Query and operational design

- Retain bounded result sizes; replace fixed unpaged lists with explicit, stable cursor pagination only through a separately reviewed additive contract.
- Add deterministic secondary ordering (for example, identifier) to avoid unstable page boundaries.
- Avoid N+1 queries; keep the bounded query count explicit and measured.
- Select only fields required by the DTO. Do not fetch a sensitive column and rely on response serialization to hide it.
- Use parameterized SQL exclusively.
- Set request-level timeout and database statement timeout consistent with platform policy; cancellation must propagate to the database driver.
- Consider a single consistent read snapshot only if consumers require cross-list consistency. If so, document the isolation level and performance cost; do not introduce a write transaction or TM dependency merely for convenience.
- Do not cache across Tenant or user boundaries. Any future cache key must include the resolved Tenant and applicable visibility scope, with explicit invalidation semantics.
- Do not emit raw SQL values, prompts, instructions, source content or personal identifiers in logs.

## 6. Threat model and negative acceptance cases

The future implementation must demonstrate, at minimum:

| Threat / case | Required result |
|---|---|
| Missing or expired session | 401 / existing authentication denial; no query |
| No active Tenant context | fail closed; no query |
| Stale Tenant membership/generation | deny; no query |
| User requests another Tenant through URL/body/header | scope remains server-derived; no cross-Tenant rows |
| Member requests a source not allowed for that user | source absent; no existence leak |
| Source references inactive/foreign assistant | source absent |
| Tenant A and Tenant B use same logical source labels | no cross-Tenant disclosure |
| Assistant version contains private instruction or secret-like metadata | excluded from bounded DTO |
| Unsupported block or malformed parameter | deterministic 4xx; no mutation |
| PostgreSQL runtime unavailable | fail closed; no fallback to legacy store |
| Large Tenant dataset | bounded response and stable pagination; no unbounded scan |
| Query timeout / connection failure | safe 5xx; no partial success represented as complete |

Also verify query-plan/index behavior at representative synthetic cardinalities and inspect RLS under the non-privileged runtime role. These are future acceptance tasks, not results claimed here.

## 7. Contract-first implementation sequence (not authorized yet)

1. Search all consumers of `/api/saas/product-blocks/ai` and record exact fields read by each consumer.
2. Confirm the intended Tenant-wide versus Workspace-scoped ownership model with Product and Platform owners.
3. Define additive response DTOs and tests before changing the handler.
4. Add query-level projections and scope predicates; do not modify POST/PATCH behavior.
5. Add route tests for authentication, role visibility, cross-Tenant isolation, stale generations, field redaction, pagination and PostgreSQL failure.
6. Run unit and PostgreSQL 16/17 integration acceptance on the exact candidate SHA.
7. Obtain Security and Product/Platform contract review; update consumer coordination records.
8. Keep the route disabled from TM integration. No TM adapter or gate bypass is part of this plan.

If the response contract changes, the implementation PR must include:
`[ДЛЯ РОЛИ UI]: изменён контракт GET /api/saas/product-blocks/ai в ветке saas/w4-product-foundation, после её слияния в main потребуется адаптация.`

## 8. Explicit non-goals and non-authorization

This design does not authorize:
- connecting any route or method to TM;
- modifying GET, POST or PATCH handlers;
- enabling a runtime flag, shadow/canary traffic or cutover;
- provisioning TC target rows, runtime role, DSN or TAC key;
- importing Tenant/Workspace identities or approving role mappings;
- staging/production access, DDL, migrations or deployment;
- live AI execution, billing, payments, settlement or OFQ-1 operations;
- PR merge or marking PR #127 ready.

**Decision:** DESIGN CANDIDATE ONLY. Current runtime remains unchanged; external identity and environment gates remain HOLD.
