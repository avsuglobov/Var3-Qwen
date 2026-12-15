import { redirect } from "next/navigation";
import { legacyRedirect } from "@/lib/nav-redirects";

/**
 * Блок 3.1: старый адрес настроек интеграций. Управление интеграциями живёт в едином
 * разделе «Интеграции» (/integrations) — страница-заглушка только перенаправляет
 * (таблица старых адресов — lib/nav-redirects, единственное место знания).
 */
export default function LegacySettingsIntegrationsPage() {
  const to = legacyRedirect("/settings/integrations");
  if (to) redirect(to);
  return null;
}
