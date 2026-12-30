import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createStorageDriver } from "@/lib/server/storage";
import { assertTenantStorageBoundary, getServerStore } from "@/lib/server/store";
import { runWithWorkspace } from "@/lib/server/workspaces/context";

const TENANT_ERROR = "Tenant runtime requires PostgreSQL-backed workspace, blob and search isolation";

describe("CORE Tenant storage driver boundary", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(["file", "sqlite"] as const)("fails closed for %s before snapshot, blob or search access", (driverName) => {
    expect(() => runWithWorkspace("ws-tenant-a", () => {
      assertTenantStorageBoundary(driverName, {
        workspaceId: "ws-tenant-a", userId: null, role: null, tenantId: "tenant-a"
      });
    }, { userId: null, role: null, tenantId: "tenant-a", actorType: "system_worker" })).toThrow(TENANT_ERROR);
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
    })).toThrow(TENANT_ERROR);
  });

  it.each(["file", "sqlite"] as const)("rechecks Tenant context on every retained %s driver and search operation", (driverName) => {
    const dir = mkdtempSync(path.join(tmpdir(), "tenant-storage-boundary-"));
    vi.stubEnv("AIWS_DB_DRIVER", driverName);
    const driver = createStorageDriver(dir);
    const backend = driver.search();
    const tenantCall = (fn: () => unknown): void => {
      expect(fn).toThrow(TENANT_ERROR);
    };
    try {
      // Retain references while outside Tenant context, then invoke them inside it.
      tenantCall(() => runWithWorkspace("ws-tenant-a", () => driver.getItem("aiws-db-v2"), {
        userId: null, role: null, tenantId: "tenant-a", actorType: "system_worker"
      }));
      tenantCall(() => runWithWorkspace("ws-tenant-a", () => driver.setItem("aiws-db-v2", "{}"), {
        userId: null, role: null, tenantId: "tenant-a", actorType: "system_worker"
      }));
      tenantCall(() => runWithWorkspace("ws-tenant-a", () => driver.keys(""), {
        userId: null, role: null, tenantId: "tenant-a", actorType: "system_worker"
      }));
      tenantCall(() => runWithWorkspace("ws-tenant-a", () => driver.getBlob("deadbeef"), {
        userId: null, role: null, tenantId: "tenant-a", actorType: "system_worker"
      }));
      tenantCall(() => runWithWorkspace("ws-tenant-a", () => driver.writeGarbage("{}"), {
        userId: null, role: null, tenantId: "tenant-a", actorType: "system_worker"
      }));
      expect(backend).not.toBeNull();
      tenantCall(() => runWithWorkspace("ws-tenant-a", () => backend!.query("private", { limit: 10 }), {
        userId: null, role: null, tenantId: "tenant-a", actorType: "system_worker"
      }));
      tenantCall(() => runWithWorkspace("ws-tenant-a", () => backend!.replaceAll([]), {
        userId: null, role: null, tenantId: "tenant-a", actorType: "system_worker"
      }));
    } finally {
      void driver.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not change legacy non-Tenant file/SQLite compatibility", () => {
    expect(() => assertTenantStorageBoundary("file", null)).not.toThrow();
    expect(() => assertTenantStorageBoundary("sqlite", {
      workspaceId: "ws-legacy", userId: null, role: null
    })).not.toThrow();
  });
});
