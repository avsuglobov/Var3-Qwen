import { ApiError } from "@/lib/api/types";
import type { Lead } from "@/lib/schemas";
import { createLeadBatchViaTransactionCore } from "@/lib/server/tx/crm-leads-runtime";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
import { withTenantWorkspace } from "@/lib/server/auth";

/** POST /api/collections/leads/batch — пакетное создание лидов (импорт базы), одна запись в хранилище. */
export async function POST(req: Request, ctx: { params: Promise<{ collection: string }> }) {
  return withTenantWorkspace(req, undefined, async () => {
    try {
    const { collection } = await ctx.params;
    if (collection !== "leads") throw new ApiError("validation", "Пакетное создание поддерживается только для лидов");
    const body = (await readJsonBody(req)) as { items?: unknown };
    if (!Array.isArray(body.items)) throw new ApiError("validation", "Ожидается массив items");
    if (process.env.AIWS_TXCORE_CRM_LEADS_ENABLED === "true") {
      const result = await createLeadBatchViaTransactionCore(req, body.items as Lead[]);
      if (result.kind === "conflict") return Response.json({ code: "idempotency_conflict" }, { status: 409 });
      if (result.kind === "busy") return Response.json({ code: "operation_busy", operationId: result.operationId }, { status: 409 });
      return Response.json({ items: result.result }, { status: 201 });
    }
    const created = await getServerStore().api.leads.createMany(body.items as Lead[]);
    return Response.json({ items: created }, { status: 201 });
    } catch (e) {
      return errorResponse(e);
    }
  });
}
