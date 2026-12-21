import { describe, expect, it, vi } from "vitest";
import { requireTenantContext, TenantContextRequiredError } from "@/lib/server/workspaces/context";
import {
  TenantMembershipDeniedError,
  withTenantWorkspaceAccess,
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
  const withVerifiedMembership = vi.fn(<T>(
    _input: TenantMembershipLookup,
    use: (record: TenantMembershipRecord | null) => Promise<T>
  ): Promise<T> => use(record));
  return { withVerifiedMembership };
}

const inactiveCases: Array<[string, Partial<TenantMembershipRecord>]> = [
  ["disabled user", { userStatus: "disabled" }],
  ["suspended tenant", { tenantStatus: "suspended" }],
  ["degraded tenant control", { tenantControlStatus: "degraded" }],
  ["invited tenant membership", { tenantMembershipStatus: "invited" }],
  ["archived workspace", { workspaceStatus: "archived" }],
  ["quarantined workspace control", { workspaceControlStatus: "quarantined" }],
  ["suspended workspace membership", { workspaceMembershipStatus: "suspended" }]
];

describe("Tenant membership transaction contract", () => {
  it("rejects malformed or legacy identifiers before opening a provider transaction", async () => {
    const repo = repository(activeRecord);
    await expect(withTenantWorkspaceAccess(
      repo,
      { ...input, workspaceId: "ws-legacy-123" },
      async () => "unexpected"
    )).rejects.toBeInstanceOf(TenantMembershipDeniedError);
    expect(repo.withVerifiedMembership).not.toHaveBeenCalled();
  });

  it("denies when no membership row exists and never invokes the operation", async () => {
    const operation = vi.fn(async () => "unexpected");
    await expect(withTenantWorkspaceAccess(repository(null), input, operation))
      .rejects.toBeInstanceOf(TenantMembershipDeniedError);
    expect(operation).not.toHaveBeenCalled();
  });

  it("denies a row whose ownership identifiers do not exactly match the requested scope", async () => {
    const repo = repository({ ...activeRecord, tenantId: "44444444-4444-4444-8444-444444444444" });
    await expect(withTenantWorkspaceAccess(repo, input, async () => "unexpected"))
      .rejects.toBeInstanceOf(TenantMembershipDeniedError);
  });

  it.each(inactiveCases)("denies %s", async (_label, patch) => {
    const repo = repository({ ...activeRecord, ...patch });
    await expect(withTenantWorkspaceAccess(repo, input, async () => "unexpected"))
      .rejects.toBeInstanceOf(TenantMembershipDeniedError);
  });

  it("uses the least-privileged role granted by BOTH membership layers", async () => {
    const repo = repository({ ...activeRecord, tenantRole: "tenant_admin", workspaceRole: "viewer" });
    await expect(withTenantWorkspaceAccess(repo, input, async (access) => access))
      .resolves.toMatchObject({
        ...input,
        role: "viewer",
        tenantRole: "tenant_admin",
        workspaceRole: "viewer"
      });
  });

  it("does not elevate a viewer tenant membership through workspace admin", async () => {
    const repo = repository({ ...activeRecord, tenantRole: "viewer", workspaceRole: "admin" });
    await expect(withTenantWorkspaceAccess(repo, input, async (access) => access.role))
      .resolves.toBe("viewer");
  });

  it("maps tenant_admin plus workspace manager to manager", async () => {
    const repo = repository({ ...activeRecord, tenantRole: "tenant_admin", workspaceRole: "manager" });
    await expect(withTenantWorkspaceAccess(repo, input, async (access) => access.role))
      .resolves.toBe("manager");
  });

  it("installs the Tenant context only during the provider transaction callback", async () => {
    let transactionActive = false;
    const repo: TenantMembershipRepository = {
      withVerifiedMembership: async <T>(
        _input: TenantMembershipLookup,
        use: (record: TenantMembershipRecord | null) => Promise<T>
      ): Promise<T> => {
        transactionActive = true;
        try {
          return await use(activeRecord);
        } finally {
          transactionActive = false;
        }
      }
    };
    await withTenantWorkspaceAccess(repo, input, async () => {
      expect(transactionActive).toBe(true);
      expect(requireTenantContext()).toMatchObject(input);
      await Promise.resolve();
      expect(requireTenantContext().tenantId).toBe(input.tenantId);
      return "ok";
    });
    expect(transactionActive).toBe(false);
    expect(() => requireTenantContext()).toThrow(TenantContextRequiredError);
  });

  it("propagates provider failures rather than falling back to legacy access", async () => {
    const failure = new Error("database unavailable");
    const repo: TenantMembershipRepository = {
      withVerifiedMembership: async <T>(
        _input: TenantMembershipLookup,
        _use: (record: TenantMembershipRecord | null) => Promise<T>
      ): Promise<T> => {
        throw failure;
      }
    };
    await expect(withTenantWorkspaceAccess(repo, input, async () => "unexpected"))
      .rejects.toBe(failure);
  });
});
