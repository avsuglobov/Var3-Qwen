import { ApiError } from "@/lib/api/types";
import { getServerStore } from "@/lib/server/store";
import { workspaceContext } from "@/lib/server/workspaces/context";
import { resolveActiveTenantWorkerWorkspace } from "@/lib/server/tenant-context";

/**
 * Revalidate Tenant lifecycle immediately before an external side effect.
 * Non-Tenant legacy operations remain unchanged; a Tenant-bound operation fails
 * closed if PostgreSQL, the active Tenant, or the approved mapping is unavailable.
 */
export async function assertTenantSideEffectAllowed(): Promise<void> {
  const context = workspaceContext();
  if (!context?.tenantId) return;
  const driver = getServerStore().driver as typeof getServerStore extends never ? never : {
    name: string;
    whenReady?: () => Promise<void>;
    query?: (sql: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
  };
  if (driver.name !== "postgres" || typeof driver.query !== "function") {
    throw new ApiError("unavailable", "Tenant side effects require PostgreSQL lifecycle validation");
  }
  if (driver.whenReady) await driver.whenReady();
  const resolved = await resolveActiveTenantWorkerWorkspace(
    { query: (sql, values) => driver.query!(sql, values) },
    context.workspaceId
  );
  if (!resolved || resolved.tenantId !== context.tenantId) {
    throw new ApiError("forbidden", "Tenant is inactive or Workspace mapping is not approved; side effect denied");
  }
}
