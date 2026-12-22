import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/store";
import { auditCsv, readAuditEntries } from "@/lib/server/audit-log";

/**
 * GET /api/audit-log/export — экспорт журнала аудита в CSV (Волна 3, Шаг 10), те же
 * фильтры, что у GET /api/audit-log. Волна 4 (Шаг 17): лимит выгрузки поднят до 5000
 * записей (размер журнала) и добавлены фильтры диапазона дат from/to («YYYY-MM-DD»).
 * Только админ воркспейса; выгрузка — только чтение, записи журнала неизменяемы
 * (маршрутов модификации нет).
 */
export async function GET(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const url = new URL(req.url);
    const entries = readAuditEntries({
      action: url.searchParams.get("action") ?? "all",
      actor: url.searchParams.get("actor") ?? "all",
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      limit: 5000
    });
    return new Response(auditCsv(entries), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="audit-log-${new Date().toISOString().slice(0, 10)}.csv"`,
        "cache-control": "no-store"
      }
    });
  } catch (e) {
    return errorResponse(e);
  }
}
