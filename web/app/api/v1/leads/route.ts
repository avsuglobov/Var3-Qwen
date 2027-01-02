import { createHash } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import { CHANNEL_IDS, type Lead } from "@/lib/schemas";
import { withV1 } from "@/lib/server/api-keys";
import { readJsonBody, getServerStore } from "@/lib/server/store";
import {
  createLeadViaTransactionCoreForTenant,
  crmCommandResponse,
  readLeadsViaTransactionCoreForTenant
} from "@/lib/server/tx/crm-leads-runtime";

const txCoreCrmLeadsEnabled = () => process.env.AIWS_TXCORE_CRM_LEADS_ENABLED === "true";

function sourceIdFromIdempotencyKey(key: string): string {
  if (!key.trim()) throw new ApiError("validation", "Для создания лида требуется заголовок Idempotency-Key");
  return "LD-" + createHash("sha256").update(key).digest("hex").slice(0, 32);
}

/**
 * Open API v1. When the explicit TC gate is enabled, reads and writes use the
 * W-3-authorized Tenant context and Transaction Core; otherwise preserve legacy behavior.
 */
export const GET = withV1("/api/v1/leads", ["admin", "manager", "viewer"], async (ctx) => {
  const leads = txCoreCrmLeadsEnabled()
    ? await readLeadsViaTransactionCoreForTenant(ctx.tenantContext)
    : await getServerStore().api.leads.list();
  return Response.json({ items: leads });
});

export const POST = withV1("/api/v1/leads", ["admin", "manager"], async (ctx, req) => {
  const body = (await readJsonBody(req)) as Record<string, unknown>;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) throw new ApiError("validation", "Укажите name лида");

  const txEnabled = txCoreCrmLeadsEnabled();
  const idempotencyKey = req.headers.get("idempotency-key")?.trim() ?? "";
  if (txEnabled && !idempotencyKey) {
    throw new ApiError("validation", "Для CRM mutation требуется заголовок Idempotency-Key");
  }

  let sourceId: string;
  if (txEnabled) {
    sourceId = sourceIdFromIdempotencyKey(idempotencyKey);
  } else {
    const leads = await getServerStore().api.leads.list();
    let max = 0;
    for (const lead of leads) {
      const match = /^LD-(\\d+)$/.exec(lead.id);
      if (match) max = Math.max(max, Number(match[1]));
    }
    sourceId = `LD-${String(max + 1).padStart(4, "0")}`;
  }

  const input: Lead = {
    id: sourceId,
    name: name.slice(0, 300),
    channel: (typeof body.channel === "string" && (CHANNEL_IDS as readonly string[]).includes(body.channel) ? body.channel : "site") as (typeof CHANNEL_IDS)[number],
    stageId: "new",
    funnelId: "fn-sales",
    agentId: "ag-sales",
    value: typeof body.value === "number" ? body.value : null,
    // These defaults are deterministic so a retry with the same idempotency key has the same payload hash.
    lastActivity: typeof body.lastActivity === "string" ? body.lastActivity : "—",
    note: typeof body.note === "string" ? body.note.slice(0, 1900) : "Создан через открытый API (этап 28)",
    email: typeof body.email === "string" && body.email ? body.email : undefined,
    events: []
  };

  if (txEnabled) {
    const result = await createLeadViaTransactionCoreForTenant(ctx.tenantContext, idempotencyKey, input);
    return crmCommandResponse(result, 201);
  }
  const created = await getServerStore().api.leads.create(input);
  return Response.json(created, { status: 201 });
});
