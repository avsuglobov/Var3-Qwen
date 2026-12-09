"use client";

import Link from "next/link";
import { useAuthStatus } from "@/lib/api/hooks";
import { TRIAL_DAYS } from "@/lib/config";
import { userRoleLabel } from "@/lib/constants";
import { useNavIndicators } from "@/lib/hooks/use-nav-indicators";
import { ProfileMenu } from "@/components/layout/profile-menu";
import { WorkspaceSwitcher } from "@/components/layout/workspace-switcher";
import { ru } from "@/lib/i18n/ru";
import { cn } from "@/lib/utils";

/**
 * Нижний блок сайдбара («Тёплая редакция»), закреплён границей сверху:
 *  a. Тонкая полоска прогресса онбординга (этап 10, A2/макет): без текста «Настройка: N из M»
 *     и ссылки «Дальше: …» — только 6 px полоска токеном primary и aria-label
 *     «Прогресс онбординга · N из M» (подробности о следующем шаге — в баннере «Обзора»).
 *     Скрыта при N = M.
 *  b. «Пробный период · N дн.» и ссылка «Тариф».
 *  c. Личное меню (аватар) — ОДИН компонент с шапкой (ProfileMenu, правка приёмки этапа 12
 *     п.1.1): местные часы, «Настройки» (кроме наблюдателя), «Справка», выбор темы
 *     (Системная/Светлая/Тёмная), «Настроить меню», «Выйти». Признак демо-режима живёт в
 *     самом меню. Имя и роль: если подпись роли совпадает с именем («Администратор» в
 *     открытом режиме) — показывается один раз (правка приёмки 2.7).
 * Свёрнутый режим: только аватар; личное меню доступно и оттуда.
 */
export function SidebarBottom({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const indicators = useNavIndicators();
  const auth = useAuthStatus();
  const user = auth.data?.user;
  const role = user?.role ?? "admin";
  const name = user?.login ?? ru.topbar.demoUser;
  const roleLabel = userRoleLabel(role);
  const showRole = roleLabel !== name;
  const initials = name.slice(0, 2).toUpperCase();
  const setup = indicators.setup;
  const setupDone = setup !== null && setup.done >= setup.total;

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

          {/* b. Переключатель компании (workspace) — Промпт 1.1: активный арендатор сессии */}
          <WorkspaceSwitcher collapsed={collapsed} />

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

      {/* c. Личное меню: тот же ProfileMenu, что у аватара шапки (п.1.1) */}
      <div className={cn("flex items-center px-3 py-3", collapsed && "justify-center px-0")} data-testid="nav-profile">
        <ProfileMenu
          align={collapsed ? "center" : "start"}
          onNavigate={onNavigate}
          testId="nav-avatar-menu"
          ownerId="sidebar"
          triggerClassName={cn("flex w-full items-center gap-2.5", collapsed && "justify-center")}
        >
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-[8px] bg-accent-soft text-xs font-semibold text-primary"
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
        </ProfileMenu>
      </div>
    </div>
  );
}
