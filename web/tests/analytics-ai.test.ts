import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-analytics-ai-"));

import { beforeEach, describe, expect, it } from "vitest";
import type { CsatRequest } from "@/lib/integrations/types";
import type { Agent, Conversation, Lead } from "@/lib/schemas";
import { aiEffectiveness, leadHasBooking, type AiPeriodDays } from "@/lib/selectors/ai-analytics";
import { getServerStore } from "@/lib/server/store";
import { GET as analyticsGet } from "@/app/api/analytics/ai/route";

/**
 * Волна 4, Шаг 16 — «Эффективность ИИ» раздела «Аналитика»: чистая функция
 * aiEffectiveness (FRT ИИ vs человек, доля передач человеку, конверсия диалога в
 * онлайн-запись bookSlot, динамика CSAT, разбивка по AI-сотрудникам, фильтр периода)
 * и маршрут GET /api/analytics/ai?days=7|30|all. Честность метрик: сообщения без даты
 * (демо-фикстуры) из FRT и периодных выборок исключаются, отрицательные разницы не
 * считаются, каждый процент — с объёмом выборки, пустая метрика — null, а не ноль.
 */

let seq = 0;

const msg = (from: "client" | "ai" | "human", date: string | undefined, time: string, text = "реплика"): Conversation["messages"][number] => ({
  from,
  text,
  ...(date ? { date } : {}),
  time
});

function conv(over: Partial<Conversation> & { messages: Conversation["messages"] }): Conversation {
  seq += 1;
  return {
    id: `cv-ai-${seq}`,
    contactName: "Клиент теста",
    channel: "site",
    agentId: "ag-1",
    mode: "ai",
    lastPreview: over.messages[over.messages.length - 1]?.text ?? "",
    lastTime: over.messages[over.messages.length - 1]?.time ?? "12:00",
    context: { who: "", channel: "", history: "", nextStep: "", files: 0 },
    ...over
  } as Conversation;
}

const agent = (over: Partial<Agent> = {}): Agent => ({
  id: "ag-1",
  name: "Продажи ИИ",
  role: "sales",
  status: "active",
  monogram: "ПИ",
  summary: "",
  instruction: "",
  funnelId: null,
  channels: [],
  knowledge: [],
  funnel: [],
  approvals: [],
  ...over
} as Agent);

const lead = (over: Partial<Lead> = {}): Lead => ({
  id: `LD-ai-${seq}`,
  name: "Лид теста",
  channel: "site",
  stageId: "new",
  funnelId: "fn-sales",
  agentId: "ag-1",
  value: null,
  events: [],
  ...over
} as Lead);

/* ------------------------------------------------------------------ чистая функция */

