import type { Metadata } from "next";
import { IntegrationsView } from "@/components/system/integrations-view";
import { initialIntegrationsTab } from "@/lib/integrations/view-groups";

export const metadata: Metadata = { title: "Интеграции" };

/**
 * Раздел «Интеграции»: карточки сервисов со статусами, «Запросить интеграцию».
 * UX-правка: ?tab=<channels|crm-cal|ai-api> открывает вкладку-фильтр витрины
 * (deep-link); неизвестное значение честно падает в «Все». key по вкладке — переход
 * по ссылке с той же страницы пересоздаёт вид с нужной вкладкой.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const initialTab = initialIntegrationsTab(tab);
  return <IntegrationsView key={initialTab} initialTab={initialTab} />;
}
