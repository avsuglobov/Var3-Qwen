import { beforeEach, describe, expect, it, vi } from "vitest";

const { query, transaction } = vi.hoisted(() => {
  const query = vi.fn();
  const transaction = vi.fn(async (work: (client: { query: typeof query }) => Promise<unknown>) =>
    work({ query })
  );
  return { query, transaction };
});

vi.mock("@/lib/server/store", () => ({
  getServerStore: () => ({ driver: { name: "postgres", transaction } })
}));

import {
  approveWorkspaceMapping,
  changeTenantStatus,
  createTenantWithAdmin,
  registerWorkspaceMapping,
  setTenantMembership,
  provisionTenantWorkspace
} from "@/lib/server/tenant-control-plane";

describe("W-3.1 transactional Tenant control-plane services", () => {
  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue({ rows: [] });
    transaction.mockClear();
  });

  it("denies control-plane mutation when the actor has no active operator grant", async () => {
    await expect(changeTenantStatus({
      actorUserId: "ungranted-user",
      tenantId: "tenant-1",
      status: "suspended"
    })).rejects.toThrow("Active platform operator grant required");
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain("saas_platform_operator_grants");
  });

  it("creates a pending Tenant, initial Tenant Admin, and audit in one transaction", async () => {
    query.mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] });
    const result = await createTenantWithAdmin({
      actorUserId: "operator-1",
      name: "Example Company",
      adminUserId: "user-1"
    });
    expect(result.tenantId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(4);
    expect(query.mock.calls[0][0]).toContain("saas_platform_operator_grants");
    expect(query.mock.calls[1][0]).toContain("INSERT INTO saas_tenants");
    expect(query.mock.calls[2][0]).toContain("INSERT INTO saas_tenant_memberships");
    expect(query.mock.calls[3][0]).toContain("INSERT INTO saas_control_plane_audit");
  });

  it("records lifecycle changes in the same transaction", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] })
      .mockResolvedValueOnce({ rows: [{ status: "active", generation_epoch: "4" }] })
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", generation_epoch: "5" }] });
    await changeTenantStatus({ actorUserId: "operator-1", tenantId: "tenant-1", status: "suspended" });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(5);
    expect(query.mock.calls[0][0]).toContain("saas_platform_operator_grants");
    expect(query.mock.calls[1][0]).toContain("FOR UPDATE");
    expect(query.mock.calls[2][0]).toContain("generation_epoch = generation_epoch + 1");
    expect(query.mock.calls[3][0]).toContain("UPDATE saas_tenant_workspaces");
    expect(query.mock.calls[4][0]).toContain("saas_control_plane_audit");
  });


  it("requires an active Tenant Admin and refreshes membership generations when activating", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] })
      .mockResolvedValueOnce({ rows: [{ status: "suspended", generation_epoch: "7" }] })
      .mockResolvedValueOnce({ rows: [{ user_id: "admin-1" }] })
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", generation_epoch: "8" }] });
    await changeTenantStatus({ actorUserId: "operator-1", tenantId: "tenant-1", status: "active" });
    expect(query.mock.calls[2][0]).toContain("role = 'tenant_admin'");
    expect(query.mock.calls[3][0]).toContain("generation_epoch = generation_epoch + 1");
    expect(query.mock.calls[4][0]).toContain("scope_generation_epoch = $2");
    expect(query.mock.calls[5][0]).toContain("mapping_state = 'pending_review'");
    expect(query.mock.calls[6][0]).toContain("saas_control_plane_audit");
  });

  it("does not activate a Tenant without an active Tenant Admin", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] })
      .mockResolvedValueOnce({ rows: [{ status: "pending", generation_epoch: "1" }] })
      .mockResolvedValueOnce({ rows: [] });
    await expect(changeTenantStatus({
      actorUserId: "operator-1", tenantId: "tenant-1", status: "active"
    })).rejects.toThrow("active Tenant Admin");
    expect(query).toHaveBeenCalledTimes(3);
  });

  it("keeps new Workspace mappings pending review", async () => {
    query.mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] }).mockResolvedValueOnce({ rows: [] });
    await registerWorkspaceMapping({
      actorUserId: "operator-1",
      tenantId: "tenant-1",
      workspaceId: "ws-legacy-1"
    });
    expect(query.mock.calls[0][0]).toContain("saas_platform_operator_grants");
    expect(query.mock.calls[2][0]).toContain("'pending_review'");
    expect(query.mock.calls[3][0]).toContain("saas_control_plane_audit");
  });

  it("requires a pending mapping and records its explicit approval reference", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] })
      .mockResolvedValueOnce({ rows: [{ workspace_id: "ws-legacy-1" }] });
    await approveWorkspaceMapping({
      actorUserId: "operator-1",
      tenantId: "tenant-1",
      workspaceId: "ws-legacy-1",
      approvalReference: "OAD-01-approved-map-v1"
    });
    expect(query.mock.calls[0][0]).toContain("saas_platform_operator_grants");
    expect(query.mock.calls[1][0]).toContain("mapping_state = 'approved'");
    expect(query.mock.calls[1][0]).toContain("scope_generation_epoch = t.generation_epoch");
    expect(query.mock.calls[2][0]).toContain("saas_control_plane_audit");
    expect(query.mock.calls[2][1]?.[7]).toContain("OAD-01-approved-map-v1");
  });

  it("versions membership changes and audits the result", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] })
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", status: "active" }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ version: 2 }] });
    await setTenantMembership({
      actorUserId: "operator-1",
      tenantId: "tenant-1",
      userId: "user-2",
      role: "member",
      status: "revoked"
    });
    expect(query.mock.calls[0][0]).toContain("saas_platform_operator_grants");
    expect(query.mock.calls[1][0]).toContain("FROM saas_tenants");
    expect(query.mock.calls[2][0]).toContain("FOR UPDATE");
    expect(query.mock.calls[3][0]).toContain("scope_generation_epoch = EXCLUDED.scope_generation_epoch");
    expect(query.mock.calls[3][0]).toContain("version = saas_tenant_memberships.version + 1");
    expect(query.mock.calls[4][0]).toContain("saas_control_plane_audit");
  });

  it("treats a repeated identical membership revoke as an idempotent delivery", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ user_id: "operator-1" }] })
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", status: "active", generation_epoch: "9" }] })
      .mockResolvedValueOnce({ rows: [{ role: "member", status: "revoked", scope_generation_epoch: "9" }] });

    await setTenantMembership({
      actorUserId: "operator-1",
      tenantId: "tenant-1",
      userId: "user-2",
      role: "member",
      status: "revoked"
    });

    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[1][0]).toContain("generation_epoch");
    expect(query.mock.calls[2][0]).toContain("scope_generation_epoch");
  });

  it("prevents revoking the last active Tenant Admin", async () => {
    query
      .mockResolvedValueOnce({ rows: [{ user_id: "tenant-admin-1" }] })
      .mockResolvedValueOnce({ rows: [{ id: "tenant-1", status: "active" }] })
      .mockResolvedValueOnce({ rows: [{ role: "tenant_admin", status: "active" }] })
      .mockResolvedValueOnce({ rows: [{ count: 1 }] });
    await expect(setTenantMembership({
      actorUserId: "operator-1",
      tenantId: "tenant-1",
      userId: "tenant-admin-1",
      role: "member",
      status: "revoked"
    })).rejects.toThrow("last active Tenant Admin");
    expect(query).toHaveBeenCalledTimes(4);
  });

  it("rejects attempts to map the shared compatibility Workspace", async () => {
    await expect(registerWorkspaceMapping({
      actorUserId: "operator-1",
      tenantId: "tenant-1",
      workspaceId: "default"
    })).rejects.toThrow("compatibility default Workspace");
    expect(transaction).not.toHaveBeenCalled();
  });
});


