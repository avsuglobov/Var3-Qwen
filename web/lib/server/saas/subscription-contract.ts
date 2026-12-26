import type { PlanVersionStatus, SubscriptionStatus } from "./entitlements";

export function assertPlanVersionTransition(from: PlanVersionStatus, to: PlanVersionStatus): void {
  const allowed: Record<PlanVersionStatus, readonly PlanVersionStatus[]> = {
    draft: ["published"],
    published: ["retired"],
    retired: []
  };
  if (!allowed[from].includes(to)) {
    throw new Error(`Invalid plan version transition: ${from} -> ${to}`);
  }
}

/** Published versions are immutable: any commercial or entitlement change requires a new draft version. */
export function assertPlanVersionMutable(status: PlanVersionStatus): void {
  if (status !== "draft") throw new Error("Only draft plan versions may be edited");
}

export function assertSubscriptionTransition(from: SubscriptionStatus, to: SubscriptionStatus): void {
  const allowed: Record<SubscriptionStatus, readonly SubscriptionStatus[]> = {
    pending_activation: ["active", "cancelled"],
    active: ["pending_change", "cancelled"],
    pending_change: ["active", "cancelled"],
    cancelled: []
  };
  if (!allowed[from].includes(to)) {
    throw new Error(`Invalid subscription transition: ${from} -> ${to}`);
  }
}

export function validateBillingIdempotencyKey(value: string): string {
  const normalized = value.trim();
  if (!/^[A-Za-z0-9._:-]{1,160}$/.test(normalized)) {
    throw new Error("Invalid billing idempotency key");
  }
  return normalized;
}
