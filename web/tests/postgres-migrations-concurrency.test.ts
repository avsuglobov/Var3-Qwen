import { randomUUID } from "node:crypto";
import net from "node:net";
import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { migratePostgres, PG_SCHEMA_VERSION } from "@/lib/server/storage/pg-migrations";
import { assertPgSafeHarness } from "@/lib/server/storage/pg-safe-harness";

/* Live PostgreSQL regression: several independent pools/process-like callers must be
   able to initialize the same database schema concurrently without pg_type races. */
const LIVE_URL = process.env.AIWS_PG_MIGRATION_URL ?? "";
const liveRequired = process.env.AIWS_PG_LIVE_REQUIRED === "1";

async function livePgReady(url: string): Promise<boolean> {
  if (!url) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return await new Promise((resolve) => {
    const socket = net.connect(Number(parsed.port || 5432), parsed.hostname, () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
    socket.setTimeout(1500, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

const liveReady = await livePgReady(LIVE_URL);

describe.skipIf(!liveReady && !liveRequired)("PostgreSQL schema migration concurrency", () => {
  it("serializes concurrent migration calls from independent pools", async () => {
    expect(liveReady, "CI requires a reachable live PostgreSQL instance").toBe(true);

    const admin = new Pool({ connectionString: LIVE_URL, max: 1 });
    await assertPgSafeHarness(admin, LIVE_URL, "postgres-migrations-concurrency", "migrator");
    const schema = `aiws_migration_race_${randomUUID().replace(/-/g, "")}`;
    const pools: Pool[] = [];
    let schemaCreated = false;

    try {
      // A private schema makes the test independent of other suites' table contents.
      await admin.query(`CREATE SCHEMA ${schema}`);
      schemaCreated = true;

      // Independent pools model separate app instances / Vitest workers. The server-side
      // search_path confines all DDL to this test schema; advisory locking remains DB-wide.
      for (let i = 0; i < 8; i += 1) {
        pools.push(
          new Pool({
            connectionString: LIVE_URL,
            max: 1,
            options: `-c search_path=${schema}`
          })
        );
      }

      // Start all migrations together to exercise the exact CREATE TABLE / pg_type race.
      await Promise.all(pools.map((pool) => migratePostgres(pool)));

      const check = await pools[0]!.query(`
        SELECT
          to_regclass('workspaces') IS NOT NULL AS has_workspaces,
          to_regclass('workspace_members') IS NOT NULL AS has_workspace_members,
          to_regclass('workspace_kv') IS NOT NULL AS has_workspace_kv,
          to_regclass('pg_schema_meta') IS NOT NULL AS has_schema_meta,
          to_regclass('saas_import_job_rows') IS NOT NULL AS has_import_job_rows,
          (SELECT count(*)::int FROM workspaces WHERE id = 'default') AS default_workspace_count,
          (SELECT value FROM pg_schema_meta WHERE key = 'version') AS schema_version
      `);
      expect(check.rows[0]).toMatchObject({
        has_workspaces: true,
        has_workspace_members: true,
        has_workspace_kv: true,
        has_schema_meta: true,
        has_import_job_rows: true,
        default_workspace_count: 1,
        schema_version: String(PG_SCHEMA_VERSION)
      });
    } finally {
      // Close every pool before dropping the isolated schema.
      await Promise.all(pools.map((pool) => pool.end()));
      if (schemaCreated) {
        await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      }
      await admin.end();
    }
  }, 60000);
});
