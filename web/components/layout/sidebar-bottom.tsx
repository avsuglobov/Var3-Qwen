"use client";

import { useAuthStatus } from "@/lib/api/hooks";
import { userRoleLabel } from "@/lib/constants";
import { useNavIndicators } from "@/lib/hooks/use-nav-indicators";
import { WorkspaceSwitcher } from "@/components/layout/workspace-switcher";
import { ru } from "@/lib/i18n/ru";
import { cn } from "@/lib/utils";

/**
 * Нижний блок сайдбара («Тёплая редакция»), закреплён границей сверху:
 *  a. Тонкая полоска прогресса онбординга (этап 10, A2/макет): без текста «Настройка: N из M»
 *     и ссылки «Дальше: …» — только 6 px полоска токеном primary и aria-label
 *     «Прогресс онбординга · N из M» (подробности о следующем шаге — в баннере «Обзора»).
 *     Скрыта при N = M.
 *  b. Переключатель компании (WorkspaceSwitcher): активное Workspace и lifecycle из /api/workspaces.
 *  c. «Пробный период · N дн.» и ссылка «Тариф».
 *  d. Статическая идентификация пользователя (имя/роль); интерактивное личное меню
 *     доступно только из верхнего правого аватара в Topbar.
 * Свёрнутый режим: компактный аватар с доступным текстовым именем.
 */
export function SidebarBottom({ collapsed = false }: { collapsed?: boolean; onNavigate?: () => void }) {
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

          {/* FINDING-2: восстановлен существующий WorkspaceSwitcher на историческом месте.
              Состояние и capabilities поступают только из серверной проекции /api/workspaces. */}
          <WorkspaceSwitcher collapsed={collapsed} />
        </>
      ) : null}

      {/* Идентификация пользователя остаётся в сайдбаре; интерактивное личное меню — только в Topbar. */}
      <div className={cn("flex items-center gap-2.5 px-3 py-3", collapsed && "justify-center px-0")} data-testid="nav-profile">
        <span
          className="flex size-8 shrink-0 items-center justify-center rounded-[8px] bg-accent-soft text-xs font-semibold text-foreground"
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
          <span className="sr-only">{name}{showRole ? ", " + roleLabel : ""}</span>
        )}
      </div>
    </div>
  );
}
