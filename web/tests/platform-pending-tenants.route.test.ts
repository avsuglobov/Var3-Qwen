import { beforeEach, describe, expect, it, vi } from "vitest";

const { guard, session, list } = vi.hoisted(() => ({
  guard: vi.fn(), session: vi.fn(), list: vi.fn()
}));
vi.mock("@/lib/server/auth", () => ({
  guardStrictPlatformOperatorApi: guard,
  sessionContextOf: session
}));
vi.mock("@/lib/server/tenant-context-store", () => ({
  listRuntimePendingTenants: list
}));

import { GET } from "@/app/api/platform/tenants/pending/route";

describe("GET /api/platform/tenants/pending", () => {
  beforeEach(() => {
    guard.mockReset().mockResolvedValue(null);
    session.mockReset().mockReturnValue({ user: { id: "operator-1" } });
    list.mockReset().mockResolvedValue({ items: [], nextCursor: null, hasMore: false });
  });

  it("requires the strict independent Platform Operator guard before reading the queue", async () => {
    const denied = Response.json({ code: "platform_operator_required" }, { status: 403 });
    guard.mockResolvedValueOnce(denied);
    const response = await GET(new Request("http://localhost/api/platform/tenants/pending"));
    expect(response).toBe(denied);
    expect(list).not.toHaveBeenCalled();
  });

  it("returns only the service's paginated projection", async () => {
    list.mockResolvedValueOnce({
      items: [{ id: "tenant-1", name: "Synthetic", status: "pending", createdAt: "2026-12-01T00:00:00.000Z", generationEpoch: 1 }],
      nextCursor: "opaque", hasMore: true
    });
    const response = await GET(new Request("http://localhost/api/platform/tenants/pending?limit=10&q=Syn"));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ hasMore: true, nextCursor: "opaque" });
    expect(list).toHaveBeenCalledWith({ limit: 10, after: null, query: "Syn" });
  });

  it("rejects malformed page parameters before querying", async () => {
    const response = await GET(new Request("http://localhost/api/platform/tenants/pending?limit=1000"));
    expect(response.status).toBe(400);
    expect(list).not.toHaveBeenCalled();
  });

  it("fails closed if the guarded request loses its session context", async () => {
    session.mockReturnValueOnce(null);
    const response = await GET(new Request("http://localhost/api/platform/tenants/pending"));
    expect(response.status).toBe(401);
    expect(list).not.toHaveBeenCalled();
  });
});
