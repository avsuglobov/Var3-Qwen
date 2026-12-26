import { beforeEach, describe, expect, it, vi } from "vitest";

const { query, transaction, connect, guardTenantApi, workspaceContext, readJsonBody } = vi.hoisted(() => ({
  query: vi.fn(),
  transaction: vi.fn(),
  connect: vi.fn(),
  guardTenantApi: vi.fn(async () => null),
  workspaceContext: vi.fn(),
  readJsonBody: vi.fn()
}));

vi.mock("@/lib/server/auth", () => ({ guardTenantApi }));
vi.mock("@/lib/server/workspaces/context", () => ({
  workspaceContext,
  runWithWorkspace: vi.fn()
}));
vi.mock("@/lib/server/store", () => ({
  getServerStore: () => ({ driver: { name: "postgres", query, transaction, connect } }),
  errorResponse: vi.fn((error: unknown) => {
    const value = error as { code?: string; message?: string };
    return Response.json({ code: value.code, message: value.message }, { status: value.code === "forbidden" ? 403 : 500 });
  }),
  readJsonBody
}));

import { GET, POST } from "@/app/api/saas/product-blocks/[block]/route";

const TENANT_ID = "00000000-0000-4000-8000-000000000001";
const WORKSPACE_ID = "00000000-0000-4000-8000-000000000002";

function setActor(role: "tenant_admin" | "member") {
  workspaceContext.mockReturnValue({
    tenantId: TENANT_ID,
    userId: "user-1",
    workspaceId: WORKSPACE_ID,
    tenantRole: role
  });
}

describe("SaaS onboarding block authorization", () => {
  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue({ rows: [], rowCount: 0 });
    guardTenantApi.mockReset();
    guardTenantApi.mockResolvedValue(null);
    workspaceContext.mockReset();
    readJsonBody.mockReset();
  });

  it("returns empty backward-compatible arrays to members without querying Tenant-wide onboarding data", async () => {
    setActor("member");
    const response = await GET(
      new Request("https://example.test/api/saas/product-blocks/onboarding"),
      { params: Promise.resolve({ block: "onboarding" }) }
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ runs: [], importJobs: [] });
    expect(query).not.toHaveBeenCalled();
  });

  it("preserves Tenant-scoped onboarding and import metadata for Tenant Admin", async () => {
    setActor("tenant_admin");
    const response = await GET(
      new Request("https://example.test/api/saas/product-blocks/onboarding"),
      { params: Promise.resolve({ block: "onboarding" }) }
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ runs: [], importJobs: [] });
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][0]).toContain("FROM saas_onboarding_runs WHERE tenant_id=$1");
    expect(query.mock.calls[0][1]).toEqual([TENANT_ID]);
    expect(query.mock.calls[1][0]).toContain("FROM saas_import_jobs WHERE tenant_id=$1");
    expect(query.mock.calls[1][1]).toEqual([TENANT_ID]);
  });

  it.each(["create_run", "create_import"] as const)("rejects member %s requests before any database write", async (action) => {
    setActor("member");
    readJsonBody.mockResolvedValue({ action });
    const response = await POST(
      new Request("https://example.test/api/saas/product-blocks/onboarding", { method: "POST" }),
      { params: Promise.resolve({ block: "onboarding" }) }
    );
    expect(response.status).toBe(403);
    expect(query).not.toHaveBeenCalled();
  });

  it("allows Tenant Admin to create an onboarding run", async () => {
    setActor("tenant_admin");
    readJsonBody.mockResolvedValue({ action: "create_run", configuration: {} });
    const response = await POST(
      new Request("https://example.test/api/saas/product-blocks/onboarding", { method: "POST" }),
      { params: Promise.resolve({ block: "onboarding" }) }
    );
    expect(response.status).toBe(201);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain("INSERT INTO saas_onboarding_runs");
  });

  it("allows Tenant Admin to create a pending import job", async () => {
    setActor("tenant_admin");
    readJsonBody.mockResolvedValue({
      action: "create_import",
      sourceFormat: "json",
      targetWorkspaceId: WORKSPACE_ID,
      rows: 1,
      mappings: [{ sourceField: "Name", targetField: "name", required: true }],
      sourceDigest: "a".repeat(64)
    });
    const response = await POST(
      new Request("https://example.test/api/saas/product-blocks/onboarding", { method: "POST" }),
      { params: Promise.resolve({ block: "onboarding" }) }
    );
    expect(response.status).toBe(201);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain("INSERT INTO saas_import_jobs");
  });
});
