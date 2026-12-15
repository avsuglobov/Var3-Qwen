import type { Agent, Conversation, Lead } from "@/lib/schemas";
import type { CsatRequest } from "@/lib/integrations/types";

/**
 * «Эффективность ИИ» раздела «Аналитика» (Волна 4, Шаг 16) — чистые функции поверх
 * реальных данных хранилища, детерминированные и без LLM. Четыре метрики:
 *
 *  — FRT (first response time, время первого ответа): от первого сообщения клиента
 *    до первого ответа сотрудника; диалог попадает в группу «ИИ» или «человек»
 *    по тому, кто ответил первым. Считается только по сообщениям, у которых есть
 *    и дата («YYYY-MM-DD»), и время («HH:MM») — демо-сообщения без даты честно
 *    исключаются из выборки (sample), а не выдумывается значение;
 *  — доля передач человеку (handoff rate): среди диалогов периода, где ИИ отвечал,
 *    доля диалогов, в которых после ответа ИИ ответил человек;
 *  — конверсия диалога в онлайн-запись (bookSlot): среди диалогов периода с привязанным
 *    лидом — доля лидов с онлайн-записью (примечание/событие «Онлайн-запись» создаёт
 *    executeBooking, lib/server/booking.ts);
 *  — динамика CSAT: средний балл по дням (ratedAt ?? createdAt) за период.
 *
 * Фильтр периода — по имеющимся меткам времени: диалоги — по дате первого сообщения
 * клиента, лиды — по ts первого события. Записи без меток (демо-фикстуры) попадают
 * только в выбор «Всё» — периодная выборка честно показывает sample.
 */

/** Окно периода: 7 или 30 дней, 0 — без ограничения («Всё»). */
export type AiPeriodDays = 7 | 30 | 0;

export const AI_PERIODS: ReadonlyArray<{ days: AiPeriodDays; label: string }> = [
  { days: 7, label: "7 дней" },
  { days: 30, label: "30 дней" },
  { days: 0, label: "Всё" }
];

/** Метрика времени первого ответа по группе отвечающих. */
export interface FrtRow {
  /** Медиана, минут (целое) или null — выборка пуста. */
  medianMin: number | null;
  /** Среднее, минут (одна десятичная) или null. */
  avgMin: number | null;
  /** Диалогов учтено (оба сообщения с датой и временем). */
  sample: number;
}

export interface AiAgentRow {
  /** Имя сотрудника (или «Без сотрудника»). */
  label: string;
  /** Диалогов в периоде. */
  dialogs: number;
  /** Ответов ИИ. */
  aiReplies: number;
  /** Ответов человека. */
  humanReplies: number;
  /** Передач человеку (ответ человека после ответа ИИ). */
  handoffs: number;
  /** Диалогов с онлайн-записью лида. */
  bookings: number;
  /** Оценок CSAT (заявки с снимком сотрудника). */
  csatRated: number;
  /** Средний балл CSAT или null. */
  csatAvg: number | null;
}

/** Точка динамики CSAT: один день. */
export interface CsatDayPoint {
  /** День «YYYY-MM-DD». */
  day: string;
  /** Оценок за день. */
  rated: number;
  /** Средний балл дня или null. */
  avg: number | null;
}

export interface AiEffectiveness {
  period: AiPeriodDays;
  /** Диалогов в периоде (всего). */
  dialogs: number;
  /** Диалогов в периоде с ответом ИИ. */
  aiDialogs: number;
  /** FRT ИИ и человека; выборка может быть пустой — sample 0 и null. */
  frt: { ai: FrtRow; human: FrtRow };
  /** Доля передач человеку, % или null; sample — диалогов с ответом ИИ учтено. */
  handoffPercent: number | null;
  handoffSample: number;
  /** Конверсия диалога в онлайн-запись: % диалогов с лидом, завершившихся записью; sample — диалогов с лидом. */
  bookingPercent: number | null;
  bookingSample: number;
  /** Онлайн-записей (диалогов, чей лид получил бронь) за период. */
  bookings: number;
  /** Динамика CSAT по дням периода (только дни с оценками, по возрастанию). */
  csatByDay: CsatDayPoint[];
  /** Разбивка по AI-сотрудникам (только непустые строки, по числу диалогов). */
  byAgent: AiAgentRow[];
}

