import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import type { CalendarEvent } from "@/lib/schemas";
import { emitEvent } from "@/lib/server/events/bus";
import { syncToCrmForEntity } from "@/lib/server/crm-triggers";
import { parseDuration, parseStart } from "@/lib/selectors/calendar";
import { getServerStore } from "@/lib/server/store";

/**
 * Онлайн-запись клиента на встречу (Волна 2, Шаг 7). Единая логика для публичной страницы
 * /book/<workspaceSlug>, API слотов/брони и инструмента bookSlot AI-сотрудника:
 *  — свободные окна считаются из занятых событий «Календаря» воркспейса (коллекция
 *    CALENDAR_EVENTS): окно записи 10:00–19:00, шаг и длительность — 60 минут; прошлое
 *    время сегодня недоступно; событие без разобранной длительности считается часом;
 *  — бронь = событие «Календаря» (тип meeting, «Встреча: имя») + лид в CRM (канал site):
 *    создание или дополнение существующего (привязка диалога/инструмента);
 *  — инструмент bookSlot AI-сотрудника: модель предлагает свободные окна (контекст в
 *    системном промпте) и после подтверждения клиента выдаёт директиву
 *    [BookSlot: YYYY-MM-DD HH:MM | Имя | контакт] — сервер разбирает её, выполняет бронь
 *    с учётом approvalRule («Онлайн-запись»; нет правила — дефолт approve) и вычищает
 *    директиву из текста ответа.
 */

/** Окно записи: с 10:00, последний старт слота — в 18:00 (конец в 19:00). */
export const BOOKING_FROM_MIN = 10 * 60;
export const BOOKING_END_MIN = 19 * 60;
/** Длительность слота и шаг сетки, минут. */
export const BOOKING_SLOT_MIN = 60;
/** На сколько дней вперёд открыта запись. */
export const BOOKING_DAYS_AHEAD = 14;

const pad = (n: number): string => (n < 10 ? "0" + n : String(n));
const clockOf = (min: number): string => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const nowTime = (): string => new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

export interface BookingDirective {
  date: string;
  time: string;
  name: string;
  contact: string;
}

/** Директива брони в ответе ИИ: [BookSlot: 2026-12-11 14:00 | Иван | +7 999 123-45-67]. */
export const BOOKING_DIRECTIVE_RE = /\[BookSlot:\s*(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})\s*\|\s*([^|\]]+?)\s*\|\s*([^\]]+?)\s*\]/;

/** Выделяет первую директиву брони из текста (или null). */
export function parseBookingDirective(text: string): BookingDirective | null {
  const m = BOOKING_DIRECTIVE_RE.exec(text);
  if (!m) return null;
  return { date: m[1]!, time: m[2]!, name: m[3]!.trim(), contact: m[4]!.trim() };
}

/** Убирает все директивы брони из текста ответа — посетителю директивы не видны. */
export function stripBookingDirectives(text: string): string {
  return text.replace(/\s*\[BookSlot:[^\]]*\]/g, "").trim();
}

/** Режим согласования записей ИИ: правило «Онлайн-запись» или дефолт approve (пилот ИИ). */
export function bookingApprovalMode(agent: { approvals: ReadonlyArray<{ action: string; mode: "auto" | "approve"; note?: string }> } | null | undefined): "auto" | "approve" {
  return agent?.approvals.find((r) => r.action === "Онлайн-запись")?.mode ?? "approve";
}

/* ------------------------------------------------------------ расчёт свободных окон */

interface Interval {
  from: number;
  to: number;
}

/** Занятые интервалы даты (минуты от полуночи): события «Календаря» этого дня. */
export function busyIntervalsOf(events: readonly CalendarEvent[], date: string): Interval[] {
  const out: Interval[] = [];
  for (const e of events) {
    if (e.date !== date) continue;
    const start = parseStart(e.date, e.time);
    if (!start) continue;
    const from = start.getHours() * 60 + start.getMinutes();
    const duration = parseDuration(e.duration) ?? BOOKING_SLOT_MIN;
    out.push({ from, to: from + duration });
  }
  return out;
}

function overlaps(a: Interval, b: Interval): boolean {
  return a.from < b.to && b.from < a.to;
}

