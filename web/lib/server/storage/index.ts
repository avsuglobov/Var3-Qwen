import path from "node:path";
import { createFileDriver } from "./file-driver";
import { createSqliteDriver } from "./sqlite-driver";
import { createPostgresDriverSingleton } from "./postgres";
import type { StorageDriver } from "./types";

export type { StorageDriver } from "./types";
export { blobId, blobRefId, isBlobRef } from "./attachments";

/**
 * Выбор драйвера хранения (этап 17 → Промпт 1.1): SQLite — дефолт (`better-sqlite3`),
 * файловый драйвер (`.data/db.json`) остаётся для dev и e2e — `AIWS_DB_DRIVER=file`,
 * PostgreSQL — для мультитенантного прод-контура: `AIWS_DB_DRIVER=postgres` + `DATABASE_URL`
 * (схема и драйвер — storage/pg-migrations.ts и storage/postgres.ts). Каталог данных —
 * `AIWS_DATA_DIR` или `.data` рядом с приложением.
 */
export function createStorageDriver(dataDir = process.env.AIWS_DATA_DIR ?? path.join(process.cwd(), ".data")): StorageDriver {
  const kind = process.env.AIWS_DB_DRIVER ?? "sqlite";
  if (kind === "file") return createFileDriver(dataDir);
  if (kind === "postgres") {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("AIWS_DB_DRIVER=postgres требует DATABASE_URL (пример: postgresql://aiws:aiws@localhost:5432/aiws)");
    return createPostgresDriverSingleton(url);
  }
  return createSqliteDriver(dataDir);
}
