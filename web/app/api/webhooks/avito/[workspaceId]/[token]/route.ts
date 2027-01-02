import { parseAvitoPayload, handleAvitoMessage, avitoMessageSeen, avitoRememberMessage } from "@/lib/server/avito/handle";
import { avitoErrorText } from "@/lib/server/avito/api";
import { avitoTokenMatches, avitoTokenSegmentValid } from "@/lib/server/avito/webhook-token";
import { readAvitoBlock, writeAvitoBlock } from "@/lib/server/secrets";
import { runWithWorkspace } from "@/lib/server/workspaces/context";
import { resolveMappedTenantWorkspace } from "@/lib/server/workspaces";
import { readBoundedRequestText } from "@/lib/server/request-body";

type Ctx = { params: Promise<{ workspaceId: string; token: string }> };

/**
 * Входящий вебхук Avito Messenger API v3 с токеном (этап 2, §5 задания):
 * POST /api/webhooks/avito/<workspaceId>/<token> — URL подписывается через
 * POST /messenger/v3/webhook (кнопка «Проверить подключение и подписать вебхук»
 * в карточке «Авито (Мессенджер)»; URL с токеном показывает карточка).
 *
 * Авторизация: токен — обязательный сегмент URL (crypto randomBytes-24, hex-48, 192 бита
 * энтропии), сверка timing-safe; блок без токена (не мигрировал) — 404, неверный токен —
 * 404 без деталей (не раскрывает, что именно не совпало). workspaceId в пути задаёт
 * контекст арендатора (runWithWorkspace) — токен другого воркспейса чужие данные не
 * открывает: блок читается в контексте этого workspace.
 *
 * Протокол: payload.type === "message" — новое сообщение чата. Исходящие сообщения самого
 * продавца (author_id === userId блока) игнорируются, чтобы не зациклить бота. Идемпотентность
 * — синхронная, по payload.value.id (ID сообщения Авито; последние 200 в блоке avito) — ретрай
 * вебхука не создаёт дубль и не вызывает STT повторно. На любое событие отвечаем мгновенно
 * 200 OK { "ok": true } (Avito не ретраит), обработка — асинхронно в фоне: контекст объявления
 * (chats/{chat_id}) → image/voice → приём в диалоги + автолид + маршрутизация avito +
 * авто-ответ ИИ (auto/approve по правилу «Ответ клиенту»). Прочие типы payload — молча «ok».
 * Тело ≤ 512 КБ, не-JSON — 400. Avito Messenger v3 не подписывает вебхук секретом и не
 * присылает timestamp — защита от подделки строится на токене в URL (192 бита), защита от
 * повторов — на дедупе по ID сообщения и rate limit middleware; честное ограничение
 * возможностей провайдера задокументировано в DEPLOY.md/CHANGELOG.
 */

const MAX_BODY_BYTES = 512 * 1024;

export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const { workspaceId, token } = await ctx.params;
  if (!/^(default|[A-Za-z0-9-]{1,64})$/.test(workspaceId)) {
    return Response.json({ ok: false, error: "Некорректный workspace в адресе вебхука" }, { status: 404 });
  }
  if (!avitoTokenSegmentValid(token)) {
    // Сегмент не похож на токен — 404 без деталей (как для несуществующего маршрута).
    return Response.json({ ok: false, error: "Вебхук не найден — переподпишите URL в карточке «Авито»" }, { status: 404 });
  }
  const mappedWorkspaceId = await resolveMappedTenantWorkspace(workspaceId);
  if (!mappedWorkspaceId) return Response.json({ ok: false, error: "Вебхук не найден" }, { status: 404 });
  return runWithWorkspace(mappedWorkspaceId, () => handleAvitoWebhook(req, token));
}

async function handleAvitoWebhook(req: Request, token: string): Promise<Response> {
  const block = readAvitoBlock();
  // Блок без токена (установка ещё не мигрировала) или не настроен — 404: токен не с чем сверять.
  if (!block || !avitoTokenSegmentValid(block.webhookToken)) {
    return Response.json({ ok: false, error: "Вебхук не найден — переподпишите URL в карточке «Авито»" }, { status: 404 });
  }
  if (!avitoTokenMatches(token, block.webhookToken)) {
    // Чужой/подобранный токен — та же честная 404, без раскрытия причины.
    return Response.json({ ok: false, error: "Вебхук не найден — переподпишите URL в карточке «Авито»" }, { status: 404 });
  }
  const body = await readBoundedRequestText(req, MAX_BODY_BYTES);
  if (!body.ok) {
    return Response.json(
      { ok: false, error: body.reason === "too_large" ? "Тело больше 512 КБ" : "Тело не является корректным UTF-8" },
      { status: body.reason === "too_large" ? 413 : 400 }
    );
  }
  const raw = body.text;
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "Тело не является корректным JSON" }, { status: 400 });
  }
  const event = parseAvitoPayload(payload);
  if (!event) {
    return Response.json({ ok: false, error: "Тело не является событием Avito Messenger" }, { status: 400 });
  }
  if (event.type !== "message" || !event.value?.id) {
    return Response.json({ ok: true }); // chat/прочие события не обрабатываются
  }
  // Идемпотентность синхронно (до ответа): ретрай Avito не ставит работу в очередь дважды.
  const messageId = String(event.value.id);
  if (avitoMessageSeen(block, messageId)) {
    return Response.json({ ok: true, duplicate: true });
  }
  writeAvitoBlock(avitoRememberMessage(block, messageId));
  // Мгновенный «ok» — Avito не ретраит; обработка в фоне (сбой логируется, не ломает ответ).
  void handleAvitoMessage(block, event)
    .then((outcome) => {
      console.log(`[avito-webhook] message ingested=${outcome.ingested !== null}${outcome.voiceText?.startsWith("🎤") ? " voice=stt" : ""}`);
    })
    .catch((e) => {
      console.warn(`[avito-webhook] обработка сообщения не выполнена: ${avitoErrorText(e)}`);
    });
  return Response.json({ ok: true });
}
