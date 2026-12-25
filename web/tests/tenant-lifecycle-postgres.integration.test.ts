import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { migratePostgres } from "@/lib/server/storage/pg-migrations";

const adminUrl = process.env.TXCORE_TEST_ADMIN_URL;
const enabled = Boolean(adminUrl);

describe.skipIf(!enabled)("W-4 Greenfield Tenant lifecycle — live PostgreSQL", () => {
  let pool: Pool;
  let dataDir = "";
  let registerTenant: typeof import("@/lib/server/tenant-registration").registerGreenfieldTenant;
  let activateTenant: typeof import("@/lib/server/tenant-activation").activatePendingTenant;
  let provisionFirstWorkspace: typeof import("@/lib/server/tenant-first-workspace").provisionFirstTenantWorkspace;
  let resolveTenantContext: typeof import("@/lib/server/tenant-context-store").resolveRuntimeTenantRequestContext;
  let listTenantWorkspaces: typeof import("@/lib/server/tenant-context-store").listRuntimeTenantWorkspaces;

  beforeAll(async () => {
    pool = new Pool({ connectionString: adminUrl, max: 8 });
    await migratePostgres(pool);

    // Configure the application store before importing its singleton-backed services.
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = adminUrl!;
    dataDir = mkdtempSync(join(tmpdir(), "aiws-w4-greenfield-"));
    process.env.AIWS_DATA_DIR = dataDir;

    ({ registerGreenfieldTenant: registerTenant } = await import("@/lib/server/tenant-registration"));
    ({ activatePendingTenant: activateTenant } = await import("@/lib/server/tenant-activation"));
    ({ provisionFirstTenantWorkspace: provisionFirstWorkspace } = await import("@/lib/server/tenant-first-workspace"));
    ({ resolveRuntimeTenantRequestContext: resolveTenantContext, listRuntimeTenantWorkspaces: listTenantWorkspaces } =
      await import("@/lib/server/tenant-context-store"));
  });

  afterAll(async () => {
    if (pool) await pool.end();
    if (dataDir) rmSync(dataDir, { recursive: true, force: true });
  });

  it("registers, activates exactly once under concurrency, then provisions the first approved Workspace", async () => {
    const tenantAdminId = "w4-greenfield-admin-" + randomUUID();
    const operatorId = "w4-greenfield-operator-" + randomUUID();

    const registered = await registerTenant({
      actorUserId: tenantAdminId,
      name: "Synthetic Greenfield Tenant"
    });
    expect(registered).toMatchObject({ generationEpoch: 1, status: "pending" });

    const pending = await pool.query(
      "SELECT status, generation_epoch FROM saas_tenants WHERE id = $1",
      [registered.tenantId]
    );
    expect(pending.rows).toEqual([{ status: "pending", generation_epoch: "1" }]);

    const initialMembership = await pool.query(
      "SELECT role, status, scope_generation_epoch FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2",
      [registered.tenantId, tenantAdminId]
    );
    expect(initialMembership.rows).toEqual([{
      role: "tenant_admin",
      status: "active",
      scope_generation_epoch: "1"
    }]);

    // Explicit synthetic grant in this disposable CI database only. No migration seed.
    await pool.query(
      "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $2)",
      [operatorId, "w4-ci-owner-approval"]
    );

    const activationAttempts = await Promise.allSettled([
      activateTenant({ actorUserId: operatorId, tenantId: registered.tenantId }),
      activateTenant({ actorUserId: operatorId, tenantId: registered.tenantId })
    ]);
    const successes = activationAttempts.filter((item) => item.status === "fulfilled");
    const failures = activationAttempts.filter((item) => item.status === "rejected");
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    const active = await pool.query(
      "SELECT status, generation_epoch FROM saas_tenants WHERE id = $1",
      [registered.tenantId]
    );
    expect(active.rows).toEqual([{ status: "active", generation_epoch: "2" }]);

    const synchronizedMembership = await pool.query(
      "SELECT scope_generation_epoch, version FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2",
      [registered.tenantId, tenantAdminId]
    );
    expect(synchronizedMembership.rows).toEqual([{
      scope_generation_epoch: "2",
      version: "2"
    }]);

    const firstWorkspaceAttempts = await Promise.all([
      provisionFirstWorkspace({ actorUserId: tenantAdminId, name: "First Greenfield Workspace" }),
      provisionFirstWorkspace({ actorUserId: tenantAdminId, name: "Retry Greenfield Workspace" })
    ]);
    const created = firstWorkspaceAttempts[0];
    expect(created.workspaceId).toBeTruthy();
    expect(firstWorkspaceAttempts[1].workspaceId).toBe(created.workspaceId);
    expect(firstWorkspaceAttempts.map((item) => item.replayed).sort()).toEqual([false, true]);

    const resolvedContext = await resolveTenantContext(tenantAdminId, created.workspaceId);
    expect(resolvedContext).toMatchObject({
      tenantId: registered.tenantId,
      userId: tenantAdminId,
      workspaceId: created.workspaceId,
      tenantRole: "tenant_admin"
    });
    const discovered = await listTenantWorkspaces(tenantAdminId);
    expect(discovered.map((workspace) => workspace.id)).toContain(created.workspaceId);

    const mapping = await pool.query(
      "SELECT mapping_state, approved_by FROM saas_tenant_workspaces WHERE workspace_id = $1 AND tenant_id = $2",
      [created.workspaceId, registered.tenantId]
    );
    expect(mapping.rows).toEqual([{ mapping_state: "approved", approved_by: tenantAdminId }]);

    const workspaceMembership = await pool.query(
      "SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
      [created.workspaceId, tenantAdminId]
    );
    expect(workspaceMembership.rows).toEqual([{ role: "admin" }]);

    const audit = await pool.query(
      "SELECT action FROM saas_control_plane_audit WHERE tenant_id = $1 ORDER BY occurred_at, action",
      [registered.tenantId]
    );
    expect(audit.rows.map((row) => row.action).sort()).toEqual([
      "tenant.activated",
      "tenant.registration.pending",
      "workspace.provisioned"
    ].sort());
  });

  it("keeps activation denied when no independent Platform Operator grant exists", async () => {
    const tenantAdminId = "w4-greenfield-no-operator-" + randomUUID();
    const registered = await registerTenant({
      actorUserId: tenantAdminId,
      name: "Synthetic Tenant Without Operator"
    });

    await expect(provisionFirstWorkspace({
      actorUserId: tenantAdminId,
      name: "Must not exist before activation"
    })).rejects.toThrow("Active Tenant Admin membership required");

    await expect(activateTenant({
      actorUserId: "w4-no-platform-grant-" + randomUUID(),
      tenantId: registered.tenantId
    })).rejects.toThrow("Active platform operator grant required");

    const tenant = await pool.query(
      "SELECT status, generation_epoch FROM saas_tenants WHERE id = $1",
      [registered.tenantId]
    );
    expect(tenant.rows).toEqual([{ status: "pending", generation_epoch: "1" }]);
  });
});
