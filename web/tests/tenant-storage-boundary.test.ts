import { describe, expect, it } from "vitest";
import { assertTenantStorageBoundary, getServerStore } from "@/lib/server/store";
import { runWithWorkspace } from "@/lib/server/workspaces/context";

describe("CORE Tenant storage driver boundary", () => {
  it.each(["file", "sqlite"] as const)("fails closed for %s before snapshot, blob or search access", (driverName) => {
    expect(() => runWithWorkspace("ws-tenant-a", () => {
      assertTenantStorageBoundary(driverName, {
        workspaceId: "ws-tenant-a", userId: null, role: null, tenantId: "tenant-a"
      });
    }, { userId: null, role: null, tenantId: "tenant-a", actorType: "system_worker" })).toThrow("Tenant runtime requires PostgreSQL-backed workspace, blob and search isolation");
  });

  it("allows PostgreSQL-backed Tenant storage", () => {
    expect(() => runWithWorkspace("ws-tenant-a", () => {
      assertTenantStorageBoundary("postgres", {
        workspaceId: "ws-tenant-a", userId: null, role: null, tenantId: "tenant-a"
      });
    }, { userId: null, role: null, tenantId: "tenant-a", actorType: "system_worker" })).not.toThrow();
  });

  it("blocks getServerStore itself before Tenant code can reach blob/search on file or SQLite", () => {
    const store = getServerStore();
    if (store.driver.name === "postgres") return;
    expect(() => runWithWorkspace("ws-tenant-a", () => getServerStore(), {
      userId: null, role: null, tenantId: "tenant-a", actorType: "system_worker"
    })).toThrow("Tenant runtime requires PostgreSQL-backed workspace, blob and search isolation");
  });

  it("does not change legacy non-Tenant file/SQLite compatibility", () => {
    expect(() => assertTenantStorageBoundary("file", null)).not.toThrow();
    expect(() => assertTenantStorageBoundary("sqlite", {
      workspaceId: "ws-legacy", userId: null, role: null
    })).not.toThrow();
  });
});
