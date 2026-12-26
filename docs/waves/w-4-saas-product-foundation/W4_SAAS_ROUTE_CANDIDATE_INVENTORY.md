# W-4 SaaS route candidate inventory

**Assessment date:** 2026-12-25  
**Assessed branch / HEAD:** `saas/w4-product-foundation` / `163fb016f56f56719180528301b0de54e792a392`  
**Decision:** INVENTORY ONLY — no route selected, approved, enabled, or connected to Transaction Manager.  
**Scope:** Static repository review of API handlers and their current authorization / mutation boundaries. No environment access or customer data used.

## 1. Decision summary

No route is presently eligible for TM pilot admission. The repository has several SaaS-aware endpoints, but their existing contracts either perform control-plane operations, have broad mixed read/write behavior, depend on legacy store abstractions, or lack demonstrated TM idempotency/outbox/recovery semantics. The route-integration gate is present, but static evidence does not establish that any route invokes TM or satisfies all nine admission gates.

The least-risk design-review candidate is the read path `GET /api/saas/product-blocks/ai` (implemented by the dynamic product-block handler). It is **not approved for pilot**: it is only a possible candidate for a future, narrowly scoped read-only contract review. It currently queries SaaS tables directly through the PostgreSQL driver and does not demonstrate a TM transaction boundary. A direct read path may not need TM at all; the business and architecture owners must decide whether TM integration is appropriate before any implementation.

## 2. Candidate register

| Candidate | Current boundary observed | Main concern | Inventory decision |
|---|---|---|---|
| `GET /api/saas/product-blocks/ai` | `guardTenantApi`; requires tenant/workspace context; PostgreSQL reads include `tenant_id=$1`; knowledge-source visibility additionally filters user/assistant access | Dynamic multi-block handler; direct SQL read path; no TM call, idempotency or TM contract evidence | DEFER — design review only |
| `GET /api/workspaces` | Session guard; durable workspace listing via active Tenant membership and approved Tenant↔Workspace mapping | Control-plane discovery endpoint, not a tenant business transaction; no TM boundary | REJECT as TM pilot |
| `POST /api/workspaces` | Tenant Admin guard; derives Tenant from server context; calls `provisionTenantWorkspace` | Workspace provisioning is explicitly excluded from first pilot; creates mapping/membership/audit state | REJECT — excluded operation |
| `POST /api/tenants/register` | Verified session; creates pending Tenant and first Tenant Admin membership | Enrollment/control-plane mutation; Platform approval follows | REJECT — excluded operation |
| `POST /api/platform/tenants/[tenantId]/activate` | Strict Platform Operator guard; activates pending Tenant | Privileged Tenant activation; explicit pilot exclusion | REJECT — excluded operation |
| `POST /api/workspaces/switch` | Session guard; durable Tenant resolver checks membership; updates session Workspace | Changes session scope globally; uses auth secrets persistence; not a business transaction | REJECT as TM pilot |
| `GET /api/v1/leads`, `GET /api/v1/tasks` | `withV1` → API key owner → explicit non-default Workspace → durable Tenant context → Workspace role; handler reads store collections | `guardV1` also updates last-used metadata and writes audit; handler uses generic store APIs; TM/idempotency/outbox behavior not established | DEFER — not a pure read-only path |
| `POST /api/v1/leads`, `POST /api/v1/tasks` | Same API-key/Tenant boundary; creates records via generic store API | Mutating endpoints; ID allocation based on list scan; no demonstrated TM idempotency/recovery contract | REJECT for first pilot |
| `GET /api/v1/notifications` | API-key and durable Tenant/Workspace resolution; generic store read | Auth/audit metadata writes remain; TM value and tenant-scoped notification semantics need proof | DEFER |
| `/api/saas/product-blocks/[block]` write actions | Tenant guard and Tenant context; per-block SQL uses tenant predicates and several transactions/row locks | One dynamic route combines commercial, onboarding and support actions; broad mutation surface and heterogeneous permissions | REJECT as first pilot |
| Billing/payment, AI settlement, credentials/security administration, critical OFQ-1 routes | Present in API tree | High-impact / regulated / financially consequential operations | REJECT — explicit exclusions |

## 3. Source evidence reviewed

- `web/app/api/tenants/register/route.ts`: pending registration, strict input schema, session guard, first Tenant Admin membership creation; response signals `platform_approval_required`.
- `web/app/api/workspaces/route.ts`: GET uses `listRuntimeTenantWorkspaces`; POST uses Tenant Admin guard and `provisionTenantWorkspace`, deriving Tenant ID from server context rather than request body.
- `web/app/api/workspaces/switch/route.ts`: validates requested Workspace through `resolveRuntimeTenantRequestContext`, then mutates session state.
- `web/app/api/platform/tenants/[tenantId]/activate/route.ts`: strict Platform Operator guard and explicit pending-Tenant activation.
- `web/app/api/saas/product-blocks/[block]/route.ts`: Tenant guard, mandatory PostgreSQL runtime, Tenant-scoped queries; the dynamic handler includes direct SQL reads and multiple write/action branches.
- `web/app/api/v1/leads/route.ts` and `web/app/api/v1/tasks/route.ts`: handlers use `withV1` and generic store list/create APIs.
- `web/app/api/v1/notifications/route.ts`: read handler uses `withV1`.
- `web/lib/server/api-keys.ts`: API key must be explicitly bound to a non-default Workspace; durable Tenant context is re-resolved; rate-limit and audit writes occur; `lastUsedAt` may be updated.
- `web/lib/server/tenant-context-store.ts`: runtime Tenant resolution requires PostgreSQL control-plane store; workspace listing uses active Tenant membership and approved mappings.
- `web/lib/server/saas/route-integration-gate.ts`: all nine independent gates must be true; current function blocks when any gate is false.

## 4. Why no pilot is admitted

A candidate must have evidence for all of the following before selection:
1. Exact business operation and bounded data set approved by Product and Platform owners.
2. Approved Tenant↔Workspace mapping and independent role crosswalk tied to the same sanitized package digest.
3. Exact TC target rows and generation values provisioned only under approved change control.
4. Defined transaction boundary, idempotency key, payload hash, audit/outbox behavior and unknown-COMMIT recovery.
5. Demonstrated cross-Tenant, cross-Workspace, stale-generation and unauthorized-role negative tests.
6. Contract review, consumer impact and rollback/operational ownership.
7. All nine fields in `RouteIntegrationGates` backed by current, environment-matched evidence.

None of the inspected candidates currently has this complete evidence set. Static route review cannot establish real identity mappings, target-row provisioning, TAC provisioning, runtime pool verification or signed owner decisions.

## 5. Next actions

- Keep A-01..A-12 in the primary blocker register unchanged until signed evidence arrives.
- Ask Product/Platform owners to choose the business operation only after reviewing this inventory; do not treat the suggested AI read path as an implicit recommendation to integrate it with TM.
- If a candidate is selected, create a route-specific contract and threat/side-effect assessment before code changes. Contract-first changes must include the exact UI/API consumer notice.
- Keep all routes disabled for TM integration until every admission gate is evidenced.
- Re-run the inventory against the exact candidate commit before any implementation authorization.

## 6. Non-authorization

This inventory does not authorize identity import, TC-W4-001 execution, staging/production access, DDL, migration, deployment, runtime credentials/TAC provisioning, runtime flags, shadow/canary traffic, cutover, live billing/payment/AI settlement, OFQ-1 operations, PR merge, or marking PR #127 ready.

**Current decision remains HOLD.**
