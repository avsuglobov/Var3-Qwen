import { describe, expect, it } from "vitest";
import { runWithWorkspace, workspaceContext } from "@/lib/server/workspaces/context";

describe("runWithWorkspace authorization context inheritance", () => {
  const tenant = "00000000-0000-4000-8000-000000000123";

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

  it("accepts explicitly supplied Tenant authorization for the nested principal", () => {
    runWithWorkspace("ws-a", () => {
      runWithWorkspace("ws-a", () => {
        expect(workspaceContext()).toMatchObject({ userId: "user-b", tenantId: "tenant-b", tenantRole: "member" });
      }, { userId: "user-b", role: "manager", tenantId: "tenant-b", tenantRole: "member" });
    }, { userId: "user-a", role: "admin", tenantId: tenant, tenantRole: "tenant_admin" });
  });
});
