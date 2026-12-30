import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import type { WidgetBlock } from "@/lib/integrations/types";
import type { Conversation } from "@/lib/schemas";
import { aiReply } from "@/lib/server/ai/reply";
import { extractAttachmentText } from "@/lib/server/ai/doc-text";
import { emitEvent } from "@/lib/server/events/bus";
import { resolveRouting } from "@/lib/server/routing";
import { readWidgetBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";

/**
 * Публичный встраиваемый чат-виджет сайта (Волна 2, Шаг 5). Единая серверная логика
 * публичных маршрутов /api/widget/<token>/* и страницы /widget/<token>:
 *  — разрешение токена: блок widget в секретах воркспейса (токен генерируется в
 *    «Интеграциях» и регистрируется в реестре публичных маршрутов — registerPublicRoute);
 *  — проверка Origin против разрешённых доменов воркспейса (свой хост разрешён всегда,
 *    запросы без Origin — не браузер, отсекаются лимитом частоты);
 *  — приём сообщения посетителя: лимит по IP и по сессии (маршрут), диалог в коллекции
 *    CONVERSATIONS с внешним ключом сессии (conversation.externalId), автолид в CRM
 *    (канал «site») и маршрутизация на AI-сотрудника через resolveRouting (канал widget);
 *  — ответ ИИ через общий пайплайн aiReply (scope "dialog"): сбой провайдера — честная
 *    пометка в чате и перевод диалога «Требует человека» (mode human + событие шины).
 */

/** Формат сессии посетителя: случайная строка 8–64 знаков (генерирует клиент виджета). */
export const WIDGET_SESSION_RE = /^[A-Za-z0-9_-]{8,64}$/;
/** Граница реплики посетителя (совпадает с границей текста сообщения схемы). */
export const MAX_WIDGET_TEXT = 2000;
/** Лимиты частоты: 30 сообщений в минуту с одного IP и 12 — из одной сессии. */
export const WIDGET_IP_LIMIT = 30;
export const WIDGET_SESSION_LIMIT = 12;
export const WIDGET_WINDOW_MS = 60_000;

/* ------------------------- вложения сообщения посетителя (Волна 3, Шаг 12) */

/** Максимум вложений на сообщение виджета (как в схеме messageSchema). */
export const MAX_WIDGET_ATTACHMENTS = 3;
/** Лимит размера одного вложения (байты декодированного содержимого). */
export const MAX_WIDGET_ATTACHMENT_BYTES = 1_048_576;
/** Разрешённые типы вложений: изображения (Vision), PDF и текст; остальное — честный отказ. */
export const WIDGET_ATTACHMENT_MIME = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf", "text/plain"]);

/** Вложение из формы виджета: имя, mime, base64-содержимое. */
export interface WidgetAttachmentInput {
  name: string;
  mime: string;
  data: string;
}

/** Вложение, разобранное для хранения и мультимодального ответа ИИ. */
export interface ParsedWidgetAttachment {
  /** Запись в сообщение диалога (base64 → на сохранении снимка уходит в blob-хранилище драйвера). */
  stored: { name: string; mime: string; size: number; data: string };
  /** Изображение — data-URL для vision-модели (без префикса data:, часть aiReply.images). */
  imageUrl?: string;
  /** Извлечённый текст (PDF/TXT) — блок <untrusted_attachment> в aiReply. */
  text?: string;
}

/**
 * Разбор и валидация вложений посетителя: белым списком MIME (JPG/PNG/WebP/PDF/TXT),
 * ≤3 файла, каждый ≤1 МБ, имя ≤300 знаков, base64 декодируется. Нарушение любого
 * условия — честная validation-ошибка, вложение не сохраняется и в ИИ не попадает.
 */
export function parseWidgetAttachments(raw: unknown): ParsedWidgetAttachment[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new ApiError("validation", "Вложения — массив");
  if (raw.length > MAX_WIDGET_ATTACHMENTS) throw new ApiError("validation", `Максимум ${MAX_WIDGET_ATTACHMENTS} вложений на сообщение`);
  return raw.map((item) => {
    const a = item as Partial<WidgetAttachmentInput>;
    const name = typeof a.name === "string" ? a.name.trim().slice(0, 300) : "";
    const mime = typeof a.mime === "string" ? a.mime.toLowerCase().split(";")[0]?.trim() ?? "" : "";
    if (!name) throw new ApiError("validation", "У вложения нет имени файла");
    if (!WIDGET_ATTACHMENT_MIME.has(mime)) {
      throw new ApiError("validation", `Тип файла «${name}» не поддерживается — разрешены JPG, PNG, WebP, PDF и TXT`);
    }
    if (typeof a.data !== "string" || a.data.length === 0 || a.data.length > 1_500_000) {
      throw new ApiError("validation", `Файл «${name}» пуст или больше лимита 1 МБ`);
    }
    const bytes = Buffer.from(a.data, "base64");
    if (bytes.length === 0 || bytes.length > MAX_WIDGET_ATTACHMENT_BYTES) {
      throw new ApiError("validation", `Файл «${name}» пуст или больше лимита 1 МБ`);
    }
    const parsed: ParsedWidgetAttachment = {
      stored: { name, mime, size: bytes.length, data: a.data }
    };
    if (mime.startsWith("image/")) parsed.imageUrl = `data:${mime};base64,${a.data}`;
    else parsed.text = extractAttachmentText(name, mime, bytes);
    return parsed;
  });
}

/** Новый публичный токен виджета: префикс + случайная часть (ID_RE-совместимый). */
export function newWidgetToken(): string {
  return `wgt-${randomUUID().replaceAll("-", "").slice(0, 24)}`;
}

/** Хост запроса из заголовков прокси (X-Forwarded-Host, затем Host); null — определить не удалось. */
export function requestHost(headers: Headers): string | null {
  const host = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "").trim().toLowerCase();
  return host ? host.slice(0, 200) : null;
}

