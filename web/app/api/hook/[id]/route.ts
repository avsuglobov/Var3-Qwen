import { emitEvent } from "@/lib/server/events/bus";
import { hookById, hookPayloadFields, hookSecretMatches, MAX_HOOK_BODY_BYTES, touchHook } from "@/lib/server/hooks";
import { resolveRouting } from "@/lib/server/routing";
import { getServerStore } from "@/lib/server/store";
import { publicRouteTenantIdentity } from "@/lib/server/workspaces";
import { assertTenantSideEffectAllowed } from "@/lib/server/tenant-side-effect-fence";
import { runWithWorkspace } from "@/lib/server/workspaces/context";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Публичный приём вебхуков (этап 34): POST /api/hook/<id> — endpoint сторонней системы.
 * Защита — секрет в заголовке X-Webhook-Secret (или Authorization: Bearer whk_…); полный
 * секрет показывается один раз при создании вебхука. Ответы честные: 404 неизвестный id,
 * 409 вебхук выключен, 401 неверный/отсутствующий секрет (секрет сравнивается timingSafe),
 * 400 не-JSON тело, 413 тело больше 256 КБ. Успех публикует hook.received в шину этапа 23:
 * колокольчик + правила автоматизаций этапа 27 (поля условий hook, bodyJson, name, from…).
 * Блокировки и повторные попытки — на стороне отправителя; идемпотентность — по телу.
 * Промпт 1.1: workspace вебхука разрешается по отображению hook-id → workspaceId, записанному
 * при создании (lib/server/workspaces, registerPublicRoute); вся обработка (секрет, шина событий
 * того арендатора) выполняется в контексте этого workspace.
 * Волна 1 (Шаг 2): вебхук маршрутизируется на AI-сотрудника (правило hookId + ключевые слова в
 * JSON-теле → фолбэк); назначение уходит в payload события (routedAgentId) для createLead.
 */
export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const { id } = await ctx.params;
  const identity = await publicRouteTenantIdentity("hook", id);
  if (!identity) return Response.json({ code: "not_found", message: "Вебхук не найден" }, { status: 404 });
  return runWithWorkspace(identity.workspaceId, () => handleHook(req, id), {
    userId: null, role: null, tenantId: identity.tenantId, actorType: "public_route_anonymous"
  });
}

async function handleHook(req: Request, id: string): Promise<Response> {
  try {
    await assertTenantSideEffectAllowed();
    const hook = hookById(id);
    if (!hook) {
      return Response.json({ code: "not_found", message: "Вебхук не найден" }, { status: 404 });
    }
    if (hook.enabled === false) {
      touchHook(id, 409, "Вебхук выключен");
      return Response.json({ code: "disabled", message: "Вебхук выключен в настройках" }, { status: 409 });
    }
    const header = (req.headers.get("x-webhook-secret") ?? "").trim();
    if (!header) {
      const auth = req.headers.get("authorization") ?? "";
      const m = /^Bearer\s+(\S+)$/i.exec(auth);
      const bearer = m ? m[1] : "";
      if (!bearer || !hookSecretMatches(bearer, hook.secret)) {
        touchHook(id, 401, "Неверный или отсутствующий секрет (X-Webhook-Secret)");
        return Response.json({ code: "unauthorized", message: "Неверный или отсутствующий секрет" }, { status: 401 });
      }
    } else if (!hookSecretMatches(header, hook.secret)) {
      touchHook(id, 401, "Неверный секрет (X-Webhook-Secret)");
      return Response.json({ code: "unauthorized", message: "Неверный секрет" }, { status: 401 });
    }

    const raw = await req.text();
    if (raw.length > MAX_HOOK_BODY_BYTES) {
      touchHook(id, 413, "Тело больше 256 КБ");
      return Response.json({ code: "too_large", message: "Тело больше 256 КБ" }, { status: 413 });
    }
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      touchHook(id, 400, "Тело не является корректным JSON");
      return Response.json({ code: "bad_json", message: "Тело не является корректным JSON" }, { status: 400 });
    }
    const obj = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : { value: body };

    const fields = hookPayloadFields(obj);
    // Волна 1 (Шаг 2): маршрутизация вебхука на AI-сотрудника — правило (id endpoint'а + ключевые
    // слова в JSON-теле) → фолбэк; назначение уходит в payload события (routedAgentId), откуда
    // его берёт действие createLead движка автоматизаций.
    let routedAgentId: string | undefined;
    try {
      const agents = await getServerStore().api.agents.list();
      routedAgentId = resolveRouting(
        { channel: "hook", text: typeof fields.bodyJson === "string" ? fields.bodyJson : raw.slice(0, 2000), meta: { hookId: id } },
        agents
      ).agentId;
    } catch {
      routedAgentId = undefined; // маршрут недоступен — payload без назначение, createLead возьмёт дефолт
    }
    await assertTenantSideEffectAllowed();
    await emitEvent("hook.received", {
      text: `Вебхук «${hook.name}» получен${typeof fields.from === "string" ? ` от ${String(fields.from).slice(0, 120)}` : ""}`,
      // routedAgentId после ...fields — тело вебхука не может подменить назначение маршрутизатора.
      payload: { hook: hook.name, ...fields, ...(routedAgentId ? { routedAgentId } : {}) }
    });
    touchHook(id, 200);
    return Response.json({ ok: true });
  } catch (e) {
    touchHook(id, 500, e instanceof Error ? e.message : "неизвестная ошибка");
    return Response.json({ code: "internal", message: "Внутренняя ошибка" }, { status: 500 });
  }
}
