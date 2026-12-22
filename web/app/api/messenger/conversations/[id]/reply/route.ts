import { z } from "zod";
import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { sendMessengerMessage, messengerConversationOf, replyApprovalMode } from "@/lib/server/messenger";
import { vkConversationOf, vkSendMessage, vkErrorText } from "@/lib/server/vk/api";
import { avitoConversationOf, avitoSendMessage, avitoErrorText } from "@/lib/server/avito/api";
import { readVkBlock, writeVkBlock, readAvitoBlock, writeAvitoBlock } from "@/lib/server/secrets";
import { readMessengerBlock, writeMessengerBlock } from "@/lib/server/secrets";
import { getServerStore, errorResponse, readJsonBody } from "@/lib/server/store";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Исходящая отправка ответа из «Диалогов» в мессенджер (Волна 2, Шаг 6):
 * POST /api/messenger/conversations/<id>/reply.
 *  — { text, source: "human" } — ответ менеджера: дописывается в диалог и уходит провайдеру;
 *  — { text, source: "ai" } — авто-ответ ИИ: уходит сразу, только если у сотрудника правило
 *    «Ответ клиенту» в режиме auto (approvalRule; нет правила — дефолт approve); иначе реплика
 *    сохраняется черновиком «ожидает одобрения менеджера» и НЕ уходит;
 *  — { approve: true } — одобрение черновика: последняя реплика с пометкой «ожидает одобрения»
 *    отправляется провайдеру и получает пометку «Одобрено менеджером».
 * Диалог обязан быть привязан к каналу агрегатора (channel whatsapp/vk/max + externalId
 * «provider:channelId:chatKey»). Ошибка провайдера — честный 502 с причиной; сообщение
 * сохраняется с пометкой «Не доставлено», состояние канала (lastError/lastOkAt) обновляется.
 */

const bodySchema = z
  .object({
    text: z.string().max(4000).optional(),
    source: z.enum(["human", "ai"]).optional(),
    approve: z.boolean().optional()
  })
  .superRefine((v, ctx) => {
    if (!v.approve && !(v.text && v.source)) {
      ctx.addIssue({ code: "custom", message: "Нужен текст и источник ответа (source) либо approve: true для одобрения черновика" });
    }
  });

const DRAFT_NOTE = "Черновик ИИ — ожидает одобрения менеджера";
const AI_NOTE = "Ответ ИИ (правило «Ответ клиенту»: сам)";
const HUMAN_NOTE = "Отправлено менеджером";
const APPROVED_NOTE = "Одобрено менеджером — отправлено провайдеру";
const NOT_DELIVERED_PREFIX = "Не доставлено";

const nowTime = (): string => new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

