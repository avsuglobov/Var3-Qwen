/**
 * Type-level contract for the SaaS billing/AI usage Transaction Manager adapter.
 *
 * This file intentionally contains no SQL writes or provider activation. The deployed
 * TC schema, TAC permit, fencing and Transaction Manager must be present before these
 * contracts can be used for operational reserve/settle or payment application.
 */

export type UsageReservationStatus = "reserved" | "settled" | "released" | "expired";
export type LedgerDirection = "charge" | "correction" | "release";
export type PaymentOperationStatus = "initiated" | "pending" | "succeeded" | "failed" | "cancelled";

export interface UsageReservation {
  id: string;
  tenantId: string;
  workspaceId: string | null;
  userId: string | null;
  operationId: string;
  tokensReserved: number;
  tokensSettled: number | null;
  status: UsageReservationStatus;
  expiresAt: string;
}

export interface AiUsageLedgerEntry {
  id: string;
  tenantId: string;
  workspaceId: string | null;
  userId: string | null;
  reservationId: string | null;
  operationId: string;
  model: string;
  operationType: string;
  direction: LedgerDirection;
  tokensIn: number;
  tokensOut: number;
  sourceOperationId: string;
  periodKey: string;
  occurredAt: string;
}

export interface UsageQuotaSnapshot {
  periodKey: string;
  limit: number;
  settledUsed: number;
  activeReserved: number;
  available: number;
}

export interface ReserveUsageCommand {
  tenantId: string;
  workspaceId: string | null;
  userId: string | null;
  operationId: string;
  tokens: number;
  expiresAt: string;
}

export interface SettleUsageCommand {
  reservationId: string;
  operationId: string;
  actualTokensIn: number;
  actualTokensOut: number;
  sourceOperationId: string;
  model: string;
  operationType: string;
}

/** Shared arithmetic contract; the database adapter must enforce it under a tenant quota lock. */
export function availableTokens(input: {
  limit: number;
  settledUsed: number;
  activeReserved: number;
}): number {
  const values = [input.limit, input.settledUsed, input.activeReserved];
  if (values.some((value) => !Number.isSafeInteger(value) || value < 0)) {
    throw new Error("Invalid AI usage quota snapshot");
  }
  return Math.max(0, input.limit - input.settledUsed - input.activeReserved);
}

/** Idempotency identity is stable for the whole reserve/call/settle lifecycle. */
export function validateOperationIdentity(operationId: string, sourceOperationId: string): void {
  if (!/^[A-Za-z0-9._:-]{1,160}$/.test(operationId)) {
    throw new Error("Invalid AI operation identity");
  }
  if (!/^[A-Za-z0-9._:-]{1,160}$/.test(sourceOperationId)) {
    throw new Error("Invalid AI usage source identity");
  }
}

/** A settled reservation is immutable; corrections must be separate ledger entries. */
export function assertReservationTransition(
  from: UsageReservationStatus,
  to: UsageReservationStatus
): void {
  const allowed: Record<UsageReservationStatus, readonly UsageReservationStatus[]> = {
    reserved: ["settled", "released", "expired"],
    settled: [],
    released: [],
    expired: []
  };
  if (!allowed[from].includes(to)) {
    throw new Error(`Invalid usage reservation transition: ${from} -> ${to}`);
  }
}
