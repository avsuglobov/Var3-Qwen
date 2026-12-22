import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, readJsonBody, getServerStore } from "@/lib/server/store";
import { publicOriginOf, resendConversationCsatRequest, resendTelegramCsatRequest } from "@/lib/server/csat";
import type { Conversation, TgMessage } from "@/lib/schemas";

/**
 * POST /api/csat/resend — повторный запрос оценки закрытого диалога (Волна 4, Шаг 17).
 * Тело: { source: "chat", conversationId } для диалога «Диалогов» (виджет/мессенджеры) или
 * { source: "telegram", tgMessageId } для Telegram-сообщения. Честные ошибки: оценка уже
 * принята — 409; кулдаун (не чаще раза в час) — 429; заявки нет (telegram) — 404.
 * Доступно менеджеру и админу (role viewer — 403/запрет записи по умолчанию).
 */
export async function POST(req: Request): Promise<Response> {
  const denied = await guardTenantApi(req, "manager");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { source?: unknown; conversationId?: unknown; tgMessageId?: unknown };
    if (body.source === "chat") {
      if (typeof body.conversationId !== "string" || !body.conversationId) {
        throw new ApiError("validation", "Поле conversationId обязательно для source=chat");
      }
      const conversation = (await getServerStore().api.conversations.get(body.conversationId)) as Conversation | undefined;
      if (!conversation) throw new ApiError("not_found", "Диалог не найден");
      const result = await resendConversationCsatRequest(conversation, publicOriginOf(req));
      return Response.json(result);
    }
    if (body.source === "telegram") {
      if (typeof body.tgMessageId !== "string" || !body.tgMessageId) {
        throw new ApiError("validation", "Поле tgMessageId обязательно для source=telegram");
      }
      const tg = (await getServerStore().api.tgMessages.get(body.tgMessageId)) as TgMessage | undefined;
      if (!tg) throw new ApiError("not_found", "Сообщение Telegram не найдено");
      const result = await resendTelegramCsatRequest(body.tgMessageId);
      return Response.json(result);
    }
    throw new ApiError("validation", "Поле source должно быть «chat» или «telegram»");
  } catch (e) {
    return errorResponse(e);
  }
}
