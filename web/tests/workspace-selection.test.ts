import { describe, expect, it } from "vitest";
import { resolveWorkspaceSelection, type WorkspaceRow } from "@/lib/workspace-selection";

const rows: WorkspaceRow[] = [
  { id: "ws-a", name: "Workspace A" },
  { id: "ws-b", name: "Workspace B" }
];

describe("resolveWorkspaceSelection", () => {
  it("requires an explicit selection when Tenant Workspaces exist but the session has none active", () => {
    expect(resolveWorkspaceSelection(rows, null)).toEqual({ kind: "needs-selection" });
  });

  it("resolves the selected Workspace only when it is present in the server discovery list", () => {
    expect(resolveWorkspaceSelection(rows, "ws-b")).toEqual({
      kind: "selected",
      workspace: rows[1]
    });
  });

  it("marks a stale active Workspace instead of silently falling back to default", () => {
    expect(resolveWorkspaceSelection(rows, "ws-removed")).toEqual({ kind: "stale" });
  });

  it("preserves the legacy compatibility state when discovery is empty and no Workspace is active", () => {
    expect(resolveWorkspaceSelection([], null)).toEqual({ kind: "legacy-default" });
  });
});
