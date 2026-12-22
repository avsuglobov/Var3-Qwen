import { errorResponse, readJsonBody } from "@/lib/server/store";
import { guardTenantApi } from "@/lib/server/auth";
import { createHook, hooksSafeList, MAX_HOOKS } from "@/lib/server/hooks";
import { currentWorkspaceOrDefault, registerPublicRoute } from "@/lib/server/workspaces";
import { logAudit } from "@/lib/server/audit-log";

/**
 * Управление входящими вебхуками (этап 34): GET — список без секретов (маска), POST —
 * создание (полный секрет в ответе один раз). Изменения требуют сессии менеджера или
 * администратора (прецедент API-ключей этапа 28); приём запросов — отдельный публичный
 * маршрут /api/hook/[id] с секретом в заголовке.
 */

/** GET /api/hooks — список вебхуков (секреты масками). */
export async function GET(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    return Response.json({ hooks: hooksSafeList() });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/hooks — создать вебхук; в ответе — полный секрет (показывается один раз). */
export async function POST(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "manager");
  if (denied) return denied;
  try {
    const body = await (await readJsonBody(req)) as { name?: unknown };
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 120) {
      return Response.json({ code: "bad_request", message: "Укажите название (1–120 знаков)" }, { status: 400 });
    }
    try {
      const hook = createHook(name);
      // Промпт 1.1: webhook привязывается к активному workspace — публичный /api/hook/<id>
      // разрешит арендатора по этому отображению и обработает событие в его данных.
      await registerPublicRoute("hook", hook.id, currentWorkspaceOrDefault());
      // Волна 3 (Шаг 10): создание вебхука — событие аудита; секрет вебхука в журнал не пишется.
      logAudit({ action: "webhook.create", targetType: "webhook", targetId: hook.id, summary: `Создан вебхук «${hook.name}»`, req });
      return Response.json(hook, { status: 201 });
    } catch (e) {
      const message = e instanceof Error ? e.message : "неизвестная ошибка";
      if (message.includes("нельзя")) {
        return Response.json({ code: "limit_reached", message: `Больше ${MAX_HOOKS} вебхуков создать нельзя` }, { status: 409 });
      }
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
