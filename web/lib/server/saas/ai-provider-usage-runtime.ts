import { createHash, randomUUID } from "node:crypto";
import { getServerStore } from "@/lib/server/store";
import { workspaceContext } from "@/lib/server/workspaces/context";

export interface AiProviderUsageInput {
  operationId: string;
  category: string;
  provider: string;
  model: string | null;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  fallbackUsed: boolean;
  usageUnit?: "tokens" | "characters" | "requests";
  usageAmount?: number;
  outcome?: "confirmed" | "unknown";
}

export interface NormalizedAiProviderUsage extends AiProviderUsageInput {
  operationId: string;
  category: string;
  provider: string;
  usageUnit: "tokens" | "characters" | "requests";
  usageAmount: number;
  outcome: "confirmed" | "unknown";
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

/** Validate provider-reported usage without inventing token-to-credit conversion. */
export function normalizeAiProviderUsage(input: AiProviderUsageInput): NormalizedAiProviderUsage {
  const requiredText = (value: string, field: string, max: number): string => {
    const normalized = value.trim();
    if (!normalized || normalized.length > max) throw new Error(`Invalid AI usage ${field}`);
    return normalized;
  };
  for (const [field, value] of Object.entries({
    promptTokens: input.promptTokens,
    completionTokens: input.completionTokens,
    totalTokens: input.totalTokens
  })) {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Invalid AI usage ${field}`);
  }
  if (input.promptTokens + input.completionTokens !== input.totalTokens) {
    throw new Error("AI provider usage total does not match prompt and completion tokens");
  }
  const usageUnit = input.usageUnit ?? "tokens";
  const usageAmount = input.usageAmount ?? input.totalTokens;
  const outcome = input.outcome ?? "confirmed";
  if (!["tokens", "characters", "requests"].includes(usageUnit)) throw new Error("Invalid AI usage unit");
  if (!["confirmed", "unknown"].includes(outcome)) throw new Error("Invalid AI usage outcome");
  if (!Number.isSafeInteger(usageAmount) || usageAmount < 0) throw new Error("Invalid AI usage amount");
  if (usageUnit === "tokens" && usageAmount !== input.totalTokens) throw new Error("Token usage amount must equal totalTokens");
  if (usageUnit !== "tokens" && input.totalTokens !== 0) throw new Error("Non-token usage cannot include token counters");
  if (outcome === "unknown" && usageAmount !== 0) throw new Error("Unknown provider outcome cannot assert a usage amount");
  return {
    ...input,
    operationId: requiredText(input.operationId, "operationId", 160),
    category: requiredText(input.category, "category", 80),
    provider: requiredText(input.provider, "provider", 120),
    model: input.model?.trim().slice(0, 160) || null,
    usageUnit,
    usageAmount,
    outcome
  };
}

/**
 * Persists raw tenant-scoped provider usage for later owner-approved credit conversion.
 * This intentionally does not debit AI credits: no token-to-credit rate is owner-approved.
 */
export async function recordAiProviderUsage(input: AiProviderUsageInput): Promise<boolean> {
  const normalized = normalizeAiProviderUsage(input);
  const context = workspaceContext();
  if (!context?.tenantId) {
    if (context?.actorType === "public_widget_anonymous") throw new Error("Anonymous Widget usage is missing its server-resolved Tenant identity");
    return false;
  }
  const actorType = context.actorType ?? (context.userId ? "member" : null);
  if (!actorType || (actorType === "member" && !context.userId) || (actorType !== "member" && context.userId)) {
    throw new Error("AI usage requires an explicit Tenant actor");
  }
  if (actorType === "public_widget_anonymous" && !context.workspaceId) throw new Error("Anonymous widget usage requires Workspace context");

  const driver = getServerStore().driver as unknown as {
    name?: string;
    query?: (sql: string, values?: unknown[]) => Promise<{ rowCount?: number | null }>;
    whenReady?: () => Promise<void>;
  };
  if (driver.name !== "postgres" || typeof driver.query !== "function") {
    throw new Error("Tenant AI usage persistence requires PostgreSQL");
  }
  if (driver.whenReady) await driver.whenReady();
  const result = await driver.query(
    `INSERT INTO saas_ai_provider_usage
     (id, tenant_id, actor_type, user_id, operation_id, category, provider, model,
      prompt_tokens, completion_tokens, total_tokens, usage_unit, usage_amount, outcome, idempotency_key, metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb)
     ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
    [
      randomUUID(), context.tenantId, actorType, context.userId, normalized.operationId, normalized.category,
      normalized.provider, normalized.model, normalized.promptTokens, normalized.completionTokens,
      normalized.totalTokens, normalized.usageUnit, normalized.usageAmount, normalized.outcome,
      `usage:${createHash("sha256").update([actorType, normalized.operationId, normalized.category, normalized.provider, normalized.model ?? "", normalized.fallbackUsed ? "fallback" : "primary"].join("|")).digest("hex")}`,
      JSON.stringify({ actorType, workspaceId: context.workspaceId, fallbackUsed: normalized.fallbackUsed, creditConversion: "not_configured" })
    ]
  );
  return (result.rowCount ?? 0) === 1;
}
