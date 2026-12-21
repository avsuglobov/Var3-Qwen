import { describe, expect, it } from "vitest";
import {
  buildUnifiedInbox,
  chatTimeMs,
  filterUnifiedInbox,
  resolveSelectedInboxItem,
  inboxFromChats,
  inboxFromEmails,
  inboxFromTelegram,
  INBOX_SOURCE_LABELS,
  INBOX_STATUSES
} from "@/lib/selectors/unified-inbox";
import type { Conversation, Email, TgMessage } from "@/lib/schemas";

/**
 * R5, пункт 5: единый список «Диалогов» — view-model ConversationListItem и адаптеры трёх
 * источников. Статусы остаются в прежних хранилищах (адаптеры только проецируют), общий
 * стор не вводится; вебхуки и события шины в списке отсутствуют по конструкции.
 */

const chat = (patch: Partial<Conversation>): Conversation => ({
  id: "cv-1",
  contactName: "Клиент А",
  channel: "telegram",
  agentId: "ag-1",
  mode: "ai",
  lastPreview: "Привет",
  lastTime: "2026-12-01T10:00:00Z",
  messages: [],
  context: { who: "", channel: "", history: "", nextStep: "", files: 0 },
  ...patch
} as Conversation);

const email = (patch: Partial<Email>): Email => ({
  id: "em-1",
  accountId: "acc",
  folder: "INBOX",
  uid: 1,
  from: "client@mail.ru",
  to: "sales@firm.ru",
  date: 1_700_000_000_000,
  status: "Новое",
  attachments: [],
  ...patch
} as Email);

const tg = (patch: Partial<TgMessage>): TgMessage => ({
  id: "tg-1",
  botId: "bot",
  chatId: "555",
  chatType: "private",
  messageId: "42",
  from: "Клиент Т",
  date: 1_700_000_100_000,
  status: "В работе",
  attachments: [],
  ...patch
} as TgMessage);

