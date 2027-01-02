import type { Role } from "@/lib/server/auth";

/**
 * Durable W-3.1 authorization context.
 *
 * A Tenant membership is necessary but not sufficient for a regular member:
 * the member must also belong to the requested Workspace. Tenant Admin is
 * scoped to the Tenant and may enter any explicitly mapped Workspace in it.
 * Only approved mappings and active records participate in authorization.
 */
export interface TenantRequestContext {
  userId: string;
  tenantId: string;
  workspaceId: string;
  tenantRole: "tenant_admin" | "member";
  workspaceRole: Role;
  scopeGenerationEpoch: number;
}

export interface TenantContextQuery {
  query(
    sql: string,
    values?: unknown[]
  ): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
}

/**
 * Resolve authorization from PostgreSQL on every request.
 *
 * Deliberately no positive or negative process cache is used here: membership
 * revocation and Tenant suspension therefore take effect on the next request.
 * Missing, pending, suspended, closed, or inconsistent records return null.
 */
export async function resolveTenantRequestContext(
  db: TenantContextQuery,
  userId: string,
  workspaceId: string
): Promise<TenantRequestContext | null> {
  if (!userId || !workspaceId || workspaceId === "default") return null;

  const result = await db.query(
    `SELECT
       t.id AS tenant_id,
       tm.role AS tenant_role,
       wm.role AS workspace_role,
       tw.scope_generation_epoch
     FROM saas_tenant_workspaces tw
     JOIN saas_tenants t
       ON t.id = tw.tenant_id
      AND t.status = 'active'
     JOIN saas_tenant_memberships tm
       ON tm.tenant_id = t.id
      AND tm.user_id = $1
      AND tm.status = 'active'
      AND tm.scope_generation_epoch = t.generation_epoch
     LEFT JOIN workspace_members wm
       ON wm.workspace_id = tw.workspace_id
      AND wm.user_id = $1
     WHERE tw.workspace_id = $2
       AND tw.mapping_state = 'approved'
       AND tw.scope_generation_epoch = t.generation_epoch
       AND (
         tm.role = 'tenant_admin'
         OR wm.role IN ('admin', 'manager', 'viewer')
       )
     LIMIT 1`,
    [userId, workspaceId]
  );

  const row = result.rows[0];
  if (!row) return null;

  const tenantRole = String(row.tenant_role);
  const workspaceRole = tenantRole === "tenant_admin" ? "admin" : String(row.workspace_role);
  if (
    (tenantRole !== "tenant_admin" && tenantRole !== "member") ||
    !["admin", "manager", "viewer"].includes(workspaceRole)
  ) {
    return null;
  }

  return {
    userId,
    tenantId: String(row.tenant_id),
    workspaceId,
    tenantRole: tenantRole as TenantRequestContext["tenantRole"],
    workspaceRole: workspaceRole as Role,
    scopeGenerationEpoch: Number(row.scope_generation_epoch)
  };
}


/**
 * Resolve an external public resource only when its Workspace mapping is approved
 * and its owning Tenant is active. The external token remains the credential;
 * this function establishes only the server-side data boundary.
 */
export async function resolvePublicRouteTenantWorkspace(
  db: TenantContextQuery,
  workspaceId: string
): Promise<string | null> {
  if (!workspaceId || workspaceId === "default" || !/^[A-Za-z0-9-]{1,64}$/.test(workspaceId)) return null;
  const result = await db.query(
    "SELECT 1 FROM saas_tenant_workspaces tw INNER JOIN saas_tenants t ON t.id = tw.tenant_id " +
      `WHERE tw.workspace_id = $1
         AND tw.mapping_state = 'approved'
         AND tw.scope_generation_epoch = t.generation_epoch
         AND t.status = 'active'
       LIMIT 1`,
    [workspaceId]
  );
  return result.rows.length > 0 ? workspaceId : null;
}


export interface TenantWorkerWorkspace {
  workspaceId: string;
  tenantId: string;
  scopeGenerationEpoch: number;
}

/**
 * Re-resolve the worker boundary immediately before a task starts. Workers are
 * service actors, not Tenant members; only active Tenants with active lifecycle
 * state and an approved Workspace mapping may execute side effects.
 */
export async function resolveActiveTenantWorkerWorkspace(
  db: TenantContextQuery,
  workspaceId: string
): Promise<TenantWorkerWorkspace | null> {
  if (!workspaceId || workspaceId === "default" || !/^[A-Za-z0-9-]{1,64}$/.test(workspaceId)) return null;
  const result = await db.query(
`SELECT tw.workspace_id, t.id AS tenant_id
       FROM saas_tenant_workspaces tw
       INNER JOIN saas_tenants t ON t.id = tw.tenant_id
      WHERE tw.workspace_id = $1
        AND tw.mapping_state = 'approved'
        AND tw.scope_generation_epoch = t.generation_epoch
        AND t.status = 'active'
        AND t.lifecycle_state = 'active'
      LIMIT 1`,
    [workspaceId]
  );
  const row = result.rows[0];
  return row ? {
    workspaceId: String(row.workspace_id),
    tenantId: String(row.tenant_id),
    scopeGenerationEpoch: Number(row.scope_generation_epoch)
  } : null;
}


export interface PublicTenantWorkspaceIdentity {
  workspaceId: string;
  tenantId: string;
}

export async function resolvePublicRouteTenantIdentity(
  db: TenantContextQuery,
  workspaceId: string
): Promise<PublicTenantWorkspaceIdentity | null> {
  if (!workspaceId || workspaceId === "default" || !/^[A-Za-z0-9-]{1,64}$/.test(workspaceId)) return null;
  const result = await db.query(
    `SELECT tw.workspace_id, t.id AS tenant_id, tw.scope_generation_epoch
       FROM saas_tenant_workspaces tw
       INNER JOIN saas_tenants t ON t.id = tw.tenant_id
      WHERE tw.workspace_id = $1
        AND tw.mapping_state = 'approved'
        AND tw.scope_generation_epoch = t.generation_epoch
        AND t.status = 'active'
        AND t.lifecycle_state = 'active'
      LIMIT 1`,
    [workspaceId]
  );
  const row = result.rows[0];
  return row ? { workspaceId: String(row.workspace_id), tenantId: String(row.tenant_id) } : null;
}

/** Public webhook identity with the active W-3 generation needed for a dedicated service TAC. */
export interface PublicTenantServiceWorkspaceIdentity extends PublicTenantWorkspaceIdentity {
  scopeGenerationEpoch: number;
}

export async function resolvePublicRouteTenantServiceIdentity(
  db: TenantContextQuery,
  workspaceId: string
): Promise<PublicTenantServiceWorkspaceIdentity | null> {
  if (!workspaceId || workspaceId === "default" || !/^[A-Za-z0-9-]{1,64}$/.test(workspaceId)) return null;
  const result = await db.query(
    `SELECT tw.workspace_id, t.id AS tenant_id, tw.scope_generation_epoch
       FROM saas_tenant_workspaces tw
       INNER JOIN saas_tenants t ON t.id = tw.tenant_id
      WHERE tw.workspace_id = $1
        AND tw.mapping_state = 'approved'
        AND tw.scope_generation_epoch = t.generation_epoch
        AND t.status = 'active'
        AND t.lifecycle_state = 'active'
      LIMIT 1`,
    [workspaceId]
  );
  const row = result.rows[0];
  return row ? {
    workspaceId:String(row.workspace_id),tenantId:String(row.tenant_id),
    scopeGenerationEpoch:Number(row.scope_generation_epoch)
  } : null;
}
