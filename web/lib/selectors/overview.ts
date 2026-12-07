import type { ActivityPoint, Conversation, Document, Funnel, Lead, LeadEvent, OnboardingStep, Stage, Task } from "@/lib/schemas";
import { INBOX_SOURCES, INBOX_SOURCE_LABELS, type ConversationListItem, type InboxSource } from "@/lib/selectors/unified-inbox";

export interface OverviewKpis {
  leads: number;
  documents: number;
  aiMessages: number;
  /** Лиды, переданные менеджеру (а не любое действие человека: перенос карточки передачей не считается). */
  handedOff: number;
  /** Лиды с пометкой об эскалации. */
  escalated: number;
}

export function computeKpis(leads: Lead[], documents: Document[], conversations: Conversation[]): OverviewKpis {
  return {
    leads: leads.length,
    documents: documents.length,
    aiMessages: conversations.reduce((n, c) => n + c.messages.filter((m) => m.from === "ai").length, 0),
    handedOff: leads.filter((l) => l.events.some((e) => e.actor === "human" && /передан/i.test(e.text))).length,
    escalated: leads.filter((l) => /эскалац/i.test(l.note ?? "")).length
  };
}

export interface JournalRow extends LeadEvent {
  leadId: string;
}

/** Новые события (с меткой ts) выше демо-событий (без ts); внутри группы — по времени ЧЧ:ММ; равные не меняют порядок. */
export function compareNewestFirst(a: LeadEvent, b: LeadEvent): number {
  const x = a.ts ?? 0;
  const y = b.ts ?? 0;
  if (x !== y) return y - x;
  return a.t < b.t ? 1 : a.t > b.t ? -1 : 0;
}

export function recentJournal(leads: Lead[], limit = 8): JournalRow[] {
  return leads
    .flatMap((l) => l.events.map((e) => ({ ...e, leadId: l.id })))
    .sort(compareNewestFirst)
    .slice(0, limit);
}

export interface OnboardingProgress {
  done: number;
  total: number;
  percent: number;
}

export function onboardingProgress(steps: OnboardingStep[]): OnboardingProgress {
  const total = steps.length;
  const done = steps.filter((s) => s.done).length;
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

/* ---------------------------------------------------------- виджеты «Обзора» (R6, блок C) */

/**
 * Спарклайн KPI — только из честного ряда. Единственный ряд за 7 дней, который сервер считает
 * из реальных дат сообщений (message.date, этап 31), — активность; «настенные» времена демо-сида
 * (created у документов, lastActivity у лидов, события без ts) в дни не раскладываются честно,
 * поэтому спарклайна у «Лидов» и «Счетов» нет — карточка без ряда, а не с выдуманным.
 */
export function activitySeries(points: readonly ActivityPoint[], key: "ai" | "human"): number[] {
  return points.map((p) => Math.max(0, Math.round(p[key])));
}

/**
 * Минимальная длина честного ряда для спарклайна KPI (этап 10 «Догон до макетов», A4.3):
 * линия из пары точек — шум, а не данные; спарклайн показывается только у ряда,
 * набравшего не меньше SERIES_MIN_POINTS точек реальных данных.
 */
export const SERIES_MIN_POINTS = 7;

/** Ряд пригоден для спарклайна: есть не меньше SERIES_MIN_POINTS (7) точек. */
export function seriesIsDrawable(points: readonly number[]): boolean {
  return points.length >= SERIES_MIN_POINTS;
}

/**
 * Воронка «плоская» (этап 10 «Догон до макетов», A4.5): стадий немного (до 4) и значения
 * почти равны (разброс не больше 1) — полосы одинаковой длины не несут информации,
 * показываем простой список «название — число». Иначе (значения различаются заметно) —
 * полосы, как раньше.
 */
export function funnelIsFlat(rows: readonly FunnelRow[]): boolean {
  if (rows.length === 0 || rows.length > 4) return false;
  const counts = rows.map((r) => r.count);
  const max = Math.max(...counts);
  return max <= 4 && max - Math.min(...counts) <= 1;
}

export interface FunnelRow {
  id: string;
  name: string;
  count: number;
}

/**
 * Воронка: лиды одной воронки по стадиям. Порядок и набор стадий — из funnel.stages,
 * названия — из справочника стадий; стадия без записи в справочнике (битые данные) не
 * показывается, вместо выдуманного имени.
 */
export function funnelRows(leads: readonly Lead[], funnel: Funnel, stages: readonly Stage[]): FunnelRow[] {
  const nameById = new Map(stages.map((s) => [s.id, s.name]));
  const inFunnel = leads.filter((l) => l.funnelId === funnel.id);
  return funnel.stages
    .filter((id) => nameById.has(id))
    .map((id) => ({ id, name: nameById.get(id)!, count: inFunnel.filter((l) => l.stageId === id).length }));
}

export interface SourceRow {
  source: InboxSource;
  label: string;
  total: number;
  /** «Новое» по статусу единого списка (тот же предикат, что у счётчика сайдбара). */
  fresh: number;
}

/** Источники диалогов: всего и «новых» по трём каналам — из готового единого списка. */
export function sourceRows(items: readonly ConversationListItem[]): SourceRow[] {
  return INBOX_SOURCES.map((source) => {
    const rows = items.filter((i) => i.source === source);
    return {
      source,
      label: INBOX_SOURCE_LABELS[source],
      total: rows.length,
      fresh: rows.filter((r) => r.status === "Новое").length
    };
  });
}

export interface TaskCardStats {
  /** Не выполненные всего. */
  active: number;
  /** Не выполненные со сроком сегодня (due = сегодня, строка YYYY-MM-DD). */
  today: number;
  /** Не выполненные с прошедшим сроком (isOverdue). */
  overdue: number;
}

/** Задачи для карточки «Обзора»: активные, на сегодня и просроченные. */
export function taskCardStats(tasks: readonly Task[], today: string): TaskCardStats {
  const open = tasks.filter((t) => !t.done);
  return {
    active: open.length,
    today: open.filter((t) => t.due === today).length,
    overdue: open.filter((t) => !!t.due && t.due < today).length
  };
}
