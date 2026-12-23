import { describe, expect, it } from "vitest";
import { assertQuotaCapacity, assertTenantResourceQuota, TenantQuotaError } from "@/lib/server/saas/quota-runtime";
import { aiUsageWarningThresholds, evaluateAiOperationAdmission, evaluateAiSettlement, orderCreditLotsForSpend } from "@/lib/server/saas/ai-credit-contract";
import { normalizeAiProviderUsage } from "@/lib/server/saas/ai-provider-usage-runtime";
import { evaluatePermission, permissionsForRole } from "@/lib/server/saas/permissions";
import { assertRouteIntegrationReady, type RouteIntegrationGates } from "@/lib/server/saas/route-integration-gate";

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
    expect(() => assertQuotaCapacity({ limit: Number.MAX_SAFE_INTEGER, used: Number.MAX_SAFE_INTEGER, requested: 1 })).toThrow(/precision/i);
  });
  it("fails closed when no active published subscription exists", async () => {
    const calls: string[] = [];
    const client = { query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes("SELECT id FROM saas_tenants")) return { rows: [{ id: "tenant-1" }] };
      if (sql.includes("count(*)")) return { rows: [{ used: "0" }] };
      return { rows: [] };
    }};
    await expect(assertTenantResourceQuota(client, "tenant-1", "workspaces.max")).rejects.toMatchObject({ code: "quota_unavailable" });
    expect(calls.some((sql) => sql.includes("FOR UPDATE"))).toBe(true);
  });
  it("evaluates quota only from the published owner-approved subscription snapshot", async () => {
    const statements: string[] = [];
    const client = { query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes("SELECT id FROM saas_tenants")) return { rows: [{ id: "tenant-1" }] };
      if (sql.includes("count(*)")) return { rows: [{ used: "2" }] };
      return { rows: [{
        tenant_id: "tenant-1", plan_version_id: "plan-version-1", subscription_status: "active",
        period_start: new Date(Date.now() - 60000), period_end: new Date(Date.now() + 60000),
        version_id: "plan-version-1", plan_id: "plan-1", version: 1, plan_status: "published",
        entitlements: { "workspaces.max": 3 }
      }] };
    }};
    await expect(assertTenantResourceQuota(client, "tenant-1", "workspaces.max")).resolves.toMatchObject({ allowed: true, limit: 3, used: 2 });
    expect(statements.some((sql) => sql.includes("activation_approval_evidence_id"))).toBe(true);
    expect(statements.some((sql) => sql.includes("FOR SHARE OF s, p"))).toBe(true);
  });
});

