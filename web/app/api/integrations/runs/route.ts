import { errorResponse } from "@/lib/server/store";
import { getIntegrationStatuses } from "@/lib/server/integrations";
import { getChannelStatuses } from "@/lib/server/channel-status";
import { readRuns } from "@/lib/server/runs";
import { guardTenantApi } from "@/lib/server/auth";

/**
 * GET /api/integrations/runs — журнал прогонов интеграций (новые сверху, до 100 записей)
 * вместе с честными статусами всех карточек (расчёт из того же журнала): statuses[id] —
 * состояние, время последнего прогона и последняя ошибка (блок «честность интерфейса»).
 * R6 (блок A): channels — состояния четырёх каналов сайдбара (ИИ, Telegram, Почта, CRM) из
 * getChannelStatuses(): тот же расчёт честности, источники у каналов свои (журнал прогонов
 * для CRM и ИИ-провайдера, блоки опроса secrets.json для Telegram и Почты).
 */
export async function GET(req: Request) {
  const denied = await guardTenantApi(req, "manager");
  if (denied) return denied;
  try {
    return Response.json({ runs: readRuns(), statuses: getIntegrationStatuses(), channels: getChannelStatuses() });
  } catch (e) {
    return errorResponse(e);
  }
}
