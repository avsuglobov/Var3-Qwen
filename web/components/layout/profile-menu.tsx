"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { CircleHelp, ListChecks, LogOut, Settings } from "lucide-react";
import { useTheme } from "next-themes";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LocalClock } from "@/components/layout/local-clock";
import { useAuthStatus, useCompanyProfile, useLogout } from "@/lib/api/hooks";
import { sectionAllowedForRole } from "@/lib/selectors/nav-indicators";
import { ru } from "@/lib/i18n/ru";
import { useUi } from "@/lib/stores/ui-store";
import { cn } from "@/lib/utils";

/**
 * Личное меню профиля (правка приёмки этапа 12, п.1.1): ОДИН компонент для двух входов —
 * аватара «A» в шапке и строки «Администратор» в подвале сайдбара (без дублирования кода).
 * Состав (п.1.4): признак демо-режима, местные часы (role="group", обычный шрифт с
 * tabular-nums), «Настройки» (кроме наблюдателя), «Справка», выбор темы оформления
 * (Светлая/Тёмная/Системная, radio с галочкой у выбранной), «Настроить меню», «Выйти».
 * Иконки пунктов — один набор, одинаковый отступ; строки меню — вся строка, цель ≥24px.
 * П.1.3: открытие управляется общим headerOverlay («profile-<ownerId>») — открытие одного
 * входа закрывает другие оверлеи шапки; Escape закрывает (штатное поведение Radix).
 */
export function ProfileMenu({
  align = "start",
  onNavigate,
  testId,
  ownerId,
  triggerClassName,
  children
}: {
  align?: "start" | "center" | "end";
  onNavigate?: () => void;
  testId: string;
  ownerId: string;
  triggerClassName?: string;
  children: ReactNode;
}) {
  const overlay = useUi((s) => s.headerOverlay);
  const setHeaderOverlay = useUi((s) => s.setHeaderOverlay);
  const setNavEditing = useUi((s) => s.setNavEditing);
  const auth = useAuthStatus();
  const logout = useLogout();
  const demo = useCompanyProfile().data?.demoMode === true;
  const role = auth.data?.user?.role ?? "admin";
  const canOpenSettings = sectionAllowedForRole(role, "settings");
  const { theme, setTheme } = useTheme();
  const open = overlay === `profile-${ownerId}`;

  return (
    <DropdownMenu open={open} onOpenChange={(next) => setHeaderOverlay(next ? `profile-${ownerId}` : null)}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "transition-ui rounded-sm outline-offset-2 hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
            triggerClassName
          )}
          // имя — из содержимого триггера; подсказка «Личное меню» — в title (axe
          // label-content-name-mismatch: явный aria-label не совпадал бы с текстом)
          title={ru.sidebar.personalMenu}
          aria-haspopup="menu"
          aria-expanded={open}
          data-testid={testId}
        >
          {children}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-56">
        {/* Признак демо-режима — в личном меню (правка приёмки 2.8); на страницах плашки нет */}
        {demo ? (
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground" data-testid="nav-demo-badge">
            Демо-данные загружены
          </DropdownMenuLabel>
        ) : null}
        {/* Местные часы — из шапки в личное меню (этап 10, A3); role="group" допустимый ребёнок menu */}
        <LocalClock className="flex w-full justify-between border-b border-border px-3 py-2 dark:border-border" />
        {canOpenSettings ? (
          <DropdownMenuItem asChild>
            <Link href="/settings" onClick={onNavigate} data-testid="nav-personal-settings">
              <Settings className="mr-2 size-[var(--control-icon-size)]" aria-hidden />
              {ru.sidebar.personalSettings}
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem asChild>
          <Link href="/help" onClick={onNavigate} data-testid="nav-personal-help">
            <CircleHelp className="mr-2 size-[var(--control-icon-size)]" aria-hidden />
            {ru.sidebar.personalHelp}
          </Link>
        </DropdownMenuItem>
        {/* Тема (этап 3): Системная/Светлая/Тёмная, radio-пункты — галочка у выбранной */}
        <DropdownMenuLabel className="text-xs text-muted-foreground">{ru.theme.label}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme ?? "system"} onValueChange={setTheme}>
          <DropdownMenuRadioItem value="light" data-testid="nav-theme-light">{ru.theme.light}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark" data-testid="nav-theme-dark">{ru.theme.dark}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system" data-testid="nav-theme-system">{ru.theme.system}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuItem onSelect={() => setNavEditing(true)} data-testid="nav-personal-edit-menu">
          <ListChecks className="mr-2 size-[var(--control-icon-size)]" aria-hidden />
          {ru.sidebar.editMenu}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => logout.mutate()} data-testid="nav-personal-logout">
          <LogOut className="mr-2 size-[var(--control-icon-size)]" aria-hidden />
          {ru.sidebar.logout}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
