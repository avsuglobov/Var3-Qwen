import { guardTenantApi } from "@/lib/server/auth";
import { publicOriginOf } from "@/lib/server/csat";
import { logAudit } from "@/lib/server/audit-log";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { syncToCrmForEntity } from "@/lib/server/crm-triggers";
import { getServerStore } from "@/lib/server/store";

/**
 * POST /api/crm/sync (Волна 5, Шаг 19, manager+) — ручная «Отправить в CRM» из карточки
 * диалога (панель «Кто обратился») или инспектора лида CRM. Тело: { conversationId? | leadId? }.
 * Ручная отправка игнорирует режим срабатывания (manual — единственный путь), но соблюдает
 * идемпотентность: если externalCrmLeadId уже сохранён — в CRM добавляется примечание с
 * обновлённой перепиской, дубль сделки не создаётся. Результат — crmSync лида/диалога
 * (externalCrmId/externalCrmUrl, статус) и событие аудита crm.sync.
 */
export async function POST(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "manager");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { conversationId?: unknown; leadId?: unknown };
    const conversationId = typeof body.conversationId === "string" ? body.conversationId : null;
    const leadId = typeof body.leadId === "string" ? body.leadId : null;
    if (!conversationId && !leadId) {
      return Response.json({ code: "validation", message: "Укажите conversationId или leadId" }, { status: 400 });
    }
    const store = getServerStore().api;
    if (leadId && !(await store.leads.get(leadId))) {
      return Response.json({ code: "not_found", message: `Лид ${leadId} не найден` }, { status: 404 });
    }
    if (conversationId && !(await store.conversations.get(conversationId))) {
      return Response.json({ code: "not_found", message: `Диалог ${conversationId} не найден` }, { status: 404 });
    }
    const result = await syncToCrmForEntity({ leadId, conversationId, manual: true, origin: publicOriginOf(req) });
    if (!result.ok) {
      return Response.json({ ok: false, detail: result.skipped ?? result.error ?? "Синхронизация не выполнена" }, { status: result.skipped ? 400 : 502 });
    }
    logAudit({
      action: "crm.sync",
      targetType: leadId ? "lead" : "conversation",
      targetId: leadId ?? conversationId ?? "",
      summary: `Ручная отправка в CRM: ${result.outcome?.detail ?? ""}${result.outcome?.externalId ? ` (запись ${result.outcome.externalId})` : ""}`,
      req
    });
    return Response.json({ ok: true, ...result.outcome });
  } catch (e) {
    return errorResponse(e);
  }
}
