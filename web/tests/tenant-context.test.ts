import { describe, expect, it, vi } from "vitest";
import { resolveActiveTenantWorkerWorkspace, resolvePublicRouteTenantIdentity, resolvePublicRouteTenantWorkspace, resolveTenantRequestContext, type TenantContextQuery } from "@/lib/server/tenant-context";

function dbWith(rows: Record<string, unknown>[]): TenantContextQuery {
  return { query: vi.fn().mockResolvedValue({ rows }) };
}

describe("W-3.1 durable Tenant request context", () => {
  it("resolves an approved active Tenant member with Workspace membership", async () => {
    const db = dbWith([{ tenant_id: "00000000-0000-4000-8000-000000000001", tenant_role: "member", workspace_role: "manager", scope_generation_epoch: 7 }]);
    await expect(resolveTenantRequestContext(db, "user-1", "ws-client-1")).resolves.toEqual({
      userId: "user-1",
      tenantId: "00000000-0000-4000-8000-000000000001",
      workspaceId: "ws-client-1",
      tenantRole: "member",
      workspaceRole: "manager",
      scopeGenerationEpoch: 7
    });
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("tw.mapping_state = 'approved'"), ["user-1", "ws-client-1"]);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("t.status = 'active'"), ["user-1", "ws-client-1"]);
  });

  it("requires the membership scope epoch to match the Tenant generation epoch", async () => {
    const db = dbWith([]);
    await expect(resolveTenantRequestContext(db, "user-1", "ws-client-1")).resolves.toBeNull();
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("tm.scope_generation_epoch = t.generation_epoch"), ["user-1", "ws-client-1"]);
  });

  it("allows Tenant Admin across mapped Workspaces without a Workspace membership row", async () => {
    const db = dbWith([{ tenant_id: "tenant-1", tenant_role: "tenant_admin", workspace_role: null }]);
    await expect(resolveTenantRequestContext(db, "admin-1", "ws-client-2")).resolves.toMatchObject({
      tenantRole: "tenant_admin",
      workspaceRole: "admin"
    });
  });

  it("denies missing membership, unapproved mappings, and inactive Tenants", async () => {
    const db = dbWith([]);
    await expect(resolveTenantRequestContext(db, "user-1", "ws-client-1")).resolves.toBeNull();
  });

  it("does not resolve the shared default compatibility Workspace as a Tenant", async () => {
    const db = dbWith([{ tenant_id: "tenant-1", tenant_role: "tenant_admin", workspace_role: null }]);
    await expect(resolveTenantRequestContext(db, "admin-1", "default")).resolves.toBeNull();
    expect(db.query).not.toHaveBeenCalled();
  });

  it("fails closed on database errors rather than granting legacy roles", async () => {
    const db: TenantContextQuery = { query: vi.fn().mockRejectedValue(new Error("database unavailable")) };
    await expect(resolveTenantRequestContext(db, "user-1", "ws-client-1")).rejects.toThrow("database unavailable");
  });
});


describe("W-3.1 public resource Tenant mapping", () => {
  it("allows only an approved mapping whose owning Tenant is active", async () => {
    const db = dbWith([{ workspace_id: "ws-public-1" }]);
    await expect(resolvePublicRouteTenantWorkspace(db, "ws-public-1")).resolves.toBe("ws-public-1");
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining("tw.mapping_state = 'approved'"),
      ["ws-public-1"]
    );
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining("t.status = 'active'"),
      ["ws-public-1"]
    );
  });

  it("returns server-resolved Tenant identity only for approved active lifecycle", async () => {
    const db = dbWith([{ workspace_id: "ws-widget-1", tenant_id: "tenant-1" }]);
    await expect(resolvePublicRouteTenantIdentity(db, "ws-widget-1")).resolves.toEqual({
      workspaceId: "ws-widget-1", tenantId: "tenant-1"
    });
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining("t.lifecycle_state = 'active'"),
      ["ws-widget-1"]
    );
  });

  it("denies missing, pending, suspended, malformed and default mappings", async () => {
    const db = dbWith([]);
    await expect(resolvePublicRouteTenantWorkspace(db, "ws-pending")).resolves.toBeNull();
    await expect(resolvePublicRouteTenantWorkspace(db, "ws-suspended")).resolves.toBeNull();
    await expect(resolvePublicRouteTenantWorkspace(db, "default")).resolves.toBeNull();
    await expect(resolvePublicRouteTenantWorkspace(db, "")).resolves.toBeNull();
    await expect(resolvePublicRouteTenantWorkspace(db, "invalid workspace id")).resolves.toBeNull();
    expect(db.query).toHaveBeenCalledTimes(2);
  });

  it("propagates database failures so callers cannot fall back to default", async () => {
    const db: TenantContextQuery = { query: vi.fn().mockRejectedValue(new Error("database unavailable")) };
    await expect(resolvePublicRouteTenantWorkspace(db, "ws-public-1")).rejects.toThrow("database unavailable");
  });
});


describe("CORE worker Tenant lifecycle fence", () => {
  it("resolves only active lifecycle Tenants with approved Workspace mappings", async () => {
    const db = dbWith([{ workspace_id: "ws-worker-a", tenant_id: "tenant-a", scope_generation_epoch: 2 }]);
    await expect(resolveActiveTenantWorkerWorkspace(db, "ws-worker-a")).resolves.toEqual({
      workspaceId: "ws-worker-a", tenantId: "tenant-a", scopeGenerationEpoch: 2
    });
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("tw.mapping_state = 'approved'"), ["ws-worker-a"]);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("t.status = 'active'"), ["ws-worker-a"]);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("t.lifecycle_state = 'active'"), ["ws-worker-a"]);
  });

  it.each(["default", "", "invalid workspace"])("does not resolve invalid worker Workspace %j", async (workspaceId) => {
    const db = dbWith([{ workspace_id: workspaceId, tenant_id: "tenant-a" }]);
    await expect(resolveActiveTenantWorkerWorkspace(db, workspaceId)).resolves.toBeNull();
    expect(db.query).not.toHaveBeenCalled();
  });

  it("denies missing, suspended lifecycle and pending mapping results", async () => {
    const db = dbWith([]);
    await expect(resolveActiveTenantWorkerWorkspace(db, "ws-worker-a")).resolves.toBeNull();
  });
});
