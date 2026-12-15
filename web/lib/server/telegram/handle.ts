import { randomUUID, timingSafeEqual } from "node:crypto";
import { MAX_TG_BODY } from "@/lib/schemas";
import type { Agent, Lead, TgMessage as TgMessageItem } from "@/lib/schemas";
import type { TelegramBot } from "@/lib/integrations/types";
import type { IncomingChannelMessage } from "@/lib/server/channels/types";
import { extractAttachmentText } from "@/lib/server/ai/doc-text";
import { aiReply } from "@/lib/server/ai/reply";
import type { AiProvider } from "@/lib/server/ai/provider";
import type { AiBlock } from "@/lib/integrations/types";
import { replyApprovalMode } from "@/lib/server/messenger";
import { emitEvent } from "@/lib/server/events/bus";
import { resolveRouting } from "@/lib/server/routing";
import { readAiGatewayBlock } from "@/lib/server/secrets";
import { maskPiiForLlm, readSttConfig, transcribeAudio } from "@/lib/stt";
import { getServerStore } from "@/lib/server/store";
import { handleCsatCallbackQuery } from "@/lib/server/csat";
import { tgIncomingOfUpdate, tgErrorText, tgSendOutbound } from "@/lib/server/telegram/channel";
import type { TgFetch, TgUpdate } from "@/lib/server/telegram/api";

/**
 * Общая обработка апдейтов Telegram (Волна 4, Шаг 14). Один код пути используется двумя
 * транспортами:
 *  — long polling (lib/server/telegram/ingest.ts, планировщик — локальная разработка без HTTPS);
 *  — webhook (app/api/hook/telegram/<workspaceId>/<botId>, боевой режим с HTTPS).
 * Обработка сообщения: дедуп → сопоставление с лидом (chat_id → username → phone) → запись
 * в инбокс + автолид → маршрутизация на AI-сотрудника. После записи — авто-ответ ИИ по
 * правилу согласования «Ответ клиенту» (replyApprovalMode, как в адаптере мессенджеров):
 * auto — ответ сразу уходит клиенту через Bot API; approve — черновик сохраняется в записи
 * сообщения (aiDraft) и ждёт «Одобрить и отправить» в «Диалогах». Вложения сообщения
 * (фото, PDF/TXT) передаются в пайплайн aiReply через мультимодальность (images) и блок
 * <untrusted_attachment> — AI-сотрудник видит их так же, как в веб-виджете (Волна 3, Шаг 12).
 * callback_query (нажатие inline-кнопки CSAT) уходит в handleCsatCallbackQuery (lib/server/csat.ts).
 */

/** Итог одного тика опросника (эта структура — публичный результат telegramPollTick). */
export interface TelegramPollResult {
  bots: number;
  /** Новых сообщений записано в хранилище. */
  fetched: number;
  /** Лидов создано автоматически. */
  leadsCreated: number;
  /** Боты с ошибкой: имя бота → причина (кратко). */
  errors: Record<string, string>;
}

/** Контекст приёма за тик/вебхук: общие данные хранилища и накопленный дедуп. */
export interface TelegramIngestCtx {
  store: ReturnType<typeof getServerStore>["api"];
  agents: Agent[];
  /** Список лидов, дописывается новыми автолидами (мутабельно). */
  leads: Lead[];
  /** Известные message_id (chatId:messageId) за партию — дедуп повторной доставки. */
  knownKeys: Set<string>;
  funnelId: string;
  stageId: string;
}

/** Результат обработки одного апдейта вебхука/опроса. */
export interface TelegramUpdateOutcome {
  /** Сообщение принято в инбокс (или null — дубликат/сообщение бота/callback). */
  ingested: TgMessageItem | null;
  /** Авто-ответ ИИ: mode — режим правила «Ответ клиенту»; sent — отправлен; draft — сохранён черновик. */
  aiReply?: { mode: "auto" | "approve"; sent: boolean; draft: boolean; error?: string };
  /** Оценка CSAT через callback_query принята (score 1–5). */
  csatScore?: number;
}

