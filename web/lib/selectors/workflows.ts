import type { WorkflowActionType, WorkflowConditionField, WorkflowConditionOp, WorkflowTrigger } from "@/lib/schemas";

/**
 * Метки автоматизаций (этап 27) для вкладки «Автоматизации» в Настройках.
 * Метки событийных триггеров дублируют названия EVENT_DEFS шины этапа 23 (клиент не импортирует
 * серверный модуль bus.ts) — соответствие проверяется юнит-тестом tests/workflows.test.ts.
 */

export const WORKFLOW_TRIGGER_LABELS: Record<WorkflowTrigger, string> = {
  schedule: "По расписанию",
  "lead.created": "Новый лид",
  "handoff.requested": "Передача менеджеру",
  "email.received": "Входящее письмо",
  "telegram.received": "Сообщение Telegram",
  "hook.received": "Входящий вебхук",
  "task.due": "Дедлайн задачи",
  "ai.reply.ready": "Ответ AI готов",
  "doc.summary.ready": "Саммари документа готово",
  "agent.error": "Ошибка агента (КРИТИЧНО)",
  "sync.finished": "Итог синхронизации",
  "event.reminder": "Напоминание о событии",
  // Волна 4 (Шаг 15): счёт оплачен онлайн через ЮKassa — подтверждено провайдером
  "invoice.paid": "Счёт оплачен онлайн"
};

export const WORKFLOW_ACTION_LABELS: Record<WorkflowActionType, string> = {
  createLead: "Создать лида",
  notifyManager: "Уведомить менеджера",
  createTask: "Создать задачу"
};

export const WORKFLOW_CONDITION_FIELD_LABELS: Record<WorkflowConditionField, string> = {
  none: "Без условия",
  from: "Отправитель",
  subject: "Тема",
  title: "Название",
  assignee: "Исполнитель",
  category: "Категория",
  knownSender: "Отправитель известен",
  hook: "Вебхук (имя)",
  bodyJson: "Тело вебхука (JSON)"
};

export const WORKFLOW_CONDITION_OP_LABELS: Record<WorkflowConditionOp, string> = {
  exists: "заполнено",
  empty: "пусто",
  equals: "равно",
  contains: "содержит"
};

/** Действия, осмысленные для триггера «По расписанию» (нет контекста письма/сообщения). */
export function scheduleCapableActions(): WorkflowActionType[] {
  return ["notifyManager", "createTask"];
}
