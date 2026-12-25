"use client";

import { useEffect, useState } from "react";
import { Menu, PanelLeft, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChannelStatusDot } from "@/components/layout/channel-status";
import { NotificationBell } from "@/components/layout/notification-bell";
import { ProfileMenu } from "@/components/layout/profile-menu";
import { ru } from "@/lib/i18n/ru";
import { useUi } from "@/lib/stores/ui-store";

/**
 * Верхняя панель («Тёплой редакции»; правка приёмки этапа 12): поиск, точка состояния
 * каналов (п.1.2 — видимая нейтральная точка с поповером), колокольчик, аватар.
 * П.1.1: аватар «A» открывает ТО ЖЕ личное меню профиля, что и подвал сайдбара —
 * один компонент (ProfileMenu), без дублирования кода; поповер «Агенты N/M» на аватаре
 * больше нет — строка «Агенты N из M» живёт в поповере состояния каналов.
 * П.1.3: одновременно открыт только один оверлей шапки (общий headerOverlay в ui-store).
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

  return (
    <header className="sticky top-0 z-[var(--z-chrome)] flex h-[var(--topbar-h)] shrink-0 items-center gap-3 border-b border-border bg-background px-4 lg:px-6">
      <Button variant="ghost" size="icon" className="min-h-11 min-w-11 lg:hidden" aria-label={ru.topbar.openMenu} onClick={() => setMobileNav(true)}>
        <Menu aria-hidden />
      </Button>
      <Button variant="ghost" size="icon" className="min-h-11 min-w-11 hidden lg:inline-flex" aria-label={collapsed ? ru.topbar.expand : ru.topbar.collapse} aria-pressed={collapsed} onClick={toggleSidebar}>
        <PanelLeft aria-hidden />
      </Button>

      <button
        type="button"
        onClick={() => setPalette(true)}
        // имя содержит видимый текст + шорткат подряд и без скобок (axe label-content-name-mismatch:
        // токены «лидам Ctrl K» должны идти в имени неразрывно, скобки axe вырезает)
        aria-label={`${ru.search.placeholder} ${shortcut} — открыть палитру команд`}
        data-testid="command-palette-trigger"
        className="transition-ui flex h-[var(--control-touch-target)] min-w-0 max-w-[440px] sm:h-9 flex-1 items-center gap-2 rounded-sm border border-border bg-card px-3 text-left text-[length:var(--text-sm)] text-muted-foreground hover:border-border-strong"
      >
        <Search className="size-[var(--control-icon-size)] shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{ru.search.placeholder}</span>
        <kbd aria-hidden data-key className="hidden shrink-0 rounded-sm border border-border px-1.5 text-xs sm:inline">{shortcut}</kbd>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-3">
        {/* R6, блок B: строка «Пробный период · N дн.» — в нижнем блоке сайдбара, здесь дубля нет */}
        <NotificationBell label={ru.topbar.notifications} />
        {/* П.1.2: видимая нейтральная точка состояния каналов с поповером (каналы, «Агенты N из M») */}
        <ChannelStatusDot />
        {/* П.1.1: тот же профиль, что в подвале сайдбара (один компонент ProfileMenu) */}
        <ProfileMenu align="end" testId="topbar-avatar" ownerId="topbar" triggerClassName="inline-flex min-h-[var(--control-touch-target)] min-w-[var(--control-touch-target)] items-center justify-center">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-sm border border-border bg-muted text-xs font-semibold" role="img" aria-label={ru.topbar.demoUser}>
            {ru.topbar.demoMonogram}
          </span>
        </ProfileMenu>
      </div>
    </header>
  );
}
