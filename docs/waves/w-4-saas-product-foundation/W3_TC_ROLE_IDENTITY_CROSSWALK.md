# W-3 → TC role and identity crosswalk

**Status:** proposed review matrix; NOT owner-approved.
W-3.1 remains the current application authorization boundary. TC v1.0.0 independently enforces scoped memberships and RLS.

## Identity crosswalk

| Subject | W-3 current source | TC v1 target | Rule |
|---|---|---|---|
| Actor/User | Authenticated W-3 session and durable membership rows | TC-0203 `user_id` | UUID-compatible identity is necessary, not sufficient; approved mapping and target row required |
| Tenant | `saas_tenants.id UUID` and durable Workspace → Tenant mapping | TC-0201 `tenant_id` | Same UUID representation is necessary but not sufficient |
| Workspace | Legacy `workspace_id TEXT` and approved Tenant mapping | TC-0202 `workspace_id` | Arbitrary legacy TEXT IDs require explicit mapping |
| Tenant membership | W-3 Tenant membership | TC-0204 `scope_type=TENANT` | Separate grant and owner-approved role |
| Workspace membership | W-3 Workspace membership | TC-0204 `scope_type=WORKSPACE` | Separate grant and owner-approved role |
| Platform membership | No ordinary Tenant membership equivalent | TC-0204 `scope_type=PLATFORM` | Separate privileged grant; never inferred from Tenant/Workspace role |

UUID-shaped text is not proof of identity or authorization. Email, display-name or timestamp equality is never sufficient evidence.

## Independent role namespaces — TC v1 candidates

| Scope | W-3 source role | TC v1 candidate | Disposition |
|---|---|---|---|
| TENANT | `tenant_admin` | `tenant_admin` | Explicit owner approval per membership |
| TENANT | `member` | `tenant_member` | Explicit owner decision; no automatic role inference |
| WORKSPACE | `admin` | `workspace_admin` | Explicit owner approval per membership |
| WORKSPACE | `manager` | `workspace_manager` | Explicit owner approval per membership |
| WORKSPACE | `viewer` | `workspace_viewer` | Explicit owner approval per membership |
| PLATFORM | No ordinary Tenant role equivalent | `platform_admin`, `platform_auditor`, `platform_support` | Separate platform owner decision and privileged evidence |

TC v1 roles are namespaced by `scope_type`. A role code is invalid outside its scope. A Workspace role does not create Tenant membership; a Tenant role does not create Workspace membership; no role is inherited or elevated across scopes.

The TC v1 vocabulary is a contract enum, not approval of any real assignment. Unknown legacy roles remain `PENDING_REVIEW` until an owner selects a least-privilege mapping.

## Mandatory deny / quarantine rules
- Missing or inactive W-3 user, Tenant, Workspace or membership: reject.
- Suspended, revoked, pending or inconsistent membership: do not create an active TC membership.
- Cross-Tenant Workspace relationship: reject.
- Multi-Tenant users retain separate explicit memberships; never collapse by email.
- `default`, `default-workspace`, `default_workspace` and equivalent system placeholders: never auto-approve.
- Non-UUID legacy user or Workspace identifier: no cast/guess; require explicit mapping and approved target identity.
- Conflicting credential records: stop; use a separately approved secure process.
- Never put passwords, hashes, salts, TOTP seeds, recovery codes, session tokens or API secrets in exports.
- Tenant and Workspace memberships must carry the current corresponding `scope_generation_epoch`; stale grants fail closed.

## Runtime authorization sequence
1. Authenticate W-3 session.
2. Apply W-3.1 route guard and resolve durable Tenant/Workspace membership server-side.
3. Re-resolve trusted context for Transaction Manager; never use request-body identity.
4. Require corresponding TC user, Tenant/Workspace and membership rows.
5. Issue short-lived TAC assertion from trusted context.
6. Execute through separate least-privilege TC pool and aiws_app RLS/fencing controls.
7. Reject on missing mapping, membership, target row, key, schema, runtime configuration or fencing check.

A successful W-3 guard alone does not grant TC access. No SaaS route currently uses the Transaction Manager adapter.

## Required owner evidence
For every imported identity and membership, retain sanitized source reference, explicit W-3 grant evidence, selected TC v1 scope/role, reviewer, approval reference and contract version. Do not store PII or credentials in the repository.
