import { emitEvent } from "@/lib/server/events/bus";
import { readCalendarBlock, writeCalendarBlock } from "@/lib/server/secrets";
import { getServerStore } from "@/lib/server/store";
import { runTickAcrossWorkspaces } from "@/lib/server/workspaces";

/**
 * Напоминания о событиях календаря (этап 24): часовой тик публикует event.reminder в шину
 * для событий в ближайшие 24 часа (дедуп — remindersNotified в блоке calendar, повтор не
 * раньше 20 ч, записи старше 7 дней вычищаются; тот же принцип, что task.due этапа 23).
 * Событие без распознанной даты пропускается; ошибка тика не роняет планировщик.
 * Время события тракуется по UTC-компонентам (симметрично CalDAV-клиенту) — окно
 * 24 ч и дедуп не зависят от таймзоны сервера.
 */

const globalRem = globalThis as unknown as { __aiwsReminderTimer?: NodeJS.Timeout };

const HOUR_MS = 3_600_000;
const WINDOW_MS = 24 * HOUR_MS;
const DEDUP_MS = 20 * HOUR_MS;
const DEDUP_TTL_MS = 7 * 24 * HOUR_MS;

/** Запускает часовой планировщик напоминаний; повторные вызовы второй таймер не создают. */
export function startRemindersChecker(): void {
  if (globalRem.__aiwsReminderTimer) return;
  const timer = setInterval(() => {
    void runTickAcrossWorkspaces(reminderTickSafe);
  }, HOUR_MS);
  timer.unref?.();
  globalRem.__aiwsReminderTimer = timer;
}

/** Момент начала события, мс; дата/время не распознаны — null. Компоненты — UTC-настенные (детерминированно в любой таймзоне). */
function startMsOf(date: string, time: string | null): number | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!dm) return null;
  const tm = /^(\d{1,2}):(\d{2})$/.exec(time ?? "");
  const hh = time === null || time === "" ? 9 : tm ? Number(tm[1]) : -1;
  const mi = time === null || time === "" ? 0 : tm ? Number(tm[2]) : -1;
  if (hh < 0 || hh > 23 || mi < 0 || mi > 59) return null;
  const dt = new Date(Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), hh, mi, 0));
  return isNaN(dt.getTime()) ? null : dt.getTime();
}

/**
 * Один тик напоминаний: возвращает число опубликованных событий (для тестов).
 * all-day событие (time null) — в 09:00 UTC-настенного времени события.
 */
export async function reminderTickSafe(now = new Date()): Promise<number> {
  try {
    const events = await getServerStore().api.calendarEvents.list();
    const block = readCalendarBlock();
    const notified: Record<string, number> = { ...(block?.remindersNotified ?? {}) };
    const nowMs = now.getTime();
    for (const [id, at] of Object.entries(notified)) {
      if (nowMs - at > DEDUP_TTL_MS) delete notified[id];
    }
    let emitted = 0;
    for (const e of events) {
      if (!e.date || !e.title) continue;
      const start = startMsOf(e.date, e.time ?? null);
      if (start === null) continue;
      const until = start - nowMs;
      if (until <= 0 || until > WINDOW_MS) continue;
      const last = notified[e.id];
      if (last !== undefined && nowMs - last < DEDUP_MS) continue;
      const timeLabel = e.time ? `${e.date.split("-").reverse().join(".")} ${e.time}` : `${e.date.split("-").reverse().join(".")} (весь день)`;
      await emitEvent("event.reminder", {
        text: `Событие «${e.title.slice(0, 100)}» — через ${until >= HOUR_MS ? `${Math.round(until / HOUR_MS)} ч` : `${Math.max(1, Math.round(until / 60000))} мин`}, ${timeLabel}`
      });
      notified[e.id] = nowMs;
      emitted++;
    }
    writeCalendarBlock({
      accounts: block?.accounts ?? [],
      syncIntervalSec: block?.syncIntervalSec ?? 1800,
      lastSync: block?.lastSync,
      lastError: block?.lastError,
      remindersNotified: notified
    });
    return emitted;
  } catch (e) {
    const message = e instanceof Error ? e.message : "неизвестная ошибка";
    console.warn(`[calendar] напоминания: тик не выполнен: ${message.slice(0, 200)}`);
    return 0;
  }
}
