"use client";

import { Brand } from "@/components/layout/brand";
import { TenantContextPlaceholder } from "@/components/layout/tenant-context-placeholder";
import { WorkspaceSwitcher } from "@/components/layout/workspace-switcher";
import { SidebarCreate } from "@/components/layout/sidebar-create";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { NavEditControls } from "@/components/layout/sidebar-nav-editor";
import { SidebarBottom } from "@/components/layout/sidebar-bottom";

/**
 * Тело сайдбара (R6, блок B) — единый компонент для десктопного aside и мобильной шторки:
 * бренд, «Создать», навигация с индикаторами, режим редактирования меню (когда включён)
 * и закреплённый нижний блок (настройка, пробный период, личное меню на аватаре).
 * Один набор данных (useNavIndicators вызывается внутри компонентов), один и тот же вид.
 */
export function SidebarBody({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <>
      <Brand collapsed={collapsed} />
      <TenantContextPlaceholder collapsed={collapsed} />
      <WorkspaceSwitcher collapsed={collapsed} />
      <SidebarCreate collapsed={collapsed} />
      <SidebarNav collapsed={collapsed} onNavigate={onNavigate} />
      <NavEditControls collapsed={collapsed} />
      <SidebarBottom collapsed={collapsed} onNavigate={onNavigate} />
    </>
  );
}
