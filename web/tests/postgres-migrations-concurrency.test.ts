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
  it("upgrades a populated v7 AI usage ledger to nullable anonymous actor without losing member rows", async () => {
    expect(liveReady, "CI requires a reachable live PostgreSQL instance").toBe(true);
    const admin = new Pool({ connectionString: LIVE_URL, max: 1 });
    await assertPgSafeHarness(admin, LIVE_URL, "postgres-migrations-concurrency", "migrator");
    const schema = `aiws_usage_upgrade_${randomUUID().replace(/-/g, "")}`;
    let schemaCreated = false;
    let pool: Pool | null = null;
    try {
      await admin.query(`CREATE SCHEMA ${schema}`);
      schemaCreated = true;
      pool = new Pool({ connectionString: LIVE_URL, max: 1, options: `-c search_path=${schema}` });
      await migratePostgres(pool);
      const tenantId = randomUUID();
      const userId = "usage-upgrade-member-" + randomUUID();
      await pool.query("INSERT INTO saas_tenants (id,name,status) VALUES ($1,'Usage upgrade fixture','active')", [tenantId]);
      await pool.query("INSERT INTO saas_tenant_memberships (tenant_id,user_id,role,status) VALUES ($1,$2,'tenant_admin','active')", [tenantId, userId]);
      await pool.query(
        `INSERT INTO saas_ai_provider_usage
         (id,tenant_id,actor_type,user_id,operation_id,category,provider,prompt_tokens,completion_tokens,total_tokens,idempotency_key)
         VALUES ($1,$2,'member',$3,'legacy-member-op','llm','fixture',2,3,5,'legacy-member-key')`,
        [randomUUID(), tenantId, userId]
      );

      // Reconstruct the persisted v7 table shape: no actor_type and NOT NULL user_id.
      await pool.query("ALTER TABLE saas_ai_provider_usage DROP CONSTRAINT saas_ai_provider_usage_actor_user_check");
      await pool.query("ALTER TABLE saas_ai_provider_usage DROP COLUMN actor_type");
      await pool.query("ALTER TABLE saas_ai_provider_usage ALTER COLUMN user_id SET NOT NULL");
      await migratePostgres(pool);

      const columns = await pool.query(
        `SELECT column_name,is_nullable,column_default
           FROM information_schema.columns
          WHERE table_schema=$1 AND table_name='saas_ai_provider_usage'
            AND column_name IN ('actor_type','user_id')`,
        [schema]
      );
      expect(columns.rows).toEqual(expect.arrayContaining([
        expect.objectContaining({ column_name: "actor_type", is_nullable: "NO", column_default: "'member'::text" }),
        expect.objectContaining({ column_name: "user_id", is_nullable: "YES" })
      ]));
      const legacy = await pool.query(
        "SELECT actor_type,user_id FROM saas_ai_provider_usage WHERE tenant_id=$1 AND operation_id='legacy-member-op'",
        [tenantId]
      );
      expect(legacy.rows).toEqual([{ actor_type: "member", user_id: userId }]);
      await pool.query(
        `INSERT INTO saas_ai_provider_usage
         (id,tenant_id,actor_type,user_id,operation_id,category,provider,prompt_tokens,completion_tokens,total_tokens,idempotency_key)
         VALUES ($1,$2,'public_widget_anonymous',NULL,'anonymous-upgrade-op','llm','fixture',1,1,2,'anonymous-upgrade-key')`,
        [randomUUID(), tenantId]
      );
      const anonymous = await pool.query(
        "SELECT actor_type,user_id FROM saas_ai_provider_usage WHERE tenant_id=$1 AND operation_id='anonymous-upgrade-op'",
        [tenantId]
      );
      expect(anonymous.rows).toEqual([{ actor_type: "public_widget_anonymous", user_id: null }]);
    } finally {
      await pool?.end();
      if (schemaCreated) await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await admin.end();
    }
  }, 60000);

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
