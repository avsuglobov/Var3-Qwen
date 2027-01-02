import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rows: [] as Array<{ tenantId: string; userId: string; operationId: string; category: string; provider: string; usageUnit: string; usageAmount: number; outcome: string; idempotencyKey: string; metadata: string }> }));

vi.mock("@/lib/server/store", () => ({
  getServerStore: () => ({
    driver: {
      name: "postgres",
      whenReady: async () => undefined,
      query: async (sql: string, values: unknown[] = []) => {
        const placeholders = [...sql.matchAll(/\$(\d+)/g)].map((match) => Number(match[1]));
        if (Math.max(...placeholders) !== values.length) throw new Error("SQL parameter count does not match values");
        const idempotencyKey = String(values[13]);
        if (state.rows.some((row) => row.tenantId === values[1] && row.idempotencyKey === idempotencyKey)) {
          return { rowCount: 0 };
        }
        state.rows.push({
          tenantId: String(values[1]), userId: String(values[2]), operationId: String(values[3]),
          category: String(values[4]), provider: String(values[5]), usageUnit: String(values[10]),
          usageAmount: Number(values[11]), outcome: String(values[12]), idempotencyKey, metadata: String(values[14])
        });
        return { rowCount: 1 };
      }
    }
  })
}));

import { recordAiProviderUsage } from "@/lib/server/saas/ai-provider-usage-runtime";
import { runWithWorkspace } from "@/lib/server/workspaces/context";

describe("W-4.16 tenant AI provider usage runtime", () => {
  beforeEach(() => { state.rows = []; });

  it("persists one tenant-attributed usage row and makes retries idempotent", async () => {
    const record = () => recordAiProviderUsage({
      operationId: "stable-operation-1", category: "llm", provider: "provider-a", model: "model-a",
      promptTokens: 12, completionTokens: 8, totalTokens: 20, fallbackUsed: false
    });
    const first = await runWithWorkspace("workspace-a", record, { userId: "user-a", role: "admin", tenantId: "tenant-a" });
    const replay = await runWithWorkspace("workspace-a", record, { userId: "user-a", role: "admin", tenantId: "tenant-a" });
    expect(first).toBe(true);
    expect(replay).toBe(false);
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0]).toMatchObject({
      tenantId: "tenant-a", userId: "user-a", operationId: "stable-operation-1",
      category: "llm", usageUnit: "tokens", usageAmount: 20, outcome: "confirmed"
    });
    expect(state.rows[0]?.idempotencyKey).toMatch(/^usage:[a-f0-9]{64}$/);
    expect(JSON.parse(state.rows[0]!.metadata)).toMatchObject({ fallbackUsed: false, creditConversion: "not_configured" });\n    expect(JSON.parse(state.rows[0]!.metadata)).toMatchObject({ fallbackUsed: false, creditConversion: "not_configured" });
  });

  it("keeps categories and fallback providers distinct within one parent operation", async () => {
    const base = {
      operationId: "stable-operation-2", provider: "provider-a", model: "model-a",
      promptTokens: 0, completionTokens: 0, totalTokens: 0, fallbackUsed: false
    };
    await runWithWorkspace("workspace-a", () => recordAiProviderUsage({ ...base, category: "search", usageUnit: "requests", usageAmount: 1 }), { userId: "user-a", role: "admin", tenantId: "tenant-a" });
    await runWithWorkspace("workspace-a", () => recordAiProviderUsage({ ...base, category: "stt", usageUnit: "characters", usageAmount: 42 }), { userId: "user-a", role: "admin", tenantId: "tenant-a" });
    await runWithWorkspace("workspace-a", () => recordAiProviderUsage({ ...base, category: "llm", fallbackUsed: true, usageUnit: "tokens", usageAmount: 0 }), { userId: "user-a", role: "admin", tenantId: "tenant-a" });
    expect(state.rows).toHaveLength(3);
  });

  it("retains uncertain outcomes without asserting consumed units", async () => {
    await runWithWorkspace("workspace-a", () => recordAiProviderUsage({
      operationId: "stable-operation-3", category: "search", provider: "tavily", model: null,
      promptTokens: 0, completionTokens: 0, totalTokens: 0, fallbackUsed: false,
      usageUnit: "requests", usageAmount: 0, outcome: "unknown"
    }), { userId: "user-a", role: "admin", tenantId: "tenant-a" });
    expect(state.rows[0]).toMatchObject({ usageUnit: "requests", usageAmount: 0, outcome: "unknown" });
  });

  it("does not accept client-supplied tenant attribution or persist outside tenant context", async () => {
    const result = await recordAiProviderUsage({
      operationId: "stable-operation-4", category: "llm", provider: "provider-a", model: null,
      promptTokens: 0, completionTokens: 0, totalTokens: 0, fallbackUsed: false
    });
    expect(result).toBe(false);
    expect(state.rows).toHaveLength(0);
  });
});
