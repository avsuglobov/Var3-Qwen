import { beforeEach, describe, expect, it, vi } from "vitest";

const { query, transaction } = vi.hoisted(() => {
  const query = vi.fn();
  const transaction = vi.fn(async (work: (client: { query: typeof query }) => Promise<unknown>) => work({ query }));
  return { query, transaction };
});
vi.mock("@/lib/server/store", () => ({
  getServerStore: () => ({ driver: { name: "postgres", transaction } })
}));
import { registerGreenfieldTenant } from "@/lib/server/tenant-registration";

describe("Greenfield Tenant registration", () => {
  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue({ rows: [] });
    transaction.mockClear();
  });

  it("atomically creates a pending Tenant, initial Tenant Admin and audit", async () => {
    const result = await registerGreenfieldTenant({ actorUserId: "user-1", name: "Example Company" });
    expect(result.tenantId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(result).toMatchObject({ generationEpoch: 1, status: "pending" });
    expect(transaction).toHaveBeenCalledTimes(1);
    // Five statements: advisory lock, duplicate-membership guard, Tenant,
    // initial Tenant Admin membership, and audit record.
    expect(query).toHaveBeenCalledTimes(5);
    expect(query.mock.calls[0][0]).toContain("pg_advisory_xact_lock");
    expect(query.mock.calls[1][0]).toContain("saas_tenant_memberships");
    expect(query.mock.calls[2][0]).toContain("saas_tenants");
    expect(query.mock.calls[2][0]).toContain("generation_epoch");
    expect(query.mock.calls[3][0]).toContain("saas_tenant_memberships");
    expect(query.mock.calls[4][0]).toContain("tenant.registration.pending");
    expect(query.mock.calls[4][0]).toContain("$5::text");
    expect(query.mock.calls[4][1][1]).toBe("user-1");
    expect(query.mock.calls[4][1][2]).toMatch(/^[0-9a-f-]{36}$/i);
    expect(query.mock.calls[4][1][4]).toBe(result.tenantId);
  });

  it("returns the existing Tenant on retry without creating another Tenant", async () => {
    query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
      rows: [{ tenant_id: "existing-tenant", name: "Original Company", status: "pending", generation_epoch: 1 }]
    });
    const result = await registerGreenfieldTenant({ actorUserId: "user-1", name: "Retry name is ignored" });
    expect(result).toEqual({
      tenantId: "existing-tenant", name: "Original Company", status: "pending", generationEpoch: 1, replayed: true
    });
    expect(query).toHaveBeenCalledTimes(2);
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid names before opening a transaction", async () => {
    await expect(registerGreenfieldTenant({ actorUserId: "user-1", name: " " })).rejects.toThrow("Invalid name");
    expect(transaction).not.toHaveBeenCalled();
  });

  it("does not commit when the audit insert fails", async () => {
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("saas_control_plane_audit")) throw new Error("audit unavailable");
      return { rows: [] };
    });
    await expect(registerGreenfieldTenant({ actorUserId: "user-1", name: "Example Company" })).rejects.toThrow("audit unavailable");
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});
