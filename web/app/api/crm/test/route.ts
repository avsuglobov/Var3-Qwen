import { guardTenantApi } from "@/lib/server/auth";
import { readCrmConfig } from "@/lib/crm";
import { errorResponse } from "@/lib/server/store";
import { checkCrmConnection } from "@/lib/crm";

/**
 * POST /api/crm/test (Волна 5, Шаг 19, только admin) — «Проверить подключение» CRM-карточки:
 * Bitrix24 — GET rest/profile вебхука (имя пользователя), amoCRM — GET /api/v4/accounts/current
 * (имя аккаунта) с долгосрочным токеном или токеном OAuth-интеграции. Таймаут запроса — 8 с;
 * результат — честный ok/detail, ошибка сохраняется в статусе воркспейса (crm-status).
 */
export async function POST(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const config = readCrmConfig();
    if (!config) return Response.json({ ok: false, detail: "CRM не настроена — сохраните провайдера и ключи" }, { status: 400 });
    const result = await checkCrmConnection(config);
    return Response.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