/** Новый id сообщения: префикс + случайная часть, ID_RE-совместимый. */
function newTgId(): string {
  return `tg-${randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

function displayFrom(msg: IncomingChannelMessage): string {
  return msg.fromName || `id ${msg.from}`;
}

function toTgItem(msg: IncomingChannelMessage): TgMessageItem {
  const text = (msg.text ?? "").trim();
  return {
    id: newTgId(),
    botId: String(msg.meta["botId"]),
    chatId: msg.from.slice(0, 60),
    chatType: String(msg.meta["chatType"] || "private").slice(0, 20),
    messageId: msg.externalId ?? String(msg.meta["messageId"] ?? ""),
    from: displayFrom(msg).slice(0, 500),
    username: String(msg.meta["username"] || "") || null,
    date: msg.date,
    text: text.length > MAX_TG_BODY ? `${text.slice(0, MAX_TG_BODY - 1)}…` : text || null,
    status: "Новое",
    leadId: null,
    category: null,
    categorySource: null,
    attachments: msg.attachments.slice(0, 10).map((a) => ({
      name: a.filename.slice(0, 300) || "без-имени",
      contentType: a.contentType,
      size: a.bytes.length,
      ...(a.bytes.length > 0 ? { data: a.bytes.toString("base64") } : {})
    }))
  };
}

/** Нормализация телефона: цифры с ведущим + (Telegram присылает в E.164). */
function normalizePhone(phone: string): string {
  const trimmed = phone.trim();
  if (!trimmed) return "";
  return trimmed.startsWith("+") ? `+${trimmed.slice(1).replace(/\D/g, "")}` : `+${trimmed.replace(/\D/g, "")}`;
}

function nameForLead(msg: IncomingChannelMessage, username: string | null): string {
  if (msg.fromName && msg.fromName.trim()) {
    // «Имя (@user)» → без @user, имя лида — по имени пользователя Telegram.
    return msg.fromName.replace(/\s*\(@[^)]+\)\s*$/, "").trim().slice(0, 300) || `@${username}`;
  }
  return username ? `@${username}` : `id ${msg.from}`;
}

/** Дедуп-ключ сообщения: chatId:messageId (стабильно на стороне Telegram). */
export function tgDedupKey(msg: IncomingChannelMessage): string {
  return msg.externalId ?? `${msg.from}:${String(msg.meta["messageId"] ?? "")}`;
}

/** Подготовка контекста приёма: хранилище, справочники, известные message_id. */
export async function prepareTelegramIngestCtx(): Promise<TelegramIngestCtx> {
  const store = getServerStore().api;
  const [existingMessages, leads, funnels, agents] = await Promise.all([
    store.tgMessages.list(),
    store.leads.list(),
    store.reference.funnels(),
    store.agents.list()
  ]);
  const knownKeys = new Set(existingMessages.map((m) => m.messageId).filter(Boolean) as string[]);
  // Дефолты воронки/этапа: как у почты (этап 21). Сотрудник назначается маршрутизацией отдельно.
  const funnelId = funnels.find((f) => f.id === "fn-sales")?.id ?? funnels[0]?.id ?? "fn-sales";
  const stages = funnels.find((f) => f.id === funnelId)?.stages ?? [];
  const stageId = stages[0] ?? "new";
  return { store, agents, leads, knownKeys, funnelId, stageId };
}

/**
 * Приём одного входящего сообщения Telegram (общий для поллера и вебхука): дедуп → запись
 * → автолид/сопоставление → маршрутизация → события. Дубликат или сообщение бота — null.
 */
export async function ingestTelegramMessage(bot: TelegramBot, msg: IncomingChannelMessage, ctx: TelegramIngestCtx): Promise<TgMessageItem | null> {
  const key = tgDedupKey(msg);
  if (msg.externalId && ctx.knownKeys.has(key)) return null; // дедуп по chatId:messageId
  if (String(msg.meta["isBot"] || "0") === "1") return null; // сообщения ботов — не инбокс и не лиды
  const item = toTgItem(msg);
  // Волна 1 (Шаг 2): маршрутизация обращения на AI-сотрудника (правило → фолбэк); назначение
  // пишется в запись сообщения, в автолид и в payload события telegram.received.
  const routed = resolveRouting({ channel: "telegram", text: item.text, meta: { botId: bot.id, chatId: item.chatId } }, ctx.agents);
  item.agentId = routed.agentId;
  const username = (String(msg.meta["username"] || "") || null)?.toLowerCase() ?? null;
  const phone = normalizePhone(String(msg.meta["phone"] || ""));
  // Сопоставление с лидом цепочкой chat_id → username → phone (решение этапа 22).
  const lead =
    ctx.leads.find((l) => (l.telegramChatId ?? "") === item.chatId) ??
    (username ? ctx.leads.find((l) => (l.telegramUsername ?? "").toLowerCase() === username) : undefined) ??
    (phone ? ctx.leads.find((l) => normalizePhone(l.phone ?? "") === phone) : undefined);
  const now = Date.now();
  const time = new Date(msg.date).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  if (lead) {
    item.leadId = lead.id;
  } else {
    const created = await ctx.store.leads.create({
      id: `LD-${now.toString(36)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 40).replace(/[^A-Za-z0-9_-]/g, ""),
      name: nameForLead(msg, username),
      channel: "telegram",
      stageId: ctx.stageId,
      funnelId: ctx.funnelId,
      agentId: routed.agentId,
      value: null,
      lastActivity: time,
      note: `Создан автоматически из Telegram (${item.chatId}${username ? `, @${username}` : ""})`,
      telegramChatId: item.chatId,
      ...(username ? { telegramUsername: String(msg.meta["username"]) } : {}),
      events: [{ t: time, ts: msg.date, actor: "ai", text: `Создан из входящего сообщения Telegram: ${item.text?.slice(0, 80) ?? "(медиа без текста)"}` }]
    });
    item.leadId = created.id;
    ctx.leads.push(created);
    void emitEvent("lead.created", {
      text: `Новый лид из Telegram: ${created.name} (${item.chatId}${username ? `, @${username}` : ""})`,
      payload: { leadId: created.id, name: created.name },
      smtp: {
        subject: `Новый лид из Telegram: ${created.name}`,
        lines: [`Отправитель: ${item.from} (chat ${item.chatId}).`, `Текст: ${item.text?.slice(0, 120) ?? "(медиа без текста)"}.`, "Лид создан автоматически, сообщение доступно во вкладке «Telegram»."]
      }
    });
  }
  await ctx.store.tgMessages.create(item);
  ctx.knownKeys.add(key);
  // Этап 23: каждое новое сообщение бота — событие telegram.received в колокольчик (тумблер bell).
  void emitEvent("telegram.received", {
    text: `Сообщение в Telegram от ${item.from}: ${item.text?.slice(0, 120) ?? "(медиа без текста)"}`,
    payload: { from: item.from, username: item.username ?? "", chatId: item.chatId, knownSender: Boolean(lead), routedAgentId: routed.agentId }
  });
  return item;
}