export async function POST(req: Request, ctx: Ctx): Promise<Response> {
  const denied = await guardTenantApi(req, "manager");
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const body = bodySchema.safeParse(await readJsonBody(req));
    if (!body.success) {
      throw new ApiError("validation", `Некорректный ответ: ${body.error.issues[0]?.message ?? "проверьте поля"}`);
    }
    const store = getServerStore().api;
    const conversation = await store.conversations.get(id);
    if (!conversation) throw new ApiError("not_found", "Диалог не найден");
    const bound = messengerConversationOf(conversation);
    // Волна 5 (Шаг 20): нативный канал ВКонтакте (Callback API сообщества) — отправка через
    // messages.send токеном сообщества; иначе — канал агрегатора (WhatsApp/VK/Max).
    const vkPeer = bound ? null : vkConversationOf(conversation);
    const vkBlock = vkPeer ? readVkBlock() : null;
    // Волна 5 (Шаг 21): нативный канал Авито Мессенджер — отправка через
    // POST /messenger/v1/accounts/{user_id}/chats/{chat_id}/messages.
    const avitoChat = bound || vkPeer ? null : avitoConversationOf(conversation);
    const avitoBlock = avitoChat ? readAvitoBlock() : null;
    if (!bound && !(vkPeer && vkBlock) && !(avitoChat && avitoBlock)) {
      throw new ApiError("validation", "Диалог не привязан к настроенному каналу мессенджера, сообществу ВКонтакте или профилю Авито — отправка недоступна");
    }

    // Одобрение черновика: текст берётся из последней реплики с пометкой «ожидает одобрения»,
    // сама реплика остаётся в диалоге одной — меняется только пометка (дублей нет).
    let text = body.data.text ?? "";
    let source = body.data.source ?? "human";
    let messages = conversation.messages;
    let draftIndex: number | null = null;
    if (body.data.approve) {
      const reverse = [...conversation.messages].reverse().findIndex((m) => m.note === DRAFT_NOTE);
      if (reverse < 0) throw new ApiError("validation", "Черновик ИИ с ожиданием одобрения в диалоге не найден");
      draftIndex = conversation.messages.length - 1 - reverse;
      const draft = conversation.messages[draftIndex]!;
      text = draft.text;
      source = "human";
      messages = conversation.messages.map((m, i) => (i === draftIndex ? { ...m, note: APPROVED_NOTE } : m));
    }

    const agent = (await store.agents.get(conversation.agentId)) ?? null;
    const isDraft = body.data.approve !== true && source === "ai" && replyApprovalMode(agent) === "approve";
    const from = source === "ai" ? ("ai" as const) : ("human" as const);

    if (isDraft) {
      const conversationOut = await store.conversations.update(id, {
        messages: [...messages, { from, text, note: DRAFT_NOTE }],
        lastPreview: text.slice(0, 300),
        lastTime: nowTime()
      });
      return Response.json({ ok: true, sent: false, heldForApproval: true, detail: null, conversation: conversationOut });
    }

    if (avitoChat && avitoBlock) {
      // Нативный Авито: отправка с разбиением > 4000 символов; ошибка — честный 502.
      try {
        await avitoSendMessage(avitoBlock, avitoChat.chatId, text);
        writeAvitoBlock({ ...avitoBlock, lastOkAt: Date.now(), lastError: undefined });
      } catch (e) {
        const detail = avitoErrorText(e).slice(0, 300);
        const failNote = `${NOT_DELIVERED_PREFIX}: ${detail.slice(0, 160)}`;
        const finalMessages = draftIndex !== null ? messages.map((m, i) => (i === draftIndex ? { ...m, note: failNote } : m)) : [...messages, { from, text, note: failNote }];
        const conversationOut = await store.conversations.update(id, {
          messages: finalMessages,
          lastPreview: text.slice(0, 300),
          lastTime: nowTime()
        });
        writeAvitoBlock({ ...avitoBlock, lastError: detail, ...(avitoBlock.lastOkAt ? { lastOkAt: avitoBlock.lastOkAt } : {}) });
        return Response.json({ code: "unavailable", message: `Avito API не принял сообщение: ${detail}`, conversation: conversationOut }, { status: 502 });
      }
      const conversationOut = await store.conversations.update(id, {
        messages: draftIndex !== null ? messages : [...messages, { from, text, note: body.data.approve ? APPROVED_NOTE : source === "ai" ? AI_NOTE : HUMAN_NOTE }],
        lastPreview: text.slice(0, 300),
        lastTime: nowTime()
      });
      return Response.json({ ok: true, sent: true, detail: "Отправлено через Avito API", conversation: conversationOut });
    }
    if (vkPeer && vkBlock) {
      // Нативный ВКонтакте: messages.send с разбиением > 4000 символов; ошибка — честный 502.
      try {
        await vkSendMessage(vkBlock, vkPeer.peerId, text);
        writeVkBlock({ ...vkBlock, lastOkAt: Date.now(), lastError: undefined });
      } catch (e) {
        const detail = vkErrorText(e).slice(0, 300);
        const failNote = `${NOT_DELIVERED_PREFIX}: ${detail.slice(0, 160)}`;
        const finalMessages = draftIndex !== null ? messages.map((m, i) => (i === draftIndex ? { ...m, note: failNote } : m)) : [...messages, { from, text, note: failNote }];
        const conversationOut = await store.conversations.update(id, {
          messages: finalMessages,
          lastPreview: text.slice(0, 300),
          lastTime: nowTime()
        });
        writeVkBlock({ ...vkBlock, lastError: detail, ...(vkBlock.lastOkAt ? { lastOkAt: vkBlock.lastOkAt } : {}) });
        return Response.json({ code: "unavailable", message: `VK API не принял сообщение: ${detail}`, conversation: conversationOut }, { status: 502 });
      }
      const conversationOut = await store.conversations.update(id, {
        messages: draftIndex !== null ? messages : [...messages, { from, text, note: body.data.approve ? APPROVED_NOTE : source === "ai" ? AI_NOTE : HUMAN_NOTE }],
        lastPreview: text.slice(0, 300),
        lastTime: nowTime()
      });
      return Response.json({ ok: true, sent: true, detail: "Отправлено через VK API", conversation: conversationOut });
    }
    const delivery = await sendMessengerMessage(bound!.channel, bound!.chatKey, text);
    if (!delivery.ok) {
      // Честность: реплика остаётся в диалоге с пометкой «Не доставлено», ошибка уходит в интерфейс и карточку канала.
      const failNote = `${NOT_DELIVERED_PREFIX}: ${delivery.detail.slice(0, 160)}`;
      const finalMessages = draftIndex !== null ? messages.map((m, i) => (i === draftIndex ? { ...m, note: failNote } : m)) : [...messages, { from, text, note: failNote }];
      const conversationOut = await store.conversations.update(id, {
        messages: finalMessages,
        lastPreview: text.slice(0, 300),
        lastTime: nowTime()
      });
      patchChannel(bound!.channel.id, () => ({ lastError: { message: delivery.detail.slice(0, 300), at: Date.now() } }));
      return Response.json({ code: "unavailable", message: `Агрегатор не принял сообщение: ${delivery.detail}`, conversation: conversationOut }, { status: 502 });
    }

    // Успех: у одобренного черновика уже стоит финальная пометка; обычный ответ дописывается.
    const conversationOut = await store.conversations.update(id, {
      messages: draftIndex !== null ? messages : [...messages, { from, text, note: body.data.approve ? APPROVED_NOTE : source === "ai" ? AI_NOTE : HUMAN_NOTE }],
      lastPreview: text.slice(0, 300),
      lastTime: nowTime()
    });
    patchChannel(bound!.channel.id, () => ({ lastOkAt: Date.now(), lastError: undefined }));
    return Response.json({ ok: true, sent: true, detail: delivery.detail, conversation: conversationOut });
  } catch (e) {
    return errorResponse(e);
  }
}

function patchChannel(channelId: string, patch: () => Record<string, unknown>): void {
  const block = readMessengerBlock();
  if (!block) return;
  writeMessengerBlock({
    ...block,
    channels: block.channels.map((c) => (c.id === channelId ? { ...c, ...patch() } : c))
  });
}
