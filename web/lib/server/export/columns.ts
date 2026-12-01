import type { Agent, Conversation, Lead, Task } from "@/lib/schemas";
import { STAGES, FUNNELS, CHANNELS } from "@/lib/mock-data/reference";

/**
 * Колонки и строки четырёх выгрузок этапа 25: лиды (LEADS), CRM (канбан-разрез: воронка/
 * стадия/стоимость — быстрая сводка для руководителя), задачи (TASKS), диалоги (CONVERSATIONS:
 * одна строка на диалог — сообщения свёрнуты в счётчики и последний предпросмотр; полный
 * текст — в JSON-экспорте /api/data/export, честная пометка в описании маршрута).
 * Даты/время — как хранятся в коллекции (строки), числа — числа.
 */

export type ExportCollection = "leads" | "crm" | "tasks" | "dialogs";
export const EXPORT_COLLECTIONS: readonly ExportCollection[] = ["leads", "crm", "tasks", "dialogs"];
export const EXPORT_TITLES: Record<ExportCollection, string> = {
  leads: "Лиды",
  crm: "CRM",
  tasks: "Задачи",
  dialogs: "Диалоги"
};

/** Заголовки + строки выгрузки; имя листа для XLSX = русское название выгрузки. */
export interface ExportTable {
  sheet: string;
  header: readonly string[];
  rows: readonly (readonly unknown[])[];
}

/** Подпись стадии по id (неизвестная — сам id, без «???»). */
function stageName(stageId: string): string {
  return STAGES.find((s) => s.id === stageId)?.name ?? stageId;
}

function funnelName(funnelId: string): string {
  return FUNNELS.find((f) => f.id === funnelId)?.name ?? funnelId;
}

/** Человекочитаемое имя канала (неизвестный — сам id). */
function channelName(channelId: string): string {
  return CHANNELS[channelId]?.name ?? channelId;
}

const LEAD_HEADER = ["ID", "Название", "Канал", "Воронка", "Стадия", "Агент", "Стоимость", "Последняя активность", "E-mail", "Телефон", "Заметка", "Telegram chat_id", "Telegram username", "Событий в истории"];

/** Полная таблица лидов. */
export function leadsRows(leads: readonly Lead[]): ExportTable {
  return {
    sheet: EXPORT_TITLES.leads,
    header: LEAD_HEADER,
    rows: leads.map((l) => [
      l.id,
      l.name,
      channelName(l.channel),
      funnelName(l.funnelId),
      stageName(l.stageId),
      l.agentId,
      l.value ?? "",
      l.lastActivity ?? "",
      l.email ?? "",
      l.phone ?? "",
      l.note ?? "",
      l.telegramChatId ?? "",
      l.telegramUsername ?? "",
      l.events.length
    ])
  };
}

/** CRM-разрез: одна строка на лид — позиция в воронке (для руководителя, без истории событий). */
export function crmRows(leads: readonly Lead[]): ExportTable {
  return {
    sheet: EXPORT_TITLES.crm,
    header: ["ID", "Название", "Воронка", "Стадия", "Стоимость", "Обновлено"],
    rows: leads.map((l) => [l.id, l.name, funnelName(l.funnelId), stageName(l.stageId), l.value ?? "", l.lastActivity ?? ""])
  };
}

export function tasksRows(tasks: readonly Task[]): ExportTable {
  return {
    sheet: EXPORT_TITLES.tasks,
    header: ["ID", "Название", "Готово", "Приоритет", "Дедлайн", "Исполнитель", "Тег"],
    rows: tasks.map((t) => [t.id, t.title, t.done ? "да" : "нет", t.priority, t.due ?? "", t.assignee ?? "", t.tag ?? ""])
  };
}

/** Счётчики сообщений диалога: всего, от клиента, от AI, от человека (роль «менеджер» = human). */
function msgCounts(c: Conversation): [number, number, number, number] {
  const total = c.messages.length;
  const by = (f: string): number => c.messages.filter((m) => m.from === f).length;
  return [total, by("client"), by("ai"), by("human")];
}

export function dialogsRows(conversations: readonly Conversation[], agents: readonly Agent[]): ExportTable {
  const agentName = (id: string): string => agents.find((a) => a.id === id)?.name ?? id;
  return {
    sheet: EXPORT_TITLES.dialogs,
    header: ["ID", "Контакт", "Канал", "Агент", "Режим", "Сообщений", "От клиента", "От AI", "От человека", "Последнее сообщение", "Время последнего", "Следующий шаг"],
    rows: conversations.map((c) => {
      const [total, client, ai, human] = msgCounts(c);
      return [c.id, c.contactName, channelName(c.channel), agentName(c.agentId), c.mode, total, client, ai, human, c.lastPreview ?? "", c.lastTime ?? "", c.context.nextStep];
    })
  };
}
