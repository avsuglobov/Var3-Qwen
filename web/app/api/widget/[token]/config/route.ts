import { publicRouteTenantIdentity } from "@/lib/server/workspaces";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { widgetBlockByToken } from "@/lib/server/widget";

type Ctx = { params: Promise<{ token: string }> };

/**
 * Публичная конфигурация виджета для iframe-страницы /widget/<token> (Волна 2, Шаг 5):
 * только показываемые поля (заголовок, приветствие, акцент) — секретов в блоке нет,
 * но маршрут публичный и потому отдаёт ровно то, что рисует чат. Токен неизвестен —
 * честный 404, виджет выключен — 403 (widgetBlockByToken).
 */
export async function GET(req: Request, ctx: Ctx): Promise<Response> {
  const { token } = await ctx.params;
  const identity = await publicRouteTenantIdentity("widget", token);
  const run = (): Response => {
    try {
      const block = widgetBlockByToken(token);
      return Response.json({ title: block.title, greeting: block.greeting, accent: block.accent ?? null }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      const code = e instanceof Error && e.message.includes("выключен") ? 403 : 404;
      const message = e instanceof Error ? e.message : "Виджет не найден";
      return Response.json({ code: code === 403 ? "disabled" : "not_found", message }, { status: code });
    }
  };
  if (!identity) return Response.json({ code: "not_found", message: "Виджет не найден" }, { status: 404 });
  return runWithWorkspace(identity.workspaceId, run, {
    userId: null, role: null, tenantId: identity.tenantId, actorType: "public_widget_anonymous"
  });
}
