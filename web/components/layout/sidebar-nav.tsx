"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useAuthStatus } from "@/lib/api/hooks";
import { sectionAllowedForRole } from "@/lib/selectors/nav-indicators";
import { useNavLayout } from "@/lib/hooks/use-nav-layout";
import { useNavIndicators } from "@/lib/hooks/use-nav-indicators";
import { NavEditor } from "@/components/layout/sidebar-nav-editor";
import { formatNavCount } from "@/lib/selectors/nav-indicators";
import { NAV_MAIN_GROUP_ID } from "@/lib/nav";
import { ru } from "@/lib/i18n/ru";
import { useUi } from "@/lib/stores/ui-store";
import { BETA_LABEL, BETA_NOTE, isBetaSection } from "@/lib/wip";
import { cn } from "@/lib/utils";

/**
 * Навигация по разделам («Тёплая редакция»): 7 главных пунктов без заголовков групп и
 * группа «Ещё» с одной спокойной подписью (без капса). Порядок и названия — из раскладки
 * пользователя (lib/nav-layout, по умолчанию lib/nav.ts); группы уже отфильтрованы по роли
 * вызывающим кодом. Пункт: высота 34 px, иконка 18 px, название с truncate, справа единый
 * числовой бейдж — нейтральный (правка приёмки 2.4): приглушённый текст на тонкой плашке,
 * без красного; «Диалоги» — «нужен человек», «Задачи» — просроченные; нулевое значение
 * скрыто, больше 99 — «99+» (formatNavCount). Подпункт под активными «Диалогами» —
 * «Без ответа» (правка приёмки: «Требуют человека» убран — счётчик уже на самом пункте
 * «Диалоги»; deep-link ?filter=need-human сохранён). В свёрнутом виде
 * остаются иконки с подсказками; индикатор — точка 8 px на иконке (critical — эскалации и
 * просрочки, primary — остальные события). Режим редактирования меню — NavEditor.
 */