/** Свободные старты слотов даты: окно 10:00–19:00, шаг 60 мин, занятые пересечения убраны, прошлое — недоступно. */
export function freeSlotsForDate(date: string, events: readonly CalendarEvent[], now: Date = new Date()): string[] {
  const busy = busyIntervalsOf(events, date);
  const isToday = date === `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const slots: string[] = [];
  for (let from = BOOKING_FROM_MIN; from + BOOKING_SLOT_MIN <= BOOKING_END_MIN; from += BOOKING_SLOT_MIN) {
    if (isToday && from < nowMin + BOOKING_SLOT_MIN) continue; // слот должен начаться минимум через час
    if (busy.some((b) => overlaps({ from, to: from + BOOKING_SLOT_MIN }, b))) continue;
    slots.push(clockOf(from));
  }
  return slots;
}

/** Дни записи (дата → YYYY-MM-DD, «сегодня» первым); limit — BOOKING_DAYS_AHEAD по умолчанию. */
export function bookingDates(now: Date = new Date(), limit = BOOKING_DAYS_AHEAD): string[] {
  const out: string[] = [];
  for (let i = 0; i < limit; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    out.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  }
  return out;
}

/** Сводка свободных окон для контекста промпта (сотрудник предлагает конкретные слоты). */
export function freeSlotsSummary(events: readonly CalendarEvent[], now: Date = new Date()): string {
  const lines: string[] = [];
  for (const date of bookingDates(now)) {
    const slots = freeSlotsForDate(date, events, now);
    if (slots.length) lines.push(`${date}: ${slots.join(", ")}`);
  }
  return lines.join("\n");
}

/* ------------------------------------------------------------ создание брони */

export interface BookingResult {
  event: CalendarEvent;
  leadId: string;
  /** true — лид создан, false — дополнен существующий. */
  leadCreated: boolean;
}

/**
 * Создание брони: слот проверяется на занятость (гонка двух одновременных броней исключается
 * пересчётом), создаётся событие «Календаря» и создаётся/дополняется лид CRM. contact —
 * телефон или e-mail клиента (пишется в поле assignee события и в примечание лида).
 */
export async function executeBooking(input: { date: string; time: string; name: string; contact: string; leadId?: string | null; agentId?: string | null }): Promise<BookingResult> {
  const name = input.name.trim();
  const contact = input.contact.trim();
  if (name.length < 1 || name.length > 300) throw new ApiError("validation", "Укажите имя клиента (до 300 знаков)");
  if (contact.length < 3 || contact.length > 300) throw new ApiError("validation", "Укажите контакт клиента (телефон или e-mail, до 300 знаков)");
  const start = parseStart(input.date, input.time);
  if (!start) throw new ApiError("validation", "Некорректные дата или время слота");
  const from = start.getHours() * 60 + start.getMinutes();
  if (from < BOOKING_FROM_MIN || from + BOOKING_SLOT_MIN > BOOKING_END_MIN) {
    throw new ApiError("validation", "Слот вне окна записи (10:00–19:00)");
  }

  const store = getServerStore().api;
  const events = await store.calendarEvents.list();
  const busy = busyIntervalsOf(events, input.date);
  if (busy.some((b) => overlaps({ from, to: from + BOOKING_SLOT_MIN }, b))) {
    throw new ApiError("duplicate", "Слот уже занят — выберите другое время");
  }

  // ID из crypto.randomUUID (PR #65, run 49976298900): прежняя схема ev-<мс base36><3 цифры> давала
  // лишь 900 вариантов на миллисекунду — две брони в одну мс совпадали ID с вероятностью 1/900,
  // и движок хранилища правомерно отклонял вторую как duplicate. 39 знаков — в границах ID_RE (40).
  const event = await store.calendarEvents.create({
    id: `ev-${randomUUID()}`,
    title: `Встреча: ${name}`.slice(0, 1000),
    date: input.date,
    time: input.time,
    duration: `${BOOKING_SLOT_MIN} мин`,
    type: "meeting",
    assignee: contact.slice(0, 2000)
  });

  let leadId = input.leadId ?? null;
  let leadCreated = false;
  if (leadId) {
    const lead = await store.leads.get(leadId);
    if (!lead) {
      leadId = null; // привязанный лид удалён — создадим новый
    } else {
      await store.leads.update(leadId, {
        lastActivity: nowTime(),
        events: [...lead.events, { t: nowTime(), ts: Date.now(), actor: "ai" as const, text: `Онлайн-запись на ${input.date} ${input.time} (событие в календаре)` }].slice(-50)
      });
    }
  }
  if (!leadId) {
    const funnels = await store.reference.funnels();
    const funnelId = funnels.find((f) => f.id === "fn-sales")?.id ?? funnels[0]?.id ?? "fn-sales";
    const stageId = funnels.find((f) => f.id === funnelId)?.stages[0] ?? "new";
    const lead = await store.leads.create({
      id: `LD-${randomUUID()}`,
      name,
      channel: "site",
      stageId,
      funnelId,
      agentId: input.agentId ?? "ag-sales",
      value: null,
      lastActivity: nowTime(),
      note: `Онлайн-запись на встречу ${input.date} ${input.time} (${contact})`,
      events: [{ t: nowTime(), ts: Date.now(), actor: "ai", text: `Создан из онлайн-записи: встреча ${input.date} ${input.time}` }]
    });
    leadId = lead.id;
    leadCreated = true;
    await emitEvent("lead.created", {
      text: `Новый лид из онлайн-записи: ${name} (${input.date} ${input.time})`,
      payload: { leadId: lead.id, name, source: "booking" }
    });
  }
  // Волна 5 (Шаг 19): успешная запись bookSlot = фиксация контакта — CRM-триггер
  // on_lead_or_booking. Fire-and-forget: сбой CRM не ломает ответ клиенту
  // (ошибка — событие crm.sync.failed и честный статус в карточке диалога/лида).
  void syncToCrmForEntity({
    leadId: leadId ?? null,
    trigger: "lead_or_booking",
    booking: { date: input.date, time: input.time },
    fallbackContact: contact,
    origin: null
  }).catch(() => undefined);
  return { event, leadId, leadCreated };
}

/** Контекст инструмента bookSlot для системного промпта (тумблер «Онлайн-запись» у сотрудника). */
export function bookingToolPrompt(summary: string): string {
  return [
    "<booking_tool>",
    "У тебя есть инструмент онлайн-записи bookSlot. Свободные окна календаря (окно записи 10:00–19:00, встреча 60 минут):",
    summary,
    "Правила: предложи клиенту свободные окна из списка; бронируй слот ТОЛЬКО когда клиент подтвердил дату и время и назвал имя и контакт (телефон или e-mail).",
    "Когда клиент подтвердил и дал данные, выдай ровно одной строкой в конце ответа директиву:",
    "[BookSlot: ГГГГ-ММ-ДД ЧЧ:ММ | Имя клиента | телефон или e-mail]",
    "Если ни одно окно не подходит — честно скажи и предложи передать вопрос менеджеру. Не выдумывай слотов, которых нет в списке.",
    "</booking_tool>"
  ].join("\n");
}
