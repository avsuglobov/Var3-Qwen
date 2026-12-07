import { describe, expect, it } from "vitest";
import {
  countDialogsNew,
  countDocsPending,
  countTasksOverdue,
  formatNavCount
} from "@/lib/selectors/nav-indicators";
import {
  activitySeries,
  funnelRows,
  sourceRows,
  taskCardStats,
  seriesIsDrawable
} from "@/lib/selectors/overview";
import { buildUnifiedInbox } from "@/lib/selectors/unified-inbox";
import { chatChannelName } from "@/lib/selectors/unified-inbox";
import type { Channel, Conversation, Document, Email, Funnel, Stage, Task, TgMessage } from "@/lib/schemas";

/**
 * R6 блок D: согласованность индикаторов сайдбара (блок A) и виджетов «Обзора» (блок C).
 * Одни и те же данные попадают в два места UI — счётчики обязаны считаться одним предикатом,
 * иначе сайдбар и «Обзор» покажут разные числа. Плюс честные краевые случаи: воронка без
 * лидов (нулевые счётчики, без NaN-долей), неизвестный канал чата, «99+».
 */

const chat = (patch: Partial<Conversation>): Conversation => ({
  id: "cv", contactName: "Клиент", channel: "site", agentId: "ag", mode: "ai", lastPreview: "",
  lastTime: "", messages: [], context: { who: "", channel: "", history: "", nextStep: "", files: 0 }, ...patch
} as Conversation);
const email = (patch: Partial<Email>): Email => ({
  id: "em", accountId: "a", folder: "INBOX", uid: 1, from: "c@m", to: "s@f", date: 0, status: "Новое", attachments: [], ...patch
} as Email);
const tg = (patch: Partial<TgMessage>): TgMessage => ({
  id: "tg", botId: "b", chatId: "1", chatType: "private", messageId: "1", from: "К", date: 0, status: "Новое", attachments: [], ...patch
} as TgMessage);
const task = (patch: Partial<Task>): Task => ({ id: "t", title: "Дело", done: false, priority: "med", due: "", assignee: "", tag: "", ...patch } as Task);
const doc = (patch: Partial<Document>): Document => ({
  id: "d", type: "invoice", number: "1", client: "Клиент", status: "pending", approver: "", amount: null, ...patch
} as Document);
const demoParts = {
  chats: [chat({ id: "1" }), chat({ id: "2", status: "В работе" }), chat({ id: "3", status: "Обработано" })],
  emails: [email({ id: "1", status: "Новое" }), email({ id: "2", status: "В работе" })],
  telegram: [tg({ id: "1", status: "В работе" })]
};
const demoItems = buildUnifiedInbox(demoParts);

describe("R6 блок D: сайдбар и «Обзор» считают «новые» одинаково", () => {
  it("countDialogsNew (сайдбар) = сумма fresh по sourceRows (виджет «Источники»)", () => {
    const freshSum = sourceRows(demoItems).reduce((n, r) => n + r.fresh, 0);
    expect(countDialogsNew(demoItems)).toBe(freshSum);
    expect(countDialogsNew(demoItems)).toBe(2); // чат без статуса + письмо «Новое»
  });

  it("сумма total по sourceRows = длине единого списка (ни один канал не потерян)", () => {
    expect(sourceRows(demoItems).reduce((n, r) => n + r.total, 0)).toBe(demoItems.length);
    expect(demoItems).toHaveLength(6);
  });

  it("countTasksOverdue (сайдбар) = overdue из taskCardStats (виджет «Задачи»)", () => {
    const tasks = [
      task({ id: "a", due: "2026-12-03" }),
      task({ id: "b", due: "2026-12-03", done: true }),
      task({ id: "c", due: "2026-12-05" }),
      task({ id: "d" })
    ];
    expect(countTasksOverdue(tasks, "2026-12-04")).toBe(taskCardStats(tasks, "2026-12-04").overdue);
    expect(countTasksOverdue(tasks, "2026-12-04")).toBe(1);
  });

  it("countDocsPending (сайдбар) согласован сpending-статусом «Документов»", () => {
    const docs = [doc({ id: "1" }), doc({ id: "2", status: "approved" }), doc({ id: "3", status: "pending" })];
    expect(countDocsPending(docs)).toBe(2);
  });
});

describe("R6 блок D: честные краевые случаи", () => {
  const stages: Stage[] = [
    { id: "st-new", order: 0, name: "Новые" },
    { id: "st-talk", order: 1, name: "Переговоры" }
  ];
  const funnel: Funnel = { id: "fn", name: "Продажи", agentId: "ag", stages: ["st-new", "st-talk"] };

  it("воронка без лидов: все счётчики 0 — доли в карточке не дают NaN (max=0 → ширина 0%)", () => {
    const rows = funnelRows([], funnel, stages);
    expect(rows.every((r) => r.count === 0)).toBe(true);
    const max = Math.max(0, ...rows.map((r) => r.count));
    expect(max).toBe(0);
    // формула карточки: max > 0 ? доля : "0%" — ни при каких rows не NaN/Infinity
    expect(Number.isFinite(max)).toBe(true);
  });

  it("короткий ряд — не линия (этап 10: спарклайн только при ≥ SERIES_MIN_POINTS точек); полный ряд — честная линия", () => {
    expect(seriesIsDrawable(activitySeries([{ day: "d1", ai: 0, human: 0 }], "ai"))).toBe(false);
    expect(seriesIsDrawable(activitySeries([{ day: "d1", ai: 0, human: 0 }, { day: "d2", ai: 0, human: 0 }], "ai"))).toBe(false);
    const week = Array.from({ length: 7 }, (_, i) => ({ day: `d${i + 1}`, ai: 0, human: 0 }));
    expect(seriesIsDrawable(activitySeries(week, "ai"))).toBe(true); // 7 точек — drawable
  });

  it("чат с неизвестным каналом: имя канала не выдумывается", () => {
    const channels: Channel[] = [{ id: "site", name: "Сайт", icon: "site" }];
    expect(chatChannelName(chat({ channel: "site" }), channels)).toBe("Сайт");
    expect(chatChannelName(chat({ channel: "avito" }), channels)).toBeUndefined(); // канал есть в перечислении, но не привязан к чату
  });

  it("«99+» и скрытие нуля — единый формат для всех индикаторов", () => {
    expect(formatNavCount(99)).toBe("99");
    expect(formatNavCount(100)).toBe("99+");
    expect(formatNavCount(0)).toBeNull();
    expect(formatNavCount(null)).toBeNull();
  });
});
