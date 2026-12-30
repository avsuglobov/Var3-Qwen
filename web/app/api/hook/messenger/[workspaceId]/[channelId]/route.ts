import { parseMessengerUpdates, handleMessengerUpdates, messengerChannelById, messengerSecretMatches } from "@/lib/server/messenger";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { resolveMappedTenantIdentity } from "@/lib/server/workspaces";
import { errorResponse } from "@/lib/server/store";

type Ctx = { params: Promise<{ workspaceId: string; channelId: string }> };

/**
 * Входящий вебхук агрегатора мессенджеров (Волна 2, Шаг 6):
 * POST /api/hook/messenger/<workspaceId>/<channelId> — адрес настраивается в кабинете
 * агрегатора (Wazzup24 / Green-API / Salebot). Защита — секрет канала в заголовке
 * X-Messenger-Secret или параметре ?secret= (timing-safe сравнение); 401 без/с неверным
 * секретом, 404 канал/workspace неизвестны, 409 канал выключен, 400 не-JSON, 413 тело
 * больше 512 КБ. workspaceId в пути задаёт контекст арендатора напрямую (обработка в
 * runWithWorkspace) — изоляция данных: диалоги, лиды и секреты читаются строго этого
 * workspace. Дедуп по message-id агрегатора, нормализация формата провайдера и приём
 * сообщения — lib/server/messenger.ts (диалог CONVERSATIONS + автолид + resolveRouting).
 */

const MAX_BODY_BYTES = 512 * 1024;

export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const { workspaceId, channelId } = await ctx.params;
  if (!/^(default|[A-Za-z0-9-]{1,64})$/.test(workspaceId)) {
    return Response.json({ code: "not_found", message: "Некорректный workspace в адресе вебхука" }, { status: 404 });
  }
  const identity = await resolveMappedTenantIdentity(workspaceId);
  if (!identity) return Response.json({ code: "not_found", message: "Workspace не привязан к активной Tenant" }, { status: 404 });
  return runWithWorkspace(identity.workspaceId, () => handleMessengerWebhook(req, channelId), { userId: null, role: null, tenantId: identity.tenantId, actorType: "public_route_anonymous" });
}

async function handleMessengerWebhook(req: Request, channelId: string): Promise<Response> {
  try {
    const channel = messengerChannelById(channelId);
    if (channel.enabled === false) {
      return Response.json({ code: "disabled", message: "Канал мессенджера выключен в настройках" }, { status: 409 });
    }
    const url = new URL(req.url);
    const header = (req.headers.get("x-messenger-secret") ?? "").trim();
    const querySecret = (url.searchParams.get("secret") ?? "").trim();
    const provided = header || querySecret;
    if (!messengerSecretMatches(provided || null, channel.webhookSecret)) {
      return Response.json({ code: "unauthorized", message: "Неверный или отсутствующий секрет вебхука (X-Messenger-Secret)" }, { status: 401 });
    }
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) {
      return Response.json({ code: "too_large", message: "Тело больше 512 КБ" }, { status: 413 });
    }
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return Response.json({ code: "bad_json", message: "Тело не является корректным JSON" }, { status: 400 });
    }
    const updates = parseMessengerUpdates(channel.provider, payload);
    // Волна 5 (Шаг 18): аудио STT — скачивание и распознавание внутри handleMessengerUpdates
    // (глобальный fetch; юнит-тесты инъецируют fetchImpl напрямую в handleMessengerUpdates).
    const result = await handleMessengerUpdates(channel, updates);
    return Response.json({ ok: true, ...result });
  } catch (e) {
    // not_found канала — честный 404, прочее — внутренняя ошибка.
    if (e instanceof Error && e.message.includes("не найден")) {
      return Response.json({ code: "not_found", message: e.message.slice(0, 200) }, { status: 404 });
    }
    return errorResponse(e);
  }
}
