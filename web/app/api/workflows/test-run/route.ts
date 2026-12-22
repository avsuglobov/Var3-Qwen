import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
import { executeRule, payloadSummary, type WorkflowPayload } from "@/lib/server/workflows";
import { nowTime } from "@/lib/selectors/crm";

/**
 * Ручной прогон правила автоматизации (этап 27): POST /api/workflows/test-run {ruleId, payload?} —
 * выполняет действие правила на переданном контексте (или честном демо-контексте триггера) и
 * журналирует запуск в правиле (runs, пометка «ручной прогон»). Правила по расписанию и события
 * шины выполняются тем же executeRule — UI и e2e проверяют действие без ожидания триггера.
 * Механизм «условие → пропуск» в ручном прогоне не применяется: проверяется именно действие.
 */

/** Честный демо-контекст по триггеру, когда payload не передан. */
function demoPayload(trigger: string): WorkflowPayload {
  if (trigger === "email.received") return { from: "demo@example.com", subject: "Проверка правила", knownSender: "false" };
  if (trigger === "telegram.received") return { from: "Отправитель прогона", username: "demo_user", knownSender: "false" };
  if (trigger === "task.due") return { taskId: "TK-1", title: "Задача прогона", overdue: "true" };
  if (trigger === "lead.created") return { leadId: "LD-0001", name: "Лид прогона" };
  if (trigger === "schedule") return { source: "test-run", time: new Date().toISOString() };
  return { source: "test-run" };
}

/** POST /api/workflows/test-run — прогон одного правила (действие + журнал). */
export async function POST(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { ruleId?: unknown; payload?: Record<string, unknown> };
    if (typeof body.ruleId !== "string" || !body.ruleId) throw new ApiError("validation", "Ожидается { ruleId, payload? }");
    const store = getServerStore();
    const rule = await store.api.workflows.get(body.ruleId);
    if (!rule) throw new ApiError("not_found", `Правило ${body.ruleId} не найдено`);
    const payload: WorkflowPayload = {};
    for (const [k, v] of Object.entries(body.payload ?? {})) payload[k] = v === null || v === undefined ? undefined : typeof v === "number" || typeof v === "boolean" ? v : String(v);
    const ctx = Object.keys(payload).length > 0 ? payload : demoPayload(rule.trigger);
    const actionText = await executeRule(rule, ctx);
    await store.api.workflows.update(rule.id, {
      runs: [
        { time: nowTime(), summary: `ручной прогон: ${actionText.slice(0, 400)} (${payloadSummary(rule.trigger, ctx).slice(0, 150)})` },
        ...rule.runs
      ].slice(0, 5)
    });
    return Response.json({ ok: true, action: rule.action, result: actionText });
  } catch (e) {
    return errorResponse(e);
  }
}
