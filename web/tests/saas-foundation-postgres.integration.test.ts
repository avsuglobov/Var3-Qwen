import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { migratePostgres } from "@/lib/server/storage/pg-migrations";
import { recordAiProviderUsage } from "@/lib/server/saas/ai-provider-usage-runtime";
import { runWithWorkspace } from "@/lib/server/workspaces/context";

const adminUrl = process.env.TXCORE_TEST_ADMIN_URL;
describe.skipIf(!adminUrl)("W-4.11..W-4.16 PostgreSQL foundation", () => {
  let pool: Pool;
  beforeAll(async () => { pool = new Pool({ connectionString: adminUrl, max: 4 }); await migratePostgres(pool); });
  afterAll(async () => { if (pool) await pool.end(); });
  it("creates quota, integration, AI ledger/reservation and RBAC tables without commercial seed values", async () => {
    const result = await pool.query(`
      SELECT
        to_regclass('saas_tenant_integrations') IS NOT NULL AS integrations,
        to_regclass('saas_ai_credit_lots') IS NOT NULL AS lots,
        to_regclass('saas_ai_credit_ledger') IS NOT NULL AS ledger,
        to_regclass('saas_ai_usage_reservations') IS NOT NULL AS reservations,
        to_regclass('saas_ai_user_limits') IS NOT NULL AS user_limits,
        to_regclass('saas_ai_provider_usage') IS NOT NULL AS provider_usage,
        (SELECT count(*) = 3 FROM information_schema.columns WHERE table_name = 'saas_ai_provider_usage' AND column_name IN ('usage_unit','usage_amount','outcome')) AS provider_usage_dimensions,
        to_regclass('saas_permissions') IS NOT NULL AS permissions,
        to_regclass('saas_tenant_roles') IS NOT NULL AS roles,
        to_regclass('saas_tenant_role_permissions') IS NOT NULL AS role_permissions,
        to_regclass('saas_tenant_role_assignments') IS NOT NULL AS assignments,
        to_regclass('saas_tenant_teams') IS NOT NULL AS teams,
        to_regclass('saas_tenant_team_memberships') IS NOT NULL AS team_memberships
    `);
    expect(Object.values(result.rows[0])).toEqual(Array(13).fill(true));
    const seeds = await pool.query("SELECT count(*)::int AS n FROM saas_tenant_roles");
    expect(seeds.rows[0].n).toBe(0);
    const planSeeds = await pool.query("SELECT count(*)::int AS n FROM saas_plan_catalog");
    expect(planSeeds.rows[0].n).toBe(0);
  });
  it("rejects AI ledger mutation and retains immutable credit lots", async () => {
    const tenantId = "d1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c6d";
    await pool.query("INSERT INTO saas_tenants (id, name, status) VALUES ($1, 'AI foundation fixture', 'active') ON CONFLICT DO NOTHING", [tenantId]);
    await pool.query("INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, 'w4-ai-fixture-user', 'tenant_admin', 'active') ON CONFLICT DO NOTHING", [tenantId]);
    const lotId = "d1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c6e";
    await pool.query("INSERT INTO saas_ai_credit_lots (id, tenant_id, lot_kind, issued_credits, expires_at, source_ref, created_by) VALUES ($1,$2,'plan_period',10,now()+interval '1 day','synthetic-lot','test')", [lotId, tenantId]);
    await expect(pool.query("UPDATE saas_ai_credit_lots SET issued_credits=20 WHERE id=$1", [lotId])).rejects.toMatchObject({ code: "55000" });
    await pool.query("INSERT INTO saas_ai_credit_ledger (id,tenant_id,lot_id,operation_id,entry_type,delta_credits,idempotency_key) VALUES ($1,$2,$3,'grant-fixture','grant',10,'grant-fixture')", ["d1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c6f",tenantId,lotId]);
    await expect(pool.query("UPDATE saas_ai_credit_ledger SET delta_credits=5 WHERE id=$1", ["d1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c6f"])).rejects.toMatchObject({ code: "55000" });
  });
  it("persists tenant provider usage once and rejects mutation", async () => {
    const tenantId = "d1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c70";
    await pool.query("INSERT INTO saas_tenants (id, name, status) VALUES ($1, 'AI usage fixture', 'active') ON CONFLICT DO NOTHING", [tenantId]);
    await pool.query("INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, 'w4-ai-usage-user', 'tenant_admin', 'active') ON CONFLICT DO NOTHING", [tenantId]);
    const record = () => recordAiProviderUsage({
      operationId: "op-w4-16", category: "stt", provider: "fixture-provider", model: null,
      promptTokens: 0, completionTokens: 0, totalTokens: 0, fallbackUsed: false,
      usageUnit: "characters", usageAmount: 37, outcome: "confirmed"
    });
    const first = await runWithWorkspace("default", record, { userId: "w4-ai-usage-user", role: "admin", tenantId });
    const replay = await runWithWorkspace("default", record, { userId: "w4-ai-usage-user", role: "admin", tenantId });
    expect(first).toBe(true);
    expect(replay).toBe(false);
    const saved = await pool.query("SELECT id, usage_unit, usage_amount, outcome FROM saas_ai_provider_usage WHERE tenant_id=$1", [tenantId]);
    expect(saved.rows).toHaveLength(1);
    expect(saved.rows[0]).toMatchObject({ usage_unit: "characters", usage_amount: "37", outcome: "confirmed" });
    await expect(pool.query("UPDATE saas_ai_provider_usage SET usage_amount=38 WHERE id=$1", [saved.rows[0].id])).rejects.toMatchObject({ code: "55000" });
  });
});