describe("W-4.16 tenant AI provider usage contract", () => {
  it("accepts exact provider token usage without inventing a credit conversion", () => {
    expect(normalizeAiProviderUsage({
      operationId: "op-1", category: "llm", provider: "provider-a", model: "model-a",
      promptTokens: 12, completionTokens: 8, totalTokens: 20, fallbackUsed: false
    })).toMatchObject({ totalTokens: 20, category: "llm" });
  });
  it("normalizes STT/search dimensions and preserves ambiguous provider outcomes", () => {
    expect(normalizeAiProviderUsage({
      operationId: "op-stt", category: "stt", provider: "speechkit", model: null,
      promptTokens: 0, completionTokens: 0, totalTokens: 0, fallbackUsed: false,
      usageUnit: "characters", usageAmount: 145, outcome: "confirmed"
    })).toMatchObject({ usageUnit: "characters", usageAmount: 145, outcome: "confirmed" });
    expect(normalizeAiProviderUsage({
      operationId: "op-search", category: "search", provider: "tavily", model: null,
      promptTokens: 0, completionTokens: 0, totalTokens: 0, fallbackUsed: false,
      usageUnit: "requests", usageAmount: 0, outcome: "unknown"
    })).toMatchObject({ usageUnit: "requests", usageAmount: 0, outcome: "unknown" });
    expect(() => normalizeAiProviderUsage({
      operationId: "op-search", category: "search", provider: "tavily", model: null,
      promptTokens: 0, completionTokens: 0, totalTokens: 0, fallbackUsed: false,
      usageUnit: "requests", usageAmount: -1
    })).toThrow(/usage amount/i);
  });
  it("rejects inconsistent or unsafe provider usage", () => {
    expect(() => normalizeAiProviderUsage({
      operationId: "op-1", category: "llm", provider: "provider-a", model: null,
      promptTokens: 12, completionTokens: 8, totalTokens: 19, fallbackUsed: false
    })).toThrow(/does not match/i);
    expect(() => normalizeAiProviderUsage({
      operationId: "op-1", category: "llm", provider: "provider-a", model: null,
      promptTokens: Number.MAX_SAFE_INTEGER + 1, completionTokens: 0,
      totalTokens: Number.MAX_SAFE_INTEGER + 1, fallbackUsed: false
    })).toThrow(/invalid/i);
  });
});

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
    expect(evaluateAiOperationAdmission({ organizationBalance: 0, userLimit: 5, userUsed: 1, categoryLimit: 3, categoryUsed: 1, estimatedCredits: null })).toEqual({ allowed: true, reservationCredits: null });
    expect(evaluateAiOperationAdmission({ organizationBalance: 0, userLimit: 5, userUsed: 5, categoryLimit: null, categoryUsed: 0, estimatedCredits: null })).toMatchObject({ allowed: false, reason: "user_limit_exceeded" });
  });
  it("allows started operation org/user overrun but never category overrun", () => {
    expect(evaluateAiSettlement({ organizationBalanceBefore: 2, userLimit: 3, userUsedBefore: 2, categoryLimit: null, categoryUsedBefore: 0, actualCredits: 5 })).toMatchObject({ allowed: true, organizationBalanceAfter: -3, userLimitExceeded: true });
    expect(evaluateAiSettlement({ organizationBalanceBefore: 2, userLimit: null, userUsedBefore: 0, categoryLimit: 3, categoryUsedBefore: 2, actualCredits: 2 })).toMatchObject({ allowed: false, stopReason: "category_limit_exceeded", organizationBalanceAfter: 0 });
  });
  it("rejects malformed usage snapshots instead of granting capacity", () => {
    expect(evaluateAiOperationAdmission({ organizationBalance: 10, userLimit: null, userUsed: -1, categoryLimit: null, categoryUsed: 0, estimatedCredits: null })).toMatchObject({ allowed: false, reason: "usage_unavailable" });
    expect(() => evaluateAiSettlement({ organizationBalanceBefore: 0, userLimit: -1, userUsedBefore: 0, categoryLimit: null, categoryUsedBefore: 0, actualCredits: 1 })).toThrow(/limit/i);
  });
  it("uses only the owner-approved warning thresholds", () => {
    expect(aiUsageWarningThresholds(85, 100)).toEqual([70, 85]);
    expect(aiUsageWarningThresholds(0, 0)).toEqual([100]);
  });
});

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

describe("W-4.14 Transaction Manager route gate", () => {
  const allReady: RouteIntegrationGates = {
    approvedTenantWorkspaceMapping: true, approvedIdentityRoleCrosswalk: true, tcTargetRowsProvisioned: true,
    deploymentTacProvisioned: true, migrationChangeApproved: true, dedicatedRuntimePoolVerified: true,
    runtimeExplicitlyEnabled: true, routeContractReviewed: true, routeNegativeTestsPassed: true
  };
  it("accepts only a complete route-specific approval set", () => {
    expect(() => assertRouteIntegrationReady(allReady)).not.toThrow();
  });
  it("fails closed when any independent gate is missing", () => {
    for (const key of Object.keys(allReady) as (keyof RouteIntegrationGates)[]) {
      expect(() => assertRouteIntegrationReady({ ...allReady, [key]: false })).toThrow(key);
    }
  });
});
