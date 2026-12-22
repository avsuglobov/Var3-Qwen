import { describe, expect, it, vi } from "vitest";
import { resolveTenantRequestContext, type TenantContextQuery } from "@/lib/server/tenant-context";

function dbWith(rows: Record<string, unknown>[]): TenantContextQuery {
  return { query: vi.fn().mockResolvedValue({ rows }) };
}

describe("W-3.1 durable Tenant request context", () => {
  it("resolves an approved active Tenant member with Workspace membership", async () => {
    const db = dbWith([{ tenant_id: "00000000-0000-4000-8000-000000000001", tenant_role: "member", workspace_role: "manager" }]);
    await expect(resolveTenantRequestContext(db, "user-1", "ws-client-1")).resolves.toEqual({
      userId: "user-1",
      tenantId: "00000000-0000-4000-8000-000000000001",
      workspaceId: "ws-client-1",
      tenantRole: "member",
      workspaceRole: "manager"
    });
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("tw.mapping_state = 'approved'"), ["user-1", "ws-client-1"]);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("t.status = 'active'"), ["user-1", "ws-client-1"]);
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
