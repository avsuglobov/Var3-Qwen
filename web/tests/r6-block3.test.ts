import { describe, expect, it } from "vitest";
import {
  activitySeries,
  funnelRows,
  seriesIsDrawable,
  sourceRows,
  taskCardStats
} from "@/lib/selectors/overview";
import { buildUnifiedInbox } from "@/lib/selectors/unified-inbox";
import type { ActivityPoint, Conversation, Email, Funnel, Lead, Stage, Task, TgMessage } from "@/lib/schemas";

/**
 * R6, блок C: виджеты «Обзора» — воронка, источники, задачи, спарклайны. Правила честности:
 * стадия без записи в справочнике не показывается; «новые» у источников считаются тем же
 * предикатом, что у сайдбара; спарклайн drawable только при ≥2 точках (одна точка — не линия);
 * ряды KPI — только из активности (реальные даты сообщений), «настенные» времена сида ряд не дают.
 */

const lead = (patch: Partial<Lead>): Lead => ({
  id: "LD-1",
  name: "Клиент",
  channel: "web",
  stageId: "st-new",
  funnelId: "fn-1",
  agentId: "ag-1",
  value: null,
  lastActivity: "",
  note: "",
  events: [],
  ...patch
} as Lead);

const stage = (id: string, order: number, name = id): Stage => ({ id, order, name });

const funnel: Funnel = {
  id: "fn-1",
  name: "Продажи",
  agentId: "ag-1",
  stages: ["st-new", "st-talk", "st-won"]
};

describe("R6 блок C: воронка «Обзора»", () => {
  const stages = [stage("st-new", 0, "Новые"), stage("st-talk", 1, "Переговоры"), stage("st-won", 2, "Выиграно")];

  it("лиды воронки раскладываются по стадиям в порядке funnel.stages", () => {
    const leads = [
      lead({ id: "a", stageId: "st-new" }),
      lead({ id: "b", stageId: "st-talk" }),
      lead({ id: "c", stageId: "st-talk" }),
      lead({ id: "d", stageId: "st-won" })
    ];
    expect(funnelRows(leads, funnel, stages)).toEqual([
      { id: "st-new", name: "Новые", count: 1 },
      { id: "st-talk", name: "Переговоры", count: 2 },
      { id: "st-won", name: "Выиграно", count: 1 }
    ]);
  });

  it("лид другой воронки не попадает в счётчик", () => {
    const leads = [lead({ id: "x", funnelId: "fn-other", stageId: "st-new" })];
    expect(funnelRows(leads, funnel, stages)[0].count).toBe(0);
  });

  it("стадия без записи в справочнике не показывается (без выдуманных имён)", () => {
    const f: Funnel = { ...funnel, stages: ["st-new", "st-ghost"] };
    const rows = funnelRows([lead({ id: "a" })], f, stages);
    expect(rows.map((r) => r.id)).toEqual(["st-new"]);
  });
});

describe("R6 блок C: источники «Обзора»", () => {
  const chat = (patch: Partial<Conversation>): Conversation => ({
    id: "cv", contactName: "Клиент", channel: "web", agentId: "ag", mode: "ai", lastPreview: "",
    lastTime: "", messages: [], context: { who: "", channel: "", history: "", nextStep: "", files: 0 }, ...patch
  } as Conversation);
  const email = (patch: Partial<Email>): Email => ({
    id: "em", accountId: "a", folder: "INBOX", uid: 1, from: "c@m", to: "s@f", date: 0, status: "Новое", attachments: [], ...patch
  } as Email);
  const tg = (patch: Partial<TgMessage>): TgMessage => ({
    id: "tg", botId: "b", chatId: "1", chatType: "private", messageId: "1", from: "К", date: 0, status: "В работе", attachments: [], ...patch
  } as TgMessage);

  it("всего и «новых» по каналам; у чата без статуса — честное «Новое»", () => {
    const items = buildUnifiedInbox({
      chats: [chat({ id: "1" }), chat({ id: "2", status: "Обработано" })],
      emails: [email({ id: "1" })],
      telegram: [tg({ id: "1" })]
    });
    const rows = sourceRows(items);
    expect(rows.find((r) => r.source === "chat")).toEqual({ source: "chat", label: "Чаты", total: 2, fresh: 1 });
    expect(rows.find((r) => r.source === "mail")).toEqual({ source: "mail", label: "Почта", total: 1, fresh: 1 });
    expect(rows.find((r) => r.source === "telegram")).toEqual({ source: "telegram", label: "Telegram", total: 1, fresh: 0 });
  });

  it("пустые источники — нули, а не undefined (канал существует)", () => {
    expect(sourceRows([]).every((r) => r.total === 0 && r.fresh === 0)).toBe(true);
  });
});

describe("R6 блок C: задачи «Обзора»", () => {
  const task = (patch: Partial<Task>): Task => ({ id: "t", title: "Дело", done: false, priority: "med", due: "", assignee: "", tag: "", ...patch } as Task);

  it("активные / на сегодня / просроченные (строки YYYY-MM-DD)", () => {
    const tasks = [
      task({ id: "a" }),
      task({ id: "b", due: "2026-12-04" }),
      task({ id: "c", due: "2026-12-03" }),
      task({ id: "d", due: "2026-12-01", done: true })
    ];
    expect(taskCardStats(tasks, "2026-12-04")).toEqual({ active: 3, today: 1, overdue: 1 });
  });

  it("все выполнены — нули (карточка переходит в empty по tasks.length=0)", () => {
    expect(taskCardStats([task({ done: true })], "2026-12-04")).toEqual({ active: 0, today: 0, overdue: 0 });
  });
});

describe("R6 блок C: спарклайны KPI", () => {
  const points: ActivityPoint[] = [
    { day: "2026-11-28", ai: 0, human: 1 },
    { day: "2026-11-29", ai: 2, human: 0 },
    { day: "2026-11-30", ai: 1, human: 1 }
  ];

  it("ряд берётся из активности по ключу; отрицательные не приходят (min 0 в схеме)", () => {
    expect(activitySeries(points, "ai")).toEqual([0, 2, 1]);
    expect(activitySeries(points, "human")).toEqual([1, 0, 1]);
  });

  it("ряд короче SERIES_MIN_POINTS — не линия (этап 10 A4.3); полный ряд drawable", () => {
    expect(seriesIsDrawable([1])).toBe(false);
    expect(seriesIsDrawable([])).toBe(false);
    expect(seriesIsDrawable([0, 0, 0])).toBe(false); // 3 точки — ещё шум, спарклайна нет
    expect(seriesIsDrawable([0, 0, 0, 0, 0, 0, 0])).toBe(true); // 7 точек — честная нулевая линия допустима
  });
});
