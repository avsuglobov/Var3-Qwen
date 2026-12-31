import { ApiError } from "@/lib/api/types";
import { withTenantWorkspace } from "@/lib/server/auth";
import { errorResponse, getServerStore } from "@/lib/server/store";
import type { SearchType } from "@/lib/server/search";

/**
 * Полнотекстовый поиск (этап 26): GET /api/search?q=…&type=…&limit=… — результаты для
 * командной палитры (Ctrl+K). Индекс — FTS5 (SQLite-драйвер) или линейный скан (файловый),
 * синхронизируется после каждой записи снимка (store, debounce 150 мс). Пустой/короткий
 * запрос — честный [] (две ОДЛ-буквы не совпадают ни с чем из-за ограничения токенов ≥2
 * символов); type — фильтр по сущности. Поиск доступен всем ролям (чтение).
 */

/** GET /api/search — текстовый поиск по диалогам, лидам, задачам, письмам, документам и вложениям. */
export async function GET(req: Request) {
  return withTenantWorkspace(req, undefined, async () => {
    try {
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") ?? "").slice(0, 200);
    if (q.trim().length < 2) return Response.json({ query: q, results: [] });
    const typeParam = url.searchParams.get("type");
    const types: SearchType[] = ["dialog", "lead", "task", "mail", "document", "attachment"];
    if (typeParam && !types.includes(typeParam as SearchType)) {
      throw new ApiError("validation", `Неизвестный тип: ${typeParam}. Доступны: ${types.join(", ")}`);
    }
    const rawLimit = Number(url.searchParams.get("limit") ?? 20);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 50) : 20;
    const backend = getServerStore().driverSearch();
    const results = backend ? await backend.query(q, { type: (typeParam as SearchType) || undefined, limit }) : [];
    return Response.json({ query: q, results });
    } catch (e) {
      return errorResponse(e);
    }
  });
}
