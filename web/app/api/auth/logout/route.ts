import { clearCookieHeaders, dropSession, sessionContextOf } from "@/lib/server/auth";
import { logAudit } from "@/lib/server/audit-log";

/**
 * POST /api/auth/logout — завершает текущую сессию (токен удаляется из secrets.json),
 * кука сбрасывается. Этап 2: выход фиксируется в журнале аудита (auth.logout) —
 * в записи только логин, токен сессии не логируется.
 */
export async function POST(req: Request) {
  const ctx = sessionContextOf(req);
  if (!ctx) {
    return Response.json({ message: "Требуется вход — сессия не найдена или истекла" }, { status: 401 });
  }
  dropSession(ctx.auth, ctx.session.token);
  logAudit({
    action: "auth.logout",
    targetType: "auth",
    targetId: ctx.user.id,
    summary: `Выход: логин «${ctx.user.login}»`,
    req
  });
  return Response.json({ ok: true }, { headers: clearCookieHeaders(req) });
}
