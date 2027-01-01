/**
 * Process-local scheduler throttle keyed by Workspace.
 *
 * Pollers traverse workspaces sequentially in one process. A single global timestamp
 * therefore lets the first Workspace suppress every later Workspace for the whole
 * interval. Keep the claim local to the Workspace while preserving the existing
 * process-local scheduling model.
 */
export function claimWorkspaceInterval(
  lastRuns: Map<string, number>,
  workspaceId: string,
  now: number,
  intervalMs: number
): boolean {
  const last = lastRuns.get(workspaceId);
  if (last !== undefined && now - last < intervalMs) return false;
  lastRuns.set(workspaceId, now);
  return true;
}
