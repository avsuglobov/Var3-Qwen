import { afterEach, describe, expect, it, vi } from "vitest";
import { runTickAcrossWorkspaces } from "@/lib/server/workspaces";
import { runWithWorkspace, workspaceContext } from "@/lib/server/workspaces/context";

const workspaceRows = vi.hoisted(() => new Map([
  ["aiws-ws:ws-worker-a", JSON.stringify({ id: "ws-worker-a", name: "Worker A", slug: "worker-a", plan: "free", createdAt: "2026-01-01T00:00:00.000Z" })],
  ["aiws-ws:ws-worker-b", JSON.stringify({ id: "ws-worker-b", name: "Worker B", slug: "worker-b", plan: "free", createdAt: "2026-01-02T00:00:00.000Z" })]
]));

vi.mock("@/lib/server/store", () => ({
  getServerStore: () => ({
    driver: {
      name: "file",
      keys: (prefix: string) => [...workspaceRows.keys()].filter((key) => key.startsWith(prefix)),
      getItem: (key: string) => workspaceRows.get(key) ?? null
    }
  })
}));

describe("scheduled worker Tenant/Workspace async isolation", () => {
  afterEach(() => vi.restoreAllMocks());

  it("runs each async worker tick inside its own Workspace and awaits completion", async () => {
    const observed: Array<{ workspaceId: string; userId: string | null }> = [];
    await runTickAcrossWorkspaces(async () => {
      await Promise.resolve();
      const context = workspaceContext();
      if (!context) throw new Error("worker tick lost Workspace context");
      observed.push({ workspaceId: context.workspaceId, userId: context.userId });
    });

    expect(observed).toEqual([
      { workspaceId: "ws-worker-a", userId: null },
      { workspaceId: "ws-worker-b", userId: null }
    ]);
    expect(workspaceContext()).toBeNull();
  });

  it("continues after one Workspace worker fails without leaking its context", async () => {
    const observed: string[] = [];
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await runTickAcrossWorkspaces(async () => {
      const current = workspaceContext()?.workspaceId;
      if (current === "ws-worker-a") {
        await Promise.resolve();
        throw new Error("synthetic worker failure");
      }
      observed.push(current ?? "missing");
    });

    expect(observed).toEqual(["ws-worker-b"]);
    expect(workspaceContext()).toBeNull();
    expect(console.warn).toHaveBeenCalledOnce();
  });

  it("does not allow a callback payload to become ambient Tenant identity", async () => {
    const callbackPayload = { tenantId: "tenant-b", workspaceId: "ws-worker-b" };
    const result = await runWithWorkspace("ws-worker-a", async () => {
      await Promise.resolve();
      return { payload: callbackPayload, context: workspaceContext() };
    });

    expect(result.payload).toEqual(callbackPayload);
    expect(result.context).toMatchObject({ workspaceId: "ws-worker-a", userId: null, role: null });
    expect(result.context).not.toHaveProperty("tenantId");
    expect(result.context).not.toHaveProperty("tenantRole");
    expect(workspaceContext()).toBeNull();
  });

  it("adversarial: isolates concurrent async worker ticks across different workspaces", async () => {
    const observed = new Map<string, string>();
    const tickA = runWithWorkspace("ws-worker-a", async () => {
      await new Promise((r) => setTimeout(r, 10));
      const ctx = workspaceContext();
      if (!ctx) throw new Error("Lost context A");
      observed.set("A", ctx.workspaceId);
      await new Promise((r) => setTimeout(r, 10));
      if (workspaceContext()?.workspaceId !== "ws-worker-a") throw new Error("Context A contaminated concurrently");
    });
    const tickB = runWithWorkspace("ws-worker-b", async () => {
      await new Promise((r) => setTimeout(r, 5));
      const ctx = workspaceContext();
      if (!ctx) throw new Error("Lost context B");
      observed.set("B", ctx.workspaceId);
      await new Promise((r) => setTimeout(r, 15));
      if (workspaceContext()?.workspaceId !== "ws-worker-b") throw new Error("Context B contaminated concurrently");
    });
    await Promise.all([tickA, tickB]);
    expect(observed.get("A")).toBe("ws-worker-a");
    expect(observed.get("B")).toBe("ws-worker-b");
    expect(workspaceContext()).toBeNull();
  });
});
