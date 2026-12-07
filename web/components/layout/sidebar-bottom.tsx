"use client";

import Link from "next/link";
import { LogOut, Settings } from "lucide-react";
import { useTheme } from "next-themes";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LocalClock } from "@/components/layout/local-clock";
import { useAuthStatus, useCompanyProfile, useLogout } from "@/lib/api/hooks";
import { TRIAL_DAYS } from "@/lib/config";
import { userRoleLabel } from "@/lib/constants";
import { sectionAllowedForRole } from "@/lib/selectors/nav-indicators";
import { useNavIndicators } from "@/lib/hooks/use-nav-indicators";
import { ru } from "@/lib/i18n/ru";
import { useUi } from "@/lib/stores/ui-store";
import { cn } from "@/lib/utils";

/**
 * Нижний блок сайдбара («Тёплая редакция»), закреплён границей сверху:
 *  a. Тонкая полоска прогресса онбординга (этап 10, A2/макет): без текста «Настройка: N из M»
 *     и ссылки «Дальше: …» — только 6 px полоска токеном primary и aria-label
 *     «Прогресс онбординга · N из M» (подробности о следующем шаге — в баннере «Обзора»).
 *     Скрыта при N = M.
 *  b. «Пробный период · N дн.» и ссылка «Тариф».
 *  c. Личное меню (аватар): местные часы (этап 10 A3 — переехали из шапки, role="group"),
 *     «Настройки» (кроме наблюдателя), «Справка», выбор темы (Системная/Светлая/Тёмная),
 *     «Настроить меню», «Выйти». Признак демо-режима живёт здесь (правка приёмки 2.8 —
 *     плашки «Демо» на страницах убраны). Имя и роль: если подпись роли совпадает с именем
 *     («Администратор» в открытом режиме) — показывается один раз (правка приёмки 2.7).
 * Свёрнутый режим: только аватар; личное меню доступно и оттуда.
 */
export function SidebarBottom({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const indicators = useNavIndicators();
  const auth = useAuthStatus();
  const logout = useLogout();
  const setNavEditing = useUi((s) => s.setNavEditing);
  const demo = useCompanyProfile().data?.demoMode === true;
  const user = auth.data?.user;
  const role = user?.role ?? "admin";
  const name = user?.login ?? ru.topbar.demoUser;
  const roleLabel = userRoleLabel(role);
  const showRole = roleLabel !== name;
  const initials = name.slice(0, 2).toUpperCase();
  const setup = indicators.setup;
  const setupDone = setup !== null && setup.done >= setup.total;
  const canOpenSettings = sectionAllowedForRole(role, "settings");
  const { theme, setTheme } = useTheme();

  return (
    <div className="shrink-0 border-t border-border" data-testid="nav-bottom">
      {!collapsed ? (
        <>
          {/* a. Тонкая полоска прогресса онбординга без текста и ссылки (этап 10, A2/макет) */}
          {setup && !setupDone ? (
            <div className="px-3 pt-3" data-testid="nav-setup">
              <div
                className="h-1.5 w-full overflow-hidden rounded-chip bg-muted"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={setup.total}
                aria-valuenow={setup.done}
                aria-label={`${ru.sidebar.setupProgressAria} · ${setup.done} из ${setup.total}`}
              >
                <div className="h-full bg-primary" style={{ width: `${Math.round((setup.done / setup.total) * 100)}%` }} />
              </div>
            </div>
          ) : null}

          {/* b. Пробный период · Тариф */}
          <div className="flex items-center justify-between gap-2 px-3 pt-3 text-[13px] text-muted-foreground" data-testid="nav-trial">
            <span className="min-w-0 truncate">
              {ru.topbar.trial} · {TRIAL_DAYS} {ru.topbar.trialDays}
            </span>
            <Link href="/settings?tab=tariff" onClick={onNavigate} className="transition-ui inline-flex min-h-6 shrink-0 items-center py-0.5 text-primary hover:underline">
              {ru.sidebar.tariff}
            </Link>
          </div>
        </>
      ) : null}

      {/* c. Личное меню на аватаре: Настройки · Справка · Настроить меню · Выйти */}
      <div className={cn("flex items-center px-3 py-3", collapsed && "justify-center px-0")} data-testid="nav-profile">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="transition-ui flex items-center gap-2.5 rounded-sm outline-offset-2 hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              // имя — из содержимого (name и роль видимым текстом; в свёрнутом виде — sr-only):
              // явный aria-label «Личное меню: …» не совпадает с видимым текстом
              // (axe label-content-name-mismatch), поэтому подсказка — в title.
              title={ru.sidebar.personalMenu}
              aria-haspopup="menu"
              data-testid="nav-avatar-menu"
            >
              <span
                className="font-data flex size-8 shrink-0 items-center justify-center rounded-[8px] bg-accent-soft text-xs font-semibold text-primary"
                aria-hidden
                data-testid="nav-avatar"
              >
                {initials}
              </span>
              {!collapsed ? (
                <span className="min-w-0 flex-1 leading-tight text-left">
                  <span className="block truncate text-[13px] font-medium">{name}</span>
                  {showRole ? <span className="block truncate text-xs text-muted-foreground">{roleLabel}</span> : null}
                </span>
              ) : (
                <span className="sr-only">{name}{showRole ? `, ${roleLabel}` : ""}</span>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align={collapsed ? "center" : "start"} className="w-48">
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
                  <Settings className="mr-2 size-4" aria-hidden />
                  {ru.sidebar.personalSettings}
                </Link>
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem asChild>
              <Link href="/help" onClick={onNavigate} data-testid="nav-personal-help">
                {ru.sidebar.personalHelp}
              </Link>
            </DropdownMenuItem>
            {/* Тема (этап 3): тот же набор Системная/Светлая/Тёмная, что был в шапке; radio-пункты */}
            <DropdownMenuLabel className="text-xs text-muted-foreground">{ru.theme.label}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={theme ?? "system"} onValueChange={setTheme}>
              <DropdownMenuRadioItem value="light" data-testid="nav-theme-light">{ru.theme.light}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark" data-testid="nav-theme-dark">{ru.theme.dark}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="system" data-testid="nav-theme-system">{ru.theme.system}</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuItem onSelect={() => setNavEditing(true)} data-testid="nav-personal-edit-menu">
              {ru.sidebar.editMenu}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => logout.mutate()} data-testid="nav-personal-logout">
              <LogOut className="mr-2 size-4" aria-hidden />
              {ru.sidebar.logout}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