describe("aiEffectiveness: FRT (ИИ vs человек)", () => {
  const now = Date.UTC(2026, 11, 11, 12, 0, 0);

  it("считает FRT по дате+времени: ИИ ответил первым — выборка ИИ, человек не попадает", () => {
    const r = aiEffectiveness({
      conversations: [
        conv({
          messages: [
            msg("client", "2026-12-11", "10:00"),
            msg("ai", "2026-12-11", "10:05"),
            msg("human", "2026-12-11", "10:20")
          ]
        })
      ],
      leads: [],
      csatRequests: [],
      agents: [agent()],
      days: 0,
      now
    });
    expect(r.frt.ai.sample).toBe(1);
    expect(r.frt.ai.medianMin).toBe(5);
    expect(r.frt.ai.avgMin).toBe(5);
    // Первый ответ был от ИИ — в FRT человека этот диалог не попадает
    expect(r.frt.human.sample).toBe(0);
    expect(r.frt.human.medianMin).toBeNull();
  });

  it("человек ответил первым — выборка человека; разница между днями считается", () => {
    const r = aiEffectiveness({
      conversations: [
        conv({
          messages: [msg("client", "2026-12-10", "23:50"), msg("human", "2026-12-11", "00:20")]
        })
      ],
      leads: [],
      csatRequests: [],
      agents: [agent()],
      days: 0,
      now
    });
    expect(r.frt.human.sample).toBe(1);
    expect(r.frt.human.medianMin).toBe(30);
    expect(r.frt.ai.sample).toBe(0);
  });

  it("медиана двух диалогов — среднее двух значений", () => {
    const r = aiEffectiveness({
      conversations: [
        conv({ messages: [msg("client", "2026-12-11", "10:00"), msg("ai", "2026-12-11", "10:02")] }),
        conv({ messages: [msg("client", "2026-12-11", "10:00"), msg("ai", "2026-12-11", "10:10")] })
      ],
      leads: [],
      csatRequests: [],
      agents: [agent()],
      days: 0,
      now
    });
    expect(r.frt.ai.sample).toBe(2);
    expect(r.frt.ai.medianMin).toBe(6);
  });

  it("сообщения без даты (демо) честно исключаются; отрицательная разница не считается", () => {
    const r = aiEffectiveness({
      conversations: [
        conv({ messages: [msg("client", undefined, "10:00"), msg("ai", undefined, "10:05")] }),
        conv({ messages: [msg("client", "2026-12-11", "15:00"), msg("ai", "2026-12-11", "14:00")] })
      ],
      leads: [],
      csatRequests: [],
      agents: [agent()],
      days: 0,
      now
    });
    expect(r.frt.ai.sample).toBe(0);
    expect(r.frt.ai.medianMin).toBeNull();
    expect(r.frt.ai.avgMin).toBeNull();
  });
});

describe("aiEffectiveness: передачи человеку и конверсия в запись (bookSlot)", () => {
  const now = Date.UTC(2026, 11, 11, 12, 0, 0);

  it("handoff: диалог с ответом ИИ и последующим ответом человека считается передачей", () => {
    const r = aiEffectiveness({
      conversations: [
        conv({ messages: [msg("client", "2026-12-11", "10:00"), msg("ai", "2026-12-11", "10:05"), msg("human", "2026-12-11", "10:30")] }),
        conv({ messages: [msg("client", "2026-12-11", "10:00"), msg("ai", "2026-12-11", "10:05")] })
      ],
      leads: [],
      csatRequests: [],
      agents: [agent()],
      days: 0,
      now
    });
    expect(r.aiDialogs).toBe(2);
    expect(r.handoffPercent).toBe(50);
    expect(r.handoffSample).toBe(2);
  });

  it("ответ человека до первого ответа ИИ передачей не считается", () => {
    const r = aiEffectiveness({
      conversations: [conv({ messages: [msg("human", "2026-12-11", "09:00"), msg("client", "2026-12-11", "10:00"), msg("ai", "2026-12-11", "10:05")] })],
      leads: [],
      csatRequests: [],
      agents: [agent()],
      days: 0,
      now
    });
    expect(r.handoffPercent).toBe(0);
    expect(r.handoffSample).toBe(1);
  });

  it("конверсия: диалог с лидом с онлайн-записью — записью; лид без записи — нет", () => {
    const booked = lead({ id: "LD-book", note: "Онлайн-запись на встречу 2026-12-15 14:00 (+7 999)", events: [{ t: "12:00", actor: "ai", text: "Создан из онлайн-записи: встреча" }] });
    const plain = lead({ id: "LD-plain" });
    const r = aiEffectiveness({
      conversations: [
        conv({ leadId: "LD-book", messages: [msg("client", "2026-12-11", "10:00"), msg("ai", "2026-12-11", "10:05")] }),
        conv({ leadId: "LD-plain", messages: [msg("client", "2026-12-11", "10:00"), msg("ai", "2026-12-11", "10:05")] }),
        conv({ messages: [msg("client", "2026-12-11", "10:00"), msg("ai", "2026-12-11", "10:05")] })
      ],
      leads: [booked, plain],
      csatRequests: [],
      agents: [agent()],
      days: 0,
      now
    });
    expect(leadHasBooking(booked)).toBe(true);
    expect(leadHasBooking(plain)).toBe(false);
    expect(r.bookingSample).toBe(2);
    expect(r.bookingPercent).toBe(50);
    expect(r.bookings).toBe(1);
  });

  it("запись видна и по событию лида без примечания (лид, дополненный бронью)", () => {
    const extended = lead({ id: "LD-ext", note: "", events: [{ t: "12:00", ts: now, actor: "ai", text: "Онлайн-запись на 2026-12-15 14:00 (событие в календаре)" }] });
    expect(leadHasBooking(extended)).toBe(true);
  });
});

