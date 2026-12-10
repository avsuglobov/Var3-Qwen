import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import { MAX_TG_BODY } from "@/lib/schemas";
import type { TgMessage as TgMessageItem } from "@/lib/schemas";
import type { IncomingChannelMessage } from "@/lib/server/channels/types";
import { tgErrorText, tgFetchIncoming } from "@/lib/server/telegram/channel";
import { readTelegramBlock, writeTelegramBlock } from "@/lib/server/secrets";
import { resolveRouting } from "@/lib/server/routing";
import { emitEvent } from "@/lib/server/events/bus";
import { getServerStore } from "@/lib/server/store";

/**
 * Загрузка входящих сообщений Telegram в хранилище (этап 22). Каждый бот читается
 * инкрементально по offset-курсору getUpdates (блок telegram в secrets.json); первый запуск
 * бота курсор только ставит — накопившаяся очередь апдейтов в CRM не заливается (без спама
 * лидами старой перепиской; тот же принцип, что у почты этапа 21). Сообщение: дедуп по
 * message_id, статусы «Новое», медиа ≤10 МБ в blob (этап 17), привязка к лиду цепочкой
 * chat_id → username → phone (решение пользователя этапа 22) или автосоздание лида
 * (канал «telegram») с уведомлением «Новый лид». Сообщения ботов и edited_message
 * не попадают в инбокс. Ошибка бота не останавливает остальные — причина в lastError
 * блока telegram и логе сервера.
 * Волна 1 (Шаг 2): каждый входящий маршрут огранизуется на AI-сотрудника (lib/server/routing.ts):
 * правила канала/чата/ключевых слов → фолбэк (агент по умолчанию); назначение пишется в запись
 * сообщения (можно сменить вручную), в автолид и в payload события telegram.received.
 */

