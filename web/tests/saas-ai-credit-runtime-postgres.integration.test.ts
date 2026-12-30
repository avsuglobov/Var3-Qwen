import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migratePostgres } from "@/lib/server/storage/pg-migrations";
import { assertPgSafeHarness } from "@/lib/server/storage/pg-safe-harness";

const adminUrl = process.env.TXCORE_TEST_MIGRATION_URL;
if (process.env.AIWS_PG_LIVE_REQUIRED === "1" && !adminUrl) {
  throw new Error("AIWS_PG_LIVE_REQUIRED=1, but TXCORE_TEST_MIGRATION_URL is missing");
}
const enabled = Boolean(adminUrl);

describe.skipIf(!enabled)("W-4.12 AI credit runtime — live PostgreSQL", () => {
  let pool: Pool;
  let dataDir = "";
  let tenantId = "";
  let userId = "";
  let issueLot: typeof import("@/lib/server/saas/ai-credit-runtime").issueAiCreditLot;
  let reserve: typeof import("@/lib/server/saas/ai-credit-runtime").reserveAiUsage;
  let settle: typeof import("@/lib/server/saas/ai-credit-runtime").settleAiUsage;
  let release: typeof import("@/lib/server/saas/ai-credit-runtime").releaseAiUsageReservation;

  beforeAll(async () => {
    const testDatabaseHost = new URL(adminUrl!).hostname;
    if (testDatabaseHost !== "localhost" && testDatabaseHost !== "127.0.0.1") {
      throw new Error("W4-004 acceptance refuses a non-local PostgreSQL database");
    }
    pool = new Pool({ connectionString: adminUrl, max: 10 });
    await assertPgSafeHarness(pool, adminUrl!, "saas-ai-credit-runtime", "migrator");
    await migratePostgres(pool);

    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL!;
    dataDir = mkdtempSync(join(tmpdir(), "aiws-w4-ai-credit-"));
    process.env.AIWS_DATA_DIR = dataDir;

    tenantId = randomUUID();
    userId = "w412-credit-user-" + randomUUID();
    await pool.query(
      "INSERT INTO saas_tenants (id, name, status, generation_epoch) VALUES ($1, 'Synthetic AI Credit Tenant', 'active', 1)",
      [tenantId]
    );
    await pool.query(
      "INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status, scope_generation_epoch) VALUES ($1, $2, 'tenant_admin', 'active', 1)",
      [tenantId, userId]
    );

    const runtime = await import("@/lib/server/saas/ai-credit-runtime");
    issueLot = runtime.issueAiCreditLot;
    reserve = runtime.reserveAiUsage;
    settle = runtime.settleAiUsage;
    release = runtime.releaseAiUsageReservation;

    const { getServerStore } = await import("@/lib/server/store");
    const driver = getServerStore().driver as unknown as { whenReady?: () => Promise<void> };
    if (typeof driver.whenReady === "function") await driver.whenReady();

    // The application bootstrap runs migratePostgres() and restores the legacy
    // transition trigger. Re-apply W4-004 afterwards, strictly on the guarded
    // disposable localhost database, so this test exercises the actual extension.
    const periodIdentitySql = readFileSync(
      new URL("../../infra/saas/w4/W4-003-ai-reservation-period-identity.sql", import.meta.url),
      "utf8"
    );
    await pool.query(periodIdentitySql);
    const settlementIdentitySql = readFileSync(
      new URL("../../infra/saas/w4/W4-004-ai-settlement-idempotency.sql", import.meta.url),
      "utf8"
    );
    await pool.query(settlementIdentitySql);
  });

  afterAll(async () => {
    if (pool) await pool.end();
    if (dataDir) rmSync(dataDir, { recursive: true, force: true });
  });

  it("serializes concurrent reservations, replays idempotently, settles once and preserves ledger constraints", async () => {
    const sourceRef = "w412-live-pg-" + randomUUID();
    const issued = await issueLot({
      tenantId, kind: "purchased", amount: 100, expiresAt: null,
      sourceRef, actorUserId: userId
    });
    const replayedLot = await issueLot({
      tenantId, kind: "purchased", amount: 100, expiresAt: null,
      sourceRef, actorUserId: userId
    });
    expect(replayedLot).toEqual(issued);

    const periodKey = new Date(Date.now() - 60_000).toISOString();
    const attempts = await Promise.allSettled([
      reserve({ tenantId, userId, category: "chat", operationId: "concurrent-a-" + randomUUID(),
        periodKey, estimatedCredits: 60, reservationTtlSeconds: 300 }),
      reserve({ tenantId, userId, category: "chat", operationId: "concurrent-b-" + randomUUID(),
        periodKey, estimatedCredits: 30, reservationTtlSeconds: 300 }),
      reserve({ tenantId, userId, category: "chat", operationId: "concurrent-c-" + randomUUID(),
        periodKey, estimatedCredits: 30, reservationTtlSeconds: 300 })
    ]);
    const fulfilled = attempts.filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof reserve>>> => r.status === "fulfilled");
    const rejected = attempts.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(2);
    expect(rejected).toHaveLength(1);
    const concurrentlyReserved = fulfilled.reduce((sum, r) => sum + (r.value.reservedCredits ?? 0), 0);
    expect(concurrentlyReserved).toBeGreaterThan(0);
    expect(concurrentlyReserved).toBeLessThanOrEqual(100);
    expect(String((rejected[0] as PromiseRejectedResult).reason)).toContain("Insufficient organization AI balance");

    const winning = fulfilled[0].value;
    const winnerRow = (await pool.query(
      "SELECT operation_id FROM saas_ai_usage_reservations WHERE id = $1", [winning.reservationId]
    )).rows[0];
    const replay = await reserve({
      tenantId, userId, category: "chat", operationId: String(winnerRow.operation_id),
      periodKey, estimatedCredits: winning.reservedCredits, reservationTtlSeconds: 300
    });
    expect(replay).toEqual(winning);

    const operationId = String(winnerRow.operation_id);
    const settled = await settle({
      tenantId, operationId, actualCredits: 45, idempotencyKey: "w412-settle-" + randomUUID()
    });
    expect(settled.consumedCredits).toBe(45);
    expect(settled.organizationBalance).toBe(55);
    await expect(settle({
      tenantId, operationId, actualCredits: 45, idempotencyKey: String((await pool.query(
        "SELECT settlement_idempotency_key FROM saas_ai_usage_reservations WHERE tenant_id = $1 AND operation_id = $2",
        [tenantId, operationId]
      )).rows[0].settlement_idempotency_key)
    })).resolves.toMatchObject({ consumedCredits: 45, organizationBalance: 55 });
    await expect(settle({
      tenantId, operationId, actualCredits: 45, idempotencyKey: "w412-settle-replay-" + randomUUID()
    })).rejects.toThrow("AI settlement idempotency conflict: key changed");
    await expect(settle({
      tenantId, operationId, actualCredits: 46, idempotencyKey: "w412-settle-conflict-" + randomUUID()
    })).rejects.toThrow("AI settlement idempotency conflict");

    const otherReservation = fulfilled[1].value;
    const otherOperation = String((await pool.query(
      "SELECT operation_id FROM saas_ai_usage_reservations WHERE id = $1", [otherReservation.reservationId]
    )).rows[0].operation_id);
    const releaseRace = await Promise.allSettled([
      release(tenantId, otherOperation),
      settle({ tenantId, operationId: otherOperation, actualCredits: 2, idempotencyKey: "race-settle-" + randomUUID() })
    ]);
    const raceState = (await pool.query(
      "SELECT status FROM saas_ai_usage_reservations WHERE tenant_id = $1 AND operation_id = $2",
      [tenantId, otherOperation]
    )).rows[0].status;
    expect(["released", "settled"]).toContain(raceState);
    if (raceState === "released") {
      expect(releaseRace[0].status).toBe("fulfilled");
      expect(releaseRace[0].status === "fulfilled" && releaseRace[0].value).toBe(true);
      expect(releaseRace[1].status).toBe("rejected");
    } else {
      expect(releaseRace[1].status).toBe("fulfilled");
      expect(releaseRace[0].status).toBe("fulfilled");
      expect(releaseRace[0].status === "fulfilled" && releaseRace[0].value).toBe(false);
    }

    const zeroOperation = "zero-settlement-" + randomUUID();
    await reserve({ tenantId, userId, category: "chat", operationId: zeroOperation, periodKey, estimatedCredits: null, reservationTtlSeconds: 300 });
    await settle({ tenantId, operationId: zeroOperation, actualCredits: 0, idempotencyKey: "zero-key" });
    await expect(settle({ tenantId, operationId: zeroOperation, actualCredits: 0, idempotencyKey: "zero-key-replay" }))
      .rejects.toThrow("AI settlement idempotency conflict: key changed");
    const zeroRow = (await pool.query(
      "SELECT settlement_idempotency_key FROM saas_ai_usage_reservations WHERE tenant_id = $1 AND operation_id = $2",
      [tenantId, zeroOperation]
    )).rows[0];
    expect(zeroRow.settlement_idempotency_key).toBe("zero-key");

    const missingSettlementKeyOperation = "missing-settlement-key-" + randomUUID();
    const missingSettlementKeyId = randomUUID();
    await pool.query(
      `INSERT INTO saas_ai_usage_reservations
       (id, tenant_id, user_id, category, operation_id, estimated_credits, status, expires_at)
       VALUES ($1, $2, $3, 'chat', $4, NULL, 'reserved', now() + interval '5 minutes')`,
      [missingSettlementKeyId, tenantId, userId, missingSettlementKeyOperation]
    );
    await expect(pool.query(
      "UPDATE saas_ai_usage_reservations SET status = 'settled', actual_credits = 0, settled_at = now() WHERE id = $1",
      [missingSettlementKeyId]
    )).rejects.toMatchObject({ code: "23514" });

    const legacySettledOperation = "legacy-settled-" + randomUUID();
    await pool.query(
      `INSERT INTO saas_ai_usage_reservations
       (id, tenant_id, user_id, category, operation_id, estimated_credits, actual_credits, status, expires_at, settled_at)
       VALUES ($1, $2, $3, 'chat', $4, NULL, 0, 'settled', now() + interval '5 minutes', now())`,
      [randomUUID(), tenantId, userId, legacySettledOperation]
    );
    await expect(settle({
      tenantId, operationId: legacySettledOperation, actualCredits: 0, idempotencyKey: "legacy-settlement-replay"
    })).rejects.toThrow("AI settlement identity is missing; reconciliation is required");

    const expiredOperation = "expired-" + randomUUID();
    await reserve({
      tenantId, userId, category: "chat", operationId: expiredOperation,
      periodKey, estimatedCredits: 5, reservationTtlSeconds: 1
    });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await expect(reserve({
      tenantId, userId, category: "chat", operationId: expiredOperation,
      periodKey, estimatedCredits: 5, reservationTtlSeconds: 300
    })).rejects.toThrow("AI operation reservation expired; reconciliation is required");

    const periodOperation = "period-bound-" + randomUUID();
    await reserve({
      tenantId, userId, category: "chat", operationId: periodOperation,
      periodKey, estimatedCredits: 5, reservationTtlSeconds: 300
    });
    await expect(reserve({
      tenantId, userId, category: "chat", operationId: periodOperation,
      periodKey: new Date(Date.now() + 86400_000).toISOString(), estimatedCredits: 5, reservationTtlSeconds: 300
    })).rejects.toThrow("AI reservation idempotency conflict: period changed");

    const legacyOperation = "legacy-period-" + randomUUID();
    await pool.query(
      `INSERT INTO saas_ai_usage_reservations
       (id, tenant_id, user_id, category, operation_id, estimated_credits, status, expires_at)
       VALUES ($1, $2, $3, 'chat', $4, 1, 'reserved', now() + interval '5 minutes')`,
      [randomUUID(), tenantId, userId, legacyOperation]
    );
    await expect(reserve({
      tenantId, userId, category: "chat", operationId: legacyOperation,
      periodKey, estimatedCredits: 1, reservationTtlSeconds: 300
    })).rejects.toThrow("AI reservation period is missing; reconciliation is required");

    const grant = (await pool.query(
      "SELECT id FROM saas_ai_credit_ledger WHERE tenant_id = $1 AND lot_id = $2 AND entry_type = 'grant'",
      [tenantId, issued.lotId]
    )).rows[0];
    await expect(pool.query(
      "UPDATE saas_ai_credit_ledger SET delta_credits = delta_credits + 1 WHERE id = $1",
      [grant.id]
    )).rejects.toMatchObject({ code: "55000" });
    await expect(pool.query(
      "UPDATE saas_ai_credit_lots SET issued_credits = issued_credits + 1 WHERE id = $1",
      [issued.lotId]
    )).rejects.toMatchObject({ code: "55000" });

    const totals = await pool.query(
      `SELECT
         (SELECT count(*)::int FROM saas_ai_credit_ledger WHERE tenant_id = $1 AND operation_id = $2 AND entry_type = 'consume') AS consume_rows,
         (SELECT status FROM saas_ai_usage_reservations WHERE tenant_id = $1 AND operation_id = $2) AS reservation_status`,
      [tenantId, operationId]
    );
    expect(totals.rows[0]).toEqual({ consume_rows: 1, reservation_status: "settled" });
  });
});
