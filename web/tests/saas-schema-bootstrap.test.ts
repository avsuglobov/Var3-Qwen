import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { migratePostgres } from "@/lib/server/storage/pg-migrations";
import { assertPgSafeHarness } from "@/lib/server/storage/pg-safe-harness";

const databaseUrl = process.env.TXCORE_TEST_MIGRATION_URL;
if (process.env.AIWS_PG_LIVE_REQUIRED === "1" && !databaseUrl) {
  throw new Error("AIWS_PG_LIVE_REQUIRED=1, but TXCORE_TEST_MIGRATION_URL is missing");
}

describe.skipIf(!databaseUrl)("SaaS PostgreSQL schema bootstrap", () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl, max: 2 });
    await assertPgSafeHarness(pool, databaseUrl!, "saas-schema-bootstrap", "migrator");
    await migratePostgres(pool);
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it("initializes the SaaS foundation schema without creating business fixtures", async () => {
    const result = await pool.query(`
      SELECT
        to_regclass('saas_ai_credit_lots') IS NOT NULL AS lots,
        to_regclass('saas_ai_credit_ledger') IS NOT NULL AS ledger,
        to_regclass('saas_ai_usage_reservations') IS NOT NULL AS reservations,
        to_regclass('saas_ai_provider_usage') IS NOT NULL AS provider_usage,
        to_regclass('saas_assistants') IS NOT NULL AS assistants,
        to_regclass('saas_knowledge_sources') IS NOT NULL AS knowledge_sources,
        to_regclass('saas_support_sla_policies') IS NOT NULL AS sla_policies,
        to_regclass('saas_commercial_invoices') IS NOT NULL AS invoices
    `);
    expect(Object.values(result.rows[0])).toEqual(Array(8).fill(true));
  });
});
