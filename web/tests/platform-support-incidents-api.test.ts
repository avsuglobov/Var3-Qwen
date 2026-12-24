import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  session: vi.fn(),
  query: vi.fn(),
  transaction: vi.fn()
}));

vi.mock("@/lib/server/auth", () => ({
  guardStrictPlatformOperatorApi: mocks.guard,
  sessionContextOf: mocks.session
}));
vi.mock("@/lib/server/store", () => ({
  getServerStore: () => ({ driver: { name: "postgres", query: mocks.query, transaction: mocks.transaction } }),
  readJsonBody: (request: Request) => request.json(),
  errorResponse: (error: unknown) => Response.json({ code: "internal_error", message: String(error) }, { status: 500 })
}));

describe("platform support incident authoring API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.guard.mockResolvedValue(null);
    mocks.session.mockReturnValue({ user: { id: "operator-1" } });
    mocks.transaction.mockImplementation((fn: (client: { query: typeof mocks.query }) => Promise<unknown>) =>
      fn({ query: mocks.query })
    );
  });

  it("requires the strict independent Platform Operator guard before database access", async () => {
    mocks.guard.mockResolvedValue(Response.json({ code: "platform_operator_required" }, { status: 403 }));
    const { POST } = await import("@/app/api/platform/support/incidents/route");
    const response = await POST(new Request("http://localhost/api/platform/support/incidents", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ incidentKey: "outage-1", title: "Outage", severity: "major" })
    }));
    expect(response.status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("creates an incident and its first append-only update in one transaction", async () => {
    mocks.query
      .mockResolvedValueOnce({ rows: [{ id: "11111111-1111-4111-8111-111111111111", incident_key: "outage-1", title: "Outage", severity: "major", status: "investigating", summary: "API unavailable", public_visible: true }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });
    const { POST } = await import("@/app/api/platform/support/incidents/route");
    const response = await POST(new Request("http://localhost/api/platform/support/incidents", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ incidentKey: "outage-1", title: "Outage", severity: "major", summary: "API unavailable", publicVisible: true })
    }));
    expect(response.status).toBe(201);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.query).toHaveBeenCalledTimes(3);
    expect(mocks.query.mock.calls[1][0]).toContain("saas_support_incident_updates");
    expect(mocks.query.mock.calls[2][0]).toContain("saas_support_notifications");
    expect(mocks.query.mock.calls[2][0]).toContain("incident.updated");
  });

  it("replays an existing incident update idempotently without writing a duplicate", async () => {
    mocks.query
      .mockResolvedValueOnce({ rows: [{ id: "11111111-1111-4111-8111-111111111111", status: "identified", public_visible: true }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ incident_id: "11111111-1111-4111-8111-111111111111", status: "identified", message: "Root cause found", created_by: "operator-1" }] });
    const { PATCH } = await import("@/app/api/platform/support/incidents/[incidentId]/route");
    const response = await PATCH(new Request("http://localhost/api/platform/support/incidents/11111111-1111-4111-8111-111111111111", {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ eventId: "22222222-2222-4222-8222-222222222222", status: "identified", message: "Root cause found", publicVisible: true })
    }), { params: Promise.resolve({ incidentId: "11111111-1111-4111-8111-111111111111" }) });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ idempotent: true, status: "identified" });
    expect(mocks.query).toHaveBeenCalledTimes(3);
  });
  it("fans out public incident updates to opted-in in-app recipients in the same transaction", async () => {
    mocks.query
      .mockResolvedValueOnce({ rows: [{ id: "11111111-1111-4111-8111-111111111111", status: "monitoring", public_visible: true }] })
      .mockResolvedValueOnce({ rows: [{ id: "22222222-2222-4222-8222-222222222222" }] })
      .mockResolvedValueOnce({ rows: [{ public_visible: true }] })
      .mockResolvedValueOnce({ rows: [] });
    const { PATCH } = await import("@/app/api/platform/support/incidents/[incidentId]/route");
    const response = await PATCH(new Request("http://localhost/api/platform/support/incidents/11111111-1111-4111-8111-111111111111", {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ eventId: "22222222-2222-4222-8222-222222222222", status: "monitoring", message: "Mitigation is holding", publicVisible: true })
    }), { params: Promise.resolve({ incidentId: "11111111-1111-4111-8111-111111111111" }) });
    expect(response.status).toBe(200);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.query).toHaveBeenCalledTimes(4);
    expect(mocks.query.mock.calls[3][0]).toContain("saas_support_notifications");
    expect(mocks.query.mock.calls[3][0]).toContain("incident.updated");
  });

});