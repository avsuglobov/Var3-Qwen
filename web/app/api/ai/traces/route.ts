import { guardTenantApi } from "@/lib/server/auth";
import { readAiGatewayBlock } from "@/lib/server/secrets";
import { errorResponse } from "@/lib/server/store";
import { readDayUsage, readTraces } from "@/lib/server/ai/gateway";

/**
 * GET /api/ai/traces (Промпт 2.1) — журнал трассировки вызовов LLM-шлюза воркспейса.
 * Только admin воркспейса: в записях — метаданные вызовов (провайдер, модель, fallback,
 * sourceIds базы знаний, токены, задержка, статус success/error/quota_exceeded), но не
 * тексты сообщений (ПДн диалогов в трейсах не хранится). Изоляция арендаторов — по
 * workspaceId контекста запроса: файлы .data/ai-traces/<workspaceId>.json.
 */
export async function GET(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const gw = readAiGatewayBlock();
    return Response.json({
      traces: readTraces(),
      usageToday: readDayUsage(),
      limits: {
        maxRequestsPerDay: gw?.maxRequestsPerDay ?? 500,
        maxTokensPerDay: gw?.maxTokensPerDay ?? 500_000
      }
    });
  } catch (e) {
    return errorResponse(e);
  }
}
