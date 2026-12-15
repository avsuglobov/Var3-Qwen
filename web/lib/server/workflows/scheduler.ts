import { WORKFLOW_INTERVAL_MIN } from "@/lib/schemas";
import { executeRule } from "@/lib/server/workflows";
import { getServerStore } from "@/lib/server/store";
import { runTickAcrossWorkspaces } from "@/lib/server/workspaces";

/**
 * Тикер schedule-правил (этап 27): раз в минуту перечитывает WORKFLOWS и выполняет включённые
 * правила trigger "schedule", у которых истёк интервал (lastRunAt — мс с эпохи строкой; у правила
 * без lastRunAt — выполняется при первом тике). Интервал ≥ WORKFLOW_INTERVAL_MIN (5 минут) —
 * минутный тик не пропускает ни одного запуска. Действия и журнал — через executeRule/runWorkflowRules
 * (общий код с событийными правилами); сбой тика пишется в лог, планировщик продолжает работу.
 * Старт — из instrumentation.ts; идемпотентен через globalThis (dev-HMR не создаёт второй таймер).
 */

const globalTick = globalThis as unknown as { __aiwsWorkflowTimer?: NodeJS.Timeout };

const MINUTE_MS = 60_000;

/** Запускает тикер; повторные вызовы второй таймер не создают. */
export function startWorkflowScheduler(): void {
  if (globalTick.__aiwsWorkflowTimer) return;
  const timer = setInterval(() => {
    void runTickAcrossWorkspaces(() => workflowTickSafe(Date.now()));
  }, MINUTE_MS);
  timer.unref?.();
  globalTick.__aiwsWorkflowTimer = timer;
}

/**
 * Один тик: выполняет созревшие schedule-правила; возвращает число запусков (для тестов).
 * lastRunAt пишется до действия только после него — упавший запуск повторится на следующем тике.
 */
export async function workflowTickSafe(now = Date.now()): Promise<number> {
  try {
    const store = getServerStore();
    const rules = await store.api.workflows.list();
    let executed = 0;
    for (const rule of rules) {
      if (!rule.enabled || rule.trigger !== "schedule") continue;
      const interval = Math.max(rule.intervalMinutes ?? WORKFLOW_INTERVAL_MIN, WORKFLOW_INTERVAL_MIN) * MINUTE_MS;
      const last = rule.lastRunAt ? Number(rule.lastRunAt) : Number.NaN;
      if (Number.isFinite(last) && now - last < interval) continue;
      try {
        const actionText = await executeRule(rule, { source: "schedule", time: new Date(now).toISOString() });
        await store.api.workflows.update(rule.id, {
          lastRunAt: String(now),
          runs: [
            { time: new Date(now).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }), summary: actionText.slice(0, 500) },
            ...rule.runs
          ].slice(0, 5)
        });
        executed++;
      } catch (e) {
        const message = e instanceof Error ? e.message : "неизвестная ошибка";
        console.warn(`[workflows] schedule ${rule.id}: запуск не выполнен: ${message.slice(0, 200)}`);
      }
    }
    return executed;
  } catch (e) {
    const message = e instanceof Error ? e.message : "неизвестная ошибка";
    console.warn(`[workflows] тик расписания не выполнен: ${message.slice(0, 200)}`);
    return 0;
  }
}
