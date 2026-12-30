import { parseVkCallback, handleVkCallback, vkSecretMatches, vkEventSeen, vkRememberEvent, vkEventDedupKey } from "@/lib/server/vk/handle";
import { readVkBlock, writeVkBlock } from "@/lib/server/secrets";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { resolveMappedTenantIdentity } from "@/lib/server/workspaces";
import { vkErrorText } from "@/lib/server/vk/api";

type Ctx = { params: Promise<{ workspaceId: string }> };

/**
 * Входящий вебхук VK Callback API сообщества (Волна 5, Шаг 20):
 * POST /api/webhooks/vk/<workspaceId> — адрес настраивается в Callback API сообщества
 * (UI-карточка «ВКонтакте (Сообщество)» показывает URL для вставки).
 *
 * Протокол VK Callback API:
 *  — type "confirmation": VK при подключении ждёт строку подтверждения сервера — ответ
 *    plain text 200 OK со строкой из настроек воркспейса (vkBlock.confirmationCode);
 *  — type "message_new" / "message_event": мгновенный ответ строкой "ok" (200 OK), чтобы VK
 *    не слал повторные ретраи; обработка идёт асинхронно в фоне (fire-and-forget): дедуп по
 *    «group_id:event_id» в блоке vk (последние 200) — ретрай не создаёт дубль и не вызывает
 *    STT повторно; message_new → диалоги + автолид + маршрутизация + авто-ответ ИИ
 *    (auto/approve по правилу «Ответ клиенту»), message_event → оценка CSAT inline-клавиатуры.
 *  — прочие типы событий — молча "ok".
 * Защита: секретный ключ Callback API (поле secret тела) — timing-safe сравнение с
 * secretKey воркспейса; 401 без/с неверным секретом. workspaceId в пути задаёт контекст
 * арендатора напрямую (runWithWorkspace) — изоляция: секреты, диалоги и лиды строго
 * этого workspace. Тело ≤ 512 КБ, не-JSON — 400.
 */

const MAX_BODY_BYTES = 512 * 1024;

export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const { workspaceId } = await ctx.params;
  if (!/^(default|[A-Za-z0-9-]{1,64})$/.test(workspaceId)) {
    return new Response("not found", { status: 404 });
  }
  const identity = await resolveMappedTenantIdentity(workspaceId);
  if (!identity) return new Response("not found", { status: 404 });
  return runWithWorkspace(identity.workspaceId, () => handleVkWebhook(req), { userId: null, role: null, tenantId: identity.tenantId, actorType: "public_route_anonymous" });
}

async function handleVkWebhook(req: Request): Promise<Response> {
  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_BODY_BYTES) {
    return Response.json({ code: "too_large", message: "Тело больше 512 КБ" }, { status: 413 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return Response.json({ code: "bad_json", message: "Тело не является корректным JSON" }, { status: 400 });
  }
  const callback = parseVkCallback(payload);
  if (!callback) {
    return Response.json({ code: "bad_json", message: "Тело не является событием VK Callback API" }, { status: 400 });
  }
  const block = readVkBlock();
  if (!block) {
    return Response.json({ code: "not_found", message: "Канал ВКонтакте не настроен в этом воркспейсе" }, { status: 404 });
  }
  // Событие confirmation приходит до включения секретного ключа (VK шлёт его при подключении
  // и после его включения тоже с секретом в теле) — секрет проверяется, только если он передан.
  if (callback.type === "confirmation") {
    if (callback.secret !== undefined && !vkSecretMatches(callback.secret, block.secretKey)) {
      return Response.json({ code: "unauthorized", message: "Неверный секретный ключ Callback API" }, { status: 401 });
    }
    // Строка подтверждения — ровно эта строка, plain text (VK сверяет посимвольно).
    return new Response(block.confirmationCode, { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  // Остальные события: секрет обязателен (VK шлёт secret в теле при включённом ключе).
  if (!vkSecretMatches(callback.secret ?? null, block.secretKey)) {
    return Response.json({ code: "unauthorized", message: "Неверный или отсутствующий секретный ключ Callback API (поле secret)" }, { status: 401 });
  }
  if (callback.type !== "message_new" && callback.type !== "message_event") {
    return new Response("ok", { status: 200 }); // wall_post и прочие события не обрабатываются
  }
  // Дедуп по «group_id:event_id» синхронно (до ответа): ретрай VK не ставит работу в очередь дважды.
  const dedupKey = vkEventDedupKey(callback);
  if (vkEventSeen(block, dedupKey)) {
    return new Response("ok", { status: 200 });
  }
  writeVkBlock(vkRememberEvent(block, dedupKey));
  // Мгновенный "ok" — VK не ретраит; обработка в фоне (сбой логируется, не ломает ответ).
  void handleVkCallback(callback)
    .then((outcome) => {
      console.log(`[vk-webhook] type=${callback.type} ingested=${outcome.ingested !== null}${outcome.csatScore ? ` csat=${outcome.csatScore}` : ""}`);
    })
    .catch((e) => {
      console.warn(`[vk-webhook] обработка события не выполнена: ${vkErrorText(e)}`);
    });
  return new Response("ok", { status: 200 });
}
