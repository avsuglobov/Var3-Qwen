import { ApiError } from "@/lib/api/types";
import { guardApi } from "@/lib/server/auth";
import { errorResponse, getServerStore } from "@/lib/server/store";
import { buildCsv } from "@/lib/server/export/csv";
import { buildXlsx } from "@/lib/server/export/xlsx";
import { crmRows, dialogsRows, EXPORT_COLLECTIONS, EXPORT_TITLES, leadsRows, tasksRows, type ExportCollection } from "@/lib/server/export/columns";

/**
 * Выгрузки CSV/XLSX (этап 25): /api/export/leads|crm|tasks|dialogs?format=csv|xlsx
 * (формат по умолчанию csv). CSV — RFC 4180 с «;»-разделителем и BOM (Excel русской
 * локали открывает без мастера импорта); XLSX — минимальный пакет без зависимостей,
 * один лист (лимит честно задокументирован в lib/server/export/xlsx.ts). Доступ —
 * менеджер и выше: файл содержит всю клиентскую базу (просмотр раздела есть у ролей
 * ниже, но выгрузка всей коллекции в файл — действие уровня экспорта данных этапа 5).
 * Полные тексты сообщений — в JSON-снимке /api/data/export; здесь диалоги свёрнуты
 * в счётчики — назначение файла, переносимого в Excel, а не архива переписки.
 */

type Ctx = { params: Promise<{ collection: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const denied = guardApi(req, "manager");
  if (denied) return denied;
  try {
    const { collection } = await ctx.params;
    if (!EXPORT_COLLECTIONS.includes(collection as ExportCollection)) {
      throw new ApiError("not_found", `Неизвестная выгрузка: ${collection}. Доступны: ${EXPORT_COLLECTIONS.join(", ")}`);
    }
    const slug = collection as ExportCollection;
    const format = new URL(req.url).searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
    const store = getServerStore();
    const table =
      slug === "leads"
        ? leadsRows(await store.api.leads.list())
        : slug === "crm"
          ? crmRows(await store.api.leads.list())
          : slug === "tasks"
            ? tasksRows(await store.api.tasks.list())
            : dialogsRows(await store.api.conversations.list(), await store.api.agents.list());
    const title = EXPORT_TITLES[slug];
    if (format === "xlsx") {
      const buf = buildXlsx(table.sheet, [table.header, ...table.rows]);
      return new Response(new Uint8Array(buf), {
        headers: {
          "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "content-disposition": `attachment; filename="aiws-${slug}.xlsx"`
        }
      });
    }
    return new Response(buildCsv(table.header, table.rows), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="aiws-${slug}.csv"`
      }
    });
  } catch (e) {
    return errorResponse(e);
  }
}
