import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/store";
import { getServerStore } from "@/lib/server/store";
import { listCsatRequests } from "@/lib/server/csat";
import { csatStats } from "@/lib/selectors/csat";

/**
 * Статистика «Качество обслуживания (CSAT)» для раздела «Аналитика» (Волна 3, Шаг 9):
 * средний балл, доля положительных оценок и разбивка по AI-сотрудникам и менеджерам —
 * по заявкам оценки закрытых диалогов воркспейса (блок csat секретов, изоляция по
 * workspaceId). Доступно менеджеру и админу (guardTenantApi).
 */
export async function GET(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const agents = await getServerStore().api.agents.list();
    return Response.json(csatStats(listCsatRequests(), agents));
  } catch (e) {
    return errorResponse(e);
  }
}
