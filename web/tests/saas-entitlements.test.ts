import { describe, expect, it } from "vitest";
import {
  evaluateNumericEntitlement,
  subscriptionIsUsable,
  type PlanVersionSnapshot,
  type SubscriptionSnapshot
} from "@/lib/server/saas/entitlements";

const now = new Date("2026-12-23T00:00:00.000Z");
const plan: PlanVersionSnapshot = {
  id: "plan-version-1",
  planId: "free",
  version: 1,
  status: "published",
  entitlements: { "workspaces.max": 2, "ai.period_tokens": 500_000 }
};
const subscription: SubscriptionSnapshot = {
  tenantId: "tenant-1",
  planVersionId: "plan-version-1",
  status: "active",
  periodStart: "2026-12-01T00:00:00.000Z",
  periodEnd: "2027-01-01T00:00:00.000Z"
};

describe("W-4 fail-closed SaaS entitlement contract", () => {
  it("allows a request within the active published plan version", () => {
    expect(evaluateNumericEntitlement({
      subscription, planVersion: plan, key: "workspaces.max", used: 1, now
    })).toEqual({ allowed: true, limit: 2, used: 1, remaining: 0 });
  });

  it("denies missing subscription and never falls back to free", () => {
    expect(evaluateNumericEntitlement({
      subscription: null, planVersion: plan, key: "workspaces.max", used: 0, now
    })).toMatchObject({ allowed: false, code: "subscription_inactive", limit: 0 });
  });

  it("denies a pending subscription before manual commercial activation", () => {
    expect(subscriptionIsUsable({ ...subscription, status: "pending_activation" }, plan, now)).toBe(false);
  });

  it("denies draft and expired plan versions", () => {
    expect(subscriptionIsUsable(subscription, { ...plan, status: "draft" }, now)).toBe(false);
    expect(subscriptionIsUsable({ ...subscription, periodEnd: "2026-12-20T00:00:00.000Z" }, plan, now)).toBe(false);
  });

  it("denies an absent or malformed entitlement", () => {
    expect(evaluateNumericEntitlement({
      subscription, planVersion: { ...plan, entitlements: {} },
      key: "workspaces.max", used: 0, now
    })).toMatchObject({ allowed: false, code: "entitlement_missing" });
    expect(evaluateNumericEntitlement({
      subscription, planVersion: { ...plan, entitlements: { "workspaces.max": "2" } },
      key: "workspaces.max", used: 0, now
    })).toMatchObject({ allowed: false, code: "entitlement_invalid" });
  });

  it("denies usage above the published limit", () => {
    expect(evaluateNumericEntitlement({
      subscription, planVersion: plan, key: "workspaces.max", used: 2, now
    })).toMatchObject({ allowed: false, code: "limit_exceeded", remaining: 0 });
  });
});
