import { sessionContextOf, guardSessionApi, isSessionAlive } from "@/lib/server/auth";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { readAuthBlock, writeAuthBlock } from "@/lib/server/secrets";

/**
 * Управление сессиями (этап 29): GET — свои живые сессии (момент входа; текущая помечена);
 * DELETE — «выйти со всех устройств»: по умолчанию все свои, кроме текущей (чтобы не выкинуть
 * себя), {all:true} — включая текущую. Токены не показываются — только факт и время входа.
 */

/** GET /api/auth/sessions — список живых сессий текущего пользователя. */
export async function GET(req: Request) {
  const denied = await guardSessionApi(req);
  if (denied) return denied;
  try {
    const ctx = sessionContextOf(req);
    const auth = readAuthBlock();
    if (!ctx || !auth) return Response.json({ items: [], current: null });
    const now = Date.now();
    const items = auth.sessions
      .filter((s) => s.userId === ctx.user.id && isSessionAlive(s, now))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((s) => ({ createdAt: s.createdAt, current: s.token === ctx.session.token }));
    return Response.json({ items, current: ctx.session.createdAt });
  } catch (e) {
    return errorResponse(e);
  }
}

/** DELETE /api/auth/sessions {all?} — выйти со всех устройств (по умолчанию — кроме текущей). */
export async function DELETE(req: Request) {
  const denied = await guardSessionApi(req);
  if (denied) return denied;
  try {
    const ctx = sessionContextOf(req);
    if (!ctx) return Response.json({ message: "Сессия не найдена" }, { status: 401 });
    const body = (await readJsonBody(req).catch(() => ({}))) as { all?: unknown };
    const auth = readAuthBlock();
    if (!auth) return Response.json({ ok: true, killed: 0 });
    const keepCurrent = body.all !== true;
    let killed = 0;
    const sessions = auth.sessions.filter((s) => {
      const mine = s.userId === ctx.user.id;
      if (!mine) return true;
      if (keepCurrent && s.token === ctx.session.token) return true;
      killed += 1;
      return false;
    });
    writeAuthBlock({ ...auth, sessions });
    return Response.json({ ok: true, killed, loggedOut: body.all === true });
  } catch (e) {
    return errorResponse(e);
  }
}