export function SidebarNav({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const navEditing = useUi((s) => s.navEditing);
  const auth = useAuthStatus();
  const role = auth.data?.user?.role ?? "admin";
  const { groups: allGroups } = useNavLayout();
  const indicators = useNavIndicators();

  // Роль: разделы настройки («Каналы и интеграции», «Настройки») наблюдателю не отдаются
  // (блок A, sectionAllowedForRole) — здесь они и из меню убираются.
  const groups = useMemo(
    () =>
      allGroups
        .map((g) => ({ ...g, items: g.items.filter((i) => sectionAllowedForRole(role, i.id)) }))
        .filter((g) => g.items.length > 0),
    [allGroups, role]
  );

  if (navEditing) return <NavEditor groups={groups} collapsed={collapsed} />;

  return (
    <nav aria-label={ru.nav.label} className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3">
      {groups.map((group) => (
        <div key={group.id} className={group.id === NAV_MAIN_GROUP_ID ? "mb-1" : "mt-3"}>
          {/* Заголовок группы — только у «Ещё»: спокойная подпись 12px без капса; у главной группы заголовка нет. */}
          {group.id !== NAV_MAIN_GROUP_ID ? (
            <div className={cn("truncate px-3 pb-1 pt-2 text-xs text-muted-foreground", collapsed && "sr-only")} title={collapsed ? group.label : undefined} data-testid="nav-group-label">
              {group.label}
            </div>
          ) : null}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = pathname === `/${item.id}` || pathname.startsWith(`/${item.id}/`);
              const Icon = item.icon;
              // Единый бейдж: «Диалоги» — нужен человек (primary), «Задачи» — просрочено (critical).
              const needHuman = item.id === "dialogs" ? formatNavCount(indicators.dialogs.needHuman) : null;
              const overdue = item.id === "tasks" ? formatNavCount(indicators.tasks.overdue) : null;
              const badge = needHuman ?? overdue;
              // Свёрнутый режим: одна точка на иконке; критические (эскалации, просрочки) — critical.
              const dotCritical =
                (item.id === "dialogs" && (indicators.dialogs.needHuman ?? 0) > 0) ||
                (item.id === "tasks" && (indicators.tasks.overdue ?? 0) > 0);
              const dot = collapsed && badge !== null ? dotCritical ? "critical" : "primary" : null;
              // Доступное имя ссылки — из содержимого («Диалоги 3»): видимый текст входит в имя без
              // искажений, правило axe label-content-name-mismatch соблюдается. Явный aria-label
              // вида «Диалоги, 3 новых» правило нарушает (textContent склеивается без пробела).
              return (
                <li key={item.id}>
                  <Link
                    href={`/${item.id}`}
                    aria-current={active ? "page" : undefined}
                    // П.3.2 этапа 12: подсказка (title) — только в свёрнутом сайдбаре и только
                    // для пункта под курсором; в развёрнутом название пункта и так видно,
                    // нативный tooltip не «залипает» над соседями.
                    title={collapsed ? item.label : undefined}
                    onClick={onNavigate}
                    className={cn(
                      "transition-ui relative flex h-[34px] items-center gap-3 rounded-sm px-3 text-[length:var(--text-sm)] text-muted-foreground hover:bg-muted hover:text-foreground",
                      "aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-foreground",
                      "aria-[current=page]:before:absolute aria-[current=page]:before:inset-y-1 aria-[current=page]:before:-left-2.5 aria-[current=page]:before:w-[3px] aria-[current=page]:before:bg-primary",
                      collapsed && "justify-center px-0"
                    )}
                    data-testid="nav-item"
                    data-nav-id={item.id}
                  >
                    <span className="relative shrink-0">
                      <Icon className={cn("size-[var(--icon-nav-size)]", active && "text-primary")} aria-hidden />
                      {dot ? (
                        <span
                          className={cn("absolute -right-1 -top-1 size-2 rounded-chip", dot === "critical" ? "bg-critical" : "bg-primary")}
                          aria-hidden
                          data-testid="nav-dot"
                          data-nav-id={item.id}
                        />
                      ) : null}
                    </span>
                    <span className={cn("truncate", collapsed && "sr-only")} data-testid="nav-item-label">{item.label}</span>
                    {badge ? (
                      <span
                        className="ml-auto inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-chip bg-muted px-1.5 text-xs font-medium text-muted-foreground"
                        aria-hidden
                        data-testid="nav-pill"
                        data-nav-id={item.id}
                      >
                        {badge}
                      </span>
                    ) : null}
                    {isBetaSection(item.id) ? (
                      <span
                        className={cn(
                          "shrink-0 rounded-full border border-border bg-card px-1.5 py-px text-xs font-medium text-muted-foreground",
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
                  {/* Подпункты активных «Диалогов»: 28 px, 13 px, muted, слева вертикальная линия. */}
                  {item.id === "dialogs" && active && !collapsed ? <DialogSubitems onNavigate={onNavigate} /> : null}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** Подпункт «Диалогов»: фильтр unanswered (через ?filter=); «Требуют человека» убран (правка
 * приёмки — счётчик уже на пункте «Диалоги»), «Мои» нет — поля назначения в данных нет. */
function DialogSubitems({ onNavigate }: { onNavigate?: () => void }) {
  const indicators = useNavIndicators();
  // Активный фильтр — из URL после монтирования (как deep-link в CRM: без useSearchParams,
  // чтобы не требовать Suspense-границу на каждую страницу; до эффекта — нет подсветки).
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setCurrent(new URLSearchParams(window.location.search).get("filter"));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const rows: { id: "need-human" | "unanswered"; label: string; count: string | null; countClass: string }[] = [
    { id: "unanswered", label: ru.sidebar.subUnanswered, count: formatNavCount(indicators.dialogs.unanswered), countClass: "text-muted-foreground" }
  ];
  return (
    <ul className="ml-5 border-l border-border py-0.5" data-testid="nav-subitems">
      {rows.map((row) =>
        row.count ? (
          <li key={row.id}>
            <Link
              href={`/dialogs?filter=${row.id}`}
              onClick={onNavigate}
              className={cn(
                "transition-ui flex h-7 items-center justify-between gap-2 rounded-sm px-3 text-[length:var(--text-sm)] text-muted-foreground hover:bg-muted hover:text-foreground",
                current === row.id && "bg-accent-soft font-medium text-foreground"
              )}
              data-testid="nav-subitem"
              data-filter={row.id}
              aria-current={current === row.id ? "true" : undefined}
            >
              <span className="truncate">{row.label}</span>
              <span className={cn("shrink-0 text-[13px] font-semibold", row.countClass)} aria-hidden>{row.count}</span>
            </Link>
          </li>
        ) : null
      )}
    </ul>
  );
}
