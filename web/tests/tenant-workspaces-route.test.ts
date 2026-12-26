import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  guardSessionApi: vi.fn(async () => null as Response | null),
  sessionContextOf: vi.fn(),
  listRuntimeTenantWorkspaces: vi.fn(async () => [{
    id: "ws-tenant-a",
    name: "Tenant A",
    slug: "tenant-a",
    plan: "pro",
    createdAt: "2026-12-22T00:00:00.000Z"
  }]),
  resolveRuntimeTenantLifecycle: vi.fn(async () => ({
    kind: "workspace_selection_required" as const,
    tenantStatus: "active" as const,
    tenantRole: "tenant_admin" as const,
    capabilities: { canProvisionFirstWorkspace: false, canCreateWorkspace: false }
  }))
}));

vi.mock("@/lib/server/auth", () => ({
  guardSessionApi: mocks.guardSessionApi,
  sessionContextOf: mocks.sessionContextOf
}));

vi.mock("@/lib/server/tenant-context-store", () => ({
  listRuntimeTenantWorkspaces: mocks.listRuntimeTenantWorkspaces,
  resolveRuntimeTenantLifecycle: mocks.resolveRuntimeTenantLifecycle
}));

import { GET } from "@/app/api/workspaces/route";

describe("GET /api/workspaces Tenant discovery", () => {
  it("does not imply the default Workspace is active when a session has no selected Workspace", async () => {
    mocks.sessionContextOf.mockReturnValue({
      user: { id: "tenant-admin" },
      session: { workspaceId: null }
    });

    const response = await GET(new Request("http://x/api/workspaces"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      workspaces: [{ id: "ws-tenant-a" }],
      activeWorkspaceId: null,
      defaultWorkspaceId: "default"
    });
    expect(mocks.listRuntimeTenantWorkspaces).toHaveBeenCalledWith("tenant-admin");
  });

  it("returns no Workspace discovery when no authenticated session context exists", async () => {
    mocks.sessionContextOf.mockReturnValue(null);
    const response = await GET(new Request("http://x/api/workspaces"));
    await expect(response.json()).resolves.toMatchObject({
      workspaces: [],
      activeWorkspaceId: null,
      defaultWorkspaceId: "default"
    });
    expect(mocks.listRuntimeTenantWorkspaces).not.toHaveBeenCalled();
  });
});