/* ------------------------------------------------- авто-ответ ИИ (правило «Ответ клиенту») */

/** Изображения вложений сообщения: data-URL для Vision-модели (байт нет — вложение пропускается). */
function imageUrlsOf(item: TgMessageItem): string[] {
  return item.attachments
    .filter((a) => (a.contentType ?? "").startsWith("image/") && a.data)
    .slice(0, 3)
    .map((a) => `data:${a.contentType};base64,${a.data}`);
}

/** Документы вложений (PDF/TXT): извлечённый текст для блока <untrusted_attachment>. */
function documentTextsOf(item: TgMessageItem): Array<{ name: string; text: string }> {
  const out: Array<{ name: string; text: string }> = [];
  for (const a of item.attachments) {
    if (!a.data) continue;
    const mime = a.contentType ?? "";
    const isDoc = mime === "application/pdf" || mime.startsWith("text/") || /\.(pdf|txt|md|csv)$/i.test(a.name);
    if (!isDoc) continue;
    out.push({ name: a.name, text: extractAttachmentText(a.name, mime || undefined, Buffer.from(a.data, "base64")) });
    if (out.length >= 3) break;
  }
  return out;
}

/**
 * Авто-ответ ИИ на входящее сообщение по правилу согласования «Ответ клиенту» назначенного
 * сотрудника (replyApprovalMode — тот же механизм, что у адаптера мессенджеров, Волна 2, Шаг 6):
 *  — auto: ответ генерируется aiReply (инструкция/знания сотрудника, вложения через
 *    мультимодальность и <untrusted_attachment>) и сразу уходит клиенту через Bot API
 *    (sendMessage с лимитами outbound.ts);
 *  — approve: ответ сохраняется черновиком в записи сообщения (aiDraft) — в «Диалогах»
 *    появляется кнопка «Одобрить и отправить»; клиенту ничего не уходит до одобрения.
 * Сотрудник не назначен или шлюз ИИ не настроен — авто-ответа нет (честно: сбой провайдера
 * не выдумывает ответ, сбой фиксируется событием handoff.requested).
 */
