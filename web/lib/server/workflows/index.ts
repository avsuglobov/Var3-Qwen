import { randomUUID } from "node:crypto";
import { CHANNEL_IDS, type WorkflowRule } from "@/lib/schemas";
import { EVENT_DEFS } from "@/lib/server/events/bus";
import { fallbackAgentId } from "@/lib/server/routing";
import { getServerStore } from "@/lib/server/store";
import { nextLeadId, nowTime } from "@/lib/selectors/crm";

/**
 * Движок автоматизаций (этап 27): правила «триггер → условие → действие» поверх шины событий
 * этапа 23. Единая точка входа — emitEvent (bus.ts) передаёт payload события в
 * runWorkflowRules; событийные правила выполняются сразу после записи события в колокольчик.
 * Расписание (trigger "schedule") обслуживает отдельный тикер (scheduler.ts, раз в минуту).
 *
 * Действия пишут в хранилище напрямую (лиды/задачи/колокольчик), не публикуя новых событий
 * шины — движение правил не зацикливается (правило «создать лида» не порождает lead.created).
 * Каждый запуск журналируется в правиле (runs, до MAX_WORKFLOW_RUNS, новые сверху); сбой
 * действия или записи журнала не роняет событие и остальные правила (try/catch на правило).
 */

/** Контекст события: ключи условия (workflowConditionField) берутся отсюда. */
export type WorkflowPayload = Record<string, string | boolean | number | undefined | null>;

/** Значение поля условия как строка; отсутствует — undefined (exists/empty решают честно). */
function fieldOf(payload: WorkflowPayload | undefined, field: string): string | undefined {
  if (!payload || !(field in payload)) return undefined;
  const v = payload[field];
  if (v === null || v === undefined) return undefined;
  return String(v);
}

/** Проверка условия; правила без условия (condition nullish / field "none") выполняются всегда. */
export function conditionMatches(rule: WorkflowRule, payload: WorkflowPayload | undefined): boolean {
  const cond = rule.condition;
  if (!cond || cond.field === "none") return true;
  const raw = fieldOf(payload, cond.field);
  const value = raw ?? "";
  switch (cond.op) {
    case "exists":
      return value.length > 0;
    case "empty":
      return value.length === 0;
    case "equals":
      return value.toLowerCase() === (cond.value ?? "").trim().toLowerCase();
    case "contains":
      return value.toLowerCase().includes((cond.value ?? "").trim().toLowerCase());
  }
}

