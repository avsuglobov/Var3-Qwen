const PRIMARY_TABS = [
  { id: "overview", href: "/overview" },
  { id: "dialogs", href: "/dialogs" },
  { id: "crm", href: "/crm" },
  { id: "tasks", href: "/tasks" }
] as const;

export type MobileTabId = (typeof PRIMARY_TABS)[number]["id"] | "menu";

/**
 * На мобильной панели четыре быстрых раздела; все остальные app routes принадлежат
 * полному burger menu. Сопоставление по границе сегмента не активирует /crmish как CRM.
 */
export function getMobileTabbarActiveId(pathname: string): MobileTabId {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return PRIMARY_TABS.find(({ href }) => normalized === href || normalized.startsWith(href + "/"))?.id ?? "menu";
}