/**
 * Origin разрешён? Свой хост запроса — да; домен из списка разрешённых (точное совпадение,
 * «*.example.com» — любой поддомен и сам домен) — да; Origin отсутствует (curl, вебхук) —
 * да, защита лимитом; синтаксически битый или чужой Origin — нет (403).
 */
export function widgetOriginAllowed(origin: string | null, domains: readonly string[], ownHost: string | null): boolean {
  if (!origin) return true;
  let host: string;
  try {
    host = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  if (ownHost && host === ownHost) return true;
  return domains.some((raw) => {
    const d = raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!d) return false;
    if (d.startsWith("*.")) {
      const base = d.slice(2);
      return host === base || host.endsWith(`.${base}`);
    }
    return host === d;
  });
}

/**
 * Блок виджета по токену или честная ошибка: токен неизвестен — 404, виджет выключен —
 * 403 (отдельный код disabled, чтобы владелец сайта отличал «выключено» от «не создано»).
 */
export function widgetBlockByToken(token: string): WidgetBlock {
  const block = readWidgetBlock();
  if (!block || block.token !== token) throw new ApiError("not_found", "Виджет с таким токеном не найден");
  if (block.enabled === false) throw new ApiError("unavailable", "Виджет выключен в настройках воркспейса");
  return block;
}

/** Диалог посетителя: коллекция CONVERSATIONS, канал «site», внешний ключ — сессия. */
async function sessionConversation(sessionId: string): Promise<Conversation | undefined> {
  const list = await getServerStore().api.conversations.list();
  return list.find((c) => c.channel === "site" && (c.externalId ?? "") === sessionId);
}

const clock = (): string => new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

/** Публичное представление сообщений диалога (клиент виджета не знает служебные поля). */
export function widgetMessagesOf(conversation: Conversation): Array<{ from: string; text: string }> {
  return conversation.messages.map((m) => ({ from: m.from, text: m.text }));
}