describe("aiEffectiveness: фильтр периода и разбивка по сотрудникам", () => {
  const now = new Date("2026-12-11T12:00:00Z").getTime();

  it("диалоги старше окна и без даты в период не попадают; в «Всё» — попадают", () => {
    const convs = [
      conv({ messages: [msg("client", "2026-12-11", "10:00"), msg("ai", "2026-12-11", "10:05")] }),
      conv({ messages: [msg("client", "2026-11-01", "10:00"), msg("ai", "2026-11-01", "10:05")] }),
      conv({ messages: [msg("client", undefined, "10:00"), msg("ai", undefined, "10:05")] })
    ];
    const base = { conversations: convs, leads: [], csatRequests: [], agents: [agent()], now };
    const week = aiEffectiveness({ ...base, days: 7 });
    const all = aiEffectiveness({ ...base, days: 0 });
    expect(week.dialogs).toBe(1);
    expect(all.dialogs).toBe(3);
    // Демо-диалог без даты учитывается только в «Всё» — честная выборка периода
    expect(week.handoffSample).toBe(1);
    expect(all.handoffSample).toBe(3);
  });

  it("окно 30 дней включает диалоги последнего месяца", () => {
    const r = aiEffectiveness({
      conversations: [conv({ messages: [msg("client", "2026-11-20", "10:00"), msg("ai", "2026-11-20", "10:05")] })],
      leads: [],
      csatRequests: [],
      agents: [agent()],
      days: 30,
      now
    });
    expect(r.dialogs).toBe(1);
  });

  it("разбивка по AI-сотрудникам: диалоги, ответы, передачи, записи и CSAT на своего сотрудника", () => {
    const r = aiEffectiveness({
      conversations: [
        conv({ agentId: "ag-1", leadId: "LD-book", messages: [msg("client", "2026-12-11", "10:00"), msg("ai", "2026-12-11", "10:05"), msg("human", "2026-12-11", "10:30")] }),
        conv({ agentId: "ag-2", messages: [msg("client", "2026-12-11", "10:00"), msg("ai", "2026-12-11", "10:07")] })
      ],
      leads: [lead({ id: "LD-book", note: "Онлайн-запись 2026-12-15" })],
      csatRequests: [
        { token: "rt-a", channel: "widget", contactName: "Клиент", agentId: "ag-1", createdAt: now, score: 5, ratedAt: now },
        { token: "rt-b", channel: "widget", contactName: "Клиент", agentId: "ag-1", createdAt: now, score: 4, ratedAt: now }
      ] as CsatRequest[],
      agents: [agent(), agent({ id: "ag-2", name: "Поддержка ИИ", monogram: "ПД" })],
      days: 0,
      now
    });
    expect(r.byAgent).toHaveLength(2);
    const a1 = r.byAgent.find((row) => row.label === "Продажи ИИ");
    const a2 = r.byAgent.find((row) => row.label === "Поддержка ИИ");
    expect(a1).toMatchObject({ dialogs: 1, aiReplies: 1, humanReplies: 1, handoffs: 1, bookings: 1, csatRated: 2, csatAvg: 4.5 });
    expect(a2).toMatchObject({ dialogs: 1, aiReplies: 1, handoffs: 0, csatRated: 0, csatAvg: null });
  });

  it("динамика CSAT: дни по возрастанию, средний балл и число оценок", () => {
    const day = (h: number): number => new Date(2026, 11, 10 + h, 12, 0, 0).getTime();
    const r = aiEffectiveness({
      conversations: [],
      leads: [],
      csatRequests: [
        { token: "rt-1", channel: "widget", contactName: "К", createdAt: day(0), score: 5, ratedAt: day(0) },
        { token: "rt-2", channel: "widget", contactName: "К", createdAt: day(0), score: 3, ratedAt: day(0) },
        { token: "rt-3", channel: "widget", contactName: "К", createdAt: day(1), score: 4, ratedAt: day(1) }
      ] as CsatRequest[],
      agents: [agent()],
      days: 0,
      now
    });
    expect(r.csatByDay).toHaveLength(2);
    expect(r.csatByDay[0]).toMatchObject({ rated: 2, avg: 4 });
    expect(r.csatByDay[1]).toMatchObject({ rated: 1, avg: 4 });
  });

  it("пустые данные — честные нули и null вместо выдуманных метрик", () => {
    const r = aiEffectiveness({ conversations: [], leads: [], csatRequests: [], agents: [], days: 7, now });
    expect(r.dialogs).toBe(0);
    expect(r.handoffPercent).toBeNull();
    expect(r.bookingPercent).toBeNull();
    expect(r.csatByDay).toEqual([]);
    expect(r.byAgent).toEqual([]);
  });
});

