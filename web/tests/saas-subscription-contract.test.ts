import { describe, expect, it } from "vitest";
import {
  assertPlanVersionMutable,
  assertPlanVersionTransition,
  assertSubscriptionTransition,
  validateBillingIdempotencyKey
} from "@/lib/server/saas/subscription-contract";

describe("W-4 plan and subscription lifecycle contracts", () => {
  it("allows draft publication and retirement only", () => {
    expect(() => assertPlanVersionTransition("draft", "published")).not.toThrow();
    expect(() => assertPlanVersionTransition("published", "retired")).not.toThrow();
    expect(() => assertPlanVersionTransition("retired", "published")).toThrow();
    expect(() => assertPlanVersionTransition("published", "draft")).toThrow();
  });

  it("prevents editing published and retired plan versions", () => {
    expect(() => assertPlanVersionMutable("draft")).not.toThrow();
    expect(() => assertPlanVersionMutable("published")).toThrow();
    expect(() => assertPlanVersionMutable("retired")).toThrow();
  });

  it("allows only documented subscription transitions", () => {
    expect(() => assertSubscriptionTransition("pending_activation", "active")).not.toThrow();
    expect(() => assertSubscriptionTransition("pending_activation", "cancelled")).not.toThrow();
    expect(() => assertSubscriptionTransition("pending_activation", "pending_change")).toThrow();
    expect(() => assertSubscriptionTransition("active", "pending_change")).not.toThrow();
    expect(() => assertSubscriptionTransition("active", "cancelled")).not.toThrow();
    expect(() => assertSubscriptionTransition("pending_change", "active")).not.toThrow();
    expect(() => assertSubscriptionTransition("cancelled", "active")).toThrow();
  });

  it("normalizes and validates billing idempotency keys", () => {
    expect(validateBillingIdempotencyKey(" payment:1 ")).toBe("payment:1");
    expect(() => validateBillingIdempotencyKey("bad key")).toThrow();
  });
});
