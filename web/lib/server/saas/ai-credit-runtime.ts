import { randomUUID } from "node:crypto";
import { getServerStore } from "@/lib/server/store";
import { orderCreditLotsForSpend } from "./ai-credit-contract";

interface QueryResult {
  rows: Record<string, unknown>[];
  rowCount?: number | null;
}
interface Queryable {
  query(sql: string, values?: unknown[]): Promise<QueryResult>;
}
interface TransactionalStore extends Queryable {
  transaction<T>(work: (client: Queryable) => Promise<T>): Promise<T>;
}
function aiCreditStore(): TransactionalStore {
  const driver = getServerStore().driver;
  if (driver.name !== "postgres") throw new Error("AI credit runtime requires PostgreSQL");
  const candidate = driver as typeof driver & Partial<TransactionalStore>;
  if (typeof candidate.transaction !== "function" || typeof candidate.query !== "function") {
    throw new Error("AI credit transaction capability is unavailable");
  }
  return candidate as TransactionalStore;
}
async function readyStore(): Promise<TransactionalStore> {
  const store = aiCreditStore();
  const readiness = getServerStore().driver as unknown as { whenReady?: () => Promise<void> };
  if (typeof readiness.whenReady === "function") await readiness.whenReady();
  return store;
}
function text(value: string, name: string, max = 160): string {
  const result = value.trim();
  if (!result || result.length > max) throw new Error(`Invalid ${name}`);
  return result;
}
function credits(value: number, name: string, allowZero = false): number {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1) || value > 9_000_000_000_000_000) {
    throw new Error(`Invalid ${name}`);
  }
  return value;
}
function dbInteger(value: unknown, name: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return credits(parsed, name, true);
}

const ORGANIZATION_AI_BALANCE_SQL = `
  SELECT (
    COALESCE((
      SELECT sum(lot_balance) FROM (
        SELECT l.id, COALESCE(sum(g.delta_credits), 0)::bigint AS lot_balance
        FROM saas_ai_credit_lots l
        LEFT JOIN saas_ai_credit_ledger g ON g.tenant_id = l.tenant_id AND g.lot_id = l.id
        WHERE l.tenant_id = $1 AND (l.expires_at IS NULL OR l.expires_at > now())
        GROUP BY l.id
      ) active_lots
    ), 0)
    + COALESCE((
      SELECT sum(delta_credits) FROM saas_ai_credit_ledger
      WHERE tenant_id = $1 AND entry_type = 'in_flight_overage'
    ), 0)
  )::text AS balance
`;

