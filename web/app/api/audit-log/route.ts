import { guardApi } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/store";
import { AUDIT_ACTIONS, readAuditEntries } from "@/lib/server/audit-log";

/**
 * GET /api/audit-log — журнал аудита действий воркспейса (Волна 3, Шаг 10). Только чтение:
 * маршрутов изменения/удаления записей у журнала нет и не будет — события append-only.
 * Фильтры query: action (код действия или all), actor (логин или all), limit (1–1000).
 * Доступно только админу воркспейса (guardApi(req, "admin")).
 */
export async function GET(req: Request): Promise<Response> {
  const denied = guardApi(req, "admin");
  if (denied) return denied;
  try {
    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "all";
    const actor = url.searchParams.get("actor") ?? "all";
    const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "", 10);
    const entries = readAuditEntries({
      action,
      actor,
      ...(Number.isFinite(limitRaw) && limitRaw > 0 ? { limit: limitRaw } : {})
    });
    return Response.json({ entries, actions: AUDIT_ACTIONS });
  } catch (e) {
    return errorResponse(e);
  }
}
