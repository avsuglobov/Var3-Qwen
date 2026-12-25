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

describe("SaaS Support block SLA policy read authorization", () => {
  beforeEach(() => {
    query.mockReset();
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM saas_support_tickets t")) {
        return { rows: [{
          id: "ticket-1",
          workspace_id: "workspace-1",
          workspace_plan: "starter",
          requester_user_id: "user-1",
          subject: "Help",
          status: "open",
          priority: "high",
          created_at: "2026-12-25T06:00:00.000Z",
          first_response_at: null,
          resolved_at: null,
          closed_at: null
        }], rowCount: 1 };
      }
      if (sql.includes("FROM saas_support_sla_policies")) {
        return { rows: [{
          id: "sla-1",
          tenant_id: "tenant-1",
          plan_code: "starter",
          first_response_minutes: 30,
          resolution_minutes: 240,
          business_calendar_id: null,
          escalation_rules: [{ afterMinutes: 10, priorityAtLeast: "high", notifyRole: "support_admin" }],
          version: 2,
          created_at: "2026-12-25T09:00:00.000Z"
        }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });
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
      new Request("https://example.test/api/saas/product-blocks/support"),
      { params: Promise.resolve({ block: "support" }) }
    );
    return { response, body: await response.json() as Record<string, unknown> };
  }

  it("returns no SLA policy configuration to a member while preserving SLA calculations for owned tickets", async () => {
    const { response, body } = await getAs("member");
    expect(response.status).toBe(200);
    expect(body.slaPolicies).toEqual([]);
    const tickets=body.tickets as Array<{sla:Record<string,unknown>}>;
    expect(tickets).toHaveLength(1);
    expect(tickets[0].sla).toMatchObject({
      policyVersion: 2,
      firstResponseDueAt: expect.any(String),
      resolutionDueAt: expect.any(String),
      escalationRoles: []
    });
    const policyQuery = query.mock.calls.find(([sql]) => String(sql).includes("FROM saas_support_sla_policies"));
    expect(policyQuery?.[0]).toContain("plan_code=ANY($2::text[])");
    expect(policyQuery?.[1]).toEqual(["tenant-1", ["starter"]]);
  });

  it("preserves the full SLA policy projection for Tenant Admin", async () => {
    const { response, body } = await getAs("tenant_admin");
    expect(response.status).toBe(200);
    expect(body.slaPolicies).toHaveLength(1);
    const tickets=body.tickets as Array<{sla:Record<string,unknown>}>;
    expect(tickets[0].sla.escalationRoles).toEqual(["support_admin"]);
    const policyQuery = query.mock.calls.find(([sql]) => String(sql).includes("FROM saas_support_sla_policies"));
    expect(policyQuery?.[0]).not.toContain("plan_code=ANY");
    expect(policyQuery?.[1]).toEqual(["tenant-1"]);
  });
});
