# W-3.1 → TC identity crosswalk and Workspace principal provisioning

**Status:** tooling and acceptance contract implemented; no real mapping or principal has been provisioned.  
**Migration:** `infra/txcore/w4/TC-W4-004-w3-tc-workspace-identity-bridge.sql`  
**Provisioner:** `infra/txcore/w4/provision_w3_tc_workspace_principals.py`

## Identity domains

W-3.1 uses `saas_tenant_workspaces.workspace_id TEXT` and a UUID `saas_tenant_workspaces.tenant_id`. TC uses UUID `app.tenants.id` and `app.workspaces.id`. A W-3 UUID-looking value is not proof of a TC identity.

The bridge stores an immutable, owner-approved crosswalk:
- source W-3 Tenant UUID + exact source Workspace TEXT ID + source scope generation;
- target TC Tenant UUID + target TC Workspace UUID;
- evidence reference, approver, approval reference and approval timestamp.

The user crosswalk is separate: source W-3 user ID TEXT → target active TC `app.users.id` UUID, with independent approval evidence. A valid user resolution additionally requires active TC Tenant and Workspace memberships. No role is inferred or copied by the bridge.

The resolver accepts only an already server-resolved W-3 context. It returns no result for missing/revoked mappings, stale source generation, inactive target scopes, missing user mapping, or missing TC memberships. The request body is never used as identity input.

## Provisioning manifest

The provisioner accepts a UTF-8 JSON file with this exact top-level shape:

```json
{
  "contract_id": "aiws.w3-tc-worker-provisioning",
  "contract_version": "1.0.0",
  "mappings": [
    {
      "source_tenant_id": "<W-3 saas_tenants.id UUID>",
      "source_workspace_id": "<exact W-3 Workspace TEXT id>",
      "source_generation_epoch": 1,
      "target_tenant_id": "<TC app.tenants.id UUID>",
      "target_workspace_id": "<TC app.workspaces.id UUID>",
      "evidence_ref": "<sanitized evidence reference>",
      "approved_by": "<authorized Data/Product Owner>",
      "approval_ref": "<approval record reference>"
    }
  ],
  "users": [
    {
      "source_user_id": "<W-3 user ID TEXT>",
      "target_user_id": "<TC app.users.id UUID>",
      "evidence_ref": "<identity evidence reference>",
      "approved_by": "<authorized identity reviewer>",
      "approval_ref": "<approval record reference>"
    }
  ],
  "principals": [
    {
      "principal_id": "<new service actor UUID>",
      "source_tenant_id": "<W-3 Tenant UUID>",
      "source_workspace_id": "<exact W-3 Workspace TEXT id>",
      "target_tenant_id": "<TC Tenant UUID>",
      "target_workspace_id": "<TC Workspace UUID>",
      "principal_type": "worker",
      "tac_key_id": "tac-YYYYMM-{dev|test|staging|production}-2NNN",
      "expires_at": "<ISO-8601 timestamp with timezone>",
      "evidence_ref": "<service principal approval evidence>",
      "approved_by": "<authorized security owner>",
      "approval_ref": "<service principal approval record>"
    }
  ]
}
```

Include one principal row for each approved worker or webhook identity. Webhook key IDs must use `tac-YYYYMM-{dev|test|staging|production}-3NNN`. Each principal is bound to the exact target scope named by its source mapping. Default/system Workspaces are rejected. Expiry is limited to 90 days.

Before provisioning:
1. Prepare and review the sanitized W-3/TC mapping evidence outside Git. Do not commit customer exports, credentials, TAC secrets or DSNs.
2. Provision each dedicated TAC key in the approved secret manager/keyring and create its matching active `app.actor_context_keys` metadata row through the separate key ceremony. The manifest contains key IDs only, never key material.
3. Ensure the TC target Tenant, Workspace, active control rows, users and independently approved membership rows already exist.
4. Set `W3_CONTROL_PLANE_DSN` to an approved read-only W-3 PostgreSQL connection. The provisioner rechecks the exact source Tenant/Workspace mapping, active lifecycle and generation, and active W-3 Tenant membership for each source User.
5. Set `TXCORE_WORKER_ADMIN_DSN` only in the approved DBA environment. The provisioner requires database `session_user = postgres`.
6. Run the preflight first:
   ```bash
   python infra/txcore/w4/provision_w3_tc_workspace_principals.py /secure/path/approved-manifest.json --check-only
   ```
7. After approval, run the same command without `--check-only`. Mapping rows, principal rows and audit events are committed transactionally.

The provisioner is idempotent only for exact matching existing mappings; conflicting records stop. It never creates Tenant, Workspace, user, membership, signing key, secret or credential records. It does not enable `AIWS_TXCORE_RUNTIME_ENABLED`.

The runtime grant descriptor is injected separately as `AIWS_WORKER_GRANTS_JSON` (deployment secret/config, not Git). It contains only the per-Workspace source Tenant/Workspace, principal UUID, principal type and dedicated TAC key ID; it contains no signing secret and no target TC UUID. `trustedWorkerGrantForW3Workspace()` resolves target Tenant/Workspace UUIDs from the approved TC crosswalk at runtime and validates the descriptor against the current W-3 source generation. The TAC key material remains in the separately managed TAC keyring.

Example shape (placeholders only; not a provisionable manifest):

```json
{
  "version": 1,
  "grants": [
    {
      "sourceTenantId": "<W-3 Tenant UUID>",
      "sourceWorkspaceId": "<exact W-3 Workspace ID>",
      "principalId": "<service principal UUID>",
      "principalType": "worker",
      "tacKeyId": "tac-YYYYMM-{dev|test|staging|production}-2NNN"
    }
  ]
}
```

## Revocation and concurrency

W-3/TC mapping rows are retained. The only supported mapping lifecycle is pending → approved → revoked; source and target identity fields are immutable. Worker TX-1/TX-2 takes a share lock on the approved mapping and principal/key records. Mapping or principal revocation therefore waits for in-flight transactions and blocks new transactions after commit.

## Cutover boundary

The W-3 authorization guard remains first. `resolveTransactionContextFromRequest` then resolves the approved user/Tenant/Workspace crosswalk through TC and requires target memberships. The TC read adapter uses this resolved context.

This bridge does not by itself switch IMAP, Telegram or all UI/API reads. Live consumers must be changed as one-way TC paths, including their dependent routing, attachments, AI and outbound workflows; a legacy Store dual-write is prohibited. Real cutover requires an approved manifest, provisioned target rows/keys, a full TC read adapter for each route's data contract, and exact-SHA PG16/PG17 acceptance. Until then, legacy consumers remain unchanged and TC runtime stays disabled.
