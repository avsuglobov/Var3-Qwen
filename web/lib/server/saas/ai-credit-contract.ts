export type AiCreditLotKind = "plan_period" | "purchased" | "correction";
export interface AiCreditLot {
  id: string;
  kind: AiCreditLotKind;
  remainingCredits: number;
  expiresAt: string | null;
  createdAt: string;
}

/** Spend expiring credits first; perpetual purchased credits are consumed last. */
export function orderCreditLotsForSpend(lots: readonly AiCreditLot[], now = new Date()): AiCreditLot[] {
  return lots.filter((lot) => {
    if (!Number.isSafeInteger(lot.remainingCredits) || lot.remainingCredits <= 0) return false;
    if (lot.expiresAt === null) return lot.kind === "purchased";
    const expiry = Date.parse(lot.expiresAt);
    return Number.isFinite(expiry) && expiry > now.getTime();
  }).slice().sort((a, b) => {
    if (a.expiresAt === null && b.expiresAt !== null) return 1;
    if (b.expiresAt === null && a.expiresAt !== null) return -1;
    if (a.expiresAt !== null && b.expiresAt !== null) {
      const expiryOrder = Date.parse(a.expiresAt) - Date.parse(b.expiresAt);
      if (expiryOrder !== 0) return expiryOrder;
    }
    return Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id);
  });
}

export interface AiAdmission {
  organizationBalance: number;
  userLimit: number | null;
  userUsed: number;
  categoryLimit: number | null;
  categoryUsed: number;
  estimatedCredits: number | null;
}

/** New operations fail closed at negative org balance; unknown estimates stay unknown, never fabricated. */
export function evaluateAiOperationAdmission(input: AiAdmission): { allowed: boolean; reason?: string; reservationCredits: number | null } {
  if (!Number.isSafeInteger(input.organizationBalance) || !Number.isSafeInteger(input.userUsed) || input.userUsed < 0 || !Number.isSafeInteger(input.categoryUsed) || input.categoryUsed < 0) return { allowed: false, reason: "usage_unavailable", reservationCredits: null };
  if (input.userLimit !== null && (!Number.isSafeInteger(input.userLimit) || input.userLimit < 0)) return { allowed: false, reason: "user_limit_invalid", reservationCredits: null };
  if (input.categoryLimit !== null && (!Number.isSafeInteger(input.categoryLimit) || input.categoryLimit < 0)) return { allowed: false, reason: "category_limit_invalid", reservationCredits: null };
  if (input.organizationBalance < 0) return { allowed: false, reason: "organization_balance_negative", reservationCredits: null };\n  if (input.userLimit !== null && input.userUsed >= input.userLimit) return { allowed: false, reason: "user_limit_exceeded", reservationCredits: null };\n  if (input.categoryLimit !== null && input.categoryUsed >= input.categoryLimit) return { allowed: false, reason: "category_limit_exceeded", reservationCredits: null };
  if (input.estimatedCredits !== null && (!Number.isSafeInteger(input.estimatedCredits) || input.estimatedCredits < 0 || !Number.isSafeInteger(input.organizationBalance + input.estimatedCredits))) return { allowed: false, reason: "estimate_invalid", reservationCredits: null };
  if (input.estimatedCredits !== null && input.userLimit !== null && input.userUsed + input.estimatedCredits > input.userLimit) {
    return { allowed: false, reason: "user_limit_exceeded", reservationCredits: null };
  }
  if (input.estimatedCredits !== null && input.categoryLimit !== null && input.categoryUsed + input.estimatedCredits > input.categoryLimit) {
    return { allowed: false, reason: "category_limit_exceeded", reservationCredits: null };
  }
  return { allowed: true, reservationCredits: input.estimatedCredits };
}

/** Org/user in-flight overrun is recorded after start; category caps remain hard-stop boundaries. */
export function evaluateAiSettlement(input: {
  organizationBalanceBefore: number;
  userLimit: number | null;
  userUsedBefore: number;
  categoryLimit: number | null;
  categoryUsedBefore: number;
  actualCredits: number;
}): { allowed: boolean; organizationBalanceAfter: number; stopReason?: string; userLimitExceeded: boolean } {
  if (!Number.isSafeInteger(input.actualCredits) || input.actualCredits < 0) {
    throw new Error("Actual AI credits must be a non-negative integer");
  }
  if (!Number.isSafeInteger(input.organizationBalanceBefore) || !Number.isSafeInteger(input.userUsedBefore) || input.userUsedBefore < 0 || !Number.isSafeInteger(input.categoryUsedBefore) || input.categoryUsedBefore < 0) {
    throw new Error("Persisted AI usage values are invalid");
  }
  if (input.userLimit !== null && (!Number.isSafeInteger(input.userLimit) || input.userLimit < 0)) throw new Error("Personal AI limit is invalid");
  if (input.categoryLimit !== null && (!Number.isSafeInteger(input.categoryLimit) || input.categoryLimit < 0)) throw new Error("Category AI limit is invalid");
  const organizationBalanceAfter = input.organizationBalanceBefore - input.actualCredits;\n  if (!Number.isSafeInteger(organizationBalanceAfter)) throw new Error("AI balance arithmetic exceeds safe integer precision");
  const userLimitExceeded = input.userLimit !== null && input.userUsedBefore + input.actualCredits > input.userLimit;
  if (input.categoryLimit !== null && input.categoryUsedBefore + input.actualCredits > input.categoryLimit) {
    return { allowed: false, organizationBalanceAfter, stopReason: "category_limit_exceeded", userLimitExceeded };
  }
  return { allowed: true, organizationBalanceAfter, userLimitExceeded };
}

export function aiUsageWarningThresholds(used: number, limit: number): number[] {
  if (!Number.isSafeInteger(used) || used < 0 || !Number.isSafeInteger(limit) || limit < 0) {
    throw new Error("AI usage warning values must be non-negative integers");
  }
  if (limit === 0) return [100];
  const percent = used / limit * 100;
  return [70, 85, 95, 100].filter((threshold) => percent >= threshold);
}
