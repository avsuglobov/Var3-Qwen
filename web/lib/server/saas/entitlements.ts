/**
 * Pure SaaS entitlement contract.
 *
 * Persistence and authorization are deliberately supplied by the Transaction Manager
 * adapter; this module never falls back to Workspace.plan, local JSON usage files,
 * or an implicit free/pro plan. Missing or unpublished subscription state denies access.
 */

export type PlanVersionStatus = "draft" | "published" | "retired";
export type SubscriptionStatus = "pending_activation" | "active" | "pending_change" | "cancelled";

export interface PlanVersionSnapshot {
  id: string;
  planId: string;
  version: number;
  status: PlanVersionStatus;
  entitlements: Readonly<Record<string, unknown>>;
}

export interface SubscriptionSnapshot {
  tenantId: string;
  planVersionId: string;
  status: SubscriptionStatus;
  periodStart: Date | string;
  periodEnd: Date | string;
}

export type NumericEntitlementKey =
  | "ai.period_tokens"
  | "workspaces.max"
  | "users.active.max"
  | "leads.max"
  | "integrations.max";

export type EntitlementDecision =
  | { allowed: true; limit: number; used: number; remaining: number }
  | { allowed: false; code: "subscription_inactive" | "plan_unpublished" | "entitlement_missing" | "entitlement_invalid" | "limit_exceeded"; limit: number; used: number; remaining: number };

function validDate(value: Date | string): number | null {
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/** A subscription is usable only inside its persisted period and on a published version. */
export function subscriptionIsUsable(
  subscription: SubscriptionSnapshot | null | undefined,
  planVersion: PlanVersionSnapshot | null | undefined,
  now: Date = new Date()
): boolean {
  if (!subscription || !planVersion) return false;
  if (subscription.status !== "active" || planVersion.status !== "published") return false;
  if (subscription.planVersionId !== planVersion.id) return false;
  const start = validDate(subscription.periodStart);
  const end = validDate(subscription.periodEnd);
  const instant = now.getTime();
  return start !== null && end !== null && end > start && instant >= start && instant < end;
}

/** Read an explicitly present non-negative integer entitlement; never invent a default. */
export function numericEntitlement(
  planVersion: PlanVersionSnapshot,
  key: NumericEntitlementKey
): number | null {
  if (!Object.prototype.hasOwnProperty.call(planVersion.entitlements, key)) return null;
  const value = planVersion.entitlements[key];
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/**
 * Evaluate a quota against an active subscription snapshot.
 * Missing, stale, draft, retired or malformed data is denied, not mapped to free.
 */
export function evaluateNumericEntitlement(input: {
  subscription: SubscriptionSnapshot | null | undefined;
  planVersion: PlanVersionSnapshot | null | undefined;
  key: NumericEntitlementKey;
  used: number;
  requested?: number;
  now?: Date;
}): EntitlementDecision {
  const used = Number.isSafeInteger(input.used) && input.used >= 0 ? input.used : Number.MAX_SAFE_INTEGER;
  const requested = input.requested === undefined ? 1 :
    Number.isSafeInteger(input.requested) && input.requested > 0 ? input.requested : Number.MAX_SAFE_INTEGER;

  if (!subscriptionIsUsable(input.subscription, input.planVersion, input.now)) {
    return { allowed: false, code: "subscription_inactive", limit: 0, used, remaining: 0 };
  }

  const limit = numericEntitlement(input.planVersion!, input.key);
  if (limit === null) {
    return {
      allowed: false,
      code: Object.prototype.hasOwnProperty.call(input.planVersion!.entitlements, input.key)
        ? "entitlement_invalid"
        : "entitlement_missing",
      limit: 0,
      used,
      remaining: 0
    };
  }

  const remaining = Math.max(0, limit - used);
  if (used > limit || requested > remaining) {
    return { allowed: false, code: "limit_exceeded", limit, used, remaining };
  }
  return { allowed: true, limit, used, remaining: remaining - requested };
}
