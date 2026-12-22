import { getServerStore } from "@/lib/server/store";
import {
  resolveTenantRequestContext,
  type TenantRequestContext
} from "@/lib/server/tenant-context";

/**
 * Resolve the durable Tenant context through the active runtime store.
 *
 * Tenant authorization is intentionally PostgreSQL-only until equivalent
 * durable control-plane storage exists for other drivers. Falling back to
 * legacy workspace cache or the global account role would bypass Tenant
 * lifecycle, approved mapping, and revocation checks.
 */
export async function resolveRuntimeTenantRequestContext(
  userId: string,
  workspaceId: string
): Promise<TenantRequestContext | null> {
  const driver = getServerStore().driver;

  if (driver.name !== "postgres") {
    throw new Error("Tenant authorization requires the PostgreSQL control-plane store");
  }

  const postgres = driver as typeof driver & {
    whenReady?: () => Promise<void>;
    query?: (
      sql: string,
      values?: unknown[]
    ) => Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
  };

  if (typeof postgres.whenReady !== "function" || typeof postgres.query !== "function") {
    throw new Error("PostgreSQL Tenant control-plane adapter is unavailable");
  }

  await postgres.whenReady();

  return resolveTenantRequestContext(
    { query: (sql, values) => postgres.query!(sql, values) },
    userId,
    workspaceId
  );
}


/** Resolve platform-operator authority independently from every Tenant membership. */
export async function hasRuntimePlatformOperatorGrant(userId: string): Promise<boolean> {
  const driver = getServerStore().driver;
  if (driver.name !== "postgres") {
    throw new Error("Platform operator authorization requires PostgreSQL control-plane storage");
  }
  const postgres = driver as typeof driver & {
    whenReady?: () => Promise<void>;
    query?: (sql: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
  };
  if (typeof postgres.whenReady !== "function" || typeof postgres.query !== "function") {
    throw new Error("Platform operator grant adapter is unavailable");
  }
  await postgres.whenReady();
  const result = await postgres.query(
    "SELECT 1 FROM saas_platform_operator_grants WHERE user_id = $1 AND status = 'active' LIMIT 1",
    [userId]
  );
  return result.rows.length > 0;
}
