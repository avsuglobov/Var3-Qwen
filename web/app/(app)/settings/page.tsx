import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SettingsView } from "@/components/system/settings-view";
import { legacyRedirect } from "@/lib/nav-redirects";
import { initialSettingsTab } from "@/lib/selectors/system";

export const metadata: Metadata = { title: "Настройки" };

/**
 * Раздел «Настройки»: шесть горизонтальных вкладок (этап 35), секции прежних вкладок внутри;
 * уведомлений, экспорт/импорт/сброс данных.
 * Блок 3.1: старые адреса интеграций (например /settings?tab=integrations и
 * /settings/integrations) редиректят в единый раздел «Интеграции» (lib/nav-redirects).
 * R5, пункт 4: ?tab=<id> открывает конкретную вкладку (deep-link из карточек-каналов
 * «Интеграций»); неизвестное значение честно падает в профиль по умолчанию.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const to = legacyRedirect("/settings", tab);
  if (to) redirect(to);
  // key по вкладке: переход по ссылке с той же страницы (?tab=telegram → ?tab=calendar)
  // пересоздаёт вид с нужной вкладкой, а не оставляет прежнее состояние клиента.
  const initialTab = initialSettingsTab(tab);
  return <SettingsView key={initialTab ?? "profile"} initialTab={initialTab} />;
}
