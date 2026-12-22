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
export async function withApprovedPublicRouteFixture<T extends object>(importOriginal: () => Promise<T>) {
  const actual = await importOriginal();
  const actualWithTenantResolver = actual as T & { resolveMappedTenantWorkspace: (workspaceId: string) => Promise<string | null> };
  return {
    ...actual,
    resolveMappedTenantWorkspace: async (workspaceId: string): Promise<string | null> => {
      if (!workspaceId || workspaceId === "default" || !/^[A-Za-z0-9-]{1,64}$/.test(workspaceId)) return null;
      const { getServerStore } = await import("@/lib/server/store");
      const driver = getServerStore().driver;
      if (driver.name === "postgres") return actualWithTenantResolver.resolveMappedTenantWorkspace(workspaceId);
      // File-driver tests explicitly seed a named Workspace and treat it as their Tenant fixture.
      return workspaceId;
    },
    publicRouteWorkspace: async (kind: string, routeId: string): Promise<string | null> => {
      if (!routeId || routeId.length > 256) return null;
      const [{ getServerStore }, { runWithoutWorkspace }] = await Promise.all([
        import("@/lib/server/store"),
        import("@/lib/server/workspaces/context")
      ]);
      const driver = getServerStore().driver;
      let raw: unknown;
      if (driver.name === "postgres") {
        const pg = driver as typeof driver & {
          query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
        };
        const result = await pg.query(
          "SELECT value #>> '{}' AS workspace_id FROM workspace_kv WHERE workspace_id = 'default' AND key = $1 LIMIT 1",
          [`aiws-route:${kind}:${routeId}`]
        );
        raw = result.rows[0]?.workspace_id;
      } else {
        raw = runWithoutWorkspace(() => driver.getItem(`aiws-route:${kind}:${routeId}`));
      }
      if (typeof raw !== "string" || raw === "default" || !/^[A-Za-z0-9-]{1,64}$/.test(raw)) return null;
      return raw;
    }
  };
}
