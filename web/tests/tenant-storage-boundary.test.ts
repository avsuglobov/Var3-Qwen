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

  it.each(["file", "sqlite"] as const)("rechecks Tenant context on every retained %s driver and search operation", async (driverName) => {
    const dir = mkdtempSync(path.join(tmpdir(), "tenant-storage-boundary-"));
    vi.stubEnv("AIWS_DB_DRIVER", driverName);
    const driver = createStorageDriver(dir);
    const keyA = "aiws-db-v2@@ws:ws-tenant-a";
    const snapshotA = JSON.stringify({ marker: "Tenant A private snapshot" });
    driver.setItem(keyA, snapshotA);
    expect(driver.getItem(keyA)).toBe(snapshotA);
    const backend = driver.search("ws-tenant-a");
    backend?.replaceAll([{
      key: "lead:lead-tenant-a", type: "lead", refId: "lead-tenant-a",
      title: "Tenant A private search title", body: "private Tenant A secret searchable metadata",
      section: "leads", typeLabel: "Lead"
    }]);
    expect(await backend?.query("private", { limit: 10 })).toEqual(expect.arrayContaining([
      expect.objectContaining({ refId: "lead-tenant-a", title: "Tenant A private search title" })
    ]));
    const tenantContext = { userId: null, role: null, tenantId: "tenant-b", actorType: "system_worker" as const };
    const tenantCall = (fn: () => unknown): void => {
      expect(fn).toThrow(TENANT_ERROR);
    };
    try {
      // Retain snapshot, blob and search references outside the Tenant context, then attempt to use them from B.
      tenantCall(() => runWithWorkspace("ws-tenant-b", () => driver.getItem(keyA), tenantContext));
      tenantCall(() => runWithWorkspace("ws-tenant-b", () => driver.setItem(keyA, JSON.stringify({ marker: "overwrite" })), tenantContext));
      tenantCall(() => runWithWorkspace("ws-tenant-b", () => driver.keys(""), tenantContext));
      tenantCall(() => runWithWorkspace("ws-tenant-b", () => driver.getBlob("deadbeef", "ws-tenant-a"), tenantContext));
      tenantCall(() => runWithWorkspace("ws-tenant-b", () => driver.writeGarbage("{}", "ws-tenant-a"), tenantContext));
      tenantCall(() => runWithWorkspace("ws-tenant-b", () => driver.search("ws-tenant-a"), tenantContext));
      expect(backend).not.toBeNull();
      tenantCall(() => runWithWorkspace("ws-tenant-b", () => backend!.query("private", { limit: 10 }), tenantContext));
      tenantCall(() => runWithWorkspace("ws-tenant-b", () => backend!.replaceAll([]), tenantContext));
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
