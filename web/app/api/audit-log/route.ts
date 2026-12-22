import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/store";
import { AUDIT_ACTIONS, readAuditEntries, readAuditPage } from "@/lib/server/audit-log";

/**
 * GET /api/audit-log — журнал аудита действий воркспейса (Волна 3, Шаг 10). Только чтение:
 * маршрутов изменения/удаления записей у журнала нет и не будет — события append-only.
 * Фильтры query: action (код действия или all), actor (логин или all), limit (1–5000,
 * совместимость со старыми вызовами), from/to («YYYY-MM-DD», дни включительно).
 * Волна 4 (Шаг 17): постраничная выдача page (с 1) / pageSize (1–200, по умолчанию 50) —
 * в ответе честные total и pageSize («Страница N из M» в UI).
 * Доступно только админу воркспейса (guardTenantApi(req, "admin")).
 */
export async function GET(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "all";
    const actor = url.searchParams.get("actor") ?? "all";
    const from = url.searchParams.get("from") ?? undefined;
    const to = url.searchParams.get("to") ?? undefined;
    const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "", 10);
    const pageRaw = Number.parseInt(url.searchParams.get("page") ?? "", 10);
    const pageSizeRaw = Number.parseInt(url.searchParams.get("pageSize") ?? "", 10);
    // Постраничная выдача — при явном page/pageSize; вызовы с limit работают как раньше.
    if (url.searchParams.has("page") || url.searchParams.has("pageSize")) {
      const result = readAuditPage({
        action,
        actor,
        from,
        to,
        ...(Number.isFinite(pageRaw) && pageRaw > 0 ? { page: pageRaw } : {}),
        ...(Number.isFinite(pageSizeRaw) && pageSizeRaw > 0 ? { pageSize: pageSizeRaw } : {})
      });
      return Response.json({ ...result, actions: AUDIT_ACTIONS });
    }
    const entries = readAuditEntries({
      action,
      actor,
      from,
      to,
      ...(Number.isFinite(limitRaw) && limitRaw > 0 ? { limit: limitRaw } : {})
    });
    return Response.json({ entries, total: entries.length, page: 1, pageSize: entries.length, actions: AUDIT_ACTIONS });
  } catch (e) {
    return errorResponse(e);
  }
}
