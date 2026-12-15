import { emitEvent } from "@/lib/server/events/bus";
import type { SocketFactory } from "@/lib/server/notify/smtp";
import { readEventsBlock, writeEventsBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { runTickAcrossWorkspaces } from "@/lib/server/workspaces";

/**
 * Планировщик дедлайнов задач (этап 23): раз в час перечитывает TASKS и публикует task.due
 * для незавершённых задач с дедлайном в ближайшие 24 часа или просроченных (не глубже 7 дней —
 * старьё не будим). Дедуп — taskDueNotified в блоке events secrets.json (taskId → момент
 * последнего уведомления; повтор не раньше чем через 20 часов, записи старше 7 дней вычищаются):
 * тик в час при окне в 24 часа даёт два напоминания на дедлайн (за сутки и при наступлении).
 * Старт — из instrumentation.ts; идемпотентность через globalThis (dev-HMR не создаёт второй
 * таймер), таймер не держит процесс. Даты — формат YYYY-MM-DD из TASKS (парсится как UTC).
 */

const globalDue = globalThis as unknown as { __aiwsDueTimer?: NodeJS.Timeout };

const HOUR_MS = 3_600_000;
/** Окно напоминания: дедлайн в ближайшие 24 часа. */
const WINDOW_MS = 24 * HOUR_MS;
/** Просроченные задачи старше 7 дней не напоминаются. */
const OVERDUE_LIMIT_MS = 7 * 24 * HOUR_MS;
/** Повторное напоминание по задаче — не раньше чем через 20 часов. */
const DEDUP_MS = 20 * HOUR_MS;
/** Вычистка дедуп-записей старше 7 дней. */
const DEDUP_TTL_MS = 7 * 24 * HOUR_MS;

/** Запускает планировщик; повторные вызовы второй таймер не создают. */
export function startDueChecker(): void {
  if (globalDue.__aiwsDueTimer) return;
  const timer = setInterval(() => {
    void runTickAcrossWorkspaces(dueCheckTickSafe);
  }, HOUR_MS);
  timer.unref?.();
  globalDue.__aiwsDueTimer = timer;
}

/** Момент дедлайна, мс с эпохи; формат даты не распознан — null (честный пропуск). */
function dueTimestamp(due: string): number | null {
  const ms = Date.parse(due.length === 10 ? `${due}T00:00:00Z` : due);
  return Number.isNaN(ms) ? null : ms;
}

function fmtDue(due: string): string {
  return due.length === 10 ? due.split("-").reverse().join(".") : due;
}

/**
 * Один тик: возвращает число опубликованных событий (для тестов). Ошибка тика не роняет
 * планировщик — пишется в лог, следующий тик через час.
 */
export async function dueCheckTickSafe(now = Date.now(), socketFactory?: SocketFactory): Promise<number> {
  try {
    const tasks = await getServerStore().api.tasks.list();
    const block = readEventsBlock();
    const notified: Record<string, number> = { ...(block?.taskDueNotified ?? {}) };
    for (const [id, at] of Object.entries(notified)) {
      if (now - at > DEDUP_TTL_MS) delete notified[id];
    }
    let emitted = 0;
    for (const task of tasks) {
      if (task.done || !task.due) continue;
      const dueMs = dueTimestamp(task.due);
      if (dueMs === null) continue;
      const overdue = dueMs < now;
      if (overdue ? now - dueMs > OVERDUE_LIMIT_MS : dueMs - now > WINDOW_MS) continue;
      const last = notified[task.id];
      if (last !== undefined && now - last < DEDUP_MS) continue;
      const assignee = task.assignee ? `, исполнитель ${task.assignee}` : "";
      const dueText = `${overdue ? "Просрочена" : "Дедлайн"}: ${fmtDue(task.due)}${assignee}`;
      await emitEvent("task.due", {
        text: `Задача «${task.title.slice(0, 100)}» — ${overdue ? "просрочена" : "дедлайн"} ${fmtDue(task.due)}${assignee}`,
        // Этап 27: контекст для правил автоматизаций (пример ROADMAP: просроченная задача → уведомить менеджера)
        payload: { taskId: task.id, title: task.title, overdue: overdue ? "true" : "false", assignee: task.assignee ?? "" },
        // Этап 24: письмо «Дедлайн задачи» через SMTP-маппинг шины (тумблер этапа 20, включён по умолчанию)
        smtp: {
          subject: `Дедлайн задачи: ${task.title.slice(0, 100)}`,
          lines: [dueText, "Напоминание планировщика задач (этап 24)."]
        },
        socketFactory
      });
      notified[task.id] = now;
      emitted++;
    }
    writeEventsBlock({ ...block, taskDueNotified: notified });
    return emitted;
  } catch (e) {
    const message = e instanceof Error ? e.message : "неизвестная ошибка";
    console.warn(`[events] task.due: тик не выполнен: ${message.slice(0, 200)}`);
    return 0;
  }
}