/** История диалога для aiReply: реплики посетителя — user, ответы — assistant (последние 10). */
function historyOf(conversation: Conversation, excludeLastClient: boolean): Array<{ role: "user" | "assistant"; content: string }> {
  const list = excludeLastClient ? conversation.messages.slice(0, -1) : conversation.messages;
  return list
    .slice(-10)
    .map((m) => ({ role: m.from === "client" ? ("user" as const) : ("assistant" as const), content: m.text.slice(0, 2000) }))
    .filter((h) => h.content.trim().length > 0);
}

export interface WidgetPostResult {
  conversationId: string;
  leadId: string | null;
  agentId: string;
  /** Ответ ИИ (или честная пометка о передаче менеджеру) — последняя реплика диалога. */
  reply: string;
}

/**
 * Приём сообщения посетителя: диалог + лид создаются при первом сообщении сессии, далее —
 * дописываются. Ответ ИИ строится общим пайплайном (инструкция/знания/веб-поиск сотрудника,
 * шлюз воркспейса); сбой — честная реплика о передаче менеджеру, mode "human" и событие
 * handoff.requested. Никогда не бросает на сбое ИИ — посетитель всегда получает ответ.
 */
export async function handleWidgetMessage(input: { token: string; sessionId: string; text: string; operationId: string; visitorName?: string; attachments?: ParsedWidgetAttachment[] }): Promise<WidgetPostResult> {
  const block = widgetBlockByToken(input.token);
  const store = getServerStore().api;
  const text = input.text.trim();
  // Волна 3 (Шаг 12): вложения сообщения — записи в схеме messageSchema (base64 уходит в
  // blob-хранилище драйвера при сохранении снимка), содержимое — в контекст ответа ИИ.
  const attachments = input.attachments ?? [];
  const messageAttachments = attachments.map((a) => a.stored);
  const imageUrls = attachments.map((a) => a.imageUrl).filter((v): v is string => Boolean(v));
  const documentTexts = attachments
    .filter((a) => a.text !== undefined)
    .map((a) => ({ name: a.stored.name, text: a.text as string }));
  let conversation = await sessionConversation(input.sessionId);
  let leadId = conversation?.leadId ?? null;
  const now = Date.now();
  const time = clock();

  if (!conversation) {
    // Первый визит сессии: лид CRM (канал «site») + диалог с приветствием виджета.
    const funnels = await store.reference.funnels();
    const funnelId = funnels.find((f) => f.id === "fn-sales")?.id ?? funnels[0]?.id ?? "fn-sales";
    const stageId = funnels.find((f) => f.id === funnelId)?.stages[0] ?? "new";
    const name = (input.visitorName ?? "").trim().slice(0, 300) || "Посетитель сайта";
    const lead = await store.leads.create({
      id: `LD-${now.toString(36)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 40).replace(/[^A-Za-z0-9_-]/g, ""),
      name,
      channel: "site",
      stageId,
      funnelId,
      agentId: "ag-sales",
      value: null,
      lastActivity: time,
      note: `Создан автоматически из веб-виджета (сессия ${input.sessionId.slice(0, 24)})`,
      events: [{ t: time, ts: now, actor: "ai", text: `Создан из веб-виджета: ${text.slice(0, 80)}` }]
    });
    leadId = lead.id;
    void emitEvent("lead.created", {
      text: `Новый лид из веб-виджета: ${name}`,
      payload: { leadId: lead.id, name, source: "widget" }
    });
    const agents = await store.agents.list();
    const routed = resolveRouting({ channel: "widget", text, meta: {} }, agents);
    conversation = await store.conversations.create({
      id: `conv-${now.toString(36)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 40).replace(/[^A-Za-z0-9_-]/g, ""),
      contactName: name,
      channel: "site",
      agentId: routed.agentId,
      mode: "ai",
      status: "Новое",
      lastPreview: text.slice(0, 300),
      lastTime: time,
      messages: [
        { from: "ai", text: block.greeting, note: "приветствие виджета" },
        { from: "client", text: text.slice(0, 2000), ...(messageAttachments.length > 0 ? { attachments: messageAttachments } : {}) }
      ],
      context: { who: name, channel: "Веб-виджет сайта", history: "", nextStep: "", files: messageAttachments.length },
      externalId: input.sessionId,
      leadId: lead.id
    });
  } else {
    conversation = await store.conversations.update(conversation.id, {
      messages: [
        ...conversation.messages,
        {
          from: "client",
          text: text.slice(0, 2000),
          ...(messageAttachments.length > 0 ? { attachments: messageAttachments } : {})
        }
      ],
      lastPreview: text.slice(0, 300),
      lastTime: time,
      ...(conversation.status === "Обработано" ? { status: "В работе" as const } : {}),
      ...(messageAttachments.length > 0 ? { context: { ...conversation.context, files: (conversation.context.files ?? 0) + messageAttachments.length } } : {})
    });
  }

  // Маршрутизация актуальна на каждое сообщение (правила могут меняться между репликами).
  const agents = await store.agents.list();
  const routed = resolveRouting({ channel: "widget", text, meta: {} }, agents);
  const agent = agents.find((a) => a.id === routed.agentId);
  if (conversation.agentId !== routed.agentId) {
    conversation = await store.conversations.update(conversation.id, { agentId: routed.agentId });
  }
  if (agent && leadId && agent.id !== "ag-sales") {
    // Привязка лида к назначенному сотруднику (как у автолидов Telegram/почты).
    const lead = await store.leads.get(leadId);
    if (lead && lead.agentId !== agent.id) await store.leads.update(lead.id, { agentId: agent.id });
  }

  let reply = "";
  try {
    const r = await aiReply({
      scope: "dialog",
      operationId: input.operationId,
      message: text.slice(0, 4000),
      agentId: routed.agentId,
      conversationId: conversation.id,
      history: historyOf(conversation, true),
      // Волна 3 (Шаг 12): мультимодальность — изображения (Vision-модели) и тексты
      // документов (<untrusted_attachment>) из вложений посетителя.
      ...(imageUrls.length > 0 ? { images: imageUrls.slice(0, 3) } : {}),
      ...(documentTexts.length > 0 ? { attachments: documentTexts } : {})
    });
    reply = r.text;
  } catch (e) {
    // A provider response without durable Tenant usage attribution is not success.
    // Propagate this one failure so the public caller can retry with the same idempotency key.
    if (e instanceof ApiError && e.code === "unavailable" && e.message.includes("AI usage")) throw e;
    // Честность: сбой провайдера не выдумывает ответ — диалог уходит человеку.
    const reason = e instanceof Error ? e.message.slice(0, 160) : "провайдер ИИ недоступен";
    reply = `Не удалось получить ответ ИИ (${reason}). Ваш вопрос передан менеджеру — ответим вручную.`;
    conversation = await store.conversations.update(conversation.id, { mode: "human" });
    void emitEvent("handoff.requested", {
      text: `Диалог веб-виджета требует человека: ${conversation.contactName} — ${reason}`,
      payload: { conversationId: conversation.id, source: "widget", agentId: routed.agentId }
    });
  }

  conversation = await store.conversations.update(conversation.id, {
    messages: [...conversation.messages, { from: "ai", text: reply, note: "ответ ИИ" }],
    lastPreview: reply.slice(0, 300)
  });

  if (leadId) {
    const lead = await store.leads.get(leadId);
    if (lead) {
      await store.leads.update(lead.id, {
        lastActivity: time,
        events: [...lead.events, { t: time, ts: Date.now(), actor: "ai" as const, text: `Вопрос из виджета: ${text.slice(0, 80)}` }].slice(-50)
      });
    }
  }

  return { conversationId: conversation.id, leadId, agentId: routed.agentId, reply };
}
