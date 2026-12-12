import { parseAvitoPayload, handleAvitoMessage, avitoMessageSeen, avitoRememberMessage } from "@/lib/server/avito/handle";
import { avitoErrorText } from "@/lib/server/avito/api";
import { readAvitoBlock, writeAvitoBlock } from "@/lib/server/secrets";
import { DEFAULT_WORKSPACE_ID, runWithWorkspace } from "@/lib/server/workspaces/context";

type Ctx = { params: Promise<{ workspaceId: string }> };

/**
 * Входящий вебхук Avito Messenger API v3 (Волна 5, Шаг 21):
 * POST /api/webhooks/avito/<workspaceId> — URL подписывается через POST /messenger/v3/webhook
 * (кнопка «Проверить подключение и подписать вебхук» в карточке «Авито (Мессенджер)»).
 *
 * Протокол: payload.type === "message" — новое сообщение чата. Исходящие сообщения самого
 * продавца (author_id === userId блока) игнорируются, чтобы не зациклить бота. Идемпотентность
 * — синхронная, по payload.value.id (ID сообщения Авито; последние 200 в блоке avito) — ретрай
 * вебхука не создаёт дубль и не вызывает STT повторно. На любое событие отвечаем мгновенно
 * 200 OK { "ok": true } (Avito не ретраит), обработка — асинхронно в фоне: контекст объявления
 * (chats/{chat_id}) → image/voice → приём в диалоги + автолид + маршрутизация avito +
 * авто-ответ ИИ (auto/approve по правилу «Ответ клиенту»). Прочие типы payload — молча «ok».
 * workspaceId в пути задаёт контекст арендатора (runWithWorkspace) — изоляция: секреты,
 * диалоги и лиды строго этого workspace. Тело ≤ 512 КБ, не-JSON — 400. Avito Messenger v3
 * не подписывает вебхук секретом — защита строится на недоступности URL (не в реестре
 * публичных маршрутов) и дедупе; workspaceId — 64-символьный шаблон.
 */

const MAX_BODY_BYTES = 512 * 1024;

export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const { workspaceId } = await ctx.params;
  if (!/^(default|[A-Za-z0-9-]{1,64})$/.test(workspaceId)) {
    return Response.json({ ok: false, error: "Некорректный workspace в адресе вебхука" }, { status: 404 });
  }
  const run = (): Promise<Response> => handleAvitoWebhook(req);
  return workspaceId === DEFAULT_WORKSPACE_ID ? run() : runWithWorkspace(workspaceId, run);
}

async function handleAvitoWebhook(req: Request): Promise<Response> {
  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_BODY_BYTES) {
    return Response.json({ ok: false, error: "Тело больше 512 КБ" }, { status: 413 });
  }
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
  const block = readAvitoBlock();
  if (!block) {
    return Response.json({ ok: false, error: "Канал Авито не настроен в этом воркспейсе" }, { status: 404 });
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
