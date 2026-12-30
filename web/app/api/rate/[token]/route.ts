import { limit } from "@/lib/rate-limit";
import { ApiError } from "@/lib/api/types";
import { publicRouteTenantIdentity } from "@/lib/server/workspaces";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { errorResponse, readJsonBody } from "@/lib/server/store";
import { ipOf } from "@/lib/server/auth";
import { csatRequestByToken, submitCsatRating } from "@/lib/server/csat";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";

type Ctx = { params: Promise<{ token: string }> };

/**
 * Публичный API короткой ссылки оценки /rate/<token> (Волна 3, Шаг 9). GET — состояние
 * страницы (контакт, сотрудник, уже оценено?); POST { score, comment? } — оценка 1..5
 * (👍 = 5, 👎 = 1 из inline-кнопок Telegram приходит параметром ?score=). Workspace
 * разрешается по реестру публичных маршрутов (kind "rate") — изоляция воркспейсов;
 * повторная оценка по той же ссылке — честный 409, подбор токенов ограничен лимитом по IP.
 */
export async function GET(req: Request, ctx: Ctx): Promise<Response> {
  const { token } = await ctx.params;
  const identity = await publicRouteTenantIdentity("rate", token);
  if (!identity) return Response.json({ code: "not_found", message: "Ссылка оценки не найдена" }, { status: 404 });
  return runWithWorkspace(identity.workspaceId, () => handleGet(token), { userId: null, role: null, tenantId: identity.tenantId, actorType: "public_route_anonymous" });
}

export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const { token } = await ctx.params;
  const identity = await publicRouteTenantIdentity("rate", token);
  if (!identity) return Response.json({ code: "not_found", message: "Ссылка оценки не найдена" }, { status: 404 });
  return runWithWorkspace(identity.workspaceId, () => handlePost(req, token), { userId: null, role: null, tenantId: identity.tenantId, actorType: "public_route_anonymous" });
}

function rateErrorResponse(e: unknown): Response {
  if (e instanceof ApiError && e.code === "not_found") return Response.json({ code: "not_found", message: e.message }, { status: 404 });
  if (e instanceof ApiError && e.code === "duplicate") return Response.json({ code: "duplicate", message: e.message }, { status: 409 });
  return errorResponse(e);
}

async function handleGet(token: string): Promise<Response> {
  try {
    const request = csatRequestByToken(token);
    if (!request) throw new ApiError("not_found", "Ссылка оценки не найдена или устарела");
    // Минимум данных: контакт и имя сотрудника — без содержимого переписки и без секретов.
    return Response.json(
      {
        contactName: request.contactName,
        agentName: request.agentName ?? null,
        channel: request.channel,
        score: request.score ?? null,
        comment: request.comment ?? null
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    return rateErrorResponse(e);
  }
}

async function handlePost(req: Request, token: string): Promise<Response> {
  try {
    const byIp = limit(`rate-ip:${token}:${ipOf(req)}`, 10, 60_000);
    if (!byIp.ok) {
      return Response.json({ code: "rate_limit", message: "Слишком много попыток — подождите минуту" }, { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil(byIp.retryAfterMs / 1000))) } });
    }
    const body = (await readJsonBody(req)) as { score?: unknown; comment?: unknown };
    const score = typeof body.score === "number" && Number.isInteger(body.score) && body.score >= 1 && body.score <= 5 ? body.score : null;
    if (score === null) throw new ApiError("validation", "Оценка — целое число от 1 до 5");
    const comment = typeof body.comment === "string" ? body.comment : undefined;
    await assertTenantSideEffectAllowed();
    await submitCsatRating(token, score, comment);
    return Response.json({ ok: true });
  } catch (e) {
    return rateErrorResponse(e);
  }
}
