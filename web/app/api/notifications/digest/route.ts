import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse } from "@/lib/server/store";
import { sendDigest } from "@/lib/server/notify/digest";

/**
 * POST /api/notifications/digest — отправить SMTP-дайджест сейчас (Волна 4, Шаг 17, только
 * админ). Тело: { period: "daily" | "weekly" } (по умолчанию daily). Итог — честный
 * {ok, message}; отметка lastSentAt и lastResult ставится в sendDigest только при реальной
 * попытке доставки, расписание планировщика ручной прогон не сдвигает.
 */
export async function POST(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = (await req.json().catch(() => ({}))) as { period?: unknown };
    const period = body.period === "weekly" ? "weekly" : body.period === "daily" || body.period === undefined ? "daily" : null;
    if (!period) {
      return Response.json({ message: "Поле period должно быть daily или weekly" }, { status: 400 });
    }
    const result = await sendDigest(period);
    return Response.json(result, { status: result.ok ? 200 : 503 });
  } catch (e) {
    return errorResponse(e);
  }
}
