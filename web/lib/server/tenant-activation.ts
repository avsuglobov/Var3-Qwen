import { randomUUID } from "node:crypto";
import { getServerStore } from "@/lib/server/store";

interface Queryable {
  query(sql: string, values?: unknown[]): Promise<{
    rows: Record<string, unknown>[];
    rowCount?: number | null;
  }>;
}
interface TransactionalStore {
  transaction<T>(work: (client: Queryable) => Promise<T>): Promise<T>;
}
function controlPlaneStore(): TransactionalStore {
  const driver = getServerStore().driver;
  if (driver.name !== "postgres") throw new Error("Tenant activation requires the PostgreSQL control-plane store");
  const candidate = driver as typeof driver & Partial<TransactionalStore>;
  if (typeof candidate.transaction !== "function") {
    throw new Error("Tenant activation transaction capability is unavailable");
  }
  return candidate as TransactionalStore;
}
function requiredText(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > 200) throw new Error(`Invalid ${field}`);
  return normalized;
}

/**
 * Platform approval is a separate, fail-closed control-plane action. The service
 * repeats authorization inside the transaction; HTTP guards are not its sole boundary.
 */
export async function activatePendingTenant(input: {
  actorUserId: string;
  tenantId: string;
}): Promise<{ tenantId: string; status: "active"; generationEpoch: number; membershipsUpdated: number }> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const tenantId = requiredText(input.tenantId, "tenantId");

  return controlPlaneStore().transaction(async (client) => {
    const grant = await client.query(
      `SELECT user_id
         FROM saas_platform_operator_grants
        WHERE user_id = $1 AND status = 'active'
        FOR SHARE`,
      [actorUserId]
    );
    if (!grant.rows.length) throw new Error("Active platform operator grant required");

    const locked = await client.query(
      `SELECT id, status, generation_epoch
         FROM saas_tenants
        WHERE id = $1
        FOR UPDATE`,
      [tenantId]
    );
    if (!locked.rows.length) throw new Error("Tenant not found");
    const tenant = locked.rows[0];
    if (tenant.status !== "pending") throw new Error("Tenant is not pending");

    const currentMemberships = await client.query(
      `SELECT user_id, role, status
         FROM saas_tenant_memberships
        WHERE tenant_id = $1
        FOR UPDATE`,
      [tenantId]
    );
    if (!currentMemberships.rows.some((membership) =>
      membership.role === "tenant_admin" && membership.status === "active"
    )) {
      throw new Error("Tenant must retain at least one active Tenant Admin before activation");
    }

    const currentEpoch = BigInt(String(tenant.generation_epoch));
    const nextEpoch = currentEpoch + 1n;
    if (nextEpoch > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error("Tenant generation epoch exceeds the supported safe integer range");
    }

    const activated = await client.query(
      `UPDATE saas_tenants
          SET status = 'active',
              generation_epoch = $2,
              updated_at = now()
        WHERE id = $1 AND status = 'pending' AND generation_epoch = $3
        RETURNING id, generation_epoch`,
      [tenantId, nextEpoch.toString(), currentEpoch.toString()]
    );
    if (!activated.rows.length) throw new Error("Tenant activation state changed; retry after review");

    const memberships = await client.query(
      `UPDATE saas_tenant_memberships
          SET scope_generation_epoch = $2,
              version = version + 1,
              updated_at = now()
        WHERE tenant_id = $1
        RETURNING user_id`,
      [tenantId, nextEpoch.toString()]
    );

    await client.query(
      `UPDATE saas_tenant_workspaces
          SET mapping_state = 'pending_review',
              approved_at = NULL,
              approved_by = NULL
        WHERE tenant_id = $1
          AND mapping_state = 'approved'
          AND scope_generation_epoch <> $2`,
      [tenantId, nextEpoch.toString()]
    );

    await client.query(
      `INSERT INTO saas_control_plane_audit
         (id, actor_user_id, tenant_id, workspace_id, action, target_type, target_id, outcome, metadata)
       VALUES ($1, $2, $3, NULL, 'tenant.activated', 'tenant', $5::text, 'success', $4::jsonb)`,
      [randomUUID(), actorUserId, tenantId, JSON.stringify({
        previousGenerationEpoch: currentEpoch.toString(),
        generationEpoch: nextEpoch.toString(),
        membershipsUpdated: memberships.rowCount ?? memberships.rows.length,
        approval: "platform_operator"
      }), tenantId]
    );

    return {
      tenantId,
      status: "active",
      generationEpoch: Number(nextEpoch),
      membershipsUpdated: memberships.rowCount ?? memberships.rows.length
    };
  });
}
