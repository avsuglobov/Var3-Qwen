import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  lots: [] as Array<Record<string, unknown>>,
  ledger: [] as Array<Record<string, unknown>>,
  reservations: [] as Array<Record<string, unknown>>,
  limits: [] as Array<Record<string, unknown>>
}));

vi.mock("@/lib/server/store", () => {
  const query = async (sql: string, values: unknown[] = []) => {
    const tenantId = String(values[0] ?? "");
    if (sql.includes("SELECT id FROM saas_tenants")) return { rows: [{ id: tenantId }] };
    if (sql.includes("SELECT id, lot_kind, issued_credits, expires_at FROM saas_ai_credit_lots")) {
      const row = state.lots.find((lot) => lot.tenant_id === tenantId && lot.source_ref === values[1]);
      return { rows: row ? [row] : [] };
    }
    if (sql.includes("INSERT INTO saas_ai_credit_lots")) {
      state.lots.push({
        id: values[0], tenant_id: values[1], lot_kind: values[2], issued_credits: values[3],
        expires_at: values[4], source_ref: values[5], created_by: values[6], created_at: new Date()
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO saas_ai_credit_ledger")) {
      if (sql.includes("'grant'")) {
        state.ledger.push({ tenant_id: values[1], lot_id: values[2], operation_id: values[3], entry_type: "grant", delta_credits: values[4], idempotency_key: values[5], occurred_at: new Date() });
      } else if (sql.includes("'consume'")) {
        state.ledger.push({ tenant_id: values[1], lot_id: values[2], reservation_id: values[3], user_id: values[4], category: values[5], operation_id: values[6], entry_type: "consume", delta_credits: values[7], idempotency_key: values[8], occurred_at: new Date() });
      } else if (sql.includes("'in_flight_overage'")) {
        state.ledger.push({ tenant_id: values[1], user_id: values[2], category: values[3], operation_id: values[4], entry_type: "in_flight_overage", delta_credits: values[5], idempotency_key: values[6], occurred_at: new Date() });
      }
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes("FROM saas_ai_usage_reservations WHERE tenant_id = $1 AND operation_id = $2 FOR UPDATE")) {
      const row = state.reservations.find((r) => r.tenant_id === tenantId && r.operation_id === values[1]);
      return { rows: row ? [row] : [] };
    }
    if (sql.includes("SELECT (") && sql.includes("active_lots")) {
      const activeLots = state.lots.filter((lot) => lot.tenant_id === tenantId && (lot.expires_at === null || new Date(String(lot.expires_at)).getTime() > Date.now()));
      const activeBalance = activeLots.reduce((sum, lot) => sum + state.ledger.filter((entry) => entry.tenant_id === tenantId && entry.lot_id === lot.id).reduce((n, entry) => n + Number(entry.delta_credits), 0), 0);
      const overage = state.ledger.filter((entry) => entry.tenant_id === tenantId && entry.entry_type === "in_flight_overage").reduce((n, entry) => n + Number(entry.delta_credits), 0);
      return { rows: [{ balance: String(activeBalance + overage) }] };
    }
    if (sql.includes("SELECT category, max_credits FROM saas_ai_user_limits")) {
      return { rows: state.limits.filter((limit) => limit.tenant_id === tenantId && limit.user_id === values[1] && limit.period_key === values[2] && (limit.category === "*" || limit.category === values[3])) };
    }
    if (sql.includes("AS total_used") && sql.includes("AS category_used")) {
      const start = new Date(String(values[2])).getTime();
      const rows = state.ledger.filter((entry) => entry.tenant_id === tenantId && entry.user_id === values[1] && new Date(String(entry.occurred_at)).getTime() >= start && ["consume", "in_flight_overage"].includes(String(entry.entry_type)));
      return { rows: [{ total_used: String(rows.reduce((n, entry) => n - Number(entry.delta_credits), 0)), category_used: String(rows.filter((entry) => entry.category === values[3]).reduce((n, entry) => n - Number(entry.delta_credits), 0)) }] };
    }
    if (sql.includes("AS total_reserved") && sql.includes("AS category_reserved")) {
      const start = new Date(String(values[2])).getTime();
      const rows = state.reservations.filter((r) => r.tenant_id === tenantId && r.user_id === values[1] && r.status === "reserved" && new Date(String(r.expires_at)).getTime() > Date.now() && new Date(String(r.created_at)).getTime() >= start);
      return { rows: [{ total_reserved: String(rows.reduce((n, r) => n + Number(r.estimated_credits ?? 0), 0)), category_reserved: String(rows.filter((r) => r.category === values[3]).reduce((n, r) => n + Number(r.estimated_credits ?? 0), 0)) }] };
    }
    if (sql.includes("AS reserved") && sql.includes("saas_ai_usage_reservations")) {
      return { rows: [{ reserved: String(state.reservations.filter((r) => r.tenant_id === tenantId && r.status === "reserved" && new Date(String(r.expires_at)).getTime() > Date.now()).reduce((n, r) => n + Number(r.estimated_credits ?? 0), 0)) }] };
    }
    if (sql.includes("INSERT INTO saas_ai_usage_reservations")) {
      state.reservations.push({
        id: values[0], tenant_id: values[1], user_id: values[2], category: values[3], operation_id: values[4],
        period_key: values[5], estimated_credits: values[6], status: "reserved", actual_credits: null, created_at: new Date(), expires_at: new Date(Date.now() + Number(values[7]) * 1000)
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes("SELECT * FROM saas_ai_usage_reservations")) {
      const row = state.reservations.find((r) => r.tenant_id === tenantId && r.operation_id === values[1]);
      return { rows: row ? [row] : [] };
    }
    if (sql.includes("AS consumed") && sql.includes("operation_id = $2")) {
      const consumed = state.ledger.filter((entry) => entry.tenant_id === tenantId && entry.operation_id === values[1] && ["consume", "in_flight_overage"].includes(String(entry.entry_type))).reduce((n, entry) => n - Number(entry.delta_credits), 0);
      return { rows: [{ consumed: String(consumed) }] };
    }
    if (sql.includes("SELECT l.id, l.lot_kind")) {
      const rows = state.lots.filter((lot) => lot.tenant_id === tenantId && (lot.expires_at === null || new Date(String(lot.expires_at)).getTime() > Date.now())).map((lot) => ({
        id: lot.id, lot_kind: lot.lot_kind, issued_credits: lot.issued_credits, expires_at: lot.expires_at, created_at: lot.created_at,
        remaining_credits: String(state.ledger.filter((entry) => entry.tenant_id === tenantId && entry.lot_id === lot.id).reduce((n, entry) => n + Number(entry.delta_credits), 0))
      }));
      return { rows };
    }
    if (sql.includes("UPDATE saas_ai_usage_reservations SET status = 'settled'")) {
      const row = state.reservations.find((r) => r.id === values[0] && r.status === "reserved");
      if (row) { row.status = "settled"; row.actual_credits = values[1]; row.settlement_idempotency_key = values[2]; row.settled_at = new Date(); }
      return { rows: row ? [{ id: row.id }] : [], rowCount: row ? 1 : 0 };
    }
    if (sql.includes("UPDATE saas_ai_usage_reservations SET status = 'released'")) {
      const row = state.reservations.find((r) => r.tenant_id === tenantId && r.operation_id === values[1] && r.status === "reserved");
      if (row) row.status = "released";
      return { rows: row ? [{ id: row.id }] : [], rowCount: row ? 1 : 0 };
    }
    return { rows: [] };
  };
  return {
    getServerStore: () => ({
      driver: {
        name: "postgres",
        whenReady: async () => undefined,
        query,
        transaction: async <T>(work: (client: { query: typeof query }) => Promise<T>) => work({ query })
      }
    })
  };
});

import { issueAiCreditLot, releaseAiUsageReservation, reserveAiUsage, settleAiUsage } from "@/lib/server/saas/ai-credit-runtime";

const tenantId = "tenant-runtime-test";
const userId = "user-runtime-test";
const periodKey = "2026-12-01T00:00:00.000Z";

describe("W-4.16 AI credit runtime transactional guarantees", () => {
  beforeEach(() => {
    state.lots = [];
    state.ledger = [];
    state.reservations = [];
    state.limits = [];
  });

  async function grantCredits(amount: number, expiresAt = new Date(Date.now() + 86400000)) {
    await issueAiCreditLot({
      tenantId, kind: "plan_period", amount, expiresAt,
      sourceRef: `fixture-${state.lots.length}`, actorUserId: "owner-test"
    });
  }

  it("counts active reservations before admitting another organization reservation", async () => {
    await grantCredits(10);
    const first = await reserveAiUsage({ tenantId, userId, category: "llm", operationId: "op-a", periodKey, estimatedCredits: 7, reservationTtlSeconds: 300 });
    expect(first).toMatchObject({ reservedCredits: 7 });
    await expect(reserveAiUsage({ tenantId, userId, category: "search", operationId: "op-b", periodKey, estimatedCredits: 5, reservationTtlSeconds: 300 })).rejects.toThrow(/balance/i);
  });

  it("applies the overall personal limit across categories, not only the current category", async () => {
    state.limits.push({ tenant_id: tenantId, user_id: userId, category: "*", period_key: periodKey, max_credits: 10 });
    state.ledger.push({ tenant_id: tenantId, user_id: userId, category: "text", operation_id: "prior", entry_type: "consume", delta_credits: -8, occurred_at: new Date() });
    await grantCredits(100);
    await expect(reserveAiUsage({ tenantId, userId, category: "search", operationId: "op-c", periodKey, estimatedCredits: 3, reservationTtlSeconds: 300 })).rejects.toThrow(/personal/i);
  });

  it("records an operation with unknown estimate and settles it only once", async () => {
    await grantCredits(10);
    const reservation = await reserveAiUsage({ tenantId, userId, category: "llm", operationId: "op-d", periodKey, estimatedCredits: null, reservationTtlSeconds: 300 });
    expect(reservation.reservationId).toBeTruthy();
    expect(reservation.reservedCredits).toBeNull();
    const first = await settleAiUsage({ tenantId, operationId: "op-d", actualCredits: 4, idempotencyKey: "settle-op-d" });
    const replay = await settleAiUsage({ tenantId, operationId: "op-d", actualCredits: 4, idempotencyKey: "settle-op-d" });
    expect(first.consumedCredits).toBe(4);
    expect(replay).toEqual(first);
    await expect(settleAiUsage({ tenantId, operationId: "op-d", actualCredits: 4, idempotencyKey: "settle-op-d-retry" }))
      .rejects.toThrow(/settlement idempotency conflict: key changed/i);
    expect(state.ledger.filter((entry) => entry.operation_id === "op-d" && entry.entry_type === "consume")).toHaveLength(1);
    await expect(settleAiUsage({ tenantId, operationId: "op-d", actualCredits: 5, idempotencyKey: "settle-op-d" })).rejects.toThrow(/actual usage changed/i);
  });

  it("persists settlement identity even when actual usage is zero", async () => {
    await grantCredits(10);
    await reserveAiUsage({ tenantId, userId, category: "llm", operationId: "op-zero", periodKey, estimatedCredits: null, reservationTtlSeconds: 300 });
    const first = await settleAiUsage({ tenantId, operationId: "op-zero", actualCredits: 0, idempotencyKey: "settle-zero" });
    expect(first.consumedCredits).toBe(0);
    expect(state.reservations.find((r) => r.operation_id === "op-zero")?.settlement_idempotency_key).toBe("settle-zero");
    await expect(settleAiUsage({ tenantId, operationId: "op-zero", actualCredits: 0, idempotencyKey: "settle-zero-replay" }))
      .rejects.toThrow(/settlement idempotency conflict: key changed/i);
    const legacy = state.reservations.find((r) => r.operation_id === "op-zero");
    if (legacy) legacy.settlement_idempotency_key = null;
    await expect(settleAiUsage({ tenantId, operationId: "op-zero", actualCredits: 0, idempotencyKey: "settle-zero" }))
      .rejects.toThrow(/settlement identity is missing; reconciliation is required/i);
  });

  it("fails closed when the same operation retries an expired reservation", async () => {
    await grantCredits(10);
    const first = await reserveAiUsage({ tenantId, userId, category: "llm", operationId: "op-expired", periodKey, estimatedCredits: 4, reservationTtlSeconds: 300 });
    expect(first.reservedCredits).toBe(4);
    const activeReplay = await reserveAiUsage({ tenantId, userId, category: "llm", operationId: "op-expired", periodKey, estimatedCredits: 4, reservationTtlSeconds: 300 });
    expect(activeReplay).toEqual(first);
    const stored = state.reservations.find((row) => row.operation_id === "op-expired");
    expect(stored).toBeDefined();
    if (stored) stored.expires_at = new Date(Date.now() - 1000);
    await expect(reserveAiUsage({ tenantId, userId, category: "llm", operationId: "op-expired", periodKey, estimatedCredits: 4, reservationTtlSeconds: 300 }))
      .rejects.toThrow(/reservation expired; reconciliation is required/i);
  });

  it("binds an operation replay to its original period and rejects legacy rows without period identity", async () => {
    await grantCredits(20);
    const original = await reserveAiUsage({ tenantId, userId, category: "llm", operationId: "op-period", periodKey, estimatedCredits: 4, reservationTtlSeconds: 300 });
    await expect(reserveAiUsage({ tenantId, userId, category: "llm", operationId: "op-period", periodKey: "2027-01-01T00:00:00.000Z", estimatedCredits: 4, reservationTtlSeconds: 300 }))
      .rejects.toThrow(/period changed/i);
    expect(await reserveAiUsage({ tenantId, userId, category: "llm", operationId: "op-period", periodKey, estimatedCredits: 4, reservationTtlSeconds: 300 })).toEqual(original);

    const legacy = state.reservations.find((row) => row.operation_id === "op-period");
    expect(legacy?.period_key).toBe(periodKey);
    if (legacy) legacy.period_key = null;
    await expect(reserveAiUsage({ tenantId, userId, category: "llm", operationId: "op-period", periodKey, estimatedCredits: 4, reservationTtlSeconds: 300 }))
      .rejects.toThrow(/period is missing; reconciliation is required/i);
  });

  it("serializes release with settlement state transitions", async () => {
    await grantCredits(10);
    await reserveAiUsage({ tenantId, userId, category: "llm", operationId: "op-release", periodKey, estimatedCredits: 3, reservationTtlSeconds: 300 });
    expect(await releaseAiUsageReservation(tenantId, "op-release")).toBe(true);
    expect(await releaseAiUsageReservation(tenantId, "op-release")).toBe(false);
    await expect(settleAiUsage({ tenantId, operationId: "op-release", actualCredits: 1, idempotencyKey: "release-race" }))
      .rejects.toThrow(/already finalized/i);
  });

  it("does not reserve expired plan-period lots", async () => {
    await grantCredits(10, new Date(Date.now() - 1000));
    await expect(reserveAiUsage({ tenantId, userId, category: "llm", operationId: "op-e", periodKey, estimatedCredits: 1, reservationTtlSeconds: 300 })).rejects.toThrow(/balance/i);
  });
});
