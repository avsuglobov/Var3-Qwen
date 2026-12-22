import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
import { readTelegramBlock } from "@/lib/server/secrets";
import { tgSendOutbound } from "@/lib/server/telegram/channel";

/**
 * Ответ на сообщение из карточки (этап 22): POST /api/telegram/[id]/reply { text } —
 * отправка через бота, на который пришло сообщение (sendMessage в chat отправителя).
 * manager и выше. Лимиты исходящих (60/час на бота, 1 сообщение / 3 с на чат) проверяются
 * честно — превышение возвращает ошибку, sendMessage не вызывается. Сообщение-источник
 * переводится в статус «В работе», если было «Новое».
 * Волна 4 (Шаг 14): { approve: true } — одобрение черновика авто-ответа ИИ (правило
 * «Ответ клиенту» в режиме approve): текст берётся из aiDraft записи, отправляется клиенту
 * через Bot API, черновик снимается; черновика нет — честная validation-ошибка.
 */

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const body = (await readJsonBody(req)) as { text?: unknown; approve?: unknown };
    const store = getServerStore().api;
    const msg = await store.tgMessages.get(id);
    if (!msg) throw new ApiError("not_found", `Сообщение ${id} не найдено`);
    const block = readTelegramBlock();
    const bot = block?.bots.find((b) => b.id === msg.botId);
    if (!bot) throw new ApiError("unavailable", `Бот для сообщения ${id} не найден — проверьте блок telegram в secrets.json`);
    if (body.approve === true) {
      // Одобрение черновика ИИ: текст — из aiDraft, черновик снимается после успешной отправки.
      if (!msg.aiDraft?.trim()) throw new ApiError("validation", "Черновик ответа ИИ у сообщения не найден — одобрять нечего");
      await tgSendOutbound(bot, msg.chatId, msg.aiDraft.trim());
      await store.tgMessages.update(id, { aiDraft: null, ...(msg.status === "Новое" ? { status: "В работе" } : {}) });
      return Response.json({ ok: true, to: msg.chatId, sent: "draft-approved" });
    }
    if (typeof body.text !== "string" || body.text.trim().length === 0 || body.text.length > 4096) {
      throw new ApiError("validation", "Текст ответа обязателен — до 4096 знаков (лимит Telegram)");
    }
    await tgSendOutbound(bot, msg.chatId, body.text.trim());
    if (msg.status === "Новое") await store.tgMessages.update(id, { status: "В работе" });
    return Response.json({ ok: true, to: msg.chatId });
  } catch (e) {
    return errorResponse(e);
  }
}
