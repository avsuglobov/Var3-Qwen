import { errorResponse } from "@/lib/server/store";
import { guardTenantApi } from "@/lib/server/auth";
import { exportSnapshotWithPrefs } from "@/lib/server/prefs";

/**
 * GET /api/data/export — ЭКСПОРТ WORKSPACE (Промпт 1.1, Шаг 2/3): снимок в формате прототипа
 * (`version: 1` + коллекции + USER_PREFS) текстом JSON. Доступ — admin ТЕКУЩЕГО workspace
 * (guardTenantApi устанавливает контекст арендатора). По построению содержит только данные
 * текущего workspaceId: секреты (secrets.json, secrets-ws/*) живут вне снимка и в выгрузку
 * не попадают никогда, данные других компаний изолированы контекстом арендатора.
 * Cache-Control: no-store — выгрузка данных компании не должна кэшироваться.
 */
export async function GET(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const text = await exportSnapshotWithPrefs();
    return new Response(text, {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
    });
  } catch (e) {
    return errorResponse(e);
  }
}
