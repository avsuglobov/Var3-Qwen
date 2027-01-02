import { describe, expect, it } from "vitest";
import { runWithWorkspace, workspaceContext } from "@/lib/server/workspaces/context";

describe("runWithWorkspace authorization context inheritance", () => {
  const tenant = "00000000-0000-4000-8000-000000000123";


  it("preserves the verified W-3 generation for the same worker Workspace and clears it on a scope switch", () => {
    runWithWorkspace("ws-a", () => {
      expect(workspaceContext()).toMatchObject({
        tenantId: tenant, scopeGenerationEpoch: 9, actorType: "system_worker"
      });
      runWithWorkspace("ws-b", () => {
        expect(workspaceContext()).toEqual({ workspaceId: "ws-b", userId: null, role: null });
      });
    }, {
      userId: null, role: null, tenantId: tenant,
      scopeGenerationEpoch: 9, actorType: "system_worker"
    });
  });

  it("inherits Tenant identity and role for the same Workspace and principal", () => {
    runWithWorkspace("ws-a", () => {
      runWithWorkspace("ws-a", () => {
        expect(workspaceContext()).toMatchObject({
          workspaceId: "ws-a", userId: "user-a", role: "admin",
          tenantId: tenant, tenantRole: "tenant_admin"
        });
      });
    }, { userId: "user-a", role: "admin", tenantId: tenant, tenantRole: "tenant_admin" });
  });

  it("clears the previous principal and Tenant authorization when Workspace changes", () => {
    runWithWorkspace("ws-a", () => {
      runWithWorkspace("ws-b", () => {
        expect(workspaceContext()).toEqual({ workspaceId: "ws-b", userId: null, role: null });
      });
    }, { userId: "user-a", role: "admin", tenantId: tenant, tenantRole: "tenant_admin" });
  });

  it("does not transfer Tenant authorization to another principal in the same Workspace", () => {
    runWithWorkspace("ws-a", () => {
      runWithWorkspace("ws-a", () => {
        expect(workspaceContext()).toEqual({ workspaceId: "ws-a", userId: "user-b", role: "viewer" });
      }, { userId: "user-b", role: "viewer" });
    }, { userId: "user-a", role: "admin", tenantId: tenant, tenantRole: "tenant_admin" });
  });

  it("keeps Tenant and Workspace identity isolated across concurrent async requests", async () => {
    const [first, second] = await Promise.all([
      runWithWorkspace("ws-a", async () => {
        await new Promise((resolve) => setTimeout(resolve, 15));
        return workspaceContext();
      }, { userId: "user-a", role: "admin", tenantId: "tenant-a", tenantRole: "tenant_admin" }),
      runWithWorkspace("ws-b", async () => {
        await Promise.resolve();
        return workspaceContext();
      }, { userId: "user-b", role: "viewer", tenantId: "tenant-b", tenantRole: "member" })
    ]);

    expect(first).toMatchObject({
      workspaceId: "ws-a", userId: "user-a", role: "admin",
      tenantId: "tenant-a", tenantRole: "tenant_admin"
    });
    expect(second).toMatchObject({
      workspaceId: "ws-b", userId: "user-b", role: "viewer",
      tenantId: "tenant-b", tenantRole: "member"
    });
  });

  it("accepts explicitly supplied Tenant authorization for the nested principal", () => {
    runWithWorkspace("ws-a", () => {
      runWithWorkspace("ws-a", () => {
        expect(workspaceContext()).toMatchObject({ userId: "user-b", tenantId: "tenant-b", tenantRole: "member" });
      }, { userId: "user-b", role: "manager", tenantId: "tenant-b", tenantRole: "member" });
    }, { userId: "user-a", role: "admin", tenantId: tenant, tenantRole: "tenant_admin" });
  });
});