/* ------------------------------------------------------------ парсинг меток времени */

/** «HH:MM» → минуты от полуночи; null — не время. */
function minutesOf(time: string | undefined | null): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((time ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** «YYYY-MM-DD» «HH:MM» → минуты от начала эпохи (для разницы между днями); null — не пара. */
function epochMinutesOf(date: string | undefined | null, time: string | undefined | null): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec((date ?? "").trim());
  const mins = minutesOf(time);
  if (!d || mins === null) return null;
  const ms = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]));
  if (Number.isNaN(ms)) return null;
  return ms / 60_000 + mins;
}

/** Медиана списка (для чётной длины — среднее двух средних), минут; пусто — null. */
function medianOf(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : Math.round(((sorted[mid - 1]! + sorted[mid]!) / 2) * 10) / 10;
}

/* ------------------------------------------------------------ фильтр периода */

const DAY_MS = 24 * 60 * 60_000;

/** Начало окна периода (мс) или null — «всё». */
function periodStart(days: AiPeriodDays, now: number): number | null {
  if (days === 0) return null;
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime() - (days - 1) * DAY_MS;
}

/** «YYYY-MM-DD» → мс начала дня (UTC); null — не дата. */
function dayToMs(date: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!d) return null;
  const ms = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]));
  return Number.isNaN(ms) ? null : ms;
}

/** Дата диалога для фильтра периода — дата первого сообщения клиента; null — нет метки. */
function conversationDayMs(conv: Conversation): number | null {
  const firstClient = conv.messages.find((m) => m.from === "client");
  if (!firstClient?.date) return null;
  return dayToMs(firstClient.date);
}

/* ------------------------------------------------------------ признаки booking / handoff */

/** Лид создан/дополнен онлайн-записью (маркер executeBooking — «Онлайн-запись»). */
export function leadHasBooking(lead: Lead | undefined | null): boolean {
  if (!lead) return false;
  if ((lead.note ?? "").includes("Онлайн-запись")) return true;
  return lead.events.some((e) => e.text.includes("Онлайн-запись"));
}

/** Диалог «передан человеку»: после первого ответа ИИ есть ответ человека. */
function conversationHandedOff(messages: Conversation["messages"]): boolean {
  let aiReplied = false;
  for (const m of messages) {
    if (m.from === "ai") aiReplied = true;
    if (m.from === "human" && aiReplied) return true;
  }
  return false;
}

/* ------------------------------------------------------------ основная функция */

function frtRowOf(values: readonly number[]): FrtRow {
  if (values.length === 0) return { medianMin: null, avgMin: null, sample: 0 };
  const avg = Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
  return { medianMin: Math.round(medianOf(values) as number), avgMin: avg, sample: values.length };
}

/**
 * Эффективность ИИ по данным воркспейса. now — опорный момент «сейчас» (мс) для окна
 * периода; agents — справочник имён сотрудников. Все счётчики честные: выборка рядом
 * с каждым процентом, пустые метрики — null, а не ноль.
 */
