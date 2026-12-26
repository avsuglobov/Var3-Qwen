export interface WorkspaceRow {
  id: string;
  name: string;
}

export type WorkspaceSelection =
  | { kind: "legacy-default" }
  | { kind: "needs-selection" }
  | { kind: "selected"; workspace: WorkspaceRow }
  | { kind: "stale" };

/**
 * Resolve only states proven by GET /api/workspaces.
 * An empty list cannot prove that a Tenant has no Workspace: legacy/default
 * sessions share that response shape, so preserve the compatibility state.
 */
export function resolveWorkspaceSelection(
  rows: readonly WorkspaceRow[],
  activeWorkspaceId: string | null
): WorkspaceSelection {
  if (!activeWorkspaceId) {
    return rows.length > 0 ? { kind: "needs-selection" } : { kind: "legacy-default" };
  }
  const workspace = rows.find((row) => row.id === activeWorkspaceId);
  return workspace ? { kind: "selected", workspace } : { kind: "stale" };
}
