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

describe("SaaS Commercial block read authorization", () => {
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
      new Request("https://example.test/api/saas/product-blocks/commercial"),
      { params: Promise.resolve({ block: "commercial" }) }
    );
    return { response, body: await response.json() as Record<string, unknown> };
  }

  it("returns financial lifecycle records only to Tenant Admin", async () => {
    const { response, body } = await getAs("member");
    expect(response.status).toBe(200);
    for (const key of ["paymentAttempts", "paymentRetryStates", "refundRequests", "cancellations", "invoices"]) {
      expect(body[key]).toEqual([]);
    }
    expect(query.mock.calls.map(([sql]) => String(sql)).join("\n")).not.toMatch(
      /FROM saas_(payment_attempts|payment_retry_state|refund_requests|subscription_cancellations|commercial_invoices)/
    );
    expect(query.mock.calls.map(([sql]) => String(sql)).join("\n")).toContain("accepted_by=$2");
    expect(query.mock.calls.find(([sql]) => String(sql).includes("saas_tenant_legal_acceptances"))?.[1])
      .toEqual(["tenant-1", "user-1"]);
  });

  it("preserves the full Tenant-scoped Commercial projection for Tenant Admin", async () => {
    const { response, body } = await getAs("tenant_admin");
    expect(response.status).toBe(200);
    expect(query.mock.calls.map(([sql]) => String(sql)).join("\n")).toMatch(
      /FROM saas_payment_attempts/
    );
    expect(query.mock.calls.map(([sql]) => String(sql)).join("\n")).toMatch(
      /FROM saas_commercial_invoices/
    );
    expect(query.mock.calls.find(([sql]) => String(sql).includes("saas_tenant_legal_acceptances"))?.[1])
      .toEqual(["tenant-1"]);
    expect(body.paymentAttempts).toEqual([]);
    expect(body.invoices).toEqual([]);
  });
});
