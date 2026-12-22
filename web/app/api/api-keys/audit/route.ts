import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/store";
import { readAuthBlock } from "@/lib/server/secrets";

/**
 * Журнал аудита открытого API (этап 28): последние вызовы /api/v1 (ключ-префикс, маршрут,
 * метод, статус), новые сверху, максимум 200. Только admin — аудит показывает, кто ходит в данные.
 */

/** GET /api/api-keys/audit — журнал аудита вызовов /api/v1. */
export async function GET(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const auth = readAuthBlock();
    return Response.json({ items: auth?.audit ?? [] });
  } catch (e) {
    return errorResponse(e);
  }
}
