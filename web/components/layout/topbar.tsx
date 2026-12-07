"use client";

import { useEffect, useState } from "react";
import { Menu, PanelLeft, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NotificationBell } from "@/components/layout/notification-bell";
import { useShellStats } from "@/lib/api/hooks";
import { agentsCounterHint } from "@/lib/selectors/agents";
import { ru } from "@/lib/i18n/ru";
import { useUi } from "@/lib/stores/ui-store";

/**
 * Верхняя панель («Тёплая редакция»; правка приёмки 2.8 и сверка с макетом): поиск,
 * уведомления, аватар — точки состояния каналов в шапке больше нет (состояния каналов —
 * в «Каналах и интеграциях»; переключатель темы — в личном меню аватара). Счётчик агентов
 * (этап 10 A3) — поповер на аватаре: строка «N / M агентов» с подсказкой; данных нет —
 * заглушки, аватар без поповера не ломается. Местные часы — в личном меню аватара
 * (sidebar-bottom); в шапке дублей нет.
 */
export function Topbar() {
  const setMobileNav = useUi((s) => s.setMobileNav);
  const toggleSidebar = useUi((s) => s.toggleSidebar);
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const setPalette = useUi((s) => s.setPalette);
  const [shortcut, setShortcut] = useState("⌘K");
  useEffect(() => {
    if (!/mac|iphone|ipad/i.test(navigator.platform)) setShortcut("Ctrl K");
  }, []);
  const { agentsOnline, agentsTotal } = useShellStats();
  const agentsLoaded = agentsOnline !== undefined && agentsTotal !== undefined;
  const agentsHint = agentsLoaded ? agentsCounterHint(agentsOnline ?? 0, agentsTotal ?? 0) : ru.topbar.agentsLoading;

  return (
    <header className="sticky top-0 z-30 flex h-[var(--topbar-h)] shrink-0 items-center gap-3 border-b border-border bg-background px-4 lg:px-6">
      <Button variant="ghost" size="icon" className="lg:hidden" aria-label={ru.topbar.openMenu} onClick={() => setMobileNav(true)}>
        <Menu aria-hidden />
      </Button>
      <Button variant="ghost" size="icon" className="hidden lg:inline-flex" aria-label={collapsed ? ru.topbar.expand : ru.topbar.collapse} aria-pressed={collapsed} onClick={toggleSidebar}>
        <PanelLeft aria-hidden />
      </Button>

      <button
        type="button"
        onClick={() => setPalette(true)}
        // имя содержит видимый текст + шорткат подряд и без скобок (axe label-content-name-mismatch:
        // токены «лидам Ctrl K» должны идти в имени неразрывно, скобки axe вырезает)
        aria-label={`${ru.search.placeholder} ${shortcut} — открыть палитру команд`}
        className="transition-ui flex h-9 min-w-0 max-w-[440px] flex-1 items-center gap-2 rounded-sm border border-border bg-card px-3 text-left text-[13px] text-muted-foreground hover:border-border-strong"
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{ru.search.placeholder}</span>
        <kbd aria-hidden className="font-data hidden shrink-0 rounded-sm border border-border px-1.5 text-xs sm:inline">{shortcut}</kbd>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-3">
        {/* R6, блок B: строка «Пробный период · N дн.» перенесена в нижний блок сайдбара (nav-trial) —
            здесь дубля больше нет, показывается один раз. */}

        <NotificationBell label={ru.topbar.notifications} />
        {/* Счётчик агентов — поповер на аватаре (правка приёмки 2.8: точка состояния каналов
            убрана из шапки — в макете справа только поиск, колокольчик и аватар). */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="transition-ui rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" data-testid="topbar-avatar" title={agentsHint}>
              <span className="font-data flex size-8 shrink-0 items-center justify-center rounded-sm border border-border bg-muted text-xs font-semibold" role="img" aria-label={ru.topbar.demoUser}>
                {ru.topbar.demoMonogram}
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            <div
              className="font-data flex items-center justify-between gap-2 border-b border-border px-3 py-2 text-xs text-muted-foreground last:border-b-0"
              role="group"
              aria-label={agentsHint}
              title={agentsHint}
              data-testid="topbar-agents"
            >
              <span>{ru.status.agents}</span>
              <span>
                {agentsLoaded ? `${agentsOnline} / ${agentsTotal}` : `${ru.topbar.loading} / ${ru.topbar.loading}`}
              </span>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
