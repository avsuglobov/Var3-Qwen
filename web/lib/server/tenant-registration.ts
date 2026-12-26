import { randomUUID } from "node:crypto";
import { getServerStore } from "@/lib/server/store";

interface Queryable {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
}
interface TransactionalStore {
  transaction<T>(work: (client: Queryable) => Promise<T>): Promise<T>;
}
function registrationStore(): TransactionalStore {
  const driver = getServerStore().driver;
  if (driver.name !== "postgres") throw new Error("Tenant registration requires the PostgreSQL control-plane store");
  const candidate = driver as typeof driver & Partial<TransactionalStore>;
  if (typeof candidate.transaction !== "function") throw new Error("Tenant registration transaction capability is unavailable");
  return candidate as TransactionalStore;
}
function requiredText(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > 200) throw new Error(`Invalid ${field}`);
  return normalized;
}

/**
 * Greenfield onboarding: the authenticated account becomes the initial Tenant Admin.
 * The Tenant deliberately remains pending until a separate platform approval. No
 * Workspace or default mapping is created here. Caller identity must come from a
 * verified server session, never from request data.
 */
export async function registerGreenfieldTenant(input: {
  actorUserId: string;
  name: string;
}): Promise<{ tenantId: string; name: string; generationEpoch: number; status: "pending" | "active" | "suspended"; replayed: boolean }> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const name = requiredText(input.name, "name");
  if (name.length > 100) throw new Error("Invalid Tenant name");
  const tenantId = randomUUID();
  const generationEpoch = 1;
  let resolved: { tenantId: string; name: string; generationEpoch: number; status: "pending" | "active" | "suspended"; replayed: boolean } | null = null;

  await registrationStore().transaction(async (client) => {
    // Serialize first-Tenant registration for this account to prevent duplicate
    // pending Tenant/Admin pairs from concurrent requests.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [actorUserId]);
    const existing = await client.query(
      `SELECT tm.tenant_id, t.name, t.status, t.generation_epoch
         FROM saas_tenant_memberships tm
         JOIN saas_tenants t ON t.id = tm.tenant_id
        WHERE tm.user_id = $1
          AND tm.role = 'tenant_admin'
          AND tm.status = 'active'
          AND t.status IN ('pending', 'active', 'suspended')
        ORDER BY t.id
        LIMIT 2
        FOR SHARE OF tm, t`,
      [actorUserId]
    );
    if (existing.rows.length > 1) throw new Error("Multiple Tenant registrations exist; owner review required");
    if (existing.rows.length === 1) {
      const row = existing.rows[0];
      const status = String(row.status);
      if (status !== "pending" && status !== "active" && status !== "suspended") {
        throw new Error("Existing Tenant registration is not recoverable");
      }
      resolved = {
        tenantId: String(row.tenant_id),
        name: String(row.name),
        generationEpoch: Number(row.generation_epoch),
        status,
        replayed: true
      };
      return;
    }

    await client.query(
      "INSERT INTO saas_tenants (id, name, status, generation_epoch) VALUES ($1, $2, 'pending', $3)",
      [tenantId, name, generationEpoch]
    );
    await client.query(
      `INSERT INTO saas_tenant_memberships
         (tenant_id, user_id, role, status, version, scope_generation_epoch)
       VALUES ($1, $2, 'tenant_admin', 'active', 1, $3)`,
      [tenantId, actorUserId, generationEpoch]
    );
    await client.query(
      `INSERT INTO saas_control_plane_audit
         (id, actor_user_id, tenant_id, workspace_id, action, target_type, target_id, outcome, metadata)
       VALUES ($1, $2, $3, NULL, 'tenant.registration.pending', 'tenant', $5::text, 'success', $4::jsonb)`,
      [randomUUID(), actorUserId, tenantId, JSON.stringify({ generationEpoch, approvalRequired: true, source: "greenfield_self_service" }), tenantId]
    );
  });

  return resolved ?? { tenantId, name, generationEpoch, status: "pending", replayed: false };
}
