import { describe, expect, it } from "vitest";
import { assertQuotaCapacity, TenantQuotaError } from "@/lib/server/saas/quota-runtime";

describe("Tenant quota capacity contract", () => {
  it("allows exactly the configured capacity", () => {
    expect(() => assertQuotaCapacity({ limit: 3, used: 2, requested: 1 })).not.toThrow();
  });
  it("blocks requests that exceed the configured capacity", () => {
    expect(() => assertQuotaCapacity({ limit: 3, used: 3 })).toThrow(TenantQuotaError);
  });
  it("does not invent a limit or accept malformed counters", () => {
    expect(() => assertQuotaCapacity({ limit: -1, used: 0 })).toThrow(/invalid/i);
    expect(() => assertQuotaCapacity({ limit: 3, used: -1 })).toThrow(/invalid/i);
  });
});
import { describe, expect, it } from "vitest";
import { aiUsageWarningThresholds, evaluateAiOperationAdmission, evaluateAiSettlement, orderCreditLotsForSpend } from "@/lib/server/saas/ai-credit-contract";

describe("AI credit contract", () => {
  it("spends expiring lots before perpetual purchased credits", () => {
    const ordered = orderCreditLotsForSpend([
      { id: "perpetual", kind: "purchased", remainingCredits: 20, expiresAt: null, createdAt: "2026-01-01T00:00:00Z" },
      { id: "later", kind: "plan_period", remainingCredits: 10, expiresAt: "2027-01-01T00:00:00Z", createdAt: "2026-01-01T00:00:00Z" },
      { id: "sooner", kind: "plan_period", remainingCredits: 5, expiresAt: "2026-12-01T00:00:00Z", createdAt: "2026-01-01T00:00:00Z" }
    ], new Date("2026-06-01T00:00:00Z"));
    expect(ordered.map((lot) => lot.id)).toEqual(["sooner", "later", "perpetual"]);
  });
  it("blocks new operations at negative org balance and enforces known estimates", () => {
    expect(evaluateAiOperationAdmission({ organizationBalance: -1, userLimit: null, userUsed: 0, categoryLimit: null, categoryUsed: 0, estimatedCredits: null }).allowed).toBe(false);
    expect(evaluateAiOperationAdmission({ organizationBalance: 10, userLimit: 5, userUsed: 4, categoryLimit: null, categoryUsed: 0, estimatedCredits: 2 })).toMatchObject({ allowed: false, reason: "user_limit_exceeded" });
  });
  it("allows an unestimated operation without fabricating a reservation", () => {
    expect(evaluateAiOperationAdmission({ organizationBalance: 0, userLimit: null, userUsed: 0, categoryLimit: null, categoryUsed: 0, estimatedCredits: null })).toEqual({ allowed: true, reservationCredits: null });
  });
  it("allows started operation org/user overrun but never category overrun", () => {
    expect(evaluateAiSettlement({ organizationBalanceBefore: 2, userLimit: 3, userUsedBefore: 2, categoryLimit: null, categoryUsedBefore: 0, actualCredits: 5 })).toMatchObject({ allowed: true, organizationBalanceAfter: -3, userLimitExceeded: true });
    expect(evaluateAiSettlement({ organizationBalanceBefore: 2, userLimit: null, userUsedBefore: 0, categoryLimit: 3, categoryUsedBefore: 2, actualCredits: 2 })).toMatchObject({ allowed: false, stopReason: "category_limit_exceeded" });
  });
  it("uses only the owner-approved warning thresholds", () => {
    expect(aiUsageWarningThresholds(85, 100)).toEqual([70, 85]);
  });
});
import { describe, expect, it } from "vitest";
import { evaluatePermission, permissionsForRole } from "@/lib/server/saas/permissions";

describe("Tenant RBAC/ABAC contract", () => {
  const subject = { userId: "u1", recordOwnerId: "u1", subjectTeamIds: ["team-a"], recordTeamId: "team-a" };
  it("requires an explicit atomic permission and scope", () => {
    expect(evaluatePermission({ permission: "update", grants: [{ permission: "view", scope: "org" }], subject })).toBe(false);
    expect(evaluatePermission({ permission: "update", grants: [{ permission: "update", scope: "own" }], subject })).toBe(true);
  });
  it("does not allow team grants to cross team boundaries", () => {
    expect(evaluatePermission({ permission: "view", grants: [{ permission: "view", scope: "team", teamId: "team-b" }], subject })).toBe(false);
  });
  it("does not infer powers from role labels", () => {
    expect(permissionsForRole("owner", {})).toEqual([]);
  });
});
import { describe, expect, it } from "vitest";
import { assertRouteIntegrationReady, type RouteIntegrationGates } from "@/lib/server/saas/route-integration-gate";

const allReady: RouteIntegrationGates = {
  approvedTenantWorkspaceMapping: true, approvedIdentityRoleCrosswalk: true, tcTargetRowsProvisioned: true,
  deploymentTacProvisioned: true, migrationChangeApproved: true, dedicatedRuntimePoolVerified: true,
  runtimeExplicitlyEnabled: true, routeContractReviewed: true, routeNegativeTestsPassed: true
};

describe("W-4.14 Transaction Manager route gate", () => {
  it("accepts only a complete route-specific approval set", () => {
    expect(() => assertRouteIntegrationReady(allReady)).not.toThrow();
  });
  it("fails closed when any independent gate is missing", () => {
    for (const key of Object.keys(allReady) as (keyof RouteIntegrationGates)[]) {
      expect(() => assertRouteIntegrationReady({ ...allReady, [key]: false })).toThrow(key);
    }
  });
});
