import type { Channel, Conversation, Email, TgMessage } from "@/lib/schemas";
import { formatLocalHM } from "@/lib/clock";

/**
 * Единый список «Диалогов» (R5, пункт 5): view-model поверх трёх существующих источников —
 * чатов (коллекция conversations), писем почты (emails) и сообщений Telegram (tg-messages).
 * Общего стора НЕТ: статусы остаются в прежних хранилищах, адаптеры ниже только проецируют
 * записи в общий вид для списка. Вебхуки и события шины в список не входят (входящие вебхуки
 * и выгрузка лидов — интеграции этапа 34, а не переписка с клиентом).
 *
 * Два независимых поля каждой строки (R5, пункт 5):
 *  - «Статус» — «Новое / В работе / Обработано»: у писем и Telegram-сообщений — прежнее поле
 *    status их коллекций; у чатов — поле status записи диалога (нет — «Новое»).
 *  - «Кто отвечает» — «ai / human / reading»: у чатов — прежний режим mode («ИИ отвечает /
 *    Менеджер отвечает / ИИ в режиме чтения»); у писем и Telegram — поле responder записи
 *    (нет — «ai»: каналы по умолчанию отвечают ИИ, перевести менеджеру можно в карточке).
 */

/** Источники единого списка — чипы фильтра канала: Все / Чаты / Почта / Telegram. */
export type InboxSource = "chat" | "mail" | "telegram";

export const INBOX_SOURCES: readonly InboxSource[] = ["chat", "mail", "telegram"];

/** Подписи чипов фильтра канала и метки источника в строке. */
export const INBOX_SOURCE_LABELS: Record<InboxSource, string> = { chat: "Чаты", mail: "Почта", telegram: "Telegram" };

/** Статусы (как MAIL_STATUSES/TG_STATUSES в схемах; у чатов — то же множество). */
export const INBOX_STATUSES = ["Новое", "В работе", "Обработано"] as const;
export type InboxStatus = (typeof INBOX_STATUSES)[number];

/** Значения «Кто отвечает» (значения совпадают с conversationMode). */
export type InboxResponder = "ai" | "human" | "reading";

/** Подписи «Кто отвечает» — те же тексты, что у чипа режима диалога (MODE_META). */
export const INBOX_RESPONDER_LABELS: Record<InboxResponder, string> = {
  ai: "ИИ",
  human: "Менеджер",
  reading: "ИИ в режиме чтения"
};

/** Строка единого списка: проекция записи одного из источников. */
export interface ConversationListItem {
  /** Составной ключ строки: «<источник>:<id записи>». */
  key: string;
  source: InboxSource;
  /** id записи в её прежнем хранилище (conversations / emails / tg-messages). */
  id: string;
  /** Контакт: contactName чата, отправитель письма или Telegram. */
  contact: string;
  /** Превью последнего сообщения (тема письма, текст Telegram). */
  preview: string;
  /** Момент последнего события, мс с эпохи (для сортировки — новые сверху). */
  at: number;
  /** Готовая подпись времени строки (прежнее отображение каждого источника). */
  timeText: string;
  status: InboxStatus;
  responder: InboxResponder;
}

/**
 * Время чата в мс: ISO-метка (этап 31, nowStamp) и числовые строки парсятся как есть;
 * «настенное» «ЧЧ:ММ» (демо-сид и старые записи) распознать моментом нельзя — возвращается 0:
 * такие строки идут вниз списка, а между собой сохраняют прежний порядок коллекции
 * (сортировка стабильна). Нераспознанное — тоже 0.
 */
export function chatTimeMs(lastTime: string | null | undefined): number {
  if (!lastTime) return 0;
  if (/^\d{12,}$/.test(lastTime)) return Number(lastTime);
  const iso = Date.parse(lastTime);
  return Number.isFinite(iso) ? iso : 0;
}

