import { limit } from "@/lib/rate-limit";
import { ApiError } from "@/lib/api/types";
import { publicRouteTenantIdentity } from "@/lib/server/workspaces";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
import { ipOf } from "@/lib/server/auth";
import { WIDGET_SESSION_RE, widgetBlockByToken } from "@/lib/server/widget";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";
import { csatRequestForConversation, submitCsatRating } from "@/lib/server/csat";

type Ctx = { params: Promise<{ token: string }> };

/**
 * Публичный API оценки качества из веб-виджета (Волна 3, Шаг 9): POST { sessionId, score,
 * comment? } — интерактивный блок звёзд в чате виджета отправляет оценку закрытого диалога.
 * Заявка должна существовать (создаётся при закрытии диалога — статус «Обработано»), оценка
 * ставится один раз (повтор — честный 409). Лимит по IP: защита от подбора сессий.
 */
export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const { token } = await ctx.params;
  const identity = await publicRouteTenantIdentity("widget", token);
  if (!identity) return Response.json({ code: "not_found", message: "Виджет не найден" }, { status: 404 });
  return runWithWorkspace(identity.workspaceId, () => handlePost(req, token), {
    userId: null, role: null, tenantId: identity.tenantId, actorType: "public_widget_anonymous"
  });
}

async function handlePost(req: Request, token: string): Promise<Response> {
  try {
    widgetBlockByToken(token);
    const byIp = limit(`widget-rate-ip:${token}:${ipOf(req)}`, 10, 60_000);
    if (!byIp.ok) {
      return Response.json({ code: "rate_limit", message: "Слишком много попыток — подождите минуту" }, { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil(byIp.retryAfterMs / 1000))) } });
    }
    const body = (await readJsonBody(req)) as { sessionId?: unknown; score?: unknown; comment?: unknown };
    const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
    if (!WIDGET_SESSION_RE.test(sessionId)) throw new ApiError("validation", "Некорректная сессия посетителя");
    const score = typeof body.score === "number" && Number.isInteger(body.score) && body.score >= 1 && body.score <= 5 ? body.score : null;
    if (score === null) throw new ApiError("validation", "Оценка — целое число от 1 до 5");
    const comment = typeof body.comment === "string" ? body.comment : undefined;
    const list = await getServerStore().api.conversations.list();
    const conversation = list.find((c) => c.channel === "site" && (c.externalId ?? "") === sessionId);
    if (!conversation) throw new ApiError("not_found", "Диалог этой сессии не найден");
    const request = csatRequestForConversation(conversation.id);
    if (!request) throw new ApiError("not_found", "Оценка ещё не запрошена — блок появится после закрытия диалога");
    await assertTenantSideEffectAllowed();
    await submitCsatRating(request.token, score, comment);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
