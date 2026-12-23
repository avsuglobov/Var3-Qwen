import { beforeEach, describe, expect, it, vi } from "vitest";

const { query, whenReady } = vi.hoisted(() => ({
  query: vi.fn(),
  whenReady: vi.fn(async () => undefined)
}));

vi.mock("@/lib/server/store", () => ({
  getServerStore: vi.fn(() => ({ driver: { name: "postgres", query, whenReady } }))
}));

import { listRuntimeTenantWorkspaces } from "@/lib/server/tenant-context-store";

describe("W-3.1 Tenant-scoped Workspace discovery", () => {
  beforeEach(() => {
    query.mockReset();
    whenReady.mockClear();
  });

  it("lists only approved Workspaces belonging to active Tenant memberships", async () => {
    query.mockResolvedValue({
      rows: [{
        id: "ws-tenant-1",
        name: "Tenant Workspace",
        slug: "tenant-workspace",
        plan: "pro",
        created_at: new Date("2026-12-22T00:00:00.000Z")
      }]
    });

    await expect(listRuntimeTenantWorkspaces("user-1")).resolves.toEqual([{
      id: "ws-tenant-1",
      name: "Tenant Workspace",
      slug: "tenant-workspace",
      plan: "pro",
      createdAt: "2026-12-22T00:00:00.000Z"
    }]);

    expect(whenReady).toHaveBeenCalledOnce();
    expect(query).toHaveBeenCalledOnce();
    const [sql, values] = query.mock.calls[0];
    expect(sql).toContain("t.status = 'active'");
    expect(sql).toContain("tm.status = 'active'");
    expect(sql).toContain("tw.mapping_state = 'approved'");
    expect(sql).toContain("tm.role = 'tenant_admin' OR wm.user_id IS NOT NULL");
    expect(sql).toContain("tw.workspace_id <> 'default'");
    expect(values).toEqual(["user-1"]);
  });

  it("returns no rows for an empty user identifier without querying storage", async () => {
    await expect(listRuntimeTenantWorkspaces("")).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it("does not fall back to legacy membership storage when PostgreSQL is unavailable", async () => {
    const { getServerStore } = await import("@/lib/server/store");
    vi.mocked(getServerStore).mockReturnValueOnce({
      driver: { name: "file" }
    } as never);

    await expect(listRuntimeTenantWorkspaces("user-1")).rejects.toThrow(
      "Tenant authorization requires the PostgreSQL control-plane store"
    );
  });
});
