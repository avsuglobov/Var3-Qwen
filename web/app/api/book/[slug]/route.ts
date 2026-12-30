import { limit } from "@/lib/rate-limit";
import { ipOf } from "@/lib/server/auth";
import { BOOKING_DAYS_AHEAD, bookingDates, executeBooking, freeSlotsForDate } from "@/lib/server/booking";
import { getServerStore, errorResponse, readJsonBody } from "@/lib/server/store";
import { resolveMappedTenantIdentity, workspaceBySlug } from "@/lib/server/workspaces";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";

type Ctx = { params: Promise<{ slug: string }> };

/**
 * Публичный API онлайн-записи (Волна 2, Шаг 7):
 *  — GET  /api/book/<workspaceSlug> — свободные окна «Календаря» воркспейса на 14 дней
 *    (занятые события вычтены, прошедшее время сегодня недоступно);
 *  — POST /api/book/<workspaceSlug> — { date, time, name, contact }: бронь = событие календаря
 *    + лид CRM. Лимит частоты по IP (скользящее окно минуты), workspace разрешается по slug
 *    только при approved Tenant mapping и активном Tenant; shared default отклоняется.
 */

/** Slug не найден в реестре (и не «default») — честный 404. */
function slugNotFound(): Response {
  return Response.json({ code: "not_found", message: "Страница записи с таким адресом не найдена" }, { status: 404 });
}

export async function GET(req: Request, ctx: Ctx): Promise<Response> {
  const { slug } = await ctx.params;
  const quota = limit(`book-slots:${ipOf(req)}`, 30, 60_000);
  if (!quota.ok) {
    return Response.json({ code: "rate_limit", message: "Слишком много запросов — повторите позже" }, { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil(quota.retryAfterMs / 1000))) } });
  }
  const workspace = await workspaceBySlug(slug);
  if (!workspace || slug === "default") return slugNotFound();
  const identity = await resolveMappedTenantIdentity(workspace.id);
  if (!identity) return slugNotFound();
  const run = async (): Promise<Response> => {
    const events = await getServerStore().api.calendarEvents.list();
    const dates = bookingDates(new Date(), BOOKING_DAYS_AHEAD).map((date) => ({ date, slots: freeSlotsForDate(date, events) }));
    return Response.json({ workspace: workspace?.name ?? null, days: BOOKING_DAYS_AHEAD, dates }, { headers: { "Cache-Control": "no-store" } });
  };
  return runWithWorkspace(identity.workspaceId, run, { userId: null, role: null, tenantId: identity.tenantId, actorType: "public_route_anonymous" });
}

export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const { slug } = await ctx.params;
  const quota = limit(`book-post:${ipOf(req)}`, 20, 60_000);
  if (!quota.ok) {
    return Response.json({ code: "rate_limit", message: "Слишком много заявок — повторите позже" }, { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil(quota.retryAfterMs / 1000))) } });
  }
  const workspace = await workspaceBySlug(slug);
  if (!workspace || slug === "default") return slugNotFound();
  const identity = await resolveMappedTenantIdentity(workspace.id);
  if (!identity) return slugNotFound();
  const run = async (): Promise<Response> => {
    try {
      const body = (await readJsonBody(req)) as { date?: unknown; time?: unknown; name?: unknown; contact?: unknown };
      await assertTenantSideEffectAllowed();
      const result = await executeBooking({
        date: typeof body.date === "string" ? body.date : "",
        time: typeof body.time === "string" ? body.time : "",
        name: typeof body.name === "string" ? body.name : "",
        contact: typeof body.contact === "string" ? body.contact : ""
      });
      return Response.json({ ok: true, date: result.event.date, time: result.event.time, leadId: result.leadId, leadCreated: result.leadCreated });
    } catch (e) {
      return errorResponse(e);
    }
  };
  return runWithWorkspace(identity.workspaceId, run, { userId: null, role: null, tenantId: identity.tenantId, actorType: "public_route_anonymous" });
}
