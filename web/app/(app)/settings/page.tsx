import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SettingsView } from "@/components/system/settings-view";
import { legacyRedirect } from "@/lib/nav-redirects";

export const metadata: Metadata = { title: "Настройки" };

/**
 * Раздел «Настройки»: вертикальное меню вкладок в четырёх группах, переключатели
 * уведомлений, экспорт/импорт/сброс данных.
 * Блок 3.1: старые адреса интеграций (например /settings?tab=integrations и
 * /settings/integrations) редиректят в единый раздел «Интеграции» (lib/nav-redirects).
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const to = legacyRedirect("/settings", tab);
  if (to) redirect(to);
  return <SettingsView />;
}
