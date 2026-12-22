import { errorResponse, readJsonBody } from "@/lib/server/store";
import { guardTenantApi } from "@/lib/server/auth";
import { deleteHook, hookById, maskHookSecret, updateHook } from "@/lib/server/hooks";
import { logAudit } from "@/lib/server/audit-log";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH/DELETE /api/hooks/[id] (этап 34): переименование, тумблер «включён», удаление —
 * менеджер или администратор. GET отдаёт карточку с маской секрета (полный секрет показывается
 * один раз при создании и приложением не хранится в читаемом клиенту виде).
 */

/** GET /api/hooks/[id] — карточка с маской секрета. */
export async function GET(req: Request, ctx: Ctx): Promise<Response> {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const hook = hookById(id);
    if (!hook) return Response.json({ code: "not_found", message: "Вебхук не найден" }, { status: 404 });
    const { secret, ...rest } = hook;
    return Response.json({ ...rest, secretMasked: maskHookSecret(secret) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** PATCH /api/hooks/[id] — переименовать или включить/выключить. */
export async function PATCH(req: Request, ctx: Ctx): Promise<Response> {
  const denied = await guardTenantApi(req, "manager");
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const body = await (await readJsonBody(req)) as { name?: unknown; enabled?: unknown };
    const patch: { name?: string; enabled?: boolean } = {};
    if (body.name !== undefined) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 120) {
        return Response.json({ code: "bad_request", message: "Название — 1–120 знаков" }, { status: 400 });
      }
      patch.name = name;
    }
    if (body.enabled !== undefined) {
      if (typeof body.enabled !== "boolean") {
        return Response.json({ code: "bad_request", message: "enabled — булево поле" }, { status: 400 });
      }
      patch.enabled = body.enabled;
    }
    const next = updateHook(id, patch);
    if (!next) return Response.json({ code: "not_found", message: "Вебхук не найден" }, { status: 404 });
    // Волна 3 (Шаг 10): правка вебхука — событие аудита (секрет маскирован по определению PATCH).
    logAudit({ action: "webhook.update", targetType: "webhook", targetId: id, summary: `Вебхук «${next.name}» изменён${patch.enabled !== undefined ? ` (включён: ${patch.enabled})` : ""}`, req });
    const { secret, ...rest } = next;
    return Response.json({ ...rest, secretMasked: maskHookSecret(secret) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** DELETE /api/hooks/[id] — удалить вебхук. */
export async function DELETE(req: Request, ctx: Ctx): Promise<Response> {
  const denied = await guardTenantApi(req, "manager");
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const hook = hookById(id);
    if (!deleteHook(id)) return Response.json({ code: "not_found", message: "Вебхук не найден" }, { status: 404 });
    // Волна 3 (Шаг 10): удаление вебхука — событие аудита (имя берём до удаления).
    logAudit({ action: "webhook.delete", targetType: "webhook", targetId: id, summary: `Удалён вебхук «${hook?.name ?? id}»`, req });
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
