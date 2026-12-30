import { z } from "zod";
import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { executeBooking } from "@/lib/server/booking";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";

/**
 * Подтверждение брони ИИ-сотрудника менеджером (Волна 2, Шаг 7): POST /api/book/execute
 * { date, time, name, contact, leadId?, agentId? } — выполняет ту же бронь, что и
 * инструмент bookSlot в auto-режиме (событие «Календаря» + лид CRM). Кнопка «Записать
 * клиента» в «Диалогах» появляется у брони, которую правило «Онлайн-запись» (approvalRule,
 * режим approve) держит без исполнения. Доступно менеджеру и админу; занятый слот —
 * честная ошибка 409.
 */

const bodySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{1,2}:\d{2}$/),
  name: z.string().min(1).max(300),
  contact: z.string().min(3).max(300),
  leadId: z.string().max(40).nullish(),
  agentId: z.string().max(40).nullish()
});

export async function POST(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "manager");
  if (denied) return denied;
  try {
    const body = bodySchema.safeParse(await readJsonBody(req));
    if (!body.success) {
      throw new ApiError("validation", `Некорректная бронь: ${body.error.issues[0]?.message ?? "проверьте поля"}`);
    }
    await assertTenantSideEffectAllowed();
    const result = await executeBooking({
      date: body.data.date,
      time: body.data.time,
      name: body.data.name,
      contact: body.data.contact,
      leadId: body.data.leadId ?? null,
      agentId: body.data.agentId ?? null
    });
    return Response.json({ ok: true, date: result.event.date, time: result.event.time, leadId: result.leadId, leadCreated: result.leadCreated });
  } catch (e) {
    return errorResponse(e);
  }
}
