import { randomUUID } from "node:crypto";
import { getServerStore } from "@/lib/server/store";

interface Queryable {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
}
interface TransactionalStore {
  transaction<T>(work: (client: Queryable) => Promise<T>): Promise<T>;
}
export interface FirstWorkspaceResult {
  tenantId: string;
  workspaceId: string;
  name: string;
  slug: string;
  replayed: boolean;
}
function controlPlaneStore(): TransactionalStore {
  const driver = getServerStore().driver;
  if (driver.name !== "postgres") throw new Error("First Workspace provisioning requires PostgreSQL");
  const candidate = driver as typeof driver & Partial<TransactionalStore>;
  if (typeof candidate.transaction !== "function") throw new Error("First Workspace transaction capability is unavailable");
  return candidate as TransactionalStore;
}

/**
 * Narrow Greenfield entry point: actor identity comes from the authenticated session.
 * The active Tenant is resolved from durable membership; no client Tenant/Workspace
 * identifier or legacy default Workspace participates in authorization.
 */
export async function provisionFirstTenantWorkspace(input: {
  actorUserId: string;
  name: string;
}): Promise<FirstWorkspaceResult> {
  const actorUserId = input.actorUserId.trim();
  const name = input.name.trim();
  if (!actorUserId || actorUserId.length > 200) throw new Error("Invalid actorUserId");
  if (!name || name.length > 100) throw new Error("Invalid Workspace name");

  return controlPlaneStore().transaction(async (client) => {
    const tenants = await client.query(
      `SELECT t.id, t.status, t.generation_epoch
         FROM saas_tenants t
         INNER JOIN saas_tenant_memberships tm
           ON tm.tenant_id = t.id
          AND tm.user_id = $1
          AND tm.role = 'tenant_admin'
          AND tm.status = 'active'
          AND tm.scope_generation_epoch = t.generation_epoch
        WHERE t.status = 'active'
        ORDER BY t.id
        FOR UPDATE OF t, tm`,
      [actorUserId]
    );
    if (tenants.rows.length === 0) throw new Error("Active Tenant Admin membership required for Workspace provisioning");
    if (tenants.rows.length !== 1) throw new Error("Ambiguous active Tenant Admin scope; explicit owner review required");
    const tenantId = String(tenants.rows[0].id);
    const generationEpoch = String(tenants.rows[0].generation_epoch);

    const existing = await client.query(
      `SELECT w.id, w.name, w.slug
         FROM saas_tenant_workspaces tw
         INNER JOIN saas_tenants t
           ON t.id = tw.tenant_id
          AND t.status = 'active'
         INNER JOIN workspaces w ON w.id = tw.workspace_id
        WHERE tw.tenant_id = $1
          AND tw.mapping_state = 'approved'
          AND tw.scope_generation_epoch = t.generation_epoch
          AND tw.workspace_id <> 'default'
        ORDER BY w.created_at, w.id
        FOR UPDATE OF tw, t, w`,
      [tenantId]
    );
    if (existing.rows.length > 1) {
      throw new Error("Multiple approved Workspaces exist; first-Workspace recovery is ambiguous");
    }
    if (existing.rows.length === 1) {
      const row = existing.rows[0];
      return {
        tenantId,
        workspaceId: String(row.id),
        name: String(row.name),
        slug: String(row.slug),
        replayed: true
      };
    }

    const workspaceId = randomUUID();
    const slug = `ws-${workspaceId.slice(0, 8)}`;
    await client.query(
      "INSERT INTO workspaces (id, name, slug, plan) VALUES ($1, $2, $3, 'free')",
      [workspaceId, name, slug]
    );
    await client.query(
      "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'admin')",
      [workspaceId, actorUserId]
    );
    await client.query(
      `INSERT INTO saas_tenant_workspaces
         (workspace_id, tenant_id, mapping_state, approved_at, approved_by, scope_generation_epoch)
       VALUES ($1, $2, 'approved', now(), $3, $4)`,
      [workspaceId, tenantId, actorUserId, generationEpoch]
    );
    await client.query(
      `INSERT INTO saas_control_plane_audit
         (id, actor_user_id, tenant_id, workspace_id, action, target_type, target_id, outcome, metadata)
       VALUES ($1, $2, $3, $4, 'workspace.provisioned', 'workspace', $4, 'success', $5::jsonb)`,
      [randomUUID(), actorUserId, tenantId, workspaceId, JSON.stringify({ source: "greenfield_first_workspace", planEntitlement: "not_created" })]
    );
    return { tenantId, workspaceId, name, slug, replayed: false };
  });
}
