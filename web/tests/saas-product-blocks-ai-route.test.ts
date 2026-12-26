import { beforeEach, describe, expect, it, vi } from "vitest";

const { query, transaction, connect, guardTenantApi, workspaceContext } = vi.hoisted(() => ({
  query: vi.fn(),
  transaction: vi.fn(),
  connect: vi.fn(),
  guardTenantApi: vi.fn(async () => null),
  workspaceContext: vi.fn()
}));

vi.mock("@/lib/server/auth", () => ({ guardTenantApi }));
vi.mock("@/lib/server/workspaces/context", () => ({
  workspaceContext,
  runWithWorkspace: vi.fn()
}));
vi.mock("@/lib/server/store", () => ({
  getServerStore: () => ({ driver: { name: "postgres", query, transaction, connect } }),
  errorResponse: vi.fn((error: unknown) => new Response(String(error), { status: 500 })),
  readJsonBody: vi.fn()
}));

import { GET } from "@/app/api/saas/product-blocks/[block]/route";

describe("SaaS AI block assistant-version read authorization", () => {
  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue({ rows: [], rowCount: 0 });
    guardTenantApi.mockReset();
    guardTenantApi.mockResolvedValue(null);
    workspaceContext.mockReset();
  });

  async function getAs(role: "tenant_admin" | "member") {
    workspaceContext.mockReturnValue({
      tenantId: "tenant-1",
      userId: "user-1",
      workspaceId: "workspace-1",
      tenantRole: role
    });
    const response = await GET(
      new Request("https://example.test/api/saas/product-blocks/ai"),
      { params: Promise.resolve({ block: "ai" }) }
    );
    return { response, body: await response.json() as Record<string, unknown> };
  }

  it("limits member assistant-version rows to assistants owned by the authenticated actor", async () => {
    const { response, body } = await getAs("member");
    expect(response.status).toBe(200);
    expect(body).toEqual({ assistants: [], knowledgeSources: [], assistantVersions: [], capabilities: { canCreateAssistant: true } });
    const assistantQuery = query.mock.calls.find(([sql]) => String(sql).startsWith("SELECT id,owner_user_id,code,display_name"));
    expect(assistantQuery?.[0]).toContain("status='active' OR owner_user_id=$3");
    expect(assistantQuery?.[1]).toEqual(["tenant-1", false, "user-1"]);
    const sourceQuery = query.mock.calls.find(([sql]) => String(sql).includes("FROM saas_knowledge_sources s"));
    expect(sourceQuery?.[0]).toContain("s.status='active'");
    expect(sourceQuery?.[1]).toEqual(["tenant-1", false, "user-1"]);
    const versionQuery = query.mock.calls.find(([sql]) => String(sql).includes("FROM saas_assistant_versions"));
    expect(versionQuery?.[0]).toContain("INNER JOIN saas_assistants");
    expect(versionQuery?.[0]).toContain("a.owner_user_id=$2");
    expect(versionQuery?.[1]).toEqual(["tenant-1", "user-1"]);
  });

  it("preserves the full Tenant-scoped assistant-version projection for Tenant Admin", async () => {
    const { response } = await getAs("tenant_admin");
    expect(response.status).toBe(200);
    const assistantQuery = query.mock.calls.find(([sql]) => String(sql).startsWith("SELECT id,owner_user_id,code,display_name"));
    expect(assistantQuery?.[0]).toContain("WHERE tenant_id=$1");
    expect(assistantQuery?.[0]).toContain("$2::boolean OR status='active' OR owner_user_id=$3");
    expect(assistantQuery?.[1]).toEqual(["tenant-1", true, "user-1"]);
    const sourceQuery = query.mock.calls.find(([sql]) => String(sql).includes("FROM saas_knowledge_sources s"));
    expect(sourceQuery?.[0]).toContain("$2::boolean OR");
    expect(sourceQuery?.[1]).toEqual(["tenant-1", true, "user-1"]);
    const versionQuery = query.mock.calls.find(([sql]) => String(sql).includes("FROM saas_assistant_versions"));
    expect(versionQuery?.[0]).toContain("WHERE tenant_id=$1");
    expect(versionQuery?.[0]).not.toContain("owner_user_id");
    expect(versionQuery?.[1]).toEqual(["tenant-1"]);
  });

  it("returns server-derived assistant action capabilities without exposing owner identity", async () => {
    query.mockImplementation(async (sql: string) => {
      if (sql.startsWith("SELECT id,owner_user_id,code,display_name")) {
        return { rows: [
          { id: "assistant-owned", owner_user_id: "user-1", code: "owned", display_name: "Owned", status: "draft", current_version: 1 },
          { id: "assistant-other", owner_user_id: "user-2", code: "other", display_name: "Other", status: "active", current_version: 2 }
        ] };
      }
      return { rows: [] };
    });

    const member = await getAs("member");
    expect(member.body.capabilities).toEqual({ canCreateAssistant: true });
    expect(member.body.assistants).toEqual([
      expect.objectContaining({ id: "assistant-owned", capabilities: { canCreateVersion: true, canPublish: false, canDisable: false } }),
      expect.objectContaining({ id: "assistant-other", capabilities: { canCreateVersion: false, canPublish: false, canDisable: false } })
    ]);
    expect(JSON.stringify(member.body)).not.toContain("owner_user_id");
    expect(JSON.stringify(member.body)).not.toContain("user-1");

    query.mockClear();
    const admin = await getAs("tenant_admin");
    expect(admin.body.capabilities).toEqual({ canCreateAssistant: true });
    expect(admin.body.assistants).toEqual([
      expect.objectContaining({ id: "assistant-owned", capabilities: { canCreateVersion: true, canPublish: true, canDisable: true } }),
      expect.objectContaining({ id: "assistant-other", capabilities: { canCreateVersion: true, canPublish: true, canDisable: true } })
    ]);
  });

});
