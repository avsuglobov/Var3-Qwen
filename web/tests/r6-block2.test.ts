import { describe, expect, it } from "vitest";
import {
  buildUnifiedInbox,
  filterInboxNeedHuman,
  filterInboxUnanswered,
  type ConversationListItem
} from "@/lib/selectors/unified-inbox";
import { countDialogsNeedHuman, countDialogsUnanswered } from "@/lib/selectors/nav-indicators";
import { ru } from "@/lib/i18n/ru";
import { userRoleLabel } from "@/lib/constants";
import type { Conversation, Email, TgMessage } from "@/lib/schemas";

/**
 * R6, блок B: семантические фильтры подпунктов «Диалогов» (сайдбар → /dialogs?filter=…).
 * Инвариант: фильтр и счётчик сайдбара считают одно и то же (одинаковый предикат) — иначе
 * подпункт показывал бы число, с которым список не совпадает. Словарь сайдбара — без капса.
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

const fixture = () => [
  // чат «Менеджер отвечает», не обработан — need-human и unanswered (последнее — от клиента)
  chat({ id: "cv-h", mode: "human", messages: [{ from: "client", text: "Здравствуйте" }] } as Partial<Conversation> as Conversation),
  // чат у ИИ, последнее от клиента — unanswered
  chat({ id: "cv-a", mode: "ai", messages: [{ from: "ai", text: "Ответ" }, { from: "client", text: "А если так?" }] } as Partial<Conversation> as Conversation),
  // чат обработан менеджером — ни туда, ни туда
  chat({ id: "cv-done", mode: "human", status: "Обработано", messages: [{ from: "client", text: "?" }] } as Partial<Conversation> as Conversation),
  // письмо «Новое» — need-human нет (отвечает ИИ), unanswered да
  email({ id: "em-new" }),
  // письмо «В работе» — не считается без ответа (честно: неизвестно, отвечено ли)
  email({ id: "em-wip", status: "В работе" }),
  // Telegram «Новое»
  tg({ id: "tg-new", status: "Новое" })
];

describe("R6 блок B: фильтры подпунктов «Диалогов»", () => {
  const chats = fixture().slice(0, 3) as Conversation[];
  const emails = [fixture()[3] as Email, fixture()[4] as Email];
  const telegram = [fixture()[5] as TgMessage];

  it("need-human: список совпадает со счётчиком сайдбара (mode/responder human, не «Обработано»)", () => {
    const items = buildUnifiedInbox({ chats, emails, telegram });
    const filtered = filterInboxNeedHuman(items);
    expect(filtered.map((i) => i.key).sort()).toEqual(["chat:cv-h"]);
    expect(filtered.length).toBe(countDialogsNeedHuman(items));
  });

  it("unanswered: список совпадает со счётчиком (чат — последнее от клиента; письмо/Telegram — «Новое»)", () => {
    const items = buildUnifiedInbox({ chats, emails, telegram });
    const filtered = filterInboxUnanswered(items, { chats, emails, telegram });
    expect(filtered.map((i) => i.key).sort()).toEqual(["chat:cv-a", "chat:cv-h", "mail:em-new", "telegram:tg-new"]);
    expect(filtered.length).toBe(countDialogsUnanswered({ chats, emails, telegram }));
  });

  it("обработанный менеджером чат не возвращается ни одним фильтром", () => {
    const items = buildUnifiedInbox({ chats: [fixture()[2] as Conversation], emails: [], telegram: [] });
    expect(filterInboxNeedHuman(items)).toHaveLength(0);
    expect(filterInboxUnanswered(items, { chats: [fixture()[2] as Conversation] })).toHaveLength(0);
  });

  it("compose с пустыми источниками: фильтры пусты, а не undefined (интерфейс скрывает строки сам)", () => {
    const items = buildUnifiedInbox({});
    expect(filterInboxNeedHuman(items)).toHaveLength(0);
    expect(filterInboxUnanswered(items, {})).toHaveLength(0);
  });

  it("словарь сайдбара: подписи без капса и полные (пилюли и строки подпунктов)", () => {
    expect(ru.sidebar.subNeedHuman).toBe("Требуют человека");
    expect(ru.sidebar.subUnanswered).toBe("Без ответа");
    expect(ru.sidebar.create).toBe("Создать");
    expect(userRoleLabel("admin")).toBe("Администратор");
  });

  it("подпункт «Мои» не существует: типа фильтра mine нет, строки словаря тоже нет", () => {
    // Честность (блок A): поля назначения в данных нет — фильтр не выдумывается.
    expect("subMine" in ru.sidebar).toBe(false);
    const items = buildUnifiedInbox({ chats, emails: [], telegram: [] });
    expect((items as ConversationListItem[]).every((i) => !("assignee" in i))).toBe(true);
  });
});
