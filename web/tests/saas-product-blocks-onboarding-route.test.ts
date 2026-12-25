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

describe("SaaS onboarding block GET authorization", () => {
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
      new Request("https://example.test/api/saas/product-blocks/onboarding"),
      { params: Promise.resolve({ block: "onboarding" }) }
    );
    return { response, body: await response.json() as Record<string, unknown> };
  }

  it("returns empty backward-compatible arrays to members without querying Tenant-wide onboarding data", async () => {
    const { response, body } = await getAs("member");
    expect(response.status).toBe(200);
    expect(body).toEqual({ runs: [], importJobs: [] });
    expect(query).not.toHaveBeenCalled();
  });

  it("preserves Tenant-scoped onboarding and import metadata for Tenant Admin", async () => {
    const { response, body } = await getAs("tenant_admin");
    expect(response.status).toBe(200);
    expect(body).toEqual({ runs: [], importJobs: [] });
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][0]).toContain("FROM saas_onboarding_runs WHERE tenant_id=$1");
    expect(query.mock.calls[0][1]).toEqual(["tenant-1"]);
    expect(query.mock.calls[1][0]).toContain("FROM saas_import_jobs WHERE tenant_id=$1");
    expect(query.mock.calls[1][1]).toEqual(["tenant-1"]);
  });
});
