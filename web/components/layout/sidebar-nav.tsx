"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useNavLayout } from "@/lib/hooks/use-nav-layout";
import { NavEditor } from "@/components/layout/sidebar-nav-editor";
import { ru } from "@/lib/i18n/ru";
import { useUi } from "@/lib/stores/ui-store";
import { BETA_LABEL, BETA_NOTE, isBetaSection } from "@/lib/wip";
import { cn } from "@/lib/utils";

/**
 * Навигация по разделам. Порядок и названия — из раскладки пользователя (lib/nav-layout,
 * по умолчанию lib/nav.ts). В свёрнутом виде остаются иконки (подписи — для скринридеров и в title).
 * Режим редактирования (раунд 3): ручки, переименование, перетаскивание — NavEditor.
 * R5, пункт 3: у бета-разделов (lib/wip.ts) рядом с названием бейдж «Бета».
 */
export function SidebarNav({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const navEditing = useUi((s) => s.navEditing);
  const { groups } = useNavLayout();

  if (navEditing) return <NavEditor groups={groups} collapsed={collapsed} />;

  return (
    <nav aria-label={ru.nav.label} className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3">
      {groups.map((group) => (
        <div key={group.id} className="mb-3">
          <div className={cn("section-label truncate px-3 pb-1.5 pt-2", collapsed && "sr-only")} title={group.label}>{group.label}</div>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = pathname === `/${item.id}` || pathname.startsWith(`/${item.id}/`);
              const Icon = item.icon;
              return (
                <li key={item.id}>
                  <Link
                    href={`/${item.id}`}
                    aria-current={active ? "page" : undefined}
                    title={item.label}
                    onClick={onNavigate}
                    className={cn(
                      "transition-ui relative flex h-9 items-center gap-3 rounded-sm px-3 text-[13.5px] text-muted-foreground hover:bg-muted hover:text-foreground",
                      "aria-[current=page]:bg-accent-soft aria-[current=page]:text-foreground",
                      "aria-[current=page]:before:absolute aria-[current=page]:before:inset-y-1.5 aria-[current=page]:before:left-0 aria-[current=page]:before:w-0.5 aria-[current=page]:before:bg-primary",
                      collapsed && "justify-center px-0"
                    )}
                  >
                    <Icon className={cn("size-[18px] shrink-0", active && "text-primary")} aria-hidden />
                    <span className={cn("truncate", collapsed && "sr-only")}>{item.label}</span>
                    {isBetaSection(item.id) ? (
                      <span
                        className={cn(
                          "shrink-0 rounded-full border border-border bg-card px-1.5 py-px text-[10px] font-medium text-muted-foreground",
                          collapsed && "sr-only"
                        )}
                        title={BETA_NOTE}
                        data-testid="nav-beta"
                        data-nav-id={item.id}
                      >
                        {BETA_LABEL}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
