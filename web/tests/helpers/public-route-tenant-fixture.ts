/**
 * Test double for public resource handlers.
 *
 * The production resolver is PostgreSQL-only and requires an approved mapping plus
 * an active Tenant. File-driver unit suites cannot model those durable records.
 * These handler-focused suites explicitly register a route while inside a named,
 * isolated Workspace; this adapter treats that non-default route registry entry as
 * the suite's approved Tenant fixture. It never resolves "default", malformed IDs,
 * or missing route registrations. Approval-state behavior itself is tested against
 * resolvePublicRouteTenantWorkspace() in tenant-context.test.ts.
 */
export async function withApprovedPublicRouteFixture(importOriginal: () => Promise<Record<string, unknown>>) {
  const actual = await importOriginal();
  return {
    ...actual,
    publicRouteWorkspace: async (kind: string, routeId: string): Promise<string | null> => {
      if (!routeId || routeId.length > 256) return null;
      const [{ getServerStore }, { runWithoutWorkspace }] = await Promise.all([
        import("@/lib/server/store"),
        import("@/lib/server/workspaces/context")
      ]);
      const raw = runWithoutWorkspace(() => getServerStore().driver.getItem(`aiws-route:${kind}:${routeId}`));
      if (typeof raw !== "string" || raw === "default" || !/^[A-Za-z0-9-]{1,64}$/.test(raw)) return null;
      return raw;
    }
  };
}
