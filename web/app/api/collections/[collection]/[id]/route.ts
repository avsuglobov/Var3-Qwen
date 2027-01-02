import { ApiError } from "@/lib/api/types";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { repoOf } from "@/lib/server/routes";
import { withTenantWorkspace } from "@/lib/server/auth";
import { emitEvent } from "@/lib/server/events/bus";
import { createDialogCsatRequest, createTelegramCsatRequest, publicOriginOf } from "@/lib/server/csat";
import { logAudit } from "@/lib/server/audit-log";
import { syncToCrmForEntity } from "@/lib/server/crm-triggers";
import type { Agent, Conversation } from "@/lib/schemas";
import { archiveLeadViaTransactionCore, crmCommandResponse, readLeadViaTransactionCore, updateLeadViaTransactionCore } from "@/lib/server/tx/crm-leads-runtime";
import type { CrmLeadPatch } from "@/lib/server/tx/commands/crm-leads";
import { archiveConversationViaTransactionCore, communicationsCommandResponse, readConversationViaTransactionCore, updateConversationViaTransactionCore } from "@/lib/server/tx/communications-runtime";

const txCoreCrmLeadsEnabled = () => process.env.AIWS_TXCORE_CRM_LEADS_ENABLED === "true";
const txCoreCommunicationsEnabled = () => process.env.AIWS_TXCORE_COMMUNICATIONS_ENABLED === "true";

type Ctx = { params: Promise<{ collection: string; id: string }> };

/** GET /api/collections/[collection]/[id] — запись или 404. */
export async function GET(req: Request, ctx: Ctx) {
  return withTenantWorkspace(req, undefined, async () => {
    try {
    const { collection, id } = await ctx.params;
    const item = collection === "leads" && txCoreCrmLeadsEnabled()
      ? await readLeadViaTransactionCore(req, id)
      : collection === "conversations" && txCoreCommunicationsEnabled()
        ? await readConversationViaTransactionCore(req, id)
        : await repoOf(collection).get(id);
    if (!item) return Response.json({ code: "not_found", message: `Запись ${id} не найдена` }, { status: 404 });
    return Response.json(item);
    } catch (e) {
      return errorResponse(e);
    }
  });
}

/** PUT /api/collections/[collection]/[id] — частичное обновление (патч валидируется схемой коллекции).
    Этап 20: перевод диалога в режим «менеджер» — событие уведомления (fire-and-forget, ответ не ждёт). */
export async function PUT(req: Request, ctx: Ctx) {
  return withTenantWorkspace(req, undefined, async () => {
    try {
    const { collection, id } = await ctx.params;
    const patch = (await readJsonBody(req)) as Record<string, unknown>;
    if (collection === "leads" && txCoreCrmLeadsEnabled()) {
      const result = await updateLeadViaTransactionCore(req, id, patch as CrmLeadPatch);
      return crmCommandResponse(result, 200);
    }
    if (collection === "conversations" && txCoreCommunicationsEnabled()) {
      const result = await updateConversationViaTransactionCore(req, id, patch);
      return communicationsCommandResponse(result, 200);
    }
    const updated = await repoOf(collection).update(id, patch);
    if (collection === "dialogs" && patch.mode === "human") {
      const contact = typeof (updated as { contactName?: unknown }).contactName === "string" ? (updated as { contactName: string }).contactName : "";
      // Этап 23: событие handoff.requested в шину — колокольчик + webhook; письмо — маппинг на «Передача менеджеру» этапа 20.
      void emitEvent("handoff.requested", {
        text: `Диалог ${id} передан менеджеру${contact ? ` — клиент ${contact}` : ""}: требуется ответ`,
        smtp: {
          subject: `Диалог ${id} передан менеджеру`,
          lines: [contact ? `Клиент: ${contact}.` : `Диалог: ${id}.`, "Диалог переведён из режима «ИИ отвечает» в режим менеджера — требуется ответ."]
        }
      });
    }
    // Волна 3 (Шаг 10): правка AI-сотрудника — событие аудита; отдельно, если изменены
    // правила согласования (approvalRule) — действие аудита «Изменение правил согласования».
    if (collection === "agents") {
      const agent = updated as Agent;
      const patchObj = patch as Record<string, unknown>;
      if (Array.isArray(patchObj["approvals"])) {
        logAudit({
          action: "approval.rule.update",
          targetType: "agent",
          targetId: agent.id,
          summary: `Правила согласования «${agent.name}»: ${agent.approvals.map((a) => `${a.action} — ${a.mode}`).join("; ") || "пусто"}`,
          req
        });
      } else {
        logAudit({
          action: "agent.update",
          targetType: "agent",
          targetId: agent.id,
          summary: `Изменён AI-сотрудник «${agent.name}» (поля: ${Object.keys(patch).slice(0, 8).join(", ")})`,
          req
        });
      }
    }
    // Волна 3 (Шаг 9): закрытие диалога/сообщения Telegram («Обработано») — одна заявка
    // на оценку качества (CSAT): токен /rate/<token> + inline-кнопки в Telegram / короткая
    // ссылка в мессенджеры; у веб-виджета появляется интерактивный блок звёзд. Fire-and-forget:
    // сбой канала оценки не откатывает закрытие диалога.
    if (patch.status === "Обработано") {
      const origin = publicOriginOf(req);
      if (collection === "conversations") {
        const conv = updated as Conversation;
        void createDialogCsatRequest(conv, origin).catch(() => undefined);
        // Волна 5 (Шаг 19): закрытие диалога — CRM-триггер on_conversation_close. Fire-and-forget
        // (как CSAT): сбой CRM не откатывает закрытие, ошибка — событие crm.sync.failed и статус
        // синхронизации в карточке диалога; идемпотентность — externalCrmLeadId в crmSync.
        void syncToCrmForEntity({ conversation: conv, trigger: "close", origin }).catch(() => undefined);
      }
      if (collection === "tg-messages") {
        const tg = updated as { id: string; botId: string; chatId: string; from: string; agentId?: string | null };
        void createTelegramCsatRequest(tg, origin).catch(() => undefined);
      }
    }
    return Response.json(updated);
    } catch (e) {
      return errorResponse(e);
    }
  });
}

/** DELETE /api/collections/[collection]/[id] — удаление (204). */
export async function DELETE(req: Request, ctx: Ctx) {
  return withTenantWorkspace(req, undefined, async () => {
    try {
    const { collection, id } = await ctx.params;
    if (collection === "conversations" && txCoreCommunicationsEnabled()) {
      const result = await archiveConversationViaTransactionCore(req, id);
      return communicationsCommandResponse(result, 204);
    }
    if (collection === "leads" && txCoreCrmLeadsEnabled()) {
      const result = await archiveLeadViaTransactionCore(req, id);
      return crmCommandResponse(result, 204);
    }
    // Волна 3 (Шаг 10): удаление AI-сотрудника — событие аудита до удаления записи.
    if (collection === "agents") {
      const agent = await repoOf(collection).get(id);
      logAudit({
        action: "agent.delete",
        targetType: "agent",
        targetId: id,
        summary: `Удалён AI-сотрудник «${agent && typeof (agent as Agent).name === "string" ? (agent as Agent).name : id}»`,
        req
      });
    }
    await repoOf(collection).remove(id);
    return new Response(null, { status: 204 });
    } catch (e) {
      return errorResponse(e);
    }
  });
}