describe("W-4.2 atomic Tenant Workspace provisioning", () => {
  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue({ rows: [] });
    transaction.mockClear();
  });

  it("creates Workspace, initial admin, approved Tenant mapping and audit in one transaction", async () => {
    query.mockResolvedValueOnce({ rows: [{ id: "tenant-1" }] });
    const result = await provisionTenantWorkspace({
      actorUserId: "tenant-admin-1",
      tenantId: "tenant-1",
      name: "Customer Workspace"
    });

    expect(result.workspaceId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(result.slug).toMatch(/^ws-[0-9a-f]{8}$/i);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(5);
    expect(query.mock.calls[0][0]).toContain("tm.role = 'tenant_admin'");
    expect(query.mock.calls[0][0]).toContain("FOR UPDATE OF t, tm");
    expect(query.mock.calls[0][0]).toContain("tm.scope_generation_epoch = t.generation_epoch");
    expect(query.mock.calls[1][0]).toContain("INSERT INTO workspaces");
    expect(query.mock.calls[2][0]).toContain("INSERT INTO workspace_members");
    expect(query.mock.calls[3][0]).toContain("'approved'");
    expect(query.mock.calls[3][0]).toContain("scope_generation_epoch");
    expect(query.mock.calls[4][0]).toContain("saas_control_plane_audit");
    expect(query.mock.calls[4][1]?.[4]).toBe("workspace.provisioned");
  });

  it("denies provisioning without active Tenant Admin authority before any writes", async () => {
    await expect(provisionTenantWorkspace({
      actorUserId: "workspace-admin-only",
      tenantId: "tenant-1",
      name: "Forbidden Workspace"
    })).rejects.toThrow("Active Tenant Admin membership required");
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid names before opening a transaction", async () => {
    await expect(provisionTenantWorkspace({
      actorUserId: "tenant-admin-1",
      tenantId: "tenant-1",
      name: "   "
    })).rejects.toThrow("Invalid name");
    expect(transaction).not.toHaveBeenCalled();
  });
});
