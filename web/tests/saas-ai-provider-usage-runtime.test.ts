import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rows: [] as Array<{ tenantId: string; userId: string | null; operationId: string; category: string; provider: string; usageUnit: string; usageAmount: number; outcome: string; idempotencyKey: string }> }));

vi.mock("@/lib/server/store", () => ({
  getServerStore: () => ({
    driver: {
      name: "postgres",
      whenReady: async () => undefined,
      query: async (_sql: string, values: unknown[] = []) => {
        const idempotencyKey = String(values[14]);
        if (state.rows.some((row) => row.tenantId === values[1] && row.idempotencyKey === idempotencyKey)) {
          return { rowCount: 0 };
        }
        state.rows.push({
          tenantId: String(values[1]), userId: values[3] == null ? null : String(values[3]), operationId: String(values[4]),
          category: String(values[5]), provider: String(values[6]), usageUnit: String(values[11]),
          usageAmount: Number(values[12]), outcome: String(values[13]), idempotencyKey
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

  it("records anonymous public Widget usage without inventing a member identity and deduplicates retries", async () => {
    const record = () => recordAiProviderUsage({
      operationId: "widget-operation-1", category: "llm", provider: "provider-a", model: "model-a",
      promptTokens: 2, completionTokens: 3, totalTokens: 5, fallbackUsed: false
    });
    const first = await runWithWorkspace("workspace-a", record, {
      userId: null, role: null, tenantId: "tenant-a", actorType: "public_widget_anonymous"
    });
    const replay = await runWithWorkspace("workspace-a", record, {
      userId: null, role: null, tenantId: "tenant-a", actorType: "public_widget_anonymous"
    });
    expect(first).toBe(true);
    expect(replay).toBe(false);
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0]).toMatchObject({
      tenantId: "tenant-a", userId: null, operationId: "widget-operation-1"
    });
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
