import { beforeEach, describe, expect, it, vi } from "vitest";

const { guard, session, list, lifecycle } = vi.hoisted(() => ({
  guard: vi.fn(), session: vi.fn(), list: vi.fn(), lifecycle: vi.fn()
}));
vi.mock("@/lib/server/auth", () => ({
  guardSessionApi: guard,
  guardTenantApi: vi.fn(),
  sessionContextOf: session
}));
vi.mock("@/lib/server/tenant-context-store", () => ({
  listRuntimeTenantWorkspaces: list,
  resolveRuntimeTenantLifecycle: lifecycle
}));

import { GET } from "@/app/api/workspaces/route";

describe("GET /api/workspaces lifecycle projection", () => {
  beforeEach(() => {
    guard.mockReset().mockResolvedValue(null);
    session.mockReset().mockReturnValue({
      user: { id: "user-1" },
      session: { workspaceId: null }
    });
    list.mockReset().mockResolvedValue([]);
    lifecycle.mockReset().mockResolvedValue({
      kind: "tenant_active_no_workspace",
      tenantStatus: "active",
      tenantRole: "tenant_admin",
      capabilities: { canProvisionFirstWorkspace: true, canCreateWorkspace: true }
    });
  });

  it("preserves legacy fields and appends the server-derived context", async () => {
    const response = await GET(new Request("http://localhost/api/workspaces"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      workspaces: [],
      activeWorkspaceId: null,
      defaultWorkspaceId: "default",
      context: { kind: "tenant_active_no_workspace", capabilities: { canProvisionFirstWorkspace: true } }
    });
    expect(lifecycle).toHaveBeenCalledWith("user-1", null, []);
  });

  it("returns an explicit compatibility state when no authenticated account context exists", async () => {
    session.mockReturnValueOnce(null);
    const response = await GET(new Request("http://localhost/api/workspaces"));
    expect(await response.json()).toMatchObject({
      workspaces: [],
      activeWorkspaceId: null,
      defaultWorkspaceId: "default",
      context: { kind: "legacy_default", capabilities: { canProvisionFirstWorkspace: false, canCreateWorkspace: false } }
    });
    expect(list).not.toHaveBeenCalled();
    expect(lifecycle).not.toHaveBeenCalled();
  });

  it("does not turn a session guard denial into an empty success response", async () => {
    guard.mockResolvedValueOnce(Response.json({ code: "authentication_required" }, { status: 401 }));
    const response = await GET(new Request("http://localhost/api/workspaces"));
    expect(response.status).toBe(401);
    expect(list).not.toHaveBeenCalled();
  });
});
