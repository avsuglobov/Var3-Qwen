import { randomUUID } from "node:crypto";
import net from "node:net";
import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { migratePostgres as migrateV1 } from "./fixtures/pg-migrations-v1";
import { migratePostgres, PG_SCHEMA_VERSION } from "@/lib/server/storage/pg-migrations";

const LIVE_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "";
const liveRequired = process.env.AIWS_PG_LIVE_REQUIRED === "1";

async function livePgReady(url: string): Promise<boolean> {
  if (!url) return false;
  let parsed: URL;
  try { parsed = new URL(url); } catch { return false; }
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

describe.skipIf(!liveReady && !liveRequired)("PostgreSQL application schema v1 → v7 upgrade", () => {
  it("preserves v1 data, rolls back a failed upgrade, retries safely, and is idempotent", async () => {
    expect(liveReady, "CI requires a reachable live PostgreSQL instance").toBe(true);
    expect(PG_SCHEMA_VERSION).toBe(7);

    const admin = new Pool({ connectionString: LIVE_URL, max: 1 });
    const schema = `aiws_upgrade_${randomUUID().replace(/-/g, "")}`;
    let schemaCreated = false;
    let app: Pool | null = null;

    try {
      await admin.query(`CREATE SCHEMA "${schema}"`);
      schemaCreated = true;
      app = new Pool({
        connectionString: LIVE_URL,
        max: 1,
        options: `-c search_path=${schema}`
      });

      // Reproduce the exact application migration source from main@749a4048 (v1).
      await migrateV1(app);
      const before = await app.query("SELECT value FROM pg_schema_meta WHERE key='version'");
      expect(before.rows[0]?.value).toBe("1");

      await app.query(
        "INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'Legacy workspace','legacy-upgrade-workspace','free')",
        ["legacy-upgrade-workspace"]
      );
      await app.query(
        "INSERT INTO workspace_kv (workspace_id,key,value) VALUES ($1,'upgrade-preservation',$2::jsonb)",
        ["legacy-upgrade-workspace", JSON.stringify({ source: "main-v1", preserved: true })]
      );

      // Force a deterministic mid-upgrade DDL error. The view occupies the name of a
      // W-4 table absent from v1; the subsequent ALTER TABLE must fail. All DDL/version
      // writes from this migration attempt must roll back atomically.
      await app.query(
        "CREATE VIEW saas_commercial_owner_approvals AS SELECT NULL::uuid AS id"
      );
      await expect(migratePostgres(app)).rejects.toBeTruthy();

      const afterFailure = await app.query(`
        SELECT
          (SELECT value FROM pg_schema_meta WHERE key='version') AS version,
          to_regclass('saas_plan_catalog') IS NOT NULL AS has_plan_catalog
      `);
      expect(afterFailure.rows[0]).toEqual({ version: "1", has_plan_catalog: false });

      const preservedAfterFailure = await app.query(
        "SELECT value FROM workspace_kv WHERE workspace_id=$1 AND key='upgrade-preservation'",
        ["legacy-upgrade-workspace"]
      );
      expect(preservedAfterFailure.rows[0]?.value).toEqual({ source: "main-v1", preserved: true });

      await app.query("DROP VIEW saas_commercial_owner_approvals");
      await migratePostgres(app);

      const upgraded = await app.query(`
        SELECT
          (SELECT value FROM pg_schema_meta WHERE key='version') AS version,
          to_regclass('saas_plan_catalog') IS NOT NULL AS has_plan_catalog,
          to_regclass('saas_assistant_versions') IS NOT NULL AS has_assistant_versions
      `);
      expect(upgraded.rows[0]).toEqual({
        version: String(PG_SCHEMA_VERSION),
        has_plan_catalog: true,
        has_assistant_versions: true
      });

      const preservedAfterUpgrade = await app.query(
        "SELECT value FROM workspace_kv WHERE workspace_id=$1 AND key='upgrade-preservation'",
        ["legacy-upgrade-workspace"]
      );
      expect(preservedAfterUpgrade.rows[0]?.value).toEqual({ source: "main-v1", preserved: true });

      // A second application must be harmless and must not rewrite preserved data.
      await migratePostgres(app);
      const repeated = await app.query(
        "SELECT value FROM pg_schema_meta WHERE key='version'"
      );
      expect(repeated.rows[0]?.value).toBe(String(PG_SCHEMA_VERSION));
    } finally {
      if (app) await app.end();
      if (schemaCreated) await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.end();
    }
  }, 120000);
});
