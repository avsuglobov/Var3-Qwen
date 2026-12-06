import type { Metadata } from "next";
import { TasksView } from "@/components/tasks/tasks-view";
import { CalendarView } from "@/components/calendar/calendar-view";
import { SectionTabs, type SectionTab } from "@/components/layout/section-tabs";

export const metadata: Metadata = { title: "Задачи" };

/**
 * Раздел «Задачи» («Тёплая редакция»): список и доска задач, вкладка бывшего раздела
 * «Календарь» (маршрут /calendar редиректит сюда, lib/nav-redirects). Вкладка — ?tab=
 * в адресе; key по вкладке пересоздаёт вид, а не оставляет прежнее состояние клиента.
 */

const TABS: readonly SectionTab[] = [
  { id: "tasks", label: "Задачи" },
  { id: "calendar", label: "Календарь" }
];
const TAB_IDS = TABS.map((t) => t.id);
const DEFAULT_TAB = "tasks";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const active = tab && TAB_IDS.includes(tab) ? tab : DEFAULT_TAB;
  return (
    <div className="space-y-6">
      <SectionTabs tabs={TABS} active={active} basePath="/tasks" label="Вкладки задач" />
      {active === "tasks" ? <TasksView key="tasks" /> : <CalendarView key="calendar" />}
    </div>
  );
}