export function aiEffectiveness(input: {
  conversations: readonly Conversation[];
  leads: readonly Lead[];
  csatRequests: readonly CsatRequest[];
  agents: readonly Agent[];
  days: AiPeriodDays;
  now: number;
}): AiEffectiveness {
  const { conversations, leads, csatRequests, agents, days, now } = input;
  const start = periodStart(days, now);
  const inPeriod = (ms: number | null): boolean => ms === null ? start === null : (start === null ? true : ms >= start);

  const leadById = new Map(leads.map((l) => [l.id, l]));
  const agentName = (id: string): string => agents.find((a) => a.id === id)?.name ?? "Без сотрудника";

  // Диалоги периода: с датой первого сообщения клиента — по окну; без даты — только «всё».
  const convs = conversations.filter((c) => inPeriod(conversationDayMs(c)));

  // FRT: первая реплика клиента → первый ответ сотрудника, группа по отвечающему.
  const frtAi: number[] = [];
  const frtHuman: number[] = [];
  let aiDialogs = 0;
  let handoffs = 0;
  let withLead = 0;
  let withBooking = 0;
  const perAgent = new Map<string, AiAgentRow>();
  const rowOf = (id: string): AiAgentRow => {
    let row = perAgent.get(id);
    if (!row) {
      row = { label: agentName(id), dialogs: 0, aiReplies: 0, humanReplies: 0, handoffs: 0, bookings: 0, csatRated: 0, csatAvg: null };
      perAgent.set(id, row);
    }
    return row;
  };

  for (const c of convs) {
    const row = rowOf(c.agentId || "none");
    row.dialogs += 1;
    const firstClientIdx = c.messages.findIndex((m) => m.from === "client");
    if (firstClientIdx >= 0) {
      const firstClient = c.messages[firstClientIdx]!;
      const employee = c.messages
        .slice(firstClientIdx + 1)
        .find((m) => m.from === "ai" || m.from === "human");
      if (employee) {
        const from = epochMinutesOf(firstClient.date, firstClient.time);
        const to = epochMinutesOf(employee.date, employee.time);
        // Отрицательная разница (несогласованные часы) честно не считается — не выдумываем.
        if (from !== null && to !== null && to >= from) {
          (employee.from === "ai" ? frtAi : frtHuman).push(to - from);
        }
      }
    }
    const aiReplies = c.messages.filter((m) => m.from === "ai").length;
    const humanReplies = c.messages.filter((m) => m.from === "human").length;
    row.aiReplies += aiReplies;
    row.humanReplies += humanReplies;
    if (aiReplies > 0) {
      aiDialogs += 1;
      if (conversationHandedOff(c.messages)) {
        handoffs += 1;
        row.handoffs += 1;
      }
    }
    const lead = c.leadId ? leadById.get(c.leadId) : undefined;
    if (c.leadId) {
      withLead += 1;
      if (leadHasBooking(lead)) {
        withBooking += 1;
        row.bookings += 1;
      }
    }
  }

  // CSAT периода: по моменту оценки (ratedAt) или создания заявки.
  const csatInPeriod = csatRequests.filter((r) => inPeriod(r.ratedAt ?? r.createdAt));
  const rated = csatInPeriod.filter((r) => typeof r.score === "number");
  const byDay = new Map<string, number[]>();
  for (const r of rated) {
    const day = new Date(r.ratedAt ?? r.createdAt);
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    const list = byDay.get(key) ?? [];
    list.push(r.score as number);
    byDay.set(key, list);
  }
  const csatByDay: CsatDayPoint[] = [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([day, scores]) => ({ day, rated: scores.length, avg: Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 }));

  // Разбивка CSAT по сотрудникам (снимок agentId заявки) — в строки byAgent.
  const csatByAgent = new Map<string, number[]>();
  for (const r of rated) {
    if (!r.agentId) continue;
    const list = csatByAgent.get(r.agentId) ?? [];
    list.push(r.score as number);
    csatByAgent.set(r.agentId, list);
  }
  for (const [id, scores] of csatByAgent) {
    const row = rowOf(id);
    row.csatRated = scores.length;
    row.csatAvg = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
  }

  const pct = (part: number, whole: number): number | null => (whole === 0 ? null : Math.round((part / whole) * 100));

  return {
    period: days,
    dialogs: convs.length,
    aiDialogs,
    frt: { ai: frtRowOf(frtAi), human: frtRowOf(frtHuman) },
    handoffPercent: pct(handoffs, aiDialogs),
    handoffSample: aiDialogs,
    bookingPercent: pct(withBooking, withLead),
    bookingSample: withLead,
    bookings: withBooking,
    csatByDay,
    byAgent: [...perAgent.values()]
      .sort((a, b) => b.dialogs - a.dialogs || a.label.localeCompare(b.label, "ru"))
      .filter((r) => r.dialogs > 0 || r.csatRated > 0)
  };
}
