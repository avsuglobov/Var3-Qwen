import { getServerStore } from "@/lib/server/store";
import {
  resolveTenantRequestContext,
  type TenantRequestContext
} from "@/lib/server/tenant-context";

export interface RuntimeTenantWorkspace {
  id: string;
  name: string;
  slug: string;
  plan: string;
  createdAt: string;
}

/** Resolve the durable Tenant context through the active PostgreSQL control-plane store. */
function postgresControlPlane() {
  const driver = getServerStore().driver;
  if (driver.name !== "postgres") {
    throw new Error("Tenant authorization requires the PostgreSQL control-plane store");
  }
  const postgres = driver as typeof driver & {
    whenReady?: () => Promise<void>;
    query?: (sql: string, values?: unknown[]) => Promise<{
      rows: Record<string, unknown>[];
      rowCount?: number | null;
    }>;
  };
  if (typeof postgres.whenReady !== "function" || typeof postgres.query !== "function") {
    throw new Error("PostgreSQL Tenant control-plane adapter is unavailable");
  }
  return postgres;
}

export async function resolveRuntimeTenantRequestContext(
  userId: string,
  workspaceId: string
): Promise<TenantRequestContext | null> {
  const postgres = postgresControlPlane();
  await postgres.whenReady!();
  return resolveTenantRequestContext(
    { query: (sql, values) => postgres.query!(sql, values) },
    userId,
    workspaceId
  );
}

/**
 * Workspace discovery uses the same durable Tenant boundary as request authorization.
 * Tenant Admin sees all approved Workspaces in each active Tenant they administer;
 * ordinary members see only approved Workspaces where they also have membership.
 * No legacy membership-only or default-Workspace fallback is permitted.
 */
export async function listRuntimeTenantWorkspaces(userId: string): Promise<RuntimeTenantWorkspace[]> {
  if (!userId) return [];
  const postgres = postgresControlPlane();
  await postgres.whenReady!();
  const result = await postgres.query!(
    `SELECT DISTINCT w.id, w.name, w.slug, w.plan, w.created_at
       FROM saas_tenant_workspaces tw
       INNER JOIN saas_tenants t
         ON t.id = tw.tenant_id AND t.status = 'active'
       INNER JOIN saas_tenant_memberships tm
         ON tm.tenant_id = t.id AND tm.user_id = $1 AND tm.status = 'active'
       INNER JOIN workspaces w ON w.id = tw.workspace_id
       LEFT JOIN workspace_members wm
         ON wm.workspace_id = tw.workspace_id AND wm.user_id = $1
       WHERE tw.mapping_state = 'approved'
         AND tw.workspace_id <> 'default'
         AND (tm.role = 'tenant_admin' OR wm.user_id IS NOT NULL)
       ORDER BY w.created_at, w.id`,
    [userId]
  );
  return result.rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    plan: String(row.plan ?? "free"),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at)
  }));
}

/** Resolve platform-operator authority independently from every Tenant membership. */
export async function hasRuntimePlatformOperatorGrant(userId: string): Promise<boolean> {
  const postgres = postgresControlPlane();
  await postgres.whenReady!();
  const result = await postgres.query!(
    "SELECT 1 FROM saas_platform_operator_grants WHERE user_id = $1 AND status = 'active' LIMIT 1",
    [userId]
  );
  return result.rows.length > 0;
}
