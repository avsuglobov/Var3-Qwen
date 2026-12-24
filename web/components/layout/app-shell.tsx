"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { CommandPalette } from "@/components/layout/command-palette";
import { MobileTabbar } from "@/components/layout/mobile-tabbar";
import { SidebarBody } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { AuthGate } from "@/components/system/auth-gate";
import { NavLayoutProvider } from "@/lib/hooks/use-nav-layout";
import { ru } from "@/lib/i18n/ru";
import { UiStoreProvider, useUi } from "@/lib/stores/ui-store";

function Shell({ children }: { children: ReactNode }) {
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const mobileOpen = useUi((s) => s.mobileNavOpen);
  const setMobileNav = useUi((s) => s.setMobileNav);
  const rootRef = useRef<HTMLDivElement>(null);

  // Этап 5 (a11y): Radix (Dialog, DropdownMenu) скрывает фон через aria-hidden (hideOthers),
  // но не ставит inert — скрытые кнопки и ссылки остаются доступными клавиатуре и скринридерам
  // (axe: aria-hidden-focus). Дублируем скрытие: aria-hidden на корне → корень же inert.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const apply = () => { root.inert = root.getAttribute("aria-hidden") === "true"; };
    apply();
    const obs = new MutationObserver(apply);
    obs.observe(root, { attributes: true, attributeFilter: ["aria-hidden"] });
    return () => { obs.disconnect(); root.inert = false; };
  }, []);

  return (
    /* Этап 1 (P0): оболочка фиксированной высоты экрана — сайдбар и шапка не отрываются
       от краёв и не наезжают на контент; вертикальная прокрутка живёт только внутри <main>. */
    <div ref={rootRef} data-app-root className="flex h-dvh overflow-hidden">
      <a href="#main" className="skip-link">
        {ru.skipToContent}
      </a>

      {/* Десктоп: сворачиваемый сайдбар (ширина из токенов; низ закреплён, список прокручивается) */}
      <aside
        className="transition-width z-[var(--z-chrome)] hidden h-dvh shrink-0 flex-col overflow-hidden border-r border-border bg-card lg:flex"
        style={{ width: collapsed ? "var(--sidebar-w-collapsed)" : "var(--sidebar-w)" }}
      >
        <SidebarBody collapsed={collapsed} />
      </aside>

      {/* Планшет и мобильный: sidebar превращается в drawer — тот же компонент и те же данные */}
      <Sheet open={mobileOpen} onOpenChange={setMobileNav}>
        <SheetContent>
          <SheetTitle className="sr-only">{ru.nav.drawerTitle}</SheetTitle>
          <SheetDescription className="sr-only">{ru.nav.label}</SheetDescription>
          <SidebarBody collapsed={false} onNavigate={() => { setMobileNav(false); }} />
        </SheetContent>
      </Sheet>

      <div className="flex h-full min-w-0 flex-1 flex-col">
        <Topbar />
        {/* Прокрутка — строго внутри области контента: шапка и сайдбар всегда на месте.
            Этап 8: на мобильных снизу живёт панель навигации — контент получает отступ,
            чтобы панель не накрывала последний блок. */}
        <main id="main" tabIndex={-1} className="app-main min-w-0 flex-1 overflow-y-auto outline-none">
          <div className="mx-auto w-full min-w-0 max-w-[var(--content-max)] px-6 pt-7 pb-[calc(72px+env(safe-area-inset-bottom,0px))] lg:px-8 lg:pb-0">{children}</div>
        </main>
        {/* Этап 8 «Тёплой редакции»: нижняя панель — 5 пунктов (Обзор, Диалоги, CRM, Задачи, Меню), <lg */}
        <MobileTabbar />
      </div>

      <CommandPalette />
    </div>
  );
}

export function AppShell({ initialCollapsed, children }: { initialCollapsed: boolean; children: ReactNode }) {
  return (
    <UiStoreProvider initialCollapsed={initialCollapsed}>
      {/* Блок 4: гейт НАД каркасом — пока приложение закрыто, сайдбар/шапка/данные не рендерятся вовсе */}
      <AuthGate>
        <NavLayoutProvider>
          <Shell>{children}</Shell>
        </NavLayoutProvider>
      </AuthGate>
    </UiStoreProvider>
  );
}
