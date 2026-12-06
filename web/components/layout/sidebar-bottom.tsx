"use client";

import Link from "next/link";
import { LogOut, Settings } from "lucide-react";
import { useTheme } from "next-themes";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuthStatus, useLogout } from "@/lib/api/hooks";
import { TRIAL_DAYS } from "@/lib/config";
import { userRoleLabel } from "@/lib/constants";
import { sectionAllowedForRole } from "@/lib/selectors/nav-indicators";
import { useNavIndicators } from "@/lib/hooks/use-nav-indicators";
import { ru } from "@/lib/i18n/ru";
import { useUi } from "@/lib/stores/ui-store";
import { cn } from "@/lib/utils";

/**
 * Нижний блок сайдбара («Тёплая редакция»), закреплён границей сверху:
 *  a. «Настройка: N из M» — прогресс 6 px токеном primary и ссылка «Дальше: <шаг> →» на маршрут
 *     первого невыполненного шага (маршрута нет — текст без ссылки). Скрыта при N = M.
 *  b. «Пробный период · N дн.» и ссылка «Тариф».
 *  c. Личное меню (аватар): «Настройки» (кроме наблюдателя), «Справка» (пункт «Справка»
 *     больше не живёт в меню разделов), выбор темы (Системная/Светлая/Тёмная — «Тёплая
 *     редакция», этап 3: переключатель переехал из шапки), «Настроить меню», «Выйти».
 *     Блок «Состояние» каналов перенесён из сайдбара в точку состояния в шапке
 *     (topbar-status) — дублей нет.
 * Свёрнутый режим: только аватар; личное меню доступно и оттуда.
 */
export function SidebarBottom({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const indicators = useNavIndicators();
  const auth = useAuthStatus();
  const logout = useLogout();
  const setNavEditing = useUi((s) => s.setNavEditing);
  const user = auth.data?.user;
  const role = user?.role ?? "admin";
  const name = user?.login ?? ru.topbar.demoUser;
  const roleLabel = userRoleLabel(role);
  const initials = name.slice(0, 2).toUpperCase();
  const setup = indicators.setup;
  const setupDone = setup !== null && setup.done >= setup.total;
  const canOpenSettings = sectionAllowedForRole(role, "settings");
  const { theme, setTheme } = useTheme();

  return (
    <div className="shrink-0 border-t border-border" data-testid="nav-bottom">
      {!collapsed ? (
        <>
          {/* a. Настройка: N из M (скрыта при N = M) */}
          {setup && !setupDone ? (
            <div className="px-3 pt-3" data-testid="nav-setup">
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="min-w-0 truncate font-medium">
                  {ru.sidebar.setupTitle}: {setup.done} из {setup.total}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground" aria-hidden>
                  {Math.round((setup.done / setup.total) * 100)}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-chip bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={setup.total} aria-valuenow={setup.done} aria-label={`${ru.sidebar.setupTitle}: ${setup.done} из ${setup.total}`}>
                <div className="h-full bg-primary" style={{ width: `${Math.round((setup.done / setup.total) * 100)}%` }} />
              </div>
              {setup.next ? (
                setup.next.route ? (
                  <Link href={setup.next.route} onClick={onNavigate} className="transition-ui mt-1.5 inline-flex min-h-6 max-w-full items-center gap-1 py-0.5 text-[13px] text-primary hover:underline" data-testid="nav-setup-next">
                    <span className="min-w-0 truncate">
                      {ru.sidebar.setupNext}: {setup.next.name} →
                    </span>
                  </Link>
                ) : (
                  <p className="mt-1.5 min-w-0 truncate text-[13px] text-muted-foreground" data-testid="nav-setup-next">
                    {ru.sidebar.setupNext}: {setup.next.name}
                  </p>
                )
              ) : null}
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
                  <span className="block truncate text-xs text-muted-foreground">{roleLabel}</span>
                </span>
              ) : (
                <span className="sr-only">{name}, {roleLabel}</span>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align={collapsed ? "center" : "start"} className="w-48">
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
