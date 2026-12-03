import { errorResponse } from "@/lib/server/store";
import { getIntegrationStatuses } from "@/lib/server/integrations";
import { readRuns } from "@/lib/server/runs";
import { guardApi } from "@/lib/server/auth";

/**
 * GET /api/integrations/runs — журнал прогонов интеграций (новые сверху, до 100 записей)
 * вместе с честными статусами всех карточек (расчёт из того же журнала): statuses[id] —
 * состояние, время последнего прогона и последняя ошибка (блок «честность интерфейса»).
 */
export async function GET(req: Request) {
  const denied = guardApi(req);
  if (denied) return denied;
  try {
    return Response.json({ runs: readRuns(), statuses: getIntegrationStatuses() });
  } catch (e) {
    return errorResponse(e);
  }
}
