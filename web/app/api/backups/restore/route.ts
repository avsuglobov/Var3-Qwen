import { ApiError } from "@/lib/api/types";
import { guardPlatformOperatorApi } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { restoreBackup } from "@/lib/server/backups";

/**
 * Восстановление системного снимка из копии (этап 29): POST {file} — db.json заменяется содержимым копии,
 * кеш store сбрасывается — следующее обращение к API читает восстановленные данные. Только admin.
 * secrets.json сознательно не трогается: текущая сессия и ключи интеграций остаются живыми;
 * резервная копия секретов лежит в файле копии для ручного восстановления при потере.
 */

/** POST /api/backups/restore {file} */
export async function POST(req: Request) {
  const denied = await guardPlatformOperatorApi(req);
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { file?: unknown };
    if (typeof body.file !== "string" || !body.file) throw new ApiError("validation", "Укажите имя файла копии");
    const ok = await restoreBackup(body.file);
    if (!ok) throw new ApiError("not_found", `Копия ${body.file} не найдена или повреждена`);
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof SyntaxError) {
      return Response.json({ code: "validation", message: "Файл копии повреждён" }, { status: 400 });
    }
    return errorResponse(e);
  }
}