/* ------------------------------------------------------------------ маршрут API */

describe("GET /api/analytics/ai", () => {
  beforeEach(async () => {
    process.env.AIWS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aiws-analytics-ai-route-"));
    process.env.AIWS_DB_DRIVER = "file";
    delete (globalThis as unknown as { __aiwsServerStore?: unknown }).__aiwsServerStore;
    await getServerStore().api.data.reset();
  });

  it("отдаёт метрики по данным хранилища воркспейса; параметр days принимает 7|30|all", async () => {
    const store = getServerStore().api;
    const today = new Date();
    const day = (offset: number): string => {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    const hhmm = (d: Date): string => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const created = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 10, 0, 0);
    await store.agents.create({
      id: "ag-1",
      name: "Продажи ИИ",
      role: "sales",
      status: "online",
      monogram: "ПИ",
      summary: "тест",
      instruction: "тест",
      funnelId: null,
      channels: [],
      knowledge: [],
      knowledgeScope: "all",
      knowledgeSourceIds: [],
      funnel: [],
      approvals: []
    });
    await store.leads.create(lead({ id: "LD-route", note: "Онлайн-запись на встречу" }));
    await store.conversations.create({
      id: "cv-route-1",
      contactName: "Клиент маршрута",
      channel: "site",
      agentId: "ag-1",
      mode: "ai",
      leadId: "LD-route",
      lastPreview: "вопрос",
      lastTime: hhmm(created),
      context: { who: "", channel: "", history: "", nextStep: "", files: 0 },
      messages: [
        { from: "client", text: "вопрос", date: day(0), time: "10:00" },
        { from: "ai", text: "ответ", date: day(0), time: "10:04" }
      ]
    } as Conversation);

    for (const days of ["7", "30", "all"]) {
      const res = await analyticsGet(new Request(`http://localhost/api/analytics/ai?days=${days}`));
      expect(res.status).toBe(200);
      const body = (await res.json()) as { dialogs: number; frt: { ai: { medianMin: number | null } }; bookings: number };
      expect(body.dialogs).toBe(1);
      expect(body.frt.ai.medianMin).toBe(4);
      expect(body.bookings).toBe(1);
    }
  });

  it("неизвестный параметр days трактуется как 7 дней (а не ошибкой)", async () => {
    const res = await analyticsGet(new Request("http://localhost/api/analytics/ai?days=999"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { period: AiPeriodDays };
    expect(body.period).toBe(7);
  });

  it("в открытом режиме (без auth-блока) маршрут доступен без сессии", async () => {
    const res = await analyticsGet(new Request("http://localhost/api/analytics/ai"));
    expect(res.status).toBe(200);
  });
});
