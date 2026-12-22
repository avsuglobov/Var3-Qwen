import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import { guardTenantApi, apiContextOf } from "@/lib/server/auth";
import { errorResponse, readJsonBody, getServerStore } from "@/lib/server/store";
import { readAuthBlock } from "@/lib/server/secrets";
import { emitEvent } from "@/lib/server/events/bus";
import { logAudit } from "@/lib/server/audit-log";
import { parseMentions } from "@/lib/server/notes";
import type { Conversation } from "@/lib/schemas";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/conversations/[id]/notes — внутренняя заметка команды к диалогу (Волна 4, Шаг 17).
 * Заметка видна только сотрудникам (клиенту не отправляется) и хранится в записи диалога
 * (conversation.notes). Текст ≤2000 знаков; @упоминания коллег разбираются по логинам
 * учётных записей воркспейса — каждому упомянутому уходит адресное уведомление в
 * колокольчик (member.mentioned, users — id пользователей; роли видимость не расширяют).
 * Честный ответ: { note, mentioned, skipped } — skipped это логины, которых нет среди
 * учётных записей (опечатки не дают ложного «уведомлён»). Доступно менеджеру и админу.
 */

export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const denied = await guardTenantApi(req, "manager");
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const conversation = (await getServerStore().api.conversations.get(id)) as Conversation | undefined;
    if (!conversation) throw new ApiError("not_found", "Диалог не найден");
    const body = (await readJsonBody(req)) as { text?: unknown };
    if (typeof body.text !== "string" || !body.text.trim()) {
      throw new ApiError("validation", "Текст заметки обязателен");
    }
    const author = apiContextOf(req);
    const users = readAuthBlock()?.users ?? [];
    const mentions = parseMentions(body.text);
    // Логины сопоставляются без учёта регистра; неизвестные — в skipped (честно, без «уведомлён»)
    const mentioned = users.filter((u) => mentions.includes(u.login.toLowerCase()));
    const skipped = mentions.filter((m) => !mentioned.some((u) => u.login.toLowerCase() === m));

    const note = {
      id: `cn-${randomUUID().replaceAll("-", "").slice(0, 16)}`,
      text: body.text.trim().slice(0, 2000),
      authorLogin: author ? users.find((u) => u.id === author.userId)?.login ?? `id ${author.userId}` : "Система",
      at: Date.now(),
      mentions: mentioned.map((u) => u.login)
    };
    await getServerStore().api.conversations.update(id, { notes: [...(conversation.notes ?? []), note].slice(-100) });

    if (mentioned.length > 0) {
      void emitEvent("member.mentioned", {
        text: `${note.authorLogin} упомянул вас в заметке к диалогу «${conversation.contactName.slice(0, 100)}»: ${note.text.slice(0, 160)}`,
        users: mentioned.map((u) => u.id)
      });
    }
    logAudit({
      action: "conversation.note",
      targetType: "conversation",
      targetId: conversation.id,
      summary: `Внутренняя заметка к диалогу «${conversation.contactName.slice(0, 100)}» (упоминания: ${mentioned.map((u) => u.login).join(", ") || "нет"})`,
      req
    });
    return Response.json({ ok: true, note, mentioned: note.mentions, skipped }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