/** Человекочитаемая сводка события для журнала/уведомления. */
export function payloadSummary(code: string, payload: WorkflowPayload | undefined): string {
  if (!payload) return EVENT_DEFS[code as keyof typeof EVENT_DEFS]?.title ?? code;
  const parts = Object.entries(payload)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${String(v).slice(0, 80)}`);
  return parts.length > 0 ? parts.join(", ") : code;
}

/** Действие «Создать лида»: канал — actionParam (валидный channelId) или по триггеру. */
function leadChannel(rule: WorkflowRule): (typeof CHANNEL_IDS)[number] {
  const param = (rule.actionParam ?? "").trim();
  if (param && (CHANNEL_IDS as readonly string[]).includes(param)) return param as (typeof CHANNEL_IDS)[number];
  return rule.trigger === "telegram.received" ? "telegram" : "email";
}

/** Выполнение одного правила: действие + запись журнала. Возвращает текст сводки (для тестов). */
export async function executeRule(rule: WorkflowRule, payload: WorkflowPayload | undefined): Promise<string> {
  const store = getServerStore();
  const summary = payloadSummary(rule.trigger, payload);
  let actionText = "";
  if (rule.action === "createLead") {
    const leads = await store.api.leads.list();
    const name = fieldOf(payload, "name") ?? fieldOf(payload, "from") ?? fieldOf(payload, "username") ?? "Лид из автоматизации";
    // Волна 1 (Шаг 2): сотрудник лида — назначение маршрутизатора входящих (routedAgentId в
    // payload события от telegram/mail/hook пайплайнов); нет назначения — фолбэк маршрутизатора
    // (агент по умолчанию блока routing → ag-sales / первый агент); schedule-правила уходят
    // в фолбэк, правила повторно не прогоняются (пайплайн уже решил при приёме).
    const agents = await store.api.agents.list();
    const routed = fieldOf(payload, "routedAgentId");
    const agentId = routed && agents.some((a) => a.id === routed) ? routed : fallbackAgentId(agents);
    const created = await store.api.leads.create({
      id: nextLeadId(leads),
      name: name.slice(0, 300),
      channel: leadChannel(rule),
      stageId: "new",
      funnelId: "fn-sales",
      agentId,
      value: null,
      lastActivity: nowTime(),
      note: `Создан автоматически правилом «${rule.name.slice(0, 200)}» (этап 27)`,
      email: rule.trigger === "email.received" ? (fieldOf(payload, "from") ?? undefined) : undefined,
      telegramChatId: rule.trigger === "telegram.received" ? (fieldOf(payload, "chatId") ?? undefined) : undefined,
      telegramUsername: rule.trigger === "telegram.received" ? (fieldOf(payload, "username") ?? undefined) : undefined,
      events: [{ t: nowTime(), actor: "ai", text: `Создан правилом «${rule.name.slice(0, 200)}» (автоматизация этапа 27)` }]
    });
    actionText = `создан лид ${created.id} (${created.name.slice(0, 80)})`;
  } else if (rule.action === "notifyManager") {
    await store.api.notifications.create({
      id: `NT-${randomUUID().slice(0, 8)}`,
      text: `[workflow] ${rule.name.slice(0, 150)} — ${summary.slice(0, 300)}`,
      time: nowTime(),
      type: "workflow",
      read: false,
      roles: ["admin", "manager"]
    });
    actionText = "уведомление менеджеру записано в колокольчик";
  } else {
    const tasks = await store.api.tasks.list();
    let max = 0;
    for (const t of tasks) {
      const m = /^TK-(\d+)$/.exec(t.id);
      if (m) max = Math.max(max, Number(m[1]));
    }
    const title = `[workflow] ${rule.name.slice(0, 150)}: ${summary.slice(0, 300)}`;
    await store.api.tasks.create({
      id: `TK-${max + 1}`,
      title,
      done: false,
      priority: "med",
      due: null,
      assignee: rule.actionParam?.trim() || null,
      tag: "workflow"
    });
    actionText = `создана задача TK-${max + 1}`;
  }
  return actionText;
}

/** Запуск правил по событию шины: вызывающий — emitEvent; сбои изолированы, событие не роняют. */
export async function runWorkflowRules(code: string, payload?: WorkflowPayload): Promise<number> {
  let executed = 0;
  try {
    const rules = await getServerStore().api.workflows.list();
    for (const rule of rules) {
      if (!rule.enabled || rule.trigger !== code) continue;
      try {
        if (!conditionMatches(rule, payload)) continue;
        const actionText = await executeRule(rule, payload);
        executed++;
        // Журнал в правиле (новые сверху): сбой записи журнала не отменяет выполненное действие
        try {
          const runs = [
            { time: nowTime(), summary: `${actionText} (${payloadSummary(code, payload).slice(0, 200)})` },
            ...rule.runs
          ].slice(0, 5);
          await getServerStore().api.workflows.update(rule.id, { runs });
        } catch (e) {
          const message = e instanceof Error ? e.message : "неизвестная ошибка";
          console.warn(`[workflows] ${rule.id}: журнал не записан: ${message.slice(0, 200)}`);
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : "неизвестная ошибка";
        console.warn(`[workflows] ${rule.id}: действие не выполнено: ${message.slice(0, 200)}`);
      }
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "неизвестная ошибка";
    console.warn(`[workflows] ${code}: правила не выполнены: ${message.slice(0, 200)}`);
  }
  return executed;
}
