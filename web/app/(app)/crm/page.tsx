import type { Metadata } from "next";
import { CrmView } from "@/components/crm/crm-view";
import { LeadsView } from "@/components/leads/leads-view";
import { DocumentsView } from "@/components/documents/documents-view";
import { PageHeader } from "@/components/layout/page-header";
import { SectionTabs, type SectionTab } from "@/components/layout/section-tabs";

export const metadata: Metadata = { title: "CRM" };

/**
 * Раздел «CRM» («Тёплая редакция»): воронки сделок, журнал, канбан, таблица, а также
 * вкладки бывших разделов — «Лиды и автокасания» и «Документы» (маршруты /leads и /docs
 * редиректят сюда, lib/nav-redirects). Шапка одна на раздел (правка приёмки: заголовок,
 * подзаголовок, ниже — вкладки); вкладка — ?tab= в адресе (deep-link честно открывает
 * вкладку); key по вкладке пересоздаёт вид, а не оставляет прежнее состояние клиента.
 */

const TABS: readonly SectionTab[] = [
  { id: "deals", label: "Сделки" },
  { id: "leads", label: "Лиды и автокасания" },
  { id: "docs", label: "Документы" }
];
const TAB_IDS = TABS.map((t) => t.id);
const DEFAULT_TAB = "deals";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const active = tab && TAB_IDS.includes(tab) ? tab : DEFAULT_TAB;
  return (
    <div className="space-y-6">
      <PageHeader title="CRM" description="Воронки сделок и работа с лидами" />
      <SectionTabs tabs={TABS} active={active} basePath="/crm" label="Вкладки CRM" />
      {active === "deals" ? <CrmView key="deals" /> : active === "leads" ? <LeadsView key="leads" /> : <DocumentsView key="docs" />}
    </div>
  );
}
