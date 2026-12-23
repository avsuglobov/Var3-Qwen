import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/store";
import { getServerStore } from "@/lib/server/store";
import { listCsatRequests } from "@/lib/server/csat";
import { aiEffectiveness, type AiPeriodDays } from "@/lib/selectors/ai-analytics";

/**
 * GET /api/analytics/ai?days=7|30|all — «Эффективность ИИ» раздела «Аналитика»
 * (Волна 4, Шаг 16): FRT (ИИ vs человек), доля передач человеку, конверсия диалога
 * в онлайн-запись (bookSlot) и динамика CSAT — по реальным данным воркспейса
 * (диалоги, лиды, заявки оценки, справочник сотрудников), фильтр периода.
 * Подсчёт — чистая функция aiEffectiveness (lib/selectors/ai-analytics.ts);
 * изоляция арендаторов — контекстом workspace (guardTenantApi + хранилище).
 */
export async function GET(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const raw = new URL(req.url).searchParams.get("days") ?? "7";
    const days: AiPeriodDays = raw === "30" ? 30 : raw === "all" ? 0 : 7;
    const store = getServerStore().api;
    const [conversations, leads, agents] = await Promise.all([store.conversations.list(), store.leads.list(), store.agents.list()]);
    return Response.json(aiEffectiveness({ conversations, leads, csatRequests: listCsatRequests(), agents, days, now: Date.now() }));
  } catch (e) {
    return errorResponse(e);
  }
}
