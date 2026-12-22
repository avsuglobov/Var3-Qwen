import { buildICS, ICS_FILENAME } from "@/lib/selectors/calendar";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, getServerStore } from "@/lib/server/store";
import type { CalendarEvent } from "@/lib/schemas";

/**
 * Серверный iCal-экспорт (этап 24, развитие экспорта этапа 3): один VCALENDAR со всеми
 * событиями календаря и дедлайнами задач (как события-сроки на весь день), файл пригоден
 * для подписки во внешних календарях (Nextcloud/iCloud/Google «по ссылке»). Сборка — тот же
 * buildICS селектора этапа 3 с folding по 75 октетов и пропуском некорректных событий;
 * валидируется строгим валидатором lib/ics/validate.ts в юнит-тестах.
 * GET требует сессию (guardTenantApi): файл содержит внутренние данные компании.
 */

/** Дедлайны задач → события «Срок» на весь день (дата не распознана — пропуск). */
async function taskDeadlineEvents(): Promise<CalendarEvent[]> {
  const tasks = await getServerStore().api.tasks.list();
  return tasks
    .filter((t) => !t.done && /^\d{4}-\d{2}-\d{2}$/.test(t.due ?? ""))
    .map((t) => ({ id: `tk-${t.id}`, title: `Дедлайн: ${t.title}`, date: t.due ?? "", time: null, duration: null, type: "deadline", assignee: t.assignee }));
}

export async function GET(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const events = await getServerStore().api.calendarEvents.list();
    const all: CalendarEvent[] = [...events, ...(await taskDeadlineEvents())];
    const built = buildICS(all);
    return new Response(built.text, {
      headers: {
        "content-type": "text/calendar; charset=utf-8",
        "content-disposition": `attachment; filename="${ICS_FILENAME}"`
      }
    });
  } catch (e) {
    return errorResponse(e);
  }
}
