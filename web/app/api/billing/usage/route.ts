import { z } from "zod";
import { ApiError } from "@/lib/api/types";
import { usagePolicySchema } from "@/lib/integrations/types";
import { guardTenantApi } from "@/lib/server/auth";
import { saveUsageSettings } from "@/lib/server/billing/settings";
import { usageSummary } from "@/lib/server/billing/usage";
import { errorResponse, readJsonBody } from "@/lib/server/store";

/**
 * Потребление воркспейса и лимиты тарифа (Волна 2, Шаг 8) — «Настройки → Тариф и данные»:
 * GET — дашборд (сутки и календарный месяц: запросы к LLM, входные/выходные токены;
 * активные диалоги, лиды и AI-сотрудники против лимитов тарифа) + настройки порогов;
 * PUT (только админ) — порог предупреждения (50–95, дефолт 80) и политика при 100%
 * лимита (handoff — диалоги менеджеру, pause — пауза автоответов).
 */

const putSchema = z.object({
  warnPercent: z.number().int().min(50).max(95).optional(),
  policy: usagePolicySchema.optional()
});

export async function GET(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    return Response.json(await usageSummary());
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = putSchema.safeParse(await readJsonBody(req));
    if (!body.success) {
      throw new ApiError("validation", `Некорректные настройки потребления: ${body.error.issues[0]?.message ?? "проверьте поля"}`);
    }
    const settings = saveUsageSettings(body.data);
    return Response.json({ ok: true, ...settings });
  } catch (e) {
    return errorResponse(e);
  }
}
