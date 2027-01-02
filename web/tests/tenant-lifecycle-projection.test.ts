import { beforeEach, describe, expect, it, vi } from "vitest";

const { query, whenReady } = vi.hoisted(() => ({ query: vi.fn(), whenReady: vi.fn(async () => undefined) }));
vi.mock("@/lib/server/store", () => ({
  getServerStore: () => ({ driver: { name: "postgres", whenReady, query } })
}));

import {
  listRuntimePendingTenants,
  resolveRuntimeTenantLifecycle,
  type RuntimeTenantWorkspace
} from "@/lib/server/tenant-context-store";

const workspace: RuntimeTenantWorkspace = {
  id: "workspace-1", name: "Workspace One", slug: "ws-one", plan: "free", createdAt: "2026-12-01T00:00:00.000Z"
};
const membership = (overrides: Record<string, unknown> = {}) => ({
  tenant_id: "00000000-0000-4000-8000-000000000001",
  tenant_status: "active",
  generation_epoch: 2,
  tenant_role: "tenant_admin",
  membership_status: "active",
  scope_generation_epoch: 2,
  approved_workspace_count: 0,
  ...overrides
});

describe("server-derived Tenant/Workspace lifecycle projection", () => {
  beforeEach(() => {
    query.mockReset();
    whenReady.mockClear();
  });

  it("reports legacy compatibility when the account has no Tenant membership", async () => {
    query.mockResolvedValueOnce({ rows: [] });
    await expect(resolveRuntimeTenantLifecycle("user-1", null, [])).resolves.toMatchObject({
      kind: "legacy_default",
      capabilities: { canProvisionFirstWorkspace: false, canCreateWorkspace: false }
    });
  });

  it("distinguishes a pending Tenant from legacy/default", async () => {
    query.mockResolvedValueOnce({ rows: [membership({ tenant_status: "pending" })] });
    await expect(resolveRuntimeTenantLifecycle("user-1", null, [])).resolves.toMatchObject({
      kind: "tenant_pending_approval", tenantStatus: "pending", tenantRole: "tenant_admin"
    });
  });

  it("allows only an active Tenant Admin to see first-Workspace provisioning capability", async () => {
    query.mockResolvedValueOnce({ rows: [membership()] });
    await expect(resolveRuntimeTenantLifecycle("user-1", null, [])).resolves.toMatchObject({
      kind: "tenant_active_no_workspace",
      capabilities: { canProvisionFirstWorkspace: true, canCreateWorkspace: false }
    });
  });

  it("does not grant first-Workspace capability to a regular member", async () => {
    query.mockResolvedValueOnce({ rows: [membership({ tenant_role: "member" })] });
    await expect(resolveRuntimeTenantLifecycle("user-1", null, [])).resolves.toMatchObject({
      kind: "tenant_active_no_workspace",
      capabilities: { canProvisionFirstWorkspace: false, canCreateWorkspace: false }
    });
  });

  it("requires explicit selection when an active Tenant has available Workspaces", async () => {
    query.mockResolvedValueOnce({ rows: [membership({ approved_workspace_count: 1 })] });
    await expect(resolveRuntimeTenantLifecycle("user-1", null, [workspace])).resolves.toMatchObject({
      kind: "workspace_selection_required",
      capabilities: { canProvisionFirstWorkspace: false, canCreateWorkspace: false }
    });
  });

  it("fails closed for multiple Tenant contexts without a selected Workspace", async () => {
    query.mockResolvedValueOnce({ rows: [membership(), membership({ tenant_id: "00000000-0000-4000-8000-000000000002" })] });
    await expect(resolveRuntimeTenantLifecycle("user-1", null, [])).resolves.toMatchObject({
      kind: "tenant_context_ambiguous",
      capabilities: { canProvisionFirstWorkspace: false, canCreateWorkspace: false }
    });
  });

  it("ignores revoked historical memberships when one current Tenant context remains", async () => {
    query.mockResolvedValueOnce({ rows: [
      membership({ tenant_status: "closed", membership_status: "revoked", scope_generation_epoch: 1 }),
      membership({ tenant_id: "00000000-0000-4000-8000-000000000002" })
    ] });
    await expect(resolveRuntimeTenantLifecycle("user-1", null, [])).resolves.toMatchObject({
      kind: "tenant_active_no_workspace",
      capabilities: { canProvisionFirstWorkspace: true, canCreateWorkspace: false }
    });
  });

  it("does not grant capabilities to a stale membership generation", async () => {
    query.mockResolvedValueOnce({ rows: [membership({ scope_generation_epoch: 1 })] });
    await expect(resolveRuntimeTenantLifecycle("user-1", null, [])).resolves.toMatchObject({
      kind: "tenant_unavailable",
      capabilities: { canProvisionFirstWorkspace: false, canCreateWorkspace: false }
    });
  });

  it("requires the selected Workspace to pass the durable Tenant resolver", async () => {
    query
      .mockResolvedValueOnce({ rows: [membership({ approved_workspace_count: 1 })] })
      .mockResolvedValueOnce({ rows: [{ tenant_id: membership().tenant_id, tenant_role: "tenant_admin", workspace_role: "admin", scope_generation_epoch: 1 }] });
    await expect(resolveRuntimeTenantLifecycle("user-1", workspace.id, [workspace])).resolves.toMatchObject({
      kind: "workspace_selected", tenantRole: "tenant_admin",
      capabilities: { canProvisionFirstWorkspace: false, canCreateWorkspace: true }
    });
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][0]).toContain("tw.mapping_state = 'approved'");
  });
});

describe("operator pending Tenant listing", () => {
  beforeEach(() => query.mockReset());

  it("returns only pending rows with bounded page size and a next cursor", async () => {
    const rows = [
      { id: "00000000-0000-4000-8000-000000000001", name: "Alpha", status: "pending", created_at: new Date("2026-12-02T00:00:00Z"), generation_epoch: "1" },
      { id: "00000000-0000-4000-8000-000000000002", name: "Beta", status: "pending", created_at: new Date("2026-12-01T00:00:00Z"), generation_epoch: "3" }
    ];
    query.mockResolvedValueOnce({ rows });
    const page = await listRuntimePendingTenants({ limit: 1, query: "Al" });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ name: "Alpha", status: "pending", generationEpoch: "1" });
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toBeTruthy();
    expect(query.mock.calls[0][0]).toContain("status = 'pending'");
    expect(query.mock.calls[0][0]).toContain("strpos(lower(name), lower($1)) > 0");
    expect(query.mock.calls[0][0]).toContain("ORDER BY created_at DESC, id DESC");
  });

  it("rejects malformed cursors before querying the database", async () => {
    await expect(listRuntimePendingTenants({ limit: 20, after: "not-a-cursor" }))
      .rejects.toThrow("Invalid pending Tenant cursor");
    expect(query).not.toHaveBeenCalled();
  });

  it("applies the cursor using the stable timestamp/id tuple", async () => {
    const cursor = Buffer.from("2026-12-01T00:00:00.000Z|00000000-0000-4000-8000-000000000001").toString("base64url");
    query.mockResolvedValueOnce({ rows: [] });
    await listRuntimePendingTenants({ limit: 20, after: cursor });
    expect(query.mock.calls[0][0]).toContain("(created_at, id) < ($1::timestamptz, $2::uuid)");
  });
});
