import { beforeEach, describe, expect, it, vi } from "vitest";

const { query, transaction } = vi.hoisted(() => {
  const query = vi.fn();
  const transaction = vi.fn(async (work: (client: { query: typeof query }) => Promise<unknown>) => work({ query }));
  return { query, transaction };
});
vi.mock("@/lib/server/store", () => ({
  getServerStore: () => ({ driver: { name: "postgres", transaction } })
}));
import { activatePendingTenant } from "@/lib/server/tenant-activation";

describe("Platform Operator Tenant activation", () => {
  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue({ rows: [], rowCount: 0 });
    transaction.mockClear();
  });

  it("activates only a pending Tenant and advances every membership epoch atomically", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] })
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", status: "pending", generation_epoch: "1" }] })
      .mockResolvedValueOnce({ rows: [{ user_id: "admin-1", role: "tenant_admin", status: "active" }] })
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", generation_epoch: "2" }] })
      .mockResolvedValueOnce({ rows: [{ user_id: "admin-1" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const result = await activatePendingTenant({ actorUserId: "operator-1", tenantId: "tenant-1" });

    expect(result).toEqual({
      tenantId: "tenant-1",
      status: "active",
      generationEpoch: 2,
      membershipsUpdated: 1
    });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(7);
    expect(query.mock.calls[0][0]).toContain("saas_platform_operator_grants");
    expect(query.mock.calls[0][0]).toContain("FOR SHARE");
    expect(query.mock.calls[1][0]).toContain("FROM saas_tenants");
    expect(query.mock.calls[1][0]).toContain("FOR UPDATE");
    expect(query.mock.calls[2][0]).toContain("FROM saas_tenant_memberships");
    expect(query.mock.calls[2][0]).toContain("FOR UPDATE");
    expect(query.mock.calls[3][0]).toContain("status = 'pending'");
    expect(query.mock.calls[3][1]).toEqual(["tenant-1", "2", "1"]);
    expect(query.mock.calls[4][0]).toContain("scope_generation_epoch = $2");
    expect(query.mock.calls[4][0]).toContain("version = version + 1");
    expect(query.mock.calls[4][1]).toEqual(["tenant-1", "2"]);
    expect(query.mock.calls[5][0]).toContain("UPDATE saas_tenant_workspaces");
    expect(query.mock.calls[5][0]).toContain("mapping_state = 'pending_review'");
    expect(query.mock.calls[6][0]).toContain("tenant.activated");
    expect(query.mock.calls[6][0]).toContain("$5::text");
    expect(query.mock.calls[6][1][1]).toBe("operator-1");
    expect(query.mock.calls[6][1][2]).toBe("tenant-1");
    expect(query.mock.calls[6][1][4]).toBe("tenant-1");
  });

  it("invalidates stale approved Workspace mappings when activating a Tenant", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] })
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", status: "pending", generation_epoch: "3" }] })
      .mockResolvedValueOnce({ rows: [{ user_id: "admin-1", role: "tenant_admin", status: "active" }] })
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", generation_epoch: "4" }] })
      .mockResolvedValueOnce({ rows: [{ user_id: "admin-1" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    await activatePendingTenant({ actorUserId: "operator-1", tenantId: "tenant-1" });

    expect(query.mock.calls[5][0]).toContain("scope_generation_epoch <> $2");
    expect(query.mock.calls[5][1]).toEqual(["tenant-1", "4"]);
    expect(query.mock.calls[5][0]).toContain("approved_at = NULL");
    expect(query.mock.calls[6][0]).toContain("tenant.activated");
  });

  it("denies an actor without an active independent Platform Operator grant", async () => {
    await expect(activatePendingTenant({ actorUserId: "ordinary-user", tenantId: "tenant-1" }))
      .rejects.toThrow("Active platform operator grant required");
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain("saas_platform_operator_grants");
  });

  it("does not mutate when the Tenant does not exist", async () => {
    query.mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] });
    await expect(activatePendingTenant({ actorUserId: "operator-1", tenantId: "missing" }))
      .rejects.toThrow("Tenant not found");
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("rejects active, suspended, or closed Tenants without mutation", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] })
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", status: "active", generation_epoch: "2" }] });
    await expect(activatePendingTenant({ actorUserId: "operator-1", tenantId: "tenant-1" }))
      .rejects.toThrow("Tenant is not pending");
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("refuses activation when no active Tenant Admin remains", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] })
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", status: "pending", generation_epoch: "1" }] })
      .mockResolvedValueOnce({ rows: [{ user_id: "admin-1", role: "tenant_admin", status: "revoked" }] });
    await expect(activatePendingTenant({ actorUserId: "operator-1", tenantId: "tenant-1" }))
      .rejects.toThrow("at least one active Tenant Admin");
    expect(query).toHaveBeenCalledTimes(3);
  });

  it("rolls back activation if the mandatory audit insert fails", async () => {
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("saas_platform_operator_grants")) return { rows: [{ user_id: "operator-1" }] };
      if (sql.includes("FROM saas_tenants")) return { rows: [{ id: "tenant-1", status: "pending", generation_epoch: "1" }] };
      if (sql.includes("FROM saas_tenant_memberships")) return { rows: [{ user_id: "admin-1", role: "tenant_admin", status: "active" }] };
      if (sql.includes("UPDATE saas_tenants")) return { rows: [{ id: "tenant-1", generation_epoch: "2" }] };
      if (sql.includes("UPDATE saas_tenant_memberships")) return { rows: [{ user_id: "admin-1" }], rowCount: 1 };
      if (sql.includes("saas_control_plane_audit")) throw new Error("audit unavailable");
      return { rows: [] };
    });
    await expect(activatePendingTenant({ actorUserId: "operator-1", tenantId: "tenant-1" }))
      .rejects.toThrow("audit unavailable");
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(7);
  });

  it("rejects unsafe generation epoch values", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] })
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", status: "pending", generation_epoch: String(Number.MAX_SAFE_INTEGER) }] })
      .mockResolvedValueOnce({ rows: [{ user_id: "admin-1", role: "tenant_admin", status: "active" }] });
    await expect(activatePendingTenant({ actorUserId: "operator-1", tenantId: "tenant-1" }))
      .rejects.toThrow("generation epoch exceeds");
    expect(query).toHaveBeenCalledTimes(3);
  });
});
