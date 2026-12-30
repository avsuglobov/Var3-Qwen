import path from "node:path";
import { ApiError } from "@/lib/api/types";
import { workspaceContext } from "@/lib/server/workspaces/context";
import { createFileDriver } from "./file-driver";
import { createSqliteDriver } from "./sqlite-driver";
import { createPostgresDriverSingleton } from "./postgres";
import type { StorageDriver } from "./types";

export type { StorageDriver } from "./types";
export { blobId, blobRefId, isBlobRef } from "./attachments";

/**
 * File and SQLite have physically shared blob/search namespaces. Guard every
 * operation, not merely acquisition through getServerStore(): callers can retain
 * a driver or search-backend reference across request-context boundaries.
 */
function guardTenantDriver(driver: StorageDriver): StorageDriver {
  if (driver.name === "postgres") return driver;
  const assertAllowed = (): void => {
    if (workspaceContext()?.tenantId) {
      throw new ApiError("unavailable", "Tenant runtime requires PostgreSQL-backed workspace, blob and search isolation");
    }
  };
  return {
    name: driver.name,
    getItem(key) { assertAllowed(); return driver.getItem(key); },
    setItem(key, value) { assertAllowed(); driver.setItem(key, value); },
    removeItem(key) { assertAllowed(); driver.removeItem(key); },
    keys(prefix) { assertAllowed(); return driver.keys(prefix); },
    getBlob(id, workspaceId) { assertAllowed(); return driver.getBlob(id, workspaceId); },
    writeGarbage(garbage, workspaceId) { assertAllowed(); driver.writeGarbage(garbage, workspaceId); },
    search(workspaceId) {
      assertAllowed();
      const backend = driver.search(workspaceId);
      if (!backend) return null;
      return {
        kind: backend.kind,
        replaceAll(docs) { assertAllowed(); backend.replaceAll(docs); },
        query(query, opts) { assertAllowed(); return backend.query(query, opts); }
      };
    },
    ...(driver.backup ? { backup(destPath: string) { assertAllowed(); return driver.backup!(destPath); } } : {}),
    close() { return driver.close(); }
  };
}

/**
 * Выбор драйвера хранения (этап 17 → Промпт 1.1): SQLite — дефолт (`better-sqlite3`),
 * файловый драйвер (`.data/db.json`) остаётся для dev и e2e — `AIWS_DB_DRIVER=file`,
 * PostgreSQL — для мультитенантного прод-контура: `AIWS_DB_DRIVER=postgres` + `DATABASE_URL`
 * (схема и драйвер — storage/pg-migrations.ts и storage/postgres.ts). Каталог данных —
 * `AIWS_DATA_DIR` или `.data` рядом с приложением.
 */
export function createStorageDriver(dataDir = process.env.AIWS_DATA_DIR ?? path.join(process.cwd(), ".data")): StorageDriver {
  const kind = process.env.AIWS_DB_DRIVER ?? "sqlite";
  if (kind === "file") return guardTenantDriver(createFileDriver(dataDir));
  if (kind === "postgres") {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("AIWS_DB_DRIVER=postgres требует DATABASE_URL (пример: postgresql://aiws:aiws@localhost:5432/aiws)");
    return createPostgresDriverSingleton(url);
  }
  return guardTenantDriver(createSqliteDriver(dataDir));
}
