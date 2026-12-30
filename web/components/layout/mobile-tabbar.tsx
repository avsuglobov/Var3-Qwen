"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CheckSquare, Columns3, LayoutDashboard, Menu, MessagesSquare } from "lucide-react";
import { ru } from "@/lib/i18n/ru";
import { useUi } from "@/lib/stores/ui-store";
import { cn } from "@/lib/utils";
import { getMobileTabbarActiveId } from "@/lib/mobile-tabbar";

/**
 * Нижняя панель навигации на мобильных (этап 8 «Тёплой редакции», брейкпоинт <lg): пять
 * пунктов — Обзор, Диалоги, CRM, Задачи и «Меню» (открывает тот же drawer с полным меню,
 * что и кнопка в шапке; панель — быстрый доступ к главным разделам, не замена меню).
 * Активный раздел — заливкой иконки и подписи (accent), без цветных рамок; aria-current="true"
 * у активной ссылки (инвариант каркаса: aria-current="page" — ровно один, у сайдбара), у «Меню» — кнопка с разворотом drawer. Касания: панель 56 px,
 * пункт — вся ячейка (≥44 px). Контент страницы получает нижний отступ, чтобы панель
 * не накрывала последний блок (main прокручивается под ней).
 */
export function MobileTabbar() {
  const pathname = usePathname();
  const setMobileNav = useUi((s) => s.setMobileNav);
  const activeTabId = getMobileTabbarActiveId(pathname);

  const tabs = [
    { id: "overview", label: "Обзор", icon: LayoutDashboard, href: "/overview" },
    { id: "dialogs", label: "Диалоги", icon: MessagesSquare, href: "/dialogs" },
    { id: "crm", label: "CRM", icon: Columns3, href: "/crm" },
    { id: "tasks", label: "Задачи", icon: CheckSquare, href: "/tasks" }
  ];

  return (
    <nav
      aria-label={ru.nav.tabbar}
      data-testid="mobile-tabbar"
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-card lg:hidden"
      style={{ height: "calc(56px + env(safe-area-inset-bottom, 0px))", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      {tabs.map((t) => {
        const active = activeTabId === t.id;
        const Icon = t.icon;
        return (
          <Link
            key={t.id}
            href={t.href}
            aria-current={active ? "true" : undefined}
            data-testid={`tabbar-${t.id}`}
            className={cn(
              "transition-ui flex min-h-[44px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs",
              active ? "text-accent" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className={cn("size-5", active && "text-accent")} aria-hidden />
            <span className="max-w-full truncate">{t.label}</span>
          </Link>
        );
      })}
      <button
        type="button"
        data-testid="tabbar-menu"
        aria-current={activeTabId === "menu" ? "true" : undefined}
        onClick={() => setMobileNav(true)}
        className={cn("transition-ui flex min-h-[44px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs", activeTabId === "menu" ? "text-accent" : "text-muted-foreground hover:text-foreground")}
      >
        <Menu className={cn("size-5", activeTabId === "menu" && "text-accent")} aria-hidden />
        <span>{ru.nav.tabbarMenu}</span>
      </button>
    </nav>
  );
}
