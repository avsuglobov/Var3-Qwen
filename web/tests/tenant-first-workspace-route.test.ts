import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  guardSessionApi: vi.fn(),
  sessionContextOf: vi.fn(),
  sessionTokenOf: vi.fn(),
  switchSessionWorkspace: vi.fn(),
  readAuthBlock: vi.fn(),
  writeAuthBlock: vi.fn(),
  runWithoutWorkspace: vi.fn((fn: () => unknown) => fn()),
  provisionFirstTenantWorkspace: vi.fn(),
  flush: vi.fn()
}));
vi.mock("@/lib/server/auth", () => ({
  guardSessionApi: mocks.guardSessionApi,
  sessionContextOf: mocks.sessionContextOf,
  sessionTokenOf: mocks.sessionTokenOf,
  switchSessionWorkspace: mocks.switchSessionWorkspace
}));
vi.mock("@/lib/server/secrets", () => ({
  readAuthBlock: mocks.readAuthBlock,
  writeAuthBlock: mocks.writeAuthBlock
}));
vi.mock("@/lib/server/workspaces/context", () => ({ runWithoutWorkspace: mocks.runWithoutWorkspace }));
vi.mock("@/lib/server/store", () => ({
  errorResponse: (error: unknown) => Response.json({ code: "internal_error", message: String(error) }, { status: 500 }),
  getServerStore: () => ({ driver: { flush: mocks.flush } }),
  readJsonBody: async (req: Request) => req.json()
}));
vi.mock("@/lib/server/tenant-first-workspace", () => ({
  provisionFirstTenantWorkspace: mocks.provisionFirstTenantWorkspace
}));

import { POST } from "@/app/api/tenants/first-workspace/route";

const request = () => new Request("http://local/api/tenants/first-workspace", {
  method: "POST",
  headers: { "content-type": "application/json", cookie: "aiws_session=session-token" },
  body: JSON.stringify({ name: "First Workspace" })
});

describe("POST /api/tenants/first-workspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.guardSessionApi.mockResolvedValue(null);
    mocks.sessionContextOf.mockReturnValue({
      user: { id: "tenant-admin-1" },
      session: { token: "session-token", userId: "tenant-admin-1" },
      workspaceId: null
    });
    mocks.sessionTokenOf.mockReturnValue("session-token");
    mocks.readAuthBlock.mockReturnValue({
      users: [{ id: "tenant-admin-1" }],
      sessions: [{ token: "session-token", userId: "tenant-admin-1", createdAt: 1 }]
    });
    mocks.switchSessionWorkspace.mockImplementation((auth, _token, workspaceId) => ({
      ...auth,
      sessions: auth.sessions.map((session: { token: string }) =>
        session.token === "session-token" ? { ...session, workspaceId } : session)
    }));
    mocks.provisionFirstTenantWorkspace.mockResolvedValue({
      tenantId: "tenant-1", workspaceId: "workspace-1", name: "First Workspace",
      slug: "ws-12345678", replayed: false
    });
    mocks.flush.mockResolvedValue(undefined);
  });

  it("creates and selects the first Workspace in the authenticated session", async () => {
    const response = await POST(request());
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      ok: true, activeWorkspaceId: "workspace-1", workspace: { id: "workspace-1" }
    });
    expect(mocks.provisionFirstTenantWorkspace).toHaveBeenCalledWith({
      actorUserId: "tenant-admin-1", name: "First Workspace"
    });
    expect(mocks.switchSessionWorkspace).toHaveBeenCalledWith(expect.any(Object), "session-token", "workspace-1");
    expect(mocks.writeAuthBlock).toHaveBeenCalledTimes(1);
    expect(mocks.flush).toHaveBeenCalledTimes(1);
  });

  it("rejects client-supplied Tenant or Workspace scope fields", async () => {
    const invalid = new Request("http://local/api/tenants/first-workspace", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: "aiws_session=session-token" },
      body: JSON.stringify({ name: "First Workspace", tenantId: "attacker-tenant", workspaceId: "default" })
    });
    const response = await POST(invalid);
    expect(response.status).toBe(400);
    expect(mocks.provisionFirstTenantWorkspace).not.toHaveBeenCalled();
  });

  it("recovers a prior successful provisioning with HTTP 200", async () => {
    mocks.provisionFirstTenantWorkspace.mockResolvedValue({
      tenantId: "tenant-1", workspaceId: "workspace-1", name: "First Workspace",
      slug: "ws-12345678", replayed: true
    });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(mocks.writeAuthBlock).toHaveBeenCalledTimes(1);
  });

  it("returns the session guard denial without invoking provisioning", async () => {
    mocks.guardSessionApi.mockResolvedValue(Response.json({ code: "unauthorized" }, { status: 401 }));
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(mocks.provisionFirstTenantWorkspace).not.toHaveBeenCalled();
  });

  it("does not provision without a verified session", async () => {
    mocks.sessionContextOf.mockReturnValue(null);
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(mocks.provisionFirstTenantWorkspace).not.toHaveBeenCalled();
  });

  it("denies a pending Tenant without changing the session", async () => {
    mocks.provisionFirstTenantWorkspace.mockRejectedValue(new Error("Active Tenant Admin membership required for Workspace provisioning"));
    const response = await POST(request());
    expect(response.status).toBe(403);
    expect(mocks.writeAuthBlock).not.toHaveBeenCalled();
  });
});
