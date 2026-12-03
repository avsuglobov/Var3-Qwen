import fs from "node:fs";
import { guardApi } from "@/lib/server/auth";
import { createFullCopyForDownload } from "@/lib/server/backups";
import { errorResponse } from "@/lib/server/store";

/**
 * GET /api/backups/download (R5, пункт 1.5) — «Скачать полную копию» (только admin):
 * создаёт свежую копию (снимок данных = база для любого драйвера + зашифрованный
 * secrets.json одним JSON-файлом, права 0600) и отдаёт её как вложение для скачивания.
 * master.key в копию НЕ входит — храните его отдельно (AIWS_MASTER_KEY); физическая копия
 * БД (.sqlite) остаётся в .data/backups/ на сервере. Заголовок Cache-Control: no-store —
 * файл с секретами не должен кэшироваться.
 */
export async function GET(req: Request) {
  const denied = guardApi(req, "admin");
  if (denied) return denied;
  try {
    const copy = await createFullCopyForDownload();
    if (!copy) return Response.json({ message: "Снимок ещё не создан — копировать нечего" }, { status: 400 });
    const body = fs.readFileSync(copy.path);
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="aiws-full-copy-${Date.now()}.json"`,
        "Cache-Control": "no-store"
      }
    });
  } catch (e) {
    return errorResponse(e);
  }
}
