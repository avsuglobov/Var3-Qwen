import { describe, expect, it, vi } from "vitest";
import {
  TenantMembershipDeniedError,
  resolveTenantWorkspaceAccess,
  type TenantMembershipLookup,
  type TenantMembershipRecord,
  type TenantMembershipRepository
} from "@/lib/server/tenant/membership";

const input: TenantMembershipLookup = {
  tenantId: "11111111-1111-4111-8111-111111111111",
  workspaceId: "22222222-2222-4222-8222-222222222222",
  userId: "33333333-3333-4333-8333-333333333333"
};

const activeRecord: TenantMembershipRecord = {
  ...input,
  userStatus: "active",
  tenantStatus: "active",
  tenantControlStatus: "active",
  tenantMembershipStatus: "active",
  tenantRole: "tenant_admin",
  workspaceStatus: "active",
  workspaceControlStatus: "active",
  workspaceMembershipStatus: "active",
  workspaceRole: "admin"
};

function repository(record: TenantMembershipRecord | null): TenantMembershipRepository {
  return { findMembership: vi.fn().mockResolvedValue(record) };
}

describe("Tenant membership policy contract", () => {
  it("rejects malformed or legacy identifiers before calling the repository", async () => {
    const repo = repository(activeRecord);
    await expect(resolveTenantWorkspaceAccess(repo, { ...input, workspaceId: "ws-legacy-123" }))
      .rejects.toBeInstanceOf(TenantMembershipDeniedError);
    expect(repo.findMembership).not.toHaveBeenCalled();
  });

  it("denies when no membership row exists", async () => {
    await expect(resolveTenantWorkspaceAccess(repository(null), input))
      .rejects.toBeInstanceOf(TenantMembershipDeniedError);
  });

  it("denies a row whose ownership identifiers do not exactly match the requested scope", async () => {
    const repo = repository({ ...activeRecord, tenantId: "44444444-4444-4444-8444-444444444444" });
    await expect(resolveTenantWorkspaceAccess(repo, input))
      .rejects.toBeInstanceOf(TenantMembershipDeniedError);
  });

  it.each([
    ["disabled user", { userStatus: "disabled" }],
    ["suspended tenant", { tenantStatus: "suspended" }],
    ["degraded tenant control", { tenantControlStatus: "degraded" }],
    ["invited tenant membership", { tenantMembershipStatus: "invited" }],
    ["archived workspace", { workspaceStatus: "archived" }],
    ["quarantined workspace control", { workspaceControlStatus: "quarantined" }],
    ["suspended workspace membership", { workspaceMembershipStatus: "suspended" }]
  ] as const)("denies %s", async (_label, patch) => {
    const repo = repository({ ...activeRecord, ...patch });
    await expect(resolveTenantWorkspaceAccess(repo, input))
      .rejects.toBeInstanceOf(TenantMembershipDeniedError);
  });

  it("uses the least-privileged role granted by tenant and workspace memberships", async () => {
    const repo = repository({ ...activeRecord, tenantRole: "tenant_admin", workspaceRole: "viewer" });
    await expect(resolveTenantWorkspaceAccess(repo, input)).resolves.toMatchObject({
      ...input,
      role: "viewer",
      tenantRole: "tenant_admin",
      workspaceRole: "viewer"
    });
  });

  it("does not elevate a viewer tenant membership through workspace admin", async () => {
    const repo = repository({ ...activeRecord, tenantRole: "viewer", workspaceRole: "admin" });
    await expect(resolveTenantWorkspaceAccess(repo, input)).resolves.toMatchObject({ role: "viewer" });
  });

  it("maps tenant_admin plus workspace manager to manager", async () => {
    const repo = repository({ ...activeRecord, tenantRole: "tenant_admin", workspaceRole: "manager" });
    await expect(resolveTenantWorkspaceAccess(repo, input)).resolves.toMatchObject({ role: "manager" });
  });

  it("propagates repository failures so callers cannot fall back to legacy access", async () => {
    const failure = new Error("database unavailable");
    const repo: TenantMembershipRepository = {
      findMembership: vi.fn().mockRejectedValue(failure)
    };
    await expect(resolveTenantWorkspaceAccess(repo, input)).rejects.toBe(failure);
  });
});