export interface IssueAiCreditLotInput {
  tenantId: string;
  kind: "plan_period" | "purchased" | "correction";
  amount: number;
  expiresAt: Date | null;
  sourceRef: string;
  actorUserId: string;
}
/** Internal accounting issuance only. This function never charges money or activates a purchase. */
export async function issueAiCreditLot(input: IssueAiCreditLotInput): Promise<{ lotId: string }> {
  const tenantId = text(input.tenantId, "tenantId");
  const sourceRef = text(input.sourceRef, "sourceRef", 240);
  const actor = text(input.actorUserId, "actorUserId");
  const amount = credits(input.amount, "amount");
  if (input.kind === "purchased" ? input.expiresAt !== null : input.expiresAt === null) {
    throw new Error("Credit lot expiry does not match lot kind");
  }
  if (input.expiresAt && !Number.isFinite(input.expiresAt.getTime())) throw new Error("Invalid credit expiry");
  const store = await readyStore();
  return store.transaction(async (client) => {
    await client.query("SELECT id FROM saas_tenants WHERE id = $1 AND status = 'active' FOR UPDATE", [tenantId]).then((r) => {
      if (!r.rows.length) throw new Error("Active Tenant required for AI credit issuance");
    });
    const existing = await client.query(
      "SELECT id, lot_kind, issued_credits, expires_at FROM saas_ai_credit_lots WHERE tenant_id = $1 AND source_ref = $2 FOR UPDATE",
      [tenantId, sourceRef]
    );
    if (existing.rows.length) {
      const row = existing.rows[0];
      if (row.lot_kind !== input.kind || dbInteger(row.issued_credits, "issued credits") !== amount ||
          (row.expires_at == null ? null : new Date(String(row.expires_at)).getTime()) !== (input.expiresAt?.getTime() ?? null)) {
        throw new Error("AI credit issuance idempotency conflict");
      }
      return { lotId: String(row.id) };
    }
    const lotId = randomUUID();
    await client.query(
      `INSERT INTO saas_ai_credit_lots (id, tenant_id, lot_kind, issued_credits, expires_at, source_ref, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [lotId, tenantId, input.kind, amount, input.expiresAt, sourceRef, actor]
    );
    await client.query(
      `INSERT INTO saas_ai_credit_ledger
       (id, tenant_id, lot_id, operation_id, entry_type, delta_credits, idempotency_key, metadata)
       VALUES ($1, $2, $3, $4, 'grant', $5, $6, $7::jsonb)`,
      [randomUUID(), tenantId, lotId, `grant:${sourceRef}`, amount, `grant:${sourceRef}`, JSON.stringify({ kind: input.kind })]
    );
    return { lotId };
  });
}

export interface ReserveAiUsageInput {
  tenantId: string;
  userId: string;
  category: string;
  operationId: string;
  periodKey: string;
  estimatedCredits: number | null;
  reservationTtlSeconds: number;
}
/** Persist the operation before provider work; a null estimate records no reserved credits. */
export async function reserveAiUsage(input: ReserveAiUsageInput): Promise<{ reservationId: string; reservedCredits: number | null }> {
  const tenantId = text(input.tenantId, "tenantId");
  const userId = text(input.userId, "userId");
  const category = text(input.category, "category", 80);
  const operationId = text(input.operationId, "operationId");
  const periodKey = text(input.periodKey, "periodKey", 80);
  if (!Number.isSafeInteger(input.reservationTtlSeconds) || input.reservationTtlSeconds < 1 || input.reservationTtlSeconds > 86400) throw new Error("Invalid reservation TTL");
  const estimate = input.estimatedCredits === null ? null : credits(input.estimatedCredits, "estimatedCredits", true);
  const store = await readyStore();
  return store.transaction(async (client) => {
    await client.query("SELECT id FROM saas_tenants WHERE id = $1 AND status = 'active' FOR UPDATE", [tenantId]).then((r) => {
      if (!r.rows.length) throw new Error("Active Tenant required");
    });
    const prior = await client.query(
      "SELECT id, user_id, category, period_key, estimated_credits, status, expires_at FROM saas_ai_usage_reservations WHERE tenant_id = $1 AND operation_id = $2 FOR UPDATE",
      [tenantId, operationId]
    );
    if (prior.rows.length) {
      const row = prior.rows[0];
      if (row.period_key == null) {
        throw new Error("AI reservation period is missing; reconciliation is required");
      }
      if (row.period_key !== periodKey) {
        throw new Error("AI reservation idempotency conflict: period changed");
      }
      if (row.user_id !== userId || row.category !== category ||
          (row.estimated_credits == null ? null : dbInteger(row.estimated_credits, "estimate")) !== estimate) {
        throw new Error("AI reservation idempotency conflict");
      }
      if (row.status !== "reserved") throw new Error("AI operation reservation is already finalized");
      const expiresAt = row.expires_at instanceof Date
        ? row.expires_at.getTime()
        : new Date(String(row.expires_at)).getTime();
      if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        throw new Error("AI operation reservation expired; reconciliation is required");
      }
      return { reservationId: String(row.id), reservedCredits: estimate };
    }
    const balanceResult = await client.query(
      ORGANIZATION_AI_BALANCE_SQL,
      [tenantId]
    );
    const balance = Number(balanceResult.rows[0]?.balance ?? 0);
    if (!Number.isSafeInteger(balance) || balance < 0) throw new Error("Organization AI balance is negative or unavailable");
    const limits = await client.query(
      `SELECT category, max_credits FROM saas_ai_user_limits
       WHERE tenant_id = $1 AND user_id = $2 AND period_key = $3 AND category IN ('*', $4)
       ORDER BY category FOR SHARE`,
      [tenantId, userId, periodKey, category]
    );
    const totalLimit = limits.rows.find((r) => r.category === "*");
    const categoryLimit = limits.rows.find((r) => r.category === category);
    const periodStart = new Date(input.periodKey);
    if (!Number.isFinite(periodStart.getTime())) throw new Error("Invalid AI usage period start");
    const periodStartIso = periodStart.toISOString();
    const usage = await client.query(
      `SELECT
         COALESCE(sum(-delta_credits), 0)::text AS total_used,
         COALESCE(sum(-delta_credits) FILTER (WHERE category = $4), 0)::text AS category_used
       FROM saas_ai_credit_ledger
       WHERE tenant_id = $1 AND user_id = $2 AND occurred_at >= $3::timestamptz
         AND entry_type IN ('consume', 'in_flight_overage')`,
      [tenantId, userId, periodStartIso, category]
    );
    const totalUsed = Number(usage.rows[0]?.total_used ?? 0);
    const categoryUsed = Number(usage.rows[0]?.category_used ?? 0);
    if (!Number.isSafeInteger(totalUsed) || totalUsed < 0 || !Number.isSafeInteger(categoryUsed) || categoryUsed < 0) {
      throw new Error("AI usage snapshot unavailable");
    }
    const pending = await client.query(
      `SELECT
         COALESCE(sum(estimated_credits), 0)::text AS total_reserved,
         COALESCE(sum(estimated_credits) FILTER (WHERE category = $4), 0)::text AS category_reserved
       FROM saas_ai_usage_reservations
       WHERE tenant_id = $1 AND user_id = $2 AND status = 'reserved' AND expires_at > now()
         AND created_at >= $3::timestamptz`,
      [tenantId, userId, periodStartIso, category]
    );
    const totalReserved = Number(pending.rows[0]?.total_reserved ?? 0);
    const categoryReserved = Number(pending.rows[0]?.category_reserved ?? 0);
    if (!Number.isSafeInteger(totalReserved) || totalReserved < 0 || !Number.isSafeInteger(categoryReserved) || categoryReserved < 0) {
      throw new Error("AI reservation snapshot unavailable");
    }
    const orgReservations = await client.query(
      `SELECT COALESCE(sum(estimated_credits), 0)::text AS reserved
       FROM saas_ai_usage_reservations
       WHERE tenant_id = $1 AND status = 'reserved' AND expires_at > now()`,
      [tenantId]
    );
    const organizationReserved = Number(orgReservations.rows[0]?.reserved ?? 0);
    if (!Number.isSafeInteger(organizationReserved) || organizationReserved < 0) throw new Error("Organization AI reservation snapshot unavailable");
    const availableBalance = balance - organizationReserved;
    if (!Number.isSafeInteger(availableBalance) || availableBalance < 0) throw new Error("Insufficient unreserved organization AI balance");
    const personalUsedIncludingReservations = totalUsed + totalReserved;
    const categoryUsedIncludingReservations = categoryUsed + categoryReserved;
    if (!Number.isSafeInteger(personalUsedIncludingReservations) || !Number.isSafeInteger(categoryUsedIncludingReservations)) {
      throw new Error("AI usage arithmetic exceeds safe integer precision");
    }
    if (totalLimit && personalUsedIncludingReservations >= dbInteger(totalLimit.max_credits, "personal limit")) throw new Error("Personal AI limit exceeded");
    if (categoryLimit && categoryUsedIncludingReservations >= dbInteger(categoryLimit.max_credits, "category limit")) throw new Error("Category AI limit exceeded");
    if (estimate !== null) {
      if (estimate > availableBalance) throw new Error("Insufficient organization AI balance for reservation");
      if (totalLimit && personalUsedIncludingReservations + estimate > dbInteger(totalLimit.max_credits, "personal limit")) throw new Error("Personal AI limit exceeded");
      if (categoryLimit && categoryUsedIncludingReservations + estimate > dbInteger(categoryLimit.max_credits, "category limit")) throw new Error("Category AI limit exceeded");
    }
    const reservationId = randomUUID();
    await client.query(
      `INSERT INTO saas_ai_usage_reservations
       (id, tenant_id, user_id, category, operation_id, period_key, estimated_credits, status, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'reserved', now() + ($8 * interval '1 second'))`,
      [reservationId, tenantId, userId, category, operationId, periodKey, estimate, input.reservationTtlSeconds]
    );
    return { reservationId, reservedCredits: estimate };
  });
}

export interface SettleAiUsageInput {
  tenantId: string;
  operationId: string;
  actualCredits: number;
  idempotencyKey: string;
}
/** Settles once, consumes expiring lots first, and records any in-flight balance overrun. */
export async function settleAiUsage(input: SettleAiUsageInput): Promise<{ consumedCredits: number; organizationBalance: number }> {
  const tenantId = text(input.tenantId, "tenantId");
  const operationId = text(input.operationId, "operationId");
  const idempotencyKey = text(input.idempotencyKey, "idempotencyKey");
  const actual = credits(input.actualCredits, "actualCredits", true);
  const store = await readyStore();
  return store.transaction(async (client) => {
    await client.query("SELECT id FROM saas_tenants WHERE id = $1 FOR UPDATE", [tenantId]).then((r) => {
      if (!r.rows.length) throw new Error("Tenant not found");
    });
    const reservation = await client.query(
      "SELECT * FROM saas_ai_usage_reservations WHERE tenant_id = $1 AND operation_id = $2 FOR UPDATE",
      [tenantId, operationId]
    );
    const row = reservation.rows[0];
    if (!row) throw new Error("AI usage reservation record is required before settlement");
    if (row.status === "settled") {
      if (row.settlement_idempotency_key == null) {
        throw new Error("AI settlement identity is missing; reconciliation is required");
      }
      if (row.settlement_idempotency_key !== idempotencyKey) {
        throw new Error("AI settlement idempotency conflict: key changed");
      }
      if (dbInteger(row.actual_credits, "settled actual credits") !== actual) {
        throw new Error("AI settlement idempotency conflict: actual usage changed");
      }
      const [consumed, balance] = await Promise.all([
        client.query(
          "SELECT COALESCE(sum(-delta_credits), 0)::text AS consumed FROM saas_ai_credit_ledger WHERE tenant_id = $1 AND operation_id = $2 AND entry_type IN ('consume', 'in_flight_overage')",
          [tenantId, operationId]
        ),
        client.query(ORGANIZATION_AI_BALANCE_SQL, [tenantId])
      ]);
      return {
        consumedCredits: dbInteger(consumed.rows[0]?.consumed ?? 0, "settled consumption"),
        organizationBalance: Number(balance.rows[0]?.balance ?? 0)
      };
    }
    if (row.status !== "reserved") throw new Error("AI reservation already finalized");
    const userId = String(row.user_id);
    const category = String(row.category);
    const priorSettlement = await client.query(
      "SELECT COALESCE(sum(-delta_credits), 0)::text AS consumed FROM saas_ai_credit_ledger WHERE tenant_id = $1 AND operation_id = $2 AND entry_type IN ('consume', 'in_flight_overage')",
      [tenantId, operationId]
    );
    if (Number(priorSettlement.rows[0]?.consumed ?? 0) !== 0) {
      throw new Error("AI settlement ledger exists while reservation is not finalized");
    }
    let remaining = actual;
    const lotsResult = await client.query(
      `SELECT l.id, l.lot_kind, l.issued_credits, l.expires_at, l.created_at,
              COALESCE(sum(g.delta_credits), 0)::text AS remaining_credits
       FROM saas_ai_credit_lots l
       LEFT JOIN saas_ai_credit_ledger g ON g.tenant_id = l.tenant_id AND g.lot_id = l.id
       WHERE l.tenant_id = $1 AND (l.expires_at IS NULL OR l.expires_at > now())
       GROUP BY l.id ORDER BY l.expires_at ASC NULLS LAST, l.created_at ASC, l.id ASC`,
      [tenantId]
    );
    const lots = orderCreditLotsForSpend(lotsResult.rows.map((r) => ({
      id: String(r.id), kind: r.lot_kind as "plan_period" | "purchased" | "correction",
      remainingCredits: dbInteger(r.remaining_credits, "lot balance"),
      expiresAt: r.expires_at == null ? null : new Date(String(r.expires_at)).toISOString(),
      createdAt: new Date(String(r.created_at)).toISOString()
    })));
    for (const lot of lots) {
      if (remaining === 0) break;
      const take = Math.min(remaining, lot.remainingCredits);
      await client.query(
        `INSERT INTO saas_ai_credit_ledger
         (id, tenant_id, lot_id, reservation_id, user_id, category, operation_id, entry_type, delta_credits, idempotency_key, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'consume', $8, $9, '{}'::jsonb)`,
        [randomUUID(), tenantId, lot.id, row.id, userId, category, operationId, -take, `${idempotencyKey}:${lot.id}`]
      );
      remaining -= take;
    }
    if (remaining > 0) {
      await client.query(
        `INSERT INTO saas_ai_credit_ledger
         (id, tenant_id, user_id, category, operation_id, entry_type, delta_credits, idempotency_key, metadata)
         VALUES ($1, $2, $3, $4, $5, 'in_flight_overage', $6, $7, '{}'::jsonb)`,
        [randomUUID(), tenantId, userId, category, operationId, -remaining, `${idempotencyKey}:overage`]
      );
    }
    if (row) {
      const finalized = await client.query(
        "UPDATE saas_ai_usage_reservations SET status = 'settled', actual_credits = $2, settlement_idempotency_key = $3, settled_at = now() WHERE id = $1 AND status = 'reserved' RETURNING id",
        [row.id, actual, idempotencyKey]
      );
      if ((finalized.rowCount ?? finalized.rows.length) !== 1) {
        throw new Error("AI reservation changed during settlement; reconciliation is required");
      }
    }
    const balance = await client.query(ORGANIZATION_AI_BALANCE_SQL, [tenantId]);
    return { consumedCredits: actual, organizationBalance: Number(balance.rows[0]?.balance ?? 0) };
  });
}

export async function releaseAiUsageReservation(tenantIdInput: string, operationIdInput: string): Promise<boolean> {
  const tenantId = text(tenantIdInput, "tenantId");
  const operationId = text(operationIdInput, "operationId");
  const store = await readyStore();
  return store.transaction(async (client) => {
    await client.query("SELECT id FROM saas_tenants WHERE id = $1 FOR UPDATE", [tenantId]).then((r) => {
      if (!r.rows.length) throw new Error("Tenant not found");
    });
    const result = await client.query(
      `UPDATE saas_ai_usage_reservations SET status = 'released'
       WHERE tenant_id = $1 AND operation_id = $2 AND status = 'reserved' RETURNING id`,
      [tenantId, operationId]
    );
    return (result.rowCount ?? result.rows.length) === 1;
  });
}
