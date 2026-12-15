import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { legacyRedirect } from "@/lib/nav-redirects";

export const metadata: Metadata = { title: "Цепочки" };

/**
 * «Тёплая редакция»: «Цепочки» — вкладка AI-сотрудников (/agents?tab=team). Маршрут не
 * удаляется: страница делает redirect (lib/nav-redirects — единственное место знания
 * о старых адресах), лишний query сохраняется.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const to = legacyRedirect("/team");
  if (to) {
    const sp = await searchParams;
    const extra = Object.entries(sp)
      .filter(([k, v]) => v !== undefined && k !== "tab")
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join("&");
    redirect(extra ? `${to}&${extra}` : to);
  }
  redirect("/agents?tab=team");
}
