import { beforeEach, describe, expect, it, vi } from "vitest";

const { query, transaction } = vi.hoisted(() => {
  const query = vi.fn();
  const transaction = vi.fn(async (work: (client: { query: typeof query }) => Promise<unknown>) => work({ query }));
  return { query, transaction };
});
vi.mock("@/lib/server/store", () => ({
  getServerStore: () => ({ driver: { name: "postgres", transaction } })
}));

import { provisionFirstTenantWorkspace } from "@/lib/server/tenant-first-workspace";

describe("Greenfield first Workspace provisioning", () => {
  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue({ rows: [] });
    transaction.mockClear();
  });

  it("creates Workspace, Workspace Admin, approved mapping and audit in one transaction", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", status: "active" }] })
      .mockResolvedValueOnce({ rows: [] });
    const result = await provisionFirstTenantWorkspace({ actorUserId: "tenant-admin-1", name: "First Workspace" });
    expect(result).toMatchObject({ tenantId: "tenant-1", name: "First Workspace", replayed: false });
    expect(result.workspaceId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(6);
    expect(query.mock.calls[0][0]).toContain("tm.role = 'tenant_admin'");
    expect(query.mock.calls[0][0]).toContain("t.status = 'active'");
    expect(query.mock.calls[0][0]).toContain("tm.scope_generation_epoch = t.generation_epoch");
    expect(query.mock.calls[0][0]).toContain("FOR UPDATE OF t, tm");
    expect(query.mock.calls[1][0]).toContain("mapping_state = 'approved'");
    expect(query.mock.calls[1][0]).toContain("tw.scope_generation_epoch = t.generation_epoch");
    expect(query.mock.calls[1][0]).toContain("t.status = 'active'");
    expect(query.mock.calls[1][0]).toContain("FOR UPDATE OF tw, t, w");
    expect(query.mock.calls[2][0]).toContain("INSERT INTO workspaces");
    expect(query.mock.calls[3][0]).toContain("INSERT INTO workspace_members");
    expect(query.mock.calls[4][0]).toContain("'approved'");
    expect(query.mock.calls[5][0]).toContain("workspace.provisioned");
    expect(query.mock.calls[2][1][0]).not.toBe("default");
  });

  it("recovers the same Workspace on retry without creating another one", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", status: "active" }] })
      .mockResolvedValueOnce({ rows: [{ id: "workspace-1", name: "First Workspace", slug: "ws-12345678" }] });
    const result = await provisionFirstTenantWorkspace({ actorUserId: "tenant-admin-1", name: "Ignored retry name" });
    expect(result).toMatchObject({
      tenantId: "tenant-1", workspaceId: "workspace-1", name: "First Workspace",
      slug: "ws-12345678", replayed: true
    });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("denies missing or pending Tenant authority before writes", async () => {
    await expect(provisionFirstTenantWorkspace({ actorUserId: "user-1", name: "Denied" }))
      .rejects.toThrow("Active Tenant Admin membership required");
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("fails closed when the account has ambiguous active Tenant scope", async () => {
    query.mockResolvedValueOnce({ rows: [{ id: "tenant-1" }, { id: "tenant-2" }] });
    await expect(provisionFirstTenantWorkspace({ actorUserId: "user-1", name: "Denied" }))
      .rejects.toThrow("Ambiguous active Tenant Admin scope");
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("does not map or use the compatibility default Workspace", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", status: "active" }] })
      .mockResolvedValueOnce({ rows: [] });
    await provisionFirstTenantWorkspace({ actorUserId: "tenant-admin-1", name: "Customer" });
    expect(query.mock.calls[1][0]).toContain("workspace_id <> 'default'");
    expect(query.mock.calls[2][1][0]).not.toBe("default");
  });
});
