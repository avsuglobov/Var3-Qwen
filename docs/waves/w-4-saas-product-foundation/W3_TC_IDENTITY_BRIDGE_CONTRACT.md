# W-3.1 → Transactional Core identity bridge contract

Status: implementation contract and synthetic acceptance only. This document does not authorize identity migration, credential transfer, schema changes on shared environments, or route cutover.

## 1. Existing W-3.1 authorization remains authoritative

A SaaS request must first pass the existing W-3.1 path:
1. `sessionContextOf(req)` authenticates the existing application session.
2. `guardTenantApi` / `guardApi` resolves the durable W-3.1 Workspace → Tenant mapping and active membership.
3. The server-side Tenant request context is resolved again for the Transaction Manager call; no actor, Tenant, Workspace, role, or mapping value is accepted from request-body data.
4. Only the successful authorization result may be converted into a TC TAC context.
5. TC RLS then independently requires matching rows in `app.users`, `app.tenant_memberships`, and `app.workspace_memberships`. A valid W-3 context alone does not grant TC access.

The adapter in `web/lib/server/tx/context.ts` re-resolves the W-3 session and durable membership before creating a strict UUID-compatible TC context. `executeServerCommand(req, ...)` accepts the Request but never accepts identity from its body. No API route calls it yet.

W-3 authorization continues through the legacy application store pool. TC commands use a separate dedicated server pool configured by `AIWS_TXCORE_DATABASE_URL` and authenticated as a non-superuser LOGIN member of `aiws_app`. This separation is required because the legacy TEXT-keyed public schema and TC UUID/RLS schema have different privilege contracts; granting the legacy pool broad TC access or granting `aiws_app` unrestricted legacy-table access would weaken isolation.

## 2. Identifier domains and compatibility

| Identity | W-3.1 / legacy storage | TC target | Rule |
|---|---|---|---|
| User | `saas_tenant_memberships.user_id TEXT`, `workspace_members.user_id TEXT`; auth user IDs are generated as UUID strings for newly created users | `app.users.id UUID` | Require an approved source-user → TC-user crosswalk; the target user must be active and have active TC memberships |
| Tenant | `saas_tenants.id UUID` | `app.tenants.id UUID` | Require an approved source-Tenant → TC-Tenant crosswalk; identical UUIDs are accepted only when explicitly evidenced |
| Workspace | `saas_tenant_workspaces.workspace_id TEXT`, `workspaces.id TEXT` | `app.workspaces.id UUID` | Require an approved source-Tenant + exact source Workspace TEXT + generation → TC Tenant/Workspace crosswalk |
| Membership | W-3.1 durable Tenant + Workspace membership rows | `app.tenant_memberships` + `app.workspace_memberships` | Must be separately seeded from owner-approved TC-0202/0203 data; no implicit synchronization |

UUID-shaped text is not itself proof that the corresponding TC row exists. TC RLS remains the final database authorization boundary.

## 3. Role mapping is owner-controlled

W-3.1 has Tenant roles `tenant_admin` and `member`, plus Workspace roles `admin`, `manager`, and `viewer`. TC has Tenant membership roles `tenant_admin`, `manager`, and `viewer`, plus the same Workspace roles.

No automatic role translation is enabled. In particular:
- `tenant_admin` is not inferred from a Workspace `admin` role.
- A W-3.1 `member` must not be promoted to TC Tenant `manager` based on Workspace role.
- TC-0203 must explicitly approve the target Tenant role and Workspace role for each identity.
- Suspended, revoked, pending, or inconsistent membership rows must not create active TC memberships.

## 4. Credentials and account lifecycle

W-3.1 session identity is currently backed by the legacy auth store. TC `app.users` additionally requires `pass_hash` and `pass_salt`, and has separate account status and TOTP fields. This is not a byte-compatible credential migration contract.

No password hash, salt, TOTP secret, recovery code, or session token is copied by this adapter. Credential migration requires a separately approved secure process; otherwise users must complete a controlled credential reset/enrollment.

## 5. Synthetic evidence

The ephemeral PG16/PG17 suite creates synthetic W-3.1 and TC rows with the same UUIDs, resolves the W-3.1 Tenant context, converts it to a TC context, and executes TX-1/TX-2 under `app_login`. It also confirms that non-UUID legacy user identifiers are rejected and that TC RLS hides foreign-Tenant rows.

This demonstrates the technical shape of a valid mapping only. It does not certify any real Tenant, Workspace, user, membership, credential, or commercial entitlement mapping.

## 6. Cutover prerequisites

Before any route is wired:
- owner-approved TC-0201/0202/0203 source maps and reconciliations exist;
- `TC-W4-004` has provisioned approved `app.w3_tc_workspace_mappings` and `app.w3_tc_user_mappings` with evidence and approval references;
- all referenced target UUID rows and memberships are provisioned in the TC schema;
- the dedicated TC runtime DB login is a non-superuser, non-BYPASSRLS member of `aiws_app`, and its connection pool is configured separately from the legacy W-3 pool;
- the application's pool and legacy schema privilege model are reviewed together; current legacy storage uses TEXT-keyed public tables while TC uses UUID-keyed `app` tables;
- deployment TAC key material is delivered through an approved secret channel and its matching `app.actor_context_keys` row is provisioned out-of-band;
- PG16/PG17 TX acceptance passes on the exact candidate commit;
- route-level negative tests demonstrate that W-3.1 authorization is not bypassed.

Until these conditions are met, `AIWS_TXCORE_RUNTIME_ENABLED` remains disabled and no SaaS route uses Transaction Manager.
