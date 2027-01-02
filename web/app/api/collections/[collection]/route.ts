import type { CollectionName, Lead, ItemOf } from "@/lib/schemas";
import { emitEvent } from "@/lib/server/events/bus";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { repoOf } from "@/lib/server/routes";
import { withTenantWorkspace } from "@/lib/server/auth";
import { logAudit } from "@/lib/server/audit-log";
import type { Agent } from "@/lib/schemas";
import { createLeadViaTransactionCore, crmCommandResponse, readLeadsViaTransactionCore } from "@/lib/server/tx/crm-leads-runtime";
import { createConversationViaTransactionCore, communicationsCommandResponse, readConversationsViaTransactionCore } from "@/lib/server/tx/communications-runtime";

const txCoreCrmLeadsEnabled = () => process.env.AIWS_TXCORE_CRM_LEADS_ENABLED === "true";
const txCoreCommunicationsEnabled = () => process.env.AIWS_TXCORE_COMMUNICATIONS_ENABLED === "true";

type Ctx = { params: Promise<{ collection: string }> };

/** GET /api/collections/[collection] — список записей коллекции. */
export async function GET(req: Request, ctx: Ctx) {
  return withTenantWorkspace(req, undefined, async () => {
    try {
    const { collection } = await ctx.params;
    if (collection === "leads" && txCoreCrmLeadsEnabled()) {
      return Response.json(await readLeadsViaTransactionCore(req));
    }
    return Response.json(await repoOf(collection).list());
    } catch (e) {
      return errorResponse(e);
    }
  });
}

/**
 * POST /api/collections/[collection] — создание записи (201); схема коллекции проверяется движком.
 * Этап 23: создание лида вручную (маршрутом, не загрузчиками каналов — те публикуют свои
 * lead.created) публикует lead.created в шину; пакетный импорт (batch) и восстановление демо-
 * данных события не создают — туда колокольчик не спамит.
 */
export async function POST(req: Request, ctx: Ctx) {
  return withTenantWorkspace(req, undefined, async () => {
    try {
    const { collection } = await ctx.params;
    const item = await readJsonBody(req);
    if (collection === "leads" && txCoreCrmLeadsEnabled()) {
      const result = await createLeadViaTransactionCore(req, item as Lead);
      return crmCommandResponse(result, 201);
    }
    const created = await repoOf(collection).create(item as ItemOf<Exclude<CollectionName, "COMPANY_PROFILE">>);
    if (collection === "leads") {
      const lead = created as Lead;
      void emitEvent("lead.created", {
        text: `Лид «${String(lead.name).slice(0, 120)}» создан вручную (канал: ${lead.channel})`,
        payload: { leadId: lead.id, name: lead.name }
      });
    }
    // Волна 3 (Шаг 10): создание AI-сотрудника — событие аудита воркспейса.
    if (collection === "agents") {
      const agent = created as Agent;
      logAudit({
        action: "agent.create",
        targetType: "agent",
        targetId: agent.id,
        summary: `Создан AI-сотрудник «${agent.name}» (${agent.role})`,
        req
      });
    }
    return Response.json(created, { status: 201 });
    } catch (e) {
      return errorResponse(e);
    }
  });
}
