import { describe, expect, it } from "vitest";
import { claimWorkspaceInterval } from "@/lib/server/workspace-poller-state";

describe("workspace-scoped scheduler intervals", () => {
  it("does not let one Workspace suppress another Workspace's first tick", () => {
    const lastRuns = new Map<string, number>();

    expect(claimWorkspaceInterval(lastRuns, "ws-a", 1_000, 300_000)).toBe(true);
    expect(claimWorkspaceInterval(lastRuns, "ws-a", 1_001, 300_000)).toBe(false);
    expect(claimWorkspaceInterval(lastRuns, "ws-b", 1_001, 300_000)).toBe(true);
  });

  it("throttles each Workspace independently and reopens its interval at the boundary", () => {
    const lastRuns = new Map<string, number>();

    expect(claimWorkspaceInterval(lastRuns, "ws-a", 10_000, 30_000)).toBe(true);
    expect(claimWorkspaceInterval(lastRuns, "ws-b", 10_000, 60_000)).toBe(true);
    expect(claimWorkspaceInterval(lastRuns, "ws-a", 39_999, 30_000)).toBe(false);
    expect(claimWorkspaceInterval(lastRuns, "ws-a", 40_000, 30_000)).toBe(true);
    expect(claimWorkspaceInterval(lastRuns, "ws-b", 40_000, 60_000)).toBe(false);
    expect(claimWorkspaceInterval(lastRuns, "ws-b", 70_000, 60_000)).toBe(true);
  });
});