describe("единый список Диалогов (R5, пункт 5)", () => {
  it("адаптер чатов: контакт, превью, статус по умолчанию «Новое», режим — «Кто отвечает»", () => {
    const [row] = inboxFromChats([chat({})]);
    expect(row?.key).toBe("chat:cv-1");
    expect(row?.source).toBe("chat");
    expect(row?.contact).toBe("Клиент А");
    expect(row?.preview).toBe("Привет");
    expect(row?.status).toBe("Новое");
    expect(row?.responder).toBe("ai");
    expect(row?.timeText ?? "").toMatch(/^\d{2}:\d{2}$/); // местное время ПК из ISO-метки
  });

  it("адаптер чатов: сохранённый статус читается; неизвестное значение — честное «Новое»", () => {
    expect(inboxFromChats([chat({ status: "В работе" })])[0]?.status).toBe("В работе");
    expect(inboxFromChats([chat({ status: "Обработано" })])[0]?.status).toBe("Обработано");
    // мусор в поле (вне INBOX_STATUSES) не попадает в список
    expect(inboxFromChats([chat({ status: "мусор" as unknown as Conversation["status"] })])[0]?.status).toBe("Новое");
  });

  it("адаптеры писем и Telegram: статус из прежнего поля, responder без поля — «ai»", () => {
    const mail = inboxFromEmails([email({})])[0];
    const message = inboxFromTelegram([tg({})])[0];
    expect(mail?.source).toBe("mail");
    expect(mail?.status).toBe("Новое");
    expect(mail?.responder).toBe("ai");
    expect(mail?.contact).toBe("client@mail.ru");
    expect(message?.source).toBe("telegram");
    expect(message?.status).toBe("В работе");
    expect(message?.responder).toBe("ai");
    expect(inboxFromEmails([email({ responder: "human" })])[0]?.responder).toBe("human");
    expect(inboxFromTelegram([tg({ responder: "reading" })])[0]?.responder).toBe("reading");
  });

  it("объединение: новые сверху (письмо и Telegram по дате, чат по ISO-метке)", () => {
    const items = buildUnifiedInbox({
      chats: [chat({ lastTime: "2025-06-01T09:00:00Z" })], // старше письма
      emails: [email({ date: 1_760_000_000_000 })], // ≈ 2025-10-09
      telegram: [tg({ date: 1_764_000_000_000 })] // ≈ 2025-11-27 — новее всех
    });
    expect(items.map((i) => i.source)).toEqual(["telegram", "mail", "chat"]);
    // при равном времени порядок стабильный: чаты → письма → Telegram
    const tied = buildUnifiedInbox({ chats: [chat({ lastTime: new Date(5).toISOString() })], emails: [email({ date: 5 })], telegram: [tg({ date: 5 })] });
    expect(tied.map((i) => i.source)).toEqual(["chat", "mail", "telegram"]);
  });

  it("настенное время демо-сида («ЧЧ:ММ») не распознаётся моментом — порядок чатов сохраняется", () => {
    const rows = inboxFromChats([chat({ id: "a", lastTime: "13:02" }), chat({ id: "b", lastTime: "09:30" })]);
    expect(rows.every((r) => r.at === 0)).toBe(true);
    expect(rows.every((r) => /^\d{2}:\d{2}$/.test(r.timeText))).toBe(true);
    const merged = buildUnifiedInbox({ chats: [chat({ id: "a", lastTime: "13:02" }), chat({ id: "b", lastTime: "09:30" })] });
    expect(merged.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("фильтры: канал и статус — независимо; «all» снимает", () => {
    const items = buildUnifiedInbox({
      chats: [chat({ id: "c1", status: "Новое" }), chat({ id: "c2", status: "В работе" })],
      emails: [email({ id: "e1", status: "Новое" })],
      telegram: [tg({ id: "t1", status: "Обработано" })]
    });
    expect(filterUnifiedInbox(items, "all", "all")).toHaveLength(4);
    expect(filterUnifiedInbox(items, "chat", "all").map((i) => i.id)).toEqual(["c1", "c2"]);
    expect(filterUnifiedInbox(items, "all", "Новое").map((i) => i.id)).toEqual(["c1", "e1"]);
    expect(filterUnifiedInbox(items, "mail", "Новое").map((i) => i.id)).toEqual(["e1"]);
    expect(filterUnifiedInbox(items, "telegram", "Новое")).toEqual([]);
  });

  it("константы: источники и статусы совпадают с прежними схемами", () => {
    expect(INBOX_STATUSES).toEqual(["Новое", "В работе", "Обработано"]);
    expect(Object.keys(INBOX_SOURCE_LABELS)).toEqual(["chat", "mail", "telegram"]);
    expect(INBOX_SOURCE_LABELS.mail).toBe("Почта");
    expect(INBOX_SOURCE_LABELS.telegram).toBe("Telegram");
    expect(INBOX_SOURCE_LABELS.chat).toBe("Чаты");
  });

  it("chatTimeMs: ISO и числовые строки парсятся, мусор — 0 (без падений)", () => {
    expect(chatTimeMs("2026-12-01T10:00:00Z")).toBe(Date.parse("2026-12-01T10:00:00Z"));
    expect(chatTimeMs("1700000000000")).toBe(1_700_000_000_000);
    expect(chatTimeMs("13:02")).toBe(0);
    expect(chatTimeMs("")).toBe(0);
    expect(chatTimeMs(null)).toBe(0);
    expect(chatTimeMs("мусор")).toBe(0);
  });

  it("вебхуки и события шины в список не входят: адаптеров для них нет по конструкции", () => {
    // Источники списка — ровно три коллекции переписки; «hook»/«events» не имеют адаптеров.
    const items = buildUnifiedInbox({});
    expect(items).toEqual([]);
  });
});


describe("выбор переписки в отфильтрованном списке", () => {
  const items = buildUnifiedInbox({
    chats: [chat({ id: "c1" }), chat({ id: "c2", lastTime: "2026-12-02T10:00:00Z" })],
    emails: [email({ id: "e1", date: 1_800_000_000_000 })]
  });

  it("сохраняет выбранную строку, пока она остаётся видимой", () => {
    const visible = filterUnifiedInbox(items, "chat", "all");
    expect(resolveSelectedInboxItem(visible, "chat:c2")?.key).toBe("chat:c2");
  });

  it("переключается на первую видимую строку, если фильтр скрыл выбранную", () => {
    const visible = filterUnifiedInbox(items, "mail", "all");
    expect(resolveSelectedInboxItem(visible, "chat:c2")?.key).toBe("mail:e1");
  });

  it("возвращает null, когда фильтр не оставил ни одной строки", () => {
    const visible = filterUnifiedInbox(items, "telegram", "all");
    expect(resolveSelectedInboxItem(visible, "chat:c2")).toBeNull();
  });

  it("при отсутствии прежнего выбора выбирает первую видимую строку", () => {
    expect(resolveSelectedInboxItem(items, null)?.key).toBe(items[0]?.key);
  });
});