/** Подпись времени письма/Telegram: «ДД.ММ ЧЧ:ММ» (момент известен точно). */
function msTimeLabel(ms: number): string {
  return new Date(ms).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Адаптер чатов: контакты, превью, статус (нет поля — «Новое») и режим из прежнего хранилища. */
export function inboxFromChats(conversations: readonly Conversation[]): ConversationListItem[] {
  return conversations.map((c) => ({
    key: `chat:${c.id}`,
    source: "chat",
    id: c.id,
    contact: c.contactName,
    preview: c.lastPreview || "—",
    at: chatTimeMs(c.lastTime),
    timeText: formatLocalHM(c.lastTime) || "—",
    status: INBOX_STATUSES.includes((c.status ?? "Новое") as InboxStatus) ? ((c.status ?? "Новое") as InboxStatus) : "Новое",
    responder: c.mode
  }));
}

/** Адаптер писем: отправитель как контакт, тема как превью, статус из прежнего поля. */
export function inboxFromEmails(emails: readonly Email[]): ConversationListItem[] {
  return emails.map((m) => ({
    key: `mail:${m.id}`,
    source: "mail",
    id: m.id,
    contact: m.from,
    preview: m.subject ?? "(без темы)",
    at: m.date,
    timeText: msTimeLabel(m.date),
    status: m.status,
    responder: (m.responder ?? "ai") as InboxResponder
  }));
}

/** Адаптер Telegram: отправитель как контакт, текст как превью, статус из прежнего поля. */
export function inboxFromTelegram(messages: readonly TgMessage[]): ConversationListItem[] {
  return messages.map((m) => ({
    key: `telegram:${m.id}`,
    source: "telegram",
    id: m.id,
    contact: m.from,
    preview: m.text ?? "(медиа без текста)",
    at: m.date,
    timeText: msTimeLabel(m.date),
    status: m.status,
    responder: (m.responder ?? "ai") as InboxResponder
  }));
}

/** Имя канала чата по id справочника (для глифа в строке списка). */
export function chatChannelName(conv: Conversation, channels: readonly Channel[]): string | undefined {
  return channels.find((ch) => ch.id === conv.channel)?.name;
}

/** Объединение источников, новые сверху. Вход не мутируется, порядок при равном времени — чаты, письма, Telegram. */
export function buildUnifiedInbox(parts: {
  chats?: readonly Conversation[];
  emails?: readonly Email[];
  telegram?: readonly TgMessage[];
}): ConversationListItem[] {
  const order: Record<InboxSource, number> = { chat: 0, mail: 1, telegram: 2 };
  return [
    ...inboxFromChats(parts.chats ?? []),
    ...inboxFromEmails(parts.emails ?? []),
    ...inboxFromTelegram(parts.telegram ?? [])
  ].sort((a, b) => b.at - a.at || order[a.source] - order[b.source]);
}

/** Фильтр списка: канал («all» — все) и статус («all» — любой). Чистая функция. */
export function filterUnifiedInbox(
  items: readonly ConversationListItem[],
  source: InboxSource | "all",
  status: InboxStatus | "all"
): ConversationListItem[] {
  return items.filter((it) => (source === "all" || it.source === source) && (status === "all" || it.status === status));
}

/**
 * Выбранная переписка должна принадлежать текущему видимому набору.
 * Если фильтр скрыл выбранную строку, показываем первую доступную; пустой список даёт null.
 */
export function resolveSelectedInboxItem(
  visible: readonly ConversationListItem[],
  selectedKey: string | null
): ConversationListItem | null {
  return visible.find((item) => item.key === selectedKey) ?? visible[0] ?? null;
}

/* ------------------------------------------------------- подпункты «Диалогов» (R6, блок B) */

/** Семантические фильтры подпунктов сайдбара. «mine» в списке нет: поля назначения в данных
 *  нет (lib/selectors/nav-indicators.ts) — честный фильтр «Мои» не существует, строка скрыта. */
export type InboxSemanticFilter = "need-human" | "unanswered";

/**
 * «Требуют человека»: тот же предикат, что у счётчика countDialogsNeedHuman —
 * «Менеджер отвечает»/эскалация (responder human) и не «Обработано».
 */
export function filterInboxNeedHuman(items: readonly ConversationListItem[]): ConversationListItem[] {
  return items.filter((it) => it.responder === "human" && it.status !== "Обработано");
}

/**
 * «Без ответа»: тот же предикат, что у счётчика countDialogsUnanswered — по сырью источников:
 * чат — последнее сообщение от клиента и не «Обработано»; письмо/Telegram — статус «Новое»
 * (поле «ответ отправлен» не хранится, «В работе» честно не утверждает ни того, ни другого).
 * Возвращает подмножество items по составному ключу.
 */
export function filterInboxUnanswered(
  items: readonly ConversationListItem[],
  parts: { chats?: readonly Conversation[]; emails?: readonly Email[]; telegram?: readonly TgMessage[] }
): ConversationListItem[] {
  const keys = new Set<string>();
  for (const c of parts.chats ?? []) {
    const last = c.messages[c.messages.length - 1];
    if (last && last.from === "client" && (c.status ?? "Новое") !== "Обработано") keys.add(`chat:${c.id}`);
  }
  for (const e of parts.emails ?? []) if (e.status === "Новое") keys.add(`mail:${e.id}`);
  for (const m of parts.telegram ?? []) if (m.status === "Новое") keys.add(`telegram:${m.id}`);
  return items.filter((it) => keys.has(it.key));
}
