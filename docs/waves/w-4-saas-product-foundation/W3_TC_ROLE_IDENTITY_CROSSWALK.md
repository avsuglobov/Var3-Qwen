# W-3 → TC role and identity crosswalk

**Status:** proposed review matrix; NOT owner-approved.
Current runtime authorization remains W-3.1. TC independently enforces its memberships and RLS.

## Identity crosswalk

| Subject | W-3 current source | TC target | Rule |
|---|---|---|---|
| Actor/User | Authenticated W-3 session and durable membership rows | app.users.id UUID | UUID-compatible identity is necessary, not sufficient; approved mapping and target row required |
| Tenant | saas_tenants.id UUID and durable Workspace → Tenant mapping | app.tenants.id UUID | Same UUID representation is necessary but not sufficient |
| Workspace | Legacy workspace_id TEXT and approved Tenant mapping | app.workspaces.id UUID | Arbitrary legacy TEXT IDs require explicit mapping |
| Tenant membership | W-3 Tenant membership | app.tenant_memberships | Must be separately seeded and approved |
| Workspace membership | W-3 Workspace membership | app.workspace_memberships | Must be separately seeded and approved |

UUID-shaped text is not proof of identity or authorization. Email, display-name or timestamp equality is never sufficient evidence.

## Role crosswalk — review only

| W-3 scope | W-3 role | TC candidate | Disposition |
|---|---|---|---|
| Tenant | tenant_admin | tenant_admin | Explicit owner approval per membership |
| Tenant | member | manager or viewer | No automatic choice; owner decision required |
| Workspace | admin | admin | Explicit owner approval per membership |
| Workspace | manager | manager | Explicit owner approval per membership |
| Workspace | viewer | viewer | Explicit owner approval per membership |
| Platform | No ordinary Tenant membership equivalent | Platform operator capability | Separate privileged registry; never map from Tenant role |

This matrix does not adopt uploaded example roles org_owner, org_admin, org_member or sys_superadmin as current W-3 facts. Those names require source evidence.

## Mandatory deny / quarantine rules
- Missing or inactive W-3 user, Tenant, Workspace or membership: reject.
- Suspended, revoked, pending or inconsistent membership: do not create an active TC membership.
- Cross-Tenant Workspace relationship: reject.
- Multi-Tenant users retain separate explicit memberships; never collapse by email.
- Workspace role does not grant Tenant role, and Tenant role does not grant Workspace data access.
- default, default-workspace, main and root identifiers: quarantine pending owner classification.
- Non-UUID legacy user or Workspace identifier: no cast/guess; require explicit mapping and approved target identity.
- Conflicting credential records: stop; use a separately approved secure process.
- Never put passwords, hashes, salts, TOTP seeds, recovery codes, session tokens or API secrets in exports.

## Runtime authorization sequence
1. Authenticate W-3 session.
2. Apply W-3.1 route guard and resolve durable Tenant/Workspace membership server-side.
3. Re-resolve trusted context for Transaction Manager; never use request-body identity.
4. Require corresponding TC user, Tenant and membership rows.
5. Issue short-lived TAC assertion from trusted context.
6. Execute through separate least-privilege TC pool and aiws_app RLS/fencing controls.
7. Reject on missing mapping, membership, target row, key, schema, runtime configuration or fencing check.

A successful W-3 guard alone does not grant TC access. No SaaS route currently uses the Transaction Manager adapter.

## Required owner evidence
For every imported identity and membership, retain sanitized source reference, explicit W-3 grant evidence, selected target role, reviewer, approval reference and contract version. Do not store PII or credentials in the repository.
