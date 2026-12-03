import { redirect } from "next/navigation";
import { legacyRedirect } from "@/lib/nav-redirects";

/**
 * Блок 3.1: старый адрес подключений из ранних версий. Управление интеграциями живёт
 * в едином разделе «Интеграции» (/integrations) — страница-заглушка только перенаправляет
 * (таблица старых адресов — lib/nav-redirects, единственное место знания).
 */
export default function LegacySettingsConnectionsPage() {
  const to = legacyRedirect("/settings/connections");
  if (to) redirect(to);
  return null;
}