export interface TelegramPollResult {
  bots: number;
  /** Новых сообщений записано в хранилище. */
  fetched: number;
  /** Лидов создано автоматически. */
  leadsCreated: number;
  /** Боты с ошибкой: имя бота → причина (кратко). */
  errors: Record<string, string>;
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
function dedupKey(msg: IncomingChannelMessage): string {
  return msg.externalId ?? `${msg.from}:${String(msg.meta["messageId"] ?? "")}`;
}

/**
 * Один тик загрузки Telegram. deps.fetchImpl инъекцируется в unit-тестах (без сети).
 * Никогда не роняет вызвавший поток: ошибки ботов собираются в результат и lastError.
 */
export async function telegramPollTick(deps: { fetchImpl?: Parameters<typeof tgFetchIncoming>[2] } = {}): Promise<TelegramPollResult> {
  const block = readTelegramBlock();
  const result: TelegramPollResult = { bots: block?.bots.length ?? 0, fetched: 0, leadsCreated: 0, errors: {} };
  if (!block || block.bots.length === 0) return result;
  if (block.transport === "webhook") {
    // Честное поведение: транспорт webhook заявлен в конфигурации, но в этапе 22 не реализован.
    result.errors["(общая)"] = "Транспорт webhook ещё не реализован — переключите long polling";
    return result;
  }

  const store = getServerStore().api;
  const [existingMessages, leads, funnels, agents] = await Promise.all([
    store.tgMessages.list(),
    store.leads.list(),
    store.reference.funnels(),
    store.agents.list()
  ]);
  const knownKeys = new Set(existingMessages.map((m) => m.messageId).filter(Boolean) as string[]);
  // Дефолты воронки/этапа: как у почты этапа 21. Сотрудник назначается маршрутизацией (Волна 1,
  // Шаг 2) отдельно для каждого сообщения: правила канала/чата/ключевых слов + агент по умолчанию.
  const funnelId = funnels.find((f) => f.id === "fn-sales")?.id ?? funnels[0]?.id ?? "fn-sales";
  const stages = funnels.find((f) => f.id === funnelId)?.stages ?? [];
  const stageId = stages[0] ?? "new";

  let nextBlock = block;
  const now = Date.now();

  for (const bot of block.bots) {
    const cursor = block.cursors?.[bot.id]?.offset ?? null;
    try {
      const incoming = await tgFetchIncoming(bot, cursor, deps.fetchImpl);
      // Первый запуск бота (курсора нет): offset ставится на конец непустой очереди (или 0,
      // если очередь пуста) — накопившаяся история в CRM не заливается, тот же принцип, что
      // у почты этапа 21. Offset 0 после первого тика означает «пропуска не было».
      const firstRun = cursor === null;
      for (const msg of firstRun ? [] : incoming.messages) {
        const key = dedupKey(msg);
        if (msg.externalId && knownKeys.has(key)) continue; // дедуп по chatId:messageId
        if (String(msg.meta["isBot"] || "0") === "1") continue; // сообщения ботов — не инбокс и не лиды
        const item = toTgItem(msg);
        // Волна 1 (Шаг 2): маршрутизация обращения на AI-сотрудника (правило → фолбэк);
        // назначение пишется и в запись сообщения (видно в карточке, можно сменить вручную),
        // и в автолид, и в payload события telegram.received (для правил автоматизаций).
        const routed = resolveRouting({ channel: "telegram", text: item.text, meta: { botId: bot.id, chatId: item.chatId } }, agents);
        item.agentId = routed.agentId;
        const username = (String(msg.meta["username"] || "") || null)?.toLowerCase() ?? null;
        const phone = normalizePhone(String(msg.meta["phone"] || ""));
        // Сопоставление с лидом цепочкой chat_id → username → phone (решение этапа 22).
        const lead =
          leads.find((l) => (l.telegramChatId ?? "") === item.chatId) ??
          (username ? leads.find((l) => (l.telegramUsername ?? "").toLowerCase() === username) : undefined) ??
          (phone ? leads.find((l) => normalizePhone(l.phone ?? "") === phone) : undefined);
        if (lead) {
          item.leadId = lead.id;
        } else {
          const created = await store.leads.create({
            id: `LD-${now.toString(36)}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 40).replace(/[^A-Za-z0-9_-]/g, ""),
            name: nameForLead(msg, username),
            channel: "telegram",
            stageId,
            funnelId,
            agentId: routed.agentId,
            value: null,
            lastActivity: new Date(msg.date).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }),
            note: `Создан автоматически из Telegram (${item.chatId}${username ? `, @${username}` : ""})`,
            telegramChatId: item.chatId,
            ...(username ? { telegramUsername: String(msg.meta["username"]) } : {}),
            events: [{ t: new Date(msg.date).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }), ts: msg.date, actor: "ai", text: `Создан из входящего сообщения Telegram: ${item.text?.slice(0, 80) ?? "(медиа без текста)"}` }]
          });
          item.leadId = created.id;
          leads.push(created);
          result.leadsCreated += 1;
          void emitEvent("lead.created", {
            text: `Новый лид из Telegram: ${created.name} (${item.chatId}${username ? `, @${username}` : ""})`,
            payload: { leadId: created.id, name: created.name },
            smtp: {
              subject: `Новый лид из Telegram: ${created.name}`,
              lines: [`Отправитель: ${item.from} (chat ${item.chatId}).`, `Текст: ${item.text?.slice(0, 120) ?? "(медиа без текста)"}.`, "Лид создан автоматически, сообщение доступно во вкладке «Telegram»."]
            }
          });
        }
        await store.tgMessages.create(item);
        knownKeys.add(key);
        result.fetched += 1;
        // Этап 23: каждое новое сообщение бота — событие telegram.received в колокольчик (тумблер bell).
        void emitEvent("telegram.received", {
          text: `Сообщение в Telegram от ${item.from}: ${item.text?.slice(0, 120) ?? "(медиа без текста)"}`,
          // Этап 27: контекст для правил автоматизаций — отправитель и его лид (сопоставление этапа 22);
          // Волна 1 (Шаг 2): routedAgentId — назначение маршрутизатора для действия createLead.
          payload: { from: item.from, username: item.username ?? "", chatId: item.chatId, knownSender: Boolean(lead), routedAgentId: routed.agentId }
        });
      }
      const newOffset = incoming.cursor ?? (firstRun ? 0 : (cursor ?? 0));
      nextBlock = { ...nextBlock, cursors: { ...nextBlock.cursors, [bot.id]: { offset: newOffset } } };
    } catch (e) {
      const message = tgErrorText(e);
      result.errors[bot.name] = message;
      console.warn(`[telegram] бот ${bot.name}: загрузка не выполнена: ${message}`);
    }
  }

  // Ошибки фиксируются в блоке (Настройки → Telegram); успешные боты прошлую ошибку гасят.
  const lastError = { ...block.lastError };
  // R6 (блок A): моменты успешных опросов по боту — источник честного состояния Telegram-канала
  // для пилюли «Состояния» в сайдбаре. Успешный тик перезаписывает момент; при ошибке прежний
  // момент успеха сохраняется (последняя удачная связь), ошибка — в lastError.
  const lastOkAt = { ...block.lastOkAt };
  for (const bot of block.bots) {
    const err = result.errors[bot.name];
    if (err) lastError[bot.id] = { message: err, at: now };
    else {
      delete lastError[bot.id];
      lastOkAt[bot.id] = now;
    }
  }
  writeTelegramBlock({ ...nextBlock, lastError, lastOkAt });
  return result;
}

/** Ошибка «бот не найден в блоке» для маршрутов ответа/AI. */
export function botNotFoundError(botId: string): ApiError {
  return new ApiError("not_found", `Бот ${botId} не найден в блоке telegram secrets.json`);
}