export async function maybeTelegramAutoReply(bot: TelegramBot, item: TgMessageItem, ctx: TelegramIngestCtx, opts: { fetchImpl?: TgFetch; providerFactory?: (config: AiBlock) => AiProvider } = {}): Promise<TelegramUpdateOutcome["aiReply"]> {
  const agent = item.agentId ? ctx.agents.find((a) => a.id === item.agentId) : undefined;
  if (!agent) return undefined;
  if (!readAiGatewayBlock()) return undefined; // шлюз не настроен — честно: авто-ответ не выдумывается
  const mode = replyApprovalMode(agent);
  const images = imageUrlsOf(item);
  const documentTexts = documentTextsOf(item);
  // Волна 5 (Шаг 18): текст распознанного голосового перед передачей в LLM обезличивается
  // (152-ФЗ): телефоны/email клиента в модели не раскрываются (в хранилище — полный текст).
  const rawMessage = item.text?.trim() || "Клиент прислал вложение без текста — посмотри его и ответь по существу.";
  const message = rawMessage.startsWith("🎤 [Голосовое]:") ? `🎤 [Голосовое]: ${maskPiiForLlm(rawMessage.slice("🎤 [Голосовое]:".length).trim())}` : rawMessage;
  let text: string;
  try {
    const r = await aiReply(
      {
        scope: "dialog",
        message,
        agentId: agent.id,
        ...(images.length > 0 ? { images } : {}),
        ...(documentTexts.length > 0 ? { attachments: documentTexts } : {})
      },
      { fetchImpl: opts.fetchImpl, providerFactory: opts.providerFactory }
    );
    text = r.text;
  } catch (e) {
    // Честность: сбой провайдера не подменяется заглушкой — вопрос передаётся менеджеру.
    const reason = e instanceof Error ? e.message.slice(0, 160) : "провайдер ИИ недоступен";
    void emitEvent("handoff.requested", {
      text: `Авто-ответ Telegram не удался, сообщение требует человека: ${item.from} — ${reason}`,
      payload: { source: "telegram", botId: bot.id, chatId: item.chatId, messageId: item.id, agentId: agent.id }
    });
    return { mode, sent: false, draft: false, error: reason };
  }
  if (mode === "approve") {
    await ctx.store.tgMessages.update(item.id, { aiDraft: text.slice(0, MAX_TG_BODY) });
    return { mode, sent: false, draft: true };
  }
  try {
    await tgSendOutbound(bot, item.chatId, text, opts.fetchImpl);
    return { mode, sent: true, draft: false };
  } catch (e) {
    return { mode, sent: false, draft: false, error: tgErrorText(e) };
  }
}

/* ------------------------------------------------- общий обработчик апдейтов (вебхук и поллер) */

