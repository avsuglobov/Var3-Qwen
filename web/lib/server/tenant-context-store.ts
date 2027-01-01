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
    whenReady: () => Promise<void>;
    query: (sql: string, values?: unknown[]) => Promise<{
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
  await postgres.whenReady();
  return resolveTenantRequestContext(
    { query: (sql, values) => postgres.query(sql, values) },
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
  await postgres.whenReady();
  const result = await postgres.query(
    `SELECT DISTINCT w.id, w.name, w.slug, w.plan, w.created_at
       FROM saas_tenant_workspaces tw
       INNER JOIN saas_tenants t
         ON t.id = tw.tenant_id AND t.status = 'active'
       INNER JOIN saas_tenant_memberships tm
         ON tm.tenant_id = t.id AND tm.user_id = $1 AND tm.status = 'active'
        AND tm.scope_generation_epoch = t.generation_epoch
       INNER JOIN workspaces w ON w.id = tw.workspace_id
       LEFT JOIN workspace_members wm
         ON wm.workspace_id = tw.workspace_id AND wm.user_id = $1
       WHERE tw.mapping_state = 'approved'
         AND tw.scope_generation_epoch = t.generation_epoch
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
  await postgres.whenReady();
  const result = await postgres.query(
    "SELECT 1 FROM saas_platform_operator_grants WHERE user_id = $1 AND status = 'active' LIMIT 1",
    [userId]
  );
  return result.rows.length > 0;
}


export type RuntimeTenantLifecycleKind =
  | "legacy_default"
  | "tenant_pending_approval"
  | "tenant_active_no_workspace"
  | "workspace_selection_required"
  | "workspace_selected"
  | "tenant_unavailable"
  | "tenant_context_ambiguous";

export interface RuntimeTenantLifecycleProjection {
  kind: RuntimeTenantLifecycleKind;
  tenantStatus: "pending" | "active" | "suspended" | "closed" | null;
  tenantRole: "tenant_admin" | "member" | null;
  capabilities: {
    canProvisionFirstWorkspace: boolean;
    canCreateWorkspace: boolean;
  };
}

/**
 * Server-derived onboarding/Workspace state for the authenticated account.
 * This is display guidance only; every mutation endpoint repeats authorization.
 * Multiple Tenant memberships are never resolved by choosing an arbitrary row.
 */
export async function resolveRuntimeTenantLifecycle(
  userId: string,
  activeWorkspaceId: string | null,
  visibleWorkspaces: RuntimeTenantWorkspace[]
): Promise<RuntimeTenantLifecycleProjection> {
  const postgres = postgresControlPlane();
  await postgres.whenReady();
  const result = await postgres.query(
    `SELECT t.id AS tenant_id, t.status AS tenant_status,
            t.generation_epoch, tm.role AS tenant_role,
            tm.status AS membership_status, tm.scope_generation_epoch,
            (SELECT count(*)::int
               FROM saas_tenant_workspaces tw
              WHERE tw.tenant_id = t.id
                AND tw.mapping_state = 'approved'
                AND tw.scope_generation_epoch = t.generation_epoch
                AND tw.workspace_id <> 'default') AS approved_workspace_count
       FROM saas_tenant_memberships tm
       INNER JOIN saas_tenants t ON t.id = tm.tenant_id
      WHERE tm.user_id = $1
      ORDER BY t.id`,
    [userId]
  );
  const rows = result.rows;
  const empty = (kind: RuntimeTenantLifecycleKind, tenantStatus: RuntimeTenantLifecycleProjection["tenantStatus"] = null, tenantRole: RuntimeTenantLifecycleProjection["tenantRole"] = null): RuntimeTenantLifecycleProjection => ({
    kind, tenantStatus, tenantRole,
    capabilities: { canProvisionFirstWorkspace: false, canCreateWorkspace: false }
  });

  if (activeWorkspaceId && activeWorkspaceId !== "default") {
    const visible = visibleWorkspaces.find((workspace) => workspace.id === activeWorkspaceId);
    if (!visible) return empty(rows.length > 1 ? "tenant_context_ambiguous" : "tenant_unavailable");
    const context = await resolveRuntimeTenantRequestContext(userId, activeWorkspaceId);
    if (!context) return empty("tenant_unavailable");
    const row = rows.find((candidate) => String(candidate.tenant_id) === context.tenantId);
    if (!row || row.tenant_status !== "active" || row.membership_status !== "active" ||
        String(row.scope_generation_epoch) !== String(row.generation_epoch)) {
      return empty("tenant_unavailable");
    }
    const isAdmin = row.tenant_role === "tenant_admin";
    return {
      kind: "workspace_selected",
      tenantStatus: "active",
      tenantRole: isAdmin ? "tenant_admin" : "member",
      capabilities: { canProvisionFirstWorkspace: false, canCreateWorkspace: isAdmin }
    };
  }

  if (rows.length === 0) return empty("legacy_default");
  const currentContexts = rows.filter((candidate) =>
    (candidate.tenant_status === "pending" || candidate.tenant_status === "active") &&
    candidate.membership_status === "active" &&
    String(candidate.scope_generation_epoch) === String(candidate.generation_epoch)
  );
  if (currentContexts.length === 0) {
    const historical = rows[0];
    return empty(
      "tenant_unavailable",
      String(historical.tenant_status) as RuntimeTenantLifecycleProjection["tenantStatus"],
      String(historical.tenant_role) as RuntimeTenantLifecycleProjection["tenantRole"]
    );
  }
  if (currentContexts.length !== 1) return empty("tenant_context_ambiguous");

  const row = currentContexts[0];
  const status = String(row.tenant_status) as RuntimeTenantLifecycleProjection["tenantStatus"];
  const role = String(row.tenant_role) as RuntimeTenantLifecycleProjection["tenantRole"];
  if (status === "pending") {
    return empty("tenant_pending_approval", "pending", role);
  }

  const approvedWorkspaceCount = Number(row.approved_workspace_count ?? 0);
  if (approvedWorkspaceCount === 0) {
    const isAdmin = role === "tenant_admin";
    return {
      kind: "tenant_active_no_workspace",
      tenantStatus: "active",
      tenantRole: role,
      capabilities: { canProvisionFirstWorkspace: isAdmin, canCreateWorkspace: false }
    };
  }
  if (visibleWorkspaces.length > 0) {
    return {
      kind: "workspace_selection_required",
      tenantStatus: "active",
      tenantRole: role,
      capabilities: { canProvisionFirstWorkspace: false, canCreateWorkspace: false }
    };
  }
  return empty("tenant_unavailable", "active", role);
}

/** Cursor-paginated, operator-only pending Tenant discovery. */
export async function listRuntimePendingTenants(input: {
  limit: number;
  after?: string | null;
  query?: string | null;
}): Promise<{
  items: Array<{ id: string; name: string; status: "pending"; createdAt: string; generationEpoch: string }>;
  nextCursor: string | null;
  hasMore: boolean;
}> {
  const limit = Math.max(1, Math.min(100, Math.trunc(input.limit)));
  let cursor: { createdAt: string; id: string } | null = null;
  if (input.after) {
    try {
      const decoded = Buffer.from(input.after, "base64url").toString("utf8");
      const [createdAt, id, extra] = decoded.split("|");
      if (extra !== undefined || !createdAt || !Number.isFinite(Date.parse(createdAt)) ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id ?? "")) {
        throw new Error("invalid cursor");
      }
      cursor = { createdAt, id };
    } catch {
      throw new Error("Invalid pending Tenant cursor");
    }
  }

  const postgres = postgresControlPlane();
  await postgres.whenReady();
  const values: unknown[] = [];
  const where: string[] = ["status = 'pending'"];
  if (input.query?.trim()) {
    const q = input.query.trim().slice(0, 100);
    values.push(q);
    where.push(`strpos(lower(name), lower($1)) > 0`);
  }
  if (cursor) {
    values.push(cursor.createdAt, cursor.id);
    where.push(`(created_at, id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`);
  }
  values.push(limit + 1);
  const result = await postgres.query(
    `SELECT id, name, status, created_at, generation_epoch
       FROM saas_tenants
      WHERE ${where.join(" AND ")}
      ORDER BY created_at DESC, id DESC
      LIMIT $${values.length}`,
    values
  );
  const hasMore = result.rows.length > limit;
  const page = result.rows.slice(0, limit);
  const items = page.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    status: "pending" as const,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    generationEpoch: String(row.generation_epoch)
  }));
  const last = page[page.length - 1];
  const nextCursor = hasMore && last
    ? Buffer.from(`${last.created_at instanceof Date ? last.created_at.toISOString() : String(last.created_at)}|${String(last.id)}`, "utf8").toString("base64url")
    : null;
  return { items, nextCursor, hasMore };
}
