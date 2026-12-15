import type { Metadata } from "next";
import { AgentsView } from "@/components/agents/agents-view";
import { TeamView } from "@/components/team/team-view";
import { PageHeader } from "@/components/layout/page-header";
import { isBetaSection } from "@/lib/wip";
import { SectionTabs, type SectionTab } from "@/components/layout/section-tabs";

export const metadata: Metadata = { title: "AI-сотрудники" };

/**
 * Раздел «AI-сотрудники» («Тёплая редакция»): команда AI-сотрудников и вкладка бывшего
 * раздела «Цепочки» (маршрут /team редиректит сюда, lib/nav-redirects). Шапка одна на раздел
 * (правка приёмки: заголовок, подзаголовок, ниже — вкладки; «Бета» у вкладки «Цепочки» —
 * в шапке раздела); вкладка — ?tab= в адресе; key по вкладке пересоздаёт вид.
 */

const TABS: readonly SectionTab[] = [
  { id: "agents", label: "Сотрудники" },
  { id: "team", label: "Цепочки" }
];
const TAB_IDS = TABS.map((t) => t.id);
const DEFAULT_TAB = "agents";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const active = tab && TAB_IDS.includes(tab) ? tab : DEFAULT_TAB;
  return (
    <div className="space-y-6">
      <PageHeader title="AI-сотрудники" description="Команда AI-агентов: роли, каналы, воронки" beta={isBetaSection("team")} />
      <SectionTabs tabs={TABS} active={active} basePath="/agents" label="Вкладки AI-сотрудников" />
      {active === "agents" ? <AgentsView key="agents" /> : <TeamView key="team" />}
    </div>
  );
}