/** Секрет вебхука совпадает (timing-safe сравнение, как у адаптера мессенджеров). */
export function telegramSecretMatches(provided: string | null, secret: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Один апдейт Telegram (тело вебхука или апдейт из getUpdates): сообщение — нормализация
 * (медиа скачиваются) → STT голосового/аудио (Волна 5, Шаг 18: до записи в инбокс —
 * идемпотентность по дедупу, ретрай вебхука не распознаёт повторно; текст «🎤 [Голосовое]: …»
 * виден оператору, идёт в поиск и LLM) → приём в инбокс → авто-ответ по правилу «Ответ клиенту»;
 * callback_query — мгновенная оценка CSAT (answerCallbackQuery + снятие кнопок).
 * Ошибка отдельного апдейта не роняет партию: причина — в outcome / логе сервера.
 */
export async function handleTelegramUpdate(bot: TelegramBot, update: TgUpdate, ctx: TelegramIngestCtx, opts: { fetchImpl?: TgFetch; providerFactory?: (config: AiBlock) => AiProvider } = {}): Promise<TelegramUpdateOutcome> {
  const incoming = await tgIncomingOfUpdate(bot, update, opts.fetchImpl);
  if (incoming) {
    // Волна 5 (Шаг 18): голосовое/аудио — распознавание до записи (идемпотентность: ретрай
    // вебхука по externalMessageId не проходит повторный дедуп и не вызывает STT снова).
    let sttRefused: string | null = null;
    const voiceKind = String(incoming.meta["voiceKind"] ?? "");
    const overLimit = Number(incoming.meta["voiceOverLimit"] ?? 0) === 1;
    if (voiceKind && !ctx.knownKeys.has(tgDedupKey(incoming))) {
      if (overLimit) {
        // Лимит превышен: файл не скачивался и STT не вызывался — вежливый текстовый отказ клиенту.
        const duration = Number(incoming.meta["voiceDuration"] ?? 0);
        sttRefused = `Голосовые сообщения распознаются только до 120 секунд — ваше сообщение ${duration > 0 ? `длиной ${Math.round(duration)} с ` : ""}в обработку текстом не попало. Напишите, пожалуйста, текстом.`;
        incoming.text = `🎤 [Голосовое]: не распознано — ${sttRefused.slice(0, 160)}`;
      } else {
        const audioAny = incoming.attachments.find((a) => (a.contentType ?? "").startsWith("audio/"));
        const audio = audioAny && audioAny.bytes.length > 0 ? audioAny : null;
        const config = readSttConfig();
        if (audio && config) {
          try {
            const result = await transcribeAudio(audio.bytes, audio.contentType ?? "audio/ogg", config, { fetchImpl: opts.fetchImpl as unknown as typeof fetch }, { conversationId: null, bytes: audio.bytes.length, durationSec: Number(incoming.meta["voiceDuration"] ?? 0) || null });
            // Полный текст — в инбокс (оператор читает как есть); обезличивание ПДн — только
            // перед передачей в LLM (maybeTelegramAutoReply маскирует 🎤-текст перед aiReply).
            incoming.text = `🎤 [Голосовое]: ${result.text}`;
          } catch (e) {
            const reason = e instanceof Error ? e.message.slice(0, 120) : "провайдер STT недоступен";
            incoming.text = "🎤 [Голосовое]: (не удалось распознать — сообщение передано в инбокс как медиа)";
            void emitEvent("handoff.requested", {
              text: `STT Telegram не удался, сообщение требует человека: ${displayFrom(incoming)} — ${reason}`,
              payload: { source: "stt", botId: bot.id, chatId: incoming.from }
            });
          }
        } else if (audioAny) {
          incoming.text = audio && !config
            ? "🎤 [Голосовое]: (распознавание не настроено — настройте STT в «Настройках → AI и модели»)"
            : "🎤 [Голосовое]: (не удалось скачать аудио — сообщение передано в инбокс как медиа)";
        }
      }
    }
    const item = await ingestTelegramMessage(bot, incoming, ctx);
    if (!item) return { ingested: null };
    // Вежливый отказ отправляется после записи сообщения (не теряется при ретраях: дедуп не даст повторно).
    if (sttRefused) {
      try {
        await tgSendOutbound(bot, item.chatId, sttRefused, opts.fetchImpl);
      } catch {
        /* отказ не критичен для приёма: сообщение уже в инбоксе, ошибка лимитов — в логе сервера */
      }
    }
    const reply = await maybeTelegramAutoReply(bot, item, ctx, opts);
    return { ingested: item, ...(reply ? { aiReply: reply } : {}) };
  }
  if (update.callback_query) {
    const result = await handleCsatCallbackQuery(bot, update.callback_query, { fetchImpl: opts.fetchImpl });
    return { ingested: null, ...(result.handled ? { csatScore: result.score } : {}) };
  }
  return { ingested: null };
}

/** Вспомогательное: короткая причина ошибки (без токена) для журналов вебхука. */
export function telegramUpdateErrorText(e: unknown): string {
  return tgErrorText(e);
}
