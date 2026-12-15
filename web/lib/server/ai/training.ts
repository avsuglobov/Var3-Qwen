/**
 * Волна 1, Шаг 3 — обучающий цикл (Correction Loop): общий серверный модуль обучения.
 * Формат FAQ-тезиса и лимит знаний — единый источник для маршрута /api/ai/teach и UI.
 */

/** Лимит тезисов знаний на сотрудника — честный отказ выше (промпт не раздувается бесконечно). */
export const MAX_AGENT_KNOWLEDGE = 100;

/** Формат FAQ-тезиса: единый для маршрута и UI (один источник — расползания нет). */
export function faqEntryOf(question: string, answer: string): string {
  return `Вопрос: ${question.trim()} Ответ: ${answer.trim()}`;
}
