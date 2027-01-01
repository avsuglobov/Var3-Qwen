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
  const driver = getServerStore().driver as {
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

type TenantFenceQueryable = {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
};
type TenantFenceDriver = {
  name: string;
  whenReady?: () => Promise<void>;
  transaction<T>(work: (client: TenantFenceQueryable) => Promise<T>): Promise<T>;
};

/**
 * Hold PostgreSQL row-share locks on the Tenant and Workspace mapping until the
 * protected operation completes. A concurrent lifecycle UPDATE/DELETE must wait:
 * either the operation acquires the fence first and completes before revoke commits,
 * or revoke commits first and this operation observes the revoked state.
 *
 * The callback must keep all protected DB writes in this transaction. For network
 * effects, enqueue a durable Outbox row here; do not hold a DB transaction open over
 * an unbounded remote request. This primitive is intentionally explicit about the
 * Tenant/Workspace pair and also rejects legacy unbound workspaces that became mapped.
 */
export async function withTenantSideEffectFence<T>(input: {
  tenantId: string | null;
  workspaceId: string;
  sideEffect: (client: TenantFenceQueryable) => Promise<T>;
}): Promise<T> {
  const driver = getServerStore().driver as unknown as TenantFenceDriver;
  if (driver.name !== "postgres" || typeof driver.transaction !== "function") {
    throw new ApiError("unavailable", "Tenant side effects require PostgreSQL transactional lifecycle fencing");
  }
  if (driver.whenReady) await driver.whenReady();
  return driver.transaction(async (client) => {
    // Keep lock order identical to lifecycle writers: Tenant first, then mapping.
    // A single joined FOR SHARE leaves row-lock acquisition order to the query plan and
    // can deadlock with revoke (which locks Tenant before invalidating mappings).
    let tenant: Record<string, unknown> | undefined;
    if (input.tenantId) {
      const tenantResult = await client.query(
        `SELECT id, status, lifecycle_state, generation_epoch
           FROM saas_tenants
          WHERE id=$1
          FOR SHARE`,
        [input.tenantId]
      );
      tenant = tenantResult.rows[0];
      if (!tenant || tenant.status !== "active" || tenant.lifecycle_state !== "active") {
        throw new ApiError("forbidden", "Tenant is inactive; side effect denied");
      }
    }

    const mapping = await client.query(
      `SELECT tenant_id, mapping_state, scope_generation_epoch
         FROM saas_tenant_workspaces
        WHERE workspace_id=$1
        FOR SHARE`,
      [input.workspaceId]
    );
    const mapped = mapping.rows[0];
    if (input.tenantId) {
      if (!mapped || String(mapped.tenant_id) !== input.tenantId ||
          mapped.mapping_state !== "approved" ||
          String(mapped.scope_generation_epoch) !== String(tenant?.generation_epoch)) {
        throw new ApiError("forbidden", "Tenant is inactive or Workspace mapping is not approved at the current generation; side effect denied");
      }
    } else if (mapped) {
      throw new ApiError("forbidden", "Tenant-bound Workspace has an unbound side effect; operation denied");
    }
    return input.sideEffect(client);
  });
}
